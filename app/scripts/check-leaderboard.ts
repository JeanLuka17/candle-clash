// Checks the leaderboard reader: offline decoding/ranking on Player bytes made
// by the app's own coder, then a live read of devnet (base + ER).
//   node app/scripts/check-leaderboard.mjs
import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { coder } from "../src/lib/chain";
import { fetchLeaderboard, rankRows, toRow, type LeaderRow } from "../src/lib/leaderboard";
import { playerAddress } from "../src/lib/game";

async function playerBytes(authority: PublicKey, wins: number, losses: number, played: number): Promise<Buffer> {
  const card = { asset: 0, rarity: 0, power_bps: 14400 };
  return coder.accounts.encode("Player", {
    authority,
    owed: new BN(0),
    cards: Array.from({ length: 16 }, () => card),
    card_count: 3,
    wins,
    losses,
    duels_played: played,
    pending_pack: false,
    active_slot: 255,
    pack_request_id: new BN(0),
    pack_requested_at: new BN(0),
    bump: 255,
  });
}

// Offline
const a = Keypair.generate().publicKey;
const b = Keypair.generate().publicKey;
const c = Keypair.generate().publicKey;
const d = Keypair.generate().publicKey;
const bytes = await playerBytes(a, 3, 1, 5);
assert.equal(bytes.length, 144, "Player size");
const ra = toRow(bytes);
assert.ok(ra.wallet.equals(a));
assert.deepEqual([ra.wins, ra.losses, ra.draws, ra.played], [3, 1, 1, 5]);
assert.equal(ra.winRate, 0.6);
const rows: LeaderRow[] = [
  ra,
  toRow(await playerBytes(b, 3, 0, 3)), // same wins, better rate -> above a
  toRow(await playerBytes(c, 0, 0, 0)), // no duels -> null rate, last
  toRow(await playerBytes(d, 5, 9, 14)), // most wins -> first
];
const order = rankRows(rows).map((r) => r.wallet.toBase58());
assert.deepEqual(order, [d, b, a, c].map((k) => k.toBase58()), "ranking order");
assert.equal(toRow(await playerBytes(c, 0, 0, 0)).winRate, null);
console.log("offline: decode and ranking OK");

// Live
const t0 = Date.now();
const live = await fetchLeaderboard();
const ms = Date.now() - t0;
assert.ok(live.length > 0, "at least one player on devnet");
for (const r of live) assert.ok(r.wins + r.losses <= r.played, "wins + losses <= played");
assert.deepEqual(live.map((r) => r.wallet.toBase58()), rankRows(live).map((r) => r.wallet.toBase58()), "sorted");
console.log(`live: ${live.length} players in ${ms} ms`);
for (const [i, r] of live.entries()) {
  console.log(
    `  #${i + 1} ${r.wallet.toBase58()} (player ${playerAddress(r.wallet).toBase58().slice(0, 6)}…) ` +
      `W ${r.wins} L ${r.losses} D ${r.draws} played ${r.played} win% ${r.winRate === null ? "—" : (r.winRate * 100).toFixed(0)}`,
  );
}
console.log("OK");
