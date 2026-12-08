#!/usr/bin/env bash
# Vercel's build image has Node but not necessarily a usable Rust toolchain. Install rustup
# when any piece is missing; do not source ~/.cargo/env unless it exists (system cargo may
# live elsewhere, and `set -e` would make a missing file fatal).
set -euo pipefail

if ! command -v cargo >/dev/null 2>&1 || ! command -v rustup >/dev/null 2>&1 || [ ! -f "$HOME/.cargo/env" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
if [ -f "$HOME/.cargo/env" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.cargo/env"
fi
export PATH="$HOME/.cargo/bin:$PATH"
command -v cargo >/dev/null || { echo "cargo is still missing" >&2; exit 1; }
command -v rustup >/dev/null || { echo "rustup is still missing" >&2; exit 1; }

rustup target add wasm32-unknown-unknown
npm run wasm
npx tsc --noEmit
npx vite build
