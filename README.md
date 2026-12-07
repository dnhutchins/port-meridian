# Port Meridian v9.0 — Shared City

A procedurally generated, GTA III–style waterfront city in the browser, playable solo or with friends in the same seed.

v9 is a drop-in replacement for the v8.6 bare-Docker package. It uses the same `.env.docker`, the same `scripts/build-docker.sh` → `scripts/run-docker.sh` flow, the same ports (client `8080`, server `8000`), and the same `/ws/<room>` and `/health` URLs.

```bash
# in a fresh folder with this package extracted
cp /path/to/old/port-meridian/.env.docker .
cp -r /path/to/old/port-meridian/apps/client/public/music/* apps/client/public/music/   # optional: reuse downloaded tracks
./scripts/build-docker.sh
./scripts/run-docker.sh
```

If you're upgrading, read "Upgrading from v8.6" below first; it's short.

---

## What changed, in one screen

| Area | v8.6 | v9.0 |
|---|---|---|
| Server | Python/FastAPI, physics written twice | **Node**: same generator, physics and game rules as the browser (`packages/shared`) |
| World | First client uploaded a 248 KB manifest; the server trusted it | **Server builds the city from the seed** (~100 ms) and sends a fingerprint for the client to check |
| Rooms | One room; first seed wins; unlimited `/ws/<name>` rooms | **One room per (room, seed)**, each in its own worker thread, capped by `PM_MAX_ROOMS` |
| Snapshots | ~98 KB JSON per player, 15×/s (≈12 Mbit/s) | **≈1.8 KB binary** (interest-managed, quantized, static data sent once) ≈ **0.22 Mbit/s** |
| Your car online | Blended toward a stale server position (rubber-banding) | **Client prediction + server ack + input replay** with the identical physics |
| Slow devices | Inputs sent per frame; brakes after 0.45 s silence | Commands cover real time (≤50 ms slices) and are sent on a **30 Hz timer** |
| Online play | Free roam only; jobs/tow/stunts disabled | Everything works online, plus races, getaways, derby, taxi, garage, chat and pings |
| Persistence | None | **SQLite**: cash, garage and stats per player token; leaderboards per seed |
| Renderer | CPU rasterizer | **WebGL2 rasterizer** (same models and lighting), software fallback |

Measured here: 24 bot players in one city averaged 1,825 bytes per snapshot (219 kbit/s each) at about 2 ms per server tick. Prediction error during online play averaged under 2 world units (about 15 cm).

---

## Playing

**Solo** (`PLAY SOLO`): your browser tab hosts the entire simulation (traffic, peds, activities). Progress is saved in that browser.

**Online** (`PLAY ONLINE`): you join the server's city for the seed in the seed box. Same server and same seed put you in the same city. Your cash and garage live on the server, keyed by a random token stored in your browser.

**📅 DAILY** picks `daily-YYYY-MM-DD`: one city for everyone, all day, with its own leaderboards.

### Controls

| Key | Action | Key | Action |
|---|---|---|---|
| WASD / arrows | drive / walk | Shift | run / brake |
| Space | handbrake / climb (plane) | X | descend (plane) |
| E | enter / jack / exit, ride along with a tow | **J** | **activities menu** |
| C | call / cancel tow | H | horn |
| **Q** | **ping where you're looking** | **Enter** | **chat** (`/1`–`/6` emotes) |
| T | skip an hour (online: majority vote) | V | first / third person |
| R, 1–3 | radio station | M | mute radio |
| G | ground textures | F | fullscreen |
| Esc | pause / menu (records, stats, renderer) | | |

### Things to do (J)

- **🏁 Races.** Each seed has up to four named routes (1–2.6 km), shown as checkered flags on the radar. Drive to a flag and press J → 1. Others join at the flag during a 15 s lobby, then grid up, count down, and race through the checkpoints. Best times go on the seed's leaderboard.
- **🛹 Stunt jumps.** Every ramp has a name ("MILL LEAP"). Land a jump for cash; the longest distance per ramp is a seed record.
- **🚨 Getaway.** Three AI interceptors (road-routed pursuit) chase you for 2:30. Heat builds while they're close; lose them or survive. Other players can join as pursuers.
- **💥 Demolition derby.** In the industrial yard: last car running wins. AI rammers fill empty grid slots.
- **🚕 Taxi.** A pedestrian flags you down. Pick them up, beat the meter, and earn tips for speed.
- **🔧 Garage.** On any mechanic pad: buy the car you're in, respray it (10 colours), or swap wheels (steel, chrome, black, gold). Anywhere: deliver an owned car to the kerb.
- **Courier jobs, towing and repairs** work as in v8, now online as well.

