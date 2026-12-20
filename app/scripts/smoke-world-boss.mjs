// node app/scripts/smoke-world-boss.mjs --audit EVENT  (read-only, default)
// node app/scripts/smoke-world-boss.mjs --run EVENT    (dedicated, already delegated event)
// Operator commands: --init EVENT, --delegate EVENT, --status EVENT, --request EVENT
// node app/scripts/smoke-world-boss.mjs --check-idl [target/idl/candle_clash.json]
// node app/scripts/smoke-world-boss.mjs --preflight [target/deploy/candle_clash.so]  (read-only)
// See docs/world-boss-client.md. No default signer, funding, deployment or token instructions.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey } from "@solana/web3.js";

// Use the exact Vite client in memory, including its network and transaction plumbing.
const { BASE_RPC, ER_RPC, ER_VALIDATOR } = process.env;
const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./worldBoss"; export * from "./chain"; export * from "./config"; export { cardDamage } from "./prices";`,
    resolveDir: fileURLToPath(new URL("../src/lib/", import.meta.url)),
  },
  define: { "import.meta.env": JSON.stringify({
    VITE_BASE_RPC: BASE_RPC, VITE_ER_RPC: ER_RPC, VITE_ER_VALIDATOR: ER_VALIDATOR,
  }) },
  write: false, bundle: true, packages: "external", platform: "node", format: "cjs",
});
const mod = { exports: {} };
new Function("module", "require", outputFiles[0].text)(mod, createRequire(import.meta.url));
const {
  base, send, waitFor, keypairSigner, explorerTx, PROGRAM_ID, DELEGATION_PROGRAM, BOSS_BADGE_DAMAGE, BOSS_ROUNDS, BossStatus: S,
  parseBossEventId, checkBossRegistration, readBossView, fetchWorldBoss, fetchBossContributions, worldBossAddress,
  decodeWorldBoss, decodeContribution, contributionAddress, bossActions, bossInstructions, pendingDamage,
  initWorldBossIx, delegateWorldBossIx,
  joinBossIxs, requestBossRoundIx, commitBossIx, syncBossIx, expireBossIx,
} = mod.exports;

