// Candle Clash accounts and actions. Base layer: init_player, delegate_player,
// create_session_v2. ER: everything else, signed by the session key.
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { base, coder, er, ix, keypairSigner, pda, send, type SentTx, type TxSigner } from "./chain";
import { DELEGATION_PROGRAM, ER_VALIDATOR, FEEDS, PROGRAM_ID } from "./config";
import { createSessionIx, saveSession, sweepIx, type StoredSession } from "./session";
import { t } from "./i18n";

export type Card = { asset: number; rarity: number; power_bps: number };
export type Pick = { card_idx: number; direction: number };

export type Player = {
  authority: PublicKey;
  chips: bigint;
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

export type Arena = { bot_reserve: bigint; duels: Duel[] };

const big = (v: BN | number) => BigInt(v.toString());
const num = (v: BN | number) => Number(v.toString());

export const ARENA = pda([Buffer.from("arena")]);
/** Scoped VRF requester identity, required by every #[vrf] instruction. */
export const PROGRAM_IDENTITY = pda([Buffer.from("identity")]);
export const playerAddress = (wallet: PublicKey) => pda([Buffer.from("player"), wallet.toBuffer()]);

/* eslint-disable @typescript-eslint/no-explicit-any */
function toPlayer(d: any): Player {
  return {
    authority: d.authority,
    chips: big(d.chips),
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

export async function fetchArena(): Promise<Arena> {
  const info = await er.getAccountInfo(ARENA, "confirmed");
  if (!info) throw new Error("Arena not found on the ER");
  const d = coder.accounts.decode("Arena", info.data);
  return { bot_reserve: big(d.bot_reserve), duels: d.duels.map(toDuel) };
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

/**
 * Everything the wallet must sign, in ONE base transaction: init_player and
 * delegate_player when needed, a new session, and a sweep of the old session
 * key's lamports. Returns the new session (already stored).
 */
export async function onboard(
  wallet: TxSigner,
  state: BaseState,
  oldSession: StoredSession | null,
): Promise<{ sent: SentTx; session: StoredSession }> {
  const w = wallet.publicKey;
  const ixs: TransactionInstruction[] = [];
  if (state === "missing") ixs.push(ix("init_player", { authority: w, player: playerAddress(w) }));
  if (state !== "delegated") ixs.push(delegateIx(w));
  const { ix: sessionIx, session } = createSessionIx(w);
  ixs.push(sessionIx);
  const sweep = await sweepIx(oldSession, w);
  const signers = [wallet, keypairSigner(session.keypair)];
  if (sweep) {
    ixs.push(sweep);
    signers.push(keypairSigner(oldSession!.keypair));
  }
  const label =
    state === "missing" ? t("tx.onboardNew") : state === "created" ? t("tx.onboardDelegate") : t("tx.onboardSession");
  const sent = await send("base", signers, ixs, label);
  saveSession(w, session);
  return { sent, session };
}

/** Accounts shared by every session-signed instruction. */
const asSession = (wallet: PublicKey, s: StoredSession) => ({
  signer: s.keypair.publicKey,
  authority: wallet,
  player: playerAddress(wallet),
  session_token: s.token,
});

export const openPack = (wallet: PublicKey, s: StoredSession) =>
  send(
    "er",
    [keypairSigner(s.keypair)],
    [ix("open_pack", { ...asSession(wallet, s), program_identity: PROGRAM_IDENTITY })],
    t("tx.openPack"),
  );

export const cancelPack = (wallet: PublicKey, s: StoredSession) =>
  send("er", [keypairSigner(s.keypair)], [ix("cancel_pack", asSession(wallet, s))], t("tx.cancelPack"));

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
    t("tx.startDuel", { stake }),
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

/** Burns the card at `cardIdx` for chips by rarity (refused on-chain during a duel). */
export const sellCard = (wallet: PublicKey, s: StoredSession, cardIdx: number) =>
  send("er", [keypairSigner(s.keypair)], [ix("sell_card", asSession(wallet, s), { card_idx: cardIdx })], t("tx.sellCard"));
