# The city, next level: joins, layers, buildings

Status: **agreed 2026-12-25. v25.0, v25.1 and v25.2 are built.**

## What the owner asked for

- Parking lots that join their roads properly. The starting lot's road comes in at an angle and the kerbs don't meet.
- More overpasses and underpasses, tunnels and layered ramps, as in real cities.
- More kinds of building, and more facades.

## What is there now (measured on harbor-falcon-42, misty-comet-81, foggy-falcon-44)

| What | Found |
| --- | --- |
| The airport drive | runs straight from a street's end to the lot, at whatever angle that gives, and 4 m on into it. Its pavements lie across the bays. |
| The airport lot's surface | on two of the three cities, seen from above, the airport's concrete covers part of the asphalt. The cause isn't known yet. |
| Ordinary parking lots | 53 of 126 have no way in drawn at all (14 of 36, 17 of 45, 22 of 45): the nearest road is too far from the lot's edge for the rule. |
| Lots with a way in | it is a strip the client paints (`lotDrive`). The world doesn't know of it, so the kerb and pavement run on across it unbroken. |
| House drives | about one in six meets its road at a slant (461 of 2,817). |
| Street ends | about one in eight (105 to 127 a town) meets no other road and simply stops. Some are downtown's grid, which is meant to run out past the last block. |
| Sharp junctions | few: 3 to 11 of about 430 side streets meet at under 40 degrees. |
| Bridges for roads | only where an interstate crosses something, in open country. In a town every road lies on the ground. |
| Tunnels | only the railway's. |
| Facades | four: brick, house, industrial, glass tower. A plain building is one box; a tower may have one setback. |

## The releases

### v25.0, Joins

1. **A way in is part of the world,** made by the generator from the lot's own place: where it leaves the road, how wide, which way. The client, the traffic and the map all read the same one.
2. **The kerb drops for it:** the pavement ramps down and runs across, the kerb stops either side, and the mouth flares.
3. **Every lot cars use gets one,** always square to its road. A lot too far from a road gets a short lane, or it becomes something else (a green, a plaza).
4. **The airport drive bends** so it meets the lot square on. The bays at the mouth go, and its pavements turn along the lot's edge.
5. **The concrete over the airport lot** is found and fixed.
6. **Street ends** outside downtown are finished: joined on, closed with a turning circle, or given a proper kerbed end.

### v25.1, Over and under

- **A road can have a deck.** Today's bridge rule belongs to the interstates; it becomes one any road can use, for cars, people, traffic, police, camera, shadows and map.
- **Overpasses:** in each city a few main roads go over others where they cross. Each town measured has about 100 main crossings with 70 m clear every way, and about 90 of those are near square.
- **The room it needs:** at 7.2 m clear and an 8% slope a full rise takes 90 m each side. Raising one road by half and sinking the other by half takes about 45 m each, so most of these will be split that way.
- What goes underneath: parked cars, storage, a market, fences.

### v25.2, Tunnels

- The ground is a sheet of heights, with no room for a hole through it. So a tunnel is a **covered cutting**: the road goes down in a walled trench, and a lid carries the street, park or square above.
- Lamps, tiled walls, portals, and echo on the engine sound. Two or three in a big city, none in a village.

### v25.3, The expressway

- Metro cities get a raised expressway round the downtown, joined to the city's roads by ramps, with one stacked junction where ramps cross at three levels.
- The biggest of these, and the one most likely to be split in two.

### v25.4, Shapes

- Buildings of more than one box: L and U plans, courtyards, a tower on a base, stepped tops, corner cuts, wings of different heights. Solid as drawn, with doors and insides as now.
- Roof gear, fire escapes, balconies, canopies and loading docks by kind.

### v25.5, Facades

- From four facades to about twelve: stone, stucco, concrete frame, ribbon windows, art deco, loft with big panes, mid-century panel, shopfront row, and others. No real building is copied.
- Each district leans to its own few, so parts of town look different.

## What it costs, and the risks

- **The generator's number goes up with every release,** and streets and buildings move. The story finds its places by rule, so saves go on, but each release needs the whole story played through again.
- **Frame time:** decks and shapes add triangles and shadows. Each release is measured before and after; the owner's F3 decides.
- **Height is the hard part.** Much of the code asks "how high is the ground here?" and expects one answer. v25.1 has to find every such place.
- **Traffic** has to know which level it is on where roads cross, or cars will stop for others 7 m below.

## The owner's answers (2026-12-25)

1. **Order:** roads first, then buildings, as above.
2. **The starting town changes too.**
3. **The expressway** is a ring round downtown with one stacked junction.
4. **Build v25.0.**

## As built: v25.0

