// End-to-end smoke test against devnet + the devnet-as ER, with a fresh player.
//
//   node app/scripts/smoke-devnet.mjs
//   env: BASE_RPC, ER_RPC, WALLET (funder), FUND_SOL (default 0.04, max 0.05),
//        PLAYER_KEYPAIR (reuse a player instead of creating one), STAKE (cUSDC, default 5),
//        SESSION (default 1: open_pack / start_duel_vs_bot signed by a session key
//        the player authorizes once; 0: signed by the player wallet)
//
// Flow: fund player -> init_player + delegate_player (base) -> session key ->
// claim 100 test cUSDC from the faucet + eSPL deposit into the player's GAME
// ACCOUNT (the cUSDC ATA of the PDA [b"game", wallet]) on the ER (base) ->
// open_pack (ER, wait real VRF callback) -> start_duel_vs_bot (ER, wait VRF
// callback) -> wait for the Hydra crank to settle after 60 s -> sell_card ->
// cash out: (first time) the wallet opens its own cUSDC account on the ER
// (init + delegate eATA, base), the session key moves the table to it with
// cash_out (ER), and an eSPL withdraw brings it back to the wallet (base).
// Prints the cUSDC balances at every step. No SPL approval anywhere: the
// session key only acts through the program.
// Every signature is printed with an explorer link. The player keypair is saved
// under ~/keys/candle-clash-smoke/ so its leftover SOL can be recovered.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import anchor from "@coral-xyz/anchor";
import { ataOf, createAtaIdempotentIx, decodeTokenAccount, delegateOwnAtaIxs, depositIxs, TOKEN_PROGRAM, withdrawIxs } from "../src/lib/espl.ts";

const { BorshCoder, BN } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

const BASE_RPC = process.env.BASE_RPC ?? "https://rpc.magicblock.app/devnet";
const ER_RPC = process.env.ER_RPC ?? "https://devnet-as.magicblock.app/";
const WALLET = process.env.WALLET ?? path.join(os.homedir(), "keys/devnet-dev.json");
const ER_VALIDATOR = new PublicKey(
  process.env.ER_VALIDATOR ?? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);
const MAX_FUND_SOL = 0.05;
const FUND_SOL = Number(process.env.FUND_SOL ?? "0.04");
const CUSDC = 1_000_000n;
const MINT = new PublicKey("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
const STAKE = BigInt(Math.round(Number(process.env.STAKE ?? "5") * 1e6));
const PACK_PRICE = 10n * CUSDC;
const usdc = (v) => `${Number(v) / 1e6} cUSDC`;
if (!(FUND_SOL > 0 && FUND_SOL <= MAX_FUND_SOL)) {
  throw new Error(`FUND_SOL must be in (0, ${MAX_FUND_SOL}]`);
}

const DELEGATION_PROGRAM = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
// Oracle feeds in asset order (SOL, BTC, ETH, BONK, PEPE), as in oracle.rs.
const FEEDS = [
  "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu",
  "71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr",
  "5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG",
  "4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss",
  "4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x",
].map((k) => new PublicKey(k));
const ASSETS = ["SOL", "BTC", "ETH", "BONK", "PEPE"];
const EXPONENTS = [-8, -8, -8, -10, -10];
const RARITY = ["common", "rare", "epic", "legendary"];
const STATUS = { 0: "free", 1: "waiting", 2: "running", 3: "resolved", 4: "pending-vrf" };
const WINNER = { 0: "tie", 1: "player", 2: "bot", 3: "void" };
const DUEL_DURATION_S = 60;
const SETTLE_GRACE_S = 10;

const USE_SESSION = (process.env.SESSION ?? "1") !== "0";
const SESSION_PROGRAM = new PublicKey("KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5");
const SESSION_TOPUP_LAMPORTS = 5_000_000;
const sessionIdl = JSON.parse(fs.readFileSync(path.join(here, "../src/idl/gpl_session.json"), "utf8"));
const sessionCoder = new BorshCoder(sessionIdl);
const idl = JSON.parse(fs.readFileSync(path.join(root, "target/idl/candle_clash.json"), "utf8"));
const coder = new BorshCoder(idl);
const programId = new PublicKey(idl.address);
const base = new Connection(BASE_RPC, "confirmed");
const er = new Connection(ER_RPC, "confirmed");

const readKeypair = (file) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
const pda = (seeds, owner = programId) => PublicKey.findProgramAddressSync(seeds, owner)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a);

