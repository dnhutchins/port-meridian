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

PM_SERVER_IMAGE="${PM_SERVER_IMAGE:-port-meridian-server:v11.1}"
PM_CLIENT_IMAGE="${PM_CLIENT_IMAGE:-port-meridian-client:v11.1}"
PM_BUILD_NETWORK="${PM_BUILD_NETWORK-}"
PM_FETCH_SOUNDTRACK="${PM_FETCH_SOUNDTRACK:-1}"
PM_REQUIRE_LOCAL_SOUNDTRACK="${PM_REQUIRE_LOCAL_SOUNDTRACK:-1}"

cd "$ROOT_DIR"
if [[ "$PM_FETCH_SOUNDTRACK" != "0" ]]; then
  echo "Fetching locally hosted CC0 radio tracks..."
  PM_REQUIRE_LOCAL_SOUNDTRACK="$PM_REQUIRE_LOCAL_SOUNDTRACK" "$ROOT_DIR/scripts/fetch-soundtrack.sh"
else
  echo "Skipping soundtrack download (PM_FETCH_SOUNDTRACK=0)."
fi
# Always (re)write /music/index.json so the radio only requests files that exist.
"$ROOT_DIR/scripts/music-index.sh"
if [[ "$PM_REQUIRE_LOCAL_SOUNDTRACK" == "1" ]]; then
  required_tracks=(
    'a-cup-of-tea.mp3' 'cue.mp3' 'bartender.mp3' 'cat-caffe.mp3' 'oceanside.mp3' 'florist.mp3'
    '80s-mysterywave.mp3' 'city-on-speed.ogg' 'synth-wave.mp3' 'electronic-synth.mp3' 'synthwave-type.mp3' 'electro.mp3'
    'funked-up.mp3' 'wednesday-night.ogg' 'barriers.mp3' 'bossa-nova.mp3' 'jazz.ogg' 'which-brand-of-mustard.ogg'
  )
  missing_tracks=()
  for track in "${required_tracks[@]}"; do
    file="$ROOT_DIR/apps/client/public/music/$track"
    if [[ ! -s "$file" ]] || [[ "$(wc -c < "$file")" -le 20000 ]]; then
      missing_tracks+=("$track")
    fi
  done
  if [[ "${#missing_tracks[@]}" -gt 0 ]]; then
    printf 'ERROR: %s required radio track(s) are missing or too small:\n' "${#missing_tracks[@]}" >&2
    printf '  - %s\n' "${missing_tracks[@]}" >&2
    echo "Fetch the soundtrack, or set PM_REQUIRE_LOCAL_SOUNDTRACK=0 to permit remote fallbacks." >&2
    exit 1
  fi
  echo "Validated all 18 required local soundtrack tracks."
fi
BUILD_NETWORK_ARGS=()
if [[ -n "$PM_BUILD_NETWORK" ]]; then
  BUILD_NETWORK_ARGS=(--network "$PM_BUILD_NETWORK")
fi

echo "Building Node game server image: $PM_SERVER_IMAGE"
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
