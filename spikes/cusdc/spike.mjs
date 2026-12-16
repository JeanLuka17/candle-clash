// Devnet spike for the cUSDC plan. Throwaway: not part of the app.
// Usage: node spike.mjs <step>   (steps run against devnet + devnet-as ER)
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const web3 = require("@solana/web3.js");
const spl = require("@solana/spl-token");
const esdk = require("@magicblock-labs/ephemeral-rollups-sdk");
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, SystemProgram, LAMPORTS_PER_SOL } = web3;

const BASE = "https://rpc.magicblock.app/devnet";
const ER = "https://devnet-as.magicblock.app/";
const base = new Connection(BASE, "confirmed");
const er = new Connection(ER, "confirmed");
const VALIDATOR = new PublicKey("MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57");
const PROGRAM = new PublicKey("C69JC1wjLb4VGVLcbdaYk7fWZqia4iyKBSt7687YSTRP");
const DEC = 6;
const U = (n) => BigInt(Math.round(n * 10 ** DEC));

const kp = (p) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p.replace("~", os.homedir()), "utf8"))));
const admin = kp("~/keys/devnet-dev.json"); // 47HQ…: mint authority
const mintKp = kp("~/keys/cusdc-mint.json");
const deployer = kp("~/keys/cusdc-spike/deployer.json"); // funds the vault
const user = kp("~/keys/cusdc-spike/user.json");
const session = kp("~/keys/cusdc-spike/session.json");
const mint = mintKp.publicKey;
const [vaultAuth] = PublicKey.findProgramAddressSync([Buffer.from("vault")], PROGRAM);
const ata = (owner) => spl.getAssociatedTokenAddressSync(mint, owner, true);
const userAta = ata(user.publicKey);
const vaultAta = ata(vaultAuth);
const deployerAta = ata(deployer.publicKey);

const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const sol = async (pk) => (await base.getBalance(pk)) / LAMPORTS_PER_SOL;

