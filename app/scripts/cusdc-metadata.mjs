// Creates the Metaplex metadata of the cUSDC test mint so wallets show it as
// "cUSDC" (CreateMetadataAccountV3, built by hand: no Metaplex dependency).
// The mint authority (the dev wallet) signs and pays. Mutable, so a logo URI
// can be added later with the same authority.
//   node app/scripts/cusdc-metadata.mjs [--send]   (default: simulate only)
import fs from "node:fs";
import os from "node:os";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";

const RPC = process.env.BASE_RPC ?? "https://rpc.magicblock.app/devnet";
const KEY = process.env.AUTHORITY ?? `${os.homedir()}/keys/devnet-dev.json`;
const MINT = new PublicKey("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
const METADATA_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const NAME = "Candle Clash test USDC";
const SYMBOL = "cUSDC";
const URI = process.env.URI ?? "";

const conn = new Connection(RPC, "confirmed");
const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEY, "utf8"))));
const [metadata] = PublicKey.findProgramAddressSync(
  [Buffer.from("metadata"), METADATA_PROGRAM.toBuffer(), MINT.toBuffer()],
  METADATA_PROGRAM,
);

const str = (s) => {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
};
const data = Buffer.concat([
  Buffer.from([33]), // CreateMetadataAccountV3
  str(NAME),
  str(SYMBOL),
  str(URI),
  Buffer.from([0, 0]), // seller_fee_basis_points
  Buffer.from([0]), // creators: None
  Buffer.from([0]), // collection: None
  Buffer.from([0]), // uses: None
  Buffer.from([1]), // is_mutable
  Buffer.from([0]), // collection_details: None
]);
const ix = new TransactionInstruction({
  programId: METADATA_PROGRAM,
  keys: [
    { pubkey: metadata, isSigner: false, isWritable: true },
    { pubkey: MINT, isSigner: false, isWritable: false },
    { pubkey: authority.publicKey, isSigner: true, isWritable: false }, // mint authority
    { pubkey: authority.publicKey, isSigner: true, isWritable: true }, // payer
    { pubkey: authority.publicKey, isSigner: true, isWritable: false }, // update authority
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ],
  data,
});

if (await conn.getAccountInfo(metadata)) {
  console.log("metadata already exists:", metadata.toBase58());
  process.exit(0);
}
const tx = new Transaction().add(ix);
tx.feePayer = authority.publicKey;
tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
tx.sign(authority);
const before = await conn.getBalance(authority.publicKey);
if (!process.argv.includes("--send")) {
  const sim = await conn.simulateTransaction(tx, undefined, [authority.publicKey, metadata]);
  if (sim.value.err) {
    console.log(sim.value.logs?.join("\n"));
    throw new Error(JSON.stringify(sim.value.err));
  }
  const after = sim.value.accounts[0].lamports;
  console.log(`simulated: payer pays ${(before - after) / 1e9} SOL; metadata account ${sim.value.accounts[1].lamports / 1e9} SOL, ${sim.value.accounts[1].data[0].length} b64 chars`);
  console.log(sim.value.logs?.slice(-4).join("\n"));
} else {
  const sig = await conn.sendRawTransaction(tx.serialize());
  await conn.confirmTransaction(sig, "confirmed");
  const after = await conn.getBalance(authority.publicKey);
  console.log(`metadata ${metadata.toBase58()} created: ${sig}; cost ${(before - after) / 1e9} SOL`);
}
