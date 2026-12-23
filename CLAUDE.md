# Port Meridian: project notes

Read this first. It says what the project is, where things are, how to check a change and the rules a change must follow. `CHANGELOG.md` has the history; `docs/` has the plans and the notes below.

## What it is

A browser game in plain JavaScript: a procedurally generated open world (WebGL2) with a cyberpunk blackout story. The same seed always builds the same world. There is no engine and no runtime library. It is solo only (since v22.9): the browser tab runs the whole world, and there is no game server.

- Units: 1 world unit = 0.1 m.
- Versions live in `packages/shared/src/index.js`: `GAME_VERSION` and `GENERATOR_VERSION` (bump only when the generated world or the simulation changes).
- Multiplayer was removed in v22.9 (the last multiplayer code is the tag `multiplayer-final`, at v22.8).

## Layout

| Path | What it holds |
| --- | --- |
| `packages/shared/src/` | World generator (`world.js`), the engine's simulation (`sim.js`), the story's half of it (`blackout.js`, the cartridge) and its places in the world (`blackout-places.js`), campaign and dialogue, the lessons' puzzles. The client runs them; they must stay deterministic. |
| `apps/client/src/game.js` | The engine's client: input, the world's drawing code, and the wiring of the modules below. Still one very large file. It asks its `cart` at each joint and names no story. |
| `apps/client/src/cartridge.js`, `cartridge-places.js` | Which cartridge is in: the only files of the engine that name one (v23.2). |
| `apps/client/src/blackout-client.js`, `blackout-hud.js`, `blackout-saves.js`, `conversation.js` | The story's half of the client: its joints and looks, its words, its saves, and conversations (a kit from v23.3). |
| `apps/client/src/panels/`, `packages/shared/src/consoles.js` | The lesson panels, one module each, with their host; and the sim's row for each. How to add one: `docs/NOTES-STORY.md`. |
| `apps/client/src/big-map.js`, `hud.js`, `journal.js`, `touch-hud.js`; the story's `fight-sites.js`, `fight-view.js` | Split from `game.js` (v22.12): each is made by a function given the shared object `game`. None imports `game.js`. |
| `packages/shared/src/underlay.js`, `apps/client/src/underlay-view.js` | Chapter 4's space inside the network (v22.18): its shape, walking, watchers and the chapter's three puzzles; and its picture. |
| `apps/client/src/gl-renderer.js` | The WebGL2 renderer: shaders, retained meshes, instances, the finishing pass. |
| `apps/client/src/mesh.js`, `ground-chunks.js`, `far-instances.js`, `tree-instances.js`, `far-worker.js` | Packing recorded polygons into GPU meshes and instance tables. |
| `apps/client/src/gltf.js`, `vehicle-shapes.js`, `public/models/` | The model reader, the vehicle body profiles, and the generated vehicle models (`dev-tools/make-models.mjs` writes them; never edit a `.glb` by hand without updating `CREDITS.md`). |
| `apps/client/src/people.js`, `dev-tools/make-people.mjs` | People's poses and skeleton, and the generator of the people's skinned models. |
| `apps/client/src/textures.js` | The 35 procedural materials (256 by 256, with bump, gloss and crevice maps). Models use them by name. |
| `apps/client/src/terminal.js`, `foot-camera.js`, `scene-camera.js`, `saves.js`, `gamepad.js`, `touch.js`, `combat-ui.js` | Client logic with no DOM, each driven by its own test. |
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
| The story: `blackout.js`, `campaign.js`, `dialogue.js`, `lessons.js`, `combat.js`, `systems.js`, lesson panels, the terminal, saves | `docs/NOTES-STORY.md` |
| Keys, the gamepad, touch, the phone HUD, fullscreen | `docs/NOTES-CONTROLS.md` |

## Checking a change

```
npm ci                          # once: ESLint and Playwright (root lockfile)
npm run check                   # lint, then the shared and client tests
npm ci --prefix apps/client && npm run build && npm run smoke   # the built client in a browser
```

- The shared tests are heavy: about 3 minutes on a 16-core machine, about 7 to 10 on two to four cores, around 2 GB per test process. Do not run a browser beside them on a small machine. One test ("more than the spawn town is loaded" in `lessons.test.mjs`) can fail under that load: rerun before blaming a change.
- Every pull request runs `npm run check` and, as a second job, the build and the smoke test (`.github/workflows/check.yml`). The client tests mostly read `game.js` as text; only the smoke test fails when the game doesn't start.
- The smoke test uses Playwright's Chromium; `CHROME=/usr/bin/google-chrome` uses another. It runs without a GPU (SwiftShader, a 480 by 270 window at a tenth of its size).
- Anything that changes the picture needs a before-and-after comparison: `dev-tools/camera-shots.mjs` with `shots-diff.py`, or the picture checks (`ground-check.mjs`, `far-check.mjs`). Vehicle models are judged from `dev-tools/model-shots.mjs`. A change that should not alter the picture stays within 0.1% of pixels. `dev-tools/world-sig.mjs <absolute root>` must print the same lines when the world shouldn't change.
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
- **Determinism:** nothing in `packages/shared` may depend on time, random numbers without the seed, or the order chunks are built in. The shared tests enforce this.

## State at v23.2

- Generator 40. No protocol any more (v22.9).
- The deployed site may run an older version than `main`; it only changes when its images are rebuilt.
- The story: chapter 1 (*Electricity*) and chapter 2 (*Data & Communications*) are done; chapter 3 (*Systems & Software*, lessons 3.1 v22.8, 3.2 v22.13, 3.3 v22.16) is done. Chapter 4 (*Hacking & Decking*, lessons 4.1 v22.18, 4.2 v22.19, 4.3 v22.20) is done; `out-there` (ANNEX on the map, its door shut) is the open stub. See `docs/NOTES-STORY.md`.
- The build is repeatable: `node:22-slim` and `npm ci` from the committed client lockfile; nginx `1.30-alpine` (v22.11).
- The maintenance cycle (v22.9 to v22.12) is done.
- **The engine and the story are being separated** (`docs/CARTRIDGE-DESIGN.md`, agreed 2026-12-22): v23.0 the simulation (done), v23.1 the world (done), v23.2 the client (done), v23.3 the swap (next), the kits and free roam. Each release must play exactly like the one before: `dev-tools/story-record.mjs`, `places-sig.mjs`, `page-record.mjs`.
- **After that:** chapter 5 isn't designed. It needs a design document and the owner's agreement first.
