# Aircraft: models to match the vehicles

Status: **asked for by the owner on 2026-12-24** ("the same level of detail, with mid 1990s references"), after all seven road vehicles were done (`docs/VEHICLES-DESIGN.md`). **Built in v24.9; see "As built" at the end.** One release, all four aircraft.

## What there was

The four aircraft were drawn by hand-written code, polygon by polygon, on every frame: flat wings, box lamps, a few hundred faces. They had one level of detail, solid dark glass and nobody at the controls.

## The four

Each starts from a kind of aircraft of the mid 1990s: its proportions and habits of shape, never one maker's design, outline or badge.

| | Starting point | What it has |
| --- | --- | --- |
| Meridian Skyhopper | a mid-1990s four-seat, low-wing light aircraft with fixed gear | three-blade propeller and spinner, cowling with inlets, wheel spats, tapered wing with dihedral, flaps and ailerons, a swept fin, a cabin with four seats |
| Meridian Swift (and Shadow, in black) | a mid-1990s light business jet | a pointed nose and wrapped windscreen, oval cabin windows, an airstair door, a swept wing with winglets, two fan engines on the tail, a T-tail, gear that goes up |
| Meridian Kestrel | a mid-1990s five-seat single-turbine helicopter | a big glazed nose, a three-blade rotor with its hub, an exhaust and engine deck, a tail boom ending in a shrouded fan, skids on bent tubes |
| Meridian Interceptor | a mid-1990s stealth demonstrator, with the warp drive the game gave it | a chined body, a cropped delta, canards, canted fins, a gold-tinted canopy, saw-toothed panel lines, two nacelles and the drive's ring |

## The method

As for the vehicles: `shell.mjs` and `fittings.mjs`, three levels from one description, baked shade, whole-number files. What is new:

- **A hull**, a shell that runs from nose to tail with a section at each place, and answers the same questions as the vehicles' shell, so panels, glass and seams are cut the same way.
- **Lifting surfaces:** a real aerofoil section, thick at the root and thin at the tip, with the control surfaces' gaps in it.
- **Pods** turned about the length: engines, spinner, nacelles.
- **Moving parts are nodes** the game turns or hides: `prop`, `rotor_main`, `rotor_tail`, `gear`, and the wheels.
- **Lights are materials** the game switches: navigation lamps, strobes, the landing lamp, the Interceptor's glow.
- **The pilot is seen** through the glass in the light aircraft and the helicopter.

Levels: up to 30,000 triangles close, 10,000 in the middle, 2,000 far. The changes come further out than a car's, at 20 m and 70 m: an aircraft is two to four times a car's size, and there are few of them.

## What must not change

- Sizes, speeds, handling and the places people board: nothing in `packages/`. Generator 42 stays.
- The old drawing stays as the fallback for a file that doesn't load, as the vehicles' does.
- What cartridges put on a helicopter: its colour, `mark`, `spot`.

## Done when

- The model tests cover all four at three levels.
- Before and after, by eye: four sides, night, on the ground and flying, each level.
- The camera shots change nowhere but at aircraft.

## As built: v24.9

| | Close | Middle (20 m) | Far (70 m) |
| --- | --- | --- | --- |
| Skyhopper | 21,132 (402 KB) | 7,092 (164 KB) | 1,272 (44 KB) |
| Swift, Shadow | 27,378 (519 KB) | 9,406 (214 KB) | 1,836 (58 KB) |
| Kestrel | 23,390 (433 KB) | 6,290 (139 KB) | 1,356 (42 KB) |
| Interceptor | 22,164 (408 KB) | 8,354 (178 KB) | 1,580 (48 KB) |

(File sizes on disk; nginx zips them.)

- **The one you fly is always the close model,** as with cars.
- **The jet's and the Interceptor's glass is dark:** nobody is seen in them. Only the light aircraft and the helicopter have a cabin inside.
- **The light aircraft's gear stays in sight** in flight. It used to vanish above 2.5 m, though it is fixed gear.
- **Not done:** doors that open, control surfaces that move, and new views from the cockpit, which is still the game's own overlay. The soft dark patch under a parked aircraft is still the old eight-sided one.
