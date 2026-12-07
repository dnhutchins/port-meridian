#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_FILE="${PM_DOCKER_ENV_FILE:-${ROOT_DIR}/.env.docker}"

if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "Missing $CONFIG_FILE. Copy .env.docker.example to .env.docker and edit it first." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
source "$CONFIG_FILE"
set +a

PM_SERVER_IMAGE="${PM_SERVER_IMAGE:-port-meridian-server:v8.5}"
PM_CLIENT_IMAGE="${PM_CLIENT_IMAGE:-port-meridian-client:v8.5}"
PM_BUILD_NETWORK="${PM_BUILD_NETWORK-}"

cd "$ROOT_DIR"
BUILD_NETWORK_ARGS=()
if [[ -n "$PM_BUILD_NETWORK" ]]; then
  BUILD_NETWORK_ARGS=(--network "$PM_BUILD_NETWORK")
fi

echo "Building Python simulation server image: $PM_SERVER_IMAGE"
docker build "${BUILD_NETWORK_ARGS[@]}" -f Dockerfile.server -t "$PM_SERVER_IMAGE" .

echo "Building browser client image: $PM_CLIENT_IMAGE"
docker build "${BUILD_NETWORK_ARGS[@]}" \
  -f Dockerfile.client \
  --build-arg "VITE_GAME_SERVER_URL=${VITE_GAME_SERVER_URL:-}" \
  -t "$PM_CLIENT_IMAGE" \
  .

echo
echo "Images built locally:"
docker image inspect --format '{{.RepoTags}}' "$PM_SERVER_IMAGE" "$PM_CLIENT_IMAGE"
echo "Next: run scripts/run-docker.sh"
