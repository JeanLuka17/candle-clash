// Offline: node app/scripts/check-fight-report.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../src/", import.meta.url)),
    contents: `
      export { scenario, simulate } from "./lib/arcade";
      export { fightReport, callResult } from "./lib/fightReport";
      export { unpack } from "./lib/challenge";
      import { setLang } from "./lib/i18n";
      import { createElement } from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { FightReport } from "./components/FightReport";
      export function render(lang, props) {
        setLang(lang);
        return renderToStaticMarkup(createElement(FightReport, {rival:"NEXUS", events:[], verified:true, ...props}));
      }`,
  },
  define: { "import.meta.env": "{}", "import.meta.hot": "undefined" }, jsx: "automatic", loader: { ".css": "empty" },
  write: false, bundle: true, platform: "node", format: "cjs", external: ["../three/view"],
});
const mod = { exports: {} };
new Function("module", "require", outputFiles[0].text)(mod, createRequire(import.meta.url));
const { scenario, simulate, unpack, fightReport, callResult, render } = mod.exports;

// The historical tutorial changes winner on the very last sample.
const lesson = scenario("lesson", 1);
const samples = lesson.prices.map((prices, tick) => ({ tick, prices }));
const { duel } = simulate(lesson, unpack("062"), lesson.bot, 60, []);
const classic = fightReport(duel, true, undefined, samples);
assert.equal(classic.frames.length, 61);
assert.equal(classic.frames[60].a.total, 960n);
assert.equal(classic.frames[60].b.total, 860n);
assert.equal(classic.analysis.passive, undefined);
assert.deepEqual([classic.moment.first, classic.moment.index, classic.moment.last], [56, 60, 60]);
assert(classic.moment.decisive);

// Never interpolate a missing second, substitute the last quote for a close,
// or treat a mismatching or unverified quote as the official result.
const sparse = fightReport(duel, true, undefined, [samples[60], samples[1], samples[1], {tick:2, prices:[0n]}]);
assert.deepEqual(sparse.frames.map(f => f.tick), [0, 1, 60]);
assert(!sparse.moment?.decisive);
assert.equal(fightReport(duel, true, undefined, [samples[60]]).moment, undefined);
for (const partial of [
  fightReport(duel, false, undefined, samples),
  fightReport(duel, true, undefined, samples.slice(0, 60)),
  fightReport({ ...duel, score_b: 861n }, true, undefined, samples),
]) {
  assert.equal(partial.frames.at(-1).tick, 59);
  assert(!partial.analysis && !partial.final);
}
const limited = render("en", {duel, verified:false, watch:true});
assert.match(limited, /Limited analysis/);
assert.match(limited, /\+9\.60/);
assert.doesNotMatch(limited, /Opening calls|Skill impact|Recommendation|Replay/);

const hand = unpack("012"), opponent = unpack("341");
const round = { ...lesson, mode:"training", market:true,
  prices: Array.from({length:61}, () => Array(5).fill(1_000_000n)) };
const cast = (kind, frame, index = 0) => ({kind, frame, index, locked:99999});
function analyze(round, moves) {
  const review = {round, hand, opponent, moves};
  const {duel, replay} = simulate(round, hand, opponent, 60, moves);
  return {duel, review, events:replay.events, report:fightReport(duel, true, review)};
}

// Removing the turn eliminates the deficit needed for the later flip.
const rise = { ...round, market:false,
  prices: round.prices.map((row, t) => row.map((v, a) => a || t <= 30 ? v : v + 2000n)) };
const turned = analyze(rise, [cast("ultimate", 0), cast("turn", 30), cast("invert", 32)]);
const { frames, analysis } = turned.report;
assert.deepEqual(analysis.impacts.map(x => x.move.kind), ["turn", "invert"]);
assert.equal(analysis.impacts[0].dropped, 1);
assert.equal(analysis.impacts[0].impact, turned.duel.score_a - analysis.passive);
assert.equal(frames[31].a.lines[0].pick.direction, -1);
assert.equal(frames[31].base.lines[0].pick.direction, 1);
assert.equal(callResult(frames[60].base.lines[0]), "hit");
assert(frames[60].a.lines[0].damage < 0n);
assert.equal(callResult(frames[60].base.lines[1]), "flat");
assert.equal(callResult({start:1000000000n, end:999999999n, pick:{direction:1}}), "miss");
assert.equal(analysis.flips[0].dropped, 1);

const pair = analyze(round, [{ ...cast("combo", 4, 1), partner:0 }, cast("counter", 12)]);
assert.equal(pair.report.analysis.passive, -450n);
assert.equal(pair.report.analysis.impacts[1].impact, 300n);
assert.equal(pair.report.frames[12].a.total, 150n);
const es = render("es", pair);
assert.match(es, /Sol dorado · BTC \+ SOL/);
assert.match(es, /Helada/);
assert.match(es, /Impacto de habilidades/);
assert.match(es, /Recomendación/);
assert.match(es, /aria-valuetext=/);
assert.equal(es.match(/role="img"/g)?.length, 4);
assert(!fightReport(pair.duel, true, { ...pair.review, round:{ ...round, prices:round.prices.slice(0, 40) } }).final);
console.log("OK: final lead, missing quotes, official totals, opening calls, legal replays, synergies, events and EN/ES markup");
