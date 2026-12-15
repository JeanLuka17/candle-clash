#!/usr/bin/env bash
# Deploys candle_clash to devnet and sets up the Arena (init + delegate to devnet-as).
# Run from the repo root:  bash scripts/deploy-devnet.sh
# Env overrides: BASE_RPC, WALLET, ER_RPC, ER_VALIDATOR, BOT_RESERVE.
set -euo pipefail

BASE_RPC="${BASE_RPC:-https://rpc.magicblock.app/devnet}"
# Default: the keypair configured in the Solana CLI (`solana config get`).
WALLET="${WALLET:-$(solana config get keypair | awk '{print $NF}')}"
# Deploy with a CLI that matches the cluster. The PATH CLI (3.1.10) verifies the
# ELF against its own, older feature list: it does not know devnet's SBPFv3
# feature id and rejects the v3 build. Agave 4.5.0 verifies with the cluster's
# real rules. Install it with scripts/install-agave-cli.sh. We deliberately do
# not use --skip-feature-verify: it would also skip the check that catches a
# wrong build before ~0.91 SOL is locked in a buffer.
DEPLOY_SOLANA="${DEPLOY_SOLANA:-$HOME/.local/share/agave/v4.5.0/solana-release/bin/solana}"
PROGRAM_SO="target/deploy/candle_clash.so"
PROGRAM_KP="target/deploy/candle_clash-keypair.json"
# Program data rent (~0.91 SOL for the ~354 KB v3 build) + Arena rent and crank
# fund (~0.02) + delegation deposit and fees, with margin.
MIN_SOL="1.2"

cd "$(dirname "$0")/.."

[ -f "$WALLET" ] || { echo "wallet $WALLET not found"; exit 1; }
[ -f "$PROGRAM_KP" ] || { echo "$PROGRAM_KP not found (program id keypair)"; exit 1; }
[ -x "$DEPLOY_SOLANA" ] || { echo "deploy CLI $DEPLOY_SOLANA not found: run bash scripts/install-agave-cli.sh"; exit 1; }

# The deploy CLI must be the cluster's major.minor, so its local ELF check uses
# the same feature set the loader enforces on-chain.
CLUSTER_VER="$("$DEPLOY_SOLANA" cluster-version --url "$BASE_RPC" | awk '{print $NF}')"
CLI_VER="$("$DEPLOY_SOLANA" --version | awk '{print $2}')"
[ "${CLUSTER_VER%.*}" = "${CLI_VER%.*}" ] || {
  echo "deploy CLI $CLI_VER does not match cluster $CLUSTER_VER; install the matching Agave CLI"
  exit 1
}

PROGRAM_ID="$(solana-keygen pubkey "$PROGRAM_KP")"
DECLARED="$(grep -oP 'declare_id!\("\K[^"]+' programs/candle-clash/src/lib.rs)"
[ "$PROGRAM_ID" = "$DECLARED" ] || { echo "keypair $PROGRAM_ID != declare_id $DECLARED"; exit 1; }

PAYER="$(solana-keygen pubkey "$WALLET")"
BALANCE="$(solana balance "$PAYER" --url "$BASE_RPC" | awk '{print $1}')"
echo "program id : $PROGRAM_ID"
echo "payer      : $PAYER  ($BALANCE SOL on devnet)"
echo "rpc        : $BASE_RPC (cluster $CLUSTER_VER)"
echo "deploy cli : $DEPLOY_SOLANA ($CLI_VER)"
if awk -v b="$BALANCE" -v m="$MIN_SOL" 'BEGIN{exit !(b < m)}'; then
  echo "need at least $MIN_SOL SOL. Get devnet SOL: solana airdrop 1 $PAYER --url devnet (or faucet.solana.com)"
  exit 1
fi

read -r -p "Deploy to devnet and set up the Arena? [y/N] " ok
[ "$ok" = "y" ] || { echo "aborted"; exit 1; }

# SBPFv3 build: devnet no longer accepts v0/v1/v2 deployments (see build-sbf.sh).
bash scripts/build-sbf.sh
yarn test

# Refuse to send anything but an SBPFv3 binary.
[ "$(od -An -t u4 -j 48 -N 4 "$PROGRAM_SO" | tr -d ' ')" = "3" ] || { echo "$PROGRAM_SO is not SBPFv3"; exit 1; }

"$DEPLOY_SOLANA" program deploy "$PROGRAM_SO" \
  --program-id "$PROGRAM_KP" \
  --keypair "$WALLET" \
  --url "$BASE_RPC" \
  --use-rpc \
  --max-sign-attempts 50

"$DEPLOY_SOLANA" program show "$PROGRAM_ID" --url "$BASE_RPC"

[ -d app/node_modules ] || yarn --cwd app install --frozen-lockfile
WALLET="$WALLET" BASE_RPC="$BASE_RPC" node app/scripts/setup-arena.mjs

echo "done. Program $PROGRAM_ID on devnet; remaining SOL:"
solana balance "$PAYER" --url "$BASE_RPC"
