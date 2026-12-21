# A bigger world, with an edge you can see (v22.4): proposal

Against the code at v22.3. Reported 2026-12-20: flying out far enough, the Interceptor hits an invisible wall. The aim is the Minecraft shape: a world so large that reaching its edge takes days, and an edge that shows itself and explains itself when you do.

## Where it stands

- **The edge.** Since v12.0 the world stops at ±300 km from the origin in each direction (`WORLD_LIMIT = 3e6` units, `world.js`). The sim and physics clamp every player and vehicle 100 m inside it (`LIM` in `physics.js` and `sim.js`). Nothing warns you, nothing is drawn, and the land beyond keeps rendering, so it feels like glass. At 665 km/h the edge is about 27 minutes' flight away.
- **Minecraft, for comparison.** Java Edition's border is at 29,999,984 blocks each way (about 30,000 km at 1 block = 1 m). It is a visible, animated wall: you can't cross it, and outside it you take damage. Before the border existed, the terrain generator's numbers overflowed at about 12,500 km and made the "Far Lands".

### What already scales

| Part | Limit today | Why |
| --- | --- | --- |
| Retained GPU meshes, far towns, trees | none found | positions are stored relative to each mesh's or tile's corner (`mesh.js`, `far-instances.js`); the shader adds the camera offset worked out on the CPU in 64 bits |
| Per-frame polygons | none found | sent relative to the camera |
| Snapshot origin | ±214,000 km | `int32` in the header |
| Other players in a snapshot | ±53,700 km | `int32` in quarter units |
| Spatial keys (`hkey = cx·4194304 + cy`) | ±13,400 km | unique within ±2,097,152 cells; the smallest cell is 64 units |
| Unit numbers (`unitNum`) | ±52,400 km | ±131,072 cells each way; countryside chunks are 400 m |
| Seeded hashes (`hash3` on `x|0`) | ±214,000 km | `int32` of raw units |

### Measured (2026-12-20)

The limit was raised locally to 3e8 units (30,000 km) and a headless page on this machine's Intel GPU stood the player at noon, power on, at 0, 1,000, 2,000, 3,000, 5,000, 10,000 and 20,000 km.

- **The world itself works out there.** No errors at any distance. Every spot had named places (Larch Highlands, Elm Valley, Orchard Crags…), terrain, trees and props.
- **The ground's textures break past about 1,500 km.** Clean at 1,000 km; faint squares at 2,000; plain squares at 3,000 and 5,000; coarse blocks at 10,000 and 20,000. Two causes, both in drawing only:
  1. **Texture coordinates** are worked out on the CPU from world position (`viewPoly`: `tu = x·su`; the recorded meshes the same way) and sent as 32-bit floats, which snap to coarse steps that far out.
  2. **The pixel shader's ground noise** (grass tint, wetness, anti-tiling, near grain) adds the camera's world position, a 32-bit uniform `uCamXY`, to each pixel's camera-relative offset. It loses precision the same way.
- **Load time:** one run took 20 s near home and 50 to 104 s at 1,000 to 20,000 km; an earlier run at night took 17 to 28 s at every distance. Not explained yet: to be measured (a route or GPS search from the spawn is the first suspect).

### Found on the way: duplicate building ids (a bug today)

Object ids are `unitNum · 65536 + n`, and `unitNum = type · 2³⁶ + …`. For any unit type above 0, that passes 2⁵³, where JavaScript numbers stop counting every whole number. In the world round the spawn of `harbor-falcon-42`, **40 countryside buildings have ids past 2⁵³ and 17 share an id with another building**. Ids name a building's interior and doors and travel over the network when you are inside one, so two farmhouses can be mixed up. This is wherever you are, not only far out.

## Proposal

