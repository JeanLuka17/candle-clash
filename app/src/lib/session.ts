// Session keys (gpl_session V2): the wallet signs once to authorize a local
// keypair that can call open_pack / start_duel_vs_bot / cancel_* for this
// program only, until `valid_until`. The program checks the token on chain.
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { assemble, base, fitCuLimit, keypairSigner, pda, prepare, sendSignedOnce, sessionCoder, type SentTx } from "./chain";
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
  try {
    const raw = localStorage.getItem(storageKey(wallet));
    if (!raw) return null;
    const { secret, validUntil } = JSON.parse(raw) as { secret: number[]; validUntil: number };
    if (!Number.isSafeInteger(validUntil)) return null;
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

// Keep the same one-minute renewal margin on first load and in an open tab.
export const sessionUsable = (session: StoredSession, now: number) => now < session.validUntil - 60;

/** Usable if not about to expire and its token exists on base. */
export async function isSessionLive(wallet: PublicKey, s: StoredSession | null): Promise<boolean> {
  if (!s || !sessionUsable(s, Date.now() / 1000)) return false;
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
 * new session does not strand its top-up. Its OWN transaction, signed and paid
 * by the old key alone: the wallet never signs it (one signer per wallet
 * transaction). Moves the whole balance minus the fee, leaving the key at 0.
 * Best effort: a failure only leaves ~0.005 devnet SOL on the old key.
 */
export async function sweepOldSession(old: StoredSession, wallet: PublicKey): Promise<SentTx | null> {
  const from = old.keypair.publicKey;
  const lamports = await base.getBalance(from, "confirmed");
  if (lamports === 0) return null;
  const transfer = (n: number) => [SystemProgram.transfer({ fromPubkey: from, toPubkey: wallet, lamports: n })];
  const probe = await prepare(from, transfer(1));
  if (!probe.sim.ok) return null;
  const limit = fitCuLimit(probe.sim.units);
  const sized = assemble("base", from, transfer(1), probe.tx.recentBlockhash!, limit);
  const fee = (await base.getFeeForMessage(sized.compileMessage(), "confirmed")).value;
  if (fee === null || lamports <= fee) return null;
  const tx = assemble("base", from, transfer(lamports - fee), probe.tx.recentBlockhash!, limit);
  return sendSignedOnce(tx, probe.lastValidBlockHeight, [keypairSigner(old.keypair)], "Sweep old session key");
}
