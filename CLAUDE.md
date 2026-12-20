# Port Meridian: project notes

Read this first. It says what the project is, where things are, how to check a change and the rules a change must follow. `CHANGELOG.md` has the history; `docs/` has the plans.

## What it is

A browser game in plain JavaScript: a procedurally generated open world (WebGL2) with a cyberpunk blackout story. The same seed always builds the same world, in the browser and on the server. There is no engine and no runtime library in the client; the server's one dependency is `ws`.

- Units: 1 world unit = 0.1 m.
- Versions live in `packages/shared/src/index.js`: `GAME_VERSION`, `PROTOCOL_VERSION` (client and server must match) and `GENERATOR_VERSION` (bump only when the generated world or the simulation changes).
- The story is built for solo play first. The multiplayer server still ships and its tests still run.

## Layout

| Path | What it holds |
| --- | --- |
| `packages/shared/src/` | World generator (`world.js`), simulation (`sim.js`), campaign and dialogue. Shared by client and server; must stay deterministic. |
| `apps/client/src/game.js` | The client: input, drawing code for everything, HUD. One very large file. |
| `apps/client/src/gl-renderer.js` | The WebGL2 renderer: shaders, retained meshes, instances, the finishing pass. |
| `apps/client/src/mesh.js`, `ground-chunks.js`, `far-instances.js`, `tree-instances.js`, `far-worker.js` | Packing recorded polygons into GPU meshes and instance tables. |
| `apps/client/src/gltf.js`, `vehicle-shapes.js`, `public/models/` | The model reader, the vehicle body profiles, and the generated vehicle models (`dev-tools/make-models.mjs` writes them; never edit a `.glb` by hand without updating `CREDITS.md`). |
| `apps/client/src/people.js`, `dev-tools/make-people.mjs` | People's poses and skeleton (shared by the built-in figures and the model files), and the generator of the people's skinned models (`person-a`, `person-b`, `player`, each with a far file; `people.json`). |
| `apps/client/src/textures.js` | The 35 procedural materials (256 by 256, with bump, gloss and crevice maps). Models use them by name. |
| `apps/server/src/` | Authoritative multiplayer server (rooms in worker threads, SQLite store). |
| `dev-tools/` | Review scripts: camera shots and their comparison, picture checks, CPU profile, story run-through, lint config. Each file's header says how to run it. |
| `docs/RENDERER-DESIGN.md` | The plan the GPU renderer work followed (v21.4 to v21.6). |
| `docs/DETAIL-PLAN.md` | The current plan: more detailed models, meshes and textures, release by release. |

## How drawing works

- Scene code describes polygons in world space. The vertex shader projects them; there is no CPU projection and no software renderer. WebGL2 is required.
- The static world (ground, roads, far towns, tree cards, buildings) is recorded once per chunk and kept on the GPU. Until a chunk is ready it is drawn the old way, so both ways must look the same.
- Seven road vehicles are drawn from loaded model files when near (v21.8; the box truck and tow truck since v21.10), with per-pixel light, steering front wheels and an opening driver's door (v21.9), and a simpler model of each beyond 40 m (`<type>-far.glb`); the built-in drawing remains for the far shape, aircraft and as the fallback.
- A model's material can name one of the game's own materials (`extras.pmTexture` in the file, `TEXCOORD_0` in tiles; v21.10): the truck's box is `metal`, the tow truck's deck `plate`. Model files carry no pictures.
- People are drawn from skinned model files (v21.28): `people.js` works out each person's pose from the formulas the built-in figures (`drawPed`, `drawHero`) use and turns it into 16 bone matrices; the model program with `SKIN` places the vertices. The built-in figures are the fallback and draw from the same pose.
- Street props, lamp posts, signals' poles and arms, lots' ground, fences, lot furniture and wrecks are kept on the GPU in props meshes per chunk (v21.29). Near trees, entrances, road signs, ramps, litter, clutter and what moves or faces the camera are still rebuilt polygon by polygon every frame.
- Debug switches on `window.__pm` turn each retained path off for comparison: `meshes`, `farInst`, `treeInst`, `bldMeshes`, `models`, `farModels`, `peopleModels`, `propMeshes`. Setting `deep` also rebuilds every building mesh. `__pm.meshCheck()` (v21.16) compares every building mesh on the GPU with a fresh pack, and checks its VAO's wiring; since v21.18 it also says whether the GPU copy or the recording differs (a checksum taken at upload) and details each wrong vertex. `__pm.objDebug` (v21.19) switches parts of the building-mesh shader (bits listed in game.js). `__pm.meshRewire()` and `__pm.meshReload()` (v21.20) redo every building mesh's VAO, or upload its buffers again. `__pm.meshAudit()` (v21.21) replays the shader's hiding per corner on the meshes drawn last frame; it copies the MESH_OBJ hide tests, so a change to them changes it too (`mesh-audit.test.mjs`).

