#!/usr/bin/env bash
# Vercel's build image has Node but not Rust. Build the wasm engine here, then the web app.
# Local development still uses Bun; this script deliberately uses npm/npx so Vercel needs no Bun.
set -euo pipefail

if ! command -v cargo >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
# shellcheck disable=SC1091
. "$HOME/.cargo/env"
rustup target add wasm32-unknown-unknown

npm run wasm
npx tsc --noEmit
npx vite build
