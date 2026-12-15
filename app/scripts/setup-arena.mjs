// Creates the Arena PDA on devnet base, funds its crank rent and delegates it
// to the devnet-as ER validator. Idempotent: skips steps already done.
//
//   node app/scripts/setup-arena.mjs [--dry-run]   (--dry-run: offline, prints the instructions)
//   env: BASE_RPC, ER_RPC, WALLET, ER_VALIDATOR, BOT_RESERVE
//
// Uses only @solana/web3.js from app/ (run `yarn --cwd app install` first).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const dryRun = process.argv.includes("--dry-run");

const BASE_RPC = process.env.BASE_RPC ?? "https://rpc.magicblock.app/devnet";
const ER_RPC = process.env.ER_RPC ?? "https://devnet-as.magicblock.app/";
const WALLET = process.env.WALLET ?? path.join(os.homedir(), ".config/solana/id.json");
// devnet-as identity (getIdentity, 2026-12-15). Must be the ER where the oracle
// feeds, the delegated VRF queue and Hydra live.
const ER_VALIDATOR = new PublicKey(
  process.env.ER_VALIDATOR ?? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);
const BOT_RESERVE = BigInt(process.env.BOT_RESERVE ?? "1000000");
const DELEGATION_PROGRAM = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");

const idl = JSON.parse(
  fs.readFileSync(path.join(root, "target/idl/candle_clash.json"), "utf8"),
);
const programId = new PublicKey(idl.address);
const wallet = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(WALLET, "utf8"))),
);

const pda = (seeds, owner) => PublicKey.findProgramAddressSync(seeds, owner)[0];
const arena = pda([Buffer.from("arena")], programId);

/** Builds an instruction from the IDL: account flags/order come from the IDL. */
function ix(name, accounts, args = Buffer.alloc(0), extra = []) {
  const def = idl.instructions.find((i) => i.name === name);
  if (!def) throw new Error(`instruction ${name} not in IDL`);
  const keys = def.accounts.map((a) => {
    const pubkey = accounts[a.name] ?? (a.address && new PublicKey(a.address));
    if (!pubkey) throw new Error(`${name}: missing account ${a.name}`);
    return { pubkey, isSigner: !!a.signer, isWritable: !!a.writable };
  });
  return new TransactionInstruction({
    programId,
    keys: [...keys, ...extra],
    data: Buffer.concat([Buffer.from(def.discriminator), args]),
  });
}

const reserve = Buffer.alloc(8);
reserve.writeBigUInt64LE(BOT_RESERVE);
const initArena = ix(
  "init_arena",
  { authority: wallet.publicKey, arena, system_program: SystemProgram.programId },
  reserve,
);
const delegateArena = ix(
  "delegate_arena",
  {
    authority: wallet.publicKey,
    arena,
    buffer_arena: pda([Buffer.from("buffer"), arena.toBuffer()], programId),
    delegation_record_arena: pda(
      [Buffer.from("delegation"), arena.toBuffer()],
      DELEGATION_PROGRAM,
    ),
    delegation_metadata_arena: pda(
      [Buffer.from("delegation-metadata"), arena.toBuffer()],
      DELEGATION_PROGRAM,
    ),
    owner_program: programId,
    delegation_program: DELEGATION_PROGRAM,
    system_program: SystemProgram.programId,
  },
  Buffer.alloc(0),
  [{ pubkey: ER_VALIDATOR, isSigner: false, isWritable: false }],
);

if (dryRun) {
  // Offline: show what would be sent, from the IDL.
  for (const [label, instruction] of [["init_arena", initArena], ["delegate_arena", delegateArena]]) {
    console.log(`${label} data=${instruction.data.toString("hex")}`);
    for (const k of instruction.keys) {
      console.log(`  ${k.pubkey.toBase58()} ${k.isSigner ? "s" : "-"}${k.isWritable ? "w" : "r"}`);
    }
  }
  process.exit(0);
}

const base = new Connection(BASE_RPC, "confirmed");
const er = new Connection(ER_RPC, "confirmed");
console.log(`program   ${programId.toBase58()}`);
console.log(`authority ${wallet.publicKey.toBase58()}`);
console.log(`arena     ${arena.toBase58()}`);
console.log(`validator ${ER_VALIDATOR.toBase58()} (${ER_RPC})`);

const program = await base.getAccountInfo(programId);
if (!program?.executable) throw new Error("program is not deployed on base yet");

const current = await base.getAccountInfo(arena);
const steps = [];
if (!current) steps.push(["init_arena", initArena]);
if (!current || current.owner.equals(programId)) steps.push(["delegate_arena", delegateArena]);
if (current && current.owner.equals(DELEGATION_PROGRAM)) {
  console.log("arena already delegated; nothing to do");
}

for (const [label, instruction] of steps) {
  const sig = await sendAndConfirmTransaction(base, new Transaction().add(instruction), [wallet]);
  console.log(`${label}: ${sig}`);
}

if (steps.length) {
  // The ER clones the account after delegation; wait for it.
  for (let i = 0; i < 30; i++) {
    const onEr = await er.getAccountInfo(arena);
    if (onEr?.owner.equals(programId)) {
      console.log(`arena visible on ER, owner ${onEr.owner.toBase58()}, ${onEr.lamports} lamports`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log("arena not visible on the ER yet; check router getDelegationStatus");
}
