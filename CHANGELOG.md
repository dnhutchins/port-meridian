# Changelog

## v8.3 — Python-authoritative simulation

- Moved live player movement, vehicle control/ownership, traffic AI, pedestrian movement, collision checks, damage, and the shared clock into a fixed-step Python simulation.
- Kept the v7 Canvas renderer and offline game intact; added an input-based multiplayer mode.
- Added lightweight local player/vehicle prediction with authoritative snapshot correction.
- Added server-mediated horn events and pedestrian panic behavior visible to other clients.
- Added stale-input safety release after 450 ms, protecting against suspended tabs and dropped clients.
- New room arrivals spawn near existing players and adopt the room's canonical city seed.
- Required a valid v7 world manifest and usable road network to create a multiplayer room.
- Bumped the WebSocket protocol to version 3.
- Expanded automated coverage for input timeout safety, horn/pedestrian response, world manifest validation, vehicle ownership, movement, and two-client room sharing.

## v8.3-docker — Bare Docker deployment edition

- Removed Swarm and Compose deployment dependencies from this package.
- Added plain `docker build` and `docker run` scripts; no registry is needed when building directly on the target host.
- Made Linux host networking the default to avoid Docker bridge/overlay runtime networking requirements on constrained kernels.
- Added optional user-defined Docker bridge networking where supported.
- Changed the Nginx client listener to port 8080 so host-network containers expose the intended game URL without Docker port publishing.
- Added container restart policies, health checks, status/log helpers, and image transfer instructions.

## v8.2 — Python multiplayer foundation

- Replaced the Colyseus backend with FastAPI, Uvicorn, and native JSON WebSockets.
- Established separate browser client, Python server, and shared protocol/seed packages.
- Added room/session handling and a first multiplayer player replication path.
