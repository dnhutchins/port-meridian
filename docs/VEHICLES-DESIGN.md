# Vehicles: a new set of detailed models

Status: **releases 1 (the coupe, v24.3), 2 (the compact, the pickup and the van, v24.4) and 3 (the bus and the trucks, v24.5) are built; see "As built" at the end. The owner judged the coupe and then the everyday three on 2026-12-24 and asked for the rest.** Release 4, the insides, is built too (v24.7). So is release 5, two or three bodies a type (v24.8). The measurements below were made against v23.6.

## The look (the owner, 2026-12-23)

- **Take hints from real life.** Each vehicle starts from a real era and kind of vehicle: its proportions and habits of shape, never one maker's design or badge.
- **The coupe is a big-engined 1990s American sports car:** a long falling bonnet with a raised middle, wide rounded wings, the cabin set well back, a short tail, round lamps in oval housings, a wide low mouth, broad five-spoke wheels.
- To set the cabin back, the coupe's door, seat and glass move about 0.3 m rearward (`PROFILES.sport`, with a new `door` entry read by `doorSpan`). Only the client uses these.

## Why the lofted models looked as they did

(The last of them went in v24.5, with `loftBody` and the `LOFT` table.)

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

Aircraft are drawn by separate code and are not included. (Done in v24.9: `docs/AIRCRAFT-DESIGN.md`.)

## Done when (each release)

- The client tests pass, with the model tests extended to three levels.
- `model-shots.mjs` before and after: four sides by day, at night, door open, and each change of level.
- `camera-shots.mjs`: nothing but vehicles changes.
- On the owner's machines, F3 at the starting car park before and after: the Intel HD 4600 and the RTX 3080 Ti.

## As built: v24.3, the coupe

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

## As built: v24.4, the compact, the pickup and the van

| | Starting point | Close | Middle | Far |
| --- | --- | --- | --- | --- |
| Compact | a 1990s Japanese economy saloon | 23,885 (223 KB as served) | 8,732 (87 KB) | 1,541 (17 KB) |
| Pickup | a 1990s American full-size, extended cab | 24,795 (227 KB) | 9,996 (93 KB) | 1,858 (19 KB) |
| Van | a 1990s American panel van | 27,739 (242 KB) | 9,235 (89 KB) | 1,796 (18 KB) |

- **`dev-tools/fittings.mjs`** is what the vehicles share: a skin laid from a list of outlines, lamps, bars, mirrors, wheels, wheel openings and the shade. The coupe uses it too.
- **The van is one shell.** Its outline draws back with height, over the bonnet and up the windscreen, so the sides run unbroken from sill to gutter. The panels are pressed into the surface itself, not cut into it. A bus or a truck's cab can be made the same way.
- **Thinning.** Each level is cut from the fine grid, then corners are merged where the surface is flat enough that it can't be seen, never across an edge between materials or a crease. The middle and far levels are the same body thinned harder.
- **The shade was wrong** in v24.3 wherever window trim was left out of it. Fixed for all four.
- **Moved to fit:** the pickup's and the van's seats, and the foot of the van's windscreen (`PROFILES`), and the headlamps (`HEADLAMPS`).

## As built: v24.5, the bus, the box truck and the tow truck

| | Starting point | Close | Middle | Far |
| --- | --- | --- | --- | --- |
| Bus | a 1990s city transit bus | 28,270 (226 KB as served) | 9,394 (80 KB) | 1,856 (17 KB) |
| Box truck | a 1990s medium-duty truck with a roll-up box | 26,508 (222 KB) | 9,310 (71 KB) | 1,826 (16 KB) |
| Tow truck | the same family of cab with a wrecker's body | 25,758 (218 KB) | 9,895 (90 KB) | 1,982 (20 KB) |

- **The bus is one shell,** like the van. Its seats, poles and floor are part of the close and middle models, seen through the windows; the driver's seat, dash and wheel are still the game's own (release 4).
- **One cab builder serves both trucks,** from a list of measures. The load box and the wrecker's gear are built parts behind it; the wrecker's body is a second shell.
- **Paired rear tyres** turn as one node, as before.
- **Moved to fit:** both trucks' seats, doors and windscreens (`PROFILES`), all three's headlamps (`HEADLAMPS`), and where the bus's and the van's cabins end (`front`).
- **Fixed in the shared code:** a sunk part's wall was also built along edges inside it, where both ends happened to lie on its outline.
- **Not tried:** the glass of the bus is see-through at every distance at which the cabin is drawn, and it has the most of it. If a street with several buses is slow on a weak card, look there first.

## Release 4: the insides (v24.7, agreed 2026-12-24)

**What it had to do**

