// Transaction plumbing shared by every action: instruction building from the IDL,
// signing (wallet and/or session keypair) and sending with priority fee + rebroadcast.
// Same strategy as app/scripts/smoke-devnet.mjs, which was verified on devnet.
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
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

/** Builds an unsigned transaction with a fresh blockhash (and a priority fee on base). */
export async function build(
  network: Network,
  feePayer: PublicKey,
  instructions: TransactionInstruction[],
): Promise<{ tx: Transaction; lastValidBlockHeight: number }> {
  const conn = network === "er" ? er : base;
  const all =
    network === "er"
      ? instructions
      : [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }), ...instructions];
  const tx = new Transaction().add(...all);
  tx.feePayer = feePayer;
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  return { tx, lastValidBlockHeight };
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
    sig = await conn.sendRawTransaction(raw, { skipPreflight: false });
  } catch (e) {
    const logs: string[] = (e as { logs?: string[] }).logs ?? [];
    console.error(label, e, logs.join("\n"));
    const msg = (e as Error).message;
    throw new TxError(`${label}: ${reasonFromLogs(logs) ?? reasonFromCode(msg) ?? msg}`, logs);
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
    const built = await build(network, signers[0].publicKey, instructions);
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

/**
 * Builds every step, has the wallet sign them all in ONE popup when it
 * supports signAllTransactions (one popup per step otherwise), then sends them
 * in order, each after the previous one confirmed. The wallet pays every fee.
 * ER blockhashes were measured valid for >= 45 s, and base ones for ~60 s,
 * which covers the waits between steps. A step whose blockhash expired is not
 * retried: the caller re-runs the action.
 */
export async function sendBatch(wallet: TxSigner, steps: BatchStep[]): Promise<SentTx[]> {
  const built = await Promise.all(steps.map((s) => build(s.network, wallet.publicKey, s.instructions)));
  let txs = built.map((b) => b.tx);
  if (wallet.signAll && txs.length > 1) txs = await wallet.signAll(txs);
  else txs = await Promise.all(txs.map((tx) => wallet.sign(tx)));
  for (let i = 0; i < steps.length; i++) for (const c of steps[i].cosigners ?? []) txs[i] = await c.sign(txs[i]);

  const sent: SentTx[] = [];
  for (let i = 0; i < steps.length; i++) {
    await steps[i].before?.();
    const r = await submit(steps[i].network, txs[i], built[i].lastValidBlockHeight, steps[i].label);
    if (!r) throw new TxError(`${steps[i].label}: ${t("err.expired")}`);
    steps[i].after?.();
    sent.push(r);
  }
  return sent;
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