const explorer = (sig, onEr) =>
  onEr
    ? `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(ER_RPC)}`
    : `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const printSig = (label, sig, onEr) =>
  log(`${label}\n          ${sig}\n          ${explorer(sig, onEr)}`);

/** Flattens IDL accounts (composite `feeds` included) into AccountMetas. */
function metas(defs, given, prefix = "") {
  return defs.flatMap((a) => {
    const name = prefix + a.name;
    if (a.accounts) return metas(a.accounts, given, `${name}.`);
    // An absent optional account (session_token) is passed as the program id.
    const key = given[name] ?? (a.address && new PublicKey(a.address)) ?? (a.optional && programId);
    if (!key) throw new Error(`missing account ${name}`);
    return [{ pubkey: key, isSigner: !!a.signer, isWritable: !!a.writable }];
  });
}

function ix(name, given, args = {}, extra = []) {
  const def = idl.instructions.find((i) => i.name === name);
  return new TransactionInstruction({
    programId,
    keys: [...metas(def.accounts, given), ...extra],
    data: coder.instruction.encode(name, args),
  });
}

// Devnet base drops transactions without a priority fee under load; the ER needs none.
const PRIORITY_MICROLAMPORTS = 20_000;

/**
 * Sends with preflight, rebroadcasts every 2 s until confirmed, and retries with
 * a fresh blockhash (up to 3 attempts) if the previous one expired unlanded.
 * Retrying is safe: an expired transaction can no longer land.
 */
async function send(conn, signers, instructions, label) {
  const onEr = conn === er;
  const all = onEr
    ? instructions
    : [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }), ...instructions];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const tx = new Transaction().add(...all);
    tx.feePayer = signers[0].publicKey;
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.sign(...signers);
    const raw = tx.serialize();
    let sig;
    try {
      // Preflight kept: on the ER it does not simulate, but errors are reported.
      sig = await conn.sendRawTransaction(raw, { skipPreflight: false });
    } catch (e) {
      if (e.logs) console.error(e.logs.join("\n"));
      throw e;
    }
    while (true) {
      const { value } = await conn.getSignatureStatuses([sig]);
      const st = value[0];
      if (st?.err) {
        printSig(`${label} (FAILED)`, sig, onEr);
        const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        console.error((t?.meta?.logMessages ?? []).join("\n"));
        throw new Error(`${label} failed: ${JSON.stringify(st.err)}`);
      }
      if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
        printSig(attempt > 1 ? `${label} (attempt ${attempt})` : label, sig, onEr);
        return sig;
      }
      if ((await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) {
        log(`${label}: ${sig} expired without landing, retrying`);
        break;
      }
      await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
      await sleep(2000);
    }
  }
  throw new Error(`${label}: not landed after 3 attempts`);
}

async function decode(conn, name, address) {
  const info = await conn.getAccountInfo(address, "confirmed");
  return info && { info, data: coder.accounts.decode(name, info.data) };
}

/** Polls `check` until it returns a truthy value or `timeoutS` elapses. */
async function waitFor(label, timeoutS, check, everyMs = 500) {
  const start = Date.now();
  while (Date.now() - start < timeoutS * 1000) {
    const v = await check();
    if (v) return v;
    await sleep(everyMs);
  }
  throw new Error(`timeout (${timeoutS}s) waiting for ${label}`);
}

/** ER signatures touching `address` whose logs contain `needle`, newest first. */
async function findErSig(address, needle, limit = 25) {
  const sigs = await er.getSignaturesForAddress(address, { limit }, "confirmed");
  for (const s of sigs) {
    const tx = await er.getTransaction(s.signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    const logs = tx?.meta?.logMessages ?? [];
    if (logs.some((l) => l.includes(needle))) return { sig: s.signature, tx };
  }
  return null;
}

const fmtPrice = (raw, asset) => (Number(raw) * 10 ** EXPONENTS[asset]).toPrecision(8);
const fmtCard = (c) =>
  `${ASSETS[c.asset]} ${RARITY[c.rarity]} (${c.power_bps / 100}%)`;
const num = (v) => (BN.isBN(v) ? v.toString() : String(v));

// ---------------------------------------------------------------------------

const funder = readKeypair(WALLET);
let player;
if (process.env.PLAYER_KEYPAIR) {
  player = readKeypair(process.env.PLAYER_KEYPAIR);
} else {
  player = Keypair.generate();
  const dir = path.join(os.homedir(), "keys/candle-clash-smoke");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${player.publicKey.toBase58()}.json`);
  fs.writeFileSync(file, JSON.stringify(Array.from(player.secretKey)), { mode: 0o600 });
  log(`player keypair saved to ${file}`);
}
const playerPda = pda([Buffer.from("player"), player.publicKey.toBuffer()]);
const arena = pda([Buffer.from("arena")]);
// Scoped VRF requester identity PDA, required by every #[vrf] instruction.
const programIdentity = pda([Buffer.from("identity")]);
const tableVault = pda([Buffer.from("table_vault")]);
const faucet = pda([Buffer.from("faucet")]);
const playerAta = ataOf(MINT, player.publicKey);
const game = pda([Buffer.from("game"), player.publicKey.toBuffer()]);
const gameAta = ataOf(MINT, game);
const vaultAccounts = { game, game_ata: gameAta, "vault.table_vault": tableVault };
const tokenAt = async (conn, a) => {
  const info = await conn.getAccountInfo(a, "confirmed");
  return info && info.data.length >= 165 ? decodeTokenAccount(info.data) : null;
};
const erDelegated = async (a) => {
  const r = await fetch(ER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus", params: [a.toBase58()] }),
  });
  return !!(await r.json()).result?.isDelegated;
};
const table = async () => ((await erDelegated(gameAta)) ? ((await tokenAt(er, gameAta))?.amount ?? 0n) : 0n);
const walletUsdc = async () => (await tokenAt(base, playerAta))?.amount ?? 0n;
const feeds = Object.fromEntries(
  ["sol_feed", "btc_feed", "eth_feed", "bonk_feed", "pepe_feed"].map((n, i) => [`feeds.${n}`, FEEDS[i]]),
);

