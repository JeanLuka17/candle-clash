// World Boss v1 is deliberately independent of the financial IDL. Fixed Borsh
// fields in programs/candle-clash/src/world_boss.rs; no player/session accounts.
import { utils } from "@coral-xyz/anchor";
import {
  PublicKey, SYSVAR_CLOCK_PUBKEY, SYSVAR_SLOT_HASHES_PUBKEY, SystemProgram, TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import { base, er, isDelegatedOnEr, pda } from "./chain";
import { DELEGATION_PROGRAM, ER_VALIDATOR, PROGRAM_ID, VRF_TIMEOUT_S } from "./config";

export const BOSS_ROUNDS = 12;
export const BOSS_CAPACITY = 1024;
export const BOSS_BADGE_DAMAGE = 1_000;
export const BossStatus = {
  ready: 0, pending: 1, open: 2, running: 3, settled: 4, void: 5, defeated: 6, escaped: 7,
} as const;

function u64(n: bigint) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}

export const worldBossAddress = (event: bigint) => pda([Buffer.from("world_boss_v1"), u64(event)]);
export const contributionAddress = (event: bigint, wallet: PublicKey) =>
  pda([Buffer.from("boss_contribution_v1"), u64(event), wallet.toBuffer()]);

// First eight bytes of SHA-256("account:<name>" / "global:<name>").
const bossDisc = Buffer.from("14e6ebabb7ccfe99", "hex");
const contributionDisc = Buffer.from("c114ba6eb6d4ce92", "hex");
const instructions = {
  init_world_boss: "029ab179248bd09e",
  delegate_world_boss: "7634b659e6440bf5",
  init_boss_contribution: "f0c783a3d2171748",
  delegate_boss_contribution: "a18d08a063f6d60b",
  request_boss_round: "fcee62c20248a2bb",
  commit_boss_prediction: "096b972213f73a21",
  sync_boss_contribution: "eb120ab9972bb3eb",
  expire_boss_round: "501071d7f2a250a5",
};

function reader(data: Buffer, disc: Buffer, event: bigint) {
  let offset = 0;
  const take = (size: number) => {
    const start = offset;
    offset += size;
    return data.subarray(start, offset);
  };
  const key = () => new PublicKey(take(32));
  const uint64 = () => take(8).readBigUInt64LE();
  const byte = () => take(1).readUInt8();
  if (!take(8).equals(disc) || uint64() !== event) throw new Error("Wrong World Boss account or event");
  const authority = key();
  const validator = key();
  if (!validator.equals(ER_VALIDATOR)) throw new Error("Wrong World Boss validator");
  return {
    authority, validator, key, uint64, byte,
    i8: () => take(1).readInt8(),
    i64: () => take(8).readBigInt64LE(),
    u16: () => take(2).readUInt16LE(),
    u32: () => take(4).readUInt32LE(),
    bool: () => {
      const value = byte();
      if (value > 1) throw new Error("Invalid Borsh bool");
      return value === 1;
    },
    finish: () => {
      if (offset !== data.length) throw new Error("Unsupported World Boss account layout");
    },
  };
}

export function decodeWorldBoss(data: Buffer, event: bigint) {
  const r = reader(data, bossDisc, event);
  const boss = {
    event, authority: r.authority, validator: r.validator,
    maxHp: r.u32(), hp: r.u32(), status: r.byte(), round: r.uint64(), phase: r.byte(), attack: r.byte(),
    assets: Array.from({length: 3}, r.byte),
    requestedAt: r.i64(), locksAt: r.i64(), start: r.i64(), end: r.i64(),
    startPrice: Array.from({length: 5}, r.i64), endPrice: Array.from({length: 5}, r.i64),
    crank: r.key(), participants: r.u16(), counts: Array.from({length: 8}, r.u16), roundDamage: r.u32(),
    results: Array.from({length: BOSS_ROUNDS}, () => ({
      valid: r.bool(), damage: Array.from({length: 8}, r.u32), bonus: Array.from({length: 8}, r.u16),
    })),
    top: Array.from({length: 5}, () => ({ authority: r.key(), totalDamage: r.u32() }))
      .filter(row => row.totalDamage > 0),
  };
  r.finish();
  if (!boss.maxHp || boss.hp > boss.maxHp || boss.status > BossStatus.escaped ||
      boss.round > BigInt(BOSS_ROUNDS) || boss.participants > BOSS_CAPACITY ||
      (boss.status === BossStatus.ready) !== (boss.round === 0n) ||
      boss.participants !== boss.counts.reduce((sum, n) => sum + n, 0) ||
      (boss.locksAt > 0n && (boss.attack > 2 || new Set(boss.assets).size !== 3 || boss.assets.some(i => i > 4))) ||
      ((boss.status === BossStatus.open || boss.status === BossStatus.running) && !boss.locksAt)) {
    throw new Error("Invalid World Boss state");
  }
  return boss;
}

