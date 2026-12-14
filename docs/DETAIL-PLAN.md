# Detail plan: more detailed models, meshes and textures

Status: **agreed 2026-12-14.** v21.7 is the first release of this plan. It follows a review of `main` at v21.6 and the method of `docs/RENDERER-DESIGN.md`.

## Where detail stands (v21.6)

Detail is capped by how things are drawn, not by how many triangles the GPU can take. A street-level frame is 120,000 to 160,000 triangles.

| Area | Today | What holds it back |
| --- | --- | --- |
| Vehicles | A side profile stretched across the width with bevelled edges, 20-sided wheels, flat colours, no textures. | Rebuilt on the CPU every frame, so each added triangle costs frame time. |
| People | Limbs are tapered prisms with 6 or 8 sides. | Rebuilt every frame. |
| Buildings | Kept on the GPU. Flat walls; windows painted on a 256-pixel texture covering four bays by four floors. | No depth at windows and doors; few texels at street level. |
| Ground | Kept on the GPU. Road texture repeats every 6 m (about 43 texels per metre). | Blurs close to the camera. |
| Textures | 25 materials made by code at 256 by 256, 12.5 MB in all. | Built on the main thread at start-up. |
| Shading | Every face is flat: the pixel shader derives the surface direction from the triangle. | Curved things look faceted however many triangles they have. |
| Lights | One sun or moon plus ambient. Lamps and headlights draw a glow and a pool on the ground. | Nothing lights walls, cars or people. |
| Shadows | Flat shapes on the ground plus contact shading in the finishing pass. | Nothing shadows a wall, a car or itself. |

## Decision: models come from files

Decided 2026-12-14: vehicles, people and props load from model files in glTF. The ground, buildings and trees stay built by code. Models must not carry real brands or copy recognisable real car designs.

Still to decide before v21.11:

- **Where the models come from:** free CC0 packs (for example Kenney's Car Kit or Quaternius's LowPoly Cars, both simple stylised sets), bought royalty-free packs, or models made for the game.
- **The look to aim for:** stylised and clean, or closer to realistic.
- **A download budget** per model and for the whole set.

## Releases

| Release | What ships | Does the picture change? | Judged by |
| --- | --- | --- | --- |
| v21.7 Clean-up | Checks on pull requests, project notes, documentation pass, software-renderer leftovers removed, story script arguments, lamps only on driven vehicles, memory on F3. | Only parked cars' lamps at night. | Tests; the first passing run of the pull-request check. |
| v21.8 Vehicles as instanced models | Each vehicle type recorded once, kept on the GPU, drawn per instance. Wheels and doors are parts. The current drawing stays behind a switch. | No. | Camera shots within 0.1% of v21.7; no more CPU time per frame while driving. |
| v21.9 Props and building extras | Street furniture, fences, lots, entrances and signs kept on the GPU. Knocked-over props as instances. | No. | The same two checks. |
| v21.10 Per-pixel light | Vertices carry their own surface direction and a smooth flag. Baked face shading retired on retained geometry. | Slightly: curved shapes shade smoothly. | An approved before-and-after sheet; frame time on a real GPU. |
| v21.11 First model file | A glTF reader, model textures, a model viewer page, one car loaded from a file with the built-in car as fallback. | Yes: one car. | The look approved in the viewer and on the street. |

After v21.11, in order: the other vehicles, depth and sharper textures on near buildings and ground, shadows and local lights, then people (rigged model files, which need skinning in the shader).

## v21.8 in detail

Its bar is "not slower": it exists to make loaded models possible.

- Write the design as step 4 of `docs/RENDERER-DESIGN.md` and agree it before code.
- A model drawing path: per instance a position, heading, pitch, roll, paint colour, lamp state and fade. Sun shading from the turned surface direction, as for ground and building meshes.
- A recording mode for the vehicle drawing code that ignores the camera. Today it draws only the flank facing the camera, picks the near or simple shape by distance and adds the cabin only up close.
- A model table: one mesh per vehicle type and detail level, built on first use, rebuilt after a graphics reset.
- Paint as a per-instance colour, so one mesh serves every colour and dent level.
- Parts with their own movement: four wheels (spin and steer) and the driver's door. Hub styles are separate small meshes.
- Lamps, the bus sign and the wrecked look switched per instance.
- The driver, the cabin interior and aircraft stay on the current drawing in this release.
- A switch, `__pm.vehInst`, and a picture check script in the style of `far-check.mjs`.

Main risk: the current code avoids overlapping surfaces by skipping what faces away. Drawn all at once, door lines and trim sit a few hundredths of a unit above the body and could flicker.

## v21.9 to v21.11 in outline

**v21.9:** street furniture, fences and lots join the retained chunks; entrances, shop signs, roof signs and tower beacons join the building meshes; knocked-over props become instances. People stay on the current drawing until rigged model files replace them.

**v21.10:** mesh vertices carry their own surface direction and a smooth flag; the pixel shader lights from it where the flag is set and from the triangle elsewhere; baked face shading is dropped for everything kept on the GPU. This lands before a model file does, because model files arrive with smooth surface directions.

**v21.11:** a small reader for binary glTF with no library (meshes, part tree, materials, embedded textures); conversion from metres with Y up to the game's 0.1 m units with Z up; a naming rule for wheels, doors, lamps, the paint surface and lower-detail versions; a second texture set beside the 25 built-in materials; a viewer page under day, dusk and night light; model files in `apps/client/public/models/` with a `CREDITS.md` naming each file's source and licence; the sport coupe loaded from a file.

## How each release is checked

1. A branch off `main` named for the release. Nothing goes to `main` directly.
2. New drawing sits behind a debug switch, with the current drawing kept for comparison.
3. All three test suites pass.
4. Fixed camera shots are compared with the previous release. Releases that should not change the picture stay within 0.1% of pixels.
5. The CPU profile is run before and after in the same scenes.
6. A zip, a before-and-after sheet and a summary with caveats.
7. F3 is read on a real GPU, then the branch is merged.

## Known issues held for later

- Parked pickups and vans in neighbouring bays can overlap (seen at the airport car park, seed `harbor-falcon-42`). The fix changes the generated world, so it waits for the next release that bumps the generator version.
- JavaScript memory was about 516 MB standing downtown at v21.6. F3 shows it from v21.7; watch it over a long drive.
- `game.js` is one 525 KB file. Split it by subject as the model work touches each part.
