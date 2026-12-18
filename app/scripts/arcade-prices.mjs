// Keep the Vercel root self-contained. Rebuild only when the oracle capture changes.
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const csv = readFileSync(new URL("../../analysis/data/er_samples.csv", import.meta.url), "utf8");
const rows = csv.trim().split(/\r?\n/).slice(1).map(line => {
  const [time, ...values] = line.split(",").map(Number);
  assert.equal(values.length, 10);
  assert(values.every(v => Number.isSafeInteger(v) && v > 0));
  assert(values.slice(5).every(ts => Math.abs(time - ts) < 10));
  return [Math.floor(time), ...values.slice(0, 5)];
});
assert.equal(rows[481][0], 1797355872);
writeFileSync(new URL("../src/data/arcade.json", import.meta.url), `[\n${rows.map(row => JSON.stringify(row)).join(",\n")}\n]\n`);
