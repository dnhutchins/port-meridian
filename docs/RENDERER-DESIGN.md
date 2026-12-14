# Renderer design: keep the static world on the GPU

Status: **approved 2026-12-12; step 1 (the ground) is built in v21.4, step 2 (far towns) in v21.5, step 3 (trees and buildings) in v21.6.** What comes next is in `docs/DETAIL-PLAN.md`. Measured on v21.3 plus the near-plane fix (`73ff828`).

## The problem

Every frame, the client walks the visible world and writes every triangle again, although roads, ground and buildings haven't changed. v21.3 moved the projection to the GPU; the rebuilding is what's left.

CPU per frame, graphics calls excluded (`perf.mjs`, one run, software-GPU sandbox; parts are ms spent in that path and everything it calls):

| | Downtown, standing | Driving | Flying low |
|---|---|---|---|
| Drawing the world (`render`) | 25.3 | 18.2 | 29.2 |
| Roads | 4.6 | 3.8 | under 1 |
| Terrain, near and far | 1.0 | 1.2 | 4.1 |
| Building shadows on the ground | 1.6 | 0.9 | small |
| Far towns | 1.5 | 0.7 | 12.2 |
| Trees | 5.2 | 1.4 | 3.9 |
| Near buildings | 4.4 | 1.5 | small |

These are ceilings on what each step can save, not forecasts: culling and draw calls still cost something.

## The approach

Static things are built once into GPU buffers, in square chunks, and drawn each frame with a few calls. Moving things (cars, people, effects, knocked props) keep today's per-frame path. Both use the same fragment shader, so they look the same side by side.

**1. Chunks.** 1400 units (140 m), a multiple of the 280-unit terrain cell. A chunk is culled as a whole, has a near and a far version, and is freed when its area unloads. Positions are stored relative to the chunk's corner and the camera offset is sent per chunk, so there's no jitter far from the start. Vertices are indexed and about 36 bytes.

**2. Building chunks without hitches.** Chunks are built from the existing recorder (`recDraw`), a few milliseconds a frame, nearest first. Until one is ready the current path draws that area, so there are never holes. Streaming a unit in or out marks the chunks it touches for rebuilding.

**3. Lighting in the shader.** Today sun shading is baked into each colour, and recordings are redone as the sun moves (up to 120 a frame). Chunks store the surface normal instead, and the vertex shader applies the same formula (`AMB + DIF·max(0, n·sun)`). Time of day then costs nothing.

**4. Blackout and light wave.** The wave is already per pixel, so it works on chunks unchanged. What is lit at night becomes a per-vertex marker (never, at night, with the grid) read against one value sent per frame. Power changes stop forcing a re-record, which removes the known hitch when the wave starts.

**5. Depth offset, per pixel.** Road markings stay on top of the road through a small depth offset worked out per vertex. That breaks for polygons passing under the camera, and the CPU trim that repairs it can't be applied to geometry that stays on the GPU. Near chunks will use a shader variant that works the offset out for each pixel (`gl_FragDepth`); further out the cheaper per-vertex version is accurate enough.

   *Tested:* with the CPU trim switched off and the offset per pixel everywhere, markings ran unbroken to the camera in the street shots I looked at. It also fixes an older flaw: at some spots v21.2 and v21.3 cut the nearest markings short, and this doesn't. 56 shots were compared; the largest change (1.6%) is that correction. The cost is that the GPU can't reject hidden pixels early for those chunks, hence near ones only.

**6. Fades.** The screen-door ranges that cross-fade detail become values per chunk, or are worked out in the vertex shader from each object's centre, with the same distances as now.

**7. Lost graphics context.** Nothing handles this today. With geometry living on the GPU it has to: on restore, textures, programs and chunks are rebuilt.

## Steps

Each step is a release that can ship alone. The old path stays behind a debug switch (`__pm.meshes = false`) for one release, for direct comparison.

**Step 1 (v21.4): the ground.** Chunks, shader lighting, per-pixel offset and context recovery, then terrain and roads. Within 880 m of downtown that's 10,738 road pieces: 235,000 triangles at full detail, 22,000 at the furthest level, with full detail only needed for the nearest few hundred pieces. Estimated at about 20 MB there even at full detail throughout. Up to about 5 ms saved downtown and driving. It goes first because it proves every hard part.

