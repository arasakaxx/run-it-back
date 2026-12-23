#!/usr/bin/env bash
# Everything that can be checked without a network account, in one go:
#
#   scripts/check.sh
#
# Clippy runs with warnings as errors. That is what enforces the engine's own
# rules (engine/src/lib.rs): no unchecked indexing or arithmetic, no unwrap, no
# panic, no floats.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$1"; }

step "No secret keys in tracked files"
git check-ignore --quiet .secrets/ || { echo ".secrets/ is not ignored"; exit 1; }
# A Stellar secret key is S followed by 55 base32 characters.
if git grep --cached --name-only --word-regexp -E 'S[A-Z2-7]{55}'; then
  echo "The files above contain something that looks like a secret key."
  exit 1
fi
echo "none"

step "Format";  cargo fmt --all --check
step "Clippy";  cargo clippy --locked --workspace --all-targets -- -D warnings
step "Wasm files match the source"; scripts/build.sh --check
step "Rust tests"; cargo test --locked --workspace
step "Node tests"; npm test
step "Native engine against Wasm"; node scripts/parity.mjs

printf '\nEverything passed.\n'
