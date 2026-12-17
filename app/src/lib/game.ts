// Candle Clash accounts and actions. Base layer: init_player, delegate_player,
// create_session_v2, claim_faucet and the eSPL deposit/withdraw of cUSDC.
// ER: everything else, signed by the session key; the program moves the
// player's cUSDC out of their game account (a PDA-owned token account).
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import {
  base,
  coder,
  er,
  isDelegatedOnEr,
  ix,
  keypairSigner,
  pda,
  send,
  sendBatch,
  waitFor,
  type BatchStep,
  type SentTx,
  type TxSigner,
} from "./chain";
import {
  CUSDC_MINT,
  DELEGATION_PROGRAM,
  ER_VALIDATOR,
  FAUCET_AMOUNT,
  FAUCET_COOLDOWN_S,
  FAUCET_MAX_CLAIMS,
  FEEDS,
  fmtUsdc,
  PROGRAM_ID,
} from "./config";
import {
  ataOf,
  createAtaIdempotentIx,
  decodeTokenAccount,
  delegateOwnAtaIxs,
  depositIxs,
  withdrawIxs,
  type TokenAccountState,
} from "./espl";
import { createSessionIx, saveSession, sweepOldSession, type StoredSession } from "./session";
import { t } from "./i18n";

export type Card = { asset: number; rarity: number; power_bps: number };
export type Pick = { card_idx: number; direction: number };

export type Player = {
  authority: PublicKey;
  /** cUSDC the vault owes this player (an expired duel); paid by claim_owed. */
  owed: bigint;
  cards: Card[];
  card_count: number;
  wins: number;
  losses: number;
  duels_played: number;
  pending_pack: boolean;
  active_slot: number;
  pack_request_id: bigint;
  pack_requested_at: number;
};

export type Duel = {
  status: number;
  player_a: PublicKey;
  deck_a: Pick[];
  deck_b: Pick[];
  cards_a: Card[];
  cards_b: Card[];
  stake: bigint;
  start_price: bigint[];
  start_ts: number;
  duration_s: number;
  score_a: bigint;
  score_b: bigint;
  winner: number;
  request_id: bigint;
  crank: PublicKey;
};

export type Arena = { committed: bigint; duels: Duel[] };

const big = (v: BN | number) => BigInt(v.toString());
const num = (v: BN | number) => Number(v.toString());

export const ARENA = pda([Buffer.from("arena")]);
/** Scoped VRF requester identity, required by every #[vrf] instruction. */
export const PROGRAM_IDENTITY = pda([Buffer.from("identity")]);
export const playerAddress = (wallet: PublicKey) => pda([Buffer.from("player"), wallet.toBuffer()]);
/** PDA that owns the table vault (bot bankroll + stakes in play) and signs its payouts. */
export const TABLE_VAULT = pda([Buffer.from("table_vault")]);
export const VAULT_ATA = ataOf(CUSDC_MINT, TABLE_VAULT);
export const FAUCET = pda([Buffer.from("faucet")]);
export const FAUCET_ATA = ataOf(CUSDC_MINT, FAUCET);
export const faucetClaimAddress = (wallet: PublicKey) => pda([Buffer.from("faucet_claim"), wallet.toBuffer()]);
export const playerAta = (wallet: PublicKey) => ataOf(CUSDC_MINT, wallet);
/** PDA that owns the player's game account; only the program can sign for it. */
export const gameAddress = (wallet: PublicKey) => pda([Buffer.from("game"), wallet.toBuffer()]);
/** The player's game account: their cUSDC on the table. */
export const gameAta = (wallet: PublicKey) => ataOf(CUSDC_MINT, gameAddress(wallet));

/* eslint-disable @typescript-eslint/no-explicit-any */
function toPlayer(d: any): Player {
  return {
    authority: d.authority,
    owed: big(d.owed),
    cards: d.cards.slice(0, d.card_count),
    card_count: d.card_count,
    wins: d.wins,
    losses: d.losses,
    duels_played: d.duels_played,
    pending_pack: d.pending_pack,
    active_slot: d.active_slot,
    pack_request_id: big(d.pack_request_id),
    pack_requested_at: num(d.pack_requested_at),
  };
}

