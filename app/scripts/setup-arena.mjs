// Sets up a deployed Candle Clash program on devnet. Idempotent: skips steps already done.
//  1. Arena: init_arena + delegate_arena to the devnet-as ER validator.
//  2. Faucet: the faucet PDA's cUSDC account, topped up to FAUCET_FUND by minting
//     (WALLET must be the cUSDC mint authority).
//  3. Table vault: the bot's bankroll. Mints VAULT_FUND to WALLET and deposits it
//     through eSPL into the ER balance of the table_vault PDA's token account
//     (client-side, as measured in spikes/cusdc: the PDA does not sign).
//
//   node app/scripts/setup-arena.mjs [--dry-run]   (--dry-run: offline, prints the instructions)
//   env: BASE_RPC, ER_RPC, WALLET, ER_VALIDATOR, FAUCET_FUND, VAULT_FUND (whole cUSDC)
//
// Uses @solana/web3.js from app/ (run `yarn --cwd app install` first) and
// app/src/lib/espl.ts directly (Node >= 23.6 strips its types).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { ataOf, createAtaIdempotentIx, decodeTokenAccount, depositIxs, TOKEN_PROGRAM } from "../src/lib/espl.ts";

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
const CUSDC = 1_000_000n;
const MINT = new PublicKey("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
// 30 000 cUSDC = 100 wallets claiming the faucet 3 times.
const FAUCET_FUND = BigInt(process.env.FAUCET_FUND ?? "30000") * CUSDC;
// Covers 50 max-stake duels at once (each locks 2 x 100 cUSDC).
const VAULT_FUND = BigInt(process.env.VAULT_FUND ?? "10000") * CUSDC;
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
const tableVault = pda([Buffer.from("table_vault")], programId);
const faucet = pda([Buffer.from("faucet")], programId);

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

const initArena = ix("init_arena", { authority: wallet.publicKey, arena, system_program: SystemProgram.programId });

/** SPL Token MintTo: the wallet is the mint authority. */
function mintToIx(destination, amount) {
  const data = Buffer.alloc(9);
  data[0] = 7;
  data.writeBigUInt64LE(amount, 1);
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [
      { pubkey: MINT, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
    ],
    data,
  });
}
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

const vaultDeposit = () =>
  depositIxs(wallet.publicKey, MINT, VAULT_FUND, ER_VALIDATOR, wallet.publicKey, undefined, tableVault);

if (dryRun) {
  // Offline: show what would be sent, from the IDL.
  for (const [label, instruction] of [
    ["init_arena", initArena],
    ["delegate_arena", delegateArena],
    ["faucet mint_to", mintToIx(ataOf(MINT, faucet), FAUCET_FUND)],
    ...vaultDeposit().map((d, i) => [`vault deposit ${i}`, d]),
  ]) {
    console.log(`${label} data=${instruction.data.toString("hex")}`);
    for (const k of instruction.keys) {
      console.log(`  ${k.pubkey.toBase58()} ${k.isSigner ? "s" : "-"}${k.isWritable ? "w" : "r"}`);
    }
  }
  process.exit(0);
}

const base = new Connection(BASE_RPC, "confirmed");
const er = new Connection(ER_RPC, "confirmed");
const balanceOf = async (conn, address) => {
  const info = await conn.getAccountInfo(address);
  return info && info.data.length >= 165 ? decodeTokenAccount(info.data).amount : null;
};
const isDelegatedOnEr = async (address) => {
  const res = await fetch(ER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus", params: [address.toBase58()] }),
  });
  return !!(await res.json()).result?.isDelegated;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Devnet drops base transactions without a priority fee under load (PROGRESS.md,
 * lesson 3): add one, rebroadcast every 2 s and retry with a fresh blockhash if
 * the previous one expired unlanded (safe: an expired transaction cannot land).
 */
async function sendAndConfirmTransaction(conn, tx, signers) {
  const ixs = [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }), ...tx.instructions];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const t = new Transaction().add(...ixs);
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    t.recentBlockhash = blockhash;
    t.feePayer = signers[0].publicKey;
    t.sign(...signers);
    const raw = t.serialize();
    const sig = await conn.sendRawTransaction(raw, { skipPreflight: false });
    while ((await conn.getBlockHeight("confirmed")) <= lastValidBlockHeight) {
      const st = (await conn.getSignatureStatuses([sig])).value[0];
      if (st?.err) throw new Error(`${sig} failed: ${JSON.stringify(st.err)}`);
      if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
      await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
      await sleep(2000);
    }
    console.log(`${sig} expired without landing, retry ${attempt + 1}`);
  }
  throw new Error("transaction did not land after 3 attempts");
}

