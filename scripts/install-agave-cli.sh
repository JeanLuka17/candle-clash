#!/usr/bin/env bash
# Installs the Agave CLI that matches devnet (4.5.0) next to, not over, the
# CLI on PATH. Only scripts/deploy-devnet.sh uses it; Anchor 1.0.2 and
# cargo build-sbf keep using the PATH toolchain (3.1.10).
set -euo pipefail

VERSION="v4.5.0"
SHA256="cac2dbc6ac279d0742baa5750d6ce09fded5fbac18409afce862ff97b56ceb5f" # GitHub release digest
URL="https://github.com/anza-xyz/agave/releases/download/$VERSION/solana-release-x86_64-unknown-linux-gnu.tar.bz2"
DEST="$HOME/.local/share/agave/$VERSION"

if [ -x "$DEST/solana-release/bin/solana" ]; then
  "$DEST/solana-release/bin/solana" --version
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -sfL -o "$TMP/solana-release.tar.bz2" "$URL"
echo "$SHA256  $TMP/solana-release.tar.bz2" | sha256sum -c -
mkdir -p "$DEST"
tar xjf "$TMP/solana-release.tar.bz2" -C "$DEST"
"$DEST/solana-release/bin/solana" --version
