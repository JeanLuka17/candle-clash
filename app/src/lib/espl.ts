// The few Ephemeral SPL Token instructions the app needs, ported from
// @magicblock-labs/ephemeral-rollups-sdk 0.18.2 (instructions/ephemeral-spl-token-program).
// That SDK pulls heavy dependencies and a second @solana/web3.js, so these
// builders are copied instead; spikes/cusdc/check-espl.mjs verifies that they
// produce byte-identical instructions to the SDK's `delegateSpl` / `withdrawSpl`.
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const ESPL_PROGRAM = new PublicKey("SPLxh1LVZzEkX99H6rqYizhytLWPZVV296zyYDPagv2");
export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const DLP = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");

const find = (seeds: (Buffer | Uint8Array)[], program: PublicKey) =>
  PublicKey.findProgramAddressSync(seeds, program)[0];

/** Associated token account (off-curve owners allowed). */
export const ataOf = (mint: PublicKey, owner: PublicKey) =>
  find([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), mint.toBuffer()], ATA_PROGRAM);

export const ephemeralAta = (owner: PublicKey, mint: PublicKey) =>
  find([owner.toBuffer(), mint.toBuffer()], ESPL_PROGRAM);
const globalVault = (mint: PublicKey) => find([mint.toBuffer()], ESPL_PROGRAM);
const rentPda = () => find([Buffer.from("rent")], ESPL_PROGRAM);
const shuttleEphemeralAta = (owner: PublicKey, mint: PublicKey, id: number) => {
  const seed = Buffer.alloc(4);
  seed.writeUInt32LE(id, 0);
  return find([owner.toBuffer(), mint.toBuffer(), seed], ESPL_PROGRAM);
};
const shuttleAta = (shuttleEata: PublicKey, mint: PublicKey) =>
  find([shuttleEata.toBuffer(), mint.toBuffer()], ESPL_PROGRAM);
const buffer = (account: PublicKey) => find([Buffer.from("buffer"), account.toBuffer()], ESPL_PROGRAM);
const record = (account: PublicKey) => find([Buffer.from("delegation"), account.toBuffer()], DLP);
const metadata = (account: PublicKey) => find([Buffer.from("delegation-metadata"), account.toBuffer()], DLP);

const w = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
const r = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
const s = (pubkey: PublicKey, isWritable: boolean) => ({ pubkey, isSigner: true, isWritable });

export function randomShuttleId(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}

function initEphemeralAtaIx(eata: PublicKey, owner: PublicKey, mint: PublicKey, payer: PublicKey) {
  return new TransactionInstruction({
    programId: ESPL_PROGRAM,
    keys: [w(eata), s(payer, true), r(owner), r(mint), r(SystemProgram.programId)],
    data: Buffer.from([0]),
  });
}

function delegateEphemeralAtaIx(payer: PublicKey, eata: PublicKey, validator: PublicKey) {
  return new TransactionInstruction({
    programId: ESPL_PROGRAM,
    keys: [
      s(payer, true),
      w(eata),
      r(ESPL_PROGRAM),
      w(buffer(eata)),
      w(record(eata)),
      w(metadata(eata)),
      r(DLP),
      r(SystemProgram.programId),
    ],
    data: Buffer.concat([Buffer.from([4]), validator.toBuffer()]),
  });
}

/** [discriminator, shuttle id u32, amount u64, validator]. */
function shuttleData(discriminator: number, shuttleId: number, amount: bigint, validator: PublicKey) {
  const data = Buffer.alloc(45);
  data[0] = discriminator;
  data.writeUInt32LE(shuttleId, 1);
  data.writeBigUInt64LE(amount, 5);
  validator.toBuffer().copy(data, 13);
  return data;
}

/** Shared head of the shuttle instructions (ix 24 and ix 26). */
function shuttleKeys(payer: PublicKey, owner: PublicKey, mint: PublicKey, shuttleId: number) {
  const sEata = shuttleEphemeralAta(owner, mint, shuttleId);
  const sAta = shuttleAta(sEata, mint);
  return [
    s(payer, true),
    w(rentPda()),
    w(sEata),
    w(sAta),
    w(ataOf(mint, sEata)),
    s(owner, false),
    r(ESPL_PROGRAM),
    w(buffer(sAta)),
    w(record(sAta)),
    w(metadata(sAta)),
    r(DLP),
    r(ATA_PROGRAM),
    r(SystemProgram.programId),
  ];
}

