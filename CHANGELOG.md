# Changelog

## v10.0 — Law and order

### Wanted level and police
- Heat and stars, 1–5. Crimes only count when someone sees them:
  - Carjacking, if a pedestrian or cop is nearby.
  - Hitting a pedestrian, and stealing or ramming a police car: always.
  - Reckless driving and running a red light: only in view of a cop.
- **Dispatch.** Police are sent along the road graph, scaling from 2 to 6 units, 12 at most citywide.
  - They chase, pull up alongside and box you in.
  - Line-of-sight checks against buildings decide whether they can see you.
- **Escape.** Stay out of sight for 8 s + 3.5 s per star.
  - The clock runs at half speed until a unit reaches the last-seen area.
  - Switching cars unseen drops a star.
- **Bust.** Boxed in at low speed for 2.6 s, or caught on foot.
  - Fine of 10% (at least $100); release at City Hall.
  - Units stand down afterwards.
- **HUD.**
  - Star row with SPOTTED or SEARCHING plus a countdown.
  - A wanted line in the objective bar.
  - The red search area on the radar.
  - Star and bust banners with a siren chirp.

### Traffic signals
- Lights at every major junction, computed purely from the shared sim clock (a 26 s cycle with amber). Server, client prediction and every player agree without any extra network traffic.
- Signal poles with lit heads and stop lines, in both renderers.
- AI traffic stops at red and amber lines and queues behind them. It doesn't count waiting at a light as being stuck, and it moves aside for sirens.
- Route finding now uses a heap (faster on big seeds).

### Pedestrians
- Knocked down by cars over walking pace. They tumble, lie down for 4–6 s, then get up.
- Downed state is sent in the snapshot (`PF.DOWN`). Nearby pedestrians scatter.

### Gamepad
- Standard-mapping controllers:
  - RT/LT to drive, sticks to steer and look.
  - A/B/X/Y for enter, handbrake/run, horn and camera.
  - Shoulder buttons for radio and ping; Back opens activities, Start pauses.
  - The D-pad does tow, clock, mute and station, and moves through menus.
- The activities menu highlights the selected item. A connection toast names the pad.

### Race ghosts
- Your line is recorded at 5 Hz on the sim/server clock, so slow-mo and dropped frames don't skew it.
- The personal best is saved per seed and route.
- Online, the ghost is uploaded and the server only accepts it if that player just finished that race. It stores the time the server measured, never a time sent by the client. The server keeps the fastest ghost (SQLite `ghosts` table, or the JSON fallback).
- `GET /ghost?seed=…&race=N`. On the start line you race a translucent ghost car with a name tag.

### Protocol and tests
- Protocol 5 (pedestrian DOWN flag, `ghost` message). The generator's city layout is unchanged (fingerprint `d49d2d80`).
- New tests:
  - Signal exclusivity and queuing.
  - Witnessed carjack, then dispatch, then bust and fine.
  - Escaping out of sight.
  - Pedestrian knockdown and recovery.
  - Ghost rejection and keep-fastest storage.
- 27 tests in all.

## v9.2 — Materials, light and street detail

### Materials
- 256×256 procedural materials (was 64×64); each has colour, height (turned into a bump map), gloss and cavity darkening. Startup cost is about 0.6 s.
  - **Asphalt:** stone chips, oil stains, sparse cracks, patch repairs.
  - **Pavements:** slabbed with chipped joints.
  - **Grass:** blades, clover and worn patches.
  - **Gravel:** pebbles.
  - **Rock:** layered, with lichen.
  - **New clay/slate roof tiles,** with moss on some.
- New facades:
  - **Brick:** bonded brickwork, stone sills and lintels, framed windows with mullions, blinds and curtains, glass that reflects the sky.
  - **Towers:** curtain walls with mullions and spandrels.
  - **Industrial:** corrugated metal with rust streaks.
  - **Shopfronts:** doors and glazing.
- The software renderer gets the same materials scaled down to 64×64.

### GPU lighting
- Each pixel's world position is reconstructed, which drives:
  - Per-pixel bump lighting from the bump maps.
  - Sun highlights and sky reflections for glass, car paint, metal and water; water ripples are animated.
  - Warm sunlight against cool shade, warmer still at dusk.
  - Large-scale variation that hides tiling on upward-facing surfaces.
  - A light colour grade.
- **Building shadows:** cast along the sun direction and laid over kerbs and slopes. The stencil buffer stops overlapping shadows from darkening twice. They fade out at dusk.
- **Tree shadows:** shift with the sun and change strength with it.

### Models and street detail
- **Houses:** suburban and residential houses get tiled gable roofs with eaves and gable ends.
- **Towers:** towers of nine or more storeys get a stepped crown, either a lit penthouse or a tall spire. Collision still uses the original box.
- **Building bases:** contact darkening where walls meet the ground.
- **Downtown junctions:** zebra crossings and stop lines, plus signal poles at every corner, with two working heads cycling green → amber → red on opposing phases. They are visual only; traffic does not obey them yet.
- **Kerbside:** hydrants, litter bins, benches, bus shelters (lit at night) and manhole covers.
- **Cars:** wheel arches, door shut-lines and a chrome rubbing strip on the visible side. Paint is glossy and glass reflective; hubs and trim are metal.

## v9.1 — Kerbs and trees