### Feel

- Engine sound per vehicle type, plus up to four nearby engines panned in stereo.
- Tyre squeal, skid marks and tyre smoke when you slide.
- Speed lines and a camera kick at speed.
- Slow motion at the top of big jumps (solo; online you get the camera kick instead).
- Interceptor sirens and light bars.
- The radio is muffled when you're outside a car.

---

## Upgrading from v8.6

1. **Extract into a fresh folder** rather than over the old one. The Python server (`apps/server/port_meridian_server`, `packages/shared/python`) no longer exists, and stale files would only confuse.
2. **Copy your `.env.docker`.** Every v8.6 setting keeps its meaning. If your file still says `PM_SERVER_IMAGE=port-meridian-server:v8.6`, the images are simply rebuilt under that tag. Change the tags to `v9.0` if you'd like them to match.
3. **Optional new settings** (with defaults): `PM_DATA_VOLUME=port-meridian-data`, `PM_MAX_ROOMS=8`, `PM_MAX_PLAYERS=24`, `PM_ROOM_IDLE_SECONDS=90`. See `.env.docker.example`.
4. **Music.** Copy your already-downloaded tracks into `apps/client/public/music/` to skip re-downloading. The build now always writes `/music/index.json`, so the radio only requests local files that exist. Missing tracks go straight to the OpenGameArt URL, with no 404 storm.
5. `./scripts/build-docker.sh && ./scripts/run-docker.sh`.

What else to check:

- **Data volume.** The server now writes to the named Docker volume `port-meridian-data`, mounted at `/data`. `stop-docker.sh` keeps it. To back it up: `docker run --rm -v port-meridian-data:/d -v "$PWD":/b alpine tar czf /b/pm-data.tgz -C /d .`
- **Protocol.** It is now `4`. Old cached clients get a clear "Protocol mismatch — reload" message.
- **`ALLOWED_ORIGINS`.** Set it to your real origin, e.g. `https://david.virginia.dev`. The run script warns if it's `*`.
- **Reverse proxy.** The game needs `/ws/` (WebSocket upgrade) forwarded to `:8000`, exactly as before. Optionally also forward `GET /scores` so online leaderboards show on the pause and start screens. Without it they fall back to the browser's local records.

## Deployment reference

The scripts are unchanged in shape: `build-docker.sh`, `run-docker.sh`, `status-docker.sh`, `logs-docker.sh [server|client]`, `stop-docker.sh`. Host networking is the default; `PM_DOCKER_NETWORK_MODE=bridge` still works.

| Variable | Default | Meaning |
|---|---|---|
| `PM_SERVER_IMAGE` / `PM_CLIENT_IMAGE` | `…:v9.0` | Local image tags |
| `PM_DOCKER_NETWORK_MODE` | `host` | `host` or `bridge` |
| `PM_CLIENT_PORT` / `PM_SERVER_PORT` | `8080` / `8000` | Fixed in host mode |
| `ALLOWED_ORIGINS` | `*` (warns) | Comma-separated browser origins allowed to connect |
| `VITE_GAME_SERVER_URL` | auto | Baked into the client, e.g. `wss://game.example.edu` |
| `PM_FETCH_SOUNDTRACK` | `1` | Download CC0 tracks before building |
| `PM_DATA_VOLUME` | `port-meridian-data` | Named volume for SQLite |
| `PM_MAX_ROOMS` | `8` | Concurrent cities (seeds) per server |
| `PM_MAX_PLAYERS` | `24` | Players per city |
| `PM_ROOM_IDLE_SECONDS` | `90` | Empty city lifetime before its worker stops |

Endpoints: `GET /health` (rooms, players, average snapshot size, kbit/s per player, tick ms), `GET /scores?seed=…` (top 5 per board), `WS /ws/<room>`.