export function decodeContribution(data: Buffer, event: bigint, address: PublicKey) {
  const r = reader(data, contributionDisc, event);
  const entry = {
    event, authority: r.authority, validator: r.validator,
    round: r.uint64(), directions: Array.from({length: 3}, r.i8), ordinal: r.u16(),
    settledRound: r.uint64(), lastDamage: r.u32(), totalDamage: r.u32(), roundsPlayed: r.byte(),
    xp: r.u32(), badge: r.bool(),
  };
  r.finish();
  if (!contributionAddress(event, entry.authority).equals(address) || entry.settledRound > entry.round ||
      entry.round > BigInt(BOSS_ROUNDS) || (entry.round > 0n && entry.directions.some(d => Math.abs(d) !== 1))) {
    throw new Error("Invalid World Boss contribution");
  }
  return entry;
}

export type Boss = ReturnType<typeof decodeWorldBoss>;
export type Contribution = ReturnType<typeof decodeContribution>;
export type Registration = "spectator" | "missing" | "created" | "delegating" | "ready";

/** Check delegation separately: the ER can also serve an undelegated base copy. */
export async function checkBossRegistration(event: bigint, wallet: PublicKey | null): Promise<Registration> {
  const boss = worldBossAddress(event);
  const entry = wallet && contributionAddress(event, wallet);
  const [[bossBase, entryBase], delegated] = await Promise.all([
    base.getMultipleAccountsInfo(entry ? [boss, entry] : [boss]),
    isDelegatedOnEr(boss),
  ]);
  if (!delegated || !bossBase?.owner.equals(DELEGATION_PROGRAM)) throw new Error("World Boss not delegated");
  if (!entry) return "spectator";
  if (!entryBase) return "missing";
  if (entryBase.owner.equals(PROGRAM_ID)) {
    decodeContribution(entryBase.data, event, entry);
    return "created";
  }
  if (!entryBase.owner.equals(DELEGATION_PROGRAM)) throw new Error("Wrong contribution owner");
  return (await isDelegatedOnEr(entry)) ? "ready" : "delegating";
}

/** Boss, ER Clock and the current receipt must all come from the same slot. */
export async function fetchWorldBoss(event: bigint, participant: PublicKey | null = null) {
  const entry = participant && contributionAddress(event, participant);
  const addresses = [worldBossAddress(event), SYSVAR_CLOCK_PUBKEY];
  if (entry) addresses.push(entry);
  const { context, value: [account, clock, mine] } = await er.getMultipleAccountsInfoAndContext(addresses);
  if (!account?.owner.equals(PROGRAM_ID)) throw new Error("World Boss unavailable on ER");
  const boss = decodeWorldBoss(account.data, event);
  if (entry && !mine?.owner.equals(PROGRAM_ID)) throw new Error("Contribution unavailable on ER");
  const contribution = entry && mine ? decodeContribution(mine.data, event, entry) : null;
  if (contribution && contribution.round > boss.round) throw new Error("Inconsistent contribution");
  const now = clock?.data.readBigInt64LE(32);
  if (!now || now < 0n) throw new Error("Missing ER Clock");
  return { boss, contribution, now, slot: context.slot };
}

export async function readBossView(event: bigint, wallet: PublicKey | null, registration?: Registration) {
  const state = registration ?? await checkBossRegistration(event, wallet);
  const snapshot = await fetchWorldBoss(event, state === "ready" ? wallet : null);
  return { ...snapshot, registration: state };
}

export type BossView = Awaited<ReturnType<typeof readBossView>>;

/** The same checks drive the buttons and the fresh read immediately before signing. */
export function bossActions({ boss: b, contribution: mine, registration, now }: BossView, wallet: PublicKey | null) {
  const s = BossStatus;
  const retry = 3n;
  return {
    join: b.status < s.defeated && (registration === "missing" || registration === "created"),
    commit: !!mine && mine.round < b.round && b.status === s.open && b.participants < BOSS_CAPACITY &&
      now >= b.locksAt - 20n && now < b.locksAt,
    sync: !!mine && mine.round > mine.settledRound && (mine.round < b.round || b.status >= s.settled),
    request: !!wallet && b.authority.equals(wallet) && b.round < BigInt(BOSS_ROUNDS) && b.hp > 0 &&
      (b.status === s.ready || b.status === s.settled || b.status === s.void),
    expire: (b.status === s.pending && now >= b.requestedAt + BigInt(VRF_TIMEOUT_S)) ||
      (b.status === s.open && now > b.start + retry) || (b.status === s.running && now > b.end + retry),
  };
}

/** Only a closed receipt has a damage allocation; do not credit it locally. */
export function pendingDamage(boss: Boss, mine: Contribution) {
  if (mine.round <= mine.settledRound || (mine.round === boss.round && boss.status < BossStatus.settled)) return null;
  const result = boss.results[Number(mine.round) - 1];
  if (!result?.valid) return null;
  const mask = mine.directions.reduce((m, d, i) => d === 1 ? m | (1 << i) : m, 0);
  return result.damage[mask] + Number(mine.ordinal < result.bonus[mask]);
}

