// Guard for the cUSDC flow. The optional, non-financial World Boss signs
// directly on the ER and is checked separately by smoke-world-boss.mjs.
//
// Builds, with the app's own code (src/lib/game.ts), every transaction the
// wallet can be asked to sign, in every funds situation, and fails if one:
//  - goes to the Ephemeral Rollup (Phantom simulates against base, where ER
//    transactions fail and get flagged);
//  - contains an SPL Token / Token-2022 instruction at the top level (Approve,
//    ApproveChecked, SetAuthority, Revoke... the wallet never needs one);
//  - calls a program outside the allowlist, or an eSPL instruction other than
//    init eATA / delegate eATA / shuttle deposit / shuttle withdraw;
//  - touches an eATA other than the wallet's own or its game account's;
//  - deposits anywhere but the wallet's own game account, or withdraws
//    anywhere but the wallet's own token account.
// It also checks the source: every ER `send` in game.ts is signed by the
// session keypair, and App.tsx hands the wallet only to the vetted builders.
//
// Phantom's rules for transactions it can simulate (added 2026-12-16, after
// "Request blocked: This dApp could be malicious" on Phantom mobile):
//  - ONE signer: the wallet. The only exception is the transaction made of
//    create_session_v2 alone, which the program makes the new session key
//    co-sign: exactly [wallet, session key], wallet first (fee payer);
//  - explicit compute budget: SetComputeUnitLimit then SetComputeUnitPrice
//    first, and no other compute budget instruction;
//  - source: no signAndSendTransaction; sendBatch simulates (prepare) before
//    the wallet signs and aborts if the first step fails; the first send uses
//    preflight.
//
// With --simulate it also simulates, with the app's own prepare() (the exact
// legacy transaction the wallet would sign, sigVerify: false), the entry, the
// session renewal and the cash-out transactions on devnet with a throwaway
// wallet (airdropped), and fails if one does not simulate, or if any inner instruction is a
// Token Approve / ApproveChecked / SetAuthority / Revoke / CloseAccount, or if
// the wallet's token account ends with a delegate, a close authority or
// another owner.
//
// Run: node app/scripts/check-wallet-txs.mjs [--simulate]
import fs from "node:fs";
import path from "node:path";
import {
  ComputeBudgetProgram,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { assemble, base, prepare } from "../src/lib/chain";
import { CUSDC, CUSDC_MINT, DELEGATION_PROGRAM, PROGRAM_ID, SESSION_PROGRAM } from "../src/lib/config";
import { createSessionIx } from "../src/lib/session";
import { ATA_PROGRAM, ESPL_PROGRAM, TOKEN_PROGRAM, ataOf, decodeTokenAccount, ephemeralAta } from "../src/lib/espl";
import {
  buildCashOutSteps,
  buildOnboardSteps,
  depositAllStep,
  gameAddress,
  gameAta,
  getTestUsdcStep,
  playerAta,
  type BaseState,
  type Funds,
} from "../src/lib/game";
import type { BatchStep } from "../src/lib/chain";

const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ALLOWED = new Map<string, string>([
  [ComputeBudgetProgram.programId.toBase58(), "ComputeBudget"],
  [SystemProgram.programId.toBase58(), "System"],
  [ATA_PROGRAM.toBase58(), "AssociatedToken"],
  [PROGRAM_ID.toBase58(), "CandleClash"],
  [SESSION_PROGRAM.toBase58(), "SessionKeys"],
  [ESPL_PROGRAM.toBase58(), "EphemeralSplToken"],
]);
/** eSPL instructions the wallet may sign: init eATA, delegate eATA, shuttle deposit, shuttle withdraw. */
const ESPL_ALLOWED = new Set([0, 4, 24, 26]);
const TOKEN_NAMES: Record<number, string> = {
  3: "Transfer",
  4: "Approve",
  5: "Revoke",
  6: "SetAuthority",
  9: "CloseAccount",
  12: "TransferChecked",
  13: "ApproveChecked",
};
/** Inner token instructions that hand control of an account to someone else. */
const TOKEN_BANNED = new Set([4, 5, 6, 9, 13]);

/** cash out's ER step is signed by the session key inside `before`, never by the wallet. */
const dummySession = () => ({ keypair: Keypair.generate(), token: Keypair.generate().publicKey, validUntil: 0 }) as never;

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);
let checked = 0;

