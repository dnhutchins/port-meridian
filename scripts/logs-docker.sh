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

# (v22.9) one container: the browser client
docker logs --tail 150 --follow "$PREFIX-client"
