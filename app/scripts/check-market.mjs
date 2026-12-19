// Offline: node app/scripts/check-market.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: ["arcade", "challenge", "marketEvents", "synergies", "tactics"]
      .map(name => `export * from "./${name}";`).join("\n"),
    resolveDir: fileURLToPath(new URL("../src/lib/", import.meta.url)),
  },
  define: { "import.meta.env": "{}" }, write: false, platform: "node", format: "cjs", bundle: true,
});
const mod = { exports: {} };
new Function("module", "require", outputFiles[0].text)(mod, createRequire(import.meta.url));
const { scenario, simulate, unpack, tactics, marketEvents, marketLabel, marketEffect, synergyName, impacts } = mod.exports;
const base = scenario("training", 0);
const tape = fn => ({ ...base, market: true, prices: Array.from({ length: 61 }, (_, t) =>
  Array.from({ length: 5 }, (_, a) => BigInt(1_000_000 + fn(t,a)))) });
const cast = (kind,frame,index=0,partner) => ({kind,frame,index,partner,locked:0});
const hand = unpack("062");
const test = (round,frame,moves=[],player=hand) => simulate(round,player,player,frame,moves);
const buttons = (battle,t,slot=0) => tactics(t,battle.log.accepted,battle.replay.side.lines.map(l=>l.damage),
  battle.trailing,battle.log,slot);
const flat = tape(() => 0);
const up = tape(t => 100*t), down = tape(t => -100*t);
const storm = tape((t,a) => (a-2)*100*t);
const reversal = tape(t => t <= 4 ? 30*t : 120-30*(t-4));
assert.equal(marketEvents(tape(t => t%2 ? 400 : 0).prices,60)[0].kind,"storm");
for (const [round,kind] of [[up,"bull"],[down,"bear"],[flat,"freeze"],[storm,"storm"],[reversal,"reversal"]]) {
  const [first] = marketEvents(round.prices,60);
  assert.equal(first.kind,kind);
  assert.notEqual(marketLabel(kind,true),marketLabel(kind,false));
  assert.notEqual(marketEffect(kind,true),marketEffect(kind,false));
  assert.deepEqual(test(round,first.warn-1).replay.events,[]);
  assert.deepEqual(test(round,first.warn).replay.events,[first]);
  assert.equal(test(round,first.start-1).log.market,undefined);
  assert.equal(test(round,first.start).log.market,kind);
  assert.equal(test(round,first.end-1).log.market,kind);
  assert.equal(test(round,first.end).log.market,undefined);
}
// Staying above the release threshold holds the latch, even when crossing
// the entry threshold again. A genuinely quiet interval rearms it.
assert.equal(marketEvents(tape(t=>t<12?100*t:t<26?1200+30*(t-12):1620+100*(t-26)).prices,60).length,1);
assert.equal(marketEvents(tape(t=>t<12?100*t:t<17?1200:1200+100*(t-17)).prices,60).filter(e=>e.kind==="bull").length,2);
assert.equal(marketEvents(flat.prices,60).length,1);
for (const mode of ["lesson","pvp"]) {
  const battle = test({...up,mode},60,[cast("combo",2,0,1),cast("power",12)]);
  assert.deepEqual(battle.replay.events,[]);
  assert.deepEqual(battle.log.accepted,[]);
  assert.equal(battle.duel.score_a,battle.duel.score_b);
}
assert.deepEqual(test({...up,market:undefined},60).replay.events,[]);

