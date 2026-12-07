# Port Meridian v8.6 — Bare Docker deployment

This package is the Docker deployment edition of Port Meridian v8.6. It deliberately does **not** require Docker Swarm or Docker Compose. It builds two ordinary Docker images and starts them with `docker run`:

- `port-meridian-server`: Python 3.12, FastAPI, WebSockets, and the authoritative simulation.
- `port-meridian-client`: Nginx serving the built browser client.

The browser client is served on TCP `8080`; the Python server listens on TCP `8000`.


## v8.6 — CC0 radio soundtrack

The procedural note generator has been replaced with three curated music stations. Each station has six CC0 tracks sourced from OpenGameArt; the full artist/source/license ledger is in `SOUNDTRACK_LICENSES.md`.

- **Meridian FM:** lo-fi, chillhop, and easy listening.
- **Coastline Radio:** synthwave, retrowave, and electronic.
- **WXRK City Beat:** funk, jazz fusion, and bossa nova.
- Tracks play in shuffled order, with a roughly 3.2-second crossfade between songs.
- The HUD shows the current track and artist, has previous/next station controls, a mute button, and a radio-only volume slider. `R` cycles stations and `M` mutes the radio.
- Radio playback uses two HTML audio decks and is independent of engine, horn, crash, and job sound effects. Each multiplayer player can choose their own station and volume.
- The client prefers locally hosted `/music/` assets. If a local track is absent, it tries the original OpenGameArt file URL.
- `scripts/fetch-soundtrack.sh` downloads the 18 selected tracks into `apps/client/public/music/`; `scripts/build-docker.sh` runs it before building by default. The source ZIP contains the downloader and license ledger, not the audio binaries. Set `PM_FETCH_SOUNDTRACK=0` to skip downloading.
- `PM_FETCH_SOUNDTRACK` is independent of runtime networking. The fetched assets are copied into the client image and served by Nginx with a static cache policy.

### Updating an existing bare-Docker deployment

Keep the existing `.env.docker` values for `ALLOWED_ORIGINS`, `VITE_GAME_SERVER_URL`, and networking. Update the two image tags to v8.6, then rebuild and replace the containers:

```dotenv
PM_SERVER_IMAGE=port-meridian-server:v8.6
PM_CLIENT_IMAGE=port-meridian-client:v8.6
PM_FETCH_SOUNDTRACK=1
```

```bash
./scripts/build-docker.sh
./scripts/run-docker.sh
```

The Nginx reverse-proxy configuration and Python server configuration do not need to change for this radio update.

## v8.5 — Expanded city and model detail

- Enlarged the procedural world from 6,400 × 5,200 to 14,080 × 11,440 world units, giving approximately 4.84× the world area.
- Kept vehicle, pedestrian, road, building-height, movement-speed, and world-to-metre scales consistent; this expands geography rather than making objects bigger.
- Broadened and softened the terrain relief, reduced hill amplitudes, and lengthened terrain wavelengths to make hills feel like regional topography instead of extreme local slopes.
- Expanded district placement and connected-road reach, increased traffic and pedestrian populations, and extended visibility/fog ranges to suit the larger city.
- Increased detail on wheels, hubs, pedestrians, trees, streetlamps, the civic fountain, and other scene objects.
- Bumped the procedural generator version to 8 and added an explicit world-bounds check to the Python server so mismatched clients cannot join with incompatible geometry.
- Preserved the v8.4 third-person camera, camera-look hotfix, and the corrected `docker run --env` option.


## Why this edition uses host networking by default

The default configuration uses `--network host`. On Linux this makes each container share the host's network namespace, so Docker does not need to create a bridge or overlay network for runtime traffic. It also avoids the Swarm overlay/VXLAN path that commonly depends on bridge netfilter support.

In host mode:

- Nginx listens directly on host port `8080`.
- Uvicorn listens directly on host port `8000`.
- Docker port publishing (`-p`) is not used or needed.
- Ports 8080 and 8000 must be free on the host.

An optional `bridge` mode is included for hosts where ordinary Docker bridge networking works. Host mode is recommended for the constrained-kernel environment described for this deployment.

## Third-person camera (v8.4)

Third-person is now the default camera perspective, both on foot and while driving/flying. On foot, the animated player character is rendered in the world. Occupied vehicles are visible from behind rather than replaced by the cockpit overlay. Press **V** to switch to first-person and press it again to return to third-person; touchscreen users have a **VIEW** button.

The camera follows with a shoulder offset and checks terrain/building volumes to avoid clipping through nearby geometry. The camera is still entirely client-side presentation state.

The v8.3 multiplayer look fix is preserved: local view yaw remains separate from server-authoritative body heading, so snapshots do not pull the camera back. On-foot movement inputs remain relative to the local view direction.

