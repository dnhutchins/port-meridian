# The horizon: clearer air, a farther city, fuller streets

Status: **agreed 2026-12-27** (twice as clear, thinner far streets, in the order air, streets, city). Measured against v25.12, at VIEW DISTANCE: FAR, on the Intel HD 4600.

The owner: "push out the 880 m limit", and "include the traffic and walkers in the design too".

## What limits the view today

| Limit | Where | What it does |
| --- | --- | --- |
| The haze | fully closed at 820 m by night and 1,040 m by day, at street level | hides everything beyond. It opens as you climb (from 9 m up, fully at 150 m) |
| The detailed city (`DRAW_FAR`) | 880 m | real buildings, roads, trees (trees to 680 m); past it, plain blocks, streets and lamps |
| The plain far city | drawn only when the haze reaches past 910 m | so at street level by night it isn't drawn at all |
| The loaded world | 1,050 m, let go at 1,350 m | what `DRAW_FAR` can draw |
| Traffic | cars kept within 380 m, removed at 560 m | about 26 in a city |
| Walkers | kept within 260 m, removed at 360 m | about 40 in a city |

So **moving the 880 m limit alone changes nothing in the street at night**: the haze is closed before it. And with clearer air, the streets past 380 m would be seen to be empty.

## What was tried

Three throwaway copies, one seed, free roam. JavaScript time a frame in ms, median of 40; one run each, so a few ms either way is noise.

| | v25.12 | Haze open ×2 | City to 1,320 m, haze ×1.5 | City to 1,760 m, haze ×2 |
| --- | --- | --- | --- | --- |
| Street, day / night | 71 / 53 | 72 / 53 | 86 / 79 | 89 / 75 |
| Rooftop, day / night | 30 / 27 | 26 / 28 | 38 / 32 | 53 / 58 |
| 150 m up, day / night | 37 / 35 | 39 / 35 | 54 / 38 | 52 / 71 |
| Driving into the city, median / 99% | 28 / 72 | 29 / 79 | 34 / 97 | 33 / 114 |
| Memory of the page after that drive | 522 MB | 526 MB | 661 MB | 669 MB |
| Building and ground chunks waiting, mean | 34 | 31 | 80 | 137 |

- **The haze is nearly free, and gives most of the picture:** from a rooftop the next skyline appears. The far city was already being made; it was only hidden.
- **The farther detailed city costs time and memory** and shows less: past 880 m a block and a real building differ by a few pixels. What it buys is a hand-over that happens farther off.
- **1,760 m falls behind while driving** on this machine: four times the chunks waiting, and longer long frames. A fast card doesn't help there; it is processor work.

Traffic, in the simulation alone (time a tick, median). Reach and numbers were scaled together:

| Reach | Cars | Walkers | Time a tick |
| --- | --- | --- | --- |
| ×1 (now) | 32 | 44 | 2.4 ms |
| ×1.5 | 73 | 92 | 4.2 ms |
| ×2 | 128 | 160 | 14 ms |
| ×2.5 | 188 | 245 | 22 ms |

- Two thirds of the ×2 time is in the tick's own loops and the drivers' code, where every car looks at every other vehicle, parked ones included (about 680 downtown), and at every walker.
- **Only widening the ring empties the street you are in:** at ×2, 13 of 128 cars were within 380 m, against 23 of 32 now. Near and far need their own numbers.

## The proposal: three releases

Everything here applies at VIEW DISTANCE: FAR. NORMAL stays as v25.12, to the pixel and to the tick.

### 1. v25.13 Clear Air

- The haze closes at twice the distance at street level (1,640 m by night, 2,080 m by day). It still starts at 76 m, so distance still reads as distance.
- The far city is drawn down to the street. Its stand-ins, for towns not made yet, stay for the air only: at street level a town is shown when its real outline is ready.
- Rain, fog and storms keep their share of it: fog must still feel like fog.
- To check: the hand-over at 880 m from the street, now that it can be seen; lamps, crowns and beacons there; the glow over towns; the blackout, where a dark city must stay dark to the horizon.

