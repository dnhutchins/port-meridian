#!/usr/bin/env sh
set -eu
npm run check:client
python -m compileall -q apps/server/port_meridian_server packages/shared/python/port_meridian_shared
python -m unittest discover -s apps/server/tests -v