## Checking a change

```
npm ci --prefix apps/server     # once: the server's ws dependency
npm run check                   # shared, client and server tests
```

- The shared tests are heavy: about 3 minutes on a 16-core machine, about 7 on two cores, around 2 GB per test process. Do not run a browser beside them on a small machine.
- Every pull request runs `npm run check` through `.github/workflows/check.yml`.
- Lint by hand with the command in the header of `dev-tools/eslint.config.mjs` (ESLint is not a dependency yet).
- Anything that changes the picture needs a before-and-after comparison: `dev-tools/camera-shots.mjs` with `shots-diff.py`, or the picture checks (`ground-check.mjs`, `far-check.mjs`). Vehicle models are judged from `dev-tools/model-shots.mjs`. A change that should not alter the picture stays within 0.1% of pixels.
- Headless Chrome without a GPU (SwiftShader) can only measure JavaScript time. Real frame times come from F3 on a machine with a GPU; `PM_GPU=1` makes the dev scripts use one.
- In a headless page, `__pm.sim.tick(1/30)` advances the game without drawing and `__pm.step(1/30)` draws a frame. `__pm.status` only updates inside `step`.

## Rules for a change

- **Branches:** work on a branch named for the release (`port-meridian-vX.Y-name`). Never push to `main`; the owner merges. Push only when asked.
- **Design first:** discuss a large feature's design before writing code. Renderer and model work gets a section in the design document first.
- **One release per change**, with a version bump. The checklist:
  - `GAME_VERSION` (and `PROTOCOL_VERSION` or `GENERATOR_VERSION` when they apply) in `packages/shared/src/index.js`;
  - the `VERSION` file;
  - `version` in the three `package.json` files (`0.X.Y`);
  - image tags in `.env.docker.example`, `scripts/build-docker.sh` and `scripts/run-docker.sh`;
  - the version assertion in `apps/client/tests/world-scale.test.mjs`;
  - a `CHANGELOG.md` entry, and in `README.md` the title, a top paragraph, the image tag and an upgrade note ("From X to Y").
- **Every change is reported** with what changed, what was verified, upgrade notes and caveats. Say plainly what was not checked.
- **Release zips** are named `port-meridian-vX.Y-bare-docker.zip` with one top folder `port-meridian-vX.Y/`. They never contain `.env.docker`, `node_modules`, `dist`, `data`, music files, `apps/client/public/music/index.json`, `apps/client/package-lock.json` or `.git`.
- **No real brands and no copyrighted characters** in names, models or art.
- **Determinism:** nothing in `packages/shared` may depend on time, random numbers without the seed, or the order chunks are built in. The shared tests enforce this.

## State at v21.35