const COMPUTE_BUDGET = ComputeBudgetProgram.programId;
const DUMMY_BLOCKHASH = "11111111111111111111111111111111";
const isCreateSession = (ix: TransactionInstruction) =>
  ix.programId.equals(SESSION_PROGRAM) && Buffer.from(ix.data.subarray(0, 8)).equals(createSessionIx(PublicKey.default).ix.data.subarray(0, 8));

/** Phantom's rules: who signs, and the compute budget, on the transaction as the app assembles it. */
function checkSigners(name: string, wallet: PublicKey, step: BatchStep) {
  if (step.instructions.some((ix) => ix.programId.equals(COMPUTE_BUDGET)))
    fail(`${name}: the step adds its own compute budget instruction (the app sets limit and price)`);
  const tx = assemble(step.network, wallet, step.instructions, DUMMY_BLOCKHASH);
  const [lim, price] = tx.instructions;
  if (!lim?.programId.equals(COMPUTE_BUDGET) || lim.data[0] !== 2) fail(`${name}: first instruction is not SetComputeUnitLimit`);
  if (!price?.programId.equals(COMPUTE_BUDGET) || price.data[0] !== 3) fail(`${name}: second instruction is not SetComputeUnitPrice`);
  const msg = tx.compileMessage();
  const signers = msg.accountKeys.slice(0, msg.header.numRequiredSignatures);
  if (!signers[0]?.equals(wallet)) fail(`${name}: the wallet is not the first signer / fee payer`);
  const own = step.instructions;
  const sessionOnly = own.length === 1 && isCreateSession(own[0]);
  const expected = sessionOnly ? 2 : 1;
  if (signers.length !== expected)
    fail(
      `${name}: ${signers.length} signers (${signers.map((k) => k.toBase58().slice(0, 6)).join(", ")}); ` +
        (sessionOnly ? "create_session_v2 alone needs exactly wallet + session key" : "only the wallet may sign"),
    );
  if ((step.cosigners?.length ?? 0) !== expected - 1) fail(`${name}: ${step.cosigners?.length ?? 0} co-signers, expected ${expected - 1}`);
  if (sessionOnly && step.cosigners?.[0] && !signers[1]?.equals(step.cosigners[0].publicKey))
    fail(`${name}: the co-signer is not the new session key`);
  if (!sessionOnly && own.some(isCreateSession)) fail(`${name}: create_session_v2 shares its transaction with other instructions`);
}

function checkStep(name: string, wallet: PublicKey, step: BatchStep) {
  checked++;
  if (step.network !== "base") fail(`${name}: "${step.label}" goes to the ER; the wallet must only sign base transactions`);
  else checkSigners(name, wallet, step);
  for (const [i, ix] of step.instructions.entries()) {
    const program = ix.programId.toBase58();
    if (ix.programId.equals(TOKEN_PROGRAM) || ix.programId.equals(TOKEN_2022)) {
      fail(`${name}: instruction ${i} is SPL Token ${TOKEN_NAMES[ix.data[0]] ?? `op ${ix.data[0]}`}`);
      continue;
    }
    if (!ALLOWED.has(program)) fail(`${name}: instruction ${i} calls ${program}, not in the allowlist`);
    if (ix.programId.equals(ESPL_PROGRAM)) {
      if (!ESPL_ALLOWED.has(ix.data[0])) fail(`${name}: eSPL instruction ${ix.data[0]} is not allowed`);
      if (ix.data[0] === 0 || ix.data[0] === 4) {
        // init eATA: [eata, payer, owner, mint, ...]; delegate eATA: [payer, eata, ...]
        const eata = ix.keys[ix.data[0] === 0 ? 0 : 1].pubkey;
        const mine = [ephemeralAta(wallet, CUSDC_MINT), ephemeralAta(gameAddress(wallet), CUSDC_MINT)];
        if (!mine.some((m) => m.equals(eata))) fail(`${name}: eSPL ${ix.data[0]} touches eATA ${eata.toBase58()}, not the wallet's or its game account's`);
      }
      if (ix.data[0] === 26 && !ix.keys[13].pubkey.equals(playerAta(wallet)))
        fail(`${name}: withdraw destination is not the wallet's own token account`);
      if (ix.data[0] === 24) {
        // [..13 shuttle head.., destination, mint, token program, global vault, source, vault ATA]
        const destination = ix.keys[13].pubkey;
        const source = ix.keys[17].pubkey;
        if (!destination.equals(gameAta(wallet))) fail(`${name}: deposit destination ${destination.toBase58()} is not the game account`);
        if (!source.equals(playerAta(wallet))) fail(`${name}: deposit source is not the wallet's own token account`);
        // eSPL only projects the balance onto an ATA that exists on base.
        const created = step.instructions
          .slice(0, i)
          .some((p) => p.programId.equals(ATA_PROGRAM) && p.keys[1]?.pubkey.equals(destination));
        if (!created) fail(`${name}: the game account is not created on base before the deposit`);
      }
    }
  }
}

