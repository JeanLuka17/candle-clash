// Transaction plumbing shared by every action: instruction building from the IDL,
// signing (wallet and/or session keypair) and sending with priority fee + rebroadcast.
// Same strategy as app/scripts/smoke-devnet.mjs, which was verified on devnet.
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import { BorshCoder, type Idl } from "@coral-xyz/anchor";
import idlJson from "../idl/candle_clash.json";
import sessionIdlJson from "../idl/gpl_session.json";
import { BASE_RPC, ER_RPC, PRIORITY_MICROLAMPORTS, PROGRAM_ID } from "./config";
import { t } from "./i18n";

type IdlAccountDef = {
  name: string;
  signer?: boolean;
  writable?: boolean;
  optional?: boolean;
  address?: string;
  accounts?: IdlAccountDef[];
};

export const idl = idlJson as unknown as Idl;
export const coder = new BorshCoder(idl);
export const sessionCoder = new BorshCoder(sessionIdlJson as unknown as Idl);

export const base = new Connection(BASE_RPC, "confirmed");
export const er = new Connection(ER_RPC, "confirmed");

export const pda = (seeds: (Buffer | Uint8Array)[], owner = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync(seeds, owner)[0];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Flattens IDL accounts (composite ones included) into AccountMetas. */
function metas(
  defs: IdlAccountDef[],
  given: Record<string, PublicKey>,
  prefix = "",
): { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] {
  return defs.flatMap((a) => {
    const name = prefix + a.name;
    if (a.accounts) return metas(a.accounts, given, `${name}.`);
    // An absent optional account (e.g. session_token) is passed as the program id.
    const key =
      given[name] ?? (a.address ? new PublicKey(a.address) : undefined) ?? (a.optional ? PROGRAM_ID : undefined);
    if (!key) throw new Error(`missing account ${name}`);
    const isOptionalPlaceholder = a.optional && !given[name];
    return [
      {
        pubkey: key,
        isSigner: !!a.signer,
        isWritable: !!a.writable && !isOptionalPlaceholder,
      },
    ];
  });
}

export function ix(
  name: string,
  given: Record<string, PublicKey>,
  args: Record<string, unknown> = {},
  extra: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = [],
): TransactionInstruction {
  const def = (idl.instructions as unknown as { name: string; accounts: IdlAccountDef[] }[]).find(
    (i) => i.name === name,
  );
  if (!def) throw new Error(`unknown instruction ${name}`);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [...metas(def.accounts, given), ...extra],
    data: coder.instruction.encode(name, args),
  });
}

/** Something that can sign: the wallet (async, may prompt) or a local keypair. */
export type TxSigner = {
  publicKey: PublicKey;
  sign: (tx: Transaction) => Promise<Transaction>;
  /** Several transactions in one wallet popup (Phantom signAllTransactions). */
  signAll?: (txs: Transaction[]) => Promise<Transaction[]>;
};

export const keypairSigner = (kp: Keypair): TxSigner => ({
  publicKey: kp.publicKey,
  sign: async (tx) => {
    tx.partialSign(kp);
    return tx;
  },
});

export type Network = "base" | "er";