function checkIdl(file = process.env.BOSS_IDL) {
  for (const value of [undefined, "", "0", "01", "-1", "1.5", "18446744073709551616"]) {
    assert.equal(parseBossEventId(value), null);
  }
  assert.equal(parseBossEventId("18446744073709551615"), 0xffff_ffff_ffff_ffffn);
  const idl = JSON.parse(readFileSync(file ?? new URL("../../target/idl/candle_clash.json", import.meta.url), "utf8"));
  assert.equal(idl.address, PROGRAM_ID.toBase58(), "wrong program ID");
  for (const section of ["accounts", "types", "instructions", "errors"]) {
    for (const expected of mod.exports.idl[section]) {
      assert.deepEqual(idl[section].find(x => x.name === expected.name), expected, `Live ABI changed: ${expected.name}`);
    }
  }
  const coder = new anchor.BorshCoder(idl);
  const event = 0xfeed_0000_0000_0001n;
  const eventArgs = { event_id: new anchor.BN(event.toString()) };
  const roundArgs = { round_id: new anchor.BN(3) };
  const validator = mod.exports.ER_VALIDATOR;
  const wallet = mod.exports.FEEDS[1]; // Public address for unsigned ABI checks only.
  const operator = mod.exports.FEEDS[0];
  const [init, delegate] = joinBossIxs(event, wallet, "missing");
  const directions = [1, -1, 1];
  for (const [name, ix, args, accounts] of [
    ["init_world_boss", initWorldBossIx(event, wallet, operator), { ...eventArgs, validator, operator },
      "authority program_data boss system_program"],
    ["delegate_world_boss", delegateWorldBossIx(event, operator), eventArgs,
      "authority buffer_boss delegation_record_boss delegation_metadata_boss boss owner_program delegation_program system_program"],
    ["init_boss_contribution", init, eventArgs, "authority boss contribution system_program"],
    ["delegate_boss_contribution", delegate, eventArgs,
      "authority buffer_contribution delegation_record_contribution delegation_metadata_contribution contribution owner_program delegation_program system_program"],
    ["request_boss_round", requestBossRoundIx(event, wallet, 3n), roundArgs,
      "authority boss oracle_queue program_identity vrf_program slot_hashes system_program"],
    ["commit_boss_prediction", commitBossIx(event, wallet, 3n, directions), { ...roundArgs, directions },
      "authority boss contribution"],
    ["sync_boss_contribution", syncBossIx(event, wallet), {}, "boss contribution"],
    ["expire_boss_round", expireBossIx(event, 3n), roundArgs, "boss"],
  ]) {
    const def = idl.instructions.find(i => i.name === name);
    assert.ok(def, `missing ${name} in compiled IDL`);
    assert.ok(ix.programId.equals(PROGRAM_ID));
    assert.deepEqual(ix.data, coder.instruction.encode(name, args), name);
    assert.equal(def.accounts.map(a => a.name).join(" "), accounts, name);
    assert.equal(ix.keys.length, def.accounts.length);
    const named = Object.fromEntries(def.accounts.map((a, i) => [a.name, ix.keys[i].pubkey]));
    if (named.authority) assert.ok(named.authority.equals(name === "delegate_world_boss" ? operator : wallet));
    const seed = s => {
      if (s.kind === "const") return Buffer.from(s.value);
      if (s.path === "event_id" || s.path === "boss.event_id") return eventArgs.event_id.toArrayLike(Buffer, "le", 8);
      if (s.path === "contribution.authority") return wallet.toBuffer();
      return named[s.path].toBuffer();
    };
    for (const [i, a] of def.accounts.entries()) {
      assert.equal(ix.keys[i].isWritable, !!a.writable, `${name}.${a.name}`);
      assert.equal(ix.keys[i].isSigner, !!a.signer, `${name}.${a.name}`);
      if (a.address) assert.equal(ix.keys[i].pubkey.toBase58(), a.address, `${name}.${a.name}`);
      if (a.pda) {
        const owner = a.pda.program ? new PublicKey(seed(a.pda.program)) : PROGRAM_ID;
        const [expected] = PublicKey.findProgramAddressSync(a.pda.seeds.map(seed), owner);
        assert.ok(expected.equals(ix.keys[i].pubkey), `${name}.${a.name} PDA`);
      }
    }
  }
  // Only VRF and Hydra may issue the two internal instructions.
  for (const name of ["boss_round_callback", "crank_boss_round"]) {
    assert.ok(idl.instructions.some(i => i.name === name), `missing ${name}`);
  }
  assert.equal(coder.accounts.size("WorldBoss"), 1036);
  assert.equal(coder.accounts.size("BossContribution"), 115);
  assert.equal(idl.errors.find(e => e.name === "BossAlreadyCommitted")?.code, 6044);

  // Offline codec vectors only. Anchor 0.32.1's accounts.encode allocates just
  // 1000 bytes. Use its compiled layout with the IDL's full size for this PDA.
  function vector(name, fields) {
    const bytes = Buffer.alloc(coder.accounts.size(name));
    coder.accounts.accountDiscriminator(name).copy(bytes);
    const value = Object.assign(coder.accounts.decode(name, bytes), eventArgs, roundArgs,
      { authority: wallet, validator }, fields);
    const { layout } = coder.accounts.accountLayouts.get(name);
    assert.equal(layout.encode(value, bytes, 8), bytes.length - 8);
    return bytes;
  }
  const largePrice = new anchor.BN("9007199254740993");
  const results = Array.from({length: 12}, (_, i) => ({
    valid: i === 1, damage: Array(8).fill(i + 1), bonus: Array(8).fill(i),
  }));
  const bytes = vector("WorldBoss", {
    max_hp: 12000, hp: 10765, status: S.open, phase: 1, attack: 2, assets: [4, 0, 3],
    requested_at: new anchor.BN(77), locks_at: new anchor.BN(100), start_ts: new anchor.BN(110), end_ts: new anchor.BN(170),
    start_price: Array(5).fill(largePrice), end_price: Array(5).fill(new anchor.BN(-17)), crank: operator,
    participants: 3, counts: [0, 0, 1, 0, 0, 2, 0, 0], round_damage: 1234, results,
    top: Array.from({length: 5}, (_, i) => ({ authority: wallet, total_damage: i === 0 ? 1235 : 0 })),
  });
  const b = decodeWorldBoss(bytes, event);
  assert.deepEqual(b, {
    event, authority: wallet, validator, maxHp: 12000, hp: 10765, status: S.open, round: 3n,
    phase: 1, attack: 2, assets: [4, 0, 3], requestedAt: 77n, locksAt: 100n, start: 110n, end: 170n,
    startPrice: Array(5).fill(9007199254740993n), endPrice: Array(5).fill(-17n), crank: operator,
    participants: 3, counts: [0, 0, 1, 0, 0, 2, 0, 0], roundDamage: 1234, results,
    top: [{authority: wallet, totalDamage: 1235}],
  });
  assert.throws(() => decodeWorldBoss(bytes, event - 1n));
  assert.throws(() => decodeWorldBoss(bytes.subarray(0, -1), event));
  const receipt = vector("BossContribution", {
    directions, ordinal: 1, settled_round_id: new anchor.BN(2), last_damage: 1002,
    total_damage: 1235, rounds_played: 2, xp: 143, badge: true,
  });
  const mine = decodeContribution(receipt, event, contributionAddress(event, wallet));
  assert.deepEqual(mine, {
    event, authority: wallet, validator, round: 3n, directions, ordinal: 1, settledRound: 2n,
    lastDamage: 1002, totalDamage: 1235, roundsPlayed: 2, xp: 143, badge: true,
  });
  assert.throws(() => decodeContribution(receipt, event, contributionAddress(event, operator)));
  const actions = (now, contribution = mine) => bossActions({ boss: b, contribution, registration: "ready", now }, wallet);
  assert.equal(actions(99n).commit, false, "no second prediction");
  assert.equal(actions(99n).sync, false, "round is still open");
  assert.equal(actions(99n, { ...mine, round: 2n }).commit, true);
  assert.equal(actions(100n, { ...mine, round: 2n }).commit, false, "lock is exclusive");
  assert.equal(actions(113n).expire, false);
  assert.equal(actions(114n).expire, true, "strict three-second retry window");
  const view = { boss: b, contribution: mine, registration: "ready", now: 99n };
  assert.throws(() => bossInstructions(view, wallet, "commit", directions));
  assert.equal(pendingDamage(b, mine), null);
  const previous = { ...mine, round: 2n, settledRound: 1n, ordinal: 0 };
  assert.equal(pendingDamage(b, previous), 3, "closed receipt includes ordinal bonus");
  assert.equal(pendingDamage(b, { ...previous, settledRound: 2n }), null);
  assert.deepEqual(bossInstructions({ ...view, contribution: previous }, wallet, "commit", directions),
    [commitBossIx(event, wallet, b.round, directions)]);
  // Same Shield round as tests-magicsvm-rs/tests/magicsvm/world_boss.rs.
  const shield = {
    maxHp: 12000, hp: 10356, roundDamage: 1644, phase: 1, attack: 1, assets: [4, 3, 2],
    startPrice: [1n, 1n, 100000000000n, 50000n, 40000n], endPrice: [1n, 1n, 100030000000n, 49985n, 40012n],
    counts: [0, 1, 0, 0, 0, 1, 0, 0],
  };
  const allocation = { valid: true, damage: [0, 612, 0, 0, 0, 1032, 0, 0], bonus: Array(8).fill(0) };
  checkDamage(shield, allocation);
  assert.throws(() => checkDamage(shield, { ...allocation, damage: [0, 613, 0, 0, 0, 1031, 0, 0] }));
  checkDamage({ ...shield, phase: 3, attack: 2, hp: 0, roundDamage: 5, counts: [0,0,0,0,0,2,0,0] },
    { valid: true, damage: [0,0,0,0,0,2,0,0], bonus: [0,0,0,0,0,1,0,0] });
  console.log("Offline ABI: live client, eight boss instructions + PDAs, VRF/Hydra presence, Borsh layouts, timing and damage OK.");
}

