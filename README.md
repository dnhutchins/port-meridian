# Port Meridian v11.1 — Shared City

A procedurally generated, GTA III–style waterfront city in the browser, playable solo or with friends in the same seed.

v11.1 is a drop-in replacement for the v8.6 bare-Docker package. It uses the same `.env.docker`-based build/run flow, ports (client `8080`, server `8000`), and `/ws/<room>` and `/health` URLs. The Python server has since been replaced by the shared Node simulation. Protocol version remains `8` in v11.1.

```bash
# in a fresh folder with this package extracted
cp /path/to/old/port-meridian/.env.docker .
cp -r /path/to/old/port-meridian/apps/client/public/music/* apps/client/public/music/   # optional: reuse downloaded tracks
./scripts/build-docker.sh
./scripts/run-docker.sh
```

If you're upgrading, read "Upgrading from v8.6" below first; it's short. Coming from v9.x or v10.0, it's just extract, copy `.env.docker`, build and run (see "Upgrading from v9.x / v10.0").

---

## What changed since v8.6

| Area | v8.6 | v11.1 |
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

## v11.1 release notes

47 automated test cases cover the shared simulation, client behavior, server interactions and storage backends.

- v11.0.1 hardening: fixed weather forecast timeline growth; radio playback now starts directly from the Start interaction and exposes `LOADING`, `ON AIR`, `BLOCKED` and `ERROR` states with a retry control; soundtrack builds require all 18 local files by default.
- v11.1: AI traffic moderates cruise speed in wet conditions and accelerates/brakes more gently, making storms affect the behavior of the city as well as player handling.
- Host-network deployments now bind the Node server and client Nginx to `127.0.0.1` by default. Your host reverse proxy should continue to use `http://127.0.0.1:8080` for the client and `http://127.0.0.1:8000` for `/ws/` and server endpoints. Bridge mode binds inside containers to `0.0.0.0` by default.
- Image tags default to `v11.1`. The WebSocket protocol stays at version `8`; no client/server protocol migration is required.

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

