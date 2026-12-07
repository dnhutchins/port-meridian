#!/usr/bin/env bash
set -Eeuo pipefail

SERVICE="${1:-server}"
case "$SERVICE" in
  server) CONTAINER=port-meridian-server ;;
  client) CONTAINER=port-meridian-client ;;
  *) echo "Usage: $0 [server|client]" >&2; exit 2 ;;
esac

docker logs --tail 150 --follow "$CONTAINER"
