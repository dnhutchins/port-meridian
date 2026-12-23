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

PM_CLIENT_IMAGE="${PM_CLIENT_IMAGE:-port-meridian-client:v22.19}"
PM_DOCKER_NETWORK_MODE="${PM_DOCKER_NETWORK_MODE:-host}"
PM_DOCKER_NETWORK="${PM_DOCKER_NETWORK:-port-meridian-net}"
PM_CLIENT_PORT="${PM_CLIENT_PORT:-8080}"
PM_BIND_ADDRESS="${PM_BIND_ADDRESS:-0.0.0.0}"
PM_DATA_VOLUME="${PM_DATA_VOLUME:-port-meridian-data}"
# v12: a prefix for container names, so a second copy (say, v11 "classic") can run beside this one.
PM_CONTAINER_PREFIX="${PM_CONTAINER_PREFIX:-port-meridian}"
SERVER_NAME="${PM_CONTAINER_PREFIX}-server"   # (v22.9) only to remove one left by an older release
CLIENT_NAME="${PM_CONTAINER_PREFIX}-client"

if ! docker info >/dev/null 2>&1; then
  echo "Cannot contact the Docker daemon. Check that Docker is running and your user can access it." >&2
  exit 1
fi
if ! docker image inspect "$PM_CLIENT_IMAGE" >/dev/null 2>&1; then
  echo "Missing image: $PM_CLIENT_IMAGE" >&2
  echo "Run scripts/build-docker.sh first, or docker load the prebuilt image." >&2
  exit 1
fi

CLIENT_ARGS=(--detach --name "$CLIENT_NAME" --restart unless-stopped)

case "$PM_DOCKER_NETWORK_MODE" in
  host)
    # No bridge, overlay, VXLAN, port publishing, or br_netfilter dependency.
    # The container listens on the host's port directly, so it takes the configured one.
    CLIENT_ARGS+=(--network host)
    CLIENT_LISTEN="$PM_CLIENT_PORT"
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
    CLIENT_ARGS+=(--network "$PM_DOCKER_NETWORK" --publish "$PM_BIND_ADDRESS:$PM_CLIENT_PORT:8080")
    CLIENT_LISTEN=8080
    ;;
  *)
    echo "Unsupported PM_DOCKER_NETWORK_MODE='$PM_DOCKER_NETWORK_MODE'. Use host or bridge." >&2
    exit 1
    ;;
esac

# Replace prior containers created by this deployment script, and an older release's game server.
docker rm --force "$CLIENT_NAME" "$SERVER_NAME" >/dev/null 2>&1 || true

echo "Starting browser client..."
docker run "${CLIENT_ARGS[@]}" \
  --env "PM_CLIENT_LISTEN=$CLIENT_LISTEN" \
  --health-cmd "wget -q -O - http://127.0.0.1:$CLIENT_LISTEN/health-client >/dev/null 2>&1 || exit 1" \
  --health-interval 20s --health-timeout 5s --health-retries 3 --health-start-period 10s \
  "$PM_CLIENT_IMAGE" >/dev/null

echo
echo "Port Meridian started."
echo "Client: http://<server-host>:$PM_CLIENT_PORT"
echo "Container: $CLIENT_NAME · network mode: $PM_DOCKER_NETWORK_MODE"
# (v22.9) the old game server's data volume is never deleted here: say it is there and unused
if docker volume inspect "$PM_DATA_VOLUME" >/dev/null 2>&1; then
  echo "Note: the volume $PM_DATA_VOLUME (the old game server's saves) is no longer used. It is kept;"
  echo "      remove it yourself with: docker volume rm $PM_DATA_VOLUME"
fi
echo "Check status: scripts/status-docker.sh"
