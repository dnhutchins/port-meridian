#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
export PYTHONPATH="$ROOT/packages/shared/python:$ROOT/apps/server${PYTHONPATH:+:$PYTHONPATH}"
cd "$ROOT"
exec python -m uvicorn port_meridian_server.main:app --app-dir apps/server --reload --host 0.0.0.0 --port "${PORT:-8000}"