async function send(conn, ixs, signers, { feePayer, preSigned } = {}) {
  const tx = preSigned ?? new Transaction().add(...ixs);
  if (!preSigned) {
    tx.feePayer = (feePayer ?? signers[0]).publicKey;
    tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
    tx.sign(...signers);
  }
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const res = await conn.confirmTransaction(sig, "confirmed");
  if (res.value.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

async function tokenState(conn, addr) {
  const info = await conn.getAccountInfo(addr);
  if (!info) return null;
  const a = spl.unpackAccount(addr, info, info.owner.equals(spl.TOKEN_PROGRAM_ID) ? spl.TOKEN_PROGRAM_ID : spl.TOKEN_PROGRAM_ID);
  return {
    owner: info.owner.toBase58().slice(0, 6),
    amount: Number(a.amount) / 10 ** DEC,
    delegate: a.delegate?.toBase58() ?? null,
    delegated: Number(a.delegatedAmount) / 10 ** DEC,
    magicAta: esdk.isMagicAtaTokenAccount(info.data),
  };
}

async function status() {
  for (const [name, a] of [["user", userAta], ["vault", vaultAta], ["deployer", deployerAta]]) {
    log(name, "base", JSON.stringify(await tokenState(base, a)), "| er", JSON.stringify(await tokenState(er, a).catch((e) => e.message)));
  }
  log("SOL admin", await sol(admin.publicKey), "deployer", await sol(deployer.publicKey), "user", await sol(user.publicKey), "session", await sol(session.publicKey));
}

function spendIx(signer, amount) {
  // anchor discriminator sha256("global:spend")[..8]
  const disc = require("node:crypto").createHash("sha256").update("global:spend").digest().subarray(0, 8);
  const data = Buffer.alloc(16); disc.copy(data); data.writeBigUInt64LE(amount, 8);
  return new TransactionInstruction({
    programId: PROGRAM,
    keys: [
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: userAta, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: vaultAuth, isSigner: false, isWritable: false },
      { pubkey: spl.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}
function payoutIx(payer, amount) {
  const disc = require("node:crypto").createHash("sha256").update("global:payout").digest().subarray(0, 8);
  const data = Buffer.alloc(16); disc.copy(data); data.writeBigUInt64LE(amount, 8);
  return new TransactionInstruction({
    programId: PROGRAM,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: userAta, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: vaultAuth, isSigner: false, isWritable: false },
      { pubkey: spl.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

async function waitFor(label, fn, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await fn().catch(() => null);
    if (v) { log(`${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`); return v; }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${label}: timeout`);
}

const steps = {
  status,

  // 1) mint cUSDC: 6 decimals, mint authority = 47HQ (admin pays)
  async mint() {
    const before = await sol(admin.publicKey);
    if (!(await base.getAccountInfo(mint))) {
      await spl.createMint(base, admin, admin.publicKey, null, DEC, mintKp);
      log("mint created", mint.toBase58());
    }
    const m = await spl.getMint(base, mint);
    log("decimals", m.decimals, "mintAuthority", m.mintAuthority?.toBase58(), "freeze", m.freezeAuthority);
    // test supply: 100 to the user (faucet stand-in), 1000 to the deployer (vault funder).
    // ATAs are paid by their owners so only the mint + mintTo fees come from 47HQ.
    await spl.getOrCreateAssociatedTokenAccount(base, user, mint, user.publicKey);
    await spl.getOrCreateAssociatedTokenAccount(base, deployer, mint, deployer.publicKey);
    await spl.mintTo(base, admin, mint, userAta, admin, U(100));
    await spl.mintTo(base, admin, mint, deployerAta, admin, U(1000));
    log("47HQ spent", (before - (await sol(admin.publicKey))).toFixed(6), "SOL");
  },

  // 2) vault owned by the program PDA, funded client-side (no CPI, PDA never signs):
  //    init + delegate the PDA's eATA, then a shuttle deposit from the deployer into the PDA's ATA.
  async vault() {
    const before = await sol(deployer.publicKey);
    const [eata] = esdk.deriveEphemeralAta(vaultAuth, mint);
    const [gv] = esdk.deriveVault(mint);
    const ixs = [];
    if (!(await base.getAccountInfo(gv))) {
      ixs.push(esdk.initVaultIx(gv, mint, deployer.publicKey), esdk.initVaultAtaIx(deployer.publicKey, esdk.deriveVaultAta(mint, gv), gv, mint));
    }
    ixs.push(
      spl.createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, vaultAta, vaultAuth, mint),
      esdk.initEphemeralAtaIx(eata, vaultAuth, mint, deployer.publicKey),
      esdk.delegateEphemeralAtaIx(deployer.publicKey, eata, VALIDATOR),
    );
    log("vault setup", await send(base, ixs, [deployer]));
    const shuttleId = Math.floor(Math.random() * 2 ** 32);
    const [sEata] = esdk.deriveShuttleEphemeralAta(deployer.publicKey, mint, shuttleId);
    const [sAta] = esdk.deriveShuttleAta(sEata, mint);
    const sWallet = esdk.deriveShuttleWalletAta(mint, sEata);
    const t0 = Date.now();
    log("vault deposit", await send(base, [
      esdk.setupAndDelegateShuttleEphemeralAtaWithMergeIx(deployer.publicKey, sEata, sAta, deployer.publicKey, deployerAta, vaultAta, sWallet, mint, shuttleId, U(500), VALIDATOR),
    ], [deployer]));
    await waitFor("vault balance visible on ER", async () => (await tokenState(er, vaultAta))?.amount >= 500);
    log("deployer spent", (before - (await sol(deployer.publicKey))).toFixed(6), "SOL", "elapsed", Date.now() - t0, "ms");
  },

  // 3) user deposits 100 with the default (shuttle) builder
  async deposit() {
    const before = await sol(user.publicKey);
    const ixs = await esdk.delegateSpl(user.publicKey, mint, U(100), { validator: VALIDATOR, payer: user.publicKey });
    log("deposit ixs", ixs.length, "tx bytes", new Transaction({ feePayer: user.publicKey, recentBlockhash: PublicKey.default.toBase58() }).add(...ixs).serializeMessage().length);
    const t0 = Date.now();
    log("deposit", await send(base, ixs, [user]));
    await waitFor("user balance visible on ER", async () => (await tokenState(er, userAta))?.amount >= (globalThis.TARGET ?? 100));
    log("user spent", (before - (await sol(user.publicKey))).toFixed(6), "SOL", "elapsed", Date.now() - t0, "ms");
  },

  // 4) owner approves the session key on the ER (fee payer = session key, owner co-signs)
  async approve() {
    const fund = (await sol(session.publicKey)) < 0.005;
    if (fund) await send(base, [SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: session.publicKey, lamports: 0.01 * LAMPORTS_PER_SOL })], [user]);
    const sig = await send(er, [spl.createApproveInstruction(userAta, session.publicKey, user.publicKey, U(30))], [session, user], { feePayer: session });
    log("approve on ER", sig);
    log("user ER", JSON.stringify(await tokenState(er, userAta)));
  },

  // 4b) owner-paid ER tx (fee payer = the wallet, not delegated)
  async approveOwnerPaid() {
    const sig = await send(er, [spl.createApproveInstruction(userAta, session.publicKey, user.publicKey, U(30))], [user]);
    log("approve owner-paid", sig, JSON.stringify(await tokenState(er, userAta)));
  },

  // 5) session key spends through the program CPI; then over-allowance must fail
  async spend() {
    log("spend 10", await send(er, [spendIx(session.publicKey, U(10))], [session]));
    log("user ER", JSON.stringify(await tokenState(er, userAta)), "vault ER", JSON.stringify(await tokenState(er, vaultAta)));
    try { await send(er, [spendIx(session.publicKey, U(25))], [session]); log("!! over-allowance spend succeeded"); }
    catch (e) { log("over-allowance spend rejected:", e.message.slice(0, 160)); }
    const stranger = Keypair.generate();
    try { await send(er, [spendIx(stranger.publicKey, U(1))], [stranger]); log("!! stranger spend succeeded"); }
    catch (e) { log("stranger spend rejected:", e.message.slice(0, 160)); }
  },

  // 6) vault PDA pays back via invoke_signed on the ER
  async payout() {
    log("payout 15", await send(er, [payoutIx(session.publicKey, U(15))], [session]));
    log("user ER", JSON.stringify(await tokenState(er, userAta)), "vault ER", JSON.stringify(await tokenState(er, vaultAta)));
  },

  // 7) risk check: the delegate bypasses the program with a raw SPL transfer
  async bypass() {
    const dest = ata(deployer.publicKey);
    try {
      const sig = await send(er, [spl.createTransferInstruction(userAta, dest, session.publicKey, U(1))], [session]);
      log("raw SPL transfer by delegate SUCCEEDED (expected: allowance is spendable outside the program)", sig);
    } catch (e) { log("raw delegate transfer rejected:", e.message.slice(0, 200)); }
    log("user ER", JSON.stringify(await tokenState(er, userAta)));
  },

  // 8) how long does an ER blockhash stay valid? sign now, send after N seconds
  async blockhash() {
    for (const wait of [5, 20, 45, 75, 120]) {
      const tx = new Transaction().add(spl.createApproveInstruction(userAta, session.publicKey, user.publicKey, U(30) + BigInt(wait)));
      tx.feePayer = session.publicKey;
      tx.recentBlockhash = (await er.getLatestBlockhash()).blockhash;
      tx.sign(session, user);
      await new Promise((r) => setTimeout(r, wait * 1000));
      try { await send(er, [], [], { preSigned: tx }); log(`ER tx signed ${wait}s earlier: OK`); }
      catch (e) { log(`ER tx signed ${wait}s earlier: FAIL`, e.message.slice(0, 120)); }
    }
  },

  // 9) revoke on the ER (owner signs), then the session key can no longer spend
  async revoke() {
    log("revoke", await send(er, [spl.createRevokeInstruction(userAta, user.publicKey)], [session, user], { feePayer: session }));
    try { await send(er, [spendIx(session.publicKey, U(1))], [session]); log("!! spend after revoke succeeded"); }
    catch (e) { log("spend after revoke rejected:", e.message.slice(0, 160)); }
  },

  // 10) default (shuttle) withdrawal of 50 back to the base ATA
  async withdraw() {
    const before = await sol(user.publicKey);
    const baseBefore = (await tokenState(base, userAta)).amount;
    const ixs = await esdk.withdrawSpl(user.publicKey, mint, U(50), { validator: VALIDATOR, payer: user.publicKey });
    const t0 = Date.now();
    log("withdraw", await send(base, ixs, [user]));
    await waitFor("base ATA credited", async () => (await tokenState(base, userAta)).amount >= baseBefore + 50, 180000);
    log("user spent", (before - (await sol(user.publicKey))).toFixed(6), "SOL", "elapsed", Date.now() - t0, "ms");
    await new Promise((r) => setTimeout(r, 5000));
    log("user SOL after 5 s (late refunds?)", await sol(user.publicKey));
    await status();
  },
};

const step = process.argv[2];
if (!steps[step]) { console.log("steps:", Object.keys(steps).join(" ")); process.exit(1); }
steps[step]().catch((e) => { console.error("ERROR", e.message, e.logs ?? ""); process.exit(1); });