If the Docker host can't reach registries, build elsewhere and `docker save` / `docker load` the two images, as in v8.6.

---

## Architecture

```
packages/shared/src/
  index.js     constants, seed helpers, protocol version, interest radii
  world.js     deterministic city generator + world queries (moved verbatim from v8.6)
  physics.js   vehicle/on-foot physics: one input command = one deterministic step
  sim.js       traffic, peds, tow, mechanics, jobs, races, stunts, getaway, derby, taxi,
               garage, chat/pings, clock vote, traffic replenishment
  protocol.js  binary snapshot encode/decode
apps/server/src/
  main.js         HTTP + WebSocket gateway, origin check, room cap, SQLite persistence
  room-worker.js  one worker thread per (room, seed): 30 Hz sim, 15 Hz snapshots
  store.js        node:sqlite (JSON-file fallback)
apps/client/src/
  game.js         renderer, camera, HUD, prediction/reconciliation, offline host
  gl-renderer.js  WebGL2 backend for the existing triangle pipeline
  net.js          WebSocket client + 30 Hz command pump
  audio/sfx.js    procedural engines, squeal, horns, cues
  audio/radio.js  CC0 radio (local-first, muffle routing)
```

**Netcode.** The client samples input every frame and turns it into commands: `{seq, dt≤50 ms, throttle, steer, heading, brake, handbrake, descend}`. It applies each command to its own car immediately with `stepPlayer` and queues it for the 30 Hz send timer. The server runs the same `stepPlayer` per command, but only as fast as real time allows; a time budget stops speed hacks. Each snapshot carries the last command it processed (`ack`) and full-precision state for your own vehicle. The client restores that state, replays the unacknowledged commands, and smooths any visible difference over about 100 ms. A teleport counter (`tp`) forces a clean snap for respawns, race grids and tow rides. Other vehicles are dead-reckoned to the present, so the traffic you hit is where you see it.

**Interest management.** Each player gets vehicles within 350 m on every snapshot, 650 m on every third, and pedestrians within 260 m. Every snapshot includes all players (for the radar). Vehicle records are 17 bytes and are encoded once per tick, then copied into each player's buffer.

**Renderer.** The v8 scene code still culls and projects polygons. In GPU mode, triangles go to WebGL2 instead of the per-pixel software loop. Procedural textures become a mipmapped texture array, and night darkening, emissive windows and fog run in the fragment shader. Lamp and headlight pools brighten the ground underneath them, as in v8. Ground layers are drawn with their decal bias, then their true depth is laid down, so kerbs never show through cars. Toggle the renderer in the pause menu or with `?renderer=software`.

**Not three.js.** Porting every procedural model (pedestrians, bevelled car bodies, buildings and props) to a scene graph is a rewrite. Putting the GPU under the existing pipeline delivers the resolution and frame-rate win now and keeps the art identical. A scene-graph move becomes worthwhile when you want real shadows and post effects. The CPU side (`toCamera` and `projectPoly` per polygon) is the next bottleneck.

## Development

```bash
npm --prefix apps/client install && npm --prefix apps/server install
npm run dev:server          # Node server on :8000, data in ./data
npm run dev                 # Vite client on :5173
npm run check               # shared + client + server test suites
```

The tests cover:

- Generator determinism, including an exact match to v8.6 output for `harbor-falcon-42`.
- Exact physics replay.
- Snapshot round-trips.
- Races, getaway, derby, taxi, tow, garage and stunt records.
- The server time budget and the clock vote.
- Server handshake, origin rejection, protocol mismatch, room cap, chat sanitising, persistence and `/scores`.

## Known limitations

- **One server process.** Rooms live in memory in one process. Don't run several replicas behind a load balancer without sticky routing by seed.
- **Mixed browsers.** The city is regenerated on each side from the seed. If a browser's `Math.sin` differs from V8 in the last bit (possible in Safari), the fingerprint check warns and the server's corrections cover the difference.
- **Bearer tokens.** The player token is a bearer secret in `localStorage`; there are no accounts. Clearing site data starts a new profile.
- **Getaway AI.** Interceptors follow the road graph; on very sparse seeds they can get stuck. They reverse out after about a second.
- **Online camera kick.** Online, slow motion is replaced by a camera kick, because the shared clock can't slow down for one player.
