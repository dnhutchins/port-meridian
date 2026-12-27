# Port Meridian v25.18

A procedurally generated open world in the browser with a cyberpunk blackout story: the grid is down, and you bring the power back plant by plant. A seed is an endless land of cities, towns, villages and airfields joined by highways and country roads; the same seed always builds the same world. It is a solo game: your browser tab runs the whole world, and there is no game server.

**v25.18 — Over the Kerb.** Cars are harder to tip at a kerb. Sliding or turning over one, a car bumps up and loses a little speed; only a hard, fast slide still puts it over. Hits, ramps and crooked landings are as they were.

Earlier releases, from v25.17 back, are in [`CHANGELOG.md`](CHANGELOG.md).

```bash
# in a fresh folder with this package extracted
cp /path/to/old/port-meridian/.env.docker .
cp -r /path/to/old/port-meridian/apps/client/public/music/* apps/client/public/music/   # optional: reuse downloaded tracks
./scripts/build-docker.sh
./scripts/run-docker.sh
```

Coming from 12.x, that's all (from before 22.9, read its note about online saves). From an older version, see [Upgrading](#upgrading). The version-by-version history is in `CHANGELOG.md`.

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
- **City fill.** In the gaps: corner stores, banks, shopping centres, car parks with real (jackable) parked cars, scrap yards, vacant lots and small plazas. The pause menu's **CITY DENSITY** thins out the fill and the parcels for slower devices (streets keep plain buildings).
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
- **No popping.** Going from far to near, detail fades on rather than switching: the far blocks hand over to the detailed buildings around 800–880 m, houses and roadside buildings to their blocks further in, and trees, lamps, ramps and cars fade out at the end of their range. A town that has just finished loading fades its detail on over about a second and a half.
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

**Play** (`PLAY`, or `CONTINUE`): your browser tab runs the whole simulation. Progress is saved in that browser, per seed, and the title opens the city you last played (a `#seed=` link opens its own city, with CONTINUE for yours beside it). (Online play was removed in v22.9.)

**📅 DAILY** picks `daily-YYYY-MM-DD`: one world for everyone, all day, with its own campaign.

### Controls

| Key | Action | Key | Action |
|---|---|---|---|
| WASD / arrows | drive / walk | Shift | run / brake |
| Space | handbrake / climb (aircraft) | X | descend (aircraft) |
| E | enter / exit, ride along with a tow, **use a console**; **go into a building at its door**; **hold in the air to bail out** | **J** | **journal** |
| C | call / cancel tow | H | horn |
| **Q** | **drop a map pin where you're looking** (again: clear it) | T | skip an hour (not in the blackout's night) |
| V | first / third person | | |
| R, 1–3 | radio station | M | mute radio |
| G | ground textures | F | fullscreen |
| Esc | pause / menu (stats, look, weather, density) | F3 | performance readout (also `?perf` in the URL) |

