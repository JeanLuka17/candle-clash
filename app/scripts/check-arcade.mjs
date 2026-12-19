// Use the same TS sources as Vite, including integer scoring and the oracle capture.
// No network, Phantom or funded keys. Run: node app/scripts/check-arcade.mjs
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";

const { outputFiles } = await build({
  stdin: {
    contents: ["arcade", "challenge", "progress", "moves", "tactics", "rewards"].map(name => `export * from "./${name}";`).join("\n"),
    resolveDir: fileURLToPath(new URL("../src/lib/", import.meta.url)),
  },
  define: { "import.meta.env": "{}" }, write: false, platform: "node", format: "cjs", bundle: true,
});
const mod = { exports: {} };
new Function("module", "require", outputFiles[0].text)(mod, createRequire(import.meta.url));
const { scenario, simulate, tacticalScore, unpack, signChallenge, inviteLink, readChallenge, challengeSeed,
  snapshotDeck, restoreDeck, fresh, record, today, challengeId, rememberReply } = mod.exports;
const { BattleDirector, topCards, carrySlot, nextAttack, pairs, NEXUS, COMBO, TRIPLE } = mod.exports;

const lesson = scenario("lesson", 1);
for (const [deck, total, winner] of [["012",584n,2],["062",960n,1]]) {
  const result = simulate(lesson, unpack(deck), lesson.bot, 60, []);
  assert.equal(result.duel.score_a, total);
  assert.equal(result.duel.score_b, 860n);
  assert.equal(result.duel.winner, winner);
  assert.equal(result.duel.stake, 0n);
  assert.equal(result.replay.alternatives[1], winner === 1 ? 584n : 960n);
  if (winner === 1) {
    const lastSecond = simulate(lesson, unpack(deck), lesson.bot, 59, []);
    const botAt59 = simulate(lesson, lesson.bot, unpack(deck), 59, []);
    assert(lastSecond.replay.side.total < botAt59.replay.side.total);
  }
}
assert.deepEqual(scenario("daily", 100), scenario("daily", 100));
assert.notEqual(scenario("daily", 100).start, scenario("daily", 101).start);
assert.equal(scenario("draft", 100).pool.length, 6);
assert(scenario("boss", 100).bot.cards.every(c => c.rarity === 3));
const rounds = [1, 2, 3, 4, 5].map(stage => scenario("survival", 100, stage));
assert.deepEqual(rounds.map(r => r.bot.cards.reduce((sum,c) => sum+c.rarity,0)), [0,1,3,6,9]);

