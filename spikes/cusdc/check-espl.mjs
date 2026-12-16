// Checks that app/src/lib/espl.ts builds byte-identical instructions to the
// eSPL SDK 0.18.2 (delegateSpl / withdrawSpl default builders).
// Run: node spikes/cusdc/check-espl.mjs   (from the repo root, after yarn install in spikes/cusdc)
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { Keypair, PublicKey } = require("@solana/web3.js");
const sdk = require("@magicblock-labs/ephemeral-rollups-sdk");

// Bundle espl.ts to CommonJS with the app's esbuild.
const app = path.join(here, "../../app");
const out = path.join(here, "node_modules/.espl-check.cjs");
execFileSync(path.join(app, "node_modules/.bin/esbuild"), [
  path.join(app, "src/lib/espl.ts"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  `--outfile=${out}`,
  `--alias:@solana/web3.js=${require.resolve("@solana/web3.js")}`,
]);
const ours = require(out);

const norm = (ix) => ({
  programId: ix.programId.toBase58(),
  keys: ix.keys.map((k) => `${k.pubkey.toBase58()}:${+k.isSigner}${+k.isWritable}`),
  data: Buffer.from(ix.data).toString("hex"),
});
const same = (a, b) => JSON.stringify(a.map(norm)) === JSON.stringify(b.map(norm));

const mint = new PublicKey("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
const validator = new PublicKey("MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57");
let ok = true;
for (let i = 0; i < 5; i++) {
  const owner = Keypair.generate().publicKey;
  const shuttleId = Math.floor(Math.random() * 2 ** 32);
  const amount = BigInt(Math.floor(Math.random() * 1e9));
  const opts = { validator, payer: owner, shuttleId };
  const d = same(
    ours.depositIxs(owner, mint, amount, validator, owner, shuttleId),
    await sdk.delegateSpl(owner, mint, amount, opts),
  );
  const w = same(
    ours.withdrawIxs(owner, mint, amount, validator, owner, shuttleId),
    await sdk.withdrawSpl(owner, mint, amount, opts),
  );
  const sdkAta = require("@solana/spl-token").getAssociatedTokenAddressSync(mint, owner, true);
  const a = ours.ataOf(mint, owner).equals(sdkAta);
  console.log(`case ${i}: deposit ${d ? "OK" : "DIFF"} · withdraw ${w ? "OK" : "DIFF"} · ata ${a ? "OK" : "DIFF"}`);
  ok &&= d && w && a;
}
process.exit(ok ? 0 : 1);