// The selected direction and the replay price must agree, including after ETH turns.
for (const [round,slot] of [[up,0],[down,1]]) {
  assert.equal(buttons(test(round,7),7,slot).costs.boost,10);
  assert.equal(buttons(test(round,7),7,1-slot).costs.boost,25);
  assert.equal(test(round,7,[cast("boost",7,slot)]).log.energy,41);
  assert.equal(test(round,7,[cast("boost",7,1-slot)]).log.energy,26);
  assert.equal(test(round,13,[cast("boost",13,slot)]).log.energy,44);
}
const turned = [cast("power",2,2)];
assert.equal(buttons(test(down,7,turned),7,2).costs.boost,10);
assert.equal(test(down,7,[...turned,cast("boost",7,2)]).log.energy,21);
assert.equal(test(storm,7).log.energy,51);
assert.equal(test(storm,13).log.energy,81);
assert.equal(test(storm,14).log.energy,84);
assert.equal(test(storm,13,[cast("shield",9)]).log.energy,66);
assert.equal(test(storm,40).log.energy,100);
assert.equal(test(flat,8,[cast("shield",7),cast("freeze",8)]).log.energy,38);
assert.equal(test(reversal,10,[cast("invert",10)]).log.accepted.length,0);
assert.equal(buttons(test(reversal,11),11).ready.invert,true);
assert.equal(test(reversal,11,[cast("invert",11)]).log.energy,53);
assert.equal(test(reversal,11,[cast("invert",11)]).duel.deck_a[0].direction,-1);

// Pair choice is explicit; never infer a team combo from an illegal partner.
const pair = { ...cast("combo",2,0,1), fighter:0 };
assert.equal(test(flat,2,[pair]).log.accepted[0],pair);
assert.equal(test(flat,3,[pair]).log.accepted[0],pair);
assert.equal(buttons(test(flat,2),2).pairReady,true);
assert.equal(buttons(test(flat,2),2).ready.combo,false);
assert.equal(test(flat,2,[pair]).log.energy,1);
assert.equal(test(flat,2,[cast("combo",2)]).log.accepted.length,0);
assert.equal(test(flat,2,[pair],unpack("002")).log.accepted.length,0);
assert.equal(test(flat,2,[{...pair,frame:1}]).log.accepted.length,0);
for (const partner of [-1,0,0.5,3,NaN,"1",null]) {
  assert.equal(test(up,2,[{...pair,partner}]).log.accepted.length,0);
}
assert.equal(test(up,2,[{...pair,kind:"power"}]).log.accepted.length,0);
for (const combo of [[{...pair,frame:5},cast("combo",16),cast("combo",17)],[cast("combo",5),{...pair,frame:16},{...pair,frame:17}]]) {
  assert.deepEqual(test(up,17,combo).log.accepted.map(m=>m.frame),[5,17]);
}
const rising = unpack("012");
const team = test(up,8,[cast("combo",2)],rising);
const linked = test(up,8,[pair],rising);
assert(team.replay.side.lines[2].damage > linked.replay.side.lines[2].damage);
assert.equal(linked.replay.side.lines[2].damage,test(up,8,[],rising).replay.side.lines[2].damage);
assert.equal(linked.replay.side.total-test(up,8,[],rising).replay.side.total,250n);
assert.equal(test(up,60,[pair],rising).duel.score_a-test(up,60,[],rising).duel.score_a,250n);
const early = tape(t=>t<2?0:300);
assert.equal(test(early,60,[pair],rising).duel.score_a,test(early,60,[],rising).duel.score_a);
const stack = [cast("ultimate",22,1),cast("turn",30,1)];
const delta = test(up,33,[...stack,{...pair,frame:27}],rising).duel.deck_a;
assert.deepEqual(delta,test(up,33,stack,rising).duel.deck_a);
const stacked = test(up,33,[...stack,{...pair,frame:27}],rising).replay.side.total;
assert.equal(stacked-test(up,33,stack,rising).replay.side.total,250n);

