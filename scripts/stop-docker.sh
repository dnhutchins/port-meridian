#!/usr/bin/env bash
set -Eeuo pipefail

docker rm --force port-meridian-client port-meridian-server >/dev/null 2>&1 || true

echo "Port Meridian containers stopped and removed."

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_FILE="${PM_DOCKER_ENV_FILE:-${ROOT_DIR}/.env.docker}"
if [[ -f "$CONFIG_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
  set +a
  if [[ "${PM_DOCKER_NETWORK_MODE:-host}" == "bridge" && -n "${PM_DOCKER_NETWORK:-}" ]]; then
    docker network rm "$PM_DOCKER_NETWORK" >/dev/null 2>&1 || true
  fi
fi
