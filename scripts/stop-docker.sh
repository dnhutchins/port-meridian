#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_FILE="${PM_DOCKER_ENV_FILE:-${ROOT_DIR}/.env.docker}"
if [[ -f "$CONFIG_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
  set +a
fi
PREFIX="${PM_CONTAINER_PREFIX:-port-meridian}"

docker rm --force "$PREFIX-client" "$PREFIX-server" >/dev/null 2>&1 || true
echo "Port Meridian containers ($PREFIX-server, $PREFIX-client) stopped and removed."

if [[ "${PM_DOCKER_NETWORK_MODE:-host}" == "bridge" && -n "${PM_DOCKER_NETWORK:-}" ]]; then
  docker network rm "$PM_DOCKER_NETWORK" >/dev/null 2>&1 || true
fi
