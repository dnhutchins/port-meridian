# Port Meridian v21.0 — The Blackout


## v21.0 direction — The Blackout

Port Meridian is moving from a criminal/arcade sandbox toward a cyberpunk infrastructure campaign. The GTA influence remains in the world’s visual language and physical freedom: a large explorable region, vehicles, pedestrians, buildings, interiors, roads, rail, aircraft, weather, and shared multiplayer space.

The central mystery is that the regional generating plant is not actually offline. Power is being diverted to a concealed corporate facility while the public region is deliberately kept dark. The player begins in a blackout and gradually restores local services while gaining access, equipment, relationships, and influence. The plant/diversion truth is server-side campaign data and is not sent in ordinary player status.

### First playable slice

- The campaign begins with the **municipal relay** objective in Port Meridian. Follow its map marker and press **E** at the terminal.
- Restoring the relay brings the civic emergency circuit online, enables emergency radio and a limited workshop, and moves Old Town to partial power. Hospital backup remains available; transit and commercial feeders remain offline.
- The next objective is to use the restored municipal network to find a technician who can trace the regional feeder. This is the current vertical-slice endpoint, not a claim that the full campaign is complete.
- Regional power state and campaign progress are stored by world seed in online SQLite/JSON storage and in the solo browser save.

### System direction

The procedural world and simulation remain the environment layer. Regional infrastructure state (generation, transmission, feeders, districts, and services) is separate from campaign progression (objectives, access, equipment, relationships, and influence). Mission logic should operate on those layers rather than becoming another responsibility inside the world generator.

In campaign mode, the old races, ghosts, stunt records, derby, getaway, taxi, courier/diner delivery, hold-up, and wanted-star loops are removed from the default player path. Reusable foundations stay: movement, vehicles, damage/repair, recovery, traffic, pedestrians, map/GPS, interiors, rail, aircraft, rendering, streaming, networking, and multiplayer. Future pursuit behavior should be reframed as corporate/security response.

Money remains as a supporting resource for vehicle and service costs, not the central progression measure.


A procedurally generated, GTA III–style world in the browser, playable solo or with friends. A seed is an endless land of cities, towns, villages and airfields joined by highways and country roads; the same seed always builds the same world, on the server and in every browser.

```bash
# in a fresh folder with this package extracted
cp /path/to/old/port-meridian/.env.docker .
cp -r /path/to/old/port-meridian/apps/client/public/music/* apps/client/public/music/   # optional: reuse downloaded tracks
./scripts/build-docker.sh
./scripts/run-docker.sh
```

Coming from 12.x, that's all. From an older version, see [Upgrading](#upgrading). The version-by-version history is in `CHANGELOG.md`.

---

## The world

- **No edges.** Places sit on a seeded lattice about 3 km apart, each shifted a little off the grid. You always start in **Port Meridian**, just back in town: standing by your red coupe in the airport car park.
  - **Cities** (30%): a 4–6 block downtown of mid-rises and towers (up to about 170 m), City Hall on its plaza, parks, malls, multi-storey car parks, two mechanics, races and ramps, usually an industrial yard, and an airport on the edge of town: a small field with a short strip, or the region's regional airport (see Airports by region).
  - **Towns** (32%): two or three blocks of shops and houses, a town hall and a mechanic.
  - **Airfields** (14%): a small settlement beside its own field, with a slightly longer strip than a city's.
  - **Villages**: a crossroads with houses, often a green, sometimes a garage.
- **Roads.** Every place connects to its four neighbours. Roads touching a city are highways ("HWY 42"), the rest country routes ("ROUTE 318"); out of town they have verges instead of pavements, and the highways narrow from four lanes to two with paved shoulders. Two-lane roads in the country have US-style passing zones in the centre line (double solid, solid beside broken for one direction, single broken for both), closing before bends, crests and junctions. Houses, yards and lots set back from the street are reached by gravel drives and branching dirt tracks.
- **Land.** The country changes every few kilometres between four kinds of land: flat plains, rolling country, hills and high hill country with steep slopes, ridges and knolls (Port Meridian sits in the hills). Region names follow the land (WILLOW FLATS, FOX CRAGS). Towns are eased toward their own level so streets stay drivable, keeping more of the slope out in the suburbs than downtown; airports always get a level field; highways and country roads are graded through the hills on cuttings and embankments.
- **Countryside.** Fields, woods, farmsteads (a house with a fenced garden, a barn, often silos, a farmyard of hay bales, and sometimes a livestock pen, an orchard or greenhouses), billboards and the odd gas station, diner or motel along the highways, and now and then a stunt ramp on a verge.
- **Real scale.** One unit is 10 cm and everything is life-sized: 1.75 m people, 1.8–2.55 m wide vehicles, 10 × 12 m houses, built-up downtown blocks, 6–14 m trees, an 11 m-wingspan plane.
- **Built around you.** The world is generated in pieces (each place, each highway, 400 m countryside squares) a few milliseconds per frame as you move, and dropped when nobody is near. Each piece is a pure function of the seed, so it comes out the same whichever order it's built in.
- **Neighbourhoods.** Outside downtown the streets are lined with *parcels*, each laid out facing its street:
  - **Homes**: a house with a drive down one side (often a car on it, sometimes a garage at the end) and a fenced back garden. Fences are picket, wood, hedge, brick wall, iron railings or chain-link, and gardens get a mix of sheds, pools, trampolines, swings, patios, vegetable beds, washing lines, kennels and trees. A few are messy, with junk and a wreck out back. Terraces of three to five houses share walls, each with its own little garden; blocks of flats have a car park behind.
  - **Around town**: churches with a steeple and graveyard, schools with a basketball court and playground, playgrounds, basketball and tennis courts, sports pitches, allotments, pocket parks, and building sites with a hoarding, a concrete frame going up and sometimes a tower crane.
  - **On the main roads**: gas stations (canopy, pumps, shop, price sign), strip malls, motels, diners and car dealers.
  - **Industrial areas**: container yards (some with container ramps for jumping), self storage, depots with trucks at the doors, lumber yards, fuel tanks and trailer parks. Some building sites have a plank ramp too; yard ramps count for jump records like any other.
