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

PM_CLIENT_IMAGE="${PM_CLIENT_IMAGE:-port-meridian-client:v24.11}"
PM_BUILD_NETWORK="${PM_BUILD_NETWORK-}"
PM_DEFAULT_CARTRIDGE="${PM_DEFAULT_CARTRIDGE:-blackout}"
PM_FETCH_SOUNDTRACK="${PM_FETCH_SOUNDTRACK:-1}"

cd "$ROOT_DIR"
if [[ ! "$PM_DEFAULT_CARTRIDGE" =~ ^[a-z0-9-]+$ || ! -f "cartridges/$PM_DEFAULT_CARTRIDGE/client.js" ]]; then
  echo "PM_DEFAULT_CARTRIDGE='$PM_DEFAULT_CARTRIDGE' is not a folder in cartridges/. There are: $(cd cartridges && ls -d */ | tr -d / | xargs)" >&2
  exit 1
fi
if [[ "$PM_FETCH_SOUNDTRACK" != "0" ]]; then
  echo "Fetching locally hosted CC0 radio tracks..."
  "$ROOT_DIR/scripts/fetch-soundtrack.sh"
else
  echo "Skipping soundtrack download (PM_FETCH_SOUNDTRACK=0)."
fi
# Always (re)write /music/index.json so the radio only requests files that exist.
"$ROOT_DIR/scripts/music-index.sh"
BUILD_NETWORK_ARGS=()
if [[ -n "$PM_BUILD_NETWORK" ]]; then
  BUILD_NETWORK_ARGS=(--network "$PM_BUILD_NETWORK")
fi

# (v22.9) solo only: the browser client is the one image; there is no game server any more.
echo "Building browser client image: $PM_CLIENT_IMAGE"
docker build "${BUILD_NETWORK_ARGS[@]}" --build-arg "DEFAULT_CARTRIDGE=$PM_DEFAULT_CARTRIDGE" -f Dockerfile.client -t "$PM_CLIENT_IMAGE" .

echo
echo "Images built locally:"
docker image inspect --format '{{.RepoTags}}' "$PM_CLIENT_IMAGE"
echo "Next: run scripts/run-docker.sh"
