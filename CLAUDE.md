# Port Meridian: project notes

Read this first. It says what the project is, where things are, how to check a change and the rules a change must follow. `CHANGELOG.md` has the history; `docs/` has the plans and the notes below.

## What it is

A browser game in plain JavaScript: a procedurally generated open world (WebGL2), and the games played in it: a cyberpunk blackout story, and free roam. The same seed always builds the same world. There is no engine and no runtime library. It is solo only (since v22.9): the browser tab runs the whole world, and there is no game server.

- Units: 1 world unit = 0.1 m.
- Versions live in `packages/engine/src/index.js`: `GAME_VERSION` and `GENERATOR_VERSION` (bump only when the generated world or the simulation changes).
- Multiplayer was removed in v22.9 (the last multiplayer code is the tag `multiplayer-final`, at v22.8).

## Layout

| Path | What it holds |
| --- | --- |
| `packages/engine/src/` | The engine's rules: world generator (`world.js`), simulation (`sim.js`), physics. No story in it. Must stay deterministic. |
| `packages/kits/src/` | What any cartridge may use: fights (`fights.js`, `combat.js`, `fight-view.js`), police (`police.js`, `police-blocks.js`, `police-heli.js`, `police-view.js`), a driver for a car (`driver.js`), conversations (`talk.js`, `conversation.js`), consoles (`panel-rules.js`, `panel-host.js`, `terminal.js`), missions. Each brings its own markup and styles. No content in them. |
| `cartridges/` | The games. `index.js` is the list. `blackout/` is the story: `index.js` its rules, `client.js` its page, `places.js` its places, campaign, dialogue, lessons, panels, the Underlay. `free-roam/` has nothing in it. `cops-n-robbers/` is the crime sandbox, with its jobs (`jobs.js`, `jobs-view.js`). How to make one: `docs/MAKING-A-CARTRIDGE.md`. |
| `apps/client/src/main.js`, `choose-game.js` | The start: which cartridge, then the engine with it. Only `main.js` and `far-worker.js` may name the cartridges. |
| `apps/client/src/game.js` | The engine's client: input, the world's drawing code, and the wiring of the modules below. Still one very large file. It asks its `cart` at each joint and names no story. |
| `apps/client/src/big-map.js`, `hud.js`, `journal.js`, `touch-hud.js` | Split from `game.js` (v22.12): each is made by a function given the shared object `game`. None imports `game.js`. |
| `apps/client/src/blaze.js`, `blaze-shapes.js` | Burning cars and explosions: flames, smoke, sparks, flying parts, scorch marks, their light and sound. |
| `apps/client/src/look.js` | The engine's own look (the city's colours, the page's title and styles) and how a cartridge's `look` changes it. |
| `apps/client/src/reach.js` | How far detail reaches: `VIEW`, and which machines get twice the distance (v25.12). |
| `apps/client/src/gl-renderer.js` | The WebGL2 renderer: shaders, retained meshes, instances, the finishing pass. |
| `apps/client/src/mesh.js`, `ground-chunks.js`, `far-instances.js`, `tree-instances.js`, `far-worker.js` | Packing recorded polygons into GPU meshes and instance tables. |
| `apps/client/src/gltf.js`, `vehicle-shapes.js`, `aircraft-shapes.js`, `public/models/` | The model reader, the vehicle body profiles, where things are in the aircraft (seats, dials, doors), and the generated vehicle models (`dev-tools/make-models.mjs` writes them, the coupe with `coupe.mjs`, the compact, pickup and van with `everyday.mjs`, the bus and the trucks with `heavy.mjs`, the four aircraft with `aircraft.mjs` and `airframe.mjs`, their cockpits with `cockpit.mjs`, all on `fittings.mjs` and `shell.mjs`, the insides of the road ones with `cabin.mjs`; never edit a `.glb` by hand without updating `CREDITS.md`). |
| `apps/client/src/people.js`, `gait.js` (how the models move, v25.11), `dev-tools/make-people.mjs`, `player.mjs`, `passersby.mjs`, `cast.mjs`, `figure.mjs` | People's poses and skeleton, and the generator of the people's skinned models; the player's figure, everyone else's, the named people's and the uniforms; the builder it uses (solid forms joined into one surface, v25.8). |
| `apps/client/src/textures.js` | The 44 procedural materials (256 by 256, with bump, gloss and crevice maps). Models use them by name. |
| `apps/client/src/facades.js` | Which of the twelve facades a building wears, by kind, district and place, and where the windows of the eight newer ones are (v25.7). |
| `apps/client/src/saves.js`, `gamepad.js`, `touch.js`; the kits' `terminal.js`, `scene-camera.js`, `combat-ui.js` | Client logic with no DOM, each driven by its own test. |
| `apps/client/tests-browser/smoke.mjs` | The browser smoke test: the built client, played a little in headless Chromium. |
| `dev-tools/` | Review scripts: camera shots, UI and panel shots and their comparison, picture checks, CPU profile, story run-through, lint config. Each file's header says how to run it. |
| `scripts/` | Docker scripts, and `bump-version.mjs`. |
| `docs/MAINTENANCE-PLAN.md` | The current plan: v22.9 to v22.12, step by step. |
| `docs/*-DESIGN.md`, `docs/DETAIL-PLAN.md` | The design of each feature and story chapter, with "As built" notes. |