/**
 * `delegateSpl(owner, mint, amount, { validator, payer })` with the default
 * (shuttle) builder: makes sure the owner's eATA exists and is delegated, then
 * moves `amount` from the owner's base ATA into the ER balance at the same ATA.
 * With `destinationOwner`, the ER balance of that owner's ATA is credited
 * instead (the setup script funds the table vault PDA this way; no PDA
 * signature is needed).
 */
export function depositIxs(
  owner: PublicKey,
  mint: PublicKey,
  amount: bigint,
  validator: PublicKey,
  payer = owner,
  shuttleId = randomShuttleId(),
  destinationOwner = owner,
): TransactionInstruction[] {
  const eata = ephemeralAta(destinationOwner, mint);
  const vault = globalVault(mint);
  const ownerAta = ataOf(mint, owner);
  return [
    initEphemeralAtaIx(eata, destinationOwner, mint, payer),
    delegateEphemeralAtaIx(payer, eata, validator),
    new TransactionInstruction({
      programId: ESPL_PROGRAM,
      keys: [
        ...shuttleKeys(payer, owner, mint, shuttleId),
        w(ataOf(mint, destinationOwner)), // destination
        r(mint),
        r(TOKEN_PROGRAM),
        r(vault),
        w(ownerAta), // source
        w(ataOf(mint, vault)),
      ],
      data: shuttleData(24, shuttleId, amount, validator),
    }),
  ];
}

/**
 * `withdrawSpl(owner, mint, amount, { validator, payer })` with the default
 * (shuttle) builder: moves `amount` from the ER balance back to the owner's
 * base ATA. The eATA stays delegated.
 */
export function withdrawIxs(
  owner: PublicKey,
  mint: PublicKey,
  amount: bigint,
  validator: PublicKey,
  payer = owner,
  shuttleId = randomShuttleId(),
): TransactionInstruction[] {
  const eata = ephemeralAta(owner, mint);
  return [
    initEphemeralAtaIx(eata, owner, mint, payer),
    delegateEphemeralAtaIx(payer, eata, validator),
    new TransactionInstruction({
      programId: ESPL_PROGRAM,
      keys: [...shuttleKeys(payer, owner, mint, shuttleId), w(ataOf(mint, owner)), r(mint), r(TOKEN_PROGRAM)],
      data: shuttleData(26, shuttleId, amount, validator),
    }),
  ];
}

/** ATA program `CreateIdempotent`. */
export function createAtaIdempotentIx(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [s(payer, true), w(ataOf(mint, owner)), r(owner), r(mint), r(SystemProgram.programId), r(TOKEN_PROGRAM)],
    data: Buffer.from([1]),
  });
}

/** SPL Token `Approve`: `delegate` may move up to `amount` from `owner`'s ATA. */
export function approveIx(mint: PublicKey, owner: PublicKey, delegate: PublicKey, amount: bigint) {
  const data = Buffer.alloc(9);
  data[0] = 4;
  data.writeBigUInt64LE(amount, 1);
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [w(ataOf(mint, owner)), r(delegate), s(owner, false)],
    data,
  });
}

/** SPL Token `Revoke`. */
export function revokeIx(mint: PublicKey, owner: PublicKey) {
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [w(ataOf(mint, owner)), s(owner, false)],
    data: Buffer.from([5]),
  });
}

/** Decoded SPL token account (only the fields the app reads). */
export type TokenAccountState = { amount: bigint; delegate: PublicKey | null; delegatedAmount: bigint };

export function decodeTokenAccount(data: Uint8Array): TokenAccountState {
  const b = Buffer.from(data);
  const hasDelegate = b.readUInt32LE(72) === 1;
  return {
    amount: b.readBigUInt64LE(64),
    delegate: hasDelegate ? new PublicKey(b.subarray(76, 108)) : null,
    delegatedAmount: b.readBigUInt64LE(121),
  };
}