To update an existing bare-Docker deployment, preserve your current `.env.docker` settings, but update the image tags if they are explicitly set:

```dotenv
PM_SERVER_IMAGE=port-meridian-server:v8.6
PM_CLIENT_IMAGE=port-meridian-client:v8.6
```

Replace the project files with this package, then run:

```bash
./scripts/build-docker.sh
./scripts/run-docker.sh
```

The build script reuses the image names from `.env.docker`; the run script replaces the two existing containers. Your Nginx reverse-proxy configuration does not need to change.

## Requirements

- Linux host with a working Docker Engine/daemon.
- Permission to run `docker` commands (root or membership in the Docker group).
- Outbound network access during image builds to pull base images and install npm/Python dependencies, unless the images are built elsewhere and transferred to this host. `curl` is recommended on the build host to fetch the CC0 music files; if unavailable, the build skips local downloads and the browser can use the source URLs as a fallback.
- TCP ports 8080 and 8000 available, unless using different published ports in optional bridge mode.

Neither Python, Node.js, npm, Docker Compose, nor Docker Swarm needs to be installed on the host. Node.js and Python are used inside the image builds/runtime containers. Node.js is only a frontend build tool; the deployed simulation server is Python.

## 1. Extract and configure

Copy `port-meridian-v8.6-bare-docker.zip` to the host, then:

```bash
unzip port-meridian-v8.6-bare-docker.zip
cd port-meridian-v8.6-bare-docker
cp .env.docker.example .env.docker
```

Edit `.env.docker`. For a basic direct-HTTP test:

```dotenv
PM_SERVER_IMAGE=port-meridian-server:v8.6
PM_CLIENT_IMAGE=port-meridian-client:v8.6
PM_DOCKER_NETWORK_MODE=host
PM_DOCKER_NETWORK=port-meridian-net
PM_BUILD_NETWORK=
PM_CLIENT_PORT=8080
PM_SERVER_PORT=8000
PM_BIND_ADDRESS=0.0.0.0
ALLOWED_ORIGINS=http://test-host.example.edu:8080
VITE_GAME_SERVER_URL=
```

`ALLOWED_ORIGINS` must exactly match the browser origin used to load the game. Include the scheme and any non-default port. For example, if the client is opened at `http://10.20.30.40:8080`, set:

```dotenv
ALLOWED_ORIGINS=http://10.20.30.40:8080
```

Leave `VITE_GAME_SERVER_URL` blank for direct access. The client then derives the WebSocket endpoint from the hostname used to open the game and connects to port 8000.

For a TLS reverse proxy, build the client with the public WebSocket URL, for example:

```dotenv
ALLOWED_ORIGINS=https://game.example.edu
VITE_GAME_SERVER_URL=wss://game.example.edu
```

Configure the reverse proxy to serve the client and forward WebSocket requests for `/ws/` to the Python server on port 8000, preserving the WebSocket upgrade. Rebuild the client image after changing `VITE_GAME_SERVER_URL`, because Vite embeds that value at build time.

The scripts source `.env.docker` as a trusted shell configuration file. Keep it under administrator control; do not put untrusted shell content in it.

## 2. Build the images

From the project root:

```bash
./scripts/build-docker.sh
```

This runs ordinary `docker build` commands. It creates two local images and does not require a registry:

```text
port-meridian-server:v8.6
port-meridian-client:v8.6
```

The default `PM_BUILD_NETWORK=` leaves build networking at Docker's default. This is independent of runtime networking: the containers still use host mode by default. If image-build dependency downloads fail because the host's Docker bridge is also unavailable, build the images on another machine and transfer them with `docker save` / `docker load` as described below. You may also try `PM_BUILD_NETWORK=host`, but some BuildKit configurations require the `network.host` entitlement for host-network builds.

You can also build manually:

```bash
docker build -f Dockerfile.server -t port-meridian-server:v8.6 .
docker build \
  -f Dockerfile.client \
  --build-arg VITE_GAME_SERVER_URL= \
  -t port-meridian-client:v8.6 \
  .
```

The `--network` build option only affects network access during image build steps; runtime networking is configured separately. Docker BuildKit may require explicit permission for host-network builds, so the default configuration leaves this option unused.

### Building on a different machine

If the test host cannot reach image registries/package registries, build the images on another Linux machine of the same CPU architecture, then transfer them:

```bash
docker save port-meridian-server:v8.6 port-meridian-client:v8.6 -o port-meridian-v8.6-images.tar
```

Copy the tar file to the test host and load it:

```bash
docker load -i port-meridian-v8.6-images.tar
```

Ensure the client image was built with the correct `VITE_GAME_SERVER_URL` for the test environment.

