# The city, next level: joins, layers, buildings

Status: **agreed 2026-12-25. v25.0, v25.1, v25.2, v25.4, v25.5, v25.6 and v25.7 are built: the design is finished.** (v25.3 went to the aircraft's cockpits, so the later ones moved up a number.)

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

### v25.4, The expressway

- Metro cities get a raised expressway round the downtown, joined to the city's roads by ramps, with one stacked junction where ramps cross at three levels.
- The biggest of these, and the one most likely to be split in two.

### v25.5, The stack

- The stacked junction on the expressway, with a raised link out toward the interstate.

### v25.6, Shapes

- Buildings of more than one box: L and U plans, courtyards, a tower on a base, stepped tops, corner cuts, wings of different heights. Solid as drawn, with doors and insides as now.
- Roof gear, fire escapes, balconies, canopies and loading docks by kind.

### v25.7, Facades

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
- **Left for the building shapes (v25.6):** 2 to 5% of doors face another building's wall a metre or so away, as before.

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
- **Not done:** things underneath besides the street (a market, storage), and slip roads between the two levels; the expressway (v25.4) brings those.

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
- **On the maps** since v25.17 (`drawTunnels` in `big-map.js`).
- **Not done:** real tiles on the walls (they are painted concrete), junctions or slip roads below ground, and tunnels through hills. Highways do cut through hills, but only for 5 to 80 m at a time.

## v25.4, The expressway: how it is to be built

Status: **agreed 2026-12-25,** as two releases, and with a ring that meanders (owner: "not a circle, the ring should meander and curve around things, like they do when being built in existing cities"). Measured on four cities (harbor-falcon-42, misty-comet-81, foggy-falcon-44, g7).

- **Split in two,** as allowed for above. v25.4 is the ring and its ramps. The stacked junction needs a second raised road to cross, so it comes next, with a link from the ring out to the interstate; shapes and facades move back one number.
- **Where it runs:** once round downtown, but not at one distance from it. The route is searched for: each step outward or inward has a cost, and it is dear to go through a park, a square, the station, the airport or the railway, or to run along above a street; a slow drift, from the seed, makes it wander where nothing is in the way. So it swings out round what was there before it, and in again. No bend is tighter than a car can take at speed.
- **The road:** two carriageways side by side, one way each, two lanes each, with a barrier between and parapets outside, on columns. The deck follows a smoothed line over the land, with at least 4.5 m clear over every street.
- **Underneath** the streets run on as they are. Columns stand clear of the asphalt. The strip has no houses in it.
- **Ramps:** four to eight, on and off in both directions where they fit, spread round the ring. Each comes down beside the deck and ends at a street. The lower 60 m or so has solid ground under it, so nothing may cross there: 7 to 16 stretches in each city are long enough once dead-end streets are shortened, and 4 to 10 without that. (Some of the longer ones could take two.)
- **What it costs the city:** 110 to 230 buildings stand in the strip today, nearly all houses. They go, and some dead-end streets get shorter. Avenues, through streets and downtown stay.
- **Which cities:** the metros only, the starting town among them.
- **Next, v25.5:** the stacked junction, with the link to the interstate. Then shapes (v25.6) and facades (v25.7).
- **How it is known:** the raised roads have an index of their own, beside the streets' one. Whatever asks about streets (pavements, doors, lamps, story addresses) doesn't see them; only a ramp's last metres are in the streets' index, and join there. Level is found by height, as on overpasses.
- **Order:** laid after the streets and before overpasses and tunnels, which keep clear of it, and before any building.
- **Traffic, the route finder, police, the camera, shadows and both maps** have to know it, by v25.1's list. Traffic goes about twice as fast there, as on an interstate.
- **As built (v25.4):** as above, but for these:
  - No dead-end street had to be shortened: there are enough places for ramps without it. Five to eight are built, the rarest kind (on or off, each way) chosen first.
  - If a route has no way on and off in both directions, another is tried, up to six; a city where none has would get no expressway. All six cities checked got one.
  - In a big city most buildings moved, not only those in the strip: lots are filled in turn from one row of random numbers.
  - Lamps stand on the barrier. There are no exit signs yet.
- **Checked by:** a lap each way and every ramp driven in the sim on several cities, traffic on it and under it, a chase, the story played through, and pictures from the street, the deck and the air, by day and night, with the frame time before and after.

## v25.5, The stack: how it is to be built

Measured first: the interstate runs 130 to 215 m outside three of the four starting cities looked at, about 1 km from the ring, and one of the city's own highways meets it there at an interchange. In the fourth it is 3 km further out.

- **The link** is a raised road like the ring: two carriageways, two lanes each. It leaves the ring at the stack, winds out through the suburbs by the ring's own rules (round parks and squares, not along above a street), and comes down on an avenue beside the highway that has the interchange. The interstate itself is not touched: it belongs to another part of the world, which loads on its own.
- **Where no interstate is near,** the link goes to a highway that leaves the city.
- **The stack:** all four ways between the ring and the link, without a stop. The two right turns stay outside the ring. The two left turns leave or join on the ring's inner side and fly over it, one over the other: street, ring, first flyover, second flyover.
- **Room it needs:** the flyovers climb beside the ring for about 200 m each way, so no street ramp stands there on the inner side.
- **Order of choice:** ring, then stack and link, then the street ramps round them. If a ring has no place for a stack another ring is tried; a city where none has keeps its plain ring.
- **Checked by:** every way through the stack and both ways along the link driven in the sim on several cities, the clear height wherever two roads cross, traffic, routes, a chase, the story, and pictures.

### As built: v25.5

- **In all six cities checked.** The link is 710 to 1,070 m long and the top flyover 19 to 21 m up. In four it lands 330 to 590 m short of the interstate's interchange; in misty-comet-81 no interstate is near, and in a1 no landing by the right highway left room for the ramps.
- Planning takes 0.1 to 2 s when a city is built.
- The highway with the interchange comes first; if no landing beside it can be reached, another highway is used, even one that only leads to the next part of the city.
- Lamps have one arm on the flyovers and two on the link. The two right turns have none.
- **Not done:** exit signs, and slip roads straight onto the interstate.

## v25.6, Shapes: how it is to be built

Measured first (harbor-falcon-42, 6,879 buildings): about 1,350 plain blocks averaging 17 by 16 m, 1,840 small ones with a pitched roof, 1,300 houses, 260 sheds and 60 towers. All are one box; a tall tower is drawn with a setback, but is solid as one box to its full height. Of 5,983 doors, 88 face a wall: 85 are garden sheds and three are churches, whose steeple stands before the door.

- **A building keeps its plot.** Its shape is worked out last, from its place and the seed, and fills the same rectangle to the same height. So no street, lot or tree moves, and whatever asks only for the rectangle goes on working.
- **Wings:** a building may have a list of boxes. Walls, roofs, landing aircraft, the camera, sight lines, shadows, maps and the far view all go by that list, so it is solid as drawn.
- **The front wall stays,** whole and on the plot's edge, and so does every wall with shopfronts. The two exceptions are a forecourt in front of flats and a house's recess beside a front wing: the door moves in with the wall.
- **By kind:** towers get a base, steps, two shafts or cut corners. Blocks get an L, a U, a courtyard with a way through, a lower end or set-back top storeys, and shops on a corner may have it cut off. Sheds get a lower part. Houses get a wing with its own gable.
- **Fixed to them,** drawn only near: fire escapes, balconies, loading doors and roof plant.
- **Checked by:** the same plots, roads and lots as v25.5; every wing inside its plot and standing on something; solid and open where it should be; every door reachable; courtyards entered; the story; pictures and frame time.

### As built: v25.6

- **Nearly half of all buildings** have a shape (3,026 of 6,879 in harbor-falcon-42).
- **Left plain:** the airport's buildings but its tower, shops that stand alone, banks, malls, schools, terraces, and every building with a model of its own.
- **Insides are as before.** They are laid out for the whole plot, so a U's rooms can be larger than its wings.
- **Canopies** are the ones over the doors, as before, and a roof over loading doors.
- **Garden sheds** turn to a free side. A church is entered at the foot of its steeple.
- **Cost:** 3 to 8 ms a frame on an Intel HD 4600, where a frame takes 72 to 101 ms, and 63 MB of building meshes in view instead of 45.

## v25.7, Facades: how it is to be built

- **Drawing only.** What a building wears changes nothing it does, so it is the client's: worked out from the building's place, its kind and its district (`apps/client/src/facades.js`). No building moves, the generator's number stays, and the page and the far worker get the same answer.
- **Eight new walls,** which makes twelve: stone, stucco, concrete frame, ribbon windows, art deco, loft, mid-century panel and shopfront row. Each brings its own few colours; brick, siding, sheds and glass towers keep theirs.
- **By district:** each kind of area has a pool, and each district leans to its own first, second and third choice from it. Downtown and the industrial yard do so by areas of 160 m. A row of terraced houses is alike all along.
- **One table for near and far.** Where a wall's windows are is written once, and the texture, the real openings close by, the fine grain and the far shader all read it. Before, the same numbers stood in four places.
- **Whole storeys only:** a top that cuts a row of windows needs a second texture without windows. Only stucco gets one, as many small blocks end so; the others go on buildings of whole storeys.
- **The far shader** had three bits for the style. A fourth goes in the texture mode's byte.
- **Left as they are:** banks, malls, schools, stores, the airport, car parks and every building with a model of its own.
- **Checked by:** a test that every wall's texture, openings and far windows agree; pictures near and far of each; the change from near to far; six cities' spread of styles; frame time against v25.6.

### As built: v25.7

- **Districts lean, they don't repeat:** about 44% of a district's buildings take its first choice, 26% its second, 16% its third, and the rest any of the pool.
- **Houses** wear siding, brick or stucco; about one shed in seven is a brick loft.
- **A third of the starting city's buildings** wear one of the new eight (2,266 of 6,879 in harbor-falcon-42).
- **Near and far agree:** the far shader's colours are the textures' measured means, and a test holds them to it. A town drawn from its far record and the same town loaded differ by no more than 3 levels of 255 in average colour.
- **Cost:** none measured on an Intel HD 4600. Frames are as fast as v25.6's or up to 4 ms faster, and building meshes in view take 49 MB instead of 63, because six of the eight need no ledge at each floor. Making the eight textures adds about a quarter of a second to the start.
- **Not done:** heavier cornices on the rows, and facades for the buildings left as they are.