- **Smashable scenery.** Cars go through wood, picket, chain-link and rail fences, hedges and building-site hoardings, which fall flat where you hit them (and stand again about 3 minutes after everyone's gone). Iron railings stop a car going slower than about 22 km/h and brick walls one slower than about 32 km/h; going through a wall costs a little damage. Trampolines, swing sets, patio sets, kennels, playhouses, barbecues, playground gear, basketball hoops and goals get knocked flying like street props. All of it is shared online.
- **Life.** People sit out on the patio, kids bounce on trampolines and run around playgrounds, there's a game of basketball, customers stand outside diners, and now and then a car reverses off a drive and joins the traffic.
- **City fill.** In the gaps: corner stores, banks, shopping centres, car parks with real (jackable) parked cars, scrap yards, vacant lots and small plazas. The pause menu's **CITY DENSITY** (or `PM_FILL_DENSITY` online) thins out the fill and the parcels for slower devices (streets keep plain buildings).
- **Multi-storey car parks.** Most downtowns have one to three: a gate off the street, then one long lap per floor (a flat lane past the parked cars, a hairpin, a ramp up along the back, another hairpin) up to an open roof deck, three or four floors in all. The parked cars are real and the walls and core are solid, so it's a good place to practise drifting the hairpins. You can walk up too.
- **Street life.** Traffic and pedestrians appear out of sight around each player and are dropped far away. Pedestrians use the zebra crossings and wait for their red. Lamp posts, signals, meters, hydrants, bins, benches, shelters and crates can all be knocked over (hydrants burst, shelters shatter, bins spill), and every player sees the same knocks. Litter blows along the gutters in the wind.
- **Far horizon.** Past about 900 m the detailed world gives way to a cheap far layer: coarse terrain out to about 6 km, the highways and country roads as strips, and every town and city in view drawn from its real layout: its buildings as blocks with the same windows as up close (a gable for a house, a setback for a tall tower), its streets, and after dark its lit windows, its street lamps as points of light and red lights on the towers. Towns you haven't been near are built in the background (a worker thread) a second or so each; until then a stand-in from the street grid fills in. On the ground the haze still closes in at about 1 km; climb and it lifts, and from about 150 m up you can see the next towns on the horizon.
- **Organic town edges.** A town's built-up area doesn't fill its whole box: its outer sides waver inward with rounded corners and long straight stretches here and there (sides one metro cell shares with the next stay whole), and the houses thin out raggedly toward the edge, so from the air towns look grown rather than cut out. The ground a town is levelled to, its side streets, a metro's avenues and its built-up ground tint all follow the same edge.
- **Smooth around big cities.** The world is generated a few milliseconds per frame without long stalls (even a metro cell, about four seconds of work, never holds a frame for long), static ground is drawn from cached geometry, and the simulation leaves settled parked cars alone. Press **F3** for a readout of where each frame's time goes (fps, simulation, world generation, drawing, waiting on the GPU).
- **Water and climate.** The land drifts between four climates every few kilometres: **desert** (sandy ground, few trees, scant farms), **dry** (straw-coloured grass), **temperate** (Port Meridian's) and **wetland** (deep green, woods, lots of water). Natural hollows hold **lakes and ponds**, filled to just below where they'd spill; in the desert they're dry pale **playas**. **Rivers** run out of a lake's spill point downhill, often to the next lake down, widening as they go and cutting their own bed; highways cross them on embankments. Water shows on the map and from the air, ripples up close, and goes dark at night. Cars slow hard driving into water deeper than about 40 cm. No towns are built on water, and fields, trees and ramps stay on dry land.
- **Metros.** Now and then two or three neighbouring towns have grown into one metro area, like a real conurbation: a big downtown in the core, smaller downtowns in the other cells, an arterial grid of avenues every 240 m running right across it, residential streets in every block, shopping centres, and the space between filled with city. The ground reads as town, and at night it's a carpet of lights. Port Meridian is always one: Port Meridian with East Meridian and South Meridian, an L of three 3 km cells, with the airport on the edge of downtown. Elsewhere about one cell in thirty is part of a metro (one metro every 25–30 km or so).
- **City lights.** Every building has its own tone of light (incandescent, warm or soft white, neutral, cool white, daylight LED, office fluorescent), one tone through an office tower, window by window in flats and houses; each part of town leans warm or cool. Street lights change by area between orange sodium, white LED and warm LED (with the odd mismatched replacement), car-park lamps are white, and the pools they throw take their colour. Towers carry red aircraft lights, most flashing in their own rhythm, the tallest on their roof corners too, and some crowns are lit in a colour. Near and far look the same.
- **Shape, soft edges and distant haze (GPU renderer).** Each frame is finished in a couple of cheap full-screen passes. Near the camera (out to about 250 m) the depth buffer adds **ambient occlusion**: creases, the undersides of awnings and ledges, and the line where walls meet the ground darken softly. It also adds **edge shading**: convex edges catch a little light and concave ones darken, so box corners and kerbs read as slightly rounded instead of knife-cut. Edges are smoothed (4× multisampling plus FXAA, which also catches tree and fence cut-outs and fine window lines). Past about 400 m the view softens a little more with distance, up to about a pixel from 3 km out, as through real air. It only mixes distant pixels with each other, so a near building never smears into the skyline, and lamps and lit windows keep their sharpness (the softening is halved at night). On a sunny, clear day a faint heat shimmer rises toward the horizon. The start menu's **LOOK** setting cycles FULL (default), SMOOTH EDGES (no shading or distance softening) and SHARP (none of it).
- **Bevelled buildings.** Near buildings have chamfered vertical corners, a plain strip that catches the light like a stone corner pilaster, and the ledges between floors wrap around them.
- **Airports from the air.** An airport's pavement, runway, taxiway and helipads are drawn at every distance, so you can pick out the field from 5 km away instead of watching it build itself as you come in. After dark and in fog or storms the runway lights up the way a real one does: white edge lights; threshold bars that show green from the approach and red from the runway; a centreline that turns red/white and then red toward the far end; touchdown-zone bars; an approach light system on posts reaching 240 m out, with a crossbar, red side rows and sequenced flashers running in toward the runway; PAPI (four lights left of the runway that show white or red by your glide angle: two and two is on the slope, and they're lit by day too); blue taxiway edges; green helipad rings; floodlit aprons and a rotating white/green beacon on the control tower. Airfield lights carry through fog much further than anything else.
- **No popping.** Going from far to near, detail fades on rather than switching: the far blocks hand over to the detailed buildings around 800–880 m, houses and roadside buildings to their blocks further in, and trees, lamps, ramps and cars fade out at the end of their range. A town that has just finished loading fades its detail on over about a second and a half. (The software renderer switches instead.)
- **Airport car parks.** Where a downtown street runs out toward a city's airport, it carries on as the airport drive into a car park on the airport grounds, half full.
- **Country lanes, hamlets, poles and wind farms.** Between the highways, about three in four squares of the settlement lattice have one or two **country lanes**: narrow two-lane roads (6.4 m) named like *Ferry Road* or *Chapel Run* that tee off one highway, wander across the farmland and join the next. They never cross each other, keep 40 m outside towns' built-up edges and off their airport sites, go round lakes (rivers they cross on an embankment) and are graded into the land like the highways, their ends level with the highway they join. Traffic on them is light. Where a lane meets a highway there's often a **hamlet**: a few houses along both roads and perhaps a chapel, a gas station or a diner on the corner. **Utility poles** with three sagging wires run beside every lane, most country routes and some highways. Now and then a square away from the metros carries a **wind farm**: one or two rows of turbines (80 m to the hub, 45 m blades, turning; red lights blinking on top at night), solid towers up close and visible on the horizon from far off. Cut hay fields (and some harvested wheat) have round bales lying in them.
- **Airports by region.** Every 12 km region has one jet airport. A metro's core has an **international airport**: two staggered parallel runways of 840–920 m, each with its own taxiway, a terminal hall with a taller centre block and two to four piers out across the apron (airliners parked down both sides), a tall control tower, cargo and maintenance sheds with a small-aircraft apron, helipads and a big car park. A region without a metro has one city with a **regional airport**: a 600–680 m runway with a full taxiway, terminal and tower, two to four hangars, sometimes a cargo shed or fire station, and helipads. Every other city and every airfield has a **small field**: a 340–560 m strip with a part taxiway, a club house, one to five hangars (sometimes a row of T-hangars), perhaps a small tower and a helipad. Each airport is laid out from its own roll (runway length, which end the buildings start from, their order, number and sizes), so no two look alike. Small fields have runway edge, threshold and PAPI lights only; the jet runways also have centreline, touchdown-zone and approach lights.
- **Aviation.** Light aircraft and business jets park on the apron, noses to the taxiway, with airliners at an international's piers and helicopters on the helipads. The runways are kept clear: nothing is parked on them. Parked aircraft stay in view out to about 600 m, so from the air you can see an airfield's planes before you're overhead.
  - **Planes and jets** have a throttle lever: W pushes it up, S pulls it back, and it stays where you leave it, so you can throttle up and cruise. Hold Space to climb once you're fast enough (about 40 km/h for the Skyhopper, 90 km/h for the Swift jet), X to descend; level flight holds its height, and below stall speed you sink. On the ground with the lever closed, S brakes and then taxis backwards. The jet is fast (about 410 km/h) and climbs to 380 m, but needs room to turn.
  - **The Meridian Interceptor** (✦ on the map) is an experimental warp-drive test plane: one, always on a jet stand at Port Meridian's airport and nowhere else. Below 200 m (over the ground or roof below) it flies like the black jet: no faster than 620 km/h, at the jet's pull. Climb above 200 m and the warp field opens, up to **2,048 km/h**. Dropping back below 200 m keeps the speed you have; it just won't gain more there. The HUD shows WARP FIELD FURLED or WARP FIELD OPEN. Pull the lever back and it sheds speed in seconds. It climbs hard (32 m/s) to 390 m, and sounds like nothing else. Leave it anywhere for two minutes with nobody within 150 m and it's back on its stand, repaired.
  - **Helicopters** lift off with Space, fly forward and back on W/S, turn on the spot with A/D, come down with X, and hover wherever you leave them. They can land anywhere.
  - Aircraft keep their height above sea level, so hills rise to meet you; fly into one fast and it hurts.
  - **Bail out:** hold E for a moment in the air. A parachute opens (you come down at about 4.5 m/s, steering with WASD) and the aircraft flies on without you until it comes down and is wrecked.
- **Industry round the airports.** The land round an airport is zoned industrial (always at a city, nearly always at a town): works districts along the field and off its ends, with sawtooth-roofed sheds, works with smokestacks (banded red and white, smoking, lit red at night), grain mills with their silos, headhouse and conveyor, chemical plants (pipe racks, distillation columns, pressure spheres, tanks and a burning flare), tank farms inside their bunds and big distribution warehouses. The smoke drifts with the wind and shows from kilometres off.
- **High-speed rail.** Every metro core has an express station in a strip between its downtown and its international airport: a 220 m elevated deck with island platforms under a long canopy, and a glass ticket hall beneath with its doors facing the airport drive. Lines link each station to its nearest neighbouring metros (up to 45 km, at most four lines a station), named by their towns (SIGNAL – MERIDIAN EXPRESS). Through towns, at the stations, over roads (and alongside them) and over each other they run on viaducts 11 m up, on piers every 32 m; out in the country the track is on the ground, on a ballast bed with the land graded to it in cuttings and embankments, and through a tunnel with portals where a cutting would be over 15 m deep. All with overhead wires, bends of about 2.5 km radius and grades of 4% or less, and never over a runway (towns put their airport where the lines don't pass). Six-car trains in each line's colour leave each end every 4 minutes and run at up to **360 km/h** on a timetable every player shares. You can see them cross the country from far off. They're on the radar too: lines in their colours, stations as white bars, trains as moving dashes.
- **Roofs.** Aircraft can land on a roof and take off again, and you can step out of a car or an aircraft onto a roof and walk about up there.

## Playing

**Solo** (`PLAY SOLO`): your browser tab runs the whole simulation. Progress is saved in that browser.

**Online** (`PLAY ONLINE`): you join the server's world for the seed in the seed box. Your cash and garage live on the server, keyed by a random token stored in your browser. Friends can be in different towns at once.

**📅 DAILY** picks `daily-YYYY-MM-DD`: one world for everyone, all day, with its own leaderboards.

### Controls

| Key | Action | Key | Action |
|---|---|---|---|
| WASD / arrows | drive / walk | Shift | run / brake |
| Space | handbrake / climb (aircraft) | X | descend (aircraft) |
| E | enter / jack / exit, ride along with a tow; **go into a building at its door**; **hold in the air to bail out** | **J** | **activities menu** |
| C | call / cancel tow | H | horn (police car: siren) |
| **Q** | **ping where you're looking** | **Enter** | **chat** (`/1`–`/6` emotes) |
| T | skip an hour (online: majority vote) | V | first / third person |
| R, 1–3 | radio station | M | mute radio |
| G | ground textures | F | fullscreen |
| Esc | pause / menu (records, stats, renderer, look, weather, density) | F3 | performance readout (also `?perf` in the URL) |

**Gamepad** (the browser's standard mapping; plug in and press a button):

| Button | Action | Button | Action |
|---|---|---|---|
| RT / LT | throttle / brake & reverse | Left stick | steer / walk |
| Right stick | look | A | enter / jack / exit (hold in the air: bail out) |
| B | handbrake (driving) · run (on foot) | X | horn (police car: siren) |
| Y | camera | LB | radio station (aircraft: descend) |
| RB | ping | Back / View | activities menu |
| Start / Menu | pause | D-pad ↑ / ↓ | tow · skip hour (in menus: move, A select, B back) |
| D-pad ← / → | mute · next station | | |

### Things to do (J)

- **🏁 Races.** Named 1–2.6 km routes (about two per city), shown as checkered flags on the radar. Others join at the flag during a 15 s lobby, then grid up and race the checkpoints. Best times go on the seed's leaderboard.
- **👻 Ghosts.** Every race records your line; next time you race against a translucent ghost of your best (online: the server's fastest, for finishes it timed itself).
- **🛹 Stunt jumps.** Every ramp has a name ("MILL LEAP"). Land a jump for cash; the longest per ramp is a seed record.
- **🚨 Getaway.** Three AI interceptors chase you for 2:30. Other players can join as pursuers.
- **💥 Demolition derby** in the nearest industrial yard: last car running wins. AI rammers fill empty slots.
- **🚕 Taxi.** Pick up a pedestrian who flags you down, beat the meter, earn tips.
- **🔧 Garage.** On a mechanic's pad: buy the car you're in, respray it, swap wheels. Anywhere: have an owned car delivered to the kerb.
- **🚗 Car dealers.** Get into a car on a dealer's forecourt for a test drive (the prompt shows the price). Buy it from the garage menu (J, then 5) wherever you are on the drive; take it more than about 70 m from the lot without paying and the dealer calls the police.
- **⛽ Gas stations.** Stop under the canopy for a second and a half: a quick patch-up takes off up to 35% damage for a few dollars (a mechanic does the rest).
- **🍔 Diner drive-thru.** Stop by a diner's door and you're handed an order: get it to someone's drive (marked like a courier job) before it goes cold. The faster, the bigger the tip.
- **🚪 Inside buildings.** Walk up to almost any building's front door (a shop: anywhere along its shopfront) and press **E** to go in. Inside, the view becomes an isometric cutaway (drawn by the same 3D renderer as the street, with the same people): the walls between you and the camera drop to their footings so you always see your room. WASD walks in screen directions (W up the screen; S+A walks straight out), Shift runs, the mouse wheel zooms. Each door always opens on the same generated rooms, for everyone: a house has its hall, living room, kitchen, bedrooms and bathroom; offices have desks, meeting rooms and a reception; stores have aisles, fridges, a counter and a stockroom; diners have booths and a counter; banks have tellers and a vault; warehouses have racking and forklifts; factories, barns, churches, city halls, motels, cabins, garages and sheds each have their own insides. Walk back out of the door (or press E by it) to leave. You can't go in with the police after you, and activities and car deliveries wait until you're outside.
- **💰 Hold-ups.** Inside a gas station shop, store or diner, go up to the counter and press E to empty the till: $120–380 and two stars (the alarm always reports it). Each shop needs about 5 minutes to refill. With stars you're stuck inside: while a police unit is near the door the search clock stops, and if one pulls up and stops at the door for a few seconds they come in and arrest you.
- **🚄 Trains.** Walk into a station's glass hall (its entrances are in the long sides, under the platforms) and press **E** at a ticket machine: each destination shows its **platform**, the line, next train, distance and journey time (**$30**). Ride the escalator or take the stairs up to the island platform, wait on the benches or in a windscreen shelter (the HUD shows that platform's departures), and when your train pulls in, stand beside it and press **E** to board. Miss it and the ticket moves to the next one. J: cancel for a refund, or skip the trip. The camera rides behind the train at up to 360 km/h, and you step out on the next metro's platform; escalators take you down to the street. A ride takes about 3½–5 minutes.
- **Courier jobs, towing and repairs.**

### The law

Crimes raise **heat** and heat becomes **wanted stars** (up to five), but only when someone sees the crime.

| Crime | Who has to see it |
|---|---|
| Carjacking | a pedestrian or a cop nearby |
| Hitting a pedestrian | always counts |
| Stealing or ramming a police car | always counts |
| Holding up a shop, driving off a dealer's car | always counts (alarm, the dealer) |
| Knocking down iron railings or a brick wall | a cop |
| Reckless driving, running a red light, knocking things over | a cop |

- **Response.** Police are dispatched along the roads, more per star. They chase, box you in and pull alongside. At four stars they set **roadblocks** ahead of you; at five a **police helicopter** keeps its searchlight on you (it can't bust you; outrun the beam or hide under a roof).
- **Stealing a cruiser.** When a unit pulls up beside you while you're on foot, press E before they cuff you: you drag the officer out and take the car (a lot of heat, usually two stars or more). Roadblock cars can be taken too. In a police car, H switches the siren and lights on and off, and traffic pulls over for it; getting out switches it off. Getting back into a cruiser you've already stolen isn't a new crime, but driving one doesn't fool the police.
- **Losing them.** Break line of sight and stay hidden while the search clock runs down; the radar shows where they're looking. Switching cars where nobody sees you drops a star.
- **Indoors.** You can't go inside with stars. Rob a till and you're stuck inside: police near the door stop the search clock, and a unit that pulls up at the door comes in after you.
- **Busted.** Stopped with a cop against you for 2.6 s, or caught on foot: a 10% fine (at least $100), and you're released outside the nearest City Hall.

### Weather and feel

- Each world has its own seeded weather (clear, overcast, rain, fog, storms; spells of 3–6 minutes), the same for every player. Rain and fog change the light; storms bring lightning and thunder; **wet roads cost grip** for a couple of minutes after the rain. The pause menu can pin the weather solo; online the server decides (`PM_WEATHER`).
- Engine sounds per vehicle, tyre squeal and smoke, skid marks, sun shadows, speed lines and a camera kick, slow motion at the top of big jumps (solo), sirens, and a CC0 radio muffled when you're on foot.

---

## Deployment

The scripts: `build-docker.sh`, `run-docker.sh`, `status-docker.sh`, `logs-docker.sh [server|client]`, `stop-docker.sh`. All read `.env.docker` (start from `.env.docker.example`).

| Variable | Default | Meaning |
|---|---|---|
| `PM_SERVER_IMAGE` / `PM_CLIENT_IMAGE` | `…:v20.4` | Local image tags |
| `PM_CONTAINER_PREFIX` | `port-meridian` | Containers are `<prefix>-server` and `<prefix>-client` |
| `PM_DOCKER_NETWORK_MODE` | `host` | `host` or `bridge` |
| `PM_CLIENT_PORT` / `PM_SERVER_PORT` | `8080` / `8000` | Client and server ports (host mode listens on them directly) |
| `ALLOWED_ORIGINS` | `*` (warns) | Comma-separated browser origins allowed to connect |
| `VITE_GAME_SERVER_URL` | auto | Baked into the client, e.g. `wss://game.example.edu`; otherwise the client uses `PM_SERVER_PORT` on its own host |
| `PM_FETCH_SOUNDTRACK` | `1` | Download the CC0 radio tracks before building |
| `PM_DATA_VOLUME` | `port-meridian-data` | Named volume for the SQLite database |
| `PM_MAX_ROOMS` | `8` | Concurrent worlds (seeds) per server |
| `PM_MAX_PLAYERS` | `24` | Players per world |
| `PM_ROOM_IDLE_SECONDS` | `90` | How long an empty world stays loaded |
| `PM_WEATHER` | `live` | `live` (seeded cycle) or pinned: `clear`, `cloudy`, `rain`, `fog`, `storm` |
| `PM_FILL_DENSITY` | `full` | City fill: `full`, `medium`, `light`, `off` |

- **Endpoints:** `GET /health` (rooms, players, snapshot size, kbit/s, tick ms), `GET /scores?seed=…`, `GET /ghost?seed=…&race=N`, `WS /ws/<room>`.
- **Reverse proxy:** forward `/ws/` (WebSocket upgrade) to the server port; optionally `GET /scores` and `GET /ghost` too, so online leaderboards and ghosts show (without them the browser uses its local records).
- **Data:** the server writes to the named volume, mounted at `/data`; `stop-docker.sh` keeps it. Back it up with `docker run --rm -v port-meridian-data:/d -v "$PWD":/b alpine tar czf /b/pm-data.tgz -C /d .`
- **No registry access?** Build elsewhere and `docker save` / `docker load` the two images.
- **Two versions side by side** (say an old release as "classic"): give the second copy its own folder and `.env.docker` with a different `PM_CONTAINER_PREFIX`, ports, image tags and data volume, e.g.

  ```bash
  PM_CONTAINER_PREFIX=port-meridian-v12
  PM_SERVER_IMAGE=port-meridian-server:v12.0
  PM_CLIENT_IMAGE=port-meridian-client:v12.0
  PM_CLIENT_PORT=8081
  PM_SERVER_PORT=8001
  PM_DATA_VOLUME=port-meridian-v12-data
  ALLOWED_ORIGINS=https://your-second-origin
  ```

  Releases before v12 always use the names `port-meridian-server`/`-client` and ports 8080/8000, so leave the older one on those. Image tags must differ, or one build replaces the other.

## Upgrading

- **From 19.5 to 19.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `39` (the black jets fly faster, and client prediction must agree): client and server must both be 19.6. Nothing to clear.
- **From 19.6 to 19.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only (the night city glow); protocol still `39`. Nothing to clear.
- **From 19.7 to 20.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `40` (where you are inside a building travels in the snapshots): client and server must both be 20.0. The world itself is unchanged (generator 34): nothing to clear.
- **From 20.0 to 20.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `41` (the furniture you walk round inside changed): client and server must both be 20.1. Nothing to clear.
- **From 20.1 to 20.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `42` (a new aircraft, and vehicle speeds in snapshots are now whole units/s): client and server must both be 20.2. Nothing to clear.
- **From 20.2 to 20.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only (smooth camera in flight); protocol still `42`. Nothing to clear.
- **From 20.3 to 20.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `43` (the Interceptor's flight model changed): client and server must both be 20.4. Nothing to clear.
- **From 19.4 to 19.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The world and protocol (`38`) are unchanged: nothing to clear. New keys: **N** or **Tab** opens the map.
- **From 19.3 to 19.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The countryside beside the interstates changed (generator `34`, protocol `38`): client and server must both be 19.4. Clear jump and race records and ghosts once with the sqlite one-liner below (a few verge ramps moved).
- **From 19.2 to 19.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `37` (vehicle records grew a byte): client and server must both be 19.3. The world is unchanged: no records to clear.
- **From 19.1 to 19.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only: nothing to clear.
- **From 19.0 to 19.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The world and protocol (`36`) are unchanged: no records to clear.
- **From 18.3 to 19.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The world changed (generator `33`, protocol `36`): interstates now cross the countryside, lanes, lakes and some farms moved to make room, so client and server must both be 19.0. Clear jump and race records and ghosts once with the sqlite one-liner below.
- **From 18.2 to 18.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only: the world, protocol (`35`) and records are unchanged, so nothing to clear.
- **From 18.1 to 18.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The generator changed (`32`; protocol `35`): every metro airport now has its car park, so Port Meridian's airport drive moves in some seeds. Clear jump and race records and ghosts once with the sqlite one-liner below (the courses may have moved).
- **From 18.0 to 18.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Only the client changed (signs): protocol and generator are the same (`34`, `31`), so an 18.0 server still accepts it and nothing needs clearing.
- **From 17.8 to 18.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Only the client changed (vehicle cabins, drivers, getting in and out): protocol and generator are the same (`34`, `31`), so a 17.8 server still accepts it and nothing needs clearing; rebuild both images anyway to keep the tags together.
- **From 17.7 to 17.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Only the client changed (buildings' looks): protocol and generator are the same (`34`, `31`), so a 17.7 server still accepts it and nothing needs clearing; rebuild both images anyway to keep the tags together.
- **From 17.6 to 17.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `34`, generator `31`: the land along the metro seams is smoothed, so a 17.6 tab is asked to reload). Clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 17.5 to 17.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `33`, generator `30`). The streets have changed, so race routes and jump spots move: clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 17.4 to 17.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `32`: the foot speeds changed, so a 17.4 tab is asked to reload). The world is unchanged: no need to clear records or ghosts.
- **From 17.3 to 17.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `31`, generator `29`: the stations are rebuilt and the ticket messages changed, so a 17.3 tab is asked to reload). Clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 17.2 to 17.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `30`, generator `28`: towns round their airports are laid out anew, so a 17.2 tab is asked to reload). Clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 17.1 to 17.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `29`, generator `27`: a few town airports moved off the lines, so a 17.1 tab is asked to reload). Clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 17.0 to 17.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `28`, generator `26`: the land is graded to the at-grade track, so a 17.0 tab is asked to reload). Clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 16.9 to 17.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `27`, generator `25`: the rail network reshapes the land around stations and along the lines, so a 16.9 tab is asked to reload). Port Meridian's airport has moved and buildings have been cleared from the rail corridors, so clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 16.8 to 16.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `26`, generator `24`: the countryside is laid out anew, so a 16.8 tab is asked to reload). New roads pass through towns' rural margins and the land between, so clear race and jump records and ghosts (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 16.7 to 16.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `25` and generator `23` are unchanged, so records, ghosts and a 16.6/16.7 server carry over. If you had chosen a LOOK setting it's kept; the default is now called FULL.
- **From 16.6 to 16.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: the world, protocol (`25`) and generator (`23`) are unchanged, so records, ghosts and a running 16.6 server all carry over (a 16.7 page can join a 16.6 server).
- **From 16.5 to 16.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `25`, generator `23`: airports are laid out anew, so a 16.5 tab is asked to reload). Airport grounds changed size and town layouts shifted around them, so clear race and jump records and ghosts again (same one-liner as below; profiles, garages, cash and stats carry over).
- **From 16.4 to 16.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `24`, generator `22`: towns are laid out to new, organic edges, so a 16.4 tab is asked to reload). Town race routes and stunt ramps moved, so clear race and jump records and ghosts (profiles, garages, cash and stats carry over):
  ```sh
  docker exec port-meridian-server node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/port-meridian.sqlite');console.log(db.prepare(\"DELETE FROM scores WHERE board LIKE 'jump:%' OR board LIKE 'race:%'\").run().changes,'records and',db.prepare('DELETE FROM ghosts').run().changes,'ghosts cleared')"
  ```
