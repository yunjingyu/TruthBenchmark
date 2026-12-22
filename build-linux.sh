#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm ci
npm run build:linux
python3 scripts/public_notices.py --linux
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/build --remap-path-prefix=$PWD=/src"
cargo build --locked --release --manifest-path linux/Cargo.toml
