// Guard: nothing the wallet signs may look like a drainer to Phantom.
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
// With --simulate it also simulates the entry and cash-out transactions on devnet with a
// throwaway wallet (airdropped), and fails if any inner instruction is a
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
import { base } from "../src/lib/chain";
import { CUSDC, CUSDC_MINT, DELEGATION_PROGRAM, PROGRAM_ID, SESSION_PROGRAM } from "../src/lib/config";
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

function checkStep(name: string, wallet: PublicKey, step: BatchStep) {
  checked++;
  if (step.network !== "base") fail(`${name}: "${step.label}" goes to the ER; the wallet must only sign base transactions`);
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
    for (const [label, funds] of fundsCases) {
      const w = Keypair.generate().publicKey;
      const { steps } = await buildOnboardSteps(w, state, null, funds);
      steps.forEach((s, i) => checkStep(`onboard(${state}, ${label}) step ${i + 1}`, w, s));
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
  const cash = await buildCashOutSteps(w, dummySession(), 1n);
  const steps = [...entry, ...cash];
  const { blockhash } = await base.getLatestBlockhash("confirmed");
  const watched = [playerAta(w), ataOf(CUSDC_MINT, w)];
  for (const [i, step] of steps.entries()) {
    const ixs: TransactionInstruction[] = [
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
      ...step.instructions,
    ];
    const msg = new TransactionMessage({ payerKey: w, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
    const tx = new VersionedTransaction(msg);
    const res = await base.simulateTransaction(tx, {
      sigVerify: false,
      replaceRecentBlockhash: true,
      innerInstructions: true,
      accounts: { encoding: "base64", addresses: watched.map((a) => a.toBase58()) },
    });
    const name = `simulated ${i < entry.length ? "entry" : "cash-out"} step ${i < entry.length ? i + 1 : i - entry.length + 1} ("${step.label}")`;
    checked++;
    if (res.value.err) {
      fail(`${name}: simulation failed ${JSON.stringify(res.value.err)}\n${(res.value.logs ?? []).slice(-6).join("\n")}`);
      continue;
    }
    const keys = msg.staticAccountKeys;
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
      `${name}: ok, ${res.value.unitsConsumed} CU, inner token ops: ${tokenOps.join(", ") || "none"}` +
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
console.log("OK: every wallet-signed transaction is a base transaction with no SPL approval of any kind");
process.exit(0);
