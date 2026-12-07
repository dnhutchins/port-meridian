#!/usr/bin/env sh
# Runs the Node game server locally (no Docker). Data goes to ./data unless PM_DATA_DIR is set.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT/apps/server"
[ -d node_modules ] || npm install --no-audit --no-fund
export PM_DATA_DIR="${PM_DATA_DIR:-$ROOT/data}"
exec node --no-warnings src/main.js
