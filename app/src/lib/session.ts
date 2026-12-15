// Session keys (gpl_session V2): the wallet signs once to authorize a local
// keypair that can call open_pack / start_duel_vs_bot / cancel_* for this
// program only, until `valid_until`. The program checks the token on chain.
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { base, pda, sessionCoder } from "./chain";
import { PROGRAM_ID, SESSION_PROGRAM, SESSION_TOPUP_LAMPORTS, SESSION_VALIDITY_S } from "./config";

export type StoredSession = {
  keypair: Keypair;
  token: PublicKey;
  validUntil: number;
};

const storageKey = (wallet: PublicKey) => `candle-clash:session:${wallet.toBase58()}`;

export const sessionTokenAddress = (session: PublicKey, authority: PublicKey) =>
  pda(
    [Buffer.from("session_token_v2"), PROGRAM_ID.toBuffer(), session.toBuffer(), authority.toBuffer()],
    SESSION_PROGRAM,
  );

/**
 * The session secret lives in localStorage: it is a temporary hot key, only
 * valid for this program and this wallet's Player, and it expires.
 */
export function loadSession(wallet: PublicKey): StoredSession | null {
  const raw = localStorage.getItem(storageKey(wallet));
  if (!raw) return null;
  try {
    const { secret, validUntil } = JSON.parse(raw) as { secret: number[]; validUntil: number };
    const keypair = Keypair.fromSecretKey(Uint8Array.from(secret));
    return { keypair, token: sessionTokenAddress(keypair.publicKey, wallet), validUntil };
  } catch {
    return null;
  }
}

export function saveSession(wallet: PublicKey, s: StoredSession) {
  localStorage.setItem(
    storageKey(wallet),
    JSON.stringify({ secret: Array.from(s.keypair.secretKey), validUntil: s.validUntil }),
  );
}

export function clearSession(wallet: PublicKey) {
  localStorage.removeItem(storageKey(wallet));
}

/** Usable if not about to expire and its token exists on base. */
export async function isSessionLive(wallet: PublicKey, s: StoredSession | null): Promise<boolean> {
  if (!s || s.validUntil - 60 < Date.now() / 1000) return false;
  const info = await base.getAccountInfo(s.token, "confirmed");
  return !!info && info.owner.equals(SESSION_PROGRAM) && !!wallet;
}

/** create_session_v2: the wallet is authority and fee payer, the new key co-signs. */
export function createSessionIx(wallet: PublicKey): { ix: TransactionInstruction; session: StoredSession } {
  const keypair = Keypair.generate();
  const token = sessionTokenAddress(keypair.publicKey, wallet);
  const validUntil = Math.floor(Date.now() / 1000) + SESSION_VALIDITY_S;
  const ix = new TransactionInstruction({
    programId: SESSION_PROGRAM,
    keys: [
      { pubkey: token, isSigner: false, isWritable: true },
      { pubkey: keypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: wallet, isSigner: true, isWritable: true }, // fee_payer
      { pubkey: wallet, isSigner: true, isWritable: false }, // authority
      { pubkey: PROGRAM_ID, isSigner: false, isWritable: false }, // target_program
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: sessionCoder.instruction.encode("create_session_v2", {
      top_up: true,
      valid_until: new BN(validUntil),
      lamports: new BN(SESSION_TOPUP_LAMPORTS),
    }),
  });
  return { ix, session: { keypair, token, validUntil } };
}

/**
 * Returns the lamports left on a previous session key to the wallet, so each
 * new session does not strand its top-up. The old key signs; the wallet pays fees.
 */
export async function sweepIx(old: StoredSession | null, wallet: PublicKey) {
  if (!old) return null;
  const lamports = await base.getBalance(old.keypair.publicKey, "confirmed");
  if (lamports === 0) return null;
  return SystemProgram.transfer({ fromPubkey: old.keypair.publicKey, toPubkey: wallet, lamports });
}