log(`program ${programId.toBase58()}`);
log(`funder  ${funder.publicKey.toBase58()}`);
log(`player  ${player.publicKey.toBase58()}  (PDA ${playerPda.toBase58()})`);
log(`arena   ${arena.toBase58()}`);

// 1) Fund the player on base.
const fundLamports = Math.round(FUND_SOL * LAMPORTS_PER_SOL);
// Top up only when low, so repeated runs with PLAYER_KEYPAIR do not keep
// pulling SOL from the funder (each transfer is capped at MAX_FUND_SOL).
const MIN_PLAYER_LAMPORTS = 0.01 * LAMPORTS_PER_SOL;
const have = await base.getBalance(player.publicKey);
if (have < MIN_PLAYER_LAMPORTS) {
  await send(
    base,
    [funder],
    [SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: player.publicKey, lamports: fundLamports - have })],
    `fund player ${(fundLamports - have) / LAMPORTS_PER_SOL} SOL`,
  );
}

// 2) init_player + delegate_player on base.
const existing = await base.getAccountInfo(playerPda);
if (!existing) {
  await send(base, [player], [ix("init_player", { authority: player.publicKey, player: playerPda })], "init_player (base)");
}
if (!existing || existing.owner.equals(programId)) {
  await send(
    base,
    [player],
    [
      ix(
        "delegate_player",
        {
          authority: player.publicKey,
          player: playerPda,
          buffer_player: pda([Buffer.from("buffer"), playerPda.toBuffer()]),
          delegation_record_player: pda([Buffer.from("delegation"), playerPda.toBuffer()], DELEGATION_PROGRAM),
          delegation_metadata_player: pda([Buffer.from("delegation-metadata"), playerPda.toBuffer()], DELEGATION_PROGRAM),
          owner_program: programId,
          delegation_program: DELEGATION_PROGRAM,
        },
        {},
        [{ pubkey: ER_VALIDATOR, isSigner: false, isWritable: false }],
      ),
    ],
    "delegate_player (base)",
  );
}
await waitFor("player cloned to the ER", 60, async () => {
  const a = await er.getAccountInfo(playerPda, "confirmed");
  return a?.owner.equals(programId);
});
// 2b) One wallet signature authorizes a session key for the ER instructions.
let actor = player;
let sessionAccounts = {};
if (USE_SESSION) {
  const session = Keypair.generate();
  const token = pda(
    [Buffer.from("session_token_v2"), programId.toBuffer(), session.publicKey.toBuffer(), player.publicKey.toBuffer()],
    SESSION_PROGRAM,
  );
  const validUntil = Math.floor(Date.now() / 1000) + 3600;
  await send(
    base,
    [player, session],
    [
      new TransactionInstruction({
        programId: SESSION_PROGRAM,
        keys: [
          { pubkey: token, isSigner: false, isWritable: true },
          { pubkey: session.publicKey, isSigner: true, isWritable: true },
          { pubkey: player.publicKey, isSigner: true, isWritable: true },
          { pubkey: player.publicKey, isSigner: true, isWritable: false },
          { pubkey: programId, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: sessionCoder.instruction.encode("create_session_v2", {
          top_up: true,
          valid_until: new BN(validUntil),
          lamports: new BN(SESSION_TOPUP_LAMPORTS),
        }),
      }),
    ],
    "create_session_v2 (base)",
  );
  log(`session key ${session.publicKey.toBase58()}, token ${token.toBase58()}`);
  actor = session;
  sessionAccounts = { session_token: token };
}
const asActor = { signer: actor.publicKey, authority: player.publicKey, ...sessionAccounts, ...vaultAccounts };

// 2c) cUSDC on the table: faucet claim + eSPL deposit into the game account (base).
if ((await table()) < 20n * CUSDC) {
  const claim = await base.getAccountInfo(pda([Buffer.from("faucet_claim"), player.publicKey.toBuffer()]));
  const claims = claim ? coder.accounts.decode("FaucetClaim", claim.data).claims : 0;
  const ixs = [createAtaIdempotentIx(player.publicKey, player.publicKey, MINT), createAtaIdempotentIx(player.publicKey, game, MINT)];
  let amount = await walletUsdc();
  if (claims < 3) {
    ixs.push(
      ix("claim_faucet", {
        wallet: player.publicKey,
        faucet_claim: pda([Buffer.from("faucet_claim"), player.publicKey.toBuffer()]),
        faucet,
        faucet_ata: ataOf(MINT, faucet),
        wallet_ata: playerAta,
      }),
    );
    amount += 100n * CUSDC;
  }
  if (amount === 0n) throw new Error("no cUSDC: the faucet is used up for this wallet");
  const depositAt = Date.now();
  await send(base, [player], [...ixs, ...depositIxs(player.publicKey, MINT, amount, ER_VALIDATOR, player.publicKey, undefined, game)], `faucet + eSPL deposit ${usdc(amount)} into the game account (base)`);
  await waitFor("table balance on the ER", 60, async () => (await table()) >= amount);
  log(`table balance visible on the ER ${((Date.now() - depositAt) / 1000).toFixed(1)}s after sending the deposit`);
}
const balances = async (label) => {
  const w = await tokenAt(base, playerAta);
  log(`${label}: wallet ${usdc(await walletUsdc())} (delegate: ${w?.delegate ? w.delegate.toBase58() : "none"}) · table ${usdc(await table())} · vault ${usdc((await tokenAt(er, ataOf(MINT, tableVault)))?.amount ?? 0n)}`);
};
await balances("cUSDC");

let p = (await decode(er, "Player", playerPda)).data;
log(`player on ER: ${p.card_count} cards: ${p.cards.slice(0, p.card_count).map(fmtCard).join(", ")}`);

// 3) open_pack on the ER, wait for the real VRF callback.
if (p.card_count + 3 <= 16 && (await table()) >= PACK_PRICE) {
  const before = p.card_count;
  const sentAt = Date.now();
  await send(er, [actor], [ix("open_pack", { ...asActor, player: playerPda, arena, program_identity: programIdentity })], `open_pack (ER${USE_SESSION ? ", session key" : ""})`);
  p = await waitFor("pack VRF callback", 90, async () => {
    const d = (await decode(er, "Player", playerPda)).data;
    return !d.pending_pack && d.card_count > before ? d : null;
  });
  log(`pack callback after ${((Date.now() - sentAt) / 1000).toFixed(1)}s, new cards: ${p.cards.slice(before, p.card_count).map(fmtCard).join(", ")}`);
  const cb = await findErSig(playerPda, "pack opened");
  if (cb) printSig("open_pack_callback (ER, VRF oracle)", cb.sig, true);
}

// 4) start_duel_vs_bot with 3 cards: LONG, SHORT, LONG on the first three.
const picks = [
  { card_idx: 0, direction: 1 },
  { card_idx: 1, direction: -1 },
  { card_idx: 2, direction: 1 },
];
await balances("before the duel");
const tableBefore = await table();
const duelSentAt = Date.now();
await send(
  er,
  [actor],
  [
    ix(
      "start_duel_vs_bot",
      { ...asActor, player: playerPda, arena, program_identity: programIdentity },
      { picks, stake: new BN(STAKE.toString()) },
    ),
  ],
  `start_duel_vs_bot stake=${usdc(STAKE)} (ER${USE_SESSION ? ", session key" : ""})`,
);
p = (await decode(er, "Player", playerPda)).data;
const slot = p.active_slot;
log(`duel requested in arena slot ${slot}; waiting for the bot-deck VRF callback`);

let duel = await waitFor("bot deck VRF callback", 90, async () => {
  const d = (await decode(er, "Arena", arena)).data.duels[slot];
  return d.status !== 4 ? d : null;
});
log(`bot deck callback after ${((Date.now() - duelSentAt) / 1000).toFixed(1)}s -> status ${STATUS[duel.status]}`);
const cb = await findErSig(arena, `duel started slot=${slot}`);
if (cb) {
  printSig("bot_deck_callback (ER, VRF oracle)", cb.sig, true);
  log(`callback compute: ${cb.tx.meta.computeUnitsConsumed} CU`);
}
if (duel.status !== 2) throw new Error(`duel did not start: status ${STATUS[duel.status]}`);

const startTs = Number(num(duel.start_ts));
log(`player: ${duel.cards_a.map((c, i) => `${fmtCard(c)} ${duel.deck_a[i].direction > 0 ? "LONG" : "SHORT"}`).join(" | ")}`);
log(`bot   : ${duel.cards_b.map((c, i) => `${fmtCard(c)} ${duel.deck_b[i].direction > 0 ? "LONG" : "SHORT"}`).join(" | ")}`);
log(`start prices: ${duel.start_price.map((v, i) => `${ASSETS[i]} ${fmtPrice(num(v), i)}`).join(", ")}`);
log(`crank ${duel.crank.toBase58()}; duel ends at unix ${startTs + DUEL_DURATION_S}`);

// 5) Wait for the Hydra crank to settle (no manual settle while inside the window).
const crankDeadline = startTs + DUEL_DURATION_S + SETTLE_GRACE_S + 5;
let settled;
try {
  settled = await waitFor("crank settle", Math.max(10, crankDeadline - Date.now() / 1000), async () => {
    const d = (await decode(er, "Arena", arena)).data.duels[slot];
    return d.status === 3 ? d : null;
  }, 1000);
} catch (e) {
  log(`!! ${e.message}. Crank did not settle in time.`);
  const runs = await er.getSignaturesForAddress(duel.crank, { limit: 50 }, "confirmed");
  log(`crank account has ${runs.length} ER transactions (trigger runs + create)`);
  for (const r of runs.slice(0, 5)) log(`  ${r.signature} err=${JSON.stringify(r.err)}`);
  log("falling back to manual settle_duel (the duel is void if past the grace window)");
  await send(er, [player], [ix("settle_duel", { payer: player.publicKey, player: playerPda, arena, ...feeds, ...vaultAccounts }, { slot })], "settle_duel manual (ER)");
  settled = (await decode(er, "Arena", arena)).data.duels[slot];
}

const settle = await findErSig(arena, `duel settled slot=${slot}`);
if (settle) {
  const viaCrank = settle.tx.transaction.message.instructions.length > 1;
  printSig(`settle (${viaCrank ? "Hydra crank" : "manual"}) (ER)`, settle.sig, true);
  const settleTime = settle.tx.blockTime;
  if (settleTime) log(`settled ${settleTime - (startTs + DUEL_DURATION_S)}s after the duel end`);
}
const crankRuns = await er.getSignaturesForAddress(duel.crank, { limit: 100 }, "confirmed");
log(`crank transactions so far: ${crankRuns.length}`);

p = (await decode(er, "Player", playerPda)).data;
const tableAfter = await table();

// 6) sell_card: burn the last card for cUSDC by rarity.
const last = p.card_count - 1;
const SELL = [1n, 3n, 8n, 25n].map((v) => v * CUSDC);
if (p.card_count > 3) {
  const card = p.cards[last];
  const t = await table();
  await send(er, [actor], [ix("sell_card", { ...asActor, player: playerPda, arena }, { card_idx: last })], `sell_card ${fmtCard(card)} (ER)`);
  const gained = (await table()) - t;
  log(`sold for ${usdc(gained)} (expected ${usdc(SELL[card.rarity])})`);
  if (gained !== SELL[card.rarity]) throw new Error("sell_card paid the wrong amount");
}

// 7) Cash out the whole table, as the app does.
const out = await table();
const walletBefore = await walletUsdc();
if (!(await erDelegated(playerAta))) {
  await send(base, [player], [createAtaIdempotentIx(player.publicKey, player.publicKey, MINT), ...delegateOwnAtaIxs(player.publicKey, MINT, ER_VALIDATOR)], "open the wallet's cUSDC account on the ER (base)");
  await waitFor("wallet account on the ER", 60, () => erDelegated(playerAta));
}
await send(
  er,
  [actor],
  [ix("cash_out", { ...asActor, wallet_ata: playerAta, token_program: TOKEN_PROGRAM }, { amount: new BN(out.toString()) })],
  `cash_out ${usdc(out)} game account -> wallet (ER${USE_SESSION ? ", session key" : ""})`,
);
log(`game account ${usdc(await table())} · wallet copy on the ER ${usdc((await tokenAt(er, playerAta))?.amount ?? 0n)}`);
const withdrawAt = Date.now();
await send(base, [player], [createAtaIdempotentIx(player.publicKey, player.publicKey, MINT), ...withdrawIxs(player.publicKey, MINT, out, ER_VALIDATOR)], `eSPL withdraw ${usdc(out)} (base)`);
await waitFor("cUSDC back in the wallet", 120, async () => (await walletUsdc()) >= walletBefore + out, 1000);
log(`withdraw landed in the wallet ${((Date.now() - withdrawAt) / 1000).toFixed(1)}s after sending`);
await balances("after cash out");

console.log("\n================ RESULT ================");
console.log(`winner      : ${WINNER[settled.winner]}`);
console.log(`score player: ${num(settled.score_a)} bps   score bot: ${num(settled.score_b)} bps`);
console.log(`table cUSDC : ${usdc(tableBefore)} -> ${usdc(tableAfter)} (stake ${usdc(STAKE)})`);
console.log(`cashed out  : ${usdc(out)}`);
console.log(`stats       : wins ${p.wins}, losses ${p.losses}, duels ${p.duels_played}`);
console.log(`cards       : ${p.card_count}`);
console.log(`player SOL  : ${(await base.getBalance(player.publicKey)) / LAMPORTS_PER_SOL}`);
