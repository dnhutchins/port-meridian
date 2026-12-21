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