- Replace the plain boxes drawn every frame with models, without moving the drivers, whose places the tests hold.
- Stand up to being looked at from the driver's seat. First person showed a painted dashboard over an empty view.
- Fit every body, and the variants of release 5, without being shaped by hand each time.

**As built**

| | Furnished | Plain (others, beyond 14 m) | What is its own |
| --- | --- | --- | --- |
| Compact | 10,390 triangles | 2,202 | a rear bench and shelf, a floor lever |
| Coupe | 10,050 | 3,018 | reclined seats, a high tunnel, a carpeted tail |
| Pickup | 9,717 | 2,008 | a bench with a middle seat, a column lever |
| Van | 11,295 | 2,680 | an engine cover, a bulkhead and grille, a ribbed load floor |
| Bus | 7,644 | 1,962 | a driver's stand, a farebox, lined sides, ceiling lamps |
| Box truck | 10,845 | 2,058 | pedestal seats, a tall lever, a cab radio |
| Tow truck | 11,027 | 2,096 | the same, with a rear window |

- **Files of their own,** not part of the close model as first proposed: a cabin is seen from much further than the close body is drawn, and the middle body stands round it as well.
- **The lining is the body's own skin turned inward,** cut at the same windows. Only the furniture is described, and it is placed from the driver's spots.
- **A test shuts it in:** from each point inside, most directions must meet the body.
- **Not done:** the mirrors don't reflect, the radio and the pedals don't do anything, and the driver's hands don't follow the wheel as it turns.

## Release 5: variety (v24.8, agreed 2026-12-24)

Two or three bodies for each type, so a street isn't one saloon in many colours.

| Type | As now | Beside it |
| --- | --- | --- |
| Compact | saloon | hatchback; estate |
| Coupe | hard top | roadster, its roof off |
| Pickup | extended cab | regular cab with a long bed; extended cab with a canopy over the bed |
| Van | panel van | window van with rows of seats; panel van with a roof rack and ladders |
| Bus | city bus | coach: one door, lockers low down, dark glass |
| Box truck | dry box | refrigerated box; stake-sided flatbed |
| Tow truck | wrecker with a boom | carrier with a flat deck and a wheel lift |

**What they share.** A type's length, width, wheels, axles, driver's door, driver's place and headlamps. The simulation knows types only, so nothing in it changes: the same speeds, the same collisions, the same prices. The world generator doesn't know of bodies either (it stays at 42).

**Which one a vehicle is.** From its own number, so it is the same each time it is seen: a parked car's from its place in the world, a car in traffic from its id. A car that is bought keeps its body in the garage. Cars saved before this release, and police cars, have the first body of their type.

**How they are made.** The same builder with a different upper body, not a copy of it. The lining inside follows each roof by itself (release 4). Where two bodies have the same cab they share the same interior file.

**What it costs.** About twice the models to download. The first body of every type loads as before; the others load after them, and until one is in, the first stands in for it.

**As built**

| | Close | Middle | Far | Inside |
| --- | --- | --- | --- | --- |
| Compact: hatchback | 23,573 | 8,346 | 1,677 | 10,656 |
| Compact: estate | 23,883 | 8,510 | 1,599 | 10,824 |
| Coupe: roadster | 23,484 | 7,627 | 1,682 | 8,250 |
| Pickup: regular cab | 23,599 | 9,410 | 1,870 | 9,483 |
| Pickup: canopy | 26,527 | 10,198 | 1,998 | the extended cab's |
| Van: window van | 27,677 | 9,159 | 1,842 | 13,965 |
| Van: ladder rack | 28,055 | 9,311 | 1,872 | the panel van's |
| Bus: coach | 26,222 | 8,616 | 1,594 | 7,178 |
| Truck: refrigerated box | 26,460 | 9,270 | 1,838 | the box's |
| Truck: stake bed | 27,394 | 10,346 | 1,982 | the box's |
| Tow truck: car carrier | 21,962 | 8,019 | 1,482 | the wrecker's |

- **The first bodies' files didn't change** by a byte.
- **Download:** 4.1 MB more as served, on top of 3.3 MB for every model there was, people included.
- **No more draw calls:** each part of each vehicle was a draw of its own already. The car park at the start takes 2,079 with the bodies and 2,072 without.
- **The roadster** is drawn with its inside as far off as an occupied car (60 m): there is no roof to hide an empty shell. Beyond that a dark cockpit and the seats' tops are part of its far model.
- **The middle level** may have 10,500 triangles now (10,000 before): the canopy and the stake bed need a little more. The window van's inside is the largest, for its three rows of seats.
- **Shade and thin things:** posts, boards and door bars close to a flat panel blacken it when the shade is worked out at its few corners. They are added after the shade.
- **Not done:** no body has a different length, height or weight, a bought car can't change its body, and the messages still say "Box Truck" when you get into a stake truck. The garage's list does name the body.