async function devnet() {
  assert.equal(await base.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Solana devnet required");
}

// Compare the actual executable on base, not the IDL or its deployment slot.
// A match on base still does not attest the ER's cached program or VRF service.
async function preflight(file) {
  checkIdl();
  const elf = readFileSync(file ?? new URL("../../target/deploy/candle_clash.so", import.meta.url));
  assert.equal(elf.readUInt32BE(0), 0x7f454c46, "ELF required");
  assert.equal(elf.readUInt32LE(48), 3, "SBPFv3 required");
  await devnet();
  const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  const [dataKey] = PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], loader);
  const [program, account] = await base.getMultipleAccountsInfo([PROGRAM_ID, dataKey]);
  assert.ok(program?.executable && program.owner.equals(loader) && program.data.readUInt32LE() === 2);
  assert.ok(program.data.subarray(4, 36).equals(dataKey.toBuffer()));
  assert.ok(account?.owner.equals(loader) && account.data.readUInt32LE() === 3);
  const data = account.data, deployed = data.subarray(45);
  const match = deployed.subarray(0, elf.length).equals(elf) && !deployed.subarray(elf.length).some(Boolean);
  const [rent, buffer] = await Promise.all([
    base.getMinimumBalanceForRentExemption(Math.max(data.length, elf.length + 45)),
    base.getMinimumBalanceForRentExemption(elf.length + 37),
  ]);
  assert.ok(rent && buffer, "rent estimate unavailable");
  console.log({
    program: PROGRAM_ID.toBase58(), programData: dataKey.toBase58(), slot: String(data.readBigUInt64LE(4)),
    authority: data[12] ? new PublicKey(data.subarray(13, 45)).toBase58() : null,
    localBytes: elf.length, localSha256: createHash("sha256").update(elf).digest("hex"),
    capacityBytes: deployed.length, extendBytes: Math.max(0, elf.length - deployed.length),
    additionalRentLamports: Math.max(0, rent - account.lamports), temporaryBufferLamports: buffer,
    baseBinaryMatches: match,
  });
}