function toDuel(d: any): Duel {
  return {
    status: d.status,
    player_a: d.player_a,
    deck_a: d.deck_a,
    deck_b: d.deck_b,
    cards_a: d.cards_a,
    cards_b: d.cards_b,
    stake: big(d.stake),
    start_price: d.start_price.map(big),
    start_ts: num(d.start_ts),
    duration_s: d.duration_s,
    score_a: big(d.score_a),
    score_b: big(d.score_b),
    winner: d.winner,
    request_id: big(d.request_id),
    crank: d.crank,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function fetchPlayerEr(wallet: PublicKey): Promise<Player | null> {
  const info = await er.getAccountInfo(playerAddress(wallet), "confirmed");
  if (!info || !info.owner.equals(PROGRAM_ID)) return null;
  return toPlayer(coder.accounts.decode("Player", info.data));
}

/** One snapshot: a resolved slot can be reused between separate RPC reads. */
export async function fetchGameEr(wallet: PublicKey) {
  const { context, value: [account, info] } = await er.getMultipleAccountsInfoAndContext(
    [playerAddress(wallet), ARENA], "confirmed",
  );
  if (!info) throw new Error("Arena not found on the ER");
  const d = coder.accounts.decode("Arena", info.data);
  const a: Arena = { committed: big(d.committed), duels: d.duels.map(toDuel) };
  const p = account?.owner.equals(PROGRAM_ID) ? toPlayer(coder.accounts.decode("Player", account.data)) : null;
  return { p, a, slot: context.slot };
}

export async function fetchArena() {
  const info = await er.getAccountInfo(ARENA, "confirmed");
  if (!info?.owner.equals(PROGRAM_ID)) throw new Error("Arena unavailable");
  return coder.accounts.decode("Arena", info.data).duels.map(toDuel) as Duel[];
}

/** Where the Player PDA is on base: missing, created but not delegated, or delegated. */
export type BaseState = "missing" | "created" | "delegated";

export async function fetchBaseState(wallet: PublicKey): Promise<BaseState> {
  const info = await base.getAccountInfo(playerAddress(wallet), "confirmed");
  if (!info) return "missing";
  return info.owner.equals(DELEGATION_PROGRAM) ? "delegated" : "created";
}

function delegateIx(wallet: PublicKey) {
  const player = playerAddress(wallet);
  return ix(
    "delegate_player",
    {
      authority: wallet,
      player,
      buffer_player: pda([Buffer.from("buffer"), player.toBuffer()]),
      delegation_record_player: pda([Buffer.from("delegation"), player.toBuffer()], DELEGATION_PROGRAM),
      delegation_metadata_player: pda([Buffer.from("delegation-metadata"), player.toBuffer()], DELEGATION_PROGRAM),
      owner_program: PROGRAM_ID,
      delegation_program: DELEGATION_PROGRAM,
    },
    {},
    // Pin the Player to the devnet-as validator.
    [{ pubkey: ER_VALIDATOR, isSigner: false, isWritable: false }],
  );
}

// ------------------------------------------------------------------ cUSDC
//
// The player's money on the table lives in their GAME ACCOUNT: the cUSDC
// token account of the program PDA [b"game", wallet], delegated to the ER via
// eSPL. The wallet only ever signs base-layer transactions that move tokens
// OUT of its own account (faucet claim, eSPL deposit). It never signs an SPL
// Approve / SetAuthority, and never an ER transaction: Phantom blocks the
// former as a drainer pattern and simulates the latter against base, where it
// fails. app/scripts/check-wallet-txs.mjs enforces both rules on every step
// built below.

export type FaucetState = { claims: number; lastClaimTs: number };

/**
 * Where the player's cUSDC is. `wallet`: the wallet's base token account (null
 * if it does not exist). `table`: the game account's balance on the ER, null
 * until the first deposit delegated it.
 */
export type Funds = {
  wallet: bigint | null;
  table: bigint | null;
  /**
   * cUSDC already moved off the table to the wallet's own account on the ER
   * (cash out's ER step) but not yet withdrawn to base, e.g. because the
   * withdraw failed. The next cash out brings it back too.
   */
  inTransit: bigint;
  faucet: FaucetState | null;
  /** Table vault on the ER: bot bankroll plus stakes in play. */
  vault: bigint | null;
};

async function tokenAt(conn: typeof base, address: PublicKey): Promise<TokenAccountState | null> {
  const info = await conn.getAccountInfo(address, "confirmed");
  return info && info.data.length >= 165 ? decodeTokenAccount(info.data) : null;
}

export async function fetchFunds(wallet: PublicKey): Promise<Funds> {
  const game = gameAta(wallet);
  const own = playerAta(wallet);
  const [onBase, delegated, onEr, ownDelegated, ownOnEr, claimInfo, vault] = await Promise.all([
    tokenAt(base, own),
    isDelegatedOnEr(game).catch(() => false),
    tokenAt(er, game),
    isDelegatedOnEr(own).catch(() => false),
    tokenAt(er, own),
    base.getAccountInfo(faucetClaimAddress(wallet), "confirmed"),
    tokenAt(er, VAULT_ATA),
  ]);
  let faucet: FaucetState | null = null;
  if (claimInfo) {
    const d = coder.accounts.decode("FaucetClaim", claimInfo.data);
    faucet = { claims: d.claims, lastClaimTs: num(d.last_claim_ts) };
  }
  return {
    wallet: onBase?.amount ?? null,
    table: delegated ? (onEr?.amount ?? 0n) : null,
    inTransit: ownDelegated ? (ownOnEr?.amount ?? 0n) : 0n,
    faucet,
    vault: vault?.amount ?? null,
  };
}

/** Seconds until the faucet can be claimed again: 0 = now, null = no claims left. */
export function faucetWait(f: FaucetState | null, now: number): number | null {
  if (!f) return 0;
  if (f.claims >= FAUCET_MAX_CLAIMS) return null;
  return Math.max(0, f.lastClaimTs + FAUCET_COOLDOWN_S - now);
}

const claimFaucetIx = (wallet: PublicKey) =>
  ix("claim_faucet", {
    wallet,
    faucet_claim: faucetClaimAddress(wallet),
    faucet: FAUCET,
    faucet_ata: FAUCET_ATA,
    wallet_ata: playerAta(wallet),
  });

/**
 * Base step that puts cUSDC on the table: creates the wallet's token account
 * if needed, optionally claims the faucet into it, then deposits `amount` from
 * it into the game account's ER balance through eSPL (the game account must
 * exist on base first, created here idempotently; the wallet signs as the
 * source owner; the game PDA is the destination and signs nothing).
 */
export function cashInStep(wallet: PublicKey, claim: boolean, amount: bigint): BatchStep {
  return {
    network: "base",
    instructions: [
      createAtaIdempotentIx(wallet, wallet, CUSDC_MINT),
      // The eSPL shuttle credits the destination's canonical ATA: it must exist
      // on base, or the ER never projects the balance (the deposit is lost).
      createAtaIdempotentIx(wallet, gameAddress(wallet), CUSDC_MINT),
      ...(claim ? [claimFaucetIx(wallet)] : []),
      ...depositIxs(wallet, CUSDC_MINT, amount, ER_VALIDATOR, wallet, undefined, gameAddress(wallet)),
    ],
    label: claim ? t("tx.faucetDeposit") : t("tx.deposit"),
  };
}

/** What to take from the faucet and put on the table when entering. */
export function entryCashIn(funds: Funds, now: number): { claim: boolean; amount: bigint } | null {
  const claim = (funds.wallet ?? 0n) === 0n && faucetWait(funds.faucet, now) === 0;
  const amount = (funds.wallet ?? 0n) + (claim ? FAUCET_AMOUNT : 0n);
  return amount > 0n ? { claim, amount } : null;
}

/**
 * Everything the wallet signs to enter, in ONE popup, all on base, each
 * transaction with the wallet as its only signer except the session one:
 *  1. init_player and/or delegate_player, when needed (wallet only);
 *  2. create_session_v2 alone: the wallet signs first, the new session key
 *     co-signs the message the wallet returned (the program requires both);
 *  3. if the table is empty: claim test cUSDC from the faucet (only if the
 *     wallet has none) and deposit the wallet's cUSDC into the game account.
 * Once the new session lands, the old session key returns its lamports in
 * its own transaction (sweepOldSession), which the wallet never signs.
 * Pure: builds the steps and the new session without sending anything.
 */
export async function buildOnboardSteps(
  w: PublicKey,
  state: BaseState,
  oldSession: StoredSession | null,
  funds: Funds,
  now = Math.floor(Date.now() / 1000),
): Promise<{ steps: BatchStep[]; session: StoredSession }> {
  const steps: BatchStep[] = [];
  if (state !== "delegated") {
    const ixs: TransactionInstruction[] = [];
    if (state === "missing") ixs.push(ix("init_player", { authority: w, player: playerAddress(w) }));
    ixs.push(delegateIx(w));
    steps.push({ network: "base", instructions: ixs, label: state === "missing" ? t("tx.createPlayer") : t("tx.delegatePlayer") });
  }
  const { ix: sessionIx, session } = createSessionIx(w);
  steps.push({
    network: "base",
    instructions: [sessionIx],
    label: t("tx.onboardSession"),
    cosigners: [keypairSigner(session.keypair)],
    // Stored as soon as it lands, even if a later step fails.
    after: () => {
      saveSession(w, session);
      if (oldSession && !oldSession.keypair.publicKey.equals(session.keypair.publicKey))
        sweepOldSession(oldSession, w).catch((e) => console.warn("sweep old session key", e));
    },
  });
  const cash = funds.table !== null ? null : entryCashIn(funds, now);
  if (cash) steps.push(cashInStep(w, cash.claim, cash.amount));
  return { steps, session };
}

/** Builds and sends the entry (see buildOnboardSteps). Returns the new session (already stored). */
export async function onboard(
  wallet: TxSigner,
  state: BaseState,
  oldSession: StoredSession | null,
  funds: Funds,
): Promise<{ sent: SentTx[]; session: StoredSession }> {
  const { steps, session } = await buildOnboardSteps(wallet.publicKey, state, oldSession, funds);
  const sent = await sendBatch(wallet, steps);
  return { sent, session };
}

/** "Get 100 test cUSDC": faucet claim + deposit of the whole wallet balance, one base transaction. */
export const getTestUsdcStep = (wallet: PublicKey, funds: Funds) =>
  cashInStep(wallet, true, (funds.wallet ?? 0n) + FAUCET_AMOUNT);
export const getTestUsdc = (wallet: TxSigner, funds: Funds) =>
  sendBatch(wallet, [getTestUsdcStep(wallet.publicKey, funds)]);

/** Puts the whole wallet balance on the table, one base transaction. */
export const depositAllStep = (wallet: PublicKey, funds: Funds) => cashInStep(wallet, false, funds.wallet ?? 0n);
export const depositAll = (wallet: TxSigner, funds: Funds) =>
  sendBatch(wallet, [depositAllStep(wallet.publicKey, funds)]);

/**
 * Cash out `amount` from the table to the wallet. ONE wallet popup, base only:
 *  1. (first time) create the wallet's token account and delegate its eATA,
 *     so the ER holds a writable copy of it; no tokens move;
 *  2. eSPL withdraw of `amount` from that ER copy back to the base account.
 * Between them the SESSION KEY signs `cash_out` on the ER, which moves the
 * cUSDC from the game account to the wallet's ER copy (the program fixes the
 * destination to the wallet's own account). Re-running is safe: cash_out only
 * moves what is still missing on the wallet's ER copy.
 */
export async function buildCashOutSteps(
  wallet: PublicKey,
  s: StoredSession,
  amount: bigint,
  onCashedOut?: (sent: SentTx) => void,
): Promise<BatchStep[]> {
  const own = playerAta(wallet);
  const steps: BatchStep[] = [];
  if (!(await isDelegatedOnEr(own).catch(() => false))) {
    steps.push({
      network: "base",
      instructions: [
        createAtaIdempotentIx(wallet, wallet, CUSDC_MINT),
        ...delegateOwnAtaIxs(wallet, CUSDC_MINT, ER_VALIDATOR),
      ],
      label: t("tx.openWalletOnEr"),
    });
  }
  steps.push({
    network: "base",
    instructions: [
      createAtaIdempotentIx(wallet, wallet, CUSDC_MINT),
      ...withdrawIxs(wallet, CUSDC_MINT, amount, ER_VALIDATOR),
    ],
    label: t("tx.withdraw"),
    before: async () => {
      await waitFor(t("wait.walletOnEr"), 60, () => isDelegatedOnEr(own).catch(() => false), 1000);
      const onEr = (await tokenAt(er, own))?.amount ?? 0n;
      if (onEr < amount) {
        const sent = await cashOutOnEr(wallet, s, amount - onEr);
        onCashedOut?.(sent);
        await waitFor(t("wait.cashOutEr"), 30, async () => ((await tokenAt(er, own))?.amount ?? 0n) >= amount);
      }
    },
  });
  return steps;
}

/** ER, session key: game account -> the wallet's own token account (its ER copy). */
const cashOutOnEr = (wallet: PublicKey, s: StoredSession, amount: bigint) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [
      ix(
        "cash_out",
        {
          signer: s.keypair.publicKey,
          authority: wallet,
          game: gameAddress(wallet),
          game_ata: gameAta(wallet),
          wallet_ata: playerAta(wallet),
          session_token: s.token,
        },
        { amount: new BN(amount.toString()) },
      ),
    ],
    t("tx.cashOutEr", { amount: fmtUsdc(amount) }),
  );

export async function cashOut(
  wallet: TxSigner,
  s: StoredSession,
  amount: bigint,
  onCashedOut?: (sent: SentTx) => void,
): Promise<SentTx[]> {
  return sendBatch(wallet, await buildCashOutSteps(wallet.publicKey, s, amount, onCashedOut));
}

/** Accounts shared by every session-signed instruction. */
const asSession = (wallet: PublicKey, s: StoredSession) => ({
  signer: s.keypair.publicKey,
  authority: wallet,
  player: playerAddress(wallet),
  session_token: s.token,
  game: gameAddress(wallet),
  game_ata: gameAta(wallet),
  "vault.table_vault": TABLE_VAULT,
});

export const openPack = (wallet: PublicKey, s: StoredSession) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [ix("open_pack", { ...asSession(wallet, s), program_identity: PROGRAM_IDENTITY, arena: ARENA })],
    t("tx.openPack"),
  );

