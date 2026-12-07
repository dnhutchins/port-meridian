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
PM_DOCKER_NETWORK_MODE="${PM_DOCKER_NETWORK_MODE:-host}"
PM_DOCKER_NETWORK="${PM_DOCKER_NETWORK:-port-meridian-net}"
PM_CLIENT_PORT="${PM_CLIENT_PORT:-8080}"
PM_SERVER_PORT="${PM_SERVER_PORT:-8000}"
PM_BIND_ADDRESS="${PM_BIND_ADDRESS:-0.0.0.0}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-*}"
PM_DATA_VOLUME="${PM_DATA_VOLUME:-port-meridian-data}"
PM_MAX_ROOMS="${PM_MAX_ROOMS:-8}"
PM_MAX_PLAYERS="${PM_MAX_PLAYERS:-24}"
PM_ROOM_IDLE_SECONDS="${PM_ROOM_IDLE_SECONDS:-90}"
PM_WEATHER="${PM_WEATHER:-live}"
PM_FILL_DENSITY="${PM_FILL_DENSITY:-full}"
if [[ "$ALLOWED_ORIGINS" == "*" ]]; then
  echo "WARNING: ALLOWED_ORIGINS is '*' — any website can open game connections. Set it to your client origin in .env.docker." >&2
fi

if ! docker info >/dev/null 2>&1; then
  echo "Cannot contact the Docker daemon. Check that Docker is running and your user can access it." >&2
  exit 1
fi
for image in "$PM_SERVER_IMAGE" "$PM_CLIENT_IMAGE"; do
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "Missing image: $image" >&2
    echo "Run scripts/build-docker.sh first, or docker load the prebuilt image." >&2
    exit 1
  fi
done

SERVER_ARGS=(--detach --name port-meridian-server --restart unless-stopped)
CLIENT_ARGS=(--detach --name port-meridian-client --restart unless-stopped)

case "$PM_DOCKER_NETWORK_MODE" in
  host)
    # No bridge, overlay, VXLAN, port publishing, or br_netfilter dependency.
    SERVER_ARGS+=(--network host)
    CLIENT_ARGS+=(--network host)
    if [[ "$PM_SERVER_PORT" != "8000" || "$PM_CLIENT_PORT" != "8080" ]]; then
      echo "Host network mode uses fixed container ports: server 8000 and client 8080." >&2
      echo "Set PM_SERVER_PORT=8000 and PM_CLIENT_PORT=8080 in .env.docker." >&2
      exit 1
    fi
    # Host Nginx can reach these loopback listeners; external clients should
    # enter through the TLS reverse proxy, not the raw application ports.
    PM_SERVER_LISTEN_ADDRESS="${PM_SERVER_LISTEN_ADDRESS:-127.0.0.1}"
    PM_CLIENT_LISTEN_ADDRESS="${PM_CLIENT_LISTEN_ADDRESS:-127.0.0.1}"
    ;;
  bridge)
    if ! docker network inspect "$PM_DOCKER_NETWORK" >/dev/null 2>&1; then
      docker network create --driver bridge "$PM_DOCKER_NETWORK" >/dev/null
    fi
    DRIVER="$(docker network inspect -f '{{.Driver}}' "$PM_DOCKER_NETWORK")"
    if [[ "$DRIVER" != "bridge" ]]; then
      echo "Network $PM_DOCKER_NETWORK exists but uses driver '$DRIVER', not 'bridge'." >&2
      exit 1
    fi
    SERVER_ARGS+=(--network "$PM_DOCKER_NETWORK" --publish "$PM_BIND_ADDRESS:$PM_SERVER_PORT:8000")
    CLIENT_ARGS+=(--network "$PM_DOCKER_NETWORK" --publish "$PM_BIND_ADDRESS:$PM_CLIENT_PORT:8080")
    PM_SERVER_LISTEN_ADDRESS="${PM_SERVER_LISTEN_ADDRESS:-0.0.0.0}"
    PM_CLIENT_LISTEN_ADDRESS="${PM_CLIENT_LISTEN_ADDRESS:-0.0.0.0}"
    ;;
  *)
    echo "Unsupported PM_DOCKER_NETWORK_MODE='$PM_DOCKER_NETWORK_MODE'. Use host or bridge." >&2
    exit 1
    ;;
esac

# Replace prior containers created by this deployment script.
docker rm --force port-meridian-client port-meridian-server >/dev/null 2>&1 || true

echo "Starting Node game server (data volume: $PM_DATA_VOLUME)..."
docker run "${SERVER_ARGS[@]}" \
  --env "ALLOWED_ORIGINS=$ALLOWED_ORIGINS" \
  --env "PM_LISTEN_ADDRESS=$PM_SERVER_LISTEN_ADDRESS" \
  --env "PM_MAX_ROOMS=$PM_MAX_ROOMS" \
  --env "PM_MAX_PLAYERS=$PM_MAX_PLAYERS" \
  --env "PM_ROOM_IDLE_SECONDS=$PM_ROOM_IDLE_SECONDS" \
  --env "PM_WEATHER=$PM_WEATHER" \
  --env "PM_FILL_DENSITY=$PM_FILL_DENSITY" \
  --env "PM_DATA_DIR=/data" \
  --volume "$PM_DATA_VOLUME:/data" \
  --health-cmd "wget -q -O - http://127.0.0.1:8000/health >/dev/null 2>&1 || exit 1" \
  --health-interval 15s --health-timeout 4s --health-retries 5 --health-start-period 15s \
  "$PM_SERVER_IMAGE" >/dev/null

echo "Starting browser client..."
docker run "${CLIENT_ARGS[@]}" \
  --env "PM_CLIENT_LISTEN_ADDRESS=$PM_CLIENT_LISTEN_ADDRESS" \
  --health-cmd "wget -q -O - http://127.0.0.1:8080/health-client >/dev/null 2>&1 || exit 1" \
  --health-interval 20s --health-timeout 5s --health-retries 3 --health-start-period 10s \
  "$PM_CLIENT_IMAGE" >/dev/null

echo
echo "Port Meridian containers started."
echo "Client: http://<server-host>:$PM_CLIENT_PORT"
echo "Game server health: http://<server-host>:$PM_SERVER_PORT/health"
echo "Network mode: $PM_DOCKER_NETWORK_MODE"
echo "Server listen address: $PM_SERVER_LISTEN_ADDRESS"
echo "Client listen address: $PM_CLIENT_LISTEN_ADDRESS"
echo "Check status: scripts/status-docker.sh"
