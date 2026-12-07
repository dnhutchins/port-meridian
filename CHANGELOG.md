# Changelog

## v8.6 — CC0 radio soundtrack

- Replaced procedurally generated radio notes with three curated music stations containing six tracks each.
- Meridian FM now plays lo-fi/chillhop; Coastline Radio plays synthwave/retrowave; WXRK City Beat plays funk/jazz fusion/bossa nova.
- Added shuffled playlists, two-deck 3.2-second crossfades, current track/artist metadata, independent radio volume, and a radio mute control.
- Kept engine, horn, collision, and other game sounds on the Web Audio effects path; radio is independently mixed using HTML audio elements.
- Added local-first `/music/` playback with original OpenGameArt URL fallbacks.
- Added `scripts/fetch-soundtrack.sh`; the bare-Docker build fetches the 18 selected CC0 assets into the client image by default. `PM_FETCH_SOUNDTRACK=0` disables fetching.
- Added a soundtrack provenance/license ledger and Nginx static caching for local music assets.
- Left multiplayer radio selection client-local; one player's station/volume does not change another player's audio.

## v8.5 — Expanded city and model detail

- Expanded the generated world bounds to 14,080 × 11,440 world units: 2.2× each dimension and approximately 4.84× the previous map area.
- Preserved physical scale for vehicles, pedestrians, road widths, building heights, movement speeds, and the world-to-metre conversion.
- Reduced terrain amplitudes and increased hill radii/wavelengths so relief reads as broader, gentler regional geography.
- Increased the maximum district count and scaled road-network links, district spacing, airport footprint, parks, plaza, industrial yard, and waterfront features with the new geography.
- Increased ambient traffic to 88 moving vehicles, parked traffic to 36 vehicles plus waterfront work vehicles, and pedestrians to 150.
- Extended terrain draw distance, fog range, object visibility, and LOD thresholds for the larger world.
- Increased polygon detail on car wheels/hubs, pedestrian limbs and heads, tree canopies/trunks, streetlamps, tanks, fountain geometry, and ramp details.
- Updated the shared JS/Python bounds and generator version to 8; Python now rejects world manifests with incompatible dimensions.
- Retained the v8.4 third-person camera and the `docker run --env` deployment correction.

## v8.4 — Third-person camera

- Made an over-the-shoulder third-person follow camera the default on foot and in vehicles/aircraft.
- Added a locally rendered animated player character in third-person mode, using the existing jointed pedestrian model.
- Occupied vehicles are now rendered as world geometry in third-person; cockpit/dashboard overlays remain available in first-person.
- Added `V` to toggle between third-person and first-person, including a VIEW button on touch controls.
- Added camera boom collision checks against building volumes and terrain to reduce camera clipping in tight streets and on hills.
- Added smoothed camera follow with a slightly offset shoulder perspective and a stable horizon when driving/flying.
- Preserved local camera-look ownership and multiplayer reconciliation from the v8.3 camera-look hotfix.
- Updated startup/help text and added regression tests for camera mode, boom clearance, local avatar rendering, and vehicle visibility.
- Corrected the bare-Docker run script to use `docker run --env` for the allowed-origin setting.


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

## v8.3 camera-look hotfix

- Separated the on-foot first-person camera yaw (`footLookYaw`) from the server-authoritative player/body heading (`player.a`).
- Incoming multiplayer snapshots continue to reconcile body heading and position without overwriting local camera look.
- On-foot movement prediction and input packets now use the local view heading, keeping WASD camera-relative while the server remains authoritative for movement.
- Preserved view direction when entering or exiting a network-owned vehicle; vehicle free-look behavior is unchanged.
- Added client regression tests for camera/input/reconciliation ownership.