export const explorerTx = (sig: string, network: Network) =>
  network === "er"
    ? `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(ER_RPC)}`
    : `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

export type SentTx = { sig: string; network: Network; label: string };

export class TxError extends Error {
  logs: string[];
  constructor(message: string, logs: string[] = []) {
    super(message);
    this.logs = logs;
  }
}

/** Short, user-facing reason from program logs (Anchor error message if present). */
function reasonFromLogs(logs: string[]): string | null {
  for (const l of logs) {
    const m = l.match(/Error Message: (.*?)\.?$/);
    if (m) return m[1];
  }
  return null;
}

/** The last program log lines, when no Anchor error message is there. */
function lastLogLines(logs: string[]): string | null {
  const useful = logs.filter((l) => !/^Program \w+ (invoke|success|consumed)/.test(l));
  return useful.length ? useful.slice(-2).join(" · ") : null;
}

/**
 * The ER rejects in preflight without logs ("custom program error: 0x178b"):
 * map the code to this program's IDL error message.
 */
function reasonFromCode(message: string): string | null {
  const m = message.match(/custom program error: 0x([0-9a-f]+)/i);
  if (!m) return null;
  const code = parseInt(m[1], 16);
  const err = (idl.errors ?? []).find((e) => e.code === code);
  return err?.msg ?? null;
}

/** The blockhash expired before the transaction could land (e.g. the user took long to sign). */
const isExpiredBlockhash = (msg: string) => /blockhash not found|block height exceeded|BlockhashNotFound/i.test(msg);

async function blockhashGone(conn: Connection, tx: Transaction, lastValidBlockHeight: number): Promise<boolean> {
  try {
    if ((await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) return true;
    return !(await conn.isBlockhashValid(tx.recentBlockhash!, { commitment: "confirmed" })).value;
  } catch {
    return false;
  }
}

/** Compute limit used to simulate; the sent transaction gets the measured units + margin. */
export const SIMULATION_CU_LIMIT = 1_400_000;
/** Limit for a simulated `units`: +20 % and 5 000 CU of margin, capped at the maximum. */
export const fitCuLimit = (units: number) => Math.min(SIMULATION_CU_LIMIT, Math.ceil(units * 1.2) + 5_000);

/**
 * The instructions as sent. On base (what the wallet signs, and Phantom
 * simulates) an explicit compute unit limit and price always come first.
 */
export const withBudget = (network: Network, instructions: TransactionInstruction[], cuLimit = SIMULATION_CU_LIMIT) =>
  network === "er"
    ? instructions
    : [
        ComputeBudgetProgram.setComputeUnitLimit({ units: cuLimit }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }),
        ...instructions,
      ];

/** Pure: an unsigned transaction for `blockhash`. */
export function assemble(
  network: Network,
  feePayer: PublicKey,
  instructions: TransactionInstruction[],
  blockhash: string,
  cuLimit?: number,
): Transaction {
  const tx = new Transaction().add(...withBudget(network, instructions, cuLimit));
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  return tx;
}

/** Builds an unsigned transaction with a fresh blockhash (compute budget on base). */
export async function build(
  network: Network,
  feePayer: PublicKey,
  instructions: TransactionInstruction[],
  cuLimit?: number,
): Promise<{ tx: Transaction; lastValidBlockHeight: number }> {
  const conn = network === "er" ? er : base;
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  return { tx: assemble(network, feePayer, instructions, blockhash, cuLimit), lastValidBlockHeight };
}

export type Simulation = { ok: boolean; units: number; logs: string[]; err: unknown };

/**
 * Simulates an UNSIGNED base transaction the way Phantom does before showing
 * it (sigVerify: false), on our own RPC.
 */
export async function simulateUnsigned(tx: Transaction): Promise<Simulation> {
  const res = await base.simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
  });
  const v = res.value;
  return { ok: !v.err, units: v.unitsConsumed ?? 0, logs: v.logs ?? [], err: v.err };
}

const simulationError = (label: string, sim: Simulation) =>
  new TxError(
    `${label}: ${t("err.simulation")} ${reasonFromLogs(sim.logs) ?? lastLogLines(sim.logs) ?? JSON.stringify(sim.err)}`,
    sim.logs,
  );

/**
 * Builds a base transaction ready for the wallet: simulated unsigned first,
 * then rebuilt with a compute limit fitted to the units it used. Never asks
 * anyone to sign something that would fail (Phantom flags what it cannot
 * simulate as "This dApp could be malicious").
 */
export async function prepare(
  feePayer: PublicKey,
  instructions: TransactionInstruction[],
): Promise<{ tx: Transaction; lastValidBlockHeight: number; sim: Simulation }> {
  const probe = await build("base", feePayer, instructions);
  const sim = await simulateUnsigned(probe.tx);
  if (!sim.ok) return { ...probe, sim };
  const tx = assemble("base", feePayer, instructions, probe.tx.recentBlockhash!, fitCuLimit(sim.units));
  return { tx, lastValidBlockHeight: probe.lastValidBlockHeight, sim };
}

/**
 * Sends a signed transaction and waits for confirmation, rebroadcasting on
 * base every 2 s. Returns null if its blockhash expired without landing.
 */
async function submit(
  network: Network,
  tx: Transaction,
  lastValidBlockHeight: number,
  label: string,
): Promise<SentTx | null> {
  const conn = network === "er" ? er : base;
  const raw = tx.serialize();
  let sig: string;
  try {
    // Preflight kept: on the ER it does not simulate, but errors are reported.
    sig = await conn.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: "confirmed" });
  } catch (e) {
    const msg = (e as Error).message;
    // Preflight refused it because the blockhash is gone: the caller re-signs.
    // Devnet's RPC often says only "Transaction simulation failed. Logs: []",
    // so ask the chain instead of trusting the wording.
    if (isExpiredBlockhash(msg) || (await blockhashGone(conn, tx, lastValidBlockHeight))) {
      console.warn(`${label}: blockhash expired before sending`, msg);
      return null;
    }
    // "Simulation failed ... Logs: []" hides the real logs: ask for them.
    let logs: string[] = (e as { logs?: string[] }).logs ?? [];
    if (!logs.length && e instanceof SendTransactionError) logs = (await e.getLogs(conn).catch(() => null)) ?? [];
    console.error(label, e, logs.join("\n"));
    const detail = reasonFromLogs(logs) ?? reasonFromCode(msg) ?? lastLogLines(logs) ?? msg;
    throw new TxError(`${label}: ${detail}`, logs);
  }
  while (true) {
    const { value } = await conn.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) {
      const t = await conn.getTransaction(sig, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      const logs = t?.meta?.logMessages ?? [];
      console.error(label, sig, logs.join("\n"));
      throw new TxError(`${label}: ${reasonFromLogs(logs) ?? JSON.stringify(st.err)}`, logs);
    }
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return { sig, network, label };
    }
    if ((await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) {
      console.warn(`${label}: ${sig} expired without landing`);
      return null;
    }
    if (network === "base") {
      await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
      await sleep(2000);
    } else {
      await sleep(300);
    }
  }
}

/**
 * Signs and sends. Retries with a fresh blockhash (max 3 attempts) if it
 * expired unlanded; retrying is safe because an expired transaction can never
 * land. The first signer is the fee payer. A wallet signer signs before
 * keypairs, so keypair signatures cover the exact message the wallet approved.
 */
export async function send(
  network: Network,
  signers: TxSigner[],
  instructions: TransactionInstruction[],
  label: string,
): Promise<SentTx> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let built: { tx: Transaction; lastValidBlockHeight: number };
    if (network === "base") {
      const p = await prepare(signers[0].publicKey, instructions);
      if (!p.sim.ok) throw simulationError(label, p.sim);
      built = p;
    } else {
      built = await build(network, signers[0].publicKey, instructions);
    }
    let tx = built.tx;
    for (const s of signers) tx = await s.sign(tx);
    const sent = await submit(network, tx, built.lastValidBlockHeight, label);
    if (sent) return sent;
  }
  throw new TxError(`${label}: did not land after 3 attempts`);
}

/** One step of a batch signed in a single wallet popup. */
export type BatchStep = {
  network: Network;
  instructions: TransactionInstruction[];
  label: string;
  /** Local keypairs that co-sign after the wallet. */
  cosigners?: TxSigner[];
  /** Awaited before sending this step (e.g. until the ER sees an earlier base step). */
  before?: () => Promise<void>;
  /** Run once this step confirmed, before the next one is sent. */
  after?: () => void;
};

/** Told when a batch must be signed again (its blockhash expired); the UI shows it. */
let batchNotice: ((message: string) => void) | null = null;
export const setBatchNotice = (fn: ((message: string) => void) | null) => {
  batchNotice = fn;
};

const MAX_SIGN_ROUNDS = 3;

/**
 * Wallet batches, following Phantom's guidance for transactions it can
 * simulate (docs.phantom.com, domain and transaction warnings):
 *  - every step is a base transaction, simulated UNSIGNED on our RPC
 *    (sigVerify: false) before the wallet sees it, with an explicit compute
 *    unit limit (fitted to the simulation) and price;
 *  - the wallet signs FIRST (signTransaction / signAllTransactions, never
 *    signAndSend); a local co-signer, if any, signs the message the wallet
 *    returned; we send it through our RPC with preflight;
 *  - only steps that simulate now are signed together, in ONE popup: a step
 *    that only works after an earlier one lands is signed in a later popup;
 *    if the first pending step does not simulate, nothing is signed.
 * Steps are sent in order, each after the previous one confirmed. Base
 * blockhashes last ~60-90 s: if the user takes longer, the unsent step is
 * rebuilt and signed again (up to 3 times). Safe: an expired transaction can
 * never land, and the steps that did land are not resent.
 */
export async function sendBatch(wallet: TxSigner, steps: BatchStep[]): Promise<SentTx[]> {
  // Keep retry messages with the wallet that started this batch.
  const notice = batchNotice;
  const sent: SentTx[] = [];
  let next = 0;
  let expiries = 0;
  for (let round = 1; next < steps.length; round++) {
    const todo = steps.slice(next);
    if (todo.some((s) => s.network !== "base")) throw new TxError(`${todo[0].label}: wallet steps must be base transactions`);
    const prepared = await Promise.all(todo.map((s) => prepare(wallet.publicKey, s.instructions)));
    const ready = prepared.findIndex((p) => !p.sim.ok);
    if (ready === 0) throw simulationError(todo[0].label, prepared[0].sim);
    const count = ready < 0 ? todo.length : ready;
    if (round > 1 && count > 0 && expiries === 0) notice?.(t("err.nextPopup"));

    let txs = prepared.slice(0, count).map((p) => p.tx);
    if (wallet.signAll && txs.length > 1) txs = await wallet.signAll(txs);
    else txs = await Promise.all(txs.map((tx) => wallet.sign(tx)));
    for (let i = 0; i < count; i++) for (const c of todo[i].cosigners ?? []) txs[i] = await c.sign(txs[i]);

    let expired = false;
    for (let i = 0; i < count; i++) {
      await todo[i].before?.();
      const r = await submit("base", txs[i], prepared[i].lastValidBlockHeight, todo[i].label);
      if (!r) {
        expired = true; // re-sign from this step
        break;
      }
      todo[i].after?.();
      sent.push(r);
      next++;
    }
    if (expired) {
      if (++expiries >= MAX_SIGN_ROUNDS) throw new TxError(`${steps[next].label}: ${t("err.expired")}`);
      notice?.(t("err.expiredRetry", { n: expiries + 1, max: MAX_SIGN_ROUNDS }));
    } else {
      expiries = 0;
    }
  }
  return sent;
}

/** Signs with local keypairs and sends once (no retry): for best-effort housekeeping. */
export async function sendSignedOnce(
  tx: Transaction,
  lastValidBlockHeight: number,
  signers: TxSigner[],
  label: string,
): Promise<SentTx | null> {
  for (const s of signers) tx = await s.sign(tx);
  return submit("base", tx, lastValidBlockHeight, label);
}

/** Whether the ER holds `account` as delegated (projected eSPL token accounts included). */
export async function isDelegatedOnEr(account: PublicKey): Promise<boolean> {
  const res = await fetch(ER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus", params: [account.toBase58()] }),
  });
  const json = (await res.json()) as { result?: { isDelegated?: boolean } };
  return !!json.result?.isDelegated;
}

/** Polls `check` until it returns a value or `timeoutS` elapses. */
export async function waitFor<T>(
  what: string,
  timeoutS: number,
  check: () => Promise<T | null | undefined | false>,
  everyMs = 500,
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutS * 1000) {
    const v = await check();
    if (v) return v;
    await sleep(everyMs);
  }
  throw new Error(t("err.timeout", { what }));
}