- **From 16.3 to 16.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. A sky tweak only (protocol `23`, generator `21` unchanged; versions mix fine). Nothing to clear.
- **From 16.2 to 16.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. A visual tweak only (protocol `23`, generator `21` unchanged; 16.2 and 16.3 mix fine). Nothing to clear.
- **From 16.1 to 16.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. A performance release: the world is generated exactly as in 16.1 (protocol `23` and generator `21` are unchanged, so 16.1 and 16.2 clients and servers work together). Nothing to clear.
- **From 16.0 to 16.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `23`, generator `21`: the terrain now has lakes and rivers cut into it, so a 16.0 tab is asked to reload). Towns, their ramps and race routes are unchanged; a few countryside ramps (about 1 in 14) moved or were replaced, because farm layouts now follow the climate. Profiles, garages, cash, stats, race records and ghosts carry over. Optionally clear the jump records so no record points at a ramp that's gone:
  ```sh
  docker exec port-meridian-server node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/port-meridian.sqlite');console.log(db.prepare(\"DELETE FROM scores WHERE board LIKE 'jump:%'\").run().changes,'jump records cleared')"
  ```
- **From 15.x to 16.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run, and restart the server with the client (protocol `22`, generator `20`: a 15.x tab is asked to reload). Port Meridian is now a metro of three cells, so its stunt ramps and race routes are new, and some ramps in other towns moved; race routes elsewhere are unchanged. Profiles, garages, cash and stats carry over. Clear the jump records, and the race records and ghosts (old Port Meridian races no longer exist):
  ```sh
  docker exec port-meridian-server node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/port-meridian.sqlite');console.log(db.prepare(\"DELETE FROM scores WHERE board LIKE 'jump:%' OR board LIKE 'race:%'\").run().changes,'records and',db.prepare('DELETE FROM ghosts').run().changes,'ghosts cleared')"
  ```