## Notes: read the one for the files you change

The details and warnings that used to fill this file, release by release. Each is short, and none may be skipped.

| You change | Read |
| --- | --- |
| Drawing anywhere: `game.js`'s drawers, `gl-renderer.js`, meshes, instances, `textures.js`, lights, shadows, models, people | `docs/NOTES-RENDERER.md` (how drawing works, the `__pm` debug switches, and every renderer warning) |
| `world.js`, `interiors.js`, `physics.js`, `sim.js`, doors, the world's edge, the client/sim boundary | `docs/NOTES-WORLD.md` |
| The story and the kits: anything in `cartridges/` or `packages/kits/`, saves | `docs/NOTES-STORY.md` |
| Keys, the gamepad, touch, the phone HUD, fullscreen | `docs/NOTES-CONTROLS.md` |

## Checking a change

```
npm ci                          # once: ESLint and Playwright (root lockfile)
npm run check:quick             # lint, and every test but the 17 longest (each 30 s or more): before every push
npm run check                   # lint, then every test: engine, kits, cartridges, client
npm ci --prefix apps/client && npm run build && npm run smoke   # the built client in a browser
```

- The engine's and the story's tests (`npm run check:shared`) are heavy: about 3 minutes on a 16-core machine, about 7 to 10 on two to four cores, around 2 GB per test process. Do not run a browser beside them on a small machine. On a machine with 8 GB run them capped (`node --max-old-space-size=2600 --test --test-concurrency=2 …`). Never give an assert a lot, a building or a road itself: a failure prints it, and it leads to the whole city (4 GB).
- **Which, when** (owner, 2026-12-25): `check:quick` before a push. The full `check` is GitHub's on every pull request; here it runs for a major version (X.0), with the whole story recorded and all the camera shots. For a smaller release those two and the smoke test run here only when the change could affect them. A test that takes 30 s or more is marked `{ skip: process.env.PM_QUICK && 'long' }`.
- Every pull request runs `npm run check` and, as a second job, the build and the smoke test (`.github/workflows/check.yml`). The client tests mostly read `game.js` as text; only the smoke test fails when the game doesn't start.
- The smoke test uses Playwright's Chromium; `CHROME=/usr/bin/google-chrome` uses another. It runs without a GPU (SwiftShader, a 480 by 270 window at a tenth of its size).
- Anything that changes the picture needs a before-and-after comparison: `dev-tools/camera-shots.mjs` with `shots-diff.py`, or the picture checks (`ground-check.mjs`, `far-check.mjs`). Vehicle models are judged from `dev-tools/model-shots.mjs`, cars rolling and burning from `dev-tools/roll-shots.mjs`, aircraft from `dev-tools/aircraft-shots.mjs`, their cockpits and doors from `dev-tools/cockpit-shots.mjs`. A change that should not alter the picture stays within 0.1% of pixels. `dev-tools/world-sig.mjs <absolute root>` must print the same lines when the world shouldn't change.
- Headless Chrome without a GPU (SwiftShader) can only measure JavaScript time. Real frame times come from F3 on a machine with a GPU; `PM_GPU=1` makes the dev scripts use one.
- In a headless page, `__pm.sim.tick(1/30)` advances the game without drawing and `__pm.step(1/30)` draws a frame. `__pm.status` only updates inside `step`. Press page buttons with `element.click()` inside the page, and leave the page (`about:blank`) before closing a browser context if `pagehide` must run.

## Rules for a change