- Protocol 46, generator 35.
- The deployed site may run an older version than `main`; it only changes when its images are rebuilt.
- Story so far: the blackout start, restore-power missions, the relay puzzle, Harold and the Society of Watt (v21.2). Lessons and turn-based combat are on hold behind the detail work.
- The seven generated vehicles are lofted, modern bodies (v21.9); their look is tuned in the `LOFT` table and `loftBody` in `dev-tools/make-models.mjs` (the trucks' cabs through `cabLoft`, their box and deck in `boxTruck` and `towTruck`), and judged from `dev-tools/model-shots.mjs`.
- The pickup has an open bed in `liner` and every vehicle shaped mirrors (v21.11).
- Seats follow the models' roofs, not the profile's: `seat` in a profile (`vehicle-shapes.js`) lowers them or reclines them (v21.12), and `cars.test.mjs` checks every model's roof against the headrests and the tallest driver's head. A model change that lowers a roof must pass it.
- Untextured and textured model parts are drawn with two programs (`MDP`, `MDT`): one shared program cost 15 ms a frame on an Intel HD 4600 (v21.11). Keep the untextured one free of the texture branch.
- The ground's materials get a fine-grain detail layer within 25 m (`uDetL`, `dAsphalt`, `dStone`, `dGrass`; v21.13). A new ground material needs a detail layer in the `setGroundLayers` call.
- Near walls have real windows on their lowest floors within `DEEP_R` (70 m) of the building (`deepWall`, `OBJ_DEEP`; v21.14). Their positions come from the facade textures' cells: a change to a facade texture's window layout must change `DEEP` in game.js too (`facade-depth.test.mjs` checks). Their GPU cost downtown on the HD 4600 (about 7.6 ms) is not understood yet.
- A building mesh's one-sided polygons (awnings, rake boards) decide their side once per polygon from `aSide`, the plane's offset packed with each vertex (v21.15). A vertex the MESH_OBJ shader hides goes behind the camera, so anything the shader decides per vertex must come out the same at every corner of a polygon, or the polygon is drawn as a sheet out to the middle of the screen (`one-sided.test.mjs`). Since v21.22 the pixel shader also drops any triangle with a hidden corner (`OBJ_CUT`): an RTX 3080 Ti split triangles even from identical inputs. Keep both.
- Near walls between the windows (v21.23): the shader draws brick courses (true size), siding lips and fine grain (`dStone`, `dWood`, `dMetal`, within 25 m) only where `WALL` in textures.js says a facade texture is plain wall. A change to a facade texture's windows, sills, lintels, trim or shutters must change `WALL` too (`wall-detail.test.mjs` checks). The brick texture holds only the wall's tone; the courses come from the shader. Switches: `__pm.wallDetail` (grain), `__pm.wallJoints` (courses, for timing).
- Facade windows and wall height (v21.24): where a wall's top cuts a row of windows, the wall above it is plain (`windowLine` in textures.js, used by the near split and the far shader; the `facade*Plain` layers). A change to a facade texture's rows changes it through `WALL` (`facade-line.test.mjs`). Towers have an entrance porch (`towerEntrance`).
- Doors (v21.25): a building's doors are worked out from it, never listed (`doorsOf`, `doorAtPoint`, `doorInside` in world.js). A row of shop units has an inside per door, seeded by the door's place (`interiorFor(b, door)`, keyed `id:side:unit`); a single business with several doors has one inside with a doorway for each (`exits`, `doorExit` in interiors.js, `outDoors` the doors outside — `doors` is the inside's own; `settleExits` slides one that lands somewhere unreachable). The client draws shopfront units from `shopUnits`, so drawn doors and ways in agree. Who is behind which door is worked out from the place a player is kept (sent as before), the same way on client and server. A one-door building's inside must stay as it was (`doors.test.mjs`). Entrance steps and porches are solid: `entranceParts` in world.js, which `drawEntrance` and `towerEntrance` draw from; change an entrance's shape there.
- Local lights (v21.26): lit lamps, the headlights of driven vehicles, flashing light bars and rooms' ceiling lamps light what is near them. `gatherLights` in game.js lists them; `buildLights` (local-lights.js) picks the 64 nearest and a 30-by-30 grid of 8 m cells (120 m round the camera since v21.27; the sizes live in local-lights.js and the renderer imports them) naming up to 4 per cell; the shader adds them to the night light (`Lt`) in every near program (`NOLOCAL` on the far ones). Strengths are in `LL`. Lamps and their ground pools follow the grid (`gridK`). Switches: `__pm.localLights`, `__pm.lightGrid`. Each town's night glow is its large buildings' light (`glowColour` in far-data.js, worked out by the far worker; `lightToneOf` moved there, and far-data.js keeps its own copies of `hash3` and the shader's `TONES`, which `far.test.mjs` holds equal).
- Sun shadows (v21.27): a 2048 shadow map, 150 m square on the ground 45 m ahead (`shadowSetup` in game.js, `shadowPass` in gl-renderer.js). The pass uses the picture's own vertex shaders with `SHADOW`, which swaps only the projection (`shClip`, oblique: slid along `shadowDir` onto the ground, height as depth), so the building meshes' hide tests and `OBJ_CUT` hold in it too; a change to a vertex shader's end must keep `shClip` last (`sun-shadows.test.mjs`). Buildings (glass included) and trees are kept in one depth texture, redrawn when needed; vehicles and the frame's polygons are drawn on a copy each frame. Shadowed pixels darken exactly as the flat shadows do (`drawBuildingShadows`' strength and colour), which fade out inside the map. Off at night and indoors. Switches: `__pm.sunShadows`, `__pm.shadowMap`.
- People (v21.28): every person is a skinned body from `public/models/` (`people.json`): two bodies (`person-a`, `person-b`) with outfit parts (`top`, `hoodie`, `coat`; `skirt`, `dress`; four hairs and `hood_up`; `umbrella`) and the player's own figure (`player`), each with a far file from 36 m. What a person wears comes from their seed (`outfitOf` in game.js); colours come per person through slots (`people.js SLOTS`, materials `slot_<name>`). Poses are worked out in code in `people.js` (`pedPose`, `heroPose`, from v17.5's formulas) and both the built-in figures and the bones use them: change a pose there. A file must be built in the rig's rest pose (`restJoints`), and `people.test.mjs` holds every bone to the pose's joints and a seated head under the height the vehicle roofs were checked against. Regenerate with `node dev-tools/make-people.mjs`; review with `dev-tools/people-shots.mjs`. Switch: `__pm.peopleModels`.
- Props meshes (v21.29): `propFrame` in game.js decides each frame which chunks are drawn from their meshes (`propKept(it)`), and every drawer it covers skips what a kept chunk holds; keep that skip when changing a drawer. An object is recorded at a distance inside each step its drawer distinguishes (`recProp` with the drawer's edges and cut, e.g. `LAMP_EDGES`): a new distance test in a drawer needs its edge added, or the kept copy shows the wrong detail there. Recording is camera-free (`camFree`; `localBox`, `tiltBox` and `worldBox` then draw every face), so a part that turns to the camera or changes by itself must stay per frame (`LIVE_ITEM`, `drawSignal`'s 'live' part). Knocked props and lots with a fence down are hidden by centre (`propHide`, 32 nearest; past that their chunk is drawn the old way). The lots' ground is drawn with the ground, including the true-depth pass. Switch: `__pm.propMeshes`; `__pm.propGPU` for counts.
- Knocked signals (v21.30): `drawProp`'s `signal` draws the standing shape from the city's style (`p._st`), the mast arm from `signalMast` (shared with `signalOverhead`); change a signal's shape in both drawings.
- Per-pixel light for the world (v21.31): a shaded polygon whose points carry `p.N` (a unit direction per corner) is lit per pixel: `prismW` from 6 sides (caps stay flat), `ellipsoidW` and terrain corners (`terrainN`, from the heights round the corner, so shared corners agree). Such a polygon must be given exactly `shadeN` of its face, with no factor (its colour goes up unlit). Kept meshes mark a smooth corner with normal `w` = -1 (`packMesh`); the per-frame vertex is 40 bytes with the same normal at 36. The pixel shader builds the light and surface detail on `Ns` (the smooth direction, or the face) and keeps `Nf`, the true face, for the shadow map's tests. Flat shapes are lit as before. Switch: `__pm.pixelLight`.
- Harold's scene (v21.32): the clock starts at 21:30 (`CLOCK_START`) and stands while the campaign has no `powered` flag (`clockHeld`; the T key is refused), so the blackout is night until the power-on; the story may explain the endless night later. The power-on fires on the pause node (`n8b`), not the radio line. While Harold runs up or talks (`harold.mode`, sent as the actor's `m`), traffic within 60 m stops (`sceneHalts`), and on foot the client blocks movement and uses a scene camera (`sceneOn`, `sceneCamPose`: 17 m out away from Harold, 10 m while talking).
- Lessons 1 and 2 (v21.33, `docs/LESSONS-DESIGN.md`): Harold's scene ends with an address; Electrons (Farad, Ohm) wait at their doors (`meet` in a mission; the scene's actor is `actor`, with modes run, wait, talk, leave) and Harold calls between lessons (`call`; a dialogue with `radio: true`). The places come from `lessonSites()` in `packages/shared/src/lessons.js`, worked out once from the spawn town (derived, never listed; the client draws the substation, cabinets and cable markers from it). The panels' answers come in the console message's `rot` and only the sim checks them (`lessonSolve`). A finished lesson locks a feeder (`done.lock`, `campaign.locked`): it stays live after the lease. Street names live in lessons.js now. A dialogue line may name `{farad}` or `{ohm}` (filled by `nodeView`'s `fill`).
- Gamepad (v21.34, `docs/GAMEPAD-DESIGN.md`): the layout is in `apps/client/src/gamepad.js` (GTA V's where the game has the function; `PLAY` per context, `padDrive`, `QUICK`, `REACH`); `pollGamepad` in game.js does the actions. A new key in `pressKey` needs a pad route in `REACH` and a real way there (a `PLAY` button, the journal's QUICK page, or a panel), or `gamepad.test.mjs` fails. Panels take the D-pad or stick, A and B. Hints that name keys use `kbonly`/`padonly` spans or `padText`, switched by the last device (`lastInput`, `body.padprompts`).
- Phones (v21.35, `docs/MOBILE-DESIGN.md`): any touch device gets `body.mobile` (not by width). The status, radio and chat panels move into the left drawer at start (`setupTouch`), so their ids still work; the stick and buttons come from `touch.js` (`TOUCH_SETS` by `touchContext`, `DRAWER_ACTIONS`), rebuilt in `updateTouchHUD` when the context or USE caption changes. A new touch action must stay reachable (`touch.test.mjs`). With a pad (`body.padprompts`) the touch controls hide.
- Next: v22.0, turn-based combat and lessons 3 to 5 (`lessons-done` is the open stub).
