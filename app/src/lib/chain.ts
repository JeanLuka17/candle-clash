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

/**
 * Signs and sends. Base layer: priority fee, rebroadcast every 2 s until
 * confirmed, retry with a fresh blockhash (max 3 attempts) if it expired
 * unlanded; retrying is safe because an expired transaction can never land.
 * The first signer is the fee payer. A wallet signer signs before keypairs,
 * so keypair signatures cover the exact message the wallet approved.
 */
export async function send(
  network: Network,
  signers: TxSigner[],
  instructions: TransactionInstruction[],
  label: string,
): Promise<SentTx> {
  const conn = network === "er" ? er : base;
  const all =
    network === "er"
      ? instructions
      : [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }), ...instructions];

  for (let attempt = 1; attempt <= 3; attempt++) {
    let tx = new Transaction().add(...all);
    tx.feePayer = signers[0].publicKey;
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    for (const s of signers) tx = await s.sign(tx);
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
        console.warn(`${label}: ${sig} expired without landing, retry ${attempt + 1}`);
        break;
      }
      if (network === "base") {
        await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
        await sleep(2000);
      } else {
        await sleep(300);
      }
    }
  }
  throw new TxError(`${label}: did not land after 3 attempts`);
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