/** Full ranking for verification; the live HUD only needs the boss PDA's top five. */
export async function fetchBossContributions(event: bigint) {
  const prefix = Buffer.concat([contributionDisc, u64(event)]);
  const accounts = await er.getProgramAccounts(PROGRAM_ID, {
    filters: [{ memcmp: { offset: 0, bytes: utils.bytes.bs58.encode(prefix) } }],
  });
  const rows = new Map<string, Contribution>();
  for (const { pubkey, account } of accounts) {
    if (!account.owner.equals(PROGRAM_ID)) continue;
    const row = decodeContribution(account.data, event, pubkey);
    rows.set(pubkey.toBase58(), row);
  }
  return [...rows.values()].sort((a, b) => b.totalDamage - a.totalDamage ||
    a.authority.toBuffer().compare(b.authority.toBuffer()));
}

const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
function instruction(name: keyof typeof instructions, keys: AccountMeta[], ...args: Buffer[]) {
  return new TransactionInstruction({
    programId: PROGRAM_ID, keys, data: Buffer.concat([Buffer.from(instructions[name], "hex"), ...args]),
  });
}

function delegationKeys(wallet: PublicKey, entry: PublicKey) {
  return [
    meta(wallet, true, true),
    meta(pda([Buffer.from("buffer"), entry.toBuffer()]), true),
    meta(pda([Buffer.from("delegation"), entry.toBuffer()], DELEGATION_PROGRAM), true),
    meta(pda([Buffer.from("delegation-metadata"), entry.toBuffer()], DELEGATION_PROGRAM), true),
    meta(entry, true), meta(PROGRAM_ID), meta(DELEGATION_PROGRAM), meta(SystemProgram.programId),
  ];
}

/** Operator tooling only. The upgrade authority creates the PDA, the appointed operator delegates it. */
export function initWorldBossIx(event: bigint, upgradeAuthority: PublicKey, operator: PublicKey) {
  const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  return instruction("init_world_boss", [
    meta(upgradeAuthority, true, true), meta(pda([PROGRAM_ID.toBuffer()], loader)),
    meta(worldBossAddress(event), true), meta(SystemProgram.programId),
  ], u64(event), ER_VALIDATOR.toBuffer(), operator.toBuffer());
}

export function delegateWorldBossIx(event: bigint, operator: PublicKey) {
  return instruction("delegate_world_boss", delegationKeys(operator, worldBossAddress(event)), u64(event));
}

export function joinBossIxs(event: bigint, wallet: PublicKey, state: "missing" | "created") {
  const entry = contributionAddress(event, wallet);
  const init = instruction("init_boss_contribution", [
    meta(wallet, true, true), meta(worldBossAddress(event)), meta(entry, true), meta(SystemProgram.programId),
  ], u64(event));
  const delegate = instruction("delegate_boss_contribution", delegationKeys(wallet, entry), u64(event));
  return state === "missing" ? [init, delegate] : [delegate];
}

export function requestBossRoundIx(event: bigint, authority: PublicKey, round: bigint) {
  return instruction("request_boss_round", [
    meta(authority, true, true), meta(worldBossAddress(event), true),
    meta(new PublicKey("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc"), true),
    meta(pda([Buffer.from("identity")])), meta(new PublicKey("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz")),
    meta(SYSVAR_SLOT_HASHES_PUBKEY), meta(SystemProgram.programId),
  ], u64(round));
}

export function commitBossIx(event: bigint, wallet: PublicKey, round: bigint, directions: readonly number[]) {
  if (directions.length !== 3 || directions.some(d => d !== 1 && d !== -1)) throw new Error("Invalid directions");
  return instruction("commit_boss_prediction", [
    meta(wallet, false, true), meta(worldBossAddress(event), true), meta(contributionAddress(event, wallet), true),
  ], u64(round), Buffer.from(directions));
}

export function syncBossIx(event: bigint, wallet: PublicKey) {
  return instruction("sync_boss_contribution", [
    meta(worldBossAddress(event), true), meta(contributionAddress(event, wallet), true),
  ]);
}

export function expireBossIx(event: bigint, round: bigint) {
  return instruction("expire_boss_round", [meta(worldBossAddress(event), true)], u64(round));
}

export type BossAction = keyof ReturnType<typeof bossActions>;

export function bossInstructions(view: BossView, wallet: PublicKey, action: BossAction, directions: number[]) {
  if (!bossActions(view, wallet)[action]) throw new Error("World Boss action unavailable");
  const { boss: { event, round }, registration } = view;
  switch (action) {
    case "join":
      if (registration !== "created" && registration !== "missing") throw new Error("Already registered");
      return joinBossIxs(event, wallet, registration);
    case "commit": return [commitBossIx(event, wallet, round, directions)];
    case "request": return [requestBossRoundIx(event, wallet, round + 1n)];
    case "expire": return [expireBossIx(event, round)];
    case "sync": return [syncBossIx(event, wallet)];
  }
}