**Gamepad** (any controller in the browser's standard mapping; plug in and press a button):

| Button | Action | Button | Action |
|---|---|---|---|
| RT / LT | throttle / brake & reverse | Left stick | steer / walk |
| Right stick | look | A | enter / jack / exit |
| B | handbrake (driving) · run (on foot) | X | horn |
| Y | camera | LB | radio station (plane: descend) |
| RB | ping | Back / View | activities menu |
| Start / Menu | pause | D-pad ↑ / ↓ | tow · skip hour (in menus: move, A select, B back) |
| D-pad ← / → | mute · next station | | |

### Things to do (J)

- **🏁 Races.** Each seed has up to four named routes (1–2.6 km), shown as checkered flags on the radar. Drive to a flag and press J → 1. Others join at the flag during a 15 s lobby, then grid up, count down, and race through the checkpoints. Best times go on the seed's leaderboard.
- **🛹 Stunt jumps.** Every ramp has a name ("MILL LEAP"). Land a jump for cash; the longest distance per ramp is a seed record.
- **🚨 Getaway.** Three AI interceptors (road-routed pursuit) chase you for 2:30. Heat builds while they're close; lose them or survive. Other players can join as pursuers.
- **💥 Demolition derby.** In the industrial yard: last car running wins. AI rammers fill empty grid slots.
- **🚕 Taxi.** A pedestrian flags you down. Pick them up, beat the meter, and earn tips for speed.
- **🔧 Garage.** On any mechanic pad: buy the car you're in, respray it (10 colours), or swap wheels (steel, chrome, black, gold). Anywhere: deliver an owned car to the kerb.
- **Courier jobs, towing and repairs** work as in v8, now online as well.
- **👻 Ghosts.** Every race records your line. Your personal best is kept in the browser. Online, the server keeps the fastest ghost per route and seed, but only for a finish it timed itself. The next time you line up, you race against a translucent ghost car.

### The law (v10)

Crimes raise **heat**, and heat becomes **wanted stars** (up to five). Crimes only count when someone sees them.

| Crime | Who has to see it |
|---|---|
| Carjacking | a pedestrian or a cop nearby |
| Hitting a pedestrian | always counts |
| Stealing or ramming a police car | always counts |
| Reckless driving and running a red light | a cop |

- **Response.** Police units are dispatched along the road graph, more of them per star (2 at ★ up to 6 at ★★★★★). They chase, try to box you in, and pull up alongside to stop you.
- **Losing them.** Break line of sight (buildings block it) and stay hidden. The top-left panel and the objective bar count down (`SEARCHING 12s`), and the radar shows the red search area around where you were last seen. The clock runs at half speed until a unit reaches that area. Switching cars where no one can see you drops a star.
- **Busted.** Stopped with a cop pulled up against you for 2.6 s, or caught on foot. That costs a 10% fine (at least $100), and you're released outside City Hall.
- **Traffic signals.** Every major junction has working lights on a shared clock, so all players see the same phase. Traffic queues at red stop lines and pulls aside for sirens.
- **Pedestrians.** They get knocked down (and get back up), scatter from crashes and gunned engines, and report carjackings.
- **Roadblocks (★★★★+).** Police park cars across the road ahead of you, angled and sometimes with a gap you might squeeze through. A siren and **ROADBLOCK AHEAD** warn you, and a red marker shows on the radar. The cars watch for you like any unit. Stop next to them and you're busted. Ram through and they shove aside, though ramming police adds heat. You can steal one. A roadblock is cleared once you drop below three stars or it's been left behind for 90 s.

### Weather, the helicopter and city density (v11)

- **Weather.**
  - Every city has its own weather cycle: clear, overcast, rain, fog and storms.
  - Spells last 3 to 6 minutes and blend into each other over about 40 seconds.
  - Weather is worked out from the seed and the shared clock, so everyone in a city sees the same sky with no extra network traffic. A city always opens on a clear spell.
  - The current weather shows next to the clock.
- **What it does.**
  - Clouds grey the sky, hide the sun and soften shadows.
  - Fog closes in to about 150 m.
  - Overcast and storms are darker, so street lights, headlights and windows come on early.
  - Rain falls with real parallax, splashes on the ground and spits off tyres. Some pedestrians put up umbrellas.
  - Storms bring lightning: bolts, sky flashes and thunder that arrives later the further away the strike is. Strikes are seeded too, so friends see and hear the same ones.
  - Wind picks up, and the litter with it. Rain and wind have their own sounds, muffled when you're in a car.
- **Wet roads.**
  - On the GPU renderer, rain darkens surfaces and makes them glossy. Puddles collect on flat hard ground and ripple while it rains.
  - Roads stay wet for a couple of minutes after the rain stops.
  - **Wet roads cost grip:** up to 32% less cornering grip, and longer braking distances. Online prediction uses the same grip as the server, so there's no rubber-banding when it starts to rain.
- **Police helicopter (★★★★★).**
  - At five stars, a police helicopter flies in. It holds station above the rooftops and keeps its searchlight on you, or sweeps it around where you were last seen.
  - While the beam is on you, the escape clock doesn't run, and the objective bar says so.
  - To lose it: outrun the beam (a fast car can), get far enough from the helicopter that the beam can't reach, or hide under a roof, such as a parking deck's lower levels.
  - It can't bust you. It peels off once you're below five stars.
  - It has a rotor you can hear (panned), blinking navigation lights, a radar marker and a beam that lights the street at night. Its downwash scatters litter when it's low.
- **Shadows.** Cars, people, street lamps and the helicopter now cast sun shadows on the ground, angled with the sun. Clouds fade them, as they do building shadows.
- **Pause menu.**
  - **WEATHER:** live, or pin clear, overcast, rain, fog or storm. This is an offline setting; online, the server decides (`PM_WEATHER`).
  - **CITY DENSITY:** full, medium, light or off thins the v10.2 fill layer, for slower devices or an emptier city. Changing it rebuilds the city. Offline it's your choice; online it's `PM_FILL_DENSITY`, and the server tells each client so they build the same city.

### A fuller city (v10.2)

- **The empty ground is built on.**
  - A second, seeded layer fills the gaps between streets without moving anything that was already there.
  - Every player in the same seed gets the same layout.
  - On `harbor-falcon-42` it adds about 450 buildings and 400 lots.
- **Corner stores** sit at junction corners, with a single shopfront facing the street, an awning, a lit sign and an OPEN light.
- **Banks:** columns, a pediment, a gold sign and wide steps.
- **Shopping centres:** two per city. Each is a long two-storey building with an entrance canopy, shop signs and a big car park out front, complete with trolleys you can punt.
- **Car parks and parking decks.**
  - Car parks have painted bays, edging, lamps and a driveway to the street.
  - Up to 150 parked cars in them are real and can be jacked.
  - Decks are open-sided, two or three storeys, with parked cars on each level and a stair tower.
  - **Drive up the ramp onto the roof.**
- **Houses** with pitched roofs and front steps, often next to a fenced yard full of junk: tyres, old fridges and washers, pallets, barrels and bags.
- **Scrap yards:** chain-link fences, gravel and oil stains, rusting wrecks (some crushed and stacked), and piles of tyres.
- **Vacant lots** of bare earth with weeds and fly-tipping, and small **plazas** with benches and a planter.
- **Every building with a street front gets a door and entrance steps.** The steps run down to the ground, so buildings on slopes get proper flights.
- **Ground.**
  - On the GPU renderer, grass no longer shows a 5.5 m tile grid: a rotated second texture layer, dry, lush and dark zones, and worn earth patches break it up.
  - Grass tufts, wildflowers, clover, stones, shrubs and weeds cover open ground near you, with the mix set by the area.
  - The software renderer gets smooth colour patches instead of diagonal stripes.
- **On foot.**
  - Walking is now 3 m/s and running 6.2 m/s, up from 2.3 and 4.6.
  - Stride length grows with speed, so running is long, leaning steps rather than a shuffle.

### Street life (v10.1)

- **Everything on the kerb can be knocked over.** That covers lamp posts, traffic lights, parking meters, hydrants, benches, bins, newspaper boxes, rubbish bags, cones, barrels, crates, roadworks barriers and bus shelters.
  - Posts topple and bounce, and lighter things fly, tumble and settle.
  - Hydrants burst into a geyser that leaves a spreading puddle.
  - Shelters shatter their glass.
  - Bins, bags and newspaper boxes spill rubbish that blows away.
  - At walking pace, posts, hydrants and benches are solid: you stop. At speed they go over, and the heavier ones cost you some speed.
  - **On foot, run into light things to punt them.**
  - Knocking things over where a cop can see it adds a little heat.
  - Knocked props are put back once nobody has been near for about 2½ minutes.
- **Every player sees the same knocks.**
  - Props are generated from the seed, so the server only sends each knock once as a small record, and every browser computes the same tumble from it.
  - Your own knocks are predicted instantly.
  - Late joiners see what's already been flattened.
- **The kind of area sets the mix.**
  - Downtown has meters, newspaper boxes, bag piles and shelters.
  - Industrial areas have barrels, crates and cones.
  - Parks have benches along the paths, and suburbs have bins and hydrants.
  - There are a few roadworks with cone tapers.
- **Litter and grime.**
  - Paper, newspapers, wrappers, cans, bottles, cardboard and leaves lie in the gutters and on the pavements.
  - There is a dirty band along the kerb.
  - Density follows the area: heaviest downtown, in industrial areas and along the waterfront, lighter in the suburbs, with leaves in parks and under trees.
  - Loose pieces blow along the street in gusts, skitter, lift and settle again.
  - Fast cars whip litter up in their slipstream.
  - Litter is cosmetic and local to each browser.
- **Pedestrians use the crossings.**
  - They walk to the zebra crossings, wait at the kerb for their road's red (with time to spare), and then cross. Traffic waits for anyone still in the road.
  - On minor roads without lights they wait for a gap.


### Feel

- Engine sound per vehicle type, plus up to four nearby engines panned in stereo.
- Tyre squeal, skid marks and tyre smoke when you slide.
- Speed lines and a camera kick at speed.
- Slow motion at the top of big jumps (solo; online you get the camera kick instead).
- Interceptor and police sirens and light bars.
- The radio is muffled when you're outside a car.

---

## Upgrading from v8.6

1. **Extract into a fresh folder** rather than over the old one. The Python server (`apps/server/port_meridian_server`, `packages/shared/python`) no longer exists, and stale files would only confuse.
2. **Copy your `.env.docker`.** Every v8.6 setting keeps its meaning. If your file still says `PM_SERVER_IMAGE=port-meridian-server:v8.6`, the images are simply rebuilt under that tag. Change the tags to `v11.1` if you'd like them to match.
3. **Optional new settings** (with defaults): `PM_DATA_VOLUME=port-meridian-data`, `PM_MAX_ROOMS=8`, `PM_MAX_PLAYERS=24`, `PM_ROOM_IDLE_SECONDS=90`. See `.env.docker.example`.
4. **Music.** Copy your already-downloaded tracks into `apps/client/public/music/` to skip re-downloading. By default, the build now fails unless all 18 local tracks are present. Set `PM_REQUIRE_LOCAL_SOUNDTRACK=0` only if you explicitly want remote OpenGameArt fallbacks.
5. `./scripts/build-docker.sh && ./scripts/run-docker.sh`.

What else to check:

- **Data volume.** The server now writes to the named Docker volume `port-meridian-data`, mounted at `/data`. `stop-docker.sh` keeps it. To back it up: `docker run --rm -v port-meridian-data:/d -v "$PWD":/b alpine tar czf /b/pm-data.tgz -C /d .`
- **Protocol.** It is now `8`. Old cached clients get a clear "Protocol mismatch — reload" message.
- **`ALLOWED_ORIGINS`.** Set it to your real origin, e.g. `https://david.virginia.dev`. The run script warns if it's `*`.
- **Reverse proxy.** The game needs `/ws/` (WebSocket upgrade) forwarded to `:8000`, exactly as before. Optionally also forward `GET /scores` so online leaderboards show on the pause and start screens. Without it they fall back to the browser's local records.

## Upgrading from v9.x / v10.x

Extract into a fresh folder, copy your `.env.docker` (and music) across, then run `./scripts/build-docker.sh && ./scripts/run-docker.sh`.

- **New optional settings (v11).** Add them to `.env.docker` only if you want something other than the defaults:
  - `PM_WEATHER=live`: the seeded weather cycle. Set `clear`, `cloudy`, `rain`, `fog` or `storm` to pin it.
  - `PM_FILL_DENSITY=full`: or `medium`, `light`, `off`.
- **Protocol** is now `8` (v10.1–v10.2.2 were `7`). Players with a cached older tab get the "reload" message.
- **Database.** The `ghosts` table is created automatically in the existing `port-meridian-data` volume. Profiles and leaderboards carry over.
- **Same cities, more of them.**
  - The original layout for a seed is unchanged; the core fingerprint `hash` is the same.
  - Signals, crossings, street furniture and the v10.2 fill layer (fingerprint `fill`) are added on top.
  - Leaderboards and race and ramp records carry over.
- **Network.** Lot cars nobody has touched aren't sent in snapshots, because every client knows where they are. Bandwidth per player is unchanged.
- **Reverse proxy (optional).** To share online ghosts, also forward `GET /ghost` to `:8000`, the same way as `/scores`. Without it, players race their own local best instead.

## Deployment reference

The scripts are unchanged in shape: `build-docker.sh`, `run-docker.sh`, `status-docker.sh`, `logs-docker.sh [server|client]`, `stop-docker.sh`. Host networking is the default; `PM_DOCKER_NETWORK_MODE=bridge` still works.

| Variable | Default | Meaning |
|---|---|---|
| `PM_SERVER_IMAGE` / `PM_CLIENT_IMAGE` | `…:v11.1` | Local image tags |
| `PM_DOCKER_NETWORK_MODE` | `host` | `host` or `bridge` |
| `PM_CLIENT_PORT` / `PM_SERVER_PORT` | `8080` / `8000` | Fixed in host mode |
| `ALLOWED_ORIGINS` | `*` (warns) | Comma-separated browser origins allowed to connect |
| `VITE_GAME_SERVER_URL` | auto | Baked into the client, e.g. `wss://game.example.edu` |
| `PM_FETCH_SOUNDTRACK` | `1` | Download CC0 tracks before building |
| `PM_REQUIRE_LOCAL_SOUNDTRACK` | `1` | Require all 18 local tracks (set `0` to allow remote fallbacks) |
| `PM_SERVER_LISTEN_ADDRESS` / `PM_CLIENT_LISTEN_ADDRESS` | loopback in host mode | Service bind addresses; bridge mode defaults to `0.0.0.0` |
| `PM_DATA_VOLUME` | `port-meridian-data` | Named volume for SQLite |
| `PM_MAX_ROOMS` | `8` | Concurrent cities (seeds) per server |
| `PM_MAX_PLAYERS` | `24` | Players per city |
| `PM_ROOM_IDLE_SECONDS` | `90` | Empty city lifetime before its worker stops |
| `PM_WEATHER` | `live` | `live` (seeded cycle) or pinned: `clear`, `cloudy`, `rain`, `fog`, `storm` |
| `PM_FILL_DENSITY` | `full` | Generated fill layer: `full`, `medium`, `light`, `off` |

Endpoints: `GET /health` (rooms, players, average snapshot size, kbit/s per player, tick ms), `GET /scores?seed=…` (top 5 per board), `GET /ghost?seed=…&race=N` (fastest ghost for a route), `WS /ws/<room>`.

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
- Traffic signals: never green both ways, and traffic queues at red lights.
- Wanted levels: a witnessed carjacking, police dispatch, a bust and fine, escaping out of sight.
- Pedestrian knockdown and recovery.
- Ghosts: uploads without a server-timed finish are rejected, and the store keeps only the fastest.
- Street props:
  - Generated the same way from the seed, with the right mix for each area.
  - Cars knock things over and are slowed, slow bumps are blocked, and feet punt bins.
  - Poses are deterministic and come to rest, and props respawn.
  - Online, a knock reaches nearby players and late joiners.
- Pedestrians only start crossing on their road's red.
- Weather: seeded forecast repeatability, lightning determinism, wet-road grip and bounded forecast-timeline growth.
- Rain-aware traffic: AI cruise speed, acceleration and braking respond to road wetness.
- Police helicopter behavior and deterministic city-density variants.
- Client radio: station queues, crossfades, synchronous play attempts, autoplay retry and remote fallback deck replacement.
- Profile persistence across close/reopen in both SQLite and forced JSON storage modes.
- Roadblocks at four stars, a bust at the roadblock, and clean-up.
- Urban fill:
  - Deterministic, with a separate `fill` hash.
  - Clear of roads, the original buildings and other lots.
  - Every deck can be driven onto.
- On-foot speeds and stride length.

## Known limitations

- **Urban fill.**
  - Fences, wrecks and ground clutter are cosmetic: cars pass through them.
  - Parking-deck interiors can't be entered; drive up the ramp to the roof instead.
  - On foot you can't climb onto deck roofs.
  - Steps are scenery: you walk through them at ground level.
- **Street props.**
  - Once knocked, a prop is scenery: it doesn't block cars and isn't hit again.
  - Traffic AI never hits props, because it stays in its lane.
  - Flung props stop short of walls rather than bouncing off them.
- **Litter.** It isn't shared, so two players see different loose pieces in the same street. It's drawn within about 44 m (about 26 m on the software renderer).
- **Weather.**
  - Wet-road gloss and puddles are GPU-only; the software renderer gets the darker sky, fog, rain and grip changes.
  - Rain falls through roofs and bridges; you'll see it under a parking deck.
  - Traffic AI slows and brakes more cautiously on wet roads, but still uses its existing lane-following behavior.
- **Helicopter.** It ignores tall towers' exact shape and simply flies high enough to clear the roof below it. Its searchlight isn't blocked by buildings, only by a roof directly over you.
- **Crossings.** Pedestrians only cross at junction crossings, or now and then mid-block on minor roads. There are no walk/don't-walk lights.

- **The law.**
  - There are no spike strips yet, and the helicopter never lands or fires.
  - Police don't shoot; busts are physical.
  - A wanted level doesn't persist across sessions.
- **Ghosts.**
  - One ghost per route: your local best, or the server's best online, whichever is faster.
  - A ghost is a translucent coupe whatever car was used.
- **Gamepad mapping.** Tested against the browser's "standard" layout (Xbox and PlayStation pads in Chrome, Edge and Firefox). Other pads may map buttons differently.

- **One server process.** Rooms live in memory in one process. Don't run several replicas behind a load balancer without sticky routing by seed.
- **Mixed browsers.** The city is regenerated on each side from the seed. If a browser's `Math.sin` differs from V8 in the last bit (possible in Safari), the fingerprint check warns and the server's corrections cover the difference.
- **Bearer tokens.** The player token is a bearer secret in `localStorage`; there are no accounts. Clearing site data starts a new profile.
- **Getaway AI.** Interceptors follow the road graph; on very sparse seeds they can get stuck. They reverse out after about a second.
- **Online camera kick.** Online, slow motion is replaced by a camera kick, because the shared clock can't slow down for one player.