// Open 100, middle 101, close 100: LONG until the turn, then SHORT.
const path = [10000n,10100n,10000n].map(x => Array(5).fill(x));
const turn = [{kind:"turn",index:0,frame:1,locked:14400}];
const hand = unpack("012");
// A flat market isolates enemy strikes, counter rewards and cooldowns. The
// same input must never affect either signed PvP or the guided replay.
const flat = {...lesson,mode:"training",prices:Array.from({length:61},()=>Array(5).fill(100000n))};
const cast = (kind,frame,index=0,fighter=index) => ({kind,frame,index,fighter,locked:0});
const duelAt = (n,moves,round=flat) => simulate(round,hand,round.bot,n,moves);
assert.equal(duelAt(16,[]).replay.side.total,0n);
assert.equal(duelAt(17,[]).replay.side.total,-150n);
assert.equal(duelAt(17,[cast("counter",11)]).replay.side.total,-150n);
assert.equal(duelAt(17,[cast("counter",12),cast("counter",13)]).replay.side.total,150n);
assert.equal(duelAt(17,[cast("shield",16)]).replay.side.total,0n);
const rescue = [cast("counter",12),cast("shield",32),cast("counter",44)];
assert.equal(duelAt(60,[]).duel.winner,2);
assert.equal(duelAt(60,rescue).duel.winner,1);
assert.equal(duelAt(60,rescue).duel.score_a,300n);
for (const mode of ["lesson","pvp"]) {
  const scoped = {...flat,mode};
  assert.equal(duelAt(60,rescue,scoped).duel.score_a,0n);
}
assert.deepEqual(duelAt(60,[cast("ultimate",0),cast("combo",2),cast("turn",29),cast("invert",8)]).log.accepted,[]);
// With no other spending, the fifth market tick charges one team-wide ultimate.
const earlyUlt = [cast("ultimate",4),cast("ultimate",5),cast("ultimate",35,1)];
assert.equal(duelAt(5,earlyUlt).log.energy,0);
assert.deepEqual(duelAt(60,earlyUlt).log.accepted.map(m=>m.frame),[5]);
assert.deepEqual(duelAt(10,[cast("shield",0),...earlyUlt,cast("ultimate",10)]).log.accepted.map(m=>m.frame),[0,10]);
const finalCall = duelAt(60,[cast("risk",49),cast("guard",50),cast("risk",52)]);
assert.deepEqual(finalCall.log.accepted.map(m=>m.kind),["guard"]);
const tilt = {...flat,prices:flat.prices.map((row,t)=>row.map((v,i)=>i===0 && t>=5?v-100n:v))};
assert.equal(duelAt(4,[],tilt).log.rally,-1);
assert.equal(duelAt(5,[],tilt).log.rally,5);
assert.equal(duelAt(10,[],tilt).log.energy,75);
const ice = {...flat,prices:flat.prices.map((row,t)=>row.map((v,i)=>i===1 && t>=4?v-100n:v))};
assert.equal(duelAt(4,[cast("freeze",1,1)],ice).replay.side.total,0n);
assert(duelAt(4,[],ice).replay.side.total < 0n);
// Old character assignments must not override the coin's ultimate.
assert.equal(duelAt(14,[cast("ultimate",12,0,9)]).replay.side.total,150n);
assert.equal(duelAt(14,[cast("ultimate",12,0,11)]).duel.deck_a[0].direction,1);
const rallyBTC = {...flat, prices:flat.prices.map((row,t)=>row.map((v,i)=>i===1 && t>=13?v+100n:v))};
const gold = duelAt(14,[cast("ultimate",12,1,6)],rallyBTC);
assert.equal(gold.log.accepted[0].fighter,1);
assert.equal(gold.replay.side.total,3n*duelAt(14,[],rallyBTC).replay.side.total);
assert.equal(tacticalScore(hand,path,1,turn).lines[0].damage, 14400n);
const after = tacticalScore(hand,path,2,turn);
assert.equal(after.lines[0].damage, 14400n + 14256n);
assert.equal(after.lines[1].damage, 0n);
assert.equal(hand.deck[0].direction,1);
for (const [asset, direction, expected] of [[0,-1,-7200n],[1,1,21300n],[2,-1,14000n],[3,-1,-20800n],[4,-1,-9500n]]) {
  const single = unpack(String(asset + (direction < 0 ? 5 : 0)));
  assert.equal(tacticalScore(single,path,1,[{kind:"power",frame:0,index:0,locked:0}]).total,expected);
}
// A mid-round shield doesn't erase an earlier loss. A turn doesn't consume it.
const shield = [{kind:"power",frame:1,index:0,locked:-10000}];
const reversed = [...shield,{...turn[0],locked:-10000}];
assert.equal(tacticalScore(unpack("9"),path,2,reversed).total,-10000n - 9900n + 500n);
assert.equal(tacticalScore(unpack("9"),path,2,shield).total,-10000n + 9900n);
const saved = snapshotDeck(hand.cards,hand.deck);
assert.deepEqual(restoreDeck(saved,hand.cards.slice().reverse()).map(p => p.card_idx),[2,1,0]);
assert.equal(restoreDeck([saved[0],saved[0]],hand.cards).length,1);
const entry = {id:"one",mode:"live",a:12,b:5,at:Date.now(),deck:saved,comeback:true};
const recorded = record(fresh(),entry);
const boss = {...entry,mode:"boss",boss:6};
assert.deepEqual(record(fresh(),{...boss,a:-1}).trophies,[]);
assert.deepEqual(record(fresh(),{...boss,mode:"training"}).trophies,[]);
const trophies = record(fresh(),boss);
assert.deepEqual(record(trophies,{...boss,id:"again"}).trophies,[6]);
const withCalls = record(fresh(),{...entry,callXP:15});
assert.equal(withCalls.xp,recorded.xp+15);
assert.equal(record(withCalls,{...entry,damage:[4,5,3]}).xp,record(recorded,{...entry,damage:[4,5,3]}).xp+15);
const full = {...entry,damage:[4,5,3]};
const enriched = record(recorded,full);
// Count net results, never the returned stake. A late price log must not
// credit a match twice, and simulated dollars cannot leak into cUSDC play.
const { chipNet, signedChips, virtualDollars } = mod.exports;
assert.deepEqual([1,2,0,3,4].map(w => chipNet(5000001n,w)),[5000001n,-5000001n,0n,0n,0n]);
assert.equal(signedChips(-5000001n).replace(",","."),"−5.000001");
assert.equal(virtualDollars(0).replace(",","."),"$0.00");
assert.equal(enriched.arcadeNet,0);
assert.equal(trophies.arcadeNet,250);
const changed = record(trophies,{...boss,damage:[4,5,3]});
assert.equal(changed.arcadeNet,250);
assert.equal(changed.history[0].virtualNet,250);
const losing = record(changed,{...entry,mode:"pulse",id:"down",a:8,b:10});
assert.equal(losing.arcadeNet,150);
assert.equal(losing.history[0].virtualNet,-100);
assert.equal(record(losing,{...entry,mode:"draft",id:"tie",a:5,b:5}).arcadeNet,150);
assert.equal(enriched.wins, 1);
assert.equal(enriched.stats[0].uses, 1);
assert.equal(enriched.xp, 50 + 3*40);
assert.deepEqual(record(enriched,full),enriched);
assert.equal(record(enriched,{...full,mode:"lesson",id:"lesson"}),enriched);
const signed = {...full,id:"signed",mode:"pvp"};
let profile = record(enriched,signed);
profile = record(profile,{...full,mode:"daily",id:"daily",challengeDay:today()});
for(let i=0; i<50; i++) profile = record(profile,{...full,id:`practice${i}`,mode:"training"});
assert.equal(profile.history.length,50);
assert.equal(profile.dailyBest.score,12);
assert.equal(record(profile,signed),profile);
assert.equal(profile.arcadeNet,5250);
assert.equal(record(profile,full),profile);
assert.equal(profile.xp, 53*50 + 3*40);