- **Shallow intersections:** sidewalks, kerbs, gutters and lane markings no longer run across the other road where two roads meet at a shallow angle.
  - The generator used to ignore any road within about 32° of parallel, and it checked only three points per 70-unit road piece.
  - Each piece is now checked in 10-unit slices against the other road's actual asphalt, at every angle.
  - Each slice's sidewalk narrows to the room it has (22, 15, 10 or 5 units, or none), so pavements taper into a merge.
  - Markings stop at the junction but continue where two roads simply carry on in line.
  - This is client-only; the server-side city and its fingerprint are unchanged.
- **Branching (fractal) trees:**
  - Broadleaf trees grow recursively (trunk → 3–4 limbs → 2–3 branches, depth 3), bending toward the light, with irregular leaf clumps that are brighter on the sun side.
  - Conifers have drooping branch whorls that shorten toward the top, carrying spiky needle sprays.
  - Shapes are seeded from each tree's position, so a seed always grows the same forest.
  - Three levels of detail: full branches up close, a trunk plus 3–4 merged clumps in the middle distance, and the old cards far away. The distances adapt to frame rate.
- Debug hook `window.__pm.cam(x, y, z, yaw, pitch)` for framing screenshots; call it with no arguments to release.
- No protocol change: v9.1 clients and v9.0 servers work together.

## v9.0 — Shared City

### Netcode and server
- Replaced the Python server with a Node server. It shares `packages/shared` (generator, physics and game simulation) with the browser, so every rule is written once.
- The server builds the city from the seed itself; clients no longer upload a 248 KB manifest. The welcome message carries a world fingerprint, which the client checks against its own city.
- One room per (room path, seed), each in its own worker thread. `PM_MAX_ROOMS` caps the number of rooms and `PM_MAX_PLAYERS` caps players per city. Idle rooms shut down after `PM_ROOM_IDLE_SECONDS`.
- Binary, interest-managed snapshots: 17-byte vehicles, 8-byte peds and 12-byte players, encoded once per tick. Within 350 m, every snapshot; within 650 m, every third. About 1.8 KB per snapshot, or about 0.22 Mbit/s per player (was about 12 Mbit/s).
- Client-side prediction with the identical physics:
  - Input commands carry their own `dt` and sequence number, and the server acknowledges the last one processed.
  - The client replays unacknowledged commands after each correction and smooths visible error.
  - A teleport counter forces clean snaps.
- Commands are sent on a 30 Hz timer and cover real time in slices of at most 50 ms. Slow devices no longer brake-lock.
- The server's time budget rejects speed hacks; an idle player coasts, then rolls to a stop.
- Hardening:
  - Origin check and flood guard.
  - 64 KB payload cap and sanitised chat and names.
  - Clear protocol-mismatch error (protocol 4).
  - Warning when `ALLOWED_ORIGINS` is `*`.
- `/health` reports per-room average snapshot bytes, kbit/s per player and tick time. New `/scores?seed=` endpoint.

### Gameplay (solo and online)
- Courier jobs, tow trucks, mechanics and stunt bonuses now work online.
- 🏁 Named race routes per seed, with lobby, grid, countdown, checkpoints, results, rewards and leaderboards.
- 🛹 Named stunt jumps, with per-ramp distance records.
- 🚨 Getaway: three road-routed AI interceptors with a heat meter; players can join as pursuers.
- 💥 Demolition derby in the industrial yard, with AI rammers filling the grid.
- 🚕 Taxi fares with pickup, meter and tips.
- 🔧 Garage:
  - Buy the car you're in, respray it (10 colours) or swap wheels (4 styles).
  - Deliver an owned car to the kerb.
- Social:
  - Chat (Enter), with emotes and speech bubbles.
  - Pings (Q) on the radar and in 3D.
  - Other players shown on the radar.
  - Join and leave notices.
- The clock skip is a majority vote online, with a 60 s cooldown.
- Abandoned cars quietly rejoin traffic away from players, so streets no longer empty out.
- 📅 Daily seed (`daily-YYYY-MM-DD`).
- Persistence:
  - Server: SQLite in a Docker volume stores cash, garage and stats per player token, plus leaderboards per seed.
  - Solo: the same data is kept in `localStorage`.

### Feel and presentation
- WebGL2 rasterizer backend:
  - Same models, textures, fog and night lighting; textures are mipmapped with anisotropic filtering.
  - Software fallback (pause menu or `?renderer=software`), adaptive resolution.
- Per-vehicle-type engine sounds, four positional traffic engines, tyre squeal, skid marks, sirens, race cues.
- Speed lines, camera kick, slow motion at the apex of big jumps (solo), letterboxing.
- The radio is muffled when you're outside a car. Only same-origin tracks are routed through Web Audio, so remote fallbacks never go silent.
- New HUD elements:
  - Activities menu (J), chat panel, big-text cues.
  - Objective bar driven by real state (no debug copy).
  - Records board, expanded pause stats, key reference.
- Layout fixes:
  - The start card fits 1280×720.
  - The corner hint no longer overlaps the radar.
  - The radar footer truncates long seeds.

### Deployment
- Same `.env.docker`, scripts, ports and URLs. New optional settings: `PM_DATA_VOLUME`, `PM_MAX_ROOMS`, `PM_MAX_PLAYERS`, `PM_ROOM_IDLE_SECONDS`.
- `scripts/music-index.sh` writes `/music/index.json` on every build. Nginx gains gzip and immutable caching for hashed assets.
- Health checks use `wget` (no Python in the image).
- Tests: shared (9), client (10), server (3).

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