const maskOf = row => row.directions.reduce((mask, d, i) => mask | (d === 1 ? 1 << i : 0), 0);
const rank = row => [row.authority.toBase58(), row.totalDamage];
const sum = values => values.reduce((a, b) => a + b, 0);

// Independently replay the last round from both price captures. Conservation
// alone would miss an incorrect split of the same HP among different wallets.
function checkDamage(b, result) {
  const before = b.hp + b.roundDamage;
  assert.equal(b.maxHp, 12000);
  assert.ok(before > 0 && before <= b.maxHp);
  assert.equal(b.phase, before > 8000 ? 1 : before > 4000 ? 2 : 3);
  assert.ok(b.startPrice.every(v => v > 0n) && b.endPrice.every(v => v > 0n));
  const groups = b.counts.map((count, mask) => {
    if (!count) return 0;
    const hits = b.assets.map((asset, i) => Math.max(0, Number(mod.exports.cardDamage(
      { asset, rarity: 0 }, { direction: mask & (1 << i) ? 1 : -1 }, b.startPrice[asset], b.endPrice[asset],
    ))));
    const correct = hits.filter(Boolean).length;
    const damage = sum(hits);
    const adjusted = b.attack === 0 ? damage + hits[0] : b.attack === 1 ? (correct >= 2 ? damage : 0)
      : correct === 3 ? damage * 2 : Math.floor(damage / 2);
    return count * Math.min(2000, Math.floor(adjusted * (b.phase + 3) / 4));
  });
  const total = sum(groups);
  assert.equal(b.roundDamage, Math.min(before, total), "damage from prices");
  let prefix = 0, allocated = 0;
  for (const [mask, group] of groups.entries()) {
    prefix += group;
    // At most 1024 × 2000 × 12000, exact in a JS integer.
    const through = total ? Math.floor(prefix * b.roundDamage / total) : 0;
    const share = through - allocated, count = b.counts[mask];
    assert.equal(result.damage[mask], count ? Math.floor(share / count) : 0, `damage for mask ${mask}`);
    assert.equal(result.bonus[mask], count ? share % count : 0, `remainder for mask ${mask}`);
    allocated = through;
  }
}