// Combat visuals never read ahead. Re-renders of the same sample are not a streak.
for (let asset=0;asset<mod.exports.attacks.length;asset++) {
  if (asset===COMBO) continue;
  const moves = Array.from({length:12},()=>nextAttack(asset));
  for (let i=0;i<12;i+=4) assert.equal(new Set(moves.slice(i,i+4)).size,4);
  assert.ok(moves.every((v,i) => v !== moves[i-1]));
}
const side = (points, assets = [0,1,2]) => ({
  lines: points.map((p,i) => ({card:{asset:assets[i]},damage:BigInt(p)})),
  total: BigInt(points.reduce((a,b)=>a+b,0)),
});
const lead = side([700,100,-200]), trail = side([200,200,0]);
assert.deepEqual(topCards(side([-1,0,-2]).lines), []);
assert.equal(topCards(trail.lines).length, 2);
assert.equal(carrySlot(side([300,300,-900]).lines), -1);
const tick = (t, teams = [lead,trail]) => ({teams, tick:t, left:60-t, at:t*1000,tactical:true});
const dir = new BattleDirector();
assert.equal(dir.observe(tick(8), true), undefined);
assert.equal(dir.observe(tick(8), true), undefined);
assert.equal(dir.observe(tick(9), true).asset, 0);
assert.equal(dir.observe(tick(10,[trail,lead]), true), undefined);
assert.equal(dir.observe(tick(22,[trail,lead]), true), undefined); // skipped frames
assert.equal(dir.observe(tick(23,[trail,lead]), true).rival, true);
const turnDirector = new BattleDirector();
for (let t=24;t<=30;t++) assert.equal(turnDirector.observe(tick(t), true), undefined);
assert.equal(turnDirector.observe(tick(31),false), undefined); // reduced motion
assert.equal(turnDirector.stars[0],0);
const triggered = (team, options={}) => {
  const d = new BattleDirector();
  d.observe({...tick(10,[trail,team]),...options},true);
  return d.observe({...tick(11,[trail,team]),...options},true);
};
for (const [i,pair] of pairs.entries()) {
  const combo = triggered(side([350,350,-100],[...pair,pair[0]]));
  assert.equal(combo.asset, COMBO);
  assert.equal(combo.variant,i);
  assert.equal(combo.cards.length,2);
}
assert.equal(triggered(side([250,250,250])).variant, TRIPLE);
assert.equal(triggered(side([350,350,-100],[1,3,4]),{boss:true}).asset, NEXUS);
assert.equal(triggered(side([350,350,-100],[1,3,4]),{pvp:true}),undefined);

globalThis.location = new URL("https://candle.example/");
const signer = () => {
  const pair = Keypair.generate();
  return {publicKey:pair.publicKey,signMessage:async msg => ({signature:ed25519.sign(msg,pair.secretKey.slice(0,32))})};
};
const host = signer(), guest = signer();
const decode = c => readChallenge(new URL(inviteLink(c)).hash);
const invite = await signChallenge(host,host.publicKey,guest.publicKey.toBase58(),hand,null);
assert.equal(decode({...invite,picks:"062"}),null);
assert.equal(decode({...invite,to:signer().publicKey.toBase58()}),null);
await assert.rejects(signChallenge(host,host.publicKey,"",hand,invite));
const answer = await signChallenge(guest,guest.publicKey,"",unpack("354"),decode(invite));
assert.equal(decode({...answer,reply:"304"}),null);
assert.equal(decode({...answer,proof:invite.signature}),null);
const result = decode(answer);
const cached = rememberReply(fresh(), result);
const retry = await signChallenge(guest,guest.publicKey,"",unpack("062"),decode(invite));
assert.equal(rememberReply(cached,retry),cached);
assert.equal(readChallenge(cached.replies[challengeId(invite)]).reply,"354");
const game = scenario("pvp",await challengeSeed(result));
const play = (a,b) => simulate(game,unpack(a),unpack(b),60,[]).duel;
const a = play(result.picks,result.reply), b = play(result.reply,result.picks);
assert.equal(a.score_a,b.score_b);
assert.equal(a.score_b,b.score_a);
console.log("OK: tutorial, Arcade, energy, strikes, counter, comeback, ultimates, turn, powers, cinema, combos, MVP, decks, XP, signed PvP and tamper rejection");