### 2. v25.14 Full Streets

- **Two rings.** The near one is as now: same numbers, same distances. A new outer one keeps cars to 760 m and walkers to 520 m, thinner than the near one, topped up at its far edge where they are smallest.
- **They are real**, moved by the same rules, so a car seen far off is the one that reaches you. No look-alikes that must be swapped.
- **Neighbours from a grid.** A car asks only the squares around it for other vehicles and walkers. The answers must be the same as now: checked by running both for the same seed and comparing every position. This also speeds up NORMAL.
- **Outer cars do less:** no horns, pull-outs or crash checks with nobody near.
- **Drawing:** cars stay whole to 350 m, then the plain body out to the new edge, with head- and tail-lights as points after dark. Walkers past 85 m already use the lightest model.
- The client tells the simulation how full the streets are (an option of `createSim`, 1 by default). Tests, the story record and other callers see no change. Generator stays 51.
- Police, jobs and the story keep their own distances. To check: a closed street and a scene that halts traffic, with more cars queueing.
- **Budget:** at most 2 ms more a tick than now on the HD 4600 machine. If the outer ring can't meet it, it gets fewer cars, not a worse near street.

### 3. v25.15 Farther City

- `DRAW_FAR` becomes 1,320 m; trees follow to 1,020 m; the world loads to 1,490 m and is let go at 1,790 m.
- Its numbers come from one place (`reach.js`); today 8800 and 6800 are repeated in the tree shader and `tree-instances.js`.
- Making chunks past 880 m waits for everything nearer.
- About 140 MB more memory on a long drive.
- **1,760 m is not proposed.** It is a constant to try on the 3080 Ti once 1,320 m is in.

## Why this order

The haze shows the most for the least. It also shows the empty streets, so traffic comes next. The farther detailed city is last because after the first two it may not be needed: **the owner looks after v25.13 and again after v25.14.**

## What must not change

- The generated world, saves, the story, and NORMAL.
- The time from loading to playing.
- On the owner's machine the frame rate should hold; F3 decides.

## As built

### v25.13 Clear Air

- `airReach` in `reach.js`: twice as far in clear air, falling to no farther in full fog.
- Stand-in towns are left out at street level by how high the camera is (`guess` in `drawFarTowns`), so they come in with the climb.
- Found on the way: far lamps didn't follow the grid, so a lit cluster shone at the end of a blacked-out street. They follow it now, at FAR.
- Cost: none that could be measured on the HD 4600 machine.

### v25.14 Full Streets

- The outer ring is half as dense as the near one (1.5 times its number on three times the ground). Spread evenly, only one car and two walkers were in sight past 380 m from a street; so two in five go on the player's own road (`along`), and fewer at the first fill, or it starts full and thins out.
- "Out of sight" is a real test now: a building on the straight line. The near ring uses it too at FAR, because topping it up 330 m ahead could be seen.
- The grid alone took a third off today's tick, with the same result to the last digit.
- Outer cars run the full rules after all: it fitted the budget in the median (1.0 to 1.3 ms), and just about at the slowest one in twenty (2.1 to 2.2 ms).

### Farther City: not built

The owner looked at v25.14 on 2026-12-27 and cannot see the 880 m line, so the third release isn't wanted. (v25.15 and v25.16 became other things: cars that roll over, and shorter pauses.)

## Not known yet

- Any frame time on a fast card.
- What drawing 100 more cars and 120 more walkers costs; only their simulation was measured.
- Tunnels, the expressway and Cops & Robbers with a fuller street.
- How the haze looks at dusk, in rain and in the story's neon look.

## Questions for the owner

1. **How clear should the air be?** Twice as far (recommended), or more, which makes the city look smaller because you see out of it.
2. **How full should the far streets be?** Thinner than near you (recommended), or as full as near you, for about twice the outer cars.
3. **The order:** air, streets, city (recommended), or the 1,320 m city first.