**Step 2 (v21.5): far towns.** One box drawn thousands of times with per-building data (position, size, style, tone, colours). Port Meridian's core is 6,934 blocks and 5,995 lamps, roughly half a megabyte. The size and distance tests move to the vertex shader. Far terrain and far streets come along. The biggest win when flying: up to about 12 ms for the towns alone.

   *Built (v21.5):* four shapes (box, house with its ridge either way, round tank; a setback tower is two boxes), one call per shape per 4 km tile of a record, and the CPU only works out how many of each tile's blocks (kept largest first) are big enough to send. Street lamps are instances too. Far terrain is meshes in blocks of 16×16 of each ring's cells, far highways in 11.2 km blocks and a record's streets one mesh per tile, all cut to their ring per pixel; ground meshes gained an inner cut and a screen-door range per draw for this. `__pm.farInst = false` draws all of it the old way.

**Step 3 (v21.6): trees and near buildings.** Trees as instances of a few dozen shapes, with today's distance versions kept. Near buildings join the chunks (about 144 triangles each, up to double once faces are no longer dropped by camera side). Up to about 9 ms downtown. The most work, because the building code decides a lot by camera position and needs a camera-free mode.

   *Built (v21.6):* tree cards (the mid and far versions and their shadows) are instances of five shapes from one table that the CPU drawing shares, packed per 1.6 km tile, about 1.5 ms of a frame at most; 3D trees near the camera stay on the CPU. Buildings are recorded camera-free into meshes per 1.4 km chunk (keyed by the building's centre): a far-detail mesh within the drawing distance and a near-detail one within 1.8 km, freed past 2.8 and 2.6 km. Each holds the day and the lit version (night polygons only where they differ) and the vertex shader picks the version, the near/far detail and the screen-door fade per vertex from the building's centre and a tag. Faces the camera-side code used to drop are now kept (cornice undersides, the far walls) and the depth test hides them; the few that would show from behind carry a facing (gable rake boards), an awning's top and underside carry their plane's normal (two bytes) and show only from their own side, and a building the camera is over, inside or within 2.4 m of (under its awnings and cornices) is drawn the old way, hidden in its mesh by centre. Models, decks, turbines and piers stay on the CPU, as do entrances, tags, shop extras, roof signs and tower beacons. Downtown the objects pass went from 15.4 to 6.6 ms; triangles sent rise 8–57% because the meshes carry vertices the shader hides. `__pm.treeInst = false` and `__pm.bldMeshes = false` draw them the old way. Mesh normals are four signed bytes: the 10-bit packed format of v21.4–v21.5 is read wrongly by at least one real driver (VirtualBox's 3D), which SwiftShader never showed, so checks now also run on a GPU where one is available (`PM_GPU=1`).

**Later, if measurements say so:** building shadows, lots and fences, street furniture; instanced cars and people.

## Step 4 (proposed for v21.8): loaded models

Status: **proposed 2026-12-14, not yet approved.** Nothing here is built.

### What changed since the plan

`docs/DETAIL-PLAN.md` put "vehicles as instanced models" in v21.8 and the first model file in v21.11. Two facts argue for swapping that around.

- **Vehicles are cheap today.** In the CPU profile of v21.6 (standing downtown and driving through the metro), vehicle drawing does not reach the profile's list, which ends at about 1 ms a frame. Moving the built-in cars to the GPU would save well under 1 ms.
- **Converting the built-in cars is the risky part.** Their drawing code decides what to draw by where the camera is (14 tests of the camera's side). Recording them camera-free is the same job that made buildings the hardest step, and it would be done for models that files are about to replace.

So the proposal: leave the built-in vehicle drawing exactly as it is, as the fallback, and build the model path for loaded files straight away. v21.8 becomes "the first model file". The per-pixel light planned for v21.10 is no longer a precondition, because the model path has its own shader that lights per pixel from the start.

### The file

Binary glTF 2.0 (`.glb`), read by a small reader written for the game (`apps/client/src/gltf.js`), no library.

- Read: meshes (position, normal, first UV set, indices), the node tree with its transforms, materials (base colour and texture, metal and roughness factors, emissive colour), textures embedded as PNG or JPEG.
- Not read at first: skins and animation (people come later), morph targets, compressed geometry (Draco, meshopt), extensions. A file that needs one of these is refused with a clear message and the built-in drawing is used.
- On load, glTF's metres with Y up become the game's 0.1 m units with x forward, y right and z up.

A manifest, `apps/client/public/models/index.json`, says which file serves which vehicle type and how: scale, which way the model faces, the names of its wheel nodes, and which materials are paint, head lamps, tail lamps and glass. The model is scaled so its length matches the type's length, so the collision box still fits. `CREDITS.md` beside it names each file's source and licence.

### Drawing

A new shader program for models, beside the existing ones.

- **Vertex:** position, normal (four signed bytes), UV and colour: 24 bytes. A model is uploaded once and rebuilt after a graphics reset.
- **Placement:** per draw, the vehicle's position relative to the camera (subtracted in double precision on the CPU, as now) and its three body axes from `vehAxes`, the same frame the built-in drawing uses. Wheels add their spin and steer.
- **One draw per part per vehicle, with uniforms**, not buffer instancing. A busy street is some tens of vehicles of five parts each, a few hundred draws. Instancing by buffer can follow if F3 says the draws cost too much.
- **Light:** per pixel from the interpolated normal, with the same sun and ambient terms as `shadeN`, the same fog, night level and glow pass, and the same depth output, so the finishing pass (contact shading, edges, smoothing) treats a model like everything else.
- **Materials:** paint takes the vehicle's own colour (darkened by dents, as now). Head and tail lamps glow at night on driven vehicles. Glass uses the existing glass look. Everything else is its base colour times its texture.
- **Textures:** one ordinary texture per model, separate from the 25-layer material array. A model that only uses colours needs none.

### What stays on the built-in drawing

- Any vehicle type without a file, any file that fails to load, and every vehicle until its file has arrived.
- The simple far shape of every vehicle. A loaded model is drawn only inside the near range.
- Vehicle ground shadows (from the type's box, as now) and headlight pools.
- Aircraft.

`__pm.models = false` turns loaded models off for comparison.

### Known gaps in the first version

- No driver or cabin interior inside a loaded model. Glass is tinted instead.
- Doors do not open on a loaded model.
- A wreck is only darker paint.

### Also in the release

- A viewer page (`apps/client/viewer.html`) that turns one model under day, dusk and night light with the game's own renderer, and a dev script that shoots it.
- A generated test model (`dev-tools/make-test-glb.mjs` writes a plain box car with four wheel nodes) so the reader and the drawing can be tested without art. The client tests read it.

### How it is checked

- With no model files present, fixed camera shots stay within 0.1% of v21.7. That proves the new path costs nothing when unused.
- The reader's tests: the generated model round-trips; a truncated file, a wrong version and an unsupported feature are each refused.
- With the test model assigned to one vehicle type: it sits on its wheels, turns and pitches with the vehicle, takes paint colours, and its lamps follow the v21.7 rule.
- CPU profile before and after. Frame time on a real GPU from F3.
- The first real car is judged by eye, in the viewer and on the street.

### Risks

- **Style.** One loaded car among built-in cars and flat-shaded buildings may look out of place. The viewer and one street shot settle that before more files are added.
- **Fit.** A model's shape will not match the type's collision box exactly. Scaling by length keeps bumpers right; width and height can be off.
- **Draw calls.** A few hundred extra draws are fine on a desktop GPU and unmeasured on a weak one.
- **Licence.** Every file needs a licence that allows shipping it, recorded in `CREDITS.md`. No real brands or recognisable real designs.

### Needed before building

1. Agreement to swap the order: the first model file in v21.8, and the built-in cars left as they are.
2. A first car as a `.glb` file. The sandbox this was planned in cannot download files, so the file has to be attached or committed.
3. A size budget. Proposed: 300 KB per vehicle, 3 MB for the whole set.

## How each step is checked

- **Picture:** `camera-shots.mjs` before and after, limit 0.1% of pixels. Anything above is looked at and either fixed or listed in the changelog as intended. Step 1 adds shots at dawn and dusk, during the light wave, and while moving.
- **Speed:** `perf.mjs` three times per build on a quiet machine, plus your F3 readings. A step that isn't faster on your machine doesn't ship.
- **World:** `world-sig.mjs` must be identical. Client only: protocol 45 and generator 34 stay.
- **Memory:** chunk buffers shown in F3 and checked over a long drive, so freed areas really are freed.

## Risks

- **No real GPU here.** The sandbox renders in software, where vertex work runs on the CPU, so results here may look flat or worse. Your F3 readings decide.
- **Roads change as neighbours load.** Junctions are linked across units, so a chunk can go stale after it's built. Step 1 has to find every such case; a missed one shows as a wrong kerb or marking.
- **Draw order.** See-through ground layers depend on the order they're drawn. Static ones will go first, then moving ones; overlaps need checking by eye.
- **Detail switches per chunk, not per piece,** so some detail will carry on slightly further than now. A small intended difference.

## Decisions made

1. **Order:** ground first.
2. **The markings change:** accepted. Markings near the camera may differ from v21.2 where it cut them short.