**Gamepad** (the browser's standard mapping; plug in and press a button):

| Button | Action | Button | Action |
|---|---|---|---|
| RT / LT | throttle / brake & reverse | Left stick | steer / walk |
| Right stick | look | A | enter / jack / exit (hold in the air: bail out) |
| B | handbrake (driving) · run (on foot) | X | horn |
| Y | camera | LB | radio station (aircraft: descend) |
| RB | map pin | Back / View | journal |
| Start / Menu | pause | D-pad ↑ / ↓ | tow · skip hour (in menus: move, A select, B back) |
| D-pad ← / → | mute · next station | | |

**In a fight** (lesson 3 onward; solo):

| Input | Action |
|---|---|
| Mouse | point at a square or an opponent; click to walk there or strike |
| WASD / arrows · Enter or F | move the cursor a square · act |
| 1–4 · R | pick a tool (arc, baton, Pulse, coil) · next tool |
| Tab · O · Space · X | next target · overwatch (both actions) · end turn · slip away (from the grid's edge) |
| Q / E · C | turn the view a quarter · back to you |
| Pad | left stick cursor, A act, X next tool, Y end turn, D-pad ↑ overwatch, ↓ slip away, ← → targets, LB/RB turn the view, B back to you |
| Touch | tap a square, tap it again to go; buttons for the rest |

### The Blackout (J)

The **journal** shows your current mission, the grid's state, the access and gear you've earned, and your garage.

- **The grid.** The city has five feeders: civic, residential, commerce, transit and industrial. Each is `dead`, on `emergency` power, or `live`. The HUD chip shows the city's state: BLACKOUT, EMERGENCY POWER, PARTIAL POWER, POWER RESTORED. A dark feeder means dark lamps, windows, shopfronts, signs and signals.
- **What power gets you.** Civic power brings the radio back. Commerce power runs fuel pumps. Transit power runs the trains. Workshops (the mechanic's pad and the garage) work at half speed on emergency power and fully when live.
- **Mission 1, DARK CITY.** Find the marked office in the spawn city, search the back rooms for the utility closet, press **E** at the cabinet and turn the couplers (click or Space) until the feed on the left reaches the output on the right. The city's civic feeder comes up on emergency power, and you earn the municipal-network access and a commlink.
- **Then the Society of Watt.** A lineman called Harold sends you to the Electrons, who each teach one lesson at a street cabinet, a substation, the plant or City Hall, some behind a turn-based fight (chapter 1, *Electricity*). Chapter 2, *Data & Communications*, splices the fiber to the next city; chapter 3, *Systems & Software*, follows the wire to a machine on no map; chapter 4, *Hacking & Decking*, goes inside the network itself; chapter 5, *Machines & Control*, goes in at that machine's own door and lets it down. The missions are plain data in `cartridges/blackout/campaign.js`, and the grid's tables are in `grid.js`.
- **Progress** lives in your browser, per seed. The truth about where the power is going (`plot`) is kept out of everything the journal and HUD are given.

### Cops & Robbers

A game of its own, chosen on the title screen. You start with $200 and nothing you have to do.

- **Crimes count when somebody sees them, or an alarm goes.** Taking a car from its driver, hitting someone, ramming police, driving a dealer's car away. Reckless driving and red lights only count in front of police.
- **Tills.** Walk into a shop, go to the counter and press **E**. The alarm always rings, and the shop shuts for five minutes.
- **One to five stars**, and two to six police cars. Break their line of sight and stay out of it: they search where they last saw you, and the stars go one at a time. Some shops have a second door.
- **Four stars: roadblocks** on the road ahead of you. There is always a way past, a gap in the row or the pavement. **Five: the helicopter.** In its searchlight they all see you; outrun it, or get under a roof or a bridge.
- **A police car** can be taken too. **H** (L3, or SIREN on a phone) is its siren, and the traffic pulls over for you.
- **Arrest** comes when they box you in or catch you on foot: a tenth of your money, at least $100, and you're let go at City Hall.
- **Jobs**, one at a time, from the journal (**J**, ▲, or JOURNAL on a phone). Nobody hands you anything while the police are after you.
  - **Courier:** parcels across town, one after another, with extra for being quick. **Taxi:** pull up beside whoever's waving, and beat the meter; the time left is your tip.
  - **Hot food:** stop at a diner's door in a car and there's an order for somebody at home.
  - **Race:** drive to a chequered flag (⚑ on the map) and start it there. Against the clock, $250; each checkpoint says how far you are ahead of your best run.
  - **Getaway:** three stars and a crew in the back. $800 if you lose them all, $400 if they're still on you after two and a half minutes.
  - **Derby:** three others in the scrap yard, and the last car running gets $500. Hits there do twice the harm.
- **Kept, for each city:** your best times and takings, in this browser.

### Still here

- **🔧 Garage.** On a mechanic's pad (needs workshop power): buy the car you're in, respray it, swap wheels. Anywhere: have an owned car delivered to the kerb.
- **🚗 Car dealers.** Get into a car on a dealer's forecourt (the prompt shows the price). Buy it from the garage menu (J, then 1) wherever you are on the drive.
- **⛽ Gas stations.** Stop under the canopy for a second and a half (the commerce feeder must be up): a quick patch-up takes off up to 35% damage for a few dollars.
- **🚪 Inside buildings.** Walk up to almost any building's front door (a shop: anywhere along its shopfront) and press **E** to go in. Inside, the view becomes an isometric cutaway drawn by the same renderer as the street.
- **🚄 Trains.** Walk into a station's glass hall and press **E** at a ticket machine (the transit feeder must be up). Each destination shows its platform, the line, and the fare.
- **Towing and repairs.**

### Weather and feel

- Each world has its own seeded weather (clear, overcast, rain, fog, storms; spells of 3–6 minutes), the same every time for that seed. Rain and fog change the light; storms bring lightning and thunder; **wet roads cost grip** for a couple of minutes after the rain. The pause menu can pin the weather.
- Engine sounds per vehicle, tyre squeal and smoke, skid marks, sun shadows, speed lines and a camera kick, and a CC0 radio muffled when you're on foot.

---

## Deployment

The scripts: `build-docker.sh`, `run-docker.sh`, `status-docker.sh`, `logs-docker.sh`, `stop-docker.sh`. All read `.env.docker` (start from `.env.docker.example`). Since v22.9 there is one image and one container, the browser client (Nginx serving the built page); the game runs in the browser.

| Variable | Default | Meaning |
|---|---|---|
| `PM_CLIENT_IMAGE` | `port-meridian-client:v25.18` | Local image tag |
| `PM_CONTAINER_PREFIX` | `port-meridian` | The container is `<prefix>-client` |
| `PM_DOCKER_NETWORK_MODE` | `host` | `host` or `bridge` |
| `PM_CLIENT_PORT` | `8080` | The client's port (host mode listens on it directly) |
| `PM_BIND_ADDRESS` | `0.0.0.0` | Address the port is published on (bridge mode) |
| `PM_DEFAULT_CARTRIDGE` | `blackout` | The game the title screen opens with: `blackout` (the story), `free-roam` or `cops-n-robbers`. Built into the image: build again after changing it |
| `PM_FETCH_SOUNDTRACK` | `1` | Download the CC0 radio tracks before building |

An `.env.docker` from an older release still works: the old server's settings (`PM_SERVER_IMAGE`, `PM_SERVER_PORT`, `ALLOWED_ORIGINS`, `VITE_GAME_SERVER_URL`, `PM_MAX_*`, `PM_ROOM_IDLE_SECONDS`, `PM_WEATHER`, `PM_FILL_DENSITY`) are ignored.

- **Endpoint:** `GET /health-client`.
- **No registry access?** Build elsewhere and `docker save` / `docker load` the image.
- **Two versions side by side** (say an old release as "classic"): give the second copy its own folder and `.env.docker` with a different `PM_CONTAINER_PREFIX`, port and image tag, e.g.

  ```bash
  PM_CONTAINER_PREFIX=port-meridian-v12
  PM_CLIENT_IMAGE=port-meridian-client:v12.0
  PM_CLIENT_PORT=8081
  ```

  A release before v22.9 also runs its game server, so give it its own `PM_SERVER_PORT`, `PM_SERVER_IMAGE` and `PM_DATA_VOLUME` too. Releases before v12 always use the names `port-meridian-server`/`-client` and ports 8080/8000, so leave the older one on those. Image tags must differ, or one build replaces the other. Note that `run-docker.sh` and `stop-docker.sh` remove a `<prefix>-server` container left by an older release with the same prefix.

## Upgrading

- **From 19.5 to 19.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `39` (the black jets fly faster, and client prediction must agree): client and server must both be 19.6. Nothing to clear.
- **From 19.6 to 19.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only (the night city glow); protocol still `39`. Nothing to clear.
- **From 19.7 to 20.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `40` (where you are inside a building travels in the snapshots): client and server must both be 20.0. The world itself is unchanged (generator 34): nothing to clear.
- **From 20.0 to 20.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `41` (the furniture you walk round inside changed): client and server must both be 20.1. Nothing to clear.
- **From 20.1 to 20.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `42` (a new aircraft, and vehicle speeds in snapshots are now whole units/s): client and server must both be 20.2. Nothing to clear.
- **From 20.2 to 20.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only (smooth camera in flight); protocol still `42`. Nothing to clear.
- **From 21.34 to 21.35:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged.
- **From 25.17 to 25.18:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The towns and roads are the same; the generator is `53` because cars behave differently at kerbs.
- **From 25.16 to 25.17:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `52`).
- **From 25.15 to 25.16:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `52`).
- **From 25.14 to 25.15:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same; the generator is `52` because cars move by new physics.
- **From 25.13 to 25.14:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`). Only VIEW DISTANCE: FAR has the fuller streets.
- **From 25.12 to 25.13:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`). Only VIEW DISTANCE: FAR looks different.
- **From 25.11 to 25.12:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`). If the game runs slower than you like, set VIEW DISTANCE to NORMAL on the pause screen and reload the page.
- **From 25.10 to 25.11:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`); only how people move changed.
- **From 25.9 to 25.10:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`); only the people's models changed.
- **From 25.8 to 25.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`); only the people's models changed.
- **From 25.7 to 25.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`); only the people's models and how they are drawn changed.
- **From 25.6 to 25.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The world is the same (generator `51`); only what the buildings wear is new.
- **From 25.5 to 25.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `51`: every street and building stays where it was; nearly half the buildings have another shape, and some houses' doors are a few steps further in.
- **From 25.4 to 25.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `50`: the streets stay, but in the big cities many buildings stand somewhere else.
- **From 25.3 to 25.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `49`: the streets stay, but in the big cities most buildings stand somewhere else.
- **From 25.2 to 25.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, and this release doesn't change the world.
- **From 25.1 to 25.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `48`: the streets and about 95% of the buildings stay.
- **From 25.0 to 25.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `47`: the streets and about 95% of the buildings stay.
- **From 24.12 to 25.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `46`: the streets stay, but most buildings stand somewhere else.
- **From 24.11 to 24.12:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. A story save made in this version can't be read by an older one, which keeps a copy and starts again. Generator `45`: one cabin in open country.
- **From 24.10 to 24.11:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. A story save made in this version can't be read by an older one, which keeps a copy and starts again. Generator `44`: one office tower downtown has a records room.
- **From 24.9 to 24.10:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. A story save made in this version can't be read by an older one, which keeps a copy and starts again. Generator `43`: City Hall has a records room.
- **From 24.8 to 24.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged.
- **From 24.7 to 24.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions, and the cars in your garage keep the bodies they had. Generator `42` is unchanged.
- **From 24.6 to 24.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged.
- **From 24.5 to 24.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Cops & Robbers now keeps something for each city (best times and takings), so its title says CONTINUE for a city you've played. Generator `42` is unchanged.
- **From 24.4 to 24.5:** as below.
- **From 24.3 to 24.4:** as below.
- **From 24.2 to 24.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged.
- **From 24.1 to 24.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged.
- **From 24.0 to 24.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged. To open the site with the new game, set `PM_DEFAULT_CARTRIDGE=cops-n-robbers` in `.env.docker` before building.
- **From 23.9 to 24.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `42` is unchanged. Free roam looks different on purpose.
- **From 23.8 to 23.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear. A story save goes on where it was; one that had reached the end of lesson 5.2 gets a call from Pascal. A save from 23.9 that is past that call doesn't load in 23.8. Generator `42` is unchanged.
- **From 23.7 to 23.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear. A story save goes on where it was; one that had reached the end of lesson 5.1 gets a call from Pascal. A save from 23.8 that is past that call doesn't load in 23.7. Generator `42`: a controller stands on the floor of ANNEX's hall. Nothing else in the world has moved.
- **From 23.6 to 23.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear. A story save goes on where it was; one that had reached the end of chapter 4 gets a call from Harold. A save from 23.7 that is past that call doesn't load in 23.6. Generator `41`: ANNEX's hall has an inside, and two lamps more stand there. Nothing else in the world has moved.
- **From 23.5 to 23.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 23.4 to 23.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 23.3 to 23.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 23.2 to 23.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: the story's saves load as before, in both directions. To open the site with free roam, add `PM_DEFAULT_CARTRIDGE=free-roam` to `.env.docker` and build again. Generator `40` is unchanged.
- **From 23.1 to 23.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 23.0 to 23.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 22.20 to 23.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before, in both directions. Generator `40` is unchanged.
- **From 22.19 to 22.20:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: a save that finished lesson 4.2 gets a call from Shannon and Hartley. A save made in 22.20 past that point can't be read by 22.19. Generator `40`: ANNEX stands in one empty square of country, 3.5 to 7.5 km from Port Meridian; the rest of the world is the same.
- **From 22.18 to 22.19:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: a save that finished lesson 4.1 gets Hartley's call. A save made in 22.19 past that point can't be read by 22.18. Generator `39` is unchanged.
- **From 22.17 to 22.18:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: a save that finished chapter 3 finds Hartley waiting outside the telephone exchange. A save made in 22.18 past that point can't be read by 22.17. Generator `39` is unchanged.
- **From 22.16 to 22.17:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `39`: towers are entered at the front of their porch; the world looks the same.
- **From 22.15 to 22.16:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: a save that finished lesson 3.2 finds Shannon waiting down the street from the switching centre. A save made in 22.16 past that point can't be read by 22.15. Generator `38`: the inside of one warehouse changes; the world outside is the same.
- **From 22.14 to 22.15:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `37` is unchanged.
- **From 22.13 to 22.14:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `37` is unchanged.
- **From 22.12 to 22.13:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: a save that finished lesson 3.1 finds Shannon waiting outside the exchange. A save made in 22.13 past that point can't be read by 22.12. Generator `37` is unchanged.
- **From 22.11 to 22.12:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. Generator `37` is unchanged.
- **From 22.10 to 22.11:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The image now builds on `node:22-slim` from a committed lockfile and serves with nginx 1.30, so the first build downloads new base images. Nothing in the game changed; saves load as before. Generator `37` is unchanged.
- **From 22.9 to 22.10:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Nothing to clear: saves load as before. The first time you open the site without a link, it picks the saved city with the most missions done (it hasn't recorded which one you played last yet). Generator `37` is unchanged.
- **From 22.8 to 22.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The game is solo only now: `run-docker.sh` starts just the client and removes the old `port-meridian-server` container (with your `PM_CONTAINER_PREFIX`). Solo saves in the browser load as before; generator `37` is unchanged, so worlds are the same. **Online cash, garages and campaign progress are not carried into solo:** they lived in the server's database, which nothing reads any more. The data volume (`port-meridian-data`, or your `PM_DATA_VOLUME`) is kept and never deleted by the scripts; `run-docker.sh` reminds you it is there. Back it up if you want it (`docker run --rm -v port-meridian-data:/d -v "$PWD":/b alpine tar czf /b/pm-data.tgz -C /d .`), then remove it with `docker volume rm port-meridian-data`. The server's port (`PM_SERVER_PORT`, 8000) and any reverse-proxy rule forwarding `/ws/` can be closed. The old server settings in `.env.docker` are ignored and can be deleted.
- **From 22.7 to 22.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `53` (the terminal's answer): client and server must both be 22.8. Generator `37` is unchanged. A save at chapter 3's stub gets Harold's call. Nothing to clear.
- **From 22.6 to 22.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `52` (the far end's panel): client and server must both be 22.7. Generator `37` is unchanged. A save that sent the light gets Baud's call. Nothing to clear.
- **From 22.5 to 22.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `51` (the optics page): client and server must both be 22.6. Generator `37` is unchanged. A save that finished the splice gets Baud's call. Nothing to clear.
- **From 22.4 to 22.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `50` (the splice tray, the chapter): client and server must both be 22.5. Generator `37`: the telephone exchange's inside gains a carrier rack, nothing else moves. A save that finished lesson 5 gets Harold's call from where it stands. Nothing to clear.
- **From 22.3 to 22.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Generator `36` (countryside buildings, props and parked cars get new ids, so some farmhouses' insides change; towns are unchanged); protocol still `49`, but client and server build the world together, so both must be 22.4. A player saved inside a countryside building may find a different room there. Nothing to clear.
- **From 22.2 to 22.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `49` (lesson 5: the short, the callsign, the Society on the steps): client and server must both be 22.3. The world is unchanged (generator `35`); saves carry over, and a save finished at lesson 4 goes on to Harold's next call. Nothing to clear.
- **From 22.1 to 22.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `48` (lesson 4: the coil and the jammer): client and server must both be 22.2. The world is unchanged (generator `35`); saves carry over, and a save finished at lesson 3 goes on to Harold's next call. Nothing to clear.
- **From 22.0 to 22.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client only: protocol `47` and generator `35` are unchanged. Rebuild the client image, so nginx serves the new manifest with its type.
- **From 21.35 to 22.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `47` (fights and lesson 3): client and server must both be 22.0. The world is unchanged (generator `35`), and saves carry over: an old save simply has no tools yet. Nothing to clear.
- **From 21.33 to 21.34:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged. Aircraft on a pad change: climb and dive are now the left stick (planes) or the triggers (helicopters), not B and LB.
- **From 21.32 to 21.33:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `46` and generator `35` are unchanged; the client and server change together (the lessons are in the shared simulation), so rebuild both images. A saved campaign carries on: one that was waiting on the old lesson stub (`continuity`) now asks you to go to Farad's address.
- **From 21.31 to 21.32:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `46` and generator `35` are unchanged; the client and server change together (the scene and the clock are in the shared simulation), so rebuild both images.
- **From 21.30 to 21.31:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged.
- **From 21.29 to 21.30:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged.
- **From 21.28 to 21.29:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged, and there are no new files to fetch.
- **From 21.27 to 21.28:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged. The client image carries six new model files (`person-*.glb`, `player*.glb`, `people.json`).
- **From 21.26 to 21.27:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged.
- **From 21.25 to 21.26:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `46` and generator `35` are unchanged.
- **From 21.24 to 21.25:** extract into a fresh folder, copy `.env.docker` (and music), build, run. The world changed (generator `35`, protocol `46`): shops' insides and a few parked cars, so client and server must both be 21.25. Nothing to clear: no course, ramp or record moved, and the server keeps no one inside a building.
- **From 21.23 to 21.24:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.22 to 21.23:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.21 to 21.22:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.20 to 21.21:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.19 to 21.20:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.18 to 21.19:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.17 to 21.18:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.16 to 21.17:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.15 to 21.16:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.14 to 21.15:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged.
- **From 21.13 to 21.14:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, and so are the model files.
- **From 21.12 to 21.13:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, and so are the model files.
- **From 21.11 to 21.12:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, and so are the model files.
- **From 21.10 to 21.11:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged. The model files are regenerated (mirrors, the pickup's bed); `/models/` is still about 2.1 MB.
- **From 21.9 to 21.10:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged. `/models/` is now about 2.1 MB (the box truck and tow truck, near and far).
- **From 21.8 to 21.9:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged. `/models/` is now about 1.5 MB (each vehicle also has a `-far.glb`).
- **From 21.7 to 21.8:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged. The client image now serves `/models/` (about 360 KB); if those files are missing the game draws vehicles the old way.
- **From 21.6 to 21.7:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `45` and generator `34` are unchanged, so servers, worlds and saves carry over. The server image now carries `ws` 8.23.0 (security fixes), so rebuild it too.
- **From 21.5 to 21.6:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, so servers, worlds and saves carry over.
- **From 21.4 to 21.5:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, so servers, worlds and saves carry over.
- **From 21.3 to 21.4:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, so servers, worlds and saves carry over.
- **From 21.2 to 21.3:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only: protocol `45` and generator `34` are unchanged, so servers, worlds and saves carry over. The software renderer is gone (`?renderer=software` does nothing); the browser must support WebGL2.
- **From 21.1 to 21.2:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `45` (a new `scene` message): client and server must both be 21.2. The world is unchanged (generator `34`). Saves migrate: a game that was waiting on the old placeholder mission picks up at the Harold scene. Online play is hidden in the title screen (open `/?online=1` to bring the server controls back for development).
- **From 21.0 to 21.1:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Client-side only (neon look): protocol `44` and generator `34` are unchanged, so servers, worlds and campaigns carry over.
- **From 20.4 to 21.0:** extract into a fresh folder, copy `.env.docker` (and music), build, run. Protocol `44`: client and server must both be 21.0. The world is unchanged (generator `34`), so there is nothing to clear. Each seed starts a fresh campaign, and the old scores and ghosts tables are no longer read (they stay in the database, harmlessly). Your cash and garage carry over.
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
packages/engine/src/          the open world, with no game in it
  index.js     versions, constants, seed helpers
  world.js     the generator: seeded skeleton (places, highways, terrain), per-piece generation
               in small steps, streaming, and the world queries everything else uses
  parcels.js   the parcel recipes (homes, gas stations, container yards …) laid out facing a street
  interiors.js building interiors: rooms, furniture and people, generated per door from the seed
  physics.js   vehicle and on-foot physics: one input command = one deterministic step
  sim.js       the simulation: traffic, pedestrians, tow, mechanics, trains, insides
  props.js     street furniture knocks; weather.js the seeded weather timeline
packages/kits/src/            what a game can use: fights in turns, conversations, consoles, police, a list of missions
cartridges/                   the games
  index.js     the list the title screen shows
  blackout/    the story: missions, dialogue, puzzles, its places in the world, its panels and pictures
  free-roam/   the world with nothing added
  cops-n-robbers/   crimes, tills and fines; the police are a kit
apps/client/src/
  game.js         renderer, camera, input, and the host of the tab's simulation
  main.js, choose-game.js   the start: which cartridge
  big-map.js, hud.js, journal.js, touch-hud.js   the map, the HUD, the journal, a phone's controls
  gl-renderer.js  WebGL2 backend for the triangle pipeline; textures.js procedural materials
  far-worker.js   builds far-off towns in the background for the far layer (far-data.js: what it keeps)
  audio/          procedural sound effects and the radio
```