console.log(`program   ${programId.toBase58()}`);
console.log(`authority ${wallet.publicKey.toBase58()}`);
console.log(`arena     ${arena.toBase58()}`);
console.log(`vault     ${tableVault.toBase58()} (token account ${ataOf(MINT, tableVault).toBase58()})`);
console.log(`faucet    ${faucet.toBase58()} (token account ${ataOf(MINT, faucet).toBase58()})`);
console.log(`validator ${ER_VALIDATOR.toBase58()} (${ER_RPC})`);

const program = await base.getAccountInfo(programId);
if (!program?.executable) throw new Error("program is not deployed on base yet");
const startLamports = await base.getBalance(wallet.publicKey);

// ------------------------------------------------------------------ 1. Arena
const current = await base.getAccountInfo(arena);
const steps = [];
if (!current) steps.push(["init_arena", initArena]);
if (!current || current.owner.equals(programId)) steps.push(["delegate_arena", delegateArena]);
if (current && current.owner.equals(DELEGATION_PROGRAM)) console.log("arena already delegated");

for (const [label, instruction] of steps) {
  const sig = await sendAndConfirmTransaction(base, new Transaction().add(instruction), [wallet]);
  console.log(`${label}: ${sig}`);
}
if (steps.length) {
  // The ER clones the account after delegation; wait for it.
  let seen = false;
  for (let i = 0; i < 30 && !seen; i++) {
    const onEr = await er.getAccountInfo(arena);
    seen = !!onEr?.owner.equals(programId);
    if (!seen) await sleep(1000);
  }
  console.log(seen ? "arena visible on the ER" : "arena not visible on the ER yet; check router getDelegationStatus");
}

// ----------------------------------------------------------------- 2. Faucet
const faucetAta = ataOf(MINT, faucet);
const faucetBalance = (await balanceOf(base, faucetAta)) ?? 0n;
if (faucetBalance < FAUCET_FUND) {
  const sig = await sendAndConfirmTransaction(
    base,
    new Transaction().add(
      createAtaIdempotentIx(wallet.publicKey, faucet, MINT),
      mintToIx(faucetAta, FAUCET_FUND - faucetBalance),
    ),
    [wallet],
  );
  console.log(`faucet funded to ${FAUCET_FUND / CUSDC} cUSDC: ${sig}`);
} else console.log(`faucet holds ${faucetBalance / CUSDC} cUSDC`);

// ------------------------------------------------------------ 3. Table vault
const vaultAta = ataOf(MINT, tableVault);
const vaultOnEr = (await isDelegatedOnEr(vaultAta)) ? ((await balanceOf(er, vaultAta)) ?? 0n) : 0n;
if (vaultOnEr < VAULT_FUND) {
  const missing = VAULT_FUND - vaultOnEr;
  const walletAta = ataOf(MINT, wallet.publicKey);
  const mintSig = await sendAndConfirmTransaction(
    base,
    new Transaction().add(
      createAtaIdempotentIx(wallet.publicKey, wallet.publicKey, MINT),
      createAtaIdempotentIx(wallet.publicKey, tableVault, MINT),
      mintToIx(walletAta, missing),
    ),
    [wallet],
  );
  console.log(`minted ${missing / CUSDC} cUSDC for the vault: ${mintSig}`);
  const ixs = depositIxs(wallet.publicKey, MINT, missing, ER_VALIDATOR, wallet.publicKey, undefined, tableVault);
  const sig = await sendAndConfirmTransaction(base, new Transaction().add(...ixs), [wallet]);
  console.log(`vault deposit (eSPL shuttle): ${sig}`);
  const t0 = Date.now();
  let onEr = 0n;
  for (let i = 0; i < 60 && onEr < VAULT_FUND; i++) {
    if (await isDelegatedOnEr(vaultAta)) onEr = (await balanceOf(er, vaultAta)) ?? 0n;
    if (onEr < VAULT_FUND) await sleep(1000);
  }
  console.log(
    onEr >= VAULT_FUND
      ? `vault holds ${onEr / CUSDC} cUSDC on the ER (${((Date.now() - t0) / 1000).toFixed(1)} s)`
      : "vault balance not visible on the ER yet; re-run this script later",
  );
} else console.log(`vault holds ${vaultOnEr / CUSDC} cUSDC on the ER`);

console.log(`SOL spent by this run: ${(startLamports - (await base.getBalance(wallet.publicKey))) / 1e9}`);