1. **A new limit**, chosen from the questions below (recommended: 10,000 km each way, about 15 hours' flight from the middle to the edge at 665 km/h). Raising it is one constant; the work is in making everything correct out there.
2. **Texture coordinates relative to the polygon.** Textures repeat, so each polygon's coordinates can drop a whole number of repeats near its own position (the same for all its corners). Neighbours differ by whole repeats, so the picture doesn't change: near home it must stay within 0.1% of pixels (camera shots before and after). Both the per-frame path and the recorded meshes.
3. **The shader's noise without the camera's world position.** The ground noise's lattice hash becomes periodic (every 256 lattice cells); the CPU sends the camera's position wrapped to each noise's period in 64 bits (one `vec2` per frequency), and the shader adds that to the pixel's offset. Out there it is exact; near home the noise pattern changes once (a different hash), with the same character. Camera shots before and after, judged by eye.
4. **Ids that fit.** The ids of units above type 0 (highways, countryside, lanes) get a compact base below 2⁵³. Towns (type 0) keep theirs, so Port Meridian, the lessons' places and every town's interiors stay as they are. Countryside buildings get new ids, so what their id seeds (a farmhouse's interior, shop odds) changes: generator 36. A test holds every id in a large world unique and under 2⁵³.
5. **Keys and unit numbers** widened where the new limit needs it (`hkey`'s multiplier; `unitNum`'s ranges for chunks), with tests at the edge.
6. **The edge you can see**, at the new limit:
   - from 50 km out, a HUD line: "EDGE OF THE REGION · 48 km" (plain and short);
   - the border itself: a tall, faint, shimmering wall along the line, drawn only within a few km;
   - at the line, aircraft are turned back inward over a few seconds rather than stopped dead; on the ground you stop, with the same line on the HUD.
7. **Load time far out**, measured and fixed if it is ours.

### Technical shape

- `WORLD_LIMIT` stays the one constant; `LIM` in physics and sim as now. The border's warning and turn-back are in the sim (shared), so online and offline agree.
- Renderer: a section in `docs/RENDERER-DESIGN.md` for the texture and noise changes before code, as the rules ask.
- Versions: generator 36 (countryside ids); protocol 50 if the border's state is sent (likely not: it can be worked out from position).
- Tests: ids unique and under 2⁵³; keys unique at the edge; a world built at 9,000 km is deterministic like one at home; the border clamps and turns back; texture coordinates the same near home as before.

## Open questions

1. **How big:**
   - **10,000 km each way** (recommended): fits the keys and unit numbers as they are, after the id fix; about 15 hours from the middle to the edge at 665 km/h.
   - **30,000 km, Minecraft's size**: widen `hkey` and `unitNum` too (straightforward, but every unit's key changes shape, so more to test).
   - **As far as the numbers allow** (about 50,000 km, the players' `int32`).
2. **The edge's look:**
   - **A shimmering wall** like Minecraft's (recommended): faint, drawn only near it.
   - **Thickening haze**: the land fades into fog towards the edge, then the stop.
   - **A story reason**: "the edge of the grid region", no wall.
3. **The ground noise:**
   - **Periodic noise** (recommended): simple and exact out there; the pattern near home changes once.
   - **Keep today's noise exactly**: split the camera position into two parts and rebuild the lattice in the shader; more shader work, no visible change near home.
4. **The duplicate ids:**
   - **Fix them in this release** (recommended): generator 36; countryside buildings' interiors reshuffle once.
   - **A release of their own first**, before the bigger world.

v22.3 is not merged yet; this branch (`port-meridian-v22.4-bigworld`) starts from it.

## Decisions (2026-12-20)

1. **How big:** 30,000 km each way, Minecraft's size (`WORLD_LIMIT = 3e8` units). `hkey` and the ids are widened to fit; `unitNum` keeps its shape, because it seeds the world and must not move anything.
2. **The edge:** a shimmering wall like Minecraft's, drawn only within a few km. A HUD line from 50 km out. Aircraft are turned back inward; on the ground you stop.
3. **The ground noise:** periodic noise. The camera's position goes to the shader wrapped to each noise's period; the pattern near home changes once.
4. **The duplicate ids:** fixed in this release, generator 36.

## As built (v22.4)

- `WORLD_LIMIT = 3e8` (±30,000 km); `EDGE_WARN` (50 km) and `edgeDistance(x, y)` in world.js. Everything still stops 100 m inside (`LIM`).
- **Ids:** `idBase(num)` in world.js gives every unit's ids a base under 2⁵³: a town's (type 0) is its number as before; other types are packed after the towns, chunks within ±76,000 cells (30,400 km) and the rest within ±21,000. Buildings, props and parked cars use it. Round the spawn of `harbor-falcon-42` (15,356 buildings): 0 ids over 2⁵³ and 0 duplicates, against 40 and 17 before. Generator 36.
- **Keys:** `hkey` is `cx·2²⁷ + cy` (unique within ±67 million cells). The client's visibility, tile, tree, chunk, prop and ground-chunk keys use it (they were `ix·65536 + iy`, which wraps at 32,768 cells).
- **Aircraft:** `edgeTurn` in physics.js turns an aircraft within 300 m of the edge, heading out, back towards its heading mirrored off the edge, at up to 1.2 radians a second; the speed is kept. Cars and people stop at the clamp.
- **Drawing:** see RENDERER-DESIGN "v22.4". Texture coordinates drop whole 500-repeat steps per polygon (`uvShift`); the ground noise is periodic (`vnp`, 10 km) with the camera's position wrapped on the CPU; the light wave is sent relative to the wrapped camera.
- **The edge:** `drawWorldEdge` in game.js (blue stripes, 400 m tall, within 3 km); the HUD's town line reads "EDGE OF THE REGION · N KM" within 50 km.
- **Tests:** `edge.test.mjs` (6): the size and edge distance; keys unique at the edge; every building and prop id round home exact and unique; id bases near the edge in range and distinct, a town's unchanged; a world 25,000 km out built twice the same; an aircraft turned back at the edge with its speed kept, and a car stopped at it.
- **Checked by picture:** the 56 camera shots against v22.3: 48 within 0.1%; 8 over, up to 2.85%, all in the grass and lawn tint (the periodic noise's pattern), roads, pavements, buildings and facades unchanged. At 3,000 and 20,000 km the ground's squares are gone. At the edge: the wall by day and night, the HUD line, and walking into it stops you at the limit.
- **Load time far out** was not looked into: one spot at 20,000 km took 120 s to settle in the headless page (3,000 km: 13 s). Left for later.