- **One world, from the seed.** The browser runs the generator, physics and simulation code in `packages/engine`, which depends on nothing but the seed (no clock, no unseeded random numbers, no build order), so the same seed always builds the same world. It builds the starting city, then streams pieces in around the camera.
- **Input.** The client turns input into commands (`{seq, dt ≤ 50 ms, throttle, steer, heading, brake, handbrake, descend}`) and hands them to the tab's simulation, which runs the same deterministic step per command; one-off actions (tow, skip the hour, consoles) go through `sendAction`.
- **Renderer.** Scene code culls polygons on the CPU and writes camera-relative world vertices; the WebGL2 vertex shader does the camera rotation and perspective projection (WebGL2 is required; there is no software fallback). Textures are procedural; night, windows, wet roads and fog are done in the shader, and so is the far facade (the facade textures' window grid drawn without a texture, filtered for distance). Levels of detail cross-fade with a screen door: each triangle carries a slice of an 8×8 Bayer pattern, and two versions of a building with complementary slices share the pixels between them.

## Development

```bash
npm --prefix apps/client install
npm run dev                 # Vite client on :5173
npm run check               # lint and every test suite
```

`dev-tools/` has the rest (each file's header says how to run it): lint config, a story run-through (`story.mjs <port> <outDir>`), the record of the whole story for comparing two builds (`story-record.mjs`), the vehicle model generator and its review shots (`make-models.mjs`, `model-shots.mjs`), fixed-camera shots and their comparison between two builds (`camera-shots.mjs`, `shots-diff.py`), frame times (`perf.mjs`, `frames.py`) and the world-identity check (`world-sig.mjs`). The browser ones need Playwright and Chrome. `docs/RENDERER-DESIGN.md` is the plan the renderer work followed, and `docs/DETAIL-PLAN.md` is the plan for more detailed models. `CLAUDE.md` holds the project notes and working rules. Every pull request runs `npm run check` through `.github/workflows/check.yml`.

The tests cover generator determinism (the starting city, and every piece whatever order it's built in), the endless world (places, routes between towns, unloading, terrain, countryside, tracks), physics replay, the grid and campaign (missions, persistence, the hidden plot kept out of the client's summary), the lessons' puzzles, the relay puzzle, street props, pedestrians, weather, roofs, real scale, and the controls (every key reachable from a pad and a phone).

## Known limitations

- **The world forgets.** Knocked props and broken fences come back and traffic is new when you return; parked cars you drove away never return to their spot.
- **Water** is lakes and the rivers running out of them: there is no coast or harbour, towns stay dry, and roads cross rivers on embankments rather than bridges. Places only connect to their four lattice neighbours, so a route can be longer than the crow flies.
- **Streaming.** The radar shows what's been built around you. After a teleport or a fast drive, the distance beyond about 1 km fills in over the first frames.
- **On foot** you can't climb onto ordinary roofs by yourself (walk or drive up a car park, or fly, then step out), and steps are scenery.
- **Car parks.** Traffic doesn't drive into them. Big vehicles (buses, trucks) don't fit through the gate.
- **Scenery.** Fences, hedges and walls break only for vehicles (on foot you still pass through them); the gas-station canopy posts, crane masts, pools, washing lines, flower beds, wrecks and ground clutter are scenery. Sheds, garages, containers, pump islands, tanks, silos and the other small buildings are solid. Traffic AI never hits props or fences, and doesn't slow down in the rain.
- **Neighbourhood life** (people in gardens, at playgrounds and courts, outside diners) is drawn by each browser on its own: the same people in the same places for a seed, but not where they ran to once you leave. They never get hit (they always get out of the way), and they stay indoors at night and in the rain.
- **Rendering.** Wet-road gloss and puddles are GPU-only, and so are the far facade's windows and the detail fades. Far towns show their buildings as blocks (no roof furniture, spires or crowns). Rain falls inside car parks.
- **Trains.** The viaduct deck and the track bed aren't solid: you can't land a plane on the deck or drive along it, a car passes through it, and trains pass through anything on the track. Roads always go under the line on a bridge; there are no level crossings yet. While riding you can only watch (no getting off mid-line, no walking through the train or first-person seat); fare gates are scenery (you can walk through them). Only metro cores have stations, so smaller towns aren't on the network yet.
- **Interiors** are one storey: you get a tall building's ground floor (its lobby or shop floor), and a big one only up to about 56 × 36 m of it. A building's doors are worked out from its shape (since v21.25): a row of shops has an inside behind each door, and a business with several doors has one inside with a doorway for each. People inside stand or sit where they are (they don't walk about or react), and nothing inside can be knocked over. Some doors aren't drawn on the building (farm buildings, some sheds), but E still works at the middle of the front wall.
- **The Interceptor at full speed** (570 m/s) can get ahead of the world being built: land and towns ahead may fill in as you arrive. Collisions are checked where you are each step (up to about 30 m apart at full speed), so you can pass through a thin tower.
- **Gamepads** are tested with the standard layout (Xbox and PlayStation pads in Chrome, Edge and Firefox).
