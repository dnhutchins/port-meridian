# Vehicles: a new set of detailed models

Status: **release 1, the coupe, agreed 2026-12-23 and built in v23.10 ("As built" at the end). Releases 2 to 5 are proposed, and wait for the owner's judgment of the coupe.** The measurements below were made against v23.6. Each release takes the next free version number when it is built.

## The look (the owner, 2026-12-23)

- **Take hints from real life.** Each vehicle starts from a real era and kind of vehicle: its proportions and habits of shape, never one maker's design or badge.
- **The coupe is a big-engined 1990s American sports car:** a long falling bonnet with a raised middle, wide rounded wings, the cabin set well back, a short tail, round lamps in oval housings, a wide low mouth, broad five-spoke wheels.
- To set the cabin back, the coupe's door, seat and glass move about 0.3 m rearward (`PROFILES.sport`, with a new `door` entry read by `doorSpan`). Only the client uses these.

## Why the lofted models look as they do

- **One curve makes the whole body.** `loftBody` runs a single cross-section from nose to tail, so the bonnet, wings, doors and bumpers are one soft tube. The nose and tail end in flat caps. No setting in the `LOFT` table can add a wheel-arch flare, a crease or a separate glasshouse.
- **Lamps, grille and gaps are coloured patches** laid on that surface, not shapes in it. A shut line is 2.6 cm wide; a real one is under 1 cm.
- **No shading in the corners.** Nothing darkens under the sills, in the grille or round the wheels.
- **The paint reflects a plain two-colour sky.** A car reads as a car largely by the horizon line across its sides, and there isn't one. Better shapes alone would still look like plastic.

## The method (tried on the coupe)

1. **Shells.** The lower body and the glasshouse are each one smooth surface that wraps right round the plan, so the nose and tail curve into the sides. A dozen curves describe a car: bonnet and roof line, waist, side section, nose and tail in profile.
   Glass lies only on the straight part of the glasshouse, below the roof's edge. That edge is a given line, and the roof grows from it; found by crossing two surfaces, it came out wavy. Pillars are bands of constant distance round the outline, so their edges follow the surface.
2. **Cuts by distance.** Doors, bonnet, lamps, grilles, windows and arches are outlines projected onto the shell. Triangles are split exactly on the outline, and each normal still comes from the smooth surface, so a cut never dents a highlight. Parts can be sunk in or coloured.
3. **Parts with depth:** lamp housings with lenses, spoked wheels with a brake disc behind, grooved tyres, mirrors, wipers, tail pipes, a door with an inner skin.
4. **Baked corner shading** in the vertex colours the files already have. It costs nothing at run time.
5. **A paint, glass and metal reflection** in the model shader: bright sky, a dark uneven skyline, dark road, a hard sun glint. No texture and no extra pass.

It stays plain JavaScript with no new dependency, and the files are still generated and checked against the generator.

## What the trial measured

| | Now | Trial coupe | Target |
| --- | --- | --- | --- |
| Triangles, close | 7,873 | 44,792 | 30,000 or fewer |
| File | 244 KB (79 KB zipped) | 1,317 KB (552 KB zipped) | about 500 KB |
| Time to generate | 0.1 s | about 5 s | |

What was left to do on it is done; see "As built".

**Not measured:** frame time on any real GPU. The trial ran on software rendering.

## Three levels of detail

At the starting car park, 5 vehicles are within 12 m and 67 within 40 m, so full detail everywhere is not an option.

| Level | Distance | Triangles | At the car park |
| --- | --- | --- | --- |
| Close (new) | to 12 m | up to 30,000 | 5 × 30,000 = 150,000 |
| Mid | 12 to 40 m | about 8,000, as today | 62 × 8,000 = 496,000 |
| Far | beyond 40 m | under 2,000, as today | as today |

Today those 67 come to about 536,000, so the total rises by about a fifth. All three come from the same curves. All the files load at the start, as they did.

## What must not change

- The size of each type (`TYPES`) and its wheels' place and radius. The simulation uses the sizes, so the generator version doesn't change. A door or seat may move where the shape needs it, through `PROFILES`.
- Node and material names the game reads: `body`, `door_driver`, `wheel_<axle>_<l|r>`, `paint`, `hub`, `glass`, `lamp_*`, `beacon_*`.
- `cars.test.mjs`: every roof clears the headrests and the tallest driver.
- Untextured parts keep a program with no texture branch (`MDP`).
- No real brands, and no design that copies a real car.

## Releases

1. **Coupe.** The shell builder, three levels, compact files (the reader learns quantized positions and normals), models zipped by nginx, the reflections, and the coupe finished. The other six keep their bodies but gain the reflections. **Stop here for the owner to judge the look and frame time.**
2. **Everyday.** The compact, the pickup and the van.
3. **Heavy.** The bus, the box truck and the tow truck.
4. **Cabins.** Seats, dashboard and wheel become part of the close model. Today they are drawn as plain boxes every frame, and clearer glass will show them up.
5. **Variety** (if wanted). Two or three bodies per type, picked from the vehicle's own number: a hatchback, saloon and estate for the compact, for example. They share a type's size, so nothing in the simulation changes.

Aircraft are drawn by separate code and are not included.

## Done when (each release)

- The client tests pass, with the model tests extended to three levels.
- `model-shots.mjs` before and after: four sides by day, at night, door open, and each change of level.
- `camera-shots.mjs`: nothing but vehicles changes.
- On the owner's machines, F3 at the starting car park before and after: the Intel HD 4600 and the RTX 3080 Ti.

## As built: v23.10, the coupe

- `dev-tools/shell.mjs` is the builder (shells, cuts, outlines, baked shade); `dev-tools/coupe.mjs` is the car. `coupe({ level })` samples one description at three finenesses (`LEVELS`).

| Level | From | Triangles | File | As served |
| --- | --- | --- | --- | --- |
| `sport.glb` | 0 m | 29,400 | 571 KB | 279 KB |
| `sport-mid.glb` | 12 m | 9,377 | 219 KB | 91 KB |
| `sport-far.glb` | 40 m | 1,842 | 57 KB | 20 KB |

- **Slivers.** Cutting a grid on a dozen outlines left thousands of thin triangles beside the lines. A corner that a line passes close by is now moved onto it (`snap`), which took a sixth off the close model.
- **Pillars and the grid.** The glasshouse has columns exactly at the pillars' edges (`at`). The far model has no cuts there at all: its windows are whole cells.
- **One shade for all three.** The lesser levels take their baked shade from the close one's triangles. Shaded by its own, a coarse body puts its hollows in the dark.
- **The car you drive is always the close model.** The camera follows at 14.8 m, past the change at 12 m.
- **The middle model keeps the door and see-through glass,** because the cabin is drawn inside a car up to 32 m (60 m with somebody in it).
- **Compact files** for all seven vehicles: positions in 16 bits, normals in 8 (`KHR_mesh_quantization`), nearly a third off the other six.
- **Fewer draws.** Primitives drawn alike are written side by side and drawn as one: 22 for the coupe (30 before), 17 for the compact (30 before).
- **Not done:** the close model isn't used for the shadow pass at lower detail, and close files aren't loaded later than the rest.