export const cancelPack = (wallet: PublicKey, s: StoredSession) =>
  send("er", [keypairSigner(s.keypair)], [ix("cancel_pack", { ...asSession(wallet, s), arena: ARENA })], t("tx.cancelPack"));

export const startDuel = (wallet: PublicKey, s: StoredSession, picks: Pick[], stake: bigint) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [
      ix(
        "start_duel_vs_bot",
        { ...asSession(wallet, s), arena: ARENA, program_identity: PROGRAM_IDENTITY },
        { picks, stake: new BN(stake.toString()) },
      ),
    ],
    t("tx.startDuel", { stake: fmtUsdc(stake) }),
  );

export const cancelPendingDuel = (wallet: PublicKey, s: StoredSession, slot: number) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [ix("cancel_pending_duel", { ...asSession(wallet, s), arena: ARENA }, { slot })],
    t("tx.cancelDuel"),
  );

/** Manual fallback if the crank misses the settle window (anyone may call it). */
export const settleDuel = (wallet: PublicKey, s: StoredSession, slot: number) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [
      ix(
        "settle_duel",
        {
          payer: s.keypair.publicKey,
          player: playerAddress(wallet),
          arena: ARENA,
          game_ata: gameAta(wallet),
          "vault.table_vault": TABLE_VAULT,
          "feeds.sol_feed": FEEDS[0],
          "feeds.btc_feed": FEEDS[1],
          "feeds.eth_feed": FEEDS[2],
          "feeds.bonk_feed": FEEDS[3],
          "feeds.pepe_feed": FEEDS[4],
        },
        { slot },
      ),
    ],
    t("tx.settleDuel"),
  );

/** Burns the card at `cardIdx` for cUSDC by rarity (refused on-chain during a duel). */
export const sellCard = (wallet: PublicKey, s: StoredSession, cardIdx: number) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [ix("sell_card", { ...asSession(wallet, s), arena: ARENA }, { card_idx: cardIdx })],
    t("tx.sellCard"),
  );

/** Pays the cUSDC the vault owes this player (a duel that expired unsettled). */
export const claimOwed = (wallet: PublicKey, s: StoredSession) =>
  send("er", [keypairSigner(s.keypair)], [ix("claim_owed", { ...asSession(wallet, s), arena: ARENA })], t("tx.claimOwed"));

/**
 * Voids a duel left unsettled STALE_DUEL_S after its end (or stuck waiting for
 * VRF) and credits the stake to `owed` (claimed separately with claimOwed, so
 * expiring works even if the player's token account is not on the ER).
 */
export const expireDuel = (wallet: PublicKey, s: StoredSession, slot: number) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [ix("expire_duel", { payer: s.keypair.publicKey, player: playerAddress(wallet), arena: ARENA }, { slot })],
    t("tx.expireDuel"),
  );
