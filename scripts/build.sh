#!/usr/bin/env bash
# Rebuild every Wasm file in artifacts/ and engine-web/ from source.
#
#   scripts/build.sh          rebuild and update SHA256SUMS
#   scripts/build.sh --check  rebuild elsewhere and compare with the committed files
#
# Needs Rust (rust-toolchain.toml pins it) and Stellar CLI 30.0.1.
set -euo pipefail
cd "$(dirname "$0")/.."

out=artifacts
web=engine-web/engine.wasm
if [[ "${1:-}" == "--check" ]]; then
  out=$(mktemp -d)
  web=$out/engine.wasm
fi
target=${CARGO_TARGET_DIR:-target}/wasm32v1-none/release

contract() { # package, output name, extra flags
  local package=$1 name=$2
  shift 2
  stellar contract build --locked --package "$package" --out-dir "$out/tmp" "$@"
  mv "$out/tmp/${package//-/_}.wasm" "$out/$name.wasm"
}

contract run-it-back-hub hub
contract run-it-back-level level_v1
contract run-it-back-level level_v2 --features engine-v2
contract run-it-back-level level_bad_physics --features fixture-bad-physics
rm -r "$out/tmp"

cargo build --locked --release --package run-it-back-engine-web --target wasm32v1-none
cp "$target/run_it_back_engine_web.wasm" "$web"

sums() { shasum -a 256 "$out"/*.wasm "$web" | awk '{ n = split($1 " " $2, a, " "); sub(".*/", "", a[2]); print a[1] "  " a[2] }' | sort -u -k2; }
if [[ "$out" == artifacts ]]; then
  sums | tee artifacts/SHA256SUMS
else
  diff <(sums) artifacts/SHA256SUMS && echo "Every Wasm file matches its source."
fi