// ------------------------------------------------------------- static checks
const empty: Funds = { wallet: null, table: null, inTransit: 0n, faucet: null, vault: null };
const fundsCases: [string, Funds][] = [
  ["new wallet", empty],
  ["50 cUSDC in the wallet", { ...empty, wallet: 50n * CUSDC }],
  ["faucet used up, nothing to deposit", { ...empty, wallet: 0n, faucet: { claims: 3, lastClaimTs: 0 } }],
  ["faucet cooling down", { ...empty, wallet: 0n, faucet: { claims: 1, lastClaimTs: Math.floor(Date.now() / 1000) } }],
  ["table already open", { ...empty, wallet: 0n, table: 80n * CUSDC }],
];
const states: BaseState[] = ["missing", "created", "delegated"];

async function staticChecks() {
  for (const state of states)
    for (const [label, funds] of fundsCases)
      for (const renewing of [false, true]) {
        // Renewing: an old session key exists (its lamports go back in a transaction the wallet never signs).
        const w = Keypair.generate().publicKey;
        const { steps } = await buildOnboardSteps(w, state, renewing ? dummySession() : null, funds);
        steps.forEach((s, i) => checkStep(`onboard(${state}, ${label}${renewing ? ", renewing" : ""}) step ${i + 1}`, w, s));
      }
  {
    // A new wallet: 2 steps (open the wallet's account on the ER, withdraw).
    const w = Keypair.generate().publicKey;
    const steps = await buildCashOutSteps(w, dummySession(), 50n * CUSDC);
    if (steps.length !== 2) fail(`cashOut(new wallet): expected 2 steps, got ${steps.length}`);
    steps.forEach((s, i) => checkStep(`cashOut(new wallet) step ${i + 1}`, w, s));
  }
  for (const [label, funds] of fundsCases) {
    const w = Keypair.generate().publicKey;
    checkStep(`getTestUsdc(${label})`, w, getTestUsdcStep(w, funds));
    if ((funds.wallet ?? 0n) > 0n) checkStep(`depositAll(${label})`, w, depositAllStep(w, funds));
  }

  // Source: ER sends are session-signed; the wallet only reaches the vetted builders.
  const src = (f: string) => fs.readFileSync(path.join(process.cwd(), "src", f), "utf8");
  const game = src("lib/game.ts");
  for (const m of game.matchAll(/send\(\s*"(base|er)",\s*\[([^\]]*)\]/g)) {
    if (m[1] !== "er" || !/^\s*keypairSigner\(s\.keypair\)\s*$/.test(m[2]))
      fail(`game.ts: send("${m[1]}", [${m[2].trim()}]) is not a session-signed ER transaction`);
  }
  const batchers = [...game.matchAll(/export (?:async function|const) (\w+)[^\n]*\n?[^\n]*sendBatch\(/g)].map((m) => m[1]);
  const allowedBatchers = ["onboard", "getTestUsdc", "depositAll", "cashOut"];
  for (const b of batchers) if (!allowedBatchers.includes(b)) fail(`game.ts: ${b} sends a wallet batch but is not checked here`);
  const app = src("App.tsx");
  const walletUses = (app.match(/walletSigner\(/g) ?? []).length;
  const vetted = ["onboard", "await fn", "cashOut"].reduce(
    (n, f) => n + (app.match(new RegExp(`${f.replace(" ", "\\s+")}\\(walletSigner\\(`, "g")) ?? []).length,
    0,
  );
  if (walletUses !== vetted) fail(`App.tsx: walletSigner is used ${walletUses} times, only ${vetted} through vetted builders`);
  for (const m of app.matchAll(/cashier\("(\w+)",\s*\(w, f\) => (\w+)\(/g))
    if (!allowedBatchers.includes(m[2])) fail(`App.tsx: cashier("${m[1]}") calls ${m[2]}, not a vetted builder`);
  // Phantom: sign with signTransaction / signAllTransactions, send through our RPC with preflight.
  const all = ["App.tsx", "lib/phantom.ts", "lib/chain.ts", "lib/game.ts", "lib/session.ts"].map(src).join("\n");
  if (/\.signAndSend\w*\s*\(|["'`]signAndSend\w*["'`]|\bsignAndSend\w*\s*:/.test(all)) fail("app code uses signAndSendTransaction: sign with signTransaction and send through our RPC");
  const chain = src("lib/chain.ts");
  const batch = chain.slice(chain.indexOf("export async function sendBatch"), chain.indexOf("export async function sendSignedOnce"));
  const iPrepare = batch.indexOf("prepare(");
  const iSign = batch.search(/signAll\(|\.sign\(tx\)/);
  if (iPrepare < 0 || iSign < 0 || iPrepare > iSign) fail("chain.ts: sendBatch does not simulate (prepare) before the wallet signs");
  if (!/ready === 0\) throw simulationError/.test(batch)) fail("chain.ts: sendBatch does not abort when the first step fails simulation");
  if (!/sendRawTransaction\(raw, \{ skipPreflight: false/.test(chain)) fail("chain.ts: the first send skips preflight");
  if (/\b(approveIx|approveCheckedIx|revokeIx|setAuthorityIx|createApprove\w*|createRevoke\w*|createSetAuthority\w*)\b/.test(game + app + src("lib/espl.ts")))
    fail("app code still references an approve / revoke / set-authority builder");
}

// --------------------------------------------------------- devnet simulation
async function simulate() {
  const wallet = Keypair.generate();
  const w = wallet.publicKey;
  const sig = await base.requestAirdrop(w, 0.1 * LAMPORTS_PER_SOL);
  for (let i = 0; i < 60 && (await base.getBalance(w, "confirmed")) === 0; i++) await new Promise((r) => setTimeout(r, 1000));
  if ((await base.getBalance(w, "confirmed")) === 0) throw new Error(`airdrop ${sig} did not arrive`);
  const { steps: entry } = await buildOnboardSteps(w, "missing", null, empty);
  const { steps: renewal } = await buildOnboardSteps(w, "delegated", dummySession(), { ...empty, table: 1n });
  const cash = await buildCashOutSteps(w, dummySession(), 1n);
  const runs: [string, BatchStep][] = [
    ...entry.map((s, i): [string, BatchStep] => [`entry step ${i + 1}`, s]),
    ...renewal.map((s, i): [string, BatchStep] => [`session renewal step ${i + 1}`, s]),
    ...cash.map((s, i): [string, BatchStep] => [`cash-out step ${i + 1}`, s]),
  ];
  const watched = [playerAta(w), ataOf(CUSDC_MINT, w)];
  for (const [label, step] of runs) {
    const name = `simulated ${label} ("${step.label}")`;
    checked++;
    checkSigners(name, w, step);
    // The exact legacy transaction the wallet would sign, built and simulated by the app.
    const { tx, sim } = await prepare(w, step.instructions);
    if (!sim.ok) {
      fail(`${name}: simulation failed ${JSON.stringify(sim.err)}\n${sim.logs.slice(-6).join("\n")}`);
      continue;
    }
    const msg = tx.compileMessage();
    const res = await base.simulateTransaction(new VersionedTransaction(msg), {
      sigVerify: false,
      replaceRecentBlockhash: true,
      innerInstructions: true,
      accounts: { encoding: "base64", addresses: watched.map((a) => a.toBase58()) },
    });
    if (res.value.err) {
      fail(`${name}: simulation with the fitted compute limit failed ${JSON.stringify(res.value.err)}`);
      continue;
    }
    const keys = msg.accountKeys;
    const inner = (res.value.innerInstructions ?? []).flatMap((g) => g.instructions);
    const tokenOps: string[] = [];
    for (const ixn of inner) {
      const program = keys[ixn.programIdIndex];
      if (!program || !(program.equals(TOKEN_PROGRAM) || program.equals(TOKEN_2022))) continue;
      const op = bs58.decode((ixn as { data: string }).data)[0];
      tokenOps.push(TOKEN_NAMES[op] ?? `op${op}`);
      if (TOKEN_BANNED.has(op)) fail(`${name}: inner SPL Token ${TOKEN_NAMES[op]}`);
    }
    const acc = res.value.accounts?.[0];
    if (acc) {
      const data = Buffer.from(acc.data[0], "base64");
      const st = decodeTokenAccount(data);
      if (st.delegate) fail(`${name}: the wallet's token account ends with a delegate`);
      if (data.readUInt32LE(129) !== 0) fail(`${name}: the wallet's token account ends with a close authority`);
      if (!new PublicKey(data.subarray(32, 64)).equals(w)) fail(`${name}: the wallet's token account changed owner`);
    }
    console.log(
      `${name}: ok, ${res.value.unitsConsumed} CU (limit ${tx.instructions[0].data.readUInt32LE(1)}), signers ${msg.header.numRequiredSignatures}, inner token ops: ${tokenOps.join(", ") || "none"}` +
        (acc ? `, wallet token account after: ${decodeTokenAccount(Buffer.from(acc.data[0], "base64")).amount} base units, no delegate` : ""),
    );
  }
}

/**
 * The guard must catch what Phantom blocked on 2026-12-15: the old entry's
 * third step, an SPL Approve of the wallet's token account to the session key,
 * sent to the ER. Built by hand (the app no longer has a builder for it).
 */
function selfTest() {
  const w = Keypair.generate().publicKey;
  const session = Keypair.generate().publicKey;
  const data = Buffer.alloc(9);
  data[0] = 4; // Approve
  data.writeBigUInt64LE(100n * CUSDC, 1);
  const oldApprove: BatchStep = {
    network: "er",
    label: "old entry step 3 (approve session key)",
    instructions: [
      {
        programId: TOKEN_PROGRAM,
        keys: [
          { pubkey: playerAta(w), isSigner: false, isWritable: true },
          { pubkey: session, isSigner: false, isWritable: false },
          { pubkey: w, isSigner: true, isWritable: false },
        ],
        data,
      } as TransactionInstruction,
    ],
  };
  // The renewal Phantom mobile blocked on 2026-12-16: create_session_v2 plus the
  // old session key's sweep in ONE transaction, three signers.
  const oldKey = Keypair.generate();
  const { ix: sessionIx, session: newSession } = createSessionIx(w);
  const oldRenewal: BatchStep = {
    network: "base",
    label: "old renewal (session + sweep, 3 signers)",
    instructions: [sessionIx, SystemProgram.transfer({ fromPubkey: oldKey.publicKey, toPubkey: w, lamports: 5_000_000 })],
    cosigners: [
      { publicKey: newSession.keypair.publicKey, sign: async (tx) => tx },
      { publicKey: oldKey.publicKey, sign: async (tx) => tx },
    ],
  };
  const beforeRenewal = failures.length;
  checkStep("self-test", w, oldRenewal);
  const caughtRenewal = failures.splice(beforeRenewal);
  checked--;
  if (!caughtRenewal.some((f) => f.includes("3 signers")))
    fail(`self-test: the guard did not flag the old 3-signer renewal (${caughtRenewal.join(" | ")})`);
  else console.log(`self-test: the old 3-signer session renewal is flagged (${caughtRenewal.length} reasons)`);

  const before = failures.length;
  checkStep("self-test", w, oldApprove);
  const caught = failures.splice(before);
  checked--;
  if (!caught.some((f) => f.includes("goes to the ER")) || !caught.some((f) => f.includes("SPL Token Approve")))
    fail(`self-test: the guard did not flag the old approve step (${caught.join(" | ")})`);
  else console.log(`self-test: the old entry's approve step is flagged (${caught.length} reasons)`);
}

selfTest();
await staticChecks();
console.log(`static: ${checked} wallet-signed transactions checked`);
if (process.argv.includes("--simulate")) await simulate();
if (failures.length) {
  console.error(`\nFAIL (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(
  "OK: every cUSDC wallet-signed transaction is a base transaction with no SPL approval of any kind, the wallet as its only signer " +
    "(session creation: wallet first + session key), an explicit compute budget, simulated before signing",
);
process.exit(0);