// A complete, synchronized round is required: an incomplete ER scan must never pass.
async function audit(event) {
  const { boss: b } = await readBossView(event, null);
  const rows = await fetchBossContributions(event);
  const current = rows.filter(r => r.round === b.round);
  const result = b.results[Number(b.round) - 1];
  assert.ok(result?.valid, "latest round is not settled with a valid Hydra result");
  checkDamage(b, result);
  assert.ok(b.participants >= 2, "need two or more wallets in the same round");
  assert.equal(current.length, b.participants);
  assert.equal(new Set(current.map(r => r.authority.toBase58())).size, current.length);
  assert.equal(new Set(current.map(r => `${maskOf(r)}:${r.ordinal}`)).size, current.length);
  for (const r of rows) {
    assert.equal(r.round, r.settledRound, `unsynced receipt: ${r.authority}`);
    assert.equal(r.badge, r.totalDamage >= BOSS_BADGE_DAMAGE, "badge threshold");
    const maxXp = r.roundsPlayed * 10 + Math.floor(r.totalDamage / 10);
    // Damage XP is truncated per round; for a historical scan only the bounds survive.
    assert.ok(r.xp <= maxXp && r.xp >= maxXp - Math.max(0, r.roundsPlayed - 1), "XP outside possible range");
    if (r.round !== b.round) continue;
    const mask = maskOf(r);
    assert.ok(r.ordinal < b.counts[mask], "ordinal outside its prediction group");
    assert.equal(r.lastDamage, result.damage[mask] + Number(r.ordinal < result.bonus[mask]));
    assert.ok(r.roundsPlayed > 0 && r.xp >= 10);
  }
  assert.equal(sum(current.map(r => r.lastDamage)), b.roundDamage, "round damage vs receipts");
  assert.equal(sum(rows.map(r => r.totalDamage)), b.maxHp - b.hp, "HP conservation across all wallets");
  assert.deepEqual(b.top.map(rank), rows.filter(r => r.totalDamage > 0).slice(0, 5).map(rank), "top five");
  console.log(`Event ${event} · round ${b.round} · ${b.participants} participants · HP ${b.hp}/${b.maxHp} (−${b.roundDamage})`);
  console.table(rows.map(r => ({ wallet: r.authority.toBase58(), damage: r.totalDamage, XP: r.xp, badge: r.badge })));
  return { boss: b, rows };
}