- **From 15.x:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `21` and generator `19`: client and server must both be 15.5 or later (older tabs are asked to reload; 15.5 to 15.9 work together, 15.6 onward only change drawing). From 15.2 or older, the land was reshaped in 15.3. Profiles, garages, cash, stats, race records and ghosts carry over (race routes are the same). Some stunt ramps moved, because hillier downtowns fit fewer multi-storey car parks, so an old jump record can show up under a different ramp. To clear just the jump records (use your container name if you changed `PM_CONTAINER_PREFIX`):
  ```sh
  docker exec port-meridian-server node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/port-meridian.sqlite');console.log(db.prepare(\"DELETE FROM scores WHERE board LIKE 'jump:%'\").run().changes,'jump records cleared')"
  ```
- **From 12.x, 13.x or 14.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `17` and generator `15`: the world changed, so client and server must both be 15.0; older tabs are asked to reload. Profiles, garages, cash and stats carry over. Race routes changed once in 15.0 (they now have their own random stream, so ramps and parcels can't move them again) and have new ids, so old race records and ghosts simply stop matching; stunt ramps have moved too, so an old jump record can show up under a different ramp. To clear the old race and jump records and ghosts (use your container name if you changed `PM_CONTAINER_PREFIX`):
  ```sh
  docker exec port-meridian-server node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/port-meridian.sqlite');console.log(db.prepare(\"DELETE FROM scores WHERE board LIKE 'jump:%' OR board LIKE 'race:%'\").run().changes,'records and',db.prepare('DELETE FROM ghosts').run().changes,'ghosts cleared')"
  ```
- **From v11 or older:** the same steps. Every seed builds the endless world now, so an old city is not inside its seed; cash, garages and stats carry over, while race and ramp boards start fresh. From v8.x, extract into a fresh folder (the Python server is gone) and note the server now needs the `port-meridian-data` volume.

---

## Architecture

```
packages/shared/src/
  index.js     versions, constants, seed helpers
  world.js     the generator: seeded skeleton (places, highways, terrain), per-piece generation
               in small steps, streaming, and the world queries everything else uses
  parcels.js   the parcel recipes (homes, gas stations, container yards …) laid out facing a street
  interiors.js building interiors: rooms, furniture and people, generated per door from the seed
  physics.js   vehicle and on-foot physics: one input command = one deterministic step
  sim.js       traffic, pedestrians, police, tow, mechanics, jobs and every activity
  props.js     street furniture knocks; weather.js the seeded weather timeline
  protocol.js  binary snapshot encode/decode
apps/server/src/
  main.js         HTTP + WebSocket gateway, origin check, room cap, persistence
  room-worker.js  one worker thread per (room, seed): 30 Hz sim, 15 Hz snapshots
  store.js        node:sqlite (JSON-file fallback)
apps/client/src/
  game.js         renderer, camera, HUD, prediction and reconciliation, offline host
  gl-renderer.js  WebGL2 backend for the triangle pipeline; textures.js procedural materials
  far-worker.js   builds far-off towns in the background for the far layer (far-data.js: what it keeps)
  net.js          WebSocket client + 30 Hz command pump
  audio/          procedural sound effects and the radio
```

- **One world, built everywhere.** The server and every browser run the same generator, physics and simulation code (`packages/shared`). The server builds the starting city, then streams pieces in around each player; browsers do the same around their camera and check the starting city's fingerprint against the server's.
- **Netcode.** The client turns input into commands (`{seq, dt ≤ 50 ms, throttle, steer, heading, brake, handbrake, descend}`), applies them to its own car at once and sends them on a 30 Hz timer. The server runs the same step per command, no faster than real time. Each snapshot carries the last command it processed and your full state; the client restores it, replays what's unacknowledged and smooths the difference. A teleport counter forces a clean snap for respawns, race grids and tow rides.
- **Snapshots.** Each is relative to an origin near you, so precision is 2.5 cm however far you drive. You get vehicles within 350 m every snapshot and 650 m every third, pedestrians within 260 m, and every player. Parked cars nobody has touched aren't sent: every client already knows where they are.
- **Renderer.** Scene code culls and projects polygons on the CPU; triangles go to WebGL2 (or a software rasterizer with `?renderer=software`). Textures are procedural; night, windows, wet roads and fog are done in the shader, and so is the far facade (the facade textures' window grid drawn without a texture, filtered for distance). Levels of detail cross-fade with a screen door: each triangle carries a slice of an 8×8 Bayer pattern, and two versions of a building with complementary slices share the pixels between them.

## Development

```bash
npm --prefix apps/client install && npm --prefix apps/server install
npm run dev:server          # Node server on :8000, data in ./data
npm run dev                 # Vite client on :5173
npm run check               # shared, client and server test suites
```

The tests cover generator determinism (the starting city, and every piece whatever order it's built in), the endless world (places, routes between towns, unloading, terrain, countryside, tracks), physics replay, snapshots, every activity, police and wanted levels, street props, pedestrians, weather, the helicopter, roofs, real scale, and the server's handshake, limits, persistence, scores and ghosts.

## Known limitations

- **The world forgets.** Knocked props and broken fences come back and traffic is new when you return; parked cars you drove away never return to their spot.
- **No water**: no harbour, rivers or bridges, and highways meet at level junctions. Places only connect to their four lattice neighbours, so a route can be longer than the crow flies.
- **Streaming.** The radar shows what's been built around you. After a teleport or a fast drive, the distance beyond about 1 km fills in over the first frames. The server keeps about 1.5 km built around each online player, so players far apart cost it more.
- **On foot** you can't climb onto ordinary roofs by yourself (walk or drive up a car park, or fly, then step out), and steps are scenery.
- **Car parks.** Traffic and police don't drive into them, so a car park is somewhere to lie low. Big vehicles (buses, trucks) don't fit through the gate.
- **Scenery.** Fences, hedges and walls break only for vehicles (on foot you still pass through them); the gas-station canopy posts, crane masts, pools, washing lines, flower beds, wrecks and ground clutter are scenery. Sheds, garages, containers, pump islands, tanks, silos and the other small buildings are solid. Traffic AI never hits props or fences, and doesn't slow down in the rain.
- **Neighbourhood life** (people in gardens, at playgrounds and courts, outside diners) is drawn by each browser on its own: other players see the same people in the same places, but not where they ran to. They never get hit (they always get out of the way), and they stay indoors at night and in the rain.
- **Rendering.** Wet-road gloss and puddles are GPU-only, and so are the far facade's windows and the detail fades. Far towns show their buildings as blocks (no roof furniture, spires or crowns). Rain falls inside car parks. Litter isn't shared between players.
- **Police** don't shoot or use spike strips; the helicopter never lands, and its searchlight is only blocked by a roof directly over you. Wanted levels don't persist across sessions. Getaway interceptors can get stuck on very sparse road networks (they reverse out).
- **Online:** slow motion becomes a camera kick (the shared clock can't slow down for one player); the player token is a bearer secret in `localStorage` (no accounts); rooms live in memory in one process, so don't load-balance replicas without sticky routing by seed. If a browser's `Math.sin` differs from V8's in the last bit (possible in Safari), the fingerprint check warns and server corrections cover the difference.
- **Trains.** The viaduct deck and the track bed aren't solid: you can't land a plane on the deck or drive along it, a car passes through it, and trains pass through anything on the track. Roads always go under the line on a bridge; there are no level crossings yet. While riding you can only watch (no getting off mid-line, no walking through the train or first-person seat); fare gates are scenery (you can walk through them). Only metro cores have stations, so smaller towns aren't on the network yet.
- **Interiors** are one storey: you get a tall building's ground floor (its lobby or shop floor), and a big one only up to about 56 × 36 m of it. There's one way in, the front door; a shop also lets you in anywhere along its shopfront. People inside stand or sit where they are (they don't walk about or react), only shop tills can be robbed, and nothing inside can be knocked over. Some doors aren't drawn on the building (farm buildings, some sheds), but E still works at the middle of the front wall.
- **The Interceptor at full speed** (570 m/s) can get ahead of the world being built: land and towns ahead may fill in as you arrive, and the server has more to build round you. Collisions are checked where you are each step (up to about 30 m apart at full speed), so you can pass through a thin tower.
- **Gamepads** are tested with the standard layout (Xbox and PlayStation pads in Chrome, Edge and Firefox).