- **Branches:** work on a branch named for the release (`port-meridian-vX.Y-name`). Never push to `main`; the owner merges. Push only when asked.
- **Design first:** discuss a large feature's design before writing code. Renderer and model work gets a section in the design document first.
- **One release per change**, with a version bump:
  - `npm run bump -- X.Y` writes every version place (`GAME_VERSION`, `VERSION`, both `package.json` files and lockfiles, the image tags, the version test, README's title and tag row); `versions.test.mjs` fails if any two disagree. `GENERATOR_VERSION` is bumped by hand when it applies.
  - By hand: a `CHANGELOG.md` entry, and in `README.md` the top paragraph (only the newest release is there) and an upgrade note ("From X to Y"); the "State" section below; the notes file for what changed.
- **Every change is reported** with what changed, what was verified, upgrade notes and caveats. Say plainly what was not checked.
- **Release zips** are named `port-meridian-vX.Y-bare-docker.zip` with one top folder `port-meridian-vX.Y/`. They never contain `.env.docker`, `node_modules`, `dist`, `data`, music files, `apps/client/public/music/index.json` or `.git`.
- **No real brands and no copyrighted characters** in names, models or art.
- **Who imports whom** (v23.3, lint and `cartridge.test.mjs`): the engine imports no kit and no cartridge; a kit no cartridge; a cartridge nothing of `apps/client`. A new thing the engine asks of a cartridge goes in `docs/MAKING-A-CARTRIDGE.md` (its test fails otherwise).
- **Determinism:** nothing in `packages/engine`, or in the rules' half of a kit or cartridge, may depend on time, random numbers without the seed, or the order chunks are built in. The tests enforce this.

## State at v25.17

- Generator 52. No protocol any more (v22.9).
- The deployed site may run an older version than `main`; it only changes when its images are rebuilt.
- The story: chapter 1 (*Electricity*) and chapter 2 (*Data & Communications*) are done; chapter 3 (*Systems & Software*, lessons 3.1 v22.8, 3.2 v22.13, 3.3 v22.16) is done. Chapter 4 (*Hacking & Decking*, lessons 4.1 v22.18, 4.2 v22.19, 4.3 v22.20) is done. Chapter 5 (*Machines & Control*, `docs/CONTROL-DESIGN.md`, agreed) is done (lessons 5.1 v23.7, 5.2 v23.8, 5.3 v23.9); Chapter 6 (*Records & Proof*, `docs/RECORDS-DESIGN.md`, agreed), the last one, is done too (lessons 6.1 v24.10, 6.2 v24.11, 6.3 v24.12): **the story is finished**, and `kept-lit` is its open end. See `docs/NOTES-STORY.md`.
- The build is repeatable: `node:22-slim` and `npm ci` from the committed client lockfile; nginx `1.30-alpine` (v22.11).
- The maintenance cycle (v22.9 to v22.12) is done.
- **The engine and the story are separate** (`docs/CARTRIDGE-DESIGN.md`, v23.0 to v23.3, done). A change that should alter nothing in play is checked with `dev-tools/story-record.mjs`, `places-sig.mjs` and `page-record.mjs`.
- **The look belongs to the cartridge** (v24.0, `docs/LOOKS-AND-ROBBERS-DESIGN.md`, agreed): the engine's own is the gritty city, the neon is `cartridges/blackout/look.js`.
- **Cops & Robbers** (v24.1, v24.2, v24.6, the same document, done): the police are a kit, the crimes and the jobs the cartridge's. A change to the police is checked with `dev-tools/chase.mjs`, to the jobs with `dev-tools/jobs.mjs`.
- **Vehicles** (`docs/VEHICLES-DESIGN.md`): all seven have new models: the coupe (v24.3), the everyday three (v24.4), the bus and the trucks (v24.5), real insides (v24.7), and two or three bodies a type (v24.8: `BODIES` in `vehicle-shapes.js`, chosen by the engine's `bodyNumber`). All five releases of the design are built. The coupe runs well on the owner's RTX 3080 Ti; the Intel HD 4600 hasn't been measured.
- **Aircraft** (`docs/AIRCRAFT-DESIGN.md`): all four have models too (v24.9), drawn by `drawAircraft`, and cockpits, moving control surfaces and doors (v25.3).
- **The city's next level** (`docs/CITY-DESIGN.md`, agreed 2026-12-25): v25.0 Joins, v25.1 Over, v25.2 Tunnels, v25.4 Expressway, v25.5 The Stack, v25.6 Shapes (`packages/engine/src/shapes.js`) and v25.7 Facades are built: **the design is finished.**
- **People** (`docs/PEOPLE-DESIGN.md`, agreed 2026-12-26): v25.8 The Player (the owner likes the look), v25.9 Passers-by, v25.10 The Cast and v25.11 The Walk are built: **the design is finished** unless the owner wants the movement changed.
- **View distance** (v25.12, `apps/client/src/reach.js`): every near distance is multiplied by `VIEW` (1 or 2). Write a new one as `N*VIEW`; check a drawing change at both (`PM_REACH=far` for `camera-shots.mjs` and `perf.mjs`).
- **The horizon** (`docs/HORIZON-DESIGN.md`, agreed 2026-12-27, for FAR only): v25.13 Clear Air and v25.14 Full Streets (`wideStreets` in `sim.js`, `near-grid.js`) are built: **the design is finished.** The third release (detailed city to 1,320 m) isn't wanted: the owner can't see the 880 m line (2026-12-27).
- **Cars roll over, burn and explode** (v25.15, `docs/CAR-PHYSICS-DESIGN.md`, agreed 2026-12-27): the body is `packages/engine/src/car-body.js`, the fires `fire.js`, what they look and sound like `apps/client/src/blaze.js`. The owner hasn't judged the feel yet.
- **Pauses** (v25.16): what makes them and what not to bring back is in `docs/NOTES-WORLD.md`, "Pauses".
- **Next:** the owner (2026-12-27) likes long drives, the walk and Rollover, but finds cars a bit too ready to tip when sliding or turning over kerbs: ease that (the kerb rule in `stepBody`, `car-body.js`) in a release of its own.
