// Runs check-wallet-txs.ts: bundles it with the app's esbuild (it imports the
// app's TypeScript, JSON IDLs and Vite env) and executes it with Node.
//   node app/scripts/check-wallet-txs.mjs [--simulate]
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(os.tmpdir(), `candle-clash-check-wallet-txs-${process.pid}.mjs`);
execFileSync(
  process.platform === "win32" ? process.execPath : path.join(app, "node_modules/.bin/esbuild"),
  [
    ...(process.platform === "win32" ? [path.join(app, "node_modules/esbuild/bin/esbuild")] : []),
    path.join(app, "scripts/check-wallet-txs.ts"),
    "--bundle",
    "--platform=node",
    "--format=esm",
    "--log-level=warning",
    "--define:import.meta.env={}",
    `--outfile=${out}`,
    "--banner:js=import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
  ],
  { stdio: "inherit" },
);
try {
  execFileSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: "inherit", cwd: app });
} catch (e) {
  process.exit(e.status ?? 1);
}