- **How a mouth is found:** from places on the lot's edge, the nearest point of the road, so the line between them is square to the road. By a road's end or a junction it slides along the kerb, up to 14 m, and the paving runs a little aslant.
- **Counted on the three cities:** all 105 car parks have one (the few that couldn't became courtyards). House drives: 2,706 of 2,873. The rest face away from their road and keep a gravel track.
- **Street ends:** 62 to 73 a city are closed. Joining them on, or giving them turning circles, was tried by the generator before (`linkStreets`), and these are the ones where nothing fitted.
- **The concrete on the airport's lot:** the two surfaces were at the same height, so which showed depended on the camera. The concrete now leaves the lot out.
- **Cost:** a big city takes about 8% longer to build, in the same small steps.
- **Sharp junctions** (3 to 11 a city) are as they were.
- **Buildings move:** the airport's new road changes one early choice, and most buildings after it are placed anew. Streets stay, but for about a dozen a city.
- **Left for v25.4:** 2 to 5% of doors face another building's wall a metre or so away, as before.

## v25.1, Over: how it is to be built

**One change from the design above:** no road is sunk. The ground's height is worked out from the seed alone, before any town is built; a town's streets cutting into it would make heights depend on which towns are loaded. A full rise fits: 84 to 109 near-square crossings a city have 80 m clear each way.

- **The shape:** the upper road rises at up to 12%, eased at both ends, to a level deck with about 4.5 m clear over the lower road's carriageway and pavements. The ramps are closed embankments with retaining walls; the deck over the street is open, with parapets all along.
- **Which crossings:** chosen from the place and the seed, a few a city, main roads only, far from one another and from the airport, downtown's core and the starting lot. No other road may join on a ramp.
- **They don't meet:** the two roads have no junction, so no signal, no crossing and no turning there. Both must still be reachable another way.
- **One rule for height:** `playerGround(x, y, z)` answers for the deck when you're on it and for the street when you're under it, as it does for the interstates. Ramp walls are solid from the side.
- **Only the carriageway rises.** The pavements stay at street level beside the retaining walls, so buildings keep their places and their doors. No drive, car-park entrance or kerbside parking opens on a ramp.
- **Who must know the level:** cars, people on foot, traffic (only cars on its own level are in its way), parked cars, police and roadblocks, camera, shadows, headlights, both maps, the far view.
- **Checked by:** driving over and walking under each one in the sim, in several cities; traffic on both levels at once; pictures from the deck, the street and the air.

### As built: v25.1

- Six or seven in each of the four big cities counted, 26 in all, none with a street through its ramps.
- **People** walking along the upper road's pavement cross the street below without a crossing, as they do at a side street.
- **No lamps on the ramps or the deck:** those in the street would have stuck up through it.
- **Not done:** things underneath besides the street (a market, storage), and slip roads between the two levels; the expressway (v25.3) brings those.

## v25.2, Tunnels: how it is to be built

**One change from the design above:** nothing is dug out of the ground's heights, for the reason given under v25.1. A tunnel is an overpass upside down: the road has a level of its own *below* the ground, and the drawn ground has a hole where the ramps are open.

- **The shape:** a main road goes down an open ramp between walls, 64 m long, through a portal, under one to three streets, and up again. 70 to 300 m of it is covered, about 4.8 m clear.
- **Above it** the streets it used to cross run straight on, and between the pavements there is a strip of green with trees instead of a carriageway. The pavements and every door stay.
- **Which roads:** avenues and boulevards, straight and nearly level, where nothing joins on the ramps and other streets only cross the covered part. 9 to 20 such places in the cities measured; two or three are used, one of them downtown where there is room. Never on a road's overpass.
- **Who must know the level:** the same list as v25.1. On a ramp the road is the only level; over the covered part, the height you are at says which.
- **Inside:** tiled walls, lamps along both sides that burn by day too, and the engine's echo.
- **Checked by:** driving through and walking over in several cities, the walls, traffic on both levels, and pictures by day and night.

### As built: v25.2

- **Three in each of three cities counted, one in each of two others,** 70 to 300 m of it covered and about 6 m down. The ramps are 64 m, not 75: the streets are too close together for longer ones, and the slope stays under 12.5%, as on the overpasses.
- **None is downtown** in those five cities. The blocks there are too short for two ramps and a crossing between them.
- **Streets stay, and about 95% of buildings:** only the trees and what is placed after them differ.
- **The lamps** burn by day too, and at 30% while the city's power is out.
- **Police** come down the ramps after you, and one on the street above can't see you through the lid; nor can the helicopter.
- **Shadows and headlight pools** are laid on the level the car is on. On overpass decks they used to fall on the street below.
- **Not done:** marking them on the maps, real tiles on the walls (they are painted concrete), junctions or slip roads below ground, and tunnels through hills. Highways do cut through hills, but only for 5 to 80 m at a time.
