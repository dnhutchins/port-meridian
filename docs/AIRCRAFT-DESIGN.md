# Aircraft: models to match the vehicles

Status: **asked for by the owner on 2026-12-24** ("the same level of detail, with mid 1990s references"), after all seven road vehicles were done (`docs/VEHICLES-DESIGN.md`). **Built in v24.9; see "As built".** One release, all four aircraft. Release 2, below, was asked for on 2026-12-25 and **built in v25.3**.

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

# Release 2: cockpits and moving parts (v25.3)

Asked for by the owner on 2026-12-25: "the rest of the wings enhancements", the four things v24.9 left undone. Release 25.1 is another piece of work, so this keeps out of the roads, the world and the simulation.

## From the pilot's seat

Press V and the real cockpit is drawn round you, as in the road vehicles since v24.7. It replaces the two painted bars and the strip of text.

| | What is in it |
| --- | --- |
| Skyhopper | a panel with six round dials for the pilot, an engine dial and a radio stack in the middle; two yokes, a throttle, pedals; the cowling and the turning propeller ahead |
| Swift, Shadow | a two-seat flight deck: four screens, a console with two thrust levers, two yokes, a bulkhead behind |
| Kestrel | a small pod in the middle with six dials, a stick between the pilot's knees, a collective lever, pedals, glass down to the feet |
| Interceptor | one seat under the gold canopy: a glass with the horizon and the figures on it, two screens, a side stick and a throttle |

- **The instruments are live:** speed, height, heading, climb, bank and nose, throttle. The horizon is a ball that turns, as they were in the 1990s.
- **The controls follow yours:** yoke or stick, pedals, throttle, collective.
- **One file each,** `<type>-cockpit.glb`. Needles, figures and the compass card are in it once and the game puts them where `AIR` (`aircraft-shapes.js`) says each dial and screen is. The generator reads the same table.
- **From outside** the same file is what you see through the glass close by, in all four. The jet's and the Interceptor's glass was solid until now.

## What moves

- **Control surfaces:** ailerons, flaps, elevator, rudder; the Interceptor's elevons, canards and rudders. They are nodes of the close model with their hinge line in the file. Which way they go comes from how the aircraft is flying, so nothing in the simulation changes, and it holds for an aircraft without a pilot too.
- **Doors:** the light aircraft's and the helicopter's front door, the jet's airstair, the Interceptor's canopy with a ladder. They open while you get in and out, and you are seen doing it, as with cars.
- **The soft shadow** under a parked aircraft has the aircraft's outline, and so has the sun's flat one, where there were an eight-sided patch and an oblong.

## What must not change

- Nothing in `packages/`: speeds, handling, sizes, where you can board.
- The middle and far models keep their shape: only the close ones are cut.
- The old overlay and dark glass stay for a file that doesn't load.

## Done when

- Tests: the files match the generator; the pilot's eye is inside, sees out over the panel, and nothing of the cockpit comes through the hull; a surface moves the way it should.
- By eye: each from the seat by day and night, on the ground, climbing and banking; doors halfway; surfaces from behind; shadows from above.

## As built (v25.3)

| | close model | cockpit | cockpit's file |
| --- | --- | --- | --- |
| Skyhopper | 21,851 triangles | 8,193 | 194 KB |
| Swift, Shadow | 27,740 | 7,038 | 178 KB |
| Kestrel | 24,106 | 6,451 | 156 KB |
| Interceptor | 21,904 | 3,147 | 104 KB |

- The cockpits are read when the game starts, like the cabins: about 206 KB more to download, compressed.
- **The flaps** go down by themselves when a winged aircraft is low and slow, since the game has no key for them.
- **Getting in or out** takes 2.3 and 2.2 seconds to look at, up from nothing. As with cars, you have the controls from the first moment. Nothing is shown if you jump, or if the aircraft is moving fast.
- **The middle and far files changed a little:** the same shapes and triangles, with slightly different baked shade.
- **The Shadow** has the Swift's cockpit, colours and all.
- **Not done:** the passenger cabin of the jet behind its bulkhead (its side windows stay dark), rain or reflections on the glass, and switches that do anything.