## 3. Start the containers

```bash
./scripts/run-docker.sh
```

The script:

1. Checks that the Docker daemon is reachable and both images exist locally.
2. Uses host networking by default, without creating Docker bridge/overlay networks or publishing ports.
3. Replaces containers previously created by this deployment script.
4. Starts the Python server and Nginx client with `--restart unless-stopped` and health checks.

Open:

- Game client: `http://<host-or-ip>:8080`
- Python health: `http://<host-or-ip>:8000/health`

For example, `http://10.20.30.40:8080`.

## 4. Check status and logs

```bash
./scripts/status-docker.sh
```

Follow server logs:

```bash
./scripts/logs-docker.sh server
```

Follow client logs:

```bash
./scripts/logs-docker.sh client
```

To follow both, use two terminals, one for each service. (Docker's `docker logs` command follows one container at a time.)

You can also use Docker directly:

```bash
docker ps --filter name=port-meridian
docker logs -f port-meridian-server
docker logs -f port-meridian-client
```

## 5. Stop or restart

Stop and remove both containers:

```bash
./scripts/stop-docker.sh
```

Start them again without rebuilding:

```bash
./scripts/run-docker.sh
```

Rebuild and replace both containers after changing the project:

```bash
./scripts/build-docker.sh
./scripts/run-docker.sh
```

## Optional: use a normal Docker bridge network

If the host supports Docker's regular bridge networking, edit `.env.docker`:

```dotenv
PM_DOCKER_NETWORK_MODE=bridge
PM_DOCKER_NETWORK=port-meridian-net
PM_CLIENT_PORT=8080
PM_SERVER_PORT=8000
PM_BIND_ADDRESS=0.0.0.0
```

Then run:

```bash
./scripts/run-docker.sh
```

The script creates a user-defined bridge network if it does not exist and publishes host ports 8080 and 8000 to the containers. If network creation or container connectivity fails because the kernel lacks required bridge support, switch back to `PM_DOCKER_NETWORK_MODE=host`.

## Firewall and reverse proxy notes

In host mode the processes bind directly to the host network namespace. Restrict access to port 8000 using the host firewall or a reverse proxy if the simulation endpoint should not be generally exposed. The browser needs WebSocket access to the configured game server URL.

For direct testing, allow TCP 8080 and TCP 8000 from the clients that need to connect. For a reverse-proxy deployment, you may expose only the proxy's public port and keep the backend ports restricted to localhost or the trusted proxy network, subject to your host firewall and proxy arrangement.

## Troubleshooting

### `docker compose` is unavailable or has no `--build` option

This deployment does not use Compose. Build and run with the included scripts, or use the plain Docker commands below. Also note that `--build` is an option to `docker compose up`, not a standalone `docker compose` subcommand:

```bash
docker compose up --build -d
```

That command is only relevant when the Compose plugin is installed. It is not required here.

### `Cannot contact the Docker daemon`

Check that the Docker service is running and that your account can access its socket:

```bash
docker info
```

### `port is already allocated` / address already in use

In host mode, ports 8080 and 8000 must be free. Check:

```bash
ss -ltnp | grep -E ':(8080|8000)\b'
```

Stop the conflicting service or change the listen ports in the Nginx/Python container configuration and corresponding client endpoint. In optional bridge mode, change the host-side `PM_CLIENT_PORT` and `PM_SERVER_PORT` values instead.

### Browser loads, but multiplayer cannot connect

- Check `http://<host>:8000/health` from the browser's machine.
- Confirm `ALLOWED_ORIGINS` exactly matches the client URL's origin.
- Check the `VITE_GAME_SERVER_URL` value used when building the client image.
- Inspect `./scripts/logs-docker.sh server` for WebSocket origin or protocol errors.

### Container won't start

```bash
docker ps -a --filter name=port-meridian
docker logs port-meridian-server
docker logs port-meridian-client
```

## Current multiplayer limitations

The Python process owns dynamic player, vehicle, traffic, pedestrian, collision, and shared clock state. Room state is held in memory, so run one server container only. Do not start multiple server replicas: they would create independent, unsynchronized rooms.

The browser still generates the deterministic static city and submits its manifest when a room is first created. The v8.5 generator expands the world bounds to 14,080 × 11,440 world units (2.2× each dimension, about 4.84× the previous map area) while keeping the real-world scale of roads, buildings, vehicles, people, movement speeds, and building heights consistent. Courier jobs/economy, towing, garage repairs, stunt scoring, persistence, authentication, reconnect/resume, and full vertical flight/terrain physics are not yet authoritative multiplayer systems. See `CHANGELOG.md` for the v8.3–v8.6 scope.