const pairs = [];
const signatures = new Set();
const mild = [tape(t=>t*18),tape(t=>-t*18)];
for (let a=0;a<5;a++) for (let b=a+1;b<5;b++) {
  for (const es of [false,true]) {
    assert(synergyName(a,b,es));
    assert.equal(synergyName(a,b,es),synergyName(b,a,es));
  }
  const player = unpack(`${a}${b}${[0,1,2].find(c=>c!==a&&c!==b)}`);
  const signature = mild.flatMap(round => {
    const out = test(round,8,[pair],player).replay.side;
    const swapped = test(round,8,[cast("combo",2,1,0)],player).replay.side;
    assert.deepEqual(out,swapped);
    const neutral = test(round,8,[],player).replay.side;
    assert.equal(out.lines[2].damage,neutral.lines[2].damage);
    return out.lines.slice(0,2).map((l,i)=>l.damage-neutral.lines[i].damage);
  });
  assert(signature.every(n=>n>=0n && n<=250n) && signature.some(n=>n>0n));
  signatures.add(signature.join(","));
  pairs.push({a,b,player,bonus:0});
}
assert.equal(signatures.size,10);
assert.equal(new Set(pairs.map(({a,b})=>synergyName(a,b,true))).size,10);

// Daily's coprime stride visits every complete historical minute once. Replay
// the same inputs both ways; no policy uses knowledge of a future movement.
const seen = new Set(), kinds = {}, wins = [0,0], counts = {};
const plan = [cast("power",1,0),cast("boost",6,1),cast("counter",12),cast("shield",18),
  cast("boost",23,2),cast("turn",30,0),cast("counter",32),cast("ultimate",39,1),
  cast("counter",44),cast("boost",50),cast("guard",52)];
let changed = 0;
for (let i=0;;i++) {
  const original = scenario("daily",i);
  if (seen.has(original.start)) break;
  seen.add(original.start);
  const round = {...original,market:true};
  const run = (r,moves) => simulate(r,hand,r.bot,60,moves);
  const passive = run(round,[]);
  assert.equal(passive.duel.score_a,run(original,[]).duel.score_a);
  const events = passive.replay.events;
  counts[events.length] = (counts[events.length]??0)+1;
  let ready = 0;
  for (const e of events) {
    kinds[e.kind] = (kinds[e.kind]??0)+1;
    assert(e.warn>=ready && e.start===e.warn+3 && e.end===e.start+6 && e.end<=60);
    for (let t=e.warn;t<e.start;t++) assert(t!==30 && !impacts.some(hit=>t>=hit-5 && t<hit));
    ready = e.end+8;
  }
  const t = i%61;
  const prefix = events.filter(e=>e.warn<=t);
  assert.deepEqual(marketEvents(round.prices,t),prefix);
  assert.deepEqual(marketEvents(round.prices.slice(0,t+1),t),prefix);
  const [before,after] = [run(original,plan),run(round,plan)];
  if (before.duel.winner===1) wins[0]++;
  if (after.duel.winner===1) wins[1]++;
  if (before.duel.score_a!==after.duel.score_a) changed++;
  assert.equal(after.duel.score_b,before.duel.score_b);
  assert.equal(run(round,after.log.accepted).duel.score_a,after.duel.score_a);
  for (const p of pairs) {
    const start = 2+i%53;
    const score = moves => test(original,start+6,moves,p.player).replay.side.total;
    const gain = score([cast("combo",start,0,1)])-score([]);
    assert(gain>=0n && gain<=500n);
    p.bonus += Number(gain);
  }
}
assert.equal(seen.size,1326);
assert.equal(Object.keys(kinds).length,5);
assert(changed>0 && Math.abs(wins[0]-wins[1])<seen.size*0.05);
const means = pairs.map(p=>p.bonus/seen.size/100);
assert(means.every(n=>n>0.5 && n<2.5));
console.log("Historical minutes:",seen.size,"events/round:",counts,"by kind:",kinds);
console.log("Fixed inputs: scores changed:",changed,"wins (legacy, events):",wins);
console.log("Mean extra pts/cast:",Object.fromEntries(pairs.map(({a,b},i)=>[synergyName(a,b,false),means[i].toFixed(2)])));
console.log("OK: causal warnings, cooldown, hysteresis, five effects, pair validation, caps, replay and passive scores");