function devnetSigner(file) {
  try {
    return keypairSigner(Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8")))));
  } catch {
    throw new Error("Cannot read a supplied devnet signer");
  }
}

async function submit(signer, label, ixs, network = "er") {
  const tx = await send(network, [signer], ixs, label);
  console.log(`${label} · ${explorerTx(tx.sig, tx.network)}`);
}

// Keep the two base roles separate. The upgrade signer is needed only for --init.
async function initEvent(event) {
  const { BOSS_UPGRADE_AUTHORITY, BOSS_OPERATOR_ADDRESS } = process.env;
  assert.ok(BOSS_UPGRADE_AUTHORITY && BOSS_OPERATOR_ADDRESS, "set BOSS_UPGRADE_AUTHORITY and BOSS_OPERATOR_ADDRESS");
  const operator = new PublicKey(BOSS_OPERATOR_ADDRESS);
  assert.ok(!operator.equals(PublicKey.default) && PublicKey.isOnCurve(operator.toBytes()), "invalid operator");
  const address = worldBossAddress(event);
  assert.equal(await base.getAccountInfo(address), null, "event already exists; use --delegate or --status");
  const authority = devnetSigner(BOSS_UPGRADE_AUTHORITY);
  await submit(authority, "init_world_boss", [initWorldBossIx(event, authority.publicKey, operator)], "base");
  const account = await base.getAccountInfo(address);
  assert.ok(account?.owner.equals(PROGRAM_ID));
  const b = decodeWorldBoss(account.data, event);
  assert.ok(b.authority.equals(operator) && b.status === S.ready && b.hp === b.maxHp);
  console.log(`Created on base for operator ${operator} · validator ${b.validator}. Next: --delegate ${event}`);
}

async function delegateEvent(event) {
  const account = await base.getAccountInfo(worldBossAddress(event));
  assert.ok(account, "event not initialized");
  if (account.owner.equals(PROGRAM_ID)) {
    const b = decodeWorldBoss(account.data, event);
    const operator = devnetSigner(process.env.BOSS_OPERATOR);
    assert.ok(b.authority.equals(operator.publicKey), "wrong operator");
    await submit(operator, "delegate_world_boss", [delegateWorldBossIx(event, operator.publicKey)], "base");
  } else {
    assert.ok(account.owner.equals(DELEGATION_PROGRAM), "unexpected event owner");
  }
  await waitFor("boss delegated to the ER", 90, async () => {
    try { return await readBossView(event, null); }
    catch { return false; }
  }, 1500);
}

async function showStatus(event) {
  const { boss, now, slot } = await readBossView(event, null);
  console.log(`ER slot ${slot} · clock ${now} · validator ${boss.validator} · operator ${boss.authority}`);
  console.log(`Round ${boss.round} · status ${boss.status} · HP ${boss.hp}/${boss.maxHp} · participants ${boss.participants}`);
}

async function requestRound(event) {
  const view = await readBossView(event, null);
  const operator = devnetSigner(process.env.BOSS_OPERATOR);
  assert.ok(bossActions(view, operator.publicKey).request, "wrong operator or round not ready");
  await submit(operator, "request_boss_round", [requestBossRoundIx(event, operator.publicKey, view.boss.round + 1n)]);
}

async function run(event, initial) {
  const { BOSS_OPERATOR, BOSS_PLAYERS, BOSS_MAX_ROUNDS = "1" } = process.env;
  const files = BOSS_PLAYERS?.split(",").map(x => x.trim()).filter(Boolean);
  const limit = Number(BOSS_MAX_ROUNDS);
  assert.ok(BOSS_OPERATOR && files?.length >= 2, "set BOSS_OPERATOR and BOSS_PLAYERS (two or more paths)");
  assert.ok(Number.isInteger(limit) && limit >= 1 && limit <= BOSS_ROUNDS, "BOSS_MAX_ROUNDS must be 1..12");
  assert.ok([S.ready, S.settled, S.void].includes(initial.status), "need an idle, delegated test event");
  const operator = devnetSigner(BOSS_OPERATOR);
  assert.ok(initial.authority.equals(operator.publicKey), "wrong event operator");
  const players = files.map(devnetSigner);
  assert.equal(new Set(players.map(s => s.publicKey.toBase58())).size, players.length, "duplicate player wallet");
  await Promise.all(players.map(async p => {
    const state = await checkBossRegistration(event, p.publicKey);
    if (state === "missing" || state === "created") {
      await submit(p, "join", joinBossIxs(event, p.publicKey, state), "base");
    }
    await waitFor("ER delegation", 90, async () => (await checkBossRegistration(event, p.publicKey)) === "ready", 1500);
  }));

  let boss = initial;
  for (let n = 0; n < limit && boss.status < S.defeated; n++) {
    const round = boss.round + 1n;
    const before = await Promise.all(players.map(async p => (await fetchWorldBoss(event, p.publicKey)).contribution));
    assert.ok(before.every(r => r.round === r.settledRound), "sync previous rounds before starting");
    await submit(operator, "request VRF", [requestBossRoundIx(event, operator.publicKey, round)]);
    const opened = await waitFor("VRF callback", 40, async () => {
      const { boss: b } = await fetchWorldBoss(event);
      return b.round === round && b.status === S.open && b;
    });
    assert.ok(opened.start > opened.locksAt && opened.end - opened.start === 60n);
    assert.equal(opened.participants, 0, "use an isolated test event");
    console.log(`VRF: ${opened.assets.map(i => mod.exports.ASSETS[i]).join("/")} · attack ${opened.attack} · Hydra ${opened.crank}`);
    // Opposite calls on distinct wallets, all in flight during the same open window.
    const masks = [0, 7, 1, 6, 2, 5, 3, 4];
    const picks = players.map((_, i) => [1, 2, 4].map(bit => masks[i % masks.length] & bit ? 1 : -1));
    await Promise.all(players.map((p, i) => submit(p, `commit ${i}`, [commitBossIx(event, p.publicKey, round, picks[i])])));
    // Different payload: this must reach the program, not hit the RPC signature cache.
    await assert.rejects(
      submit(players[0], "duplicate", [commitBossIx(event, players[0].publicKey, round, picks[1])]),
      err => /BossAlreadyCommitted|prediction already committed|0x179c\b|"Custom":6044\b/i.test([err.message, ...(err.logs ?? [])].join(" ")),
      "duplicate must fail specifically with BossAlreadyCommitted (6044)",
    );
    const committed = await fetchWorldBoss(event, players[0].publicKey);
    assert.equal(committed.boss.participants, players.length);
    assert.deepEqual(committed.contribution.directions, picks[0]);
    const settled = await waitFor("Hydra settlement", 105, async () => {
      const { boss: b } = await fetchWorldBoss(event);
      assert.equal(b.round, round, "another operator advanced the round");
      return b.status >= S.settled && b;
    }, 1500);
    assert.ok(settled.results[Number(round) - 1].valid, "Hydra did not settle a valid round");
    assert.ok(settled.startPrice.every(v => v > 0n) && settled.endPrice.every(v => v > 0n));
    assert.equal(boss.hp - settled.hp, settled.roundDamage);
    await Promise.all(players.map(p => submit(p, "sync", [syncBossIx(event, p.publicKey)])));
    const first = await fetchWorldBoss(event, players[0].publicKey);
    // A different payer proves that a second, permissionless sync is idempotent.
    await submit(players[1], "repeat sync", [syncBossIx(event, players[0].publicKey)]);
    const again = await fetchWorldBoss(event, players[0].publicKey);
    assert.deepEqual(again.contribution, first.contribution);
    assert.deepEqual(again.boss, first.boss);
    const checked = await audit(event);
    assert.equal(checked.boss.round, round);
    for (const [i, prev] of before.entries()) {
      const row = checked.rows.find(r => r.authority.equals(prev.authority));
      assert.ok(row && row.round === round);
      assert.deepEqual(row.directions, picks[i]);
      assert.equal(row.roundsPlayed, prev.roundsPlayed + 1);
      assert.equal(row.totalDamage, prev.totalDamage + row.lastDamage);
      assert.equal(row.xp, prev.xp + 10 + Math.floor(row.lastDamage / 10), "XP delta");
    }
    boss = checked.boss;
    if (boss.roundDamage > 0 && checked.rows.some(r => r.round === round && r.badge)) return;
  }
  throw new Error("No positive damage with a badge observed within the round limit. Real prices decide damage.");
}

const [first, arg] = process.argv.slice(2);
const mode = first?.startsWith("--") ? first : "--audit";
if (mode === "--check-idl") {
  checkIdl(arg);
} else if (mode === "--preflight") {
  await preflight(arg);
} else {
  const event = parseBossEventId(first === mode ? arg : first);
  const writes = ["--init", "--delegate", "--request", "--run"];
  assert.ok(event && [...writes, "--status", "--audit"].includes(mode),
    "usage: smoke-world-boss.mjs [--status|--audit|--init|--delegate|--request|--run] EVENT | --check-idl [file] | --preflight [binary]");
  if (writes.includes(mode)) checkIdl();
  await devnet();
  console.log(`World Boss ${worldBossAddress(event)} · ${PROGRAM_ID}`);
  if (mode === "--init") {
    await initEvent(event);
  } else if (mode === "--delegate") {
    await delegateEvent(event);
    await showStatus(event);
  } else if (mode === "--status") {
    await showStatus(event);
  } else if (mode === "--request") {
    await requestRound(event);
  } else if (mode === "--run") {
    await run(event, (await readBossView(event, null)).boss);
    console.log("PASS · concurrent commitments, duplicate rejection, Hydra, HP, ranking, repeated sync, badge and XP");
  } else {
    const { boss, rows } = await audit(event);
    assert.ok(boss.hp < boss.maxHp && rows.some(r => r.badge), "no positive damage and earned badge to verify yet");
    console.log("PASS · read-only receipt audit (use --run for rejection and idempotency checks)");
  }
}
