#!/usr/bin/env bash
# Builds the IDL and a deployable candle_clash.so.
#
# Devnet (Agave 4.5.0) activated `disable_sbpf_v0_v1_v2_deployment`
# (B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g, slot 528768000): new deploys
# must be SBPFv3 (`enable_sbpf_v3_deployment_and_execution`, 5cC3foj7…, active
# on devnet and on the devnet-as ER). Anchor 1.0.2 hardcodes platform-tools
# v1.52, which has no sbpfv3 target, so the .so is rebuilt with cargo build-sbf.
# v1.56 is the newest platform-tools on Rust 1.89 and includes v1.55's SBPFv3
# relocation fixes.
set -euo pipefail

SBPF_ARCH="${SBPF_ARCH:-v3}"
TOOLS_VERSION="${TOOLS_VERSION:-v1.56}"
SO="target/deploy/candle_clash.so"

cd "$(dirname "$0")/.."

# IDL (target/idl, target/types). The .so it leaves is SBPFv0 and is replaced below.
anchor build --ignore-keys

cargo build-sbf \
  --manifest-path programs/candle-clash/Cargo.toml \
  --arch "$SBPF_ARCH" \
  --tools-version "$TOOLS_VERSION" \
  --sbf-out-dir target/deploy

# ELF e_flags holds the SBPF version (0 = v0 ... 3 = v3).
FLAGS="$(od -An -t u4 -j 48 -N 4 "$SO" | tr -d ' ')"
[ "$FLAGS" = "${SBPF_ARCH#v}" ] || { echo "$SO is SBPF v$FLAGS, expected $SBPF_ARCH"; exit 1; }
echo "$SO: SBPF $SBPF_ARCH, $(stat -c %s "$SO") bytes (platform-tools $TOOLS_VERSION)"
