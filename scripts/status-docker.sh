#!/usr/bin/env bash
set -u
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_FILE="${PM_DOCKER_ENV_FILE:-${ROOT_DIR}/.env.docker}"
PM_CLIENT_PORT=8080
if [[ -f "$CONFIG_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
  set +a
fi

echo "=== Port Meridian containers ==="
PREFIX="${PM_CONTAINER_PREFIX:-port-meridian}"
docker ps --all --filter "name=^/${PREFIX}-" --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

echo
echo "=== Client health ==="
if command -v curl >/dev/null 2>&1; then
  curl --max-time 3 -fsS "http://127.0.0.1:${PM_CLIENT_PORT}/health-client" || echo "Client health endpoint not reachable."
else
  echo "Install curl to check the client endpoint."
fi
