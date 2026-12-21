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

## Step 4 (v21.8, v21.9): loaded models

Status: **built in v21.8; the models were redesigned and gained steering, an opening door and a simpler model for distant vehicles in v21.9.** The order was swapped against `docs/DETAIL-PLAN.md` as first written: the first model files came before, and in place of, moving the built-in cars to the GPU.

### Why the order changed

- **Vehicles were cheap in the profiled scenes.** Standing downtown and driving through the metro on v21.6, vehicle drawing did not reach the profile's list, which ends at about 1 ms a frame.
- **Converting the built-in cars was the risky part.** Their drawing code decides what to draw by where the camera is (14 tests of the camera's side). Recording them camera-free is the job that made buildings the hardest step, and it would have been done for models that files replace.

So the built-in vehicle drawing is left exactly as it was, as the fallback, and loaded files have their own path.

### Where the models come from

They are generated: `dev-tools/make-models.mjs` builds each vehicle from the same body profiles the built-in drawing uses (`apps/client/src/vehicle-shapes.js`) and writes binary glTF files into `apps/client/public/models/`, with an `index.json` naming one file per vehicle type and a `CREDITS.md`. The game only reads the files, so a hand-made `.glb` that follows the naming below drops in. A client test fails when the files and the generator disagree.

**v21.9: lofted bodies.** The first generated models were the built-in designs again, extruded profiles with rectangular windows. They are now lofted: every station along the length gets a cross-section through nine control points (floor, sill, widest point, shoulder, glass base, roof rail, roof), blended between a bonnet shape and a glasshouse shape by how far the roofline stands above the belt line, with a spline through the points. The profile still gives the proportions, so the collision box and the driver's seat fit. What that gives:

- a continuous curved body with a crowned bonnet and roof, sides that lean in, and domed ends;
- side glass as one band under the roof rail, so windows follow the roofline and pillars rake with the screens;
- wheel arches cut into the flank (vertices inside an arch move to its edge), with a dark liner behind;
- lamps that wrap the corners onto the end faces, grilles, plates, tail pipes, sills, shut lines, handles;
- alloy or steel wheels with a brake disc behind the spokes;
- the driver's door as its own part.

The per-type choices (how much the ends narrow, wheel style, door count, the bus's row of windows) are the `LOFT` table in the generator.

### The file

Binary glTF 2.0 (`.glb`), read by `apps/client/src/gltf.js`, no library.

- Read: meshes (position, normal, vertex colour, indices), the node tree with its transforms, and each material's base colour, alpha and emissive colour.
- Not read yet: textures (noted; the base colour is used), skins and animation.
- Refused with a reason, falling back to the built-in drawing: a file that requires an extension (compressed geometry and the like), morph targets, sparse accessors.
- On load, glTF's metres with Y up and the front along +Z become the game's vehicle frame: 0.1 m units, x forward, y right, z up. The model is scaled so that the length in `index.json` matches the type's length.

Names the game looks for:

| Name | Meaning |
| --- | --- |
| node `wheel_<axle>_<l or r>` | Keeps its own origin, the wheel's centre, and is spun there. The highest-numbered axle is the front one and steers. |
| node `door_driver` | Keeps its own origin, the hinge at its front edge, and swings about the vertical there. |
| any other node | Baked into the body. |
| material `paint`, `shade` | Takes the vehicle's colour (darkened by dents). `shade` is the same, darker, for arches and shut lines. |
| material `hub` | Takes the vehicle's wheel style. |
| material `glass` | The glass look; see-through when the cabin is drawn behind it. |
| material `lamp_head`, `lamp_tail` | Glow at night on a driven vehicle (the v21.7 rule). |
| material `sign` | Glows at night (the bus's destination sign). |
| material `chrome` | The metal look. |
| anything else | Its own colour. A see-through material counts as glass. |

### Drawing

- One more shader program: its own vertex shader (`MODEL_VS`) and the scene's fragment shader compiled with `MODEL`, which takes the interpolated normal in place of the triangle's own and applies the sun and ambient terms per pixel. Fog, night, reflections, highlights and the finishing pass are shared, so a model sits in the picture like everything else.
- A vertex is 20 bytes: position, normal (four signed bytes), colour. A model is uploaded once and again after a graphics reset.
- Each primitive of each vehicle is one draw with uniforms: its origin relative to the camera (subtracted in double precision on the CPU), its three axes from `vehAxes`, a colour, a glow level and a material. That is about 15 draws a vehicle, more than the five first estimated.
- Wheels roll with the distance travelled, and the front pair turn with the vehicle's steering (half a radian at full lock).
- The driver's door swings with the same angle the built-in drawing uses when someone gets in or out. `__pm.door = 1` holds every door open for review shots.
- Up close (the built-in drawing's own distance test) the glass turns see-through and the built-in cabin and driver are drawn inside the model. `index.json` says how that cabin is fitted to a model whose body narrows: its width, how far its ends are drawn in, and whether the rear bench is drawn.

### Distant vehicles: a simpler model (v21.9)

Measured on a real GPU (Intel HD 4600, 1600×900, the starting car park): the v21.8 models made a frame about 9 ms faster than the built-in drawing, but the v21.9 bodies send 840,000 triangles there against 272,000 and gave all of that back (124 ms with models, 124 without, against 116 for v21.8). The JavaScript saving stayed; the GPU paid for the triangles. Most of them are on vehicles too far away for a shut line, a handle or a spoke to cover a pixel.

So each vehicle gets a second file from the same generator, built from the same body at lower detail:

- the loft gets about a quarter of the stations along the length and one row per control point instead of three, and the wheel arches four steps instead of twelve;
- no shut lines, handles, aerial, tail pipes or grille bars; the plate, lamps, glass, sills and mirrors stay, since they still read at a distance;
- 10-sided wheels with a plain hub disc in place of the alloy or steel wheel; their nodes keep the same names and centres, so they still roll and steer;
- no separate door: the door only opens close up, where the full model is drawn.

That is about 1,200 triangles a vehicle (1,800 for the bus) against 7,500 to 9,000. `index.json` names it per vehicle with the distance it takes over from, in metres (`"far": { "file": "compact-far.glb", "from": 40 }`). The game draws the full model when the vehicle is nearer than that, and always when the built-in cabin is drawn inside it (the see-through glass needs the full body), so the switch happens beyond the cabin's own distance for a vehicle in use. Past 105 m the built-in far shape takes over as before. `__pm.farModels = false` draws the full model at every distance for comparison. A missing far file just means the full model everywhere.

A switch by distance can pop. It is placed where a vehicle is about 150 pixels long at 1600×900, and both models share the silhouette, colours and lamps; the shots below are the check.

### What stays on the built-in drawing

- The box truck and the tow truck. The truck's load box is corrugated metal, which needs textures.
- Any file that fails to load, and every vehicle until its file has arrived.
- The simple far shape of every vehicle, ground shadows, headlight pools, aircraft.

`__pm.models = false` turns loaded models off for comparison, and F3 shows how many are loaded and drawn.

### Known gaps

- Only the driver's door opens. The rear bench is not drawn inside the lofted cars.
- A wreck is only darker paint.
- The pickup's bed is a flat cover, not an open bed.
- No viewer page. `dev-tools/model-shots.mjs` shoots each model from four sides by day, at night, and beside the built-in drawing.

### Measured

Real GPU (Intel HD 4600, 1600×900, frame time with a pixel read back each frame, middle of four runs), the starting car park: v21.8 models 116 ms against 125 with the built-in drawing; v21.9 with full detail at every distance 122 ms (849,000 triangles), with the far models 119 ms (469,000 triangles). Looking along the parked rows: v21.8 112 ms, v21.9 full detail 114 ms, with far models 108 ms. Many cars stand within 40 m of the starting spot, so there the far models take back about half of what the new bodies cost.

Sandbox, no GPU, at the starting car park with about a hundred vehicles in view. v21.8: drawing objects took 17 to 20 ms a frame with the built-in vehicles and about 10 ms with the models (1,564 model draws), while triangles sent rose from 126,000 to 271,000. v21.9: about 7 ms against 16 ms, with 2,556 model draws and about 840,000 triangles; a model is now 7,500 to 9,000 triangles and about 240 KB. Frame time on a real GPU is not measured, and the triangle count is where a weak GPU would feel it.

## Step 5 (v21.10, v21.11): textures on models, the two trucks, the pickup's bed

Status: **agreed 2026-12-14 (decisions at the end of this section); v21.10 and v21.11 are built (see "As built").** It is the next row of `docs/DETAIL-PLAN.md` ("Textures and trucks"). v21.10: textures on models, the box truck and the tow truck. v21.11: the pickup's open bed and shaped mirrors.

### What it adds

1. **Textures on models.** A model's surfaces can carry one of the game's own procedural materials (the 256×256 layers in `textures.js`: `metal`, `planks`, `concrete` …), with the same colour, bump, gloss and crevice maps the world uses.
2. **The box truck and the tow truck as models,** the last two road vehicles still on the built-in drawing. Both have far models.
3. **The pickup's open bed and shaped mirrors** on every car.

### Textures: the game's materials, named in the file

A model asks for a material of the game's library by name; it does not carry pictures.

- **In the file:** a glTF material may carry `"extras": { "pmTexture": "metal" }`, and its primitives a `TEXCOORD_0`, in tiles (1.0 = one 256-texel tile). `extras` is glTF's own place for application data, so other viewers still open the file and show the base colour.
- **Reader:** reads `TEXCOORD_0` and the name. An unknown name, or a textured material without coordinates, is noted and drawn untextured, as today.
- **Vertex:** 20 → 24 bytes, the coordinates as two half floats (enough for ±2048 tiles at 1/1024 of a tile). Untextured models carry zeros.
- **Drawing:** `MODEL_VS` passes the coordinates; the layer and the textured mode go in the primitive's uniforms. The fragment shader already has the textured path (colour times texture, bump from the material map with a tangent frame made from screen derivatives around the normal), and a model's normal is already the one it bends, so the shader gains no new branch. The far model drops textures: at 40 m a rib is under a pixel.

Why not pictures in the file (`baseColorTexture` images):

| | Game materials by name (proposed) | Pictures in the file |
| --- | --- | --- |
| Bytes | none; the layers already exist | a 256 PNG with bump and gloss ≈ 150 KB a material, per model |
| Look | the same corrugated metal as the world's containers and roofs, bump and gloss included | colour only, unless normal and roughness maps are read too |
| Code | the reader and one uniform | image decode, a texture per model, mipmaps, and a second sampler in the shader |
| Hand-made models | must use the game's names | any file works |

Pictures can come later, as their own step, when a hand-made model needs them. The reader keeps noting them meanwhile.

### The box truck

The built-in truck is a short cab with a raised roof and a tall corrugated box. As a model:

- the cab lofted like the cars, with a flat windscreen, a deeper grille and bumper, steps under the door, a roof fairing;
- the box as its own shape: corrugated `metal` on the sides and roof with ribs that run vertically, corner posts and a top rail, a roll-up door at the back with slats (`metal`, ribs across), a rear bumper bar, marker lamps along the top edge;
- a chassis rail and fuel tank between the axles, mud flaps, dual rear wheels on the two rear axles (two tyres side by side on one node, so they roll as one);
- the driver's door opens as on the cars; the built-in cabin is fitted inside the cab as on the cars.

About 8,000 to 10,000 triangles near, about 1,500 far.

### The tow truck

- The same cab family, a shorter body.
- The deck in diamond-plate metal. That is a new procedural material (`plate`), raised lozenges on steel, made in `textures.js` beside `metal`. The world can use it too (ramps, loading bays).
- The headboard, the boom from deck to tail with its cable and hook, the toolboxes under the deck.
- The light bar across the cab roof. The built-in drawing flashes it amber while the truck is on a call; the model needs the same, so a new material kind `beacon` is added: the game sets its glow each frame (on, off or flashing) as it does lamps. Without the kind the bar is drawn unlit.

### The pickup's bed and the mirrors

- **Open bed:** the flat cover becomes a bed: floor, inner walls with the wheel-arch humps, a tailgate with its own shut line and handle, a bed liner in a dark, rough material (a second new procedural material, `liner`, or `metal` darkened; the first is better looking, the second is free).
- **Mirrors:** the boxes on every car become a housing on a short arm, lofted from four sections, with the glass face toward the back. About 80 triangles each against 24.

### Costs and how they are checked

- Triangles: the trucks are rare in traffic, so their count matters less than the cars'. Mirrors add about 100 triangles a car, the pickup's bed about 600.
- Draws: textured primitives are separate draws (a primitive is one material). The truck gains two or three.
- Checks, as before: the generator test (files match), reader tests (coordinates and names read; unknown names and missing coordinates fall back), model sheets from `model-shots.mjs` for the truck and tow truck (they are found near the start by type, like the cars), GPU frame time at the car park and on a road with trucks, the far models against the full ones at the switch distance.

### Decisions (2026-12-14)

1. Textures come from the game's library, named in the file. Pictures in the file wait for a hand-made model that needs them.
2. Two releases: v21.10 textures and the two trucks; v21.11 the pickup's open bed and shaped mirrors.
3. The bed liner is a new procedural material, `liner`.
4. v21.10 branches from `main`, which has v21.9.

### As built (v21.10)

As proposed, with these differences and details:

- **Reader:** also refuses a primitive whose attributes have different counts (glTF requires them equal); a bad coordinate accessor in the generator showed it was needed. Pictures in a file are still noted, now as "pictures in the file are not read".
- **Generator:** a polygon in a textured material must carry coordinates or the generator stops. The far files leave out both the coordinates and the names. The five car files are byte for byte as in v21.9.
- **The cabs** are lofted on their own (`cabLoft`): the profile's cab points and front axle, rescaled to the cab's length, then moved back into place. The cab has no tail lamps, plate or rear valance (they would sit in the middle of the truck).
- **The box truck:** the box's floor is at 1.1 m, clear of the wheels (the built-in box sits on the frame and the tyres run into it). Corrugated `metal` sides, front and roof, a roll-up door with sixteen slats to 1.6 m, aluminium posts and rails (a new plain material, `rail`), red marker lamps at the rear top corners only, a round fuel tank, a battery box, mud flaps, a cab step and a roof fairing in the cab's colour. Dual rear tyres: two tyres on one node. 8,982 triangles and 290 KB near, 1,522 and 80 KB far.
- **The tow truck:** the deck and the toolboxes in `plate`, a dark fascia, the headboard as posts, bars and a mesh panel, the turret, boom, ram, cable, hook and wheel lift, the light bar. The light bar is two materials, `beacon_l` and `beacon_r` (kind `beacon`); the game lights both on a call or at night and brightens one half at a time, as the built-in bar. 6,724 triangles and 215 KB near, 1,240 and 67 KB far.
- **`dev-tools/model-shots.mjs`:** a type with none near the start is shot on a parked car that stands in for it (its type changed in the page only, and changed back before the timing). Neither truck is parked near the start of the review seed.
- All seven vehicles' files come to 2.1 MB.

### As built (v21.11)

- **The open bed:** over the bed the body has no top. From the top of the flank: a rim in the body colour, inner walls and a floor at 0.75 m (as the built-in drawing's) in `liner`, the cab's back as the front wall, the tailgate's inside and its top, and humps over the rear wheels 4.5 units in from the walls. The floor's ribs run along the bed (its texture's u is across it). The tail of a bed is not rounded or domed, so the tailgate is flat; its outside has a shut line at the floor, where it hinges, and a handle under its top. The far model has the bed without humps, shut line or handle.
- **`liner`:** a fine, rough grain, soft blotches, flat-topped ribs every 15 cm (eight to a 1.2 m tile), gloss 0.10 to 0.16. 27 materials.
- **Mirrors:** a car's is a housing in the body colour on a short dark arm, lofted from four rounded sections outward (8 points each), the outer end capped, the glass on its back face. The bus's and the trucks' are tall dark mirrors on two tubular arms. The glass is a new material, `mirror` (metallic, so the reader makes it shiny `metal`; never `glass`, which turns see-through when the cabin is drawn inside). The far models keep a plain box. The width check in the tests allows the trucks' mirrors (about 0.35 m a side).
- **The v21.10 slowdown, fixed:** with the texture mode from a uniform for every model, the driver kept the pixel shader's texture branch for every model pixel: frames at the starting car park on the HD 4600 went from 119.8 ms (v21.9) to 135.2 ms with the same triangles and draws. Half floats and the wider vertex were ruled out (coordinate attribute off: 134.9 ms; 32-bit coordinates: 135.6 ms); v21.9's constant varyings alone gave 119.3 ms. The model shader is now compiled twice, `MODEL` (mode a constant 0) and `MODEL_TEX`, and textured primitives (never translucent) are drawn in a second pass. A test holds both programs and the two passes.

- **Sizes:** the pickup is 7,693 triangles near (8,161 in v21.10: the cover it loses is bigger than the bed) and 1,218 far; the cars gain about 100 each for their mirrors (compact 8,253, sport 7,873, van 7,624, bus 9,094, box truck 9,010, tow truck 6,752).
- **Measured** (Intel HD 4600, 1600×900, the starting car park, player's view, middle frame time over two rounds): v21.9 121.2 ms, v21.11 120.2 ms, with 478,000 triangles against 470,000. The built-in drawing: 122.6 and 123.0 ms.
### Headroom (v21.12)

The cabin and its driver are still placed from the side profile (`cabinOf`), at a seat 10.6 below the profile's roof. The lofted roofs are rounded across and lower over the driver, who sits off-centre, so in the compact, the sport and the pickup the headrests and a tall driver's head came through by up to 1.5 units. A profile's `seat` entry now lowers the seat (`drop`: compact 1, pickup 1.8), thins the cushion (`cushion`: sport 0.9, from 1.4) or reclines the seat back and the driver's upper body about the hip (`recline`: sport 0.42 rad, the wheel 1.7 nearer and 0.4 lower). The vehicles' shapes did not change. `cars.test.mjs` measures the model roof straight above each front headrest and the tallest driver's head, as the game places them, and wants 0.1 clear.

## Step 6: depth and sharper textures on near buildings and ground

Status: **agreed 2026-12-14 (decisions below); v21.13, v21.14 and v21.23 built: the step is done.** The next row of `docs/DETAIL-PLAN.md` after v21.11.

### Where it stands (v21.12)

- All 27 materials are 256 by 256 in one texture array (colour, and bump, gloss and crevice), with mipmaps and 8x anisotropic filtering. Building them takes 1.3 s at start-up on the main thread (i5-4590).
- **Walls:** one facade tile is four 4.3 m bays by four floors, about 17 by 12 m: 15 texels a metre across and 22 up. A ground-floor window is about 20 texels wide. The windows, sills, lintels and frames are painted in the texture; the bump map gives them shading but no depth, so close up and at an angle a wall reads as a flat picture.
- **Ground:** asphalt repeats every 6 m (43 texels a metre); paving and grass are similar. At the player's feet one texel covers several pixels and the ground goes soft.
- Retained building meshes are recorded once per chunk; everything near also has to look the same drawn the old way until its chunk is ready.

### Proposal

**A. Sharper ground (first release).** The ground's pixel shader samples its material a second time at four times the frequency and blends the two by distance: full detail at the camera, gone by about 25 m. It adds one texture read for near ground pixels and no memory or start-up time. The grain at your feet becomes about 170 texels a metre; from a distance nothing changes. Applies to asphalt, paving, concrete, grass and gravel; markings, kerbs and decals keep their own drawing.

**B. Depth on near facades (second release).** Walls of buildings within about 150 m get their windows as geometry where the texture now paints them: the glass set back 15 to 25 cm, reveals on four sides, a projecting sill, and the frame and glazing bars as thin raised strips. The windows' positions come from the same bay and floor layout the texture uses (`bayFit`, the floor heights), so the painted windows of the far facade line up with them and the change at the distance goes unnoticed. Between the windows the wall is drawn with its own material at true scale (brick about 6 to 7 cm courses, render, cladding), sharp up close. Shopfronts already have depth and stay as they are. The near version is recorded with the building's chunk mesh as a second, near-only part, so nothing is rebuilt per frame.

### Alternatives considered

- **512 by 512 materials** instead of A: four times the memory (about 75 MB on the GPU with mipmaps) and about 5 s of start-up unless the build moves to a worker; it doubles sharpness everywhere, where detail sampling gives four times at the feet and costs nothing far off.
- **Parallax or relief mapping** instead of B: the window depth faked in the facade's pixel shader from the bump map. Few triangles, but the cost is per pixel on every facade on screen, the weak point of this machine's GPU (v21.11: one unused branch cost 15 ms), and the depth falls apart at corners and grazing angles.

### Costs and how they are checked

- A: frame time on the HD 4600 at a street view before and after (the read-back method); camera shots: the far ground within 0.1% of pixels, the near ground judged from a before-and-after sheet.
- B: triangles. A window is about 30 triangles; a ten-floor block with 24 bays a floor is about 15,000. Within 150 m downtown that could be 0.5 to 1 million more triangles: B must measure it first and, if needed, keep the geometry to the lower floors or a shorter distance. Frame time on the HD 4600; camera shots; the far facade unchanged.
- Both keep the old drawing behind a `__pm` switch for comparison.

### Decisions (2026-12-14)

1. This step comes next; the two open rows of the plan's table (props and building extras on the GPU, per-pixel light for the world) wait.
2. Ground: detail sampling (A).
3. Facades: real window geometry (B), its triangle cost measured first.
4. Two releases: v21.13 the sharper ground, v21.14 the facades.

### As built (v21.13)

- **Detail layers, not the material itself:** the first try drew each ground material over itself at four times the frequency. Its larger features (the asphalt's blotches and crack lines) came out in miniature, a crackle rather than grain. Three detail layers were added instead, fine grain only with a mean of 1: `dAsphalt` (packed stones of 2 to 8 mm in a darker binder, raised in the bump map), `dStone` (pores and speckle: paving, concrete, tiles, rock, gravel) and `dGrass` (fine blade streaks). 30 materials; about 1 MB more on the GPU; 0.11 s more at start-up (1.16 to 1.27 s on the i5-4590). Their mean is made exactly 1 when they are built (`unit`), so the shader multiplies by them as they are: a first version divided by their mean read from the smallest mipmap, a third texture read that cost about 0.5 ms a frame.
- **The shader:** in the ground layers' branch, `uDetL[layer]` names the detail layer (-1 for none). The detail is sampled at four times the frequency, turned 53 degrees and offset from the layer; its colour multiplies the layer's, mixed in at 0.55, and its bump is added at 0.7. Full at the camera, it fades from 7 to 25 m, and beyond that the two reads are skipped. Retained ground chunks and the old drawing share the shader, so they match.
- **Switches:** `__pm.groundDetail`; the detail setting at zero also turns it off.
- **Checked:** the far view changes 0.03% of pixels. The near ground is 1 to 3% darker on average (the added bump turns its surface a little from the light); its colours are unchanged.
- **Measured** (Intel HD 4600, 1600×900, middle frame time over two rounds, off against on): the car park at eye height 117.6 against 119.9 ms, a garden lawn 97.5 against 100.1 ms, the player's view at the start 118.8 against 122.1 ms. About 2.5 ms, 2 to 3% of a frame, for the near ground's pixels.

### v21.14: the budget, measured, and how to build it

Measured 2026-12-14 (seed `harbor-falcon-42`), buildings within 150 m:

| Where | Buildings | Windows, all floors | Triangles at 30 a window | Lowest three floors |
| --- | --- | --- | --- | --- |
| The start | 15 | 2,048 | about 59,000 | about 44,000 |
| Downtown, at the tallest tower | 53 | 32,696 (20,612 of them tower curtain wall) | about 675,000 | about 223,000 |

A street-level frame is 120,000 to 480,000 triangles today. Every window downtown would more than double it, and the near meshes would take about ten times as long to record.

A recess needs a hole: the painted wall would otherwise stand in front of glass set back behind it. Three ways:

- **A. Cut walls, recorded:** within 150 m `facadeSection` draws each floor's wall as piers and spandrels around the windows, and each window as reveals, set-back glass, sill and frame. It goes into the near chunk meshes like everything else there, and the old drawing gets it for free. The cost is triangles and recording time, so it is limited to the lowest three floors (and a tower's lowest two); above them the painted windows stay. About 44,000 triangles at the start, 223,000 downtown.
- **B. Instances, with the shader cutting the holes:** each window is an instance of one of four small window meshes (sash, house, shed band, curtain-wall cell), drawn for walls within about 80 m; the wall's pixel shader drops its own pixels inside a window's rectangle (from the facade layout, as the far facade already works it out) at the same distance. All floors, little memory, quick to build. But a shader that can drop pixels stops the GPU from skipping hidden pixels early for every building it draws (a known weakness of this machine's GPU), and the two distance tests must agree to the pixel. Riskier; it has to be prototyped and timed before it can be judged.
- **C. As A on every floor:** about 675,000 triangles downtown; ruled out unless A's cost turns out small.

Recommended: **A**, the lowest three floors, timed on the HD 4600; if it costs little, a later release can go higher or try B.

Decided 2026-12-14: **A**, the lowest three floors (a tower's lowest two) within 150 m, painted windows above; the change between them is acceptable if the frames and sills keep the painted ones' outline and colour.

### As built (v21.14)

- **`deepWall`** (game.js, beside `facadeSection`) draws the lowest floors of a near wall: strips under and over the openings and piers between them, all with the facade texture at its own coordinates; each opening's four reveals (plain, the wall's colour a shade darker); the window set back (brick 22 cm, house 16, shed 15) with the facade texture over the same rectangle, so the painted window (curtains, bars, its light at night) becomes the glass; and a sill standing out 6 to 8 cm with the painted sill's texels. Positions come from the texture's cells (64 texels a bay, 64 a floor, bays fitted by `bayFit`), and `facade-depth.test.mjs` holds the openings to the textures' own constants. A tower's curtain wall stays flush; mullion fins (12 cm) and a spandrel ledge (6 cm) stand out from it. An opening too near the wall's chamfered end stays painted. Faces across the wall or level take their depth into their texture coordinates.
- **A closer ring than planned:** at 150 m the depth cost 11 ms a frame downtown. It is now shown only within `DEEP_R` (70 m) of the building's centre. A building mesh records both the depth (`OBJ_NEAR|OBJ_DEEP`) and the flat painted wall of the same floors (`OBJ_FAR|OBJ_DEEP`), and the vertex shader shows one or the other by distance; drawn the old way, the same distance picks one. `OBJ_DEEP` is bit 128 of the tag's first byte, above the facing bits.
- **Switches:** `__pm.deep` (the chunks record again); `__pm.bldTodo` counts the chunk meshes still to record.
- **Measured** (Intel HD 4600, GPU clock pinned at 1000 MHz, on and off alternated five times a page, two pages, the middle of the paired differences): a downtown street by the tallest tower about 7.6 ms at 1600×900 (6.4 at 800×450), about 1 ms at the start. Triangles in the meshes: downtown 127,000 to 221,000 (about 22,000 of them shown, within the ring), the start 470,000 to 490,000. Recording the near meshes takes twice as many frames (downtown 54 to 100 at 3 ms each).
- **Not understood:** the cost hardly changes with resolution and carrying the depth hidden costs nothing (about 0.6 ms, within the noise); the reveals and sills carry most of it (without them 1.8 ms), and their texture coordinates are not the cause. Shipped as it is (decided 2026-12-14: insignificant on a current GPU); to look into if it matters on a real client.
- **Not done:** the wall between the windows keeps the facade texture's resolution (15 texels a metre); lit windows at night on the set-back glass were not seen (the city was dark in the shots).

### What step 6 still owes (reviewed 2026-12-16)

The kites (v21.15 to v21.22) interrupted this step. Checked against the proposal and the decisions:

- **Ground (A): done.** Every material the proposal named has its detail layer (asphalt, concrete, paving, tiles, rock, grass, gravel).
- **Window openings (B): done** on the lowest floors within `DEEP_R`, as decided.
- **Frames and glazing bars as raised strips: dropped.** The decision kept them painted on the set-back glass ("the frames and sills keep the painted ones' outline and colour"); only towers got fins. Recorded here so it isn't mistaken for a gap.
- **The wall between the windows at true scale: not done.** The proposal said "between the windows the wall is drawn with its own material at true scale … sharp up close"; v21.14 kept the facade texture (15 texels a metre across, 22 up). Close to a wall, brick, siding and render are as soft as the ground was before v21.13. Proposed below as v21.23.
- **Lit windows at night on the set-back glass: never looked at.** Checked in v21.23's night shots.
- **The 7.6 ms downtown cost: still not understood.** Decided 2026-12-14 to ship it; left alone unless your F3 says it matters.

### Proposal (v21.23): detail on near walls

The same method as the ground in v21.13, which worked: fine grain from a detail layer, drawn over the wall within 25 m and multiplied in with a mean of 1, so the wall's colour and its far look stay as they are.

- **Only on the wall, never the windows.** Grain on the glass, frames, sills or lintels would read as dirt. The far facade's shader already knows every style's window and frame rectangles in the texture's coordinates (`gl4`, `fr4` in mode 4). The near facade (mode 3) uses the same rectangles, moved into a shared function, as a mask: no new texture channel, and the far and near masks agree by construction. Sills and lintels are added to the brick and house masks.
- **Which grain:** brick and render get `dStone` (pores and speckle on each brick face; the painted mortar courses stay as they are), house siding a new `dWood` (fine grain along the boards), the industrial sheds' corrugated metal a new `dMetal` (fine pitting and streaks), tower spandrels `dStone`. Tower glass gets none. Two new layers, 32 materials; about 0.1 s more at start-up.
- **Sharper joints (an option, priced separately):** the brick's mortar lines and the siding's board lips are regular in the texture (3-texel courses, 8-texel stretchers, 4-texel boards), so the shader can draw them from the coordinates with edges a pixel wide instead of 2 texels of blur. It makes a wall crisp at 2 m, where the grain alone doesn't. It costs arithmetic, not texture reads; to be timed as its own switch.
- **Both ways of drawing:** retained building meshes and the old drawing share the shader, so they match. `deepWall`'s strips and piers carry the facade texture's coordinates already.
- **Off for comparison:** `__pm.wallDetail`; the detail setting at zero turns it off too, as for the ground.

### Costs and how they are checked (v21.23)

- One or two more texture reads for wall pixels within 25 m, and the mask's arithmetic. The ground's cost was about 2.5 ms on the HD 4600 when it filled the view; walls fill less of a street view. Measured as v21.14 was (GPU clock pinned, on and off alternated): the start, a downtown street, and standing 2 m from a brick wall.
- Camera shots: the far view within 0.1% of pixels; near walls judged from a before-and-after sheet (brick, siding, render, shed, tower base), day and night. The night shots also cover the lit windows on the set-back glass.
- Your F3 on the RTX 3080 Ti before it merges.

### Decisions (2026-12-16)

1. Sharper joints go into v21.23 with the grain.
2. The bricks are fixed: true-size courses (about 7.5 cm, with stretchers about 22.5 cm). A texel is 4.5 cm up, so the texture can't hold them; the shader draws the courses, the joints and each brick's shade from the coordinates, and the texture keeps only the wall's tone, grime and streaks, with the old mean so the change from near to far stays unseen.

### As built (v21.23)

- **The mask** is `WALL` in textures.js (rectangles per facade texture: the brick windows with their sills and lintels, the house's window and frame, shutters by the texture's own hash, the tower's mullions and spandrel, the shed's band), not the far facade's `gl4`/`fr4`; `wall-detail.test.mjs` checks the rectangles against each texture's gloss.
- **Bricks:** per decision 2, the shader draws 37 courses a floor above the 2-texel band (7.6 cm), 19 stretchers a bay (22.6 cm), running bond, per-brick shade from `hi3` with a mean of 1, joints box-filtered (`pulse`) with bevel normals. The texture's wall is its old effective mean, the old joints' darkening included, so near and far match.
- **Siding:** only the dark line under each lip is drawn; a flat height lost the boards' relief, so it stays in the texture.
- **Grain:** `dStone`, `dWood`, `dMetal` at 0.45 colour and 0.3 bump (0.6 drew a rope-like streak on tower fins in raking sun; a mild one remains), fading from 7 to 25 m.
- **Measured** (HD 4600, pinned 1000 MHz, paired): grain nothing measurable; joints 1.7 ms with a brick wall filling the view, 0.6 ms downtown. A first comparison of v21.22 with v21.23 across two pages suggested 6.6 ms; it was drift between pages, which is why the joints got their own switch (`__pm.wallJoints`).
- **Camera shots:** 9 of 56 above 0.1% (largest 0.82%, a close brick wall); brick at 50 to 100 m shows faint course specks; one far block about 2% darker. Night: within 0.1%; the set-back glass's lit windows look right.

## Fixes from play (v21.24, v21.25)

Noted 2026-12-16 from play and placed before step 7 (decision 3 there). v21.24 is client only; v21.25 (one interior per entrance) changes the generated world (below, from "v21.25: where it stands").

### v21.24: where it stands

- **Towers have no door.** Every tower can be entered (an `office` inside, the door at `entranceOf(b)` in world.js), and the opening mission can lead to one, since it picks a downtown office. But `drawBuilding` skips `drawEntrance` for towers (`b.kind!=='tower'`, a rule older than interiors, v20.0), so you walk into the glass. Seed `harbor-falcon-42`, 6 km around the start: 48 towers, all enterable, none with a door.
- **Half windows under the eaves.** A building is `max(42, levels × 29)` high (world.js), but the facade texture repeats every 2.9 m floor. A one-storey building is 4.2 m, about 1.45 floors, so its wall shows the bottom half of a second row of windows, cut off by the roof. Same seed and area: of 921 buildings with a brick or siding facade, 141 one-storey blocks, 93 one-storey houses and about 50 more with other heights (2-storey blocks at 7.5 or 7.8 m, one-storey ones at 4.5 to 5.3 m) end inside a row of windows: about 30%. The far facade (mode 4) draws the same cut row, so a fix must cover both.

### v21.24: proposal

**A. A tower entrance.** `drawEntrance` gets a tower branch, at the same spot the game lets you in:
- a glazed porch standing about 1.6 m out from the curtain wall, about 4.6 m wide and 3.4 m tall, in a dark metal frame, with a pair of glass doors (lit from inside at night like the other blocks' doors) and glass sides;
- a flat canopy over it, about 6 m wide and 2.4 m deep, with a light under it at night;
- the usual steps where the ground falls away.
Standing out from the wall, it covers the mullion fins behind it (the door often falls on a fin, between two 4.3 m bays). It is drawn per frame within 90 m, like every other entrance. Garages stay without one (no inside).

**B. No windows in a cut row.** Where a wall's top falls inside a row of windows (its frame, sill or lintel), the wall above the bottom of that row's frame is plain wall:
- **Near (mode 3):** `facadeSection` splits that wall at the line and draws the strip above it with a *plain* version of the same facade texture: made by the same function with the windows, frames, sills, lintels and shutters left out, so the tone, grime, siding and bricks match across the line. Three new layers (brick, house, shed), 35 materials, about 1.4 MB and 0.1 s more at start-up. In `WALL`'s mask a plain layer is all wall, so the grain and joints of v21.23 carry on into it. Recorded meshes and the old drawing share `facadeSection`, so both get it; `deepWall` only cuts whole floors, so it is unaffected.
- **Far (mode 4):** the far shader drops the windows above the same line. It knows the box's height (the instance's size, and the CPU path's polygons), and the line goes to it in `vMat.x`, unused in mode 4.
- **One rule in one place:** a function in textures.js gives the line for a wall's height and style from the textures' own rows (`WALL` and the row constants); the far shader gets the same numbers from it, and a test holds the near split, the far line and the textures together.
- **Not chosen:** stretching the floors to fit the wall (as `bayFit` does across) would make a one-storey building's windows 45% taller and its bricks 11 cm; a smaller attic window in the strip is possible later.

### v21.24: costs and how it is checked

- Tower entrances: a few dozen polygons each, per frame, within 90 m; CPU profile downtown before and after.
- Strips: one more quad on about 30% of near walls; the far shader one comparison.
- Camera shots: this one changes the picture on purpose, wherever a one-storey building or a tower's door is in view. Shots of a one-storey house, a one-storey block and a tower's door (near and at the handover to far, day and night), before and after; everything else within 0.1%.
- Tests: the line function against the textures (plain layers have no windows; the line falls in no frame); towers get an entrance.
- Your F3 before merging, as usual.

### v21.24: decisions (2026-12-16)

1. The strip above the line is plain wall.
2. Towers get the glazed porch with a canopy.

### As built (v21.24)

- **Tower porch** (`towerEntrance` in game.js, from `drawEntrance`): as proposed. The glass is a light grey-blue; at night it is lit warm. Towers are no longer skipped by `drawEntrance`; garages still are.
- **The line** sits 4 texels (18 cm) under the cut row (`LINE_GAP`), not at its sill: at the sill, texture filtering at the seam drew the sill's light texels as faint dashes along the line.
- **Plain layers:** `facadeBrickPlain`, `facadeHousePlain`, `facadeIndustrialPlain`, the same functions with `plain` set; `uFacP` tells the shader, which treats them as all wall (the v21.23 grain and joints carry on). The ground's layers stay below 31, as `uDetL` and the mask need.
- **Far:** the instanced far boxes work the line out in the vertex shader (`windowLine`, built from the same `ROWS` and `FLOOR`) and pass it in `vEx.x`; the polygon path splits the wall and marks the strip as material 5.
- **Known:** on brick, the rain streak under a cut row's sill ends at the line. The F3 reading on the RTX 3080 Ti (2026-12-16, downtown, v21.23): 60 fps at the screen's rate, the GPU wait 0.3 ms.

### v21.25: where it stands

Status: **agreed 2026-12-16 (decisions at the end of this section).** Counts are for seed `harbor-falcon-42`, 6 km around the start (`census25.mjs`, kept outside the repo).

- **One inside per building.** `interiorFor(b)` keys the inside by the building's id. The sim keeps `P.inside = {id, b, I}`, the protocol sends the id (a float64), and `doorPost(b)` puts you back out at `entranceOf(b)`, the middle of the front wall.
- **Shop walls draw many doors.** `shopfront` in game.js splits a shop wall into 1 to 8 units (`b.units` for terrace fills, otherwise about one every 6.4 to 8.4 m by hash), each with its own glazed door. `doorAt` lets you in anywhere along the **front** wall (`shopDoor`). Every one of those doors opens on the same inside, and you come out at the middle of the wall, not at the door you used.
- **Side shop doors are drawn but shut.** Downtown and uptown shops can have shopfronts on other walls too (`shopSides`); `shopDoor` only looks at the front wall, so those doors cannot be used.
- **How many:** of 1,077 buildings with an inside, 242 (22%) draw 2 to 10 doors: 177 shops (`boutique`), 64 stores (strip malls, big stores, malls) and 1 civic building. 77 have shopfronts on more than one wall.
- **Missions:** the only console inside a building is the relay's utility closet, in an office (`relaySite`). Offices are not shops, so it has one door; on this seed it is a downtown block without shopfronts. The campaign target carries `buildingId` only.
- **Parked cars overlap.** 13 pairs in surface car parks, none in parking decks. All are pickups, vans and sports cars in two rows parked back to back: `addParking` makes 5 m deep bays (`SD=50`), and a pickup is 5.4 m long, a van 5.6 m, so they reach into the bay behind. Pairs at exactly 5 m apart, nose to tail.

### v21.25: proposal

**A. The door makes the inside (as v20.0 meant: "the world seed and the building's place decide the rooms").** There is no list of doors. A door is worked out where you stand, from the same numbers that draw it, and its inside comes from the door itself:
- **Which door:** `doorAt(x, y)` finds the building as now, then the door on that wall nearest the point: for a shopfront wall, the unit under the point (its count and width from the same hash `shopfront` uses, moved to world.js as `shopUnit(b, side, along)` and called by both); for any other building, `entranceOf(b)`. Drawing and entering share the one function, so a drawn door is always a way in.
- **What is inside:** the seed is the door's own place in the world (`hash3(round(door.x), round(door.y), seed)`), its size is the unit's width and the building's depth behind it (at most 16 m), and its kind follows the unit (a store row's unit a small `store` with a till, a shop row's a `boutique`, by the unit's hash, as its sign is). Nothing is stored ahead: any door anywhere, in any town the world streams in, gives the same inside every time, on the server and on every client.
- **One business stays whole, with all its doors.** A big store, a mall or the city hall (the single businesses that draw more than one door) is one inside, and every door drawn outside is a doorway inside, at the same place: a front-wall door at the same fraction along the front wall, a side-wall door at the same fraction along the side wall. You can come in by one and go out by another. Its seed stays the building's, as now.
- **You leave by the door you go out of.** A shop unit has one; in a building with several, each doorway inside leads out of its own door outside (`doorPost(b, door)`).
- **Side shop doors open,** as units like the front ones.
- **Everything else is unchanged.** A building with one door has its door at `entranceOf(b)` and keeps today's seed, so houses, offices and the relay's office are exactly as now (a test compares them with v21.24's).

**B. Identity without a new field.** Inside, your place in the world (`P.x`, `P.y`) is already kept just inside the door, and is already sent. The inside's key is the building's id and that door; client and server each work the door out from the id and that place with the same function (`doorInside`; a test checks every door from its float32 place). Two players are "in the same place" with the same building and door. The campaign target stays a building id: the relay's office has one door. The protocol number still goes up (45 to 46), as it does with every generator change, so a server refuses a client from before.

**C. Parked cars.** A car longer than its bay is pulled forward into the aisle in front of its bay by its overhang (half the difference) and 15 cm, so the back of the car stays in its own bay. The layout of every car park stays the same; only pickups and vans move, both by 0.45 m (the same, so two side by side stay in line). A test: no two parked cars' model footprints (mirrors included) overlap.

**Versions:** generator 34 to 35 (insides and parked cars change), protocol 45 to 46 (no new field; see B). Saves are unaffected: the server does not store who is inside.

### v21.25: costs and how it is checked

- No per-frame cost: insides are built on entry and kept, as now (keyed by building and door).
- Tests: every drawn door of every enterable building in 6 km lets you in and leads back out at itself; the same door gives the same inside after a rebuilt world and on a second world built in another order; every unit's inside is reachable from its door (and its till, for stores); single-door insides unchanged; no overlapping parked cars; client and server agree on the door from the sent position.
- Camera shots: shopfront doors should not move (they come from the same numbers); car parks change slightly. Everything else within 0.1%.
- The story run-through (`dev-tools`) to the relay, which must still work.
- Not measurable here: nothing; it is CPU only and done on entry.

### v21.25: decisions (2026-12-16)

1. Shop rows split: every unit's door has its own inside, made from the door itself (its place and the seed), with nothing listed ahead.
2. A single business with several doors is one inside with a doorway for each, laid out as outside: in by one, out by another.
3. The side-wall shop doors open (recommended; no objection).
4. Parked cars: long cars are pulled forward into the aisle (recommended; no objection).

### As built (v21.25)

- **Doors:** `shopWall`, `shopUnits`, `doorsOf`, `doorNear`, `doorAtPoint`, `doorInside`, `interiorKey`, `doorKind` in world.js; `doorAt` still gives the building. A shop without units (a gas station shop, a diner, a store without a shopfront) is still entered anywhere along its front.
- **Units:** a row is split when the building is not one business (`splitsIntoUnits`). A unit's inside is `genInterior` with `unit: true`, which lays its shelves along the side walls and its fridges along nearly all of its back wall (the whole-building layouts need 7 m or more); its kind is a store in a store row, otherwise a store one time in five by the door's place.
- **Doorways:** `genInterior` takes `exits` (`{ side, t }`) and returns `exits` and `doorExit` (each outside door's doorway); `exitAt` and `exitOut` replace the front-only tests, and the walk into a doorway steers for the nearest one. A store's counter takes the side clear of all doorways. `settleExits` (only with more than one doorway) slides a doorway that lands on an inside wall or where the main door can't reach, and closes one with nowhere to go. The inside keeps its own `doors` (the rooms' doors); the doors outside are `outDoors`.
- **Parked cars:** 0.45 m forward for any car longer than the bay (the same for pickups and vans, so neighbours stay in line).
- **Sidewalks (asked for during v21.25):** the slab texture's slab is 32 of `SLAB_D`'s units; the density is now 32/22, so a slab is the 2.2 m walk, and `roadStrip` measures across from the kerb (`kerb` argument), so the joints fall on the kerb and the back edge. The corner rings run along the kerb's arc the same way; the mitred corner pieces stay in world x/y. Before, 2.4 m slabs from the road's centre put a joint across the walk wherever it fell.
- **Solid entrances (asked for during v21.25):** `entranceParts(b)` in world.js gives a drawn entrance's steps (count, rise, width, where the porch ends) and its solids (a tower porch's glass sides and front either side of the doors, a bank's columns, a mall's canopy posts, a house porch's posts). `playerGround` stands you on a tread where it is above the walk; `solidAt` stops a body at the solids with half its usual radius (a person fits between a bank's columns and through the porch doors). `drawEntrance` and `towerEntrance` take the same numbers, and a bank's columns are now even in number (the door between two).
- **Found by the shots:** the first build wrote the outside doors over the inside's `doors`, so rooms lost their drawn doors (the relay office's shot, 0.57%); the one-door test now compares every part of an inside.

## Step 7 (proposed): sun shadows and local lights

### Where it stands (v21.22)

- **Sun shadows are flat shapes on the ground.** A building's shadow is its footprint swept away from the sun, recorded and kept until the sun moves (`drawBuildingShadows`). Vehicles, people, poles and the helicopter lay a stencilled hull on the terrain each frame (`drawSunShadows`), with dark blobs under cars and people, and the finishing pass adds contact shading in creases. Nothing casts a shadow on a wall, a car, a person or itself: a car parked in a tower's shadow is lit, and so is the street side of an alley.
- **Lamps and headlights light only the ground.** `lightPool` and `headlightPool` draw glowing discs and fans; walls, cars and people beside a lamp are as dark as anywhere else at night. Lit windows, signs and lamp heads glow but light nothing.

### Proposal: two releases

**v21.26, local lights (first).** Lamps, headlights, lit windows and signs light walls, cars and people, not only the ground.

- **Which lights:** up to 32 lit lamps and vehicles nearest the camera (within about 80 m) are sent each frame; each pixel adds at most the 4 that reach it, found through a small grid over the ground (8 m cells, built on the CPU each frame) so that a pixel doesn't loop over 32.
- **What they do:** a point light with a soft fall-off for street lamps; a cone for headlights, so a car's lights fall on the wall and the car in front. The ground pools stay for the far range and fade out within it. No shadows from these lights.
- **Off for comparison:** `__pm.localLights`.

**v21.27, a sun shadow map.** Each frame, or less often, the near scene is drawn once more from the sun into a depth texture, and every program (ground and building meshes, models, the per-frame polygons) looks itself up in it, so everything shadows everything within range.

- **Range:** one map covering about 150 m around the camera, centred ahead of it, 2048 by 2048 (about 7 cm a texel), snapped to whole texels so edges don't crawl. Beyond it the flat shapes carry on as today and fade in where the map fades out; within it they are turned off (otherwise the ground darkens twice).
- **Kept, not redrawn:** buildings, ground and trees don't move, so their part of the map is drawn only when the sun or the map's centre has moved far enough (every few seconds) and copied into the frame's map; only vehicles, people and props are drawn into it every frame. Casters are drawn depth only, with the cheapest program there is.
- **Soft edges:** four samples with the GPU's own comparison (PCF), edges a few texels wide. Clouds, dusk and night fade it as the flat shapes fade today. The moon casts none.
- **Building meshes in the shadow pass** hide corners exactly as the main pass does (the MESH_OBJ hide tests and the `OBJ_CUT` drop, v21.22), or a triangle split on the RTX 3080 Ti would cast a kite-shaped shadow. The depth-only program is built from the same source with the same defines, and a test holds it, as `mesh-audit.test.mjs` does for the audit.
- **Off for comparison:** `__pm.sunShadows`. The contact shading stays.

### Costs and how they are checked

- **The shadow pass** draws the near casters a second time. Measured first, as for v21.14: the triangles within 150 m at the start and downtown, then the frame time with the map on and off (GPU clock pinned, on and off alternated) on the HD 4600. If it costs more than a few milliseconds, the range or the map's size comes down before anything else. Your F3 on the RTX 3080 Ti is read before it merges.
- **The look-up** is one more texture read (four comparisons) per pixel in every program; the lights are a grid read and up to four lights per pixel, at night only.
- **Picture:** shots by day (noon, late afternoon) and night, before and after, on the GPU; the distant view must stay within 0.1% of pixels.

### Alternatives considered

- **Extend the flat shapes onto walls** (project each building's shadow onto its neighbours' faces): cheap, but nothing would shadow a car, a person or itself, and the geometry is fiddly. No.
- **Several cascades** (a sharp near map and a coarse far one) instead of one map plus the flat shapes: better far shadows, a second shadow pass. Later, if the one map works.
- **Deferred lighting** for many lights: a large change to every program and to the finishing pass, for more lights than a street at night needs. No.

### Decisions (2026-12-16)

1. **Lights first** (v21.26), then shadows (v21.27): much of the story is at night in a blackout.
2. **Range as drafted:** one 150 m map, the flat shapes beyond it.
3. **Before step 7:** the three issues noted from play (tower doors, house windows cut by the roof, several doors to one interior) are fixed right after step 6 (v21.24, v21.25; see `docs/DETAIL-PLAN.md`).
4. **When the shadow pass is built:** decide whether it draws the window depth (`OBJ_DEEP` near) or the flat wall; measure both. The night sheet for the lights includes a lamp beside a brick wall at 2 m (v21.23's bevelled joints).

## Step 7, first release: local lights (v21.26)

### v21.26: where it stands

- **One shader for everything near.** Ground meshes, building meshes, models (`MDP`, `MDT`), tree instances and the per-frame polygons all use one fragment shader with different defines. Its position `vP` is the world position less the camera's, and every pixel has a surface direction (`N`: from the model's normals, or the triangle's, with bump detail).
- **Night is one multiply.** After sun and bump light, the colour is multiplied by `uLight` (about 0.1 at night), and emissive surfaces escape it (`Lt=mix(uLight,vec3(1.0),emit)`). Nothing adds light from a place.
- **The lights that exist:** street lamps (`lamps`, three colours in `LAMP_TYPES`, lit only while the grid is up, `gridK`), headlights on driven vehicles (`lampsOn`), the tow truck's amber light bar, tail and brake lamps, and lit windows, signs and shopfronts (emissive only). Each lamp and each pair of headlights draws ground pools (`lightPool`, `headlightPool`): glowing polygons over the ground, nothing else.
- **Found while reading:** the lamp pools are drawn whenever it is night, without checking the grid (`drawObjects`, `n > .2`), so in the blackout a dark lamp still lays a pool of light. The lamp heads themselves follow the grid.
- **In the blackout** most of the city's light is gone, so headlights are the lights that matter for most of the story at night.

### v21.26: proposal

1. **A list of lights each frame, on the CPU.** Lit lamps within 80 m of the camera, the headlights of driven vehicles within 80 m, and light bars while flashing; the 32 nearest (lamps and headlights weighed by how much of the view they light). Each is position (camera-relative, like `vP`), colour and strength, reach, and for headlights a direction and cone. Sent as a uniform array (3 `vec4` a light, 96 in all, inside WebGL2's minimum of 224).
2. **A grid to find them:** the ground within 80 m of the camera in 8 m cells (20 by 20), each cell listing up to 4 lights that reach it (nearest first), written to a 20-by-20 texture each frame. A pixel reads its cell and adds those 4 at most, so it never loops over 32.
3. **What a light does:** added to the night multiply, not after it: `Lt=mix(uLight+local,vec3(1.0),emit)`, with `local` the sum of each light's colour times `max(dot(N,l),0)` times a smooth fall-off to zero at its reach (no hard edge), and for a headlight times its cone (soft-edged, about 25 degrees). So a wall facing a lamp is lit and its back isn't, a car beside a lamp is lit on the near side, bump and brick courses catch it. A small gloss highlight from each light on wet roads and car paint. No shadows from these lights (a lamp lights through a parked car onto the wall behind it); the sun shadow map is v21.27.
4. **Which programs:** the near ones (ground and building meshes, models, the per-frame polygons, near trees) get a define `LOCAL` and the loop; far instances, far trees, sky and the finishing pass don't. The untextured model program keeps no texture branch (v21.11); the light loop is a separate cost, timed on its own.
5. **The ground pools** stay for the distance and fade out between 60 and 80 m, where the real light takes over, so the ground isn't lit twice. They follow the grid like the lamps (the bug above).
6. **Inside buildings:** the interiors' ceiling lamps use the same lights (an interior is small: up to 32 lamps in the room you're in), replacing their painted pools.
7. **Off for comparison:** `__pm.localLights` (off: today's picture exactly); `__pm.lightGrid` shows each cell's count of lights as a colour, for checking the grid.

8. **Each town's own glow colour** (asked for 2026-12-16). The haze over a town at night (`drawCityGlow`) is one fixed purple for every town (`GLOW_RGB`). It becomes the average light colour of that town's large buildings: each building's tone (`lightToneOf`, the `TONES` its windows are lit with; a "mixed" building averages its set), weighted by its lit window area (height times perimeter times `litRatio`), over towers and buildings of six floors or more (a village with none uses all of its buildings). The glow is seen out to 14 km but towns are built only out to 6.2 km, so the far worker works each glowing town's colour out once, from the real generator (only the buildings' kind, size and id are needed, not their shapes), and sends back three numbers, kept by the town's key. Until a town's colour arrives its glow is today's purple, and it moves to the new colour over a few seconds. Inside a town, the all-round haze takes the colour of the town you're in. Averaging warm whites, cyan and magenta gives a paler colour than today's purple; the average's saturation is raised to about today's so the glow still reads as coloured (tuned from the night sheet). Checked by a test (a town's colour from its buildings, the same whichever way it is reached) and a night sheet of three towns from the air.

Not lights in this release: lit windows, signs and shopfronts (hundreds in a street; a later release could give a shopfront row one wide light along the walk), tail and brake lamps (too faint to matter on a wall), people's own lights (no flashlight exists).

### v21.26: costs and how it is checked

- **CPU:** gathering and sorting up to about 200 candidates and filling 400 cells, each frame; measured in the CPU profile, night downtown, before and after (expected well under 0.5 ms).
- **GPU:** at night, one texture read and up to 4 lights a pixel. Measured on the HD 4600 at night downtown (many lamps) and in the blackout (headlights only), lights on and off alternated, GPU clock pinned, as for v21.14; by day the loop is skipped (no lights listed, a uniform count of 0). Your F3 on the RTX 3080 Ti is read before it merges.
- **Picture:** the 56 camera shots: daytime ones must stay within 0.1% of pixels; night ones change. A night sheet before and after: a lamp beside a brick wall at 2 m (v21.23's courses), a street of lamps downtown, a parked car under a lamp, a car's headlights on a wall ahead and on the car in front, a shop interior, and the blackout with only headlights.
- **Tests:** the grid's choice of lights (the nearest 4 that reach a cell, none past its reach, the same list in any order of input); the pools following the grid; `localLights` off gives today's uniforms exactly.

### v21.26: open questions

1. Lights in the list: lamps, headlights and light bars (as above), or shopfronts too in this release?
2. Interiors' ceiling lamps: in this release (as above), or left painted?
3. Strength: lamps light a wall about as brightly as their ground pool today (a wall at 2 m reads clearly; at 15 m faintly), headlights a wall ahead out to about 30 m. Tuned from the night sheet.
4. The town glow: the colour of the large buildings' lights (as above), or of their walls?

### v21.26: decisions (2026-12-16)

1. Lamps, headlights and light bars; shopfronts later.
2. The interiors' ceiling lamps in this release.
3. Strengths tuned from the night sheet.
4. The town glow from the colour of the large buildings' lights.

### As built (v21.26)

- **Lamps face down.** A point light 6 m up lit the wall beside its head far more than the ground below it, so the street had no pools. A lamp is a wide cone pointing down and a little out over the street (edge 66 degrees from straight down, full within 47), so it lights the pavement and the shopfronts under it and not the wall above it.
- **Fall-off:** each light fades as `(1-(r/reach)^2)^2/(1+(r/fall)^2)`; lamps reach 20 m (fall 4 m, strength 8), headlights 38 m (fall 12 m, strength 11, a 25-degree cone tilted 10 degrees down), light bars 14 m, room lamps 1.7 times the lamp's radius. Light that adds up past about 1 rolls off toward white (`1.15/(1+0.25 max)`) so a pale car under a lamp doesn't clip. Headlights need more strength than lamps because they meet the road at a shallow angle.
- **The light list is a texture,** not a uniform array: 3 by 32 texels of RGBA32F on unit 6, the grid on unit 5. On the HD 4600 the uniform array, read by a computed index, cost about a third more; the grid read alone costs 2 to 7 ms, the per-frame uploads nothing measurable (timed with `lightGrid` 3). Dropping the per-light highlight saved nothing, so it stayed.
- **Cost on the HD 4600** (1600×900, clock pinned at 1000 MHz, on and off alternated 5 times, twice; frames there are about 120 ms with a read-back each frame): night downtown (27 lights) +11.1 ms, night at the start (39 lights) +24.2 ms, the blackout behind the player's car (headlights, 3 lights) +10.5 ms, noon +0.1 ms (frames there are about 120 ms with a read-back each frame; a shorter run of the start view measured +17.4). More than hoped: the lights are added on every covered pixel near a light, hidden ones too. If the RTX 3080 Ti's F3 shows a cost worth having back, the next steps are fewer lights a cell (2) when `highQuality` is off, or a smaller grid.
- **The town glow** comes from `glowColour` (far-data.js): towers and blocks of six floors or more (all buildings in a town with none), each tone weighted by height times perimeter times its lit share, a "mixed" building 60% the average of tones 1 to 8; the average's saturation times 2.2 (`GLOW_SAT`), scaled to the old glow's brightest channel (210). The far worker sends it with each town it builds, and builds towns past the far layer (to 14 km) only for their colour, after the towns it draws. On `harbor-falcon-42` the 86 towns within 14 km of the start come out mostly cream to amber; a handful violet, magenta or cyan.
- **Pools** follow the grid (`gridK`) and fade out between 60 and 80 m from the camera when the lights are on.
- **Rooms** start from 62% of the old indoor light and add their ceiling lamps (a cone pointing down, edge 77 degrees).

## Step 7, second release: a sun shadow map (v21.27)

The outline is in "Step 7 (proposed)" above (decided 2026-12-16: one 150 m map, the flat shapes beyond it). This section turns it into a build plan against the code as it is after v21.26.

### v21.27: where it stands

- **What casts today:** a building's shadow is its footprint swept away from the sun, recorded once per building and re-laid when the sun has moved (`drawBuildingShadows`, out to 270 m); vehicles, people, lamp posts and the helicopter lay a stencilled hull on the ground each frame (`drawSunShadows`, `sunShadow`), each pixel darkened once (stencil). The finishing pass adds contact shading in creases. Nothing shadows a wall, a car, a person or itself.
- **What draws near things**, each with its own vertex shader: building meshes (`MESH_VS` with `MESH_OBJ`: hide tests by distance from the camera, deep windows within `DEEP_R`, `OBJ_CUT`), ground meshes (`MESH_VS`), tree instances (`TREE_VS`), vehicle models (`MODEL_VS`, `MDP`/`MDT`) and the per-frame polygons (`VS`: people, props, near trees, building extras). All share the one fragment shader, and every near one now has local lights (v21.26).
- **Already in v21.27:** local lights reach 120 m (64 lights, a 30 by 30 grid), the ground pools carry on to 300 m, and street props are drawn to 120 m (committed, 37e638f). They seemed to switch on close ahead when driving.

### v21.27: proposal

1. **The map:** a 2048 by 2048 depth texture seen from the sun, covering 150 m square on the ground, centred about 45 m ahead of the camera (about 7 cm a texel), its box tall enough for the highest tower near it. Its centre snaps to whole texels, so edges don't crawl as you move. Drawn only when the sun is up and the sky clear enough for today's shadows to show (`shadowK`); the moon casts none.
2. **The shadow pass:** each near vertex shader gets a `SHADOW` define that keeps everything it decides (the building meshes' hide tests and deep windows against the real camera, `OBJ_CUT`'s hidden corners) and only swaps the last step, the projection, for the sun's. The fragment shader in that pass writes depth only (cutout textures, the tree cards, still discard where they are clear). Glass and other see-through parts don't cast. The test that holds the audit (`mesh-audit.test.mjs`) gets a twin: the `SHADOW` programs are built from the same source with the same hide defines.
3. **Kept, not redrawn:** buildings, ground and trees don't move. Their part of the map is drawn into a kept depth texture when the sun has moved by a texel's worth at 50 m or the map's centre by 10 m, a few times a second at most; each frame it is copied (a depth blit) into the frame's map, and only vehicles, people, props and building extras are drawn on top.
4. **The look-up:** every near program (the ones with local lights) finds its pixel in the map and takes four samples with the GPU's own comparison (`sampler2DShadow`, linear), edges a few texels soft. A small offset along the surface's direction avoids "acne" (a surface shadowing itself in stripes), with a slope-scaled offset in the shadow pass. Shadow darkens the sun's part of the light only: ambient, local lights and emissive windows are untouched. It fades out over the map's last 10 m.
5. **The flat shapes:** within the map they are turned off (otherwise the ground darkens twice); beyond it they carry on as today, fading in where the map fades out. The contact shading stays.
6. **Off for comparison:** `__pm.sunShadows` (off: today's picture). `__pm.shadowMap` shows the map in a corner, for checking its range and bias.

### v21.27: costs and how it is checked

- **Cost:** the shadow pass draws the near casters a second time (the kept part only a few times a second) and every near pixel takes one more texture read with four comparisons. Measured once on the HD 4600, on and off, at the start and downtown at noon, and reported; your F3 on the RTX 3080 Ti decides.
- **Picture:** day shots before and after at noon and late afternoon: a car in a tower's shadow, the street side of an alley, a person on a pavement, a tree on a wall, a building's own setbacks; night shots must stay within 0.1% of pixels (no shadow pass at night). The distant view must stay within 0.1%.
- **Tests:** the `SHADOW` programs share the hide tests; the flat shapes are off inside the map and on outside it; no pass at night or under heavy cloud.

### v21.27: decisions (2026-12-17)

1. **Deep windows in the shadow pass:** the same deep walls as the picture (the hide tests stay identical).
2. **Kept part:** buildings and trees in a kept map, redrawn when needed; what moves every frame.
3. **Range:** 150 m.

### As built (v21.27)

- **The projection** is oblique, not a camera looking down the sun: a point is slid along `shadowDir` (the flat shadows' own direction, the sun's height taken as at least 11.5 degrees) onto the ground plane, and its height is its depth (higher is nearer the sun). So the map is exactly 150 m square on the ground whatever the sun's height (7.3 cm a texel), and its shadows point exactly where the flat ones beyond it do. `shClip` in each vertex shader; the look-up (`sunVis`) is the same formula.
- **Darkness:** a surface facing the sun in shadow is darkened exactly as the flat shadows darken the ground (36% toward their blue-grey at full strength, faded by the sun's height and cloud as they are), scaled by how squarely it faces the sun; one turned away is untouched. Taking away "the sun's share" of the light instead (as proposed) was right at noon but hardly showed at 5 pm, where the game's ground gets little direct sun, and left a seam at the map's edge.
- **Buildings cast whole, glass included:** a building is hollow behind its windows, and with its glass left out the sun shone through the windows of one wall and out of the other's, in patches on the street. Vehicles' glass and the frame's see-through polygons still don't cast.
- **The kept part** is redrawn when the camera has moved 5 m, the map's centre (45 m ahead) 10 m or the sun a texel at 50 m, at most four times a second unless the centre is 30 m off; and at once when the set of building meshes that can shadow the map changes (one loaded or dropped: a fingerprint over them, `SHK.meshes`), or the buildings drawn the old way do. Buildings out of view whose shadow may reach the map are queued for the shadow pass only (`objShadow`).
- **Against acne:** the look-up point is moved 1.5 texels along the surface's normal and 4 cm up; the pass uses a slope-scaled polygon offset. Four comparison samples, 0.6 texel apart.
- **Flat shapes** (building shadows, the hulls under vehicles and poles, trees' blobs) fade out where the map covers (`shCov`) and stay beyond it.
- **Switches:** `__pm.sunShadows`; `__pm.shadowMap` shows each pixel's shadow alone (white lit, black full shadow) rather than the map in a corner; `__pm.shadowInfo`.

## Step 8 (v21.28): people from model files

The next item in `docs/DETAIL-PLAN.md` (order set 2026-12-16): people as rigged model files, which needs skinning in the shader. This section is the plan against the code as it is after v21.27.

### v21.28: where it stands

- **One drawing for everyone,** rebuilt polygon by polygon every frame on the CPU (`drawPed` in game.js): tapered prisms for limbs and body, ellipsoids for head, hair and hands. Three levels by distance: within 36 m 8-sided limbs, hands, shoes and a face (eyes and nose, only from the front); to 85 m 6-sided limbs; beyond that three boxes. Pedestrians are drawn to 300 m, the neighbourhood's people (`ambient`) to 120 m.
- **The player's figure** (`drawHero`, v17.5) is its own, finer drawing: an open jacket in the player's colour over a tee, belt, jeans and boots, hands with thumbs, ears, brows, mouth. It is also used for anyone seated (drivers, passengers, the seated people indoors), since it alone has the seated pose (`sit`, `shin`, `reach`, `recline`, v18 and v21.12), and for remote players.
- **The poses are worked out in code:** a gait from a walk to a sprint (`phase`, `speed`: stride, knee lift, bob, lean, arm swing, shoulders against hips), seated, getting in and out of a car (`drawBoarding`), knocked flat (`down`), running in panic, bouncing on a trampoline. Umbrellas go up in the rain.
- **Who draws them:** sim pedestrians (up to 40 per city unit), Harold, the neighbourhood's people, drivers and passengers (`SEATED`), the player in third person, remote players, and the people inside a building (`isoPeople`).
- **Looks:** each person's colours (shirt, trousers, skin, hair, shoes), size (`scale`, children at about 0.6), build, long or short hair, sleeves, all from their seed. Seats in the vehicle models are fitted to this figure's size (`cars.test.mjs`).
- **Light:** faces are flat-shaded per triangle; people get the per-frame polygons' light, local lights and (v21.27) cast into the shadow map with the frame's polygons.

### v21.28: proposal

1. **Generated files, as the vehicles are.** A new script, `dev-tools/make-people.mjs`, writes binary glTF bodies into `apps/client/public/models/` with their own entries in `index.json`. Smooth, lofted limbs and body (per-pixel light, like the vehicle models) at today's proportions, so seats, doors and the collision sizes still fit. Faces in geometry: eye sockets with eyes, brows, nose, lips, ears; hands with fingers in one mitten and a thumb.
2. **A skeleton of 19 bones:** hips, spine, chest, neck, head; per side shoulder, upper arm, forearm, hand, thigh, shin, foot. Each vertex follows up to four bones (`JOINTS_0`, `WEIGHTS_0`), so elbows, knees and shoulders bend smoothly instead of as prisms meeting.
3. **Poses stay in code.** The game works out each bone's turn from the same formulas as today (gait, sitting, boarding, falling, panic, the trampoline) and sends them per person; the files carry the body and the skeleton, no animation clips. So every pose the game has keeps working, and seated people and drivers stay where they sit now.
4. **Colours by slot.** Each vertex names a slot (shirt, sleeve, trousers, skin, hair, shoes, plus a few the body uses for itself: lips, eyes, belt), and each person sends a palette of 8 colours. A short-sleeved person sets the sleeve slot to their skin colour. One draw per person.
5. **Variety from parts:** two body files (narrower and broader through the shoulders and hips), each with hair parts on the head bone (cropped, short, long, tied back) and an umbrella on the right hand, drawn when the person's look says so; size and build stretch the bones as `scale` and `build` do today, children included. The player keeps their own figure as a third file (jacket, tee, belt, boots, the face as drawn now), used for the player and remote players.
6. **Distance:** each body gets a far file (about 300 triangles, no face, no fingers, same skeleton) from 30 m, and it replaces the three boxes too, out to today's 300 m; the full body within. The player's figure always full.
7. **Drawing:** the model program gets a `SKIN` define: the bones arrive as a uniform array (three `vec4` a bone, 57 in all), the vertex is blended from its bones before the usual placing. So people get the model program's per-pixel light, local lights, fog, and the shadow pass (`SHADOW` already swaps only the last line); they are drawn with the vehicles (`mqueue`), so they cast every frame.
8. **The built-in drawing stays** as the fallback until the files have loaded or if one fails, and behind `__pm.peopleModels = false` for comparison. The glTF reader learns to read skins (it notes and ignores them today).

### v21.28: costs and how it is checked

- **Cost:** the CPU work of people (rebuilding 600 to 1,000 triangles a near person each frame) goes to one draw and 19 bones a person. The GPU gets about 4,000 triangles a near person against 600 to 1,000 now; downtown has perhaps 30 people within 30 m at most. Measured once on the HD 4600, at the start and downtown, models on and off, and reported. Your F3 decides.
- **Picture:** `dev-tools/model-shots.mjs` gains a people sheet: both bodies and the player's figure from four sides, walking, sprinting, seated, knocked down, with each hair part, by day and night, beside today's drawing. Judged by eye, as the vehicles were. Camera shots before and after: people change; the rest must stay within 0.1%.
- **Tests:** the files match the generator; every vertex's weights add up to one and name real bones; the seated figure's head stays under every vehicle model's roof (`cars.test.mjs`, re-run against the new body); the skin shader keeps `shClip` last (`sun-shadows.test.mjs`); a pose put through the bones matches today's joint positions within a few centimetres at hips, knees, feet, shoulders, elbows, hands and head (so the gait and seats are the same).

### v21.28: decisions (2026-12-17)

1. **Poses:** worked out in code from today's formulas; the files carry no animation.
2. **Look:** straight to more varied clothes in this release: coats, dresses, skirts and hoods as well as today's tops and trousers.
3. **Scope:** everyone in one release: pedestrians, the neighbourhood's people, Harold, drivers and passengers, the player, remote players and the people indoors.

### As built (v21.28)

- **The skeleton has 16 bones**, not 19: hips, chest, neck, head, and per side upper arm, forearm, hand, thigh, shin, foot. The shoulders turn with the chest (the built-in figures have no shoulder joint either). A bone runs from one of the built-in drawing's joints to the next; its sideways direction is the line between the hips (or shoulders) or the figure's own side, so a figure turned, leaning, reclined or lying flat is placed the same way. A bone's matrix also stretches it to the pose's length and widens the hips, chest and thighs with the person's build.
- **One pose for both:** `pedPose` and `heroPose` in `people.js` are drawPed's and drawHero's formulas, moved out unchanged; the built-in figures now draw from them too, so the fallback and the models cannot drift apart. Seated people, drivers and the people indoors are posed by `heroPose` (it alone sits) and drawn in their own clothes, where before they all wore the player's jacket.
- **Files:** `person-a` (narrower shoulders, fuller hips and chest), `person-b` (broader shoulders), `player`; each with a far file. Near: about 2,900 to 3,500 triangles for a person as drawn (body and face 1,032, legs and shoes 722, a top 928 to a coat 1,148, a skirt or dress 108, hair 192 to 304); far: about 650 to 850. The far file takes over at 36 m (where the built-in drawing drops its detail) and replaces the three boxes beyond 85 m too. Each person is four to six draws (one per part) with one upload of 48 bone rows and 9 colours.
- **Outfits** (`outfitOf`, from the person's seed): a fitted top (short or long sleeves, through the `sleeve` slot) about 60%, a hoodie 22%, a long coat 18% (not on children); with a top, a dress 13% of the time and a skirt 15%; with a coat, a skirt 28%; with a hoodie, trousers; hair cropped, short, long or tied back; tights or bare legs under a skirt. In the rain a hoodie's hood goes up; others carry an umbrella by the built-in rule. The colours are the person's own (shirt, trousers, skin, hair, shoes) plus a coat colour from the seed.
- **Shadows:** people are drawn in the shadow pass with the same program (`SKIN` with `SHADOW`), so they cast with their real shape every frame.
- **Review:** `dev-tools/people-shots.mjs` stands people in a road near the start (`__pm.stagePeople`) and shoots seven sheets (outfits, four turns, poses, face, night, rain, far) with the models and with the built-in drawing. `camera-shots.mjs` waits for the people's files and takes `PM_SET` to set switches (`'{"peopleModels":false}'`).

## Step 9 (v21.29): props, lots and building extras kept on the GPU

The first of the two open rows of `docs/DETAIL-PLAN.md`; the story now waits until both are done (order changed 2026-12-18). This section is the plan against the code as it is after v21.28.

### v21.29: where it stands

- **Rebuilt every frame on the CPU,** polygon by polygon, as the whole world once was: street props (`drawStreetProps`: benches, bins, hydrants, news boxes, bollards… out to 120 m), lamp posts (`drawLamp`, two levels by distance, to 420 m), traffic signal poles and their arms (`drawStreetProps`, `signalOverhead`), road signs and billboards (`drawSigns`), fences (`drawFences`, `drawFenceMesh` for chain-link), lot furniture (`drawLotItems`), wrecks (`drawWrecks`), ramps, building entrances and steps (`drawEntrance`, `towerEntrance`), and the lots' ground: car parks with their bays, plazas, fields with rows and bales, scrap and vacant lots (`drawLots`, inside `drawSurfaces`).
- **Already on the GPU:** ground, roads, buildings (walls, roofs, windows), far towns, tree cards, vehicles and people.
- **Measured once** (CPU profile, `dev-tools/perf.mjs`, this machine's i5-4590, seed harbor-falcon-42; typical frame 17 ms of CPU): the drawers above cost about **2.1 ms a frame standing downtown** and **2.8 ms driving through the metro**. The largest single item driving is lot ground (0.8 ms), then clutter (0.5), lamps and props (0.4 each), lot furniture and fences.
- **What changes by itself:** knocked props tumble and lie where they fell (`knockOf`, `propPose`); fence segments break and fall (`fenceBreakOf`); signal heads change colour; tower beacons blink; lamp heads light at night and go out with the grid (`gridK`).
- **What depends on the camera:** an entrance is drawn only from in front; graffiti, shop signs and street-name words only close up; rooftop signs only downtown and not with the free camera.

### v21.29: proposal

1. **A props mesh per chunk,** recorded once by the same scene code and packed as building meshes are (`bldWork`, `packMesh`, the `MESH_OBJ` program): street props, lamp posts, signal poles and arms, road signs and billboards, standing fences (chain-link's see-through panels go in the translucent pass as now), lot furniture, wrecks, ramps, entrances and steps. Recorded in the background within the existing time budget, nearest chunks first; until a chunk's mesh is ready its props are drawn the old way, so both must look the same.
2. **Each object keeps its own reach.** Every vertex already carries its object's centre (`aObj`); a byte in its tag gives the distance it fades out over (props 120 m, signs 52 to 180 m, fences 110 to 160 m, lot furniture 110 to 240 m), so the shader fades each object as the screen door does now. Where today's drawing has two levels by distance (lamp posts at 90 m, fence posts at 45 m) both are recorded and tagged near or far, as building windows are (`OBJ_DEEP`).
3. **Lot ground goes into the ground chunks** (the same recording as roads and terrain), so it is drawn and shadowed with the ground.
4. **What moves stays per frame:** a knocked prop or a broken fence segment is hidden in the mesh by a short list of object centres (the shader already hides two: `uHide`; this makes it 32) and drawn the old way while it tumbles and where it lies. If more than 32 in view are knocked, the chunk is recorded again without them. Signal heads, beacons, graffiti, shop extras, rooftop signs, street-name words, litter and debris stay as they are. Lamp heads go into the mesh with their glow as windows do (`aEx`, scaled at night).
5. **One side only:** entrances are seen from in front only; they are tagged one-sided as gable ends are (`aSide`), so the hide is decided once per polygon (the rule from v21.15).
6. **Shadows:** the props mesh is drawn into the kept shadow depth with the buildings, so props cast as buildings do; knocked ones cast with the frame's polygons.
7. **Switch:** `__pm.propMeshes` (off: everything the old way), for comparison and timing.

The plan's "knocked-over props as instances" is dropped: few are knocked at once, and they already draw from one routine (`drawProp`).

### v21.29: costs and how it is checked

- **Gain:** most of the 2.1 to 2.8 ms of CPU a frame above. The GPU draws the same triangles from kept buffers instead of a fresh upload. Measured once (CPU profile before and after; frame time on the HD 4600) and reported. Your F3 decides.
- **Picture:** should not change. Camera shots against v21.28 within 0.1% of pixels, with the switch on and off; shots of a knocked prop and a broken fence by eye.
- **Tests:** a chunk's props mesh holds every prop, sign, fence and lot item in the chunk, and nothing of what stays per frame; a knocked prop is hidden in the mesh and drawn per frame; each vertex's reach byte matches the drawer's distance; the shaders keep `shClip` last.

### v21.29: open questions

1. **Lots' ground:** in this release (recommended: it is the largest single cost when driving), or a release of its own after the props?
2. **Knocked props:** hidden by a list and drawn per frame as now (recommended), or instances as the plan first said?

### v21.29: decisions (2026-12-18)

1. **Lots' ground:** in this release.
2. **Knocked props and broken fences:** hidden in the kept copy and drawn the old way.

### As built (v21.29)

- **What is kept:** street props, lamp posts, signals' poles, mast arms and span wires, lots' ground (car parks and their bays, plazas, fields with rows and bales, parcels), fences, lot furniture and wrecks, in props meshes per chunk (game.js `propFrame`, `propWork`, `recProp`; gl-renderer `MESH_PROP`). **Left per frame:** entrances, road signs and ramps (under 0.15 ms a frame together, and they change with the side they are seen from), signal heads, street-name words, a span's middle, utility-pole wires and canopies (`LIVE_ITEM`), litter, clutter, debris.
- **Steps, not one recording:** the drawers change detail by distance, so each object is recorded at a distance inside every step its drawer distinguishes (`LAMP_EDGES`, `LOT_EDGES` by kind, `ITEM_EDGES`, `FENCE_EDGES`), by day and lit where it matters, and a polygon the same in neighbouring steps is kept once with its range (`propSteps`, `stepRuns` in mesh.js). Each vertex carries where it shows from (`aSide`) and its reach (the tag's last two bytes); a lamp's last step fades out as before, and lamps take the unit's fade-on.
- **Lots' ground** is not in the ground chunks as proposed but in the props meshes, drawn with the ground (its passes and the true-depth pass): its detail changes per lot at 75 to 150 m, finer than the ground chunks' bands.
- **Near and far parts:** a chunk's near part holds what shows within 300 m of an object and is built within 300 m of the chunk; its far part only what shows beyond (fields, big lots, lamp heads at night). The first try kept every chunk whole out to the drawing distance: about 20 MB for the first 34 chunks and recording all the time.
- **Recording is camera-free:** `localBox`, `tiltBox` (and, as before, `worldBox`, `prismW`) draw every face; a box's underside is kept when it is off the ground.
- **What moves:** knocked props (a knocked lamp by its lamp) and every lot with a fence segment down are hidden by centre (32 nearest; past that their chunk is drawn the old way) and drawn the old way.
- **Shadows:** the kept parts cast into the kept shadow depth with the buildings. A lamp head above the top of the screen now casts; before, the frame's polygons were cut to the view before they cast.

## Step 10 (v21.31): per-pixel light for the world

The last open row of `docs/DETAIL-PLAN.md` ("mesh vertices carry their own surface direction and a smooth flag; baked face shading retired on retained geometry"). After it, the engine rows are done and the story comes next. This section is the plan against the code as it is after v21.30.

### v21.31: where it stands

- **Light per polygon, not per pixel.** Kept meshes (ground, roads, buildings, props; `packMesh`) carry one surface direction per polygon, packed into the vertex's 4-byte normal slot (`aNrm`, the same value at every corner; `w` = 1 means "not shaded"). `MESH_VS` turns it into one brightness for the whole polygon (`k = amb + dif * max(dot(n, sun), 0)`) and multiplies it into the colour. The pixel shader then rebuilds the flat face direction from screen derivatives (`Nf`) and only adds bump detail relative to it (`(amb + dif*lp) / (amb + dif*lf)`, clamped 0.55 to 1.6).
- **Baked on the CPU:** what is drawn every frame (near trees, entrances, road signs, ramps, litter, clutter, knocked props, anything not yet kept) goes through the per-frame program `VS`, which has no normal at all: `shadeN` returns the finished brightness and it is multiplied into the colour before upload.
- **What it looks like:** round things are drawn as flat stripes (`prismW` cylinders of 6 to 10 sides: lamp posts, poles, bins, barrels, tanks, pipes; `ellipsoidW` domes and bags); hills are 14 m triangles each lit flat (`terrainCell`, `terrainTri`), so a slope shows its facets in low sun. Boxes and walls are flat and look right.
- **Already per pixel:** vehicles and people (`MODEL_VS`, `vN`), local lights at night, the sun's glints, the shadow map's facing test, wet ground.

### v21.31: proposal

1. **A direction per vertex,** in the slot it already has (no memory change). Recording gives a point its own direction where the shape is smooth: `prismW` the radial direction at each corner (with its taper), `ellipsoidW` the surface direction, terrain the slope of `terrainHeight` at the corner (worked out from the heights around it, so neighbouring cells agree and the hills shade smoothly across their edges). Everything else keeps its face's direction at every corner, so boxes, walls, roofs and kerbs stay crisp: that is the "smooth flag".
2. **Light worked out per pixel** in the world programs: the vertex shader passes the direction on (`vN`) instead of a brightness; the pixel shader lights `amb + dif * max(dot(N, sun), 0)` with the bump-detailed direction built on it. The relative bump trick and its clamp go. `Nf` (the true flat face) stays for what needs the real surface: the shadow map's facing test, the "upward surface" tests for wet ground and weathering.
3. **The per-frame program too** (`VS`): it gets the same normal input, so something drawn the old way and its kept copy light the same (otherwise a pole would change shading the moment its chunk is ready). Per-frame polygons gain 4 bytes a vertex.
4. **Far programs unchanged:** far towns, far instances and tree cards (`INST_VS`, `TREE_VS`, `NOLOCAL`) are too far for it to show.
5. **Switch:** `__pm.pixelLight` (off: the brightness per polygon as now), for comparison and timing.

### v21.31: costs and how it is checked

- **Picture:** changes on purpose: round things shade smoothly, hills lose their facets, glints run along poles. Flat things (walls, roofs, roads, boxes) should not change: camera shots with the switch on and off, every difference looked at; a before-and-after sheet of poles, tanks and hills in low sun for your approval.
- **GPU:** one more dot product per pixel and a direction passed instead of a brightness; measured once on the HD 4600 (switch on and off, alternated). CPU: recording a few more numbers per point, measured once.
- **Tests:** packed vertices of a cylinder carry radial directions and a box's corners its face's; terrain corners shared by two cells get the same direction; the per-frame program reads the normal; `shClip` stays last.

### v21.31: open questions

1. **What is smoothed:** cylinders, domes and terrain, with every flat shape kept crisp (recommended), or also the far ground?
2. **The per-frame program:** lit per pixel too, so kept and old-way copies match (recommended; 4 bytes more per per-frame vertex), or left baked, accepting that a pole's shading changes when its chunk is ready?

### v21.31: decisions (2026-12-18)

1. **Smoothed:** cylinders, domes and terrain; every flat shape stays crisp; far towns and the far ground unchanged.
2. **The per-frame program:** lit per pixel too, so kept and old-way copies match.

### As built (v21.31)

- **Which polygons:** a shaded polygon whose points carry `p.N` is smooth; it must have been given exactly `shadeN` of its face (no factor), so its colour can go up unlit. `prismW` gives every corner its radial direction tilted by the taper, from 6 sides (fewer are boxes); its cap stays flat. `ellipsoidW` gives the true direction of the squashed surface. Terrain corners take theirs from the heights 7 m round the corner (`terrainN`), so cells that share a corner agree; each triangle still picks grass or rock by its own slope.
- **Kept meshes:** `packMesh` writes a smooth corner's own direction in the normal slot it had, `w` = -1; `MESH_VS` then bakes no light into the colour. No size change.
- **Per frame:** the vertex is 40 bytes (was 36), the normal at 36 (location 1, as in the meshes); `viewPoly` carries the direction, and interpolates it where a polygon is cut at the near plane.
- **Pixel shader:** `Ns` is the smooth direction (oriented to the camera) or the face; the bump and grain detail, the wet-ground and weathering tests are built on it; a smooth surface takes the whole light `amb + dif * max(dot(N, sun), 0)`, a flat one keeps the relative step with its clamp. `Nf`, the true face from screen derivatives, stays for the shadow map. Only `VS` and `MESH_VS` with the main pixel shader get `SMOOTHN`; the far, tree and model programs are unchanged.
- **The switch** `__pm.pixelLight` sends `uPixL`: off, a smooth surface is lit by its face, as before; turning it resets `lightKey`, so cached per-frame recordings are made again.
- **What it looks like:** slight. In the same frame, off against on: a lamp post's lit side rolls smoothly instead of a flat stripe (up to 29 of 255 on its edge), a hillside loses its triangle edges (up to 18), bushes shade round; 0.06 to 0.4% of pixels change by more than 2. The camera shots could not show it: their runs differ by 0.2 to 0.7% from tree loading alone.

## How each step is checked

- **Picture:** `camera-shots.mjs` before and after, limit 0.1% of pixels. Anything above is looked at and either fixed or listed in the changelog as intended. Step 1 adds shots at dawn and dusk, during the light wave, and while moving.
- **Speed:** `perf.mjs` three times per build on a quiet machine, plus your F3 readings. Steps 1 to 3 had to be faster on your machine; the detail steps (4 on) cost time by design, so their cost is measured and stated, and your F3 decides.
- **World:** `world-sig.mjs` must be identical. Client only: protocol 45 and generator 34 stay.
- **Memory:** chunk buffers shown in F3 and checked over a long drive, so freed areas really are freed.

## Risks

- **One GPU here, not yours.** Since 2026-12-14 the sandbox has an Intel HD 4600, so frame times are measured here; your F3 on the RTX 3080 Ti still decides.
- **Roads change as neighbours load.** Junctions are linked across units, so a chunk can go stale after it's built. Step 1 has to find every such case; a missed one shows as a wrong kerb or marking.
- **Draw order.** See-through ground layers depend on the order they're drawn. Static ones will go first, then moving ones; overlaps need checking by eye.
- **Detail switches per chunk, not per piece,** so some detail will carry on slightly further than now. A small intended difference.

## Decisions made

1. **Order:** ground first.
2. **The markings change:** accepted. Markings near the camera may differ from v21.2 where it cut them short.

## v22.4: drawing a 30,000 km world (`docs/WORLD-EDGE-DESIGN.md`)

Measured with the limit raised locally: everything kept relative to a corner or the camera stays exact, but the ground's textures turn to squares past about 1,500 km. Two causes, and the fixes:

- **Texture coordinates** come from world position on the CPU (`viewPoly`'s `tu`, `packMesh`'s UV) and reach the GPU as 32-bit floats. Each polygon now drops a whole number of 500-texture repeats chosen from its first corner (the same for all its corners; `uvShift` in mesh.js). Why 500: the pixel shader also samples each texture rotated and rescaled (anti-tiling ×0.37 turned by (0.8, 0.6); near grain ×4 turned by `DROT` (0.6, 0.8); facades ×4, ×8, ×12; ×1.3), and 500 is the smallest shift that moves every one of those by whole repeats (100, the first idea, does not: 0.37·0.8·100 = 29.6). So neighbouring polygons with different shifts still meet without a seam, and near home the picture is unchanged. Lit (emit) and facade (proc) textures keep their coordinates: the shader hashes their window cells on them.
- **The ground noise** in the pixel shader (`vn` on `vP.xy + uCamXY`: grass tint, wetness, anti-tiling, puddles, water ripples) used the camera's world position as a 32-bit uniform. The world now has a noise period of 100,000 units (10 km): `uCamXY` is the camera's position modulo that, worked out in 64 bits, and the lattice hash wraps every 100,000·f cells for a noise of frequency f (`vnw`). Every frequency the shader uses (0.0022 to 0.16) makes that a whole number of cells, so the noise has no seam where the camera's wrap jumps. Near home the pattern changes once where coordinates are negative (the wrap), with the same character: camera shots before and after, judged by eye.
- **The light wave** (`uWave`) is sent relative to the camera instead of in world coordinates.
- **Keys:** the client's tile, tree, chunk, visibility and ground-chunk keys pack cell indices as `ix·65536 + iy` (or with a ±1,048,576 offset), which wraps within the new limit; they use the widened `hkey` (`ix·2²⁷ + iy`).
- **The border** is drawn per frame within 3 km of the camera: 400 m tall translucent panels, 40 m wide, along the line 2 m outside where everything stops, with 45-degree stripes drifting upward, fading in with nearness. Unlit by day (a glow adds nothing against a bright sky); glowing at night. No retained mesh.
