# Changelog

## v25.18 — Over the Kerb

- **A kerb no longer tips a car so easily.** Each wheel that slid into a kerb took a third of the car's sideways speed, low down, from 38 km/h on, and that was enough to roll most cars at 70 km/h.
  - Now a wheel takes a tenth: the car bumps up and slows a little.
  - Only from about 80 km/h sideways does the kerb begin to hold it, and wholly at 130. A compact, coupe, pickup or van sliding into a kerb then goes over from somewhere between 110 and 125.
- **The rest of Rollover is as it was:** hits, ramps, crooked landings, and a lorry, bus or tow truck leaning over in a slide.
- **Towns and roads are the same.** The generator is `53` because cars move differently. Saves load as before.
- **Checked:**
  - Cars driven at random at full speed for 25 seconds each, two sets of 240: 108 and 95 went over before, 38 and 26 now.
  - Cars slid into kerbs at 14 places, both ways: at 72 km/h, 95 to 100% of compacts, pickups and vans went over before, none now; at 126 km/h about two in three, before and now.
  - New test: under 5% go over at 72 km/h sideways, at least 40% at 130. The other ten tests of the car's body pass unchanged.
  - The traffic drives as before: the same to the last digit in two runs of a minute.
  - Lint, the build and the smoke test (at NORMAL and at FAR) pass. The quick check: 594 tests, 576 passed, 0 failed, 18 long ones skipped.
- **Not checked:** how it feels at the wheel; the Docker images. The long tests were left to GitHub.

## v25.17 — Tunnel Maps

- **Tunnels are marked on the radar and on the big map,** as on a paper map: the open ramps between two pale walls, a white bar at each mouth, and between the mouths a pale road with broken edges. The streets that pass over are drawn whole.
- **Express lines** are broken where they run in a tunnel.
- **Zoomed out, the big map shows a built town's main roads** outside its centre too. Only the centre's streets were there, so a tunnel lay in an empty field.
- **Airports are where they really are.** A town has several places where its airport may come. The big map drew them all as grey blocks, streets or no streets, and the airport's marker, with the GPS route to it, went to the first of them. Of a built town it now shows the one airport, and leads there. A town that isn't built yet still shows every place.
- **The world is the same** (generator `52`), and so are saves.
- **Checked:**
  - By eye: the radar over a tunnel and on the ramp at its mouth; the big map at three zooms.
  - New tests: a tunnel's broken edges run from mouth to mouth with a bar at each, on the plan and on the tiles; an express line is broken exactly where it is underground; the airport's marker is in the middle of the real airport.
  - Lint, the build and the smoke test (at NORMAL and at FAR) pass. The quick check: 593 tests, 575 passed, 0 failed, 18 long ones skipped.
- **Not checked:** an express line's tunnel by eye (the nearest is 11 km out); a phone's radar; the Docker images. The long tests were left to GitHub.

## v25.16 — Smooth Drive

The game stopped for a third of a second now and then on a long drive, and once for two thirds. There were two causes, and nothing looks or plays differently for removing them.

- **The longest stop was a railway.** Working out what lies ahead is done a small piece each frame. But a wind farm asked for the railway lines near it, all at once, with every lane and lake along them. Those now come a piece at a time too, and a line whose path is known to pass elsewhere isn't worked out at all.
- **The others were the browser clearing away memory.** It has to look at every object the game keeps, and it hurries when the game makes many new ones.
  - Fewer kept: litter and grime are rows of numbers instead of an object for each piece; a distant highway's points and a distant town's streets are made only when somebody asks. The page keeps 340 MB instead of 455 after the same drive.
  - Fewer made: 13 MB a frame on a fast drive instead of 17. The height of the land remembers the nine towns round you, a person's skeleton is worked out without throwaway lists, and the renderer uses one table where it made a new one for each draw.
- **The world is the same** (generator `52`), and so are saves.
- **Checked:**
  - A long fast drive at VIEW DISTANCE: FAR on an Intel HD 4600, 600 frames with idle time between them, as on a faster computer, one run of each: the four longest frames were 625, 385, 351 and 298 ms in v25.15; 149, 116, 99 and 95 now. Frames over 60 ms: 18 before, 9 now. A typical frame is about 1.5 ms quicker.
  - The same world: 40,000 heights of land, the lakes, wind farms and railways over a wide area, and the roads and buildings along a drive are the same to the last digit; so is the traffic, in two runs of a minute (compared with v25.15).
  - The same picture (also before Rollover): of three views at NORMAL and FAR, two are within 0.1%. The third, a road by day, differs by 0.11% and 0.23%: loose paper blowing about, clouds and the like; two pictures of the old version differ by 0.07% there.
  - New tests: no step of the look-ahead works out more than one corner's lakes (it fails on the old way); a highway's points; the land's height; taking litter away with its town.
  - Lint, the build and the smoke test (at NORMAL and at FAR) pass on top of Rollover. The quick check: 590 tests, 572 passed, 0 failed, 18 long ones skipped.
- **Not checked:** a fast graphics card, so how it feels there; a drive of many minutes; the Docker images. Some short pauses are left: a clean-up still costs 100 to 250 ms on this machine, and one lake can take some 90. The long tests were left to GitHub.

## v25.15 — Rollover

- **Cars are real bodies now** (`docs/CAR-PHYSICS-DESIGN.md`): weight, four sprung wheels and a shell, moved by ordinary physics. They tip, tumble, slide on their roofs with sparks flying, and lie where they stop.
  - What rolls a car: a hard hit in the side (from about 70 km/h, car to car), one wheel on a ramp, a kerb struck while sliding sideways, a crooked landing, a wall. Vans and trucks also when you swerve flat out.
  - What doesn't: ordinary driving. Speed, braking and turning on the road are as they were, and hard corners don't tip a car, a coupe or a pickup.
  - In the air S lifts the nose, and A and D lean the car.
  - It goes for everybody: traffic you hit, parked cars, police, the derby.
  - Every vehicle has an underside, and from the driver's seat the world really is upside down.
- **A car that has rolled over catches fire, and explodes 4 to 5 seconds later.** So does one that is smashed up completely, which used to be a dead car waiting for a tow.
  - Press E and get away from it. Caught in the blast, you wake up a few streets away, $150 poorer. A little farther off you are only thrown.
  - The blast throws cars, people and street furniture, and sets the nearest cars alight, so one can follow another.
  - People from the traffic get out and run. Nobody is killed.
  - A burnt shell is left. It goes once nobody is near.
  - A car of your own is rebuilt by the garage, for 22% of its price.
  - In Cops & Robbers, blowing up a car is a crime, and being knocked out ends the chase and the job.
  - No blast hurts you during one of the story's scenes or fights.
- A towed car is set back on its wheels.
- The world is the same; the generator is `52` because the simulation changed.
- **Checked:**
  - Driving with the new body against driving without it: speed, braking and turning match within 5% for every type. With its wheels flat on the road a car is still moved by the old code.
  - Dropped, thrown, struck and driven off ramps, every type comes to rest, on the ground and the right way in its numbers. About 70 cars driven wildly through the city: none sank, jumped or got stuck. 464 cars left leaning on ramps could all be driven off.
  - An hour of hard driving by the police's driver: no car rolled over by itself.
  - A car park of 50 with one set alight: 5 went up before it died out, and a tick took no longer than on a quiet street.
  - By eye, from pictures: rolling, lying on the roof (four types, outside and from the seat), fire and explosion by day and night, waking up.
  - The quick check passes on top of v25.14 (586 tests: 568 passed, 0 failed, 18 long ones skipped), and so do lint and the build. So does the browser smoke test.
- **Not checked:** how it feels to drive, which only the owner can judge; how it sounds; the frame rate with explosions on a real graphics card; a phone or gamepad; the story played through with it; the camera-shot comparison; the Docker images. The 17 longest tests are left to GitHub.

## v25.14 — Full Streets

The second of three releases that push the horizon out (`docs/HORIZON-DESIGN.md`). The fuller streets are for VIEW DISTANCE: FAR; at NORMAL every car and walker moves as before.

- **Traffic and walkers twice as far.** Cars are kept to about 760 m (from 380) and people walking to about 520 m (from 260): in a city some 45 more cars and 60 more people. They are thinner than near you, and real: the car you see far off is the one that reaches you.
- **The street round you is as busy as before.** The new ones are a second ring, with numbers of its own. A share of it goes on the road you are on, since that is what you see from a street.
- **Nobody appears in plain view ahead of you.** Whoever is added comes in behind you, past the distance at which cars fade out, or behind a building.
- **Distant cars have lamps after dark:** white coming, red going.
- **Traffic costs less at either setting.** A car used to look at every other vehicle and walker in the town to see who was in its way; now it asks only the squares around it.
- **The world is the same** (generator `51`), and so are saves.
- **Checked:**
  - The quicker way gives the same traffic: every car, walker and message over a minute, walking and driving, in two runs, is the same to the last digit as in v25.13. A tick takes 2.2 ms instead of 3.4.
  - The wide streets, a tick (median): 3.1 ms standing downtown (1.8 without), 4.0 driving into town (3.0 without). The slowest one in twenty takes about 2 ms more. Drawing them: 0 to 6 ms more a frame on an Intel HD 4600.
  - How full: 27 cars near you (26 before) and 44 beyond; 41 walkers (40) and 62 beyond. From six streets, some three cars and nine walkers in sight past 380 m, where there was mostly nothing.
  - No car was added in plain view in 100 seconds of standing and driving. A new test holds that, the numbers, and the search by squares against a plain one.
  - Pictures by day and night: two streets, a rooftop, and a road with cars set along it.
  - Lint, the build and the smoke test pass; the smoke test was run at NORMAL and at FAR (`PM_REACH=far`). The quick check: 568 tests, 550 passed, 0 failed, 18 long ones skipped.
- **Not checked:** a fast graphics card; chases, jobs and the story played through at FAR beyond what the smoke test does; a closed street with a longer queue; tunnels and the expressway with more traffic; a phone; the Docker images. The long tests were left to GitHub.

## v25.13 — Clear Air

The first of three releases that push the horizon out (`docs/HORIZON-DESIGN.md`). All of it is for VIEW DISTANCE: FAR; NORMAL is as it was.

- **You see twice as far from the street.** The haze used to close at 820 m by night and 1,040 m by day; now it does at 1,640 m and 2,080 m. It still begins close by, so what is far still looks far.
- **The far city shows from the ground.** Skylines, streets and lamps past the detailed city (880 m) used to be drawn only by day or from higher up. A town appears from the street once its real outline is ready; the made-up outlines that stand in for it meanwhile are for the air only.
- **Weather keeps its weight.** Rain and storms open up less than clear air, and full fog is as thick as before.
- **The blackout is dark to the horizon.** Far street lamps never followed the grid, which the haze hid at street level. They do now, from the street and from the air.
- **The world and the simulation are the same** (generator `51`).
- **Checked:**
  - FAR against v25.12 in pictures: a long street by day, dusk and night, in rain and fog; a rooftop; open ground outside the city; the story's blackout from a street and a rooftop.
  - NORMAL against v25.12: no pixel differs in the pictures compared, by day, at night and in fog.
  - Driving into the city at night, two runs of each version in turn on an Intel HD 4600: 31 and 33 ms of processor time a frame before, 32 and 32 ms after. Memory is the same within 7 MB.
  - New tests for the clearer air in every thickness of fog, and for the rules above.
  - Lint, the build and the smoke test pass (the smoke test at NORMAL). The quick check: 565 tests, 547 passed, 0 failed, 18 long ones skipped.
- **Not checked:** a fast graphics card; the story's power-on scene played through at FAR; flying; tunnels, the expressway and Cops & Robbers at FAR; a phone; the Docker images. The long tests were left to GitHub.
- **Known:** the game's own cars still live within about 380 m of you and walkers within 260 m, so the streets beyond look empty. That is the next release.

## v25.12 — Farther

- **Lights and detail reach twice as far** on a computer with its own graphics card, so less appears and changes close ahead of you:
  - **Light:** street lamps, headlights and light bars really light the street out to 240 m (from 120), up to 240 lights at once (from 64); painted pools of light carry on to 600 m.
  - **Vehicles and people** keep each level of their models twice as far; cars become plain shapes at 350 m (from 175).
  - **Buildings** show their near detail to 300 m (from 150), and windows with depth to 140 m (from 70).
  - **Streets:** props, signals, signs, road markings, fences and lots; garden and street trees.
  - **Sun shadows** cover a square of 300 m (from 150), as sharp as before.
  - Litter, weeds and the trees of a wood go one and a half times as far.
- **Lights fade in.** They used to come on in a hard line across the street at the edge of their reach. This is so at either setting.
- **A setting:** VIEW DISTANCE on the pause screen, NORMAL or FAR, from the next time the page is opened. Until you choose, a separate graphics card (or an Apple chip) gets FAR, and phones, processor graphics and unknown cards NORMAL.
- **Moving fast:** a block whose near detail isn't ready shows its distant version meanwhile, instead of being drawn the slow way.
- **The world and the simulation are the same** (generator `51`). The detailed city still ends at 880 m, and the simple one beyond it is as it was.
- **Checked:**
  - NORMAL against v25.11, before the lights' fade: six street pictures by day and night, at most 0.02% of pixels differ.
  - FAR against NORMAL: pictures of three streets, downtown and a rooftop view, by day and night.
  - Driving and flying through the city for half a minute each at both settings. On this machine (an Intel HD 4600 and a processor from 2013) FAR adds about 11 ms of processor time a frame while driving (23.5 to 35 ms), and 45 MB of kept meshes.
  - New tests for the choice of setting, the larger grid of lights against a plain calculation, and the distances.
  - Lint, the build and the smoke test pass (at NORMAL). The quick check: 564 tests, 546 passed, 0 failed, 18 long ones skipped; the long comparison of the people's files was run too, and passes.
- **Not checked:** a fast graphics card, so FAR's real frame rate; rain, dusk, tunnels, the expressway and the Underlay at FAR; Cops & Robbers and the story at FAR; a phone; the Docker images. The other 17 long tests were left to GitHub.
- **Known:** a pause of about a third of a second for clearing memory comes now and then in long drives on this machine, at NORMAL as much as at FAR.

## v25.11 — The Walk

- **People move like people** (`docs/PEOPLE-DESIGN.md`): the player, everybody on the street and the story's people.
  - **Feet stay where they land.** The heel strikes, the foot rolls and pushes off, and the body passes over it. The feet used to slide.
  - **Running is its own movement:** short contact, both feet off the ground, the back leg folding, bent elbows, a lean that grows with speed.
  - **Hips and shoulders turn against each other,** the hips dip and sway, and the head stays level.
- **Standing is standing.** The weight rests on one leg and shifts now and then; people breathe and look about. Before, whoever stopped froze in the middle of a step.
- **People waiting at a kerb or for a cab stand still** instead of holding a stride.
- **Turning takes a moment,** with small steps on the spot, where people used to snap to a new heading.
- **Falling and getting up** are movements too, and nobody lies as stiff as a board. A person with an umbrella holds its handle.
- **Drivers and seated people** sit as before and look about a little.
- **The world and the simulation are the same** (generator `51`), and so are the story and saves. Nobody walks faster, slower or elsewhere; only the drawing changed.
- **Checked:**
  - New tests, on all three skeletons: a planted foot stays put at six speeds and never sinks; no limb stretches or jumps through starting, stopping, turning, running and falling; arms go against legs; standing feet don't move while the hips do; a seated body is exactly where the vehicles expect it; a skirt or a dress covers the thighs in every stride.
  - Pictures: each gait in eight steps from the side, standing and turning from the front; the player and a real pedestrian filmed in the running game.
  - It costs 8 millionths of a second more per person per frame than before.
  - Lint, the build and the smoke test pass. The quick check: 560 tests, 542 passed, 0 failed, 18 long ones skipped; the long comparison of the people's files was run too, and passes.
- **Not checked:** playing it by hand, the story's scenes and the conversations in motion, getting in and out of cars and aircraft in motion, somebody waiting at a kerb in the running game (a test covers it), slopes and stairs, a fast graphics card, a phone or gamepad, and the Docker images. The other 17 long tests were left to GitHub.
- **Known:** feet are set for level ground, so on a slope they can stand a little in or off it, as before. At a full run a raised knee can show up to 4 cm through a skirt's hem.

## v25.10 — The Cast

- **The story's people have figures of their own** (`docs/PEOPLE-DESIGN.md`): each a face, a build, hair and the clothes of their work, in the colours they always had.
  - Harold has a grey moustache and an orange work jacket with reflective bands. Farad has a plait and a tool belt. Ohm has a beard and a shop apron. Henry has a short beard and a bomber jacket.
  - Joule has goggles and a work vest over a dark shirt. Baud has glasses, a tie and a cardigan. Hartley has a long high-collared coat. Pascal has a flat cap and a bib.
  - Candela has a bun, glasses, a cardigan and a skirt. Gilbert has a white beard and a waistcoat. Shannon has locs and a headset.
- **Police wear a uniform:** a peaked cap, a tie, a plain round badge and a belt with pouches, on two bodies with two faces each. No real force's badge, and no guns. The story's guards wear the same in their own dark colours.
- **Fetched only when needed.** Each of these figures is loaded when that person is first drawn. Until then they are drawn as before, in a plain top and trousers.
- **Cleaner collars** on every passer-by's top, hoodie and dress, and a whole collar at the back of coats.
- **A look may name a `figure`** (for cartridges): one of `people.json`'s cast, or `officer`.
- **The world is the same** (generator `51`), and so are the story and saves.
- **Checked:**
  - A new test: every cast file whole, within its triangles, its weights adding up, and each one named by a cartridge. The rule that nothing below the crotch hangs on the pelvis alone covers the cast too.
  - Pictures in the game: all eleven and the officers from the front, six of them from the side in mid-stride, and all eleven at the middle and far levels.
  - An officer at the wheel of an open car.
  - Lint, the build and the smoke test pass. The quick check: 555 tests, 537 passed, 0 failed, 18 long ones skipped; the long comparison of the people's files was run too, and passes.
  - The new files are 6.9 MB in all before compression, about 0.5 MB for each person met.
- **Not checked:** playing it by hand, the story replayed with the new figures, a police chase in the browser, frame time with several of the cast close by, a fast graphics card, night, a phone or gamepad, and the Docker images. The other 17 long tests were left to GitHub.
- **Known:** the movement is as stiff as before. That is next.

## v25.9 — Passers-by

- **Everybody on the street has a new body** (`docs/PEOPLE-DESIGN.md`), made the way the player's was in v25.8:
  - **Four bodies:** a younger and an older, heavier woman and man, each with two faces. Some men have a beard, some women glasses.
  - **The whole wardrobe again,** with real cloth: T-shirts and long sleeves with bare arms or cuffs, hoodies with a pocket and a hood that goes up in the rain, buttoned coats with lapels, skirts, dresses, trousers and shoes.
  - **Four kinds of hair,** with locks. Children have a child's larger head.
  - **Drivers, people in rooms and the story's people** wear the new bodies too. Harold, Ohm and Henry are men and Farad is a woman, as the story has always said.
- **Three levels of detail:** close, from 8 m and from 36 m.
- **Clothes and colours still come from each person's seed.** Only the body goes with them now: a skirt or a dress is on a woman.
- **Ready for the walk:** every figure, the player's too, has a waist, collarbones and toes. They move with their neighbours for now.
- **The world is the same** (generator `51`), and so are the story and saves.
- **Checked:**
  - New tests: every outfit within its level's triangles; no thigh through a skirt or a dress at eight points of a stride; the files made from the generator as it is now.
  - Pictures: twelve passers-by, all eight faces from two sides, children, rain, walking, running, seated and lying down, the far level, and the story's named people.
  - Lint, the build and the smoke test pass. The quick check: 554 tests, 536 passed, 0 failed, 18 long ones skipped; the long comparison of the people's files was run too, and passes.
  - The player at the wheel of an open car.
  - Frame time on an Intel HD 4600 against v25.8: 12 to 14 ms more with eight people within 6 m, about 8 ms more with 24 people 14 m away, the same with 24 people 50 m away.
  - The people's files are 4.9 MB instead of 1.1, before compression.
- **Not checked:** playing it by hand, pictures of the new bodies as drivers or at night, a fast graphics card, all the camera shots, the story replayed, a phone or gamepad, and the Docker images. The other 17 long tests were left to GitHub.
- **Known:** the movement is as stiff as before, and standing still can leave the legs in mid-step. The walk comes after the models.

## v25.8 — The Player

- **The player is a new figure** (`docs/PEOPLE-DESIGN.md`): the same open teal jacket, white tee, jeans, tan boots and short dark hair, on a real body.
  - **One body** instead of about fifteen tubes pushed into each other. Shoulders, seat and knees bend as one surface.
  - **Real clothes:** folds at the elbow, wrist, knee and ankle, a ribbed hem and cuffs, a turned-up collar, a belt and buckle, laced boots with a sole and heel.
  - **A sculpted face** with eyes behind lids, brows, lips and ears, hair with locks, and hands with fingers.
  - **Each surface has its own finish:** skin, hair, knit, denim, leather and metal, with a weave you can see close to.
  - Truer proportions: narrower, higher shoulders and a smaller head.
- **The "diaper" is gone, on everybody.** The hips were a shell that hung 23 cm below the hip joints and followed the pelvis alone, so the legs swung past it. It now ends at the crotch and goes with the thighs.
- **The world is the same** (generator `51`), and so are the story and saves.
- **Checked:**
  - New tests: nothing below the crotch hangs on the pelvis alone, in every people file (v25.7's files break this rule); the triangle limits; a finish on every surface; and the builder's surfaces closed and facing out. The people, vehicle, model, door and foot-camera tests pass.
  - Pictures: the player from four sides, walking, sprinting, seated, the face close to, in play by day and night, and at the wheel of an open car beside v25.7. Passers-by in six outfits.
  - Frame time on an Intel HD 4600: about 2 to 3 ms more with the player in view, close to the noise of the measurement.
  - Lint, the build and the smoke test pass. The quick check: 551 tests, 534 passed, 0 failed, 17 long ones skipped.
- **Not checked:** playing it by hand, a fast graphics card, all the camera shots, the story replayed, a phone or gamepad, and the Docker images. The 17 long tests were left to GitHub.
- **Known:** standing still can leave the legs where the last step stopped, as before. The walk is the next release of the design. Passers-by are otherwise as they were: their turn is the one after.

## v25.7 — Facades

- **Twelve kinds of wall instead of four** (`docs/CITY-DESIGN.md`). A third of a city's buildings wear one of the eight new ones, each in a few colours of its own:
  - **Stone:** cut blocks, and tall windows with a keystone.
  - **Stucco:** smooth render and moulded window frames, on houses too.
  - **Concrete frame:** bare columns and floors with wide windows between.
  - **Ribbon windows:** bands of glass from end to end.
  - **Art deco:** fluted piers all the way up, with patterned panels set back between them.
  - **Loft:** brick, with big steel windows of many panes. Some sheds are lofts.
  - **Panel:** mid-century, a coloured panel under each pair of windows in a bright grid.
  - **Shop row:** brick, with pairs of arched windows. Terraces can wear it.
- **Parts of town look different.** Each district leans to its own first, second and third choice, and downtown to different ones every 160 m.
- **Real depth close by,** as before: windows set back, sills standing out, and the deco piers in relief. Lit windows at night are the same ones near and far.
- **The world is the same** (generator `51`): no building, street or door moved. Banks, malls, schools, stores, the airport and buildings with a model of their own look as they did.
- **Checked:**
  - New tests, on six cities: each wall painted where its table says, the page and the far worker choosing the same wall and colour, and districts that lean to a few.
  - In the page: each new wall from the street by day, six of them at 142 and 162 m by day and night, and the city from the air by day. One town drawn from its far record and then loaded: the same walls and lit windows.
  - Far towns and near buildings drawn both ways in one frame: the same to 0.13% of pixels or less, as in v25.6.
  - Lint and the build pass, and the quick check (548 tests, 17 long ones skipped): two failed first, for where a debug entry stood in the code, and pass since, with all the client's tests run again. The browser smoke test passes on this machine's graphics chip; it wasn't run drawn in software.
  - Frame time on an Intel HD 4600 against v25.6, two runs each: the same in a suburb, 2 to 4 ms less in a downtown street and from the air. Building meshes in view take 49 MB instead of 63. The start takes about a quarter of a second longer.
- **Not checked:** playing it by hand, all the camera shots against v25.6's, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images. The story wasn't replayed, as nothing it runs on changed. The 17 long tests were left to GitHub.

## v25.6 — Shapes

- **Buildings are no longer all plain boxes** (`docs/CITY-DESIGN.md`). Nearly half have a shape of their own now:
  - **Towers:** on a wider base, stepped, two shafts of different heights, or with all four corners cut off.
  - **Blocks:** L and U plans, one end lower, or the top storeys set back. Some large ones stand round a courtyard, with a passage you can walk or drive through. Some flats have a forecourt with the door at the back of it. Where shops turn a street corner, the corner may be cut off.
  - **Houses** and small pitched blocks: a wing with a gable of its own, at the back or toward the street with the door beside it.
  - **Sheds:** a lower part along the back or one end, or an L.
- **They are solid as drawn.** You can walk into a courtyard or a notch, stand on a lower roof, and land on it. Before, a tower with a setback was solid as one box to its full height.
- **Fixed to them:** fire escapes, balconies on flats, loading doors on sheds and depots, and plant, skylights, vents and dishes on the roofs. Some roofs have a parapet. You can't climb the fire escapes.
- **Doors that opened against a wall:** garden sheds turn to a free side, and a church is entered through its steeple, which has a door now.
- Shadows, both maps, the camera and the far skyline follow the shapes.
- **Generator 51:** every street, lot, street prop and building plot is where it was in v25.5. Only the shapes are new, with some doors a few steps further in.
- **Checked:**
  - Against v25.5 in two cities: every plot, road, lot and street prop is the same, and a city takes as long to build. 3,026 of 6,879 buildings have a shape in one and 3,115 of 6,732 in the other.
  - New tests, on six cities: each part inside its plot and standing on something, solid and open where it should be, doors reachable, courtyards entered. The expressway's and the stack's tests pass on all six too.
  - The whole story played through in the sim to its end, by the same steps as before.
  - In the page: each kind of building from the street and from the air by day, the city from the air at night, and a second city by day.
  - Lint, the build and the quick check pass (545 tests: 528 pass, 17 long ones skipped). The browser smoke test passes on this machine's graphics chip; it wasn't run drawn in software.
  - Frame time on an Intel HD 4600 against v25.5, the mean of three runs: 4 to 5 ms more in a downtown street (84 ms before), 3 by day and 8 by night in a suburb (72 to 74 before), 6 to 7 from the air (97 to 101 before). Building meshes in the view measured take 63 MB instead of 45.
- **Not checked:** playing it by hand, all the camera shots against v25.5's, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images. The 17 long tests were left to GitHub. Insides are laid out for the whole plot as before, so the rooms of an L or a U can be larger than the building looks.
- **Correction:** the frame times given for v25.4 and v25.5 were measured without waiting for the graphics chip, so they show little more than the time the page's own code takes. What those two releases cost the chip has not been measured.

## v25.5 — The Stack

- **The expressway has a stacked junction** (`docs/CITY-DESIGN.md`): a second raised road leaves the ring there, and all four ways between the two are free, without a stop. The two right turns stay outside the ring; the two left turns climb beside it and fly over, one above the other. Street, ring, first flyover, second flyover.
- **The link** runs from the stack out to the edge of the city, 710 to 1,070 m long, two lanes each way. It winds round parks and squares like the ring, and comes down on an avenue beside a highway. In four of the six cities checked that is beside the highway that meets the interstate, 330 to 590 m short of the interchange. In the other two it lands by another highway. It doesn't join the interstate itself.
- Lamps on the link and the flyovers, columns clear of the streets and of the decks below, traffic, police, both maps and the route line, as on the ring.
- **Generator 50:** the streets stay. The ring is where it was in all six cities checked, with four to seven street ramps now (some made room for the stack). In the big cities nearly every building stands somewhere else again: in the two counted, 6 and 7% are where they were.
- **Checked:**
  - On six cities, in the sim: all four ways through the stack and the link both ways driven without touching a wall, at least 5.7 m between any two decks, no column in a street or through a deck, and routes that use it. The ring's own tests pass on all six too (a lap each way, every ramp, traffic on its own level).
  - Chases, on one city: somebody stopped on the ring or on the link is arrested by officers who came up, and somebody driving on is followed.
  - In the page: from the air, on the flyovers, underneath and at the landing, on two cities by day and one by night, and the big map.
  - The whole story played through in the sim to its end, by the same steps as before.
  - Lint, the build and the quick check pass (540 tests: 523 pass, 17 long ones skipped). The browser smoke test passes, on this machine's graphics chip and drawn in software (which took seven and a half minutes here).
  - Frame time on an Intel HD 4600 against v25.4, three views of the stack by day and night: one to two ms more, and four from the air at night (the mean of two runs, which themselves differ by up to 6). (Corrected in v25.6: this left out most of the graphics chip's time.)
- **Not checked:** driving it by hand, all the camera shots against v25.4's, frame rate on a fast graphics card, aircraft flying under it or landing on it, a real phone or gamepad, and the Docker images. The 17 long tests were left to GitHub.

## v25.4 — Expressway

- **Every big city has an expressway** (`docs/CITY-DESIGN.md`): a raised road all the way round downtown, 3.3 to 4.1 km long. It isn't a circle. The route is searched for, so it bends round parks, squares, the station and the airport, and wanders where nothing is in the way.
  - Two lanes each way, with a barrier between, parapets outside, lamps on the barrier, and columns that stand clear of the streets. The streets run on underneath, with at least 4.8 m of room.
  - Five to eight ramps lead down to the streets. In every city checked there is a way on and a way off in both directions.
  - You can drive on it, and drive or walk under it. Walls, parapets and columns are solid.
- **Traffic uses it,** about twice as fast as in the streets, and so do the police: they come along it after you, and nobody sees or arrests you through the deck. There are no roadblocks up there.
- **The maps and the route line know it.** On the radar and the big map it is blue, as an interstate is.
- **Fixed:** a car on a deck was slowed by lamps and bins in the street underneath, as if it had hit them. A car that left a raised road or a tunnel could keep its old height.
- **Generator 49:** the streets stay. In the big cities most buildings stand somewhere else, because the strip under the expressway is cleared before any are placed (in the starting town there are 180 fewer, of about 7,000).
- **Checked:**
  - On six cities, in the sim: a lap each way without touching a wall, every ramp driven, no street with too little room, no house or column in the way, and traffic for a minute with every car on its own level. The first real run in the other five cities found the lamps and a wrong height for new traffic; both are fixed.
  - Police, on one city: somebody driving on the ring is followed along it, somebody stopped there is arrested by officers who came up, and an officer in the street underneath neither sees nor holds you (this has a test).
  - Routes: 119 of 120 random trips onto, off and round the ring were found within the length the police search, in 13 ms at worst.
  - In the page, on one city: from the air, the deck, a ramp, its foot and underneath, by day and night and in a storm, and both maps.
  - Frame time on an Intel HD 4600 against v25.2, four views by day and night: up to 2 ms more in most, 6 ms more at night from the air. (Corrected in v25.6: this left out most of the graphics chip's time.)
  - The whole story played through in the sim to its end, by the same steps as v25.2. That, the six cities and the frame time were done before the move onto v25.3, which changed only the version number in the engine, the kits and the cartridges.
  - On top of v25.3: lint, the build, the browser smoke test and the quick check (520 tests). Four tests failed in its full run because they used the first jet, car, shop or office they found, and those are others now; the tests were corrected and pass, and the game wasn't changed for them.
- **Not checked:** driving it by hand, all the camera shots against v25.3's, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images. The long tests were left to GitHub.

## v25.3 — Cockpits

- **A real cockpit in all four aircraft** (`docs/AIRCRAFT-DESIGN.md`, release 2). Press V: the panel, seats, controls and glass are round you, in place of the two painted bars and the strip of text.
  - The Skyhopper has round dials, a radio stack and two yokes. The Swift and the Shadow have a two-seat flight deck with four screens and thrust levers. The Kestrel has a pod with six dials and glass down to your feet. The Interceptor has a glass with the horizon and the figures on it, two screens and a side stick.
  - The instruments work: speed, height, heading, climb, bank, throttle, and a horizon ball that turns. They are lit at night.
  - The yoke or stick, the pedals, the throttle and the helicopter's collective move as you fly.
- **You can see into all four from outside,** and see who's flying. The jet's and the Interceptor's glass was solid before.
- **Control surfaces move:** ailerons, elevators, rudders, the Interceptor's elevons and canards. Flaps go down by themselves when you are low and slow.
- **Doors open when you get in or out,** and you're seen doing it: the Skyhopper's door from its wing, the Kestrel's, the Swift's airstair, and the Interceptor's canopy with a ladder.
- **Shadows have the aircraft's shape,** both the soft one under a parked aircraft and the one from the sun. They were an eight-sided patch and an oblong.
- About 206 KB more to download, compressed. Handling, speeds, sizes, the world and saves are as they were.
- `dev-tools/cockpit-shots.mjs` photographs the cockpits, doors and control surfaces.
- **Checked:**
  - By eye, each aircraft: from the seat on the ground and turning in the air, by day and at night; from behind with everything deflected; getting in and out; shadows from above.
  - By test: the files are what the generator writes; from the seat you see ahead over the panel, and every dial; nothing of a cockpit comes out through the hull; each surface turns the right way; the stair and the ladder reach the ground.
  - 56 pictures of the city, air, weather and a room against v25.1's: all the same within 0.1%.
  - The quick check (lint and 514 tests, among them every client test), the build and the browser smoke test pass on top of v25.2. The picture comparison was made on v25.1; it wasn't repeated after the move. The 17 longest tests are left to GitHub: they passed here on v25.0, and in `packages/` and `cartridges/` only the version number differs from v25.2.
- **Not checked:** the frame time on any graphics card, a real phone or gamepad, how flying from the seat feels, landing on or flying under an overpass or into a tunnel, and the Docker images.

## v25.2 — Tunnels

- **Some main roads go under the streets they used to cross** (`docs/CITY-DESIGN.md`): down an open ramp between walls, through a portal, 70 to 300 m under a lid, and up again. A big city has one to three.
  - Inside there are painted walls, two rows of lamps that burn by day too, and an echo on the engine and every other sound but the radio. With the city's power out only the emergency lamps are on.
  - On top, the streets run straight across, and where the carriageway was there is a strip of green with trees. Every pavement and door stays.
  - You can drive through, and walk through or over. Walls, parapets and portals are solid.
  - It is dry inside when it rains.
- **Traffic keeps to its own level,** and the police come down after you. An officer on the street above can't see you through the lid, and nor can the helicopter.
- **Fixed: on an overpass, a car's shadow and the pool of its headlights fell on the street below.**
- **The checks are quicker:** `npm run check:quick` leaves out the 17 tests that take 30 seconds or more. It runs before every push; GitHub still runs them all on every pull request.
- **Generator 48:** the streets stay, and about 95% of the buildings.
- **Checked:**
  - On five cities: one to three tunnels each, no road joining on a ramp, and slopes under 12.5%. On four of them, nothing standing on a ramp and no building over one.
  - In the sim: a car driven through two of them and up again, someone on foot against the parapet, over the portal and against the wall inside, and traffic through one for 50 seconds with none on the wrong level.
  - A wanted car stopped inside a tunnel, on two cities: the police drive down and arrest you. They could see you through the lid at first; that is fixed and has a test.
  - In the page, on one city: from the air, the ramps, inside, on top and the mouth, by day, by night and in a storm, in a car and on foot; a car on an overpass by day and night. The first pictures had rain falling inside; that is fixed.
  - The whole story played through in the sim to its end, by the same steps as v25.1.
  - The quick check (506 tests), lint, the build and the browser smoke test pass. After the last fixes to the police and the rain, the police, Cops & Robbers, tunnel and client tests, the build and the smoke test were run again.
- **Not marked on the maps:** both draw the road straight on, as if at street level.
- **Not checked:** driving them by hand, the echo by ear, all the camera shots against v25.1's, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images. The 17 long tests were left to GitHub.

## v25.1 — Over

- **Roads go over one another** (`docs/CITY-DESIGN.md`). A big city has six or seven overpasses, where one avenue or boulevard is carried over another: ramps between concrete walls, parapets, and a deck on columns with about 4.5 m clear beneath. A smaller city has up to five, a town one.
  - You can drive over and under, and walk under. The walls and parapets are solid.
  - The two roads don't meet there, so there are no lights and no turning. The route finder knows.
  - The pavements stay in the street beside the walls, so every building keeps its door.
- **Traffic knows its level.** Cars on the deck and cars in the street below don't stop for each other.
- **The camera** stays under the deck when you do, and over it when you're on it.
- **Both maps** show which road is on top.
- **Fixed: an address in the story could change** with how much of the world was loaded, where a highway runs past the building.
- **Fixed: a shopping centre's car park could be left with no way in.** It gets a second, narrower try now, as the others do.
- **Generator 47:** the streets stay, and about 95% of the buildings.
- **Checked:**
  - On four cities: six or seven overpasses each, no street through a ramp, and every car park still with a way in.
  - In the sim: a car driven over and under three of them, someone on foot against the parapet, against a ramp's wall and through underneath, and traffic past one for 50 seconds with none on the wrong level. A route from each deck to the street below.
  - In the page, on two cities: from the air, the street, underneath and the deck, by day and by night, in a car and on foot, and both maps.
  - 56 pictures against v25.0's: 29 the same within 0.1%. The largest differences are an overpass where a crossing was, and buildings that moved.
  - The whole story played through in the sim to its end, by the same steps as v25.0.
  - All 339 engine, kit, story and cartridge tests, all 180 client tests, lint, the build and the browser smoke test pass. One test that gave a busy machine 99 ms to load the next area now waits for it.
- **Not checked:** driving them by hand, a police chase over one, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images.

## v25.0 — Joins

- **The city's next level begins** (`docs/CITY-DESIGN.md`): roads first (joins, overpasses and underpasses, tunnels, a raised expressway), then buildings (shapes, facades).
- **The starting lot.** The airport's road leaves its street straight on, bends, and meets the car park square. Its kerbs end at the car park's edge, and the bays in front of it are gone. It used to come in at an angle and run on over the parked cars.
- **Every car park has a way in,** at right angles to its road, with the kerb lowered and the paving carried through. Before, 53 of 126 had none, and the rest had a strip painted up to an unbroken kerb.
  - One behind a building has a narrow drive past the building's corner. The few with no room for that are courtyards now, without cars.
  - The same goes for filling stations, depots, yards and works, whose gates are as wide as their entrances, and for about 94% of house drives. The other drives keep their gravel track.
  - On a highway through town the kerb stays, with a ramp of asphalt over it.
- **Streets that end, end properly:** the kerb and pavement run round the end. About 70 in each city just stopped in the grass.
- **Fixed: the airport's concrete showed through its car park** in patches. The two lay at one height.
- **Fixed: a fight that couldn't be won.** A guard could start in a walled-off corner that nobody can walk to; it turned up at the plant (chapter 1, lesson 4) in this version's city. Everyone who walks now starts where you can reach them, in every fight.
- **Fixed: a city could have no chemical plant,** and chapter 1 needs one to go on. The starting town always has one now.
- **Fixed: vans and trucks parked in a row by the works** overlapped, and a city could be left with one garage, or none, when there was no room where it was wanted. It looks further out now.
- **Generator 46: the cities look different.** The streets are the same but for the airport's road and about a dozen side streets, but most buildings stand somewhere else, though fewer downtown.
- **Checked:**
  - On three cities: all 105 car parks and 94% of house drives have a way in, square to the road, with no building, lamp, prop or parked car in it. Gates match. Your own car still stands in the starting lot.
  - In the page, on two cities: the starting lot, car parks, a filling station, depots, drives, a fenced yard, a highway kerb and closed street ends.
  - The whole story played through in the sim to its end, by the same steps as v24.12.
  - The plant's guards on six cities can all be walked to. A tow from the starting lot arrives.
  - All 336 engine, kit, story and cartridge tests, all 180 client tests, lint, the build and the browser smoke test pass. Five tests that had relied on where things stood in the old city were made sturdier, and one limit was raised (doors facing another building's wall, 2% to 3%: other cities already had 4 to 5%).
- **Not checked:** driving in and out of the lots by hand, frame rate on a fast graphics card, a real phone or gamepad, and the Docker images. The picture comparison with v24.12 says little this time, because the buildings moved.

## v24.12 — Teach

- **Lesson 6.3, *Teach*, and the end of the story** (`docs/RECORDS-DESIGN.md`). Candela has found Electron Gilbert: a cabin by itself in open country, 1.5 to 3.3 km out, with no road to it.
  - Gilbert kept the small machine that ANNEX was copied from. It has room for four nights out of a notebook of ten. Six of them are nearly the same mild evening, and on one the gauge lied.
  - It learns a rule from the four, and is then tried on nights it has never seen. A map shows where it was right and where it was wrong. Most choices are right about their own four nights and wrong elsewhere.
  - Then Harold comes across the field. The small machine is given one street, with a chair beside it and an Electron in the chair. You can go and read its screen.
- **A new kind of fight: a defence.** The corporation comes for the machine in two waves. Some of them go for you and some for the machine, and it must still stand at the end. It starts when you say so, and you get 40 charge back between the waves.
- **In the fight kit, for any cartridge:** something to keep standing (`keep`), opponents who go for it (`after`), and more waves (`waves`, `rally`). A fight without them plays exactly as before.
- **The story ends.** The last mission stays open and says so: the city is yours, and everything in it goes on. A save at v24.11's end gets a call and goes on.
- **Generator 45:** the cabin, its shed, six trees and a lamp, in one piece of open country. Nothing else moves.
- **Checked:**
  - The puzzle on 300 seeds: 3% to 25% of the choices are right, and never one that believes the gauge. It is solved by keys alone and by taps alone.
  - The cabin on three seeds: the same whichever side you come from, every fighter on open ground. Around it and around the town, 24,772 buildings, trees, lamps and road pieces are the same as v24.11's.
  - The defence's odds with a simple bot on three cities: 68% to 75%. Lost, slipped away from and won, in the sim. Left alone, the attackers always reach the machine.
  - In the page, on two cities: the whole lesson to the last screen. The fight there was ended by script.
  - The story played through in the sim beside v24.11: the same up to where that one ended, and on from there to the end.
  - All 331 engine, kit, story and cartridge tests, all 180 client tests, lint, the build and the browser smoke test pass. 56 camera shots are within 0.1% of v24.11 (the foggy one on the second take: it differs from itself by up to 0.15%).
- **Not checked:** the defence played by hand, a real phone or gamepad, the panel on a small screen, and the Docker images.

## v24.11 — Seal

- **Lesson 6.2, *Seal*.** Candela has found where the corporation keeps its paper: a records floor in an office tower downtown.
  - The order has six clauses, and each is sealed together with the seal before it. One changed word breaks that seal and every one after it.
  - The archive keeps three drafts of every clause. You put back the ones that were signed, from the first break on; only one set of the 729 holds.
  - Then Candela and Harold hear what was signed, and what was filed instead.
- **The first fight inside with people in it:** two guards among the desks and a camera by the records room's door. The desks are half cover, and the door is the way out. Knocked out, you wake on City Hall's steps.
- **The tower** is one of the largest offices downtown, chosen by the seed. One of its back rooms is the records room, and nobody works there at night. The rest of the floor is as it was.
- **Fixed: a camera in a fight indoors was never drawn.** It stood at the street's height, not the floor's. The one in ANNEX's hall (lesson 5.3) shows now too.
- **Fixed: City Hall's marker** (lesson 6.1) was missing while you were far from town, because the town is taken down then. It and the tower are found as the game loads. The story's buildings are told apart by id, so the relay, the exchange, City Hall and the tower keep their rooms and their words at the door when the town is built again.
- **Generator 44,** for that floor. Nothing outdoors moves, and saves load as before: one at `first-electron` gets a call and goes on.
- The story now waits at `somebody-beside-it`: lesson 6.3 is the next release, and the last.
- **Checked:**
  - On 400 seeds one set of drafts holds, and the first broken seal is the first changed clause. It is solved by keys alone and by taps alone.
  - The tower on four seeds: the terminal reached on foot, every guard on open floor. Asked for from 6 km away, and again after coming back.
  - The fight's odds with a simple bot on six cities: 58% to 77%. Lost, slipped away from and won, in the sim.
  - In the page: the street, the floor, the fight, the order half mended, the call, and the camera in ANNEX's hall. The fights there were ended by script.
  - The story played through in the sim beside v24.10: the same up to the new lesson, but for the words at the relay's and the exchange's doors after a trip out of town, which are right now. The outdoor world's signature is the same.
  - All 325 engine, kit, story and cartridge tests, all 180 client tests, lint, the build and the browser smoke test pass. 56 camera shots are within 0.1% of v24.10.
- **Not checked:** the fight played by hand, a real phone or gamepad, and the Docker images.

## v24.10 — Query

- **Chapter 6, *Records & Proof*, begins** (`docs/RECORDS-DESIGN.md`): the story's last chapter. A save at the end of chapter 5 gets a call and goes on.
- **Lesson 6.1, *Query*.** Candela, a new Electron, keeps the city's records and has two lists: the municipal crew's roll (people, no doors) and a week of City Hall's door log (doors, no people).
  - At the terminal you join them on a column, keep only the rows that fit what is known, and file the one person left. The page shows what the question gives after every step.
  - Three columns hold the same kind of number, and only one of them is the badge the log means.
  - Every wrong question is told apart: not joined, the wrong column, nobody, too many, and one person who is the wrong one.
- **Harold comes to City Hall's steps** and says who E. Gilbert is.
- **City Hall has a records room** in the spawn town: one of the rooms along its back, with shelves of boxes and a terminal. The rest of its inside is as it was. The engine now asks a cartridge about a city hall's rooms, as it does about an office's.
- **Generator 43,** for that room. Nothing outdoors moves, and saves load as before.
- The story now waits at `first-electron`: lesson 6.2 is the next release.
- **The smoke test** gives leaving a page as long as opening one (180 seconds, was 30). Without a GPU Chrome first draws the frames it still owes: 41 seconds here. The game itself is no slower.
- **Checked:**
  - On 400 seeds the puzzle has its answer, and each of the three facts is needed. It is solved by keys alone and by taps alone.
  - Played in the page: the call, the steps, the room, the terminal with a wrong column and too many people, and Harold.
  - The records room on four seeds: reached on foot from City Hall's door, with nothing else inside it moved.
  - The story played through in the sim beside v24.9: the same, line for line, up to `a-name`. The outdoor world's signature is the same.
  - All 319 engine, kit, story and cartridge tests, all 180 client tests, lint, the build and the browser smoke test pass. 56 camera shots are within 0.1% of v24.9.
- **Not checked:** a real phone or gamepad, the Docker images, and whether the question is too easy or too hard for somebody new to it.

## v24.9 — Wings

- **New models for all four aircraft,** built the way the road vehicles were (`docs/AIRCRAFT-DESIGN.md`). Original designs, each in the manner of the mid 1990s:
  - The Meridian Skyhopper is a four-seat, low-wing light aircraft: a cowled nose with a three-blade propeller, wheels in spats, flaps and ailerons, a cabin with seats and a panel.
  - The Meridian Swift is a light business jet: a wrapped windscreen, oval windows, an airstair door, a swept wing with winglets, two fan engines on the tail, a T-tail. The black Shadow has the same body with gold trim.
  - The Meridian Kestrel is a five-seat turbine helicopter: a big glazed nose, three blades on a real hub, a fan in a shroud on the tail, skids on bent tubes. The police fly it too.
  - The Meridian Interceptor is a stealth demonstrator with the warp drive on it: a chined body, a gold canopy, canted fins, two nacelles, and a ring with coils.
- **You can see who's flying,** in the light aircraft and the helicopter: you, or the police pilot.
- **Three levels of detail each:** 21,100 to 27,400 triangles near, 6,300 to 9,400 from 20 metres, 1,300 to 1,800 from 70.
- The propeller, rotors and wheels turn, the jets' and the Interceptor's gear goes up, and the navigation lamps, strobes, red beacons and landing lamps work at night. The light aircraft's wheels now stay in sight in flight: its gear is fixed.
- The old drawing stays as the fallback if a file doesn't load.
- `dev-tools/airframe.mjs` has the hull, the wing and the turned parts; `dev-tools/aircraft-shots.mjs` photographs all four.
- Sizes, speeds and handling are what they were. Generator 42 is unchanged.
- **Checked before it was moved onto v24.8** (as built on v24.6):
  - Each photographed on a runway from the front, side, rear, above and below, close up, at night, in flight, and at the middle and far levels, with the black Shadow too. You were put aboard each one, on the ground, in the air and at night; the police helicopter with its word, pilot and searchlight.
  - All client tests, all 312 engine, kit, story and cartridge tests, lint, the build and the browser smoke test passed. 111 camera shots of the Blackout and free roam matched v24.6 to within about 0.1%.
- **Checked on v24.8:** lint, the build, and the tests of the aircraft, the cabins, the doors and the versions. The road vehicles' files are v24.8's, byte for byte.
- **Not checked on v24.8:** the full client run after its last fix, the engine tests, the smoke test, the camera shots, and the aircraft by eye.
- **Not checked at all:** the frame time on any graphics card, a real phone, the Docker images, and how flying feels with the new models.

## v24.8 — Variety

- **Two or three bodies for every road vehicle,** where there was one:
  - Compact: the saloon, now with a hatchback and an estate beside it.
  - Coupe: a roadster, with its roof off and a fairing behind each seat.
  - Pickup: a regular cab with a longer bed, and one with a canopy over the bed.
  - Van: a window van with three rows of seats, and a panel van with ladders on a roof rack.
  - Bus: a coach, with one door, lockers under the floor and dark glass.
  - Box truck: a refrigerated box, and a stake bed with crates and drums on it.
  - Tow truck: a car carrier with a flat deck, a winch and a wheel lift.
- **A vehicle always has the same body.** A parked car's goes by its place in the world. The car you buy keeps its body in the garage, and the garage's list names it. Cars you already own stay as they are, and so do police cars.
- They drive, cost and crash as their type does: a type's length, width, door, wheels and headlamps are the same for all its bodies.
- **How:** each is built by its type's own builder with a different upper part (`BODIES` in `vehicle-shapes.js`, `docs/VEHICLES-DESIGN.md`). They load after the first bodies, which stand in until then. About 4.1 MB more to download.
- `__pm.bodies = false` gives every vehicle the first body, for comparing.
- Generator 42 is unchanged.
- **Checked:**
  - Photos of all eleven new bodies at the close, middle and far levels by day, six of them at night, and the insides of the hatchback, estate, roadster, regular cab, window van and coach.
  - The car park at the start takes 2,079 model draws with them and 2,072 without.
  - The first bodies' files are the same, byte for byte.
  - Every test of a model or an inside now covers every body. Two new tests: a type's bodies share their door, wheels and lamps; and which body a vehicle has never changes, with each about as common as its share. The garage test buys a car and has it brought out again. All 312 engine, kit, story and cartridge tests, all 172 client tests, lint, the build and the browser smoke test pass.
- **Not checked:** the frame time and the load time on a real machine; the 56 camera shots, which will differ wherever a vehicle stands.

## v24.7 — Behind the Wheel

- **Every road vehicle has a real inside.** Seats with side rolls and headrests, a dash with vents, radio and glovebox, door panels with armrests and window winders, pedals, sun visors, a mirror, a lined roof. Each suits its vehicle:
  - the coupe's deep tunnel and gear lever, the compact's rear bench, the pickup's bench seat;
  - the van's engine cover, and a bulkhead and grille before its load floor;
  - the trucks' high seats, tall gear levers and cab radio;
  - the bus driver's stand and farebox, lined sides and ceiling lamps.
- **In first person (V) you sit in it.** The cabin, bonnet and mirrors are round you in place of the painted dashboard. The steering wheel turns, the needles show your speed and revs, and the dials glow with the headlights on. The view is a little wider, and it no longer lags behind the car. Aircraft, and riding beside the tow truck's driver, are as before.
- **The door you open takes its own panel with it.** It used to leave a grey card standing in the doorway. The strip of body left across the compact's open door is gone too.
- Upholstery comes in six colours.
- The pickup's driver sits 0.2 m further back: the wheel was inside the dash.
- **How:** the lining is cut from the same surface as the body, so it fits every pillar (`dev-tools/cabin.mjs`). Each vehicle has two more files: the furnished cabin (7,600 to 11,300 triangles) and, for others beyond 14 metres, a plain one (1,900 to 3,000). Until they are loaded, the old built-in one is drawn.
- `__pm.cabinModels = false` brings the old cabins back, for comparing. `__pm.look(yaw, pitch)` turns your head.
- Generator 42 is unchanged.
- **Checked:**
  - From the driver's seat in all seven: ahead, down at the dash, to the right and behind; from outside through the glass, with the door open, and further off; the compact, the coupe and the bus at night.
  - The steering wheel turns the way the car does, and the needles rise with speed.
  - Five new tests: among them, that nothing inside comes out through a body, and that nothing stands where the driver sits. All 170 client tests, lint, the build and the browser smoke test pass. The 312 engine, kit, story and cartridge tests were run once for this and v24.8 together, on v24.8.
- **Not checked:** the frame time on a real graphics card; a phone or a gamepad in the new view; the 56 camera shots.

## v24.6 — Odd Jobs

- **Cops & Robbers has jobs.** The journal (J) has the list; one at a time, and nobody hands you anything while the police are after you.
  - **Courier:** parcels across town, one after another, with extra for being quick.
  - **Taxi:** somebody waves; take them where they're going before the meter runs out. The time left is your tip.
  - **Hot food:** stop at a diner's door in a car, and there's an order for somebody at home.
  - **Races:** two in every city, from a chequered flag in the street (⚑ on the map), against the clock. Each checkpoint says how far ahead of your best run you are.
  - **Getaway:** three stars and a crew in the back. $800 for losing all the police, $400 if they're still on you after two and a half minutes.
  - **Derby:** three others in the scrap yard, and the last car running wins $500. Hits there count twice.
- **Best times and takings are kept** for each city, in this browser. The title screen says CONTINUE for a city you've earned something in.
- An arrest ends the job you're on.
- **For cartridges:** `#kits/driver`, a driver for a car of yours, which the police now use too; a journal row's `close`; `crashed` may make a blow harder as well as softer (`docs/MAKING-A-CARTRIDGE.md`).
- `dev-tools/jobs.mjs` drives each job by script.
- This was planned as v24.3.
- Generator 42 is unchanged.
- **Checked:**
  - A scripted driver in a compact took every job in three cities. Races: 35 to 41 seconds, $250. Taxi: $959 and $1,042 in about 45 seconds each, one more run cut off on the way. Of six deliveries three paid $405 to $560, and three ended in an arrest: it jumps red lights in front of a patrol car, then parks at the door. Getaways: one clean away in 2:08, two arrested. Derbies: decided in 35 to 68 seconds, and it lost all three with two others still running; it only knows how to ram.
  - The move of the driver out of the police: police cars take exactly the same paths on two seeds.
  - Six new tests, and a race in the browser smoke test. All 312 engine, kit, story and cartridge tests, all 165 client tests, lint, the build and the smoke test pass.
  - The rest of the game is as it was: the story's record is the same in both halves, and so are its places and the world's signature. 56 camera shots of the Blackout and 55 of free roam are all within 0.1% of v24.4. (The scripted drives, the records and the shots were done on v24.4, before v24.5's vehicle models were merged; the tests, the build and the smoke test again with them.)
  - Each job, the journal, the flag, the radar and the map looked at in the page, and the main ones at a phone's size.
  - Not checked: how the jobs feel and whether the pay is right (it is v20.4's, and taxi fares pay far more than races); a gamepad; the RTX 3080 Ti; a real phone; the Docker images.

## v24.5 — Heavy

- **New bodies for the last three vehicles,** so all seven are now built the same way. Original designs, each in its era's manner:
  - The bus is a 1990s city bus: a flat face with a two-piece windscreen under a lit destination sign, folding doors on the kerb side, a dark band of windows with seats and yellow poles behind them, engine louvres, an air conditioner on the roof.
  - The box truck is a 1990s medium-duty truck: a short-bonneted cab with a barred grille, a fairing up to the box, a ribbed box with a roll-up door and a band in the cab's colour, twin rear axles with paired tyres, a fuel tank, steps and mud flaps.
  - The tow truck is the same family of cab with chrome and exhaust stacks, before a wrecker's body: tool lockers, a plated deck, a twin boom with winches, cables and hooks, a wheel lift, and the flashing light bar.
- **Three levels of detail each,** as the others: 25,800 to 28,300 triangles near, 9,300 to 9,900 from 12 metres, 1,800 to 2,000 from 40.
- The trucks' seats, doors and windscreens and all three's headlamps moved to fit. Sizes, wheels and handling are what they were.
- **Fixed: stray slivers in sunk parts,** also on the compact, the pickup and the van (v24.4). They showed as faint cracks in headlamps at the middle distance. Those three files lose up to 936 triangles each and are otherwise the same; the coupe had none.
- **Fixed: the van's dash came 3 cm through the foot of its windscreen** (v24.4). A new test keeps every dash behind its vehicle's face.
- The old body builder is gone from `dev-tools/make-models.mjs`: 500 lines. The builders are `coupe.mjs`, `everyday.mjs` and `heavy.mjs`.
- Generator 42 is unchanged.
- **Checked:**
  - Each photographed from several sides at the close level, and front and rear at the other two; the trucks with a door open; the bus and the tow truck at night (lit windows and sign, flashing light bar); each driven, from behind and from the driver's seat, and with its driver seen from outside.
  - The roofs clear the headrests and the tallest driver, the doors keep within their edges, and the headlights start at the lamps.
  - In the compact, the pickup and the van, triangle by triangle: only the stray slivers went, and nothing was added.
  - All 165 client tests, all 306 engine, kit, story and cartridge tests, lint, the build and the browser smoke test pass.
- **Not checked:** the frame time on any real graphics card; the box truck at night; and the 56 camera shots: outside the vehicles' own models and where a cabin ends, no drawing code changed.

## v24.4 — Everyday

- **New bodies for the three vehicles you see most,** built the way the coupe was. Original designs, each in its era's manner:
  - The compact is a 1990s Japanese economy saloon: four framed doors, rectangular lamps beside a slim grille, rubbing strips, plastic wheel covers.
  - The pickup is a 1990s American full-size with an extended cab: chrome bumpers, a tall barred grille, a raised bonnet, a ribbed bed with wheel humps, a tailgate with its handle.
  - The van is a 1990s American panel van: a short bonnet, panels pressed into its sides, a sliding door on the kerb side, two windowed doors at the back, painted steel wheels.
- **Three levels of detail each,** as the coupe: 24,000 to 28,000 triangles near, 8,700 to 10,000 from 12 metres, 1,500 to 1,900 from 40.
- The pickup's and the van's seats, the van's windscreen and all three's headlamps moved to fit. Sizes, wheels and handling are what they were.
- **Fixed: the baked shading was partly wrong** (also on the coupe, v24.3). Window trim was left out of it corner by corner instead of triangle by triangle, which scrambled what came after. The coupe's sides are smoother for it.
- **Fixed: POLICE ran past its white band** on a police compact (since v24.1).
- For later vehicles: `dev-tools/fittings.mjs` has what they share, and `thin` in `shell.mjs` takes out the triangles that nobody could tell were gone.
- The bus, the box truck and the tow truck still have their old bodies.
- Generator 42 is unchanged.
- **Checked:**
  - Each photographed from all sides at the close level, and front and rear at the other two; with its door open; at night with its lamps on; and the compact as a police car.
  - The roofs clear the headrests and the tallest driver, the doors keep within their edges, the headlights start at the lamps, and the pickup's bed is open at every level.
  - All 164 client tests, 305 of the 306 engine, kit, story and cartridge tests, lint, the build and the browser smoke test pass. The other, "sites: every one is found" in `lessons.test.mjs`, comes and goes, on v24.2 as well: it gives the world 99 ms of real time to load a second town, and a slow machine can miss it.
- **Not checked:** the frame time on any real graphics card, and the 56 camera shots: outside the vehicles' own models and the police lettering, no drawing code changed.

## v24.3 — Coupe

- **A new coupe,** in the manner of a big-engined 1990s sports car: a long bonnet with a raised middle, wide rounded wings, the cabin set well back, round lamps in oval housings, a wide low mouth and broad five-spoke wheels with brake discs behind them. It is an original design. The seat and the door moved about 0.3 m back with the cabin.
- **Three levels of detail** for it: 29,400 triangles near, 9,400 from 12 metres, 1,800 from 40. The car you drive always has the most.
- **Every vehicle's paint, glass and metal reflect the sky, a skyline and the road.** All seven also have darker glass and deeper red tail lamps. The sky's colours are the game's own look (v24.0), so the Blackout's cars reflect its violet night and free roam's the plain one.
- **Smaller model files and fewer draws.** The files hold whole numbers instead of fractions, and nginx zips them. Parts that are drawn alike go in one draw: the start's car park takes a quarter fewer.
- For debugging: `__pm.midModels` and `__pm.modelShine` turn the middle models and the reflections off.
- The plan for the other vehicles is `docs/VEHICLES-DESIGN.md`; only the coupe is agreed and built.
- Generator 42 is unchanged: a vehicle's size, wheels and handling are what they were.
- **Corrected: two checks measured the box truck and the tow truck too short,** one part at a time. The parked-car check now uses their whole length, and no two cars overlap.
- **Checked:**
  - Three new client tests: the middle model has the same parts and surfaces as the close one and keeps to its triangles; drawing parts together loses nothing; the files hold whole numbers and the web server zips them. The roof still clears the headrests and the tallest driver, and the headlights start at the lamps.
  - The coupe photographed at all three levels, at both changes of level, with its door open, driven, and at night from the front and the rear; the other six before and after.
  - The coupe by day, with its door open, and driven at night, in the Blackout and in free roam; and as a police car (from three stars, half of them are coupes): the light bar and the lettering sit where they should.
  - The nginx configuration, run with the real files: `sport.glb` goes out as 279 KB of its 571.
  - All 164 client tests, the police and Cops & Robbers tests, the parked-car check, lint, the build and the browser smoke test pass with the then v24.1 merged in. The long engine, kit and story run (292 tests) last passed with v24.0 merged in, and wasn't repeated after v24.1: this release changes nothing it covers but the sizes in the parked-car check.
  - With the vehicles' models off, 49 of the 56 camera shots match the build before it (v23.9) to within 0.01% of pixels, taken before v24.0 was merged in. The last seven, street views by night, weren't taken: software rendering was too slow.
- **On a real card:** the owner drove it on an RTX 3080 Ti, and it runs well. The Intel HD 4600 hasn't been measured: if it is slower at the starting car park (F3), try `__pm.modelShine = false`.

## v24.2 — Four and Five Stars

- **Four stars: roadblocks.** In Cops & Robbers, police cars stand across the road ahead of you, lights going. There is always a way past: a gap in the row, or the pavement where the road is narrow. The police chasing you use it too.
- **Five stars: the helicopter.** It keeps above the roofs and holds its searchlight on you, or sweeps it round where you were last seen. In the light, all of them see you. Outrun it, or get under a roof, a deck or a bridge. It follows an aircraft too, so taking off is no longer a sure way out.
- **A police car's siren is yours when you take the car.** The horn (H, L3, or SIREN on a phone) turns it on and off, and the traffic pulls over. A car can be taken from a roadblock.
- **Fixed:** getting back into a police car you had already stolen counted as stealing it again.
- **For cartridges:** `horn(P, v)`, and a vehicle's `spot`, a searchlight the engine draws, which lights the street, cars and people (`docs/MAKING-A-CARTRIDGE.md`).
- Next is v24.3: jobs, races and the derby.
- Generator 42 is unchanged.
- **Checked:**
  - A scripted robber with five stars at the wheel, two cars on each of three seeds, 45 seconds each: two arrests, two down to four stars, two still running. The helicopter's light was on the four who stayed in reach for 11 to 38 seconds. Nine roadblocks went up, and the robber, who turns at random, came to two of them. Units stood idle 0 to 2% of the time.
  - Time per tick: 14.2 to 16.1 ms with five stars, six units and the helicopter, 12.7 to 14.7 ms on such drives with no police.
  - The rest of the game is as it was: the story's record is the same in both halves, the world's signature and the story's places are the same, and 56 camera shots of the Blackout and 55 of free roam are all within 0.1% of v24.1.
  - Four new tests, and more in two others. All 306 engine, kit, story and cartridge tests, all 161 client tests, lint, the build and the browser smoke test pass; the smoke test now goes up to five stars.
  - The searchlight, the helicopter, a roadblock and the siren looked at in the page; the searchlight and the SIREN button at a phone's size too.
  - Not checked: how four and five stars feel to play; the siren and the rotor by ear; the RTX 3080 Ti; a real phone; the Docker images.

## v24.1 — Cops & Robbers

- **A third game on the title screen: Cops & Robbers.** No story and no orders, $200, and a city full of cars and tills. It wears the original gritty look.
- **Stars, one to five.** A crime counts when a passer-by or the police see it, or when an alarm goes. Taking a car from its driver, hitting someone, ramming police, a hold-up, a dealer's car that isn't brought back; reckless driving and red lights only in front of police.
- **Police.** Two to six cars come by road, pull up beside you, lean on you and box you in, lights and sirens going, and the traffic moves aside for them. They search where they last saw you, not where you are; stay out of sight and the stars go one at a time. In towns a car or two is on patrol in the traffic.
- **Tills.** Walk in, go to the counter, press E. The alarm always rings, and the shop shuts for five minutes. They wait at the door you went in by; some shops have another.
- **Arrest:** a tenth of your money, at least $100 or all you have, and out again at City Hall. No trains while they're looking for you. Nobody has a gun.
- **For cartridges:** a police kit (`#kits/police`), and new joints: `took`, `hitPed`, `crashed`, `mayEnter`, `yields`, `radar`, and cars with drivers of your own (`docs/MAKING-A-CARTRIDGE.md`).
- `dev-tools/chase.mjs` plays hold-ups and chases by script.
- Next is v24.2: roadblocks, the helicopter, and police cars with a siren you can use.
- Generator 42 is unchanged.
- **Checked:**
  - A scripted robber on three seeds, twelve chases (`chase.mjs`, 40 seconds each): seven arrests, three escapes, two still running at the end. Units stood idle far from the robber 0 to 4% of the time.
  - From 14 places on each of three seeds, somebody reached the scene every time, in 11 seconds as a rule and 22 at most.
  - Time per tick: 13.0 to 14.2 ms with three units out, 12.6 to 14.2 ms on the same drives with no police, 12.1 ms with six; most of it is the world streaming in.
  - The tests found one fault, fixed before release: new units were sent to where you were, even unseen.
  - The rest of the game is as it was: the story's record is the same line for line in both halves, the world's signature and the story's places are the same, and 56 camera shots of the Blackout and 55 of free roam are all within 0.1% of v24.0.
  - Ten new tests. All 302 engine, kit, story and cartridge tests, all 161 client tests, lint, the build and the browser smoke test pass, which now starts Cops & Robbers too.
  - A hold-up, a chase and an arrest looked at in the page, on desktop and at a phone's size.
  - Not checked: how a chase feels to play, which is for a person at the wheel; the sirens by ear; the RTX 3080 Ti; a real phone; the Docker images.

## v24.0 — Looks

- **How the city looks belongs to the game you play in it.** The neon of v21.1 was written into the engine. It is now the Blackout's own (`cartridges/blackout/look.js`), with no value changed: the Blackout looks as it did.
- **Free roam has the original gritty city back:** a dark blue night, an orange dusk, sodium, white and warm street lamps, warm and cool white windows, painted shop signs, and the rounded dark panels of before, now on the phone's screen too. The colours are v20.4's. Wet roads, lamps that light the street, brickwork, models and headlights since then stay.
- **For cartridges:** `look` says what a game changes: sky, windows, lamps, signs, a far town's glow, and the page's title and styles. Without one it wears the engine's plain look. The styles have two accents, `--cyan` and `--mag`, which the kits' panels follow (`docs/MAKING-A-CARTRIDGE.md`).
- `camera-shots.mjs` takes another game's pictures with `GAME=free-roam`.
- Next is Cops & Robbers, a crime sandbox in the same gritty city (`docs/LOOKS-AND-ROBBERS-DESIGN.md`).
- Generator 42 is unchanged.
- **Checked:**
  - The Blackout against v23.9: 56 camera shots, none over 0.1%; and the computed style of all 3,644 page elements, on desktop and phone, in the title, play, journal, map and pause screens: none differs.
  - The first set of shots found a fault, fixed before release: round things (poles, trunks, silos) had lost their smooth shading. A test now looks for it.
  - Free roam: 55 camera shots, and its title, HUD, journal, map and pause screens on desktop and phone, looked at by eye.
  - Five new tests (`look.test.mjs`). All 292 engine, kit and story tests, all 161 client tests, lint, the build and the browser smoke test pass. The world's signature is the same.
  - Not checked: the RTX 3080 Ti; a real phone; the Docker images. A town's haze in the plain look is cream, the average of its own lights, not the teal it had before v21.1. The installed app's name card still speaks of the blackout in every game.

## v23.9 — Run-down

- **Lesson 5.3, Run-down, and the end of chapter 5.** ANNEX can be let down, but not by pulling the plug: what is made and what is used must be equal at every moment. Choose the order in which eight blocks of load go. Let too much go at once and the grid's frequency runs up from 60 until everything trips. What cools others outlasts them, and what steers goes last. The frequency's line grows as you choose. By mouse, keys, gamepad or touch.
- **A fight among the racks** first: two drones, a tender, and a camera that tells the others where you are.
- **ANNEX goes dark.** The lights along the racks go out block by block. Outside, the smoke stops and the line of light round the roof is gone. The last machine writes one more thing, and there is a name under it.
- **Fixed: ANNEX's hall was a plain box from outside,** without its steel door and its line of light, since v23.2.
- For cartridges: `smokes(q)` may put a smokestack out.
- Generator 42 is unchanged.
- **Checked:**
  - The order on 400 seeds: always one that is right, never more than a quarter of those allowed, and biggest first is right on 66.
  - A bot played the fight 100 times each way, the tender first: 59% won going in first, 55% when seen first. Chapter 4's are 54% and 64%.
  - Four new tests (`rundown.test.mjs`, `cartridge.test.mjs`): the puzzle; the lesson through the sim, with the fight lost and won; that nothing says what ANNEX is before the end; and that a cartridge's buildings are drawn by it. The panel is solved by keys alone and by taps alone.
  - The lesson played in the real page with a GPU, and ANNEX photographed lit and dark from 150 and 520 metres.
  - All 292 engine, kit and story tests, all 156 client tests, lint, the build and the browser smoke test pass. The recorded story run plays chapters 2 to 5 to the end.
  - The places of seed harbor-falcon-42 are the same as in v23.8, and no generator code has changed. 56 camera shots against v23.8: 55 within 0.1%. The one in fog differs by 0.12%, and is the same to the pixel as one taken from v23.5: it comes out in more than one way from the same build.
  - Not checked: how hard the fight feels to a person; the RTX 3080 Ti; a real gamepad or phone; the Docker images.

## v23.8 — Feedback

- **Lesson 5.2, Feedback.** ANNEX's cooling swings: too hot, too cold, too hot. Pascal calls, and knows the sound. A controller on the cooling floor reads a gauge, compares it with a mark and turns a valve. Choose which gauge, which way the valve turns, how hard it reacts and how much it remembers, then run it and watch the line. The run before stays on the chart to compare with. By mouse, keys, gamepad or touch.
- **The first fight indoors,** on the floor of ANNEX's hall. The machines and pumps are your cover and are cut down low so that you can see over them. The door is the way out. Lose, and you wake up beside Pascal's van.
- **The tender,** a new opponent: a slow crawler with no attack. It mends a drone beside it, and gets one that is down going again. Stop it first.
- A story that had ended in the hall gets Pascal's call and goes on, in the hall or outside.
- For cartridges: `inside` draws things of yours in a room and may show it another way (`docs/MAKING-A-CARTRIDGE.md`). In the fight's kit, `exits` now replace the grid's edge as the way to slip away.
- **Generator 42:** the controller stands on the hall's floor. Nothing else in the world has moved.
- **Checked:**
  - The loop on 400 seeds: one to three of the 120 settings are right, and every kind of wrong one is told apart.
  - A bot played the fight 200 times each way: going for the tender first it wins 69% when you go in first and 89% when they see you first; leaving the tender for last, 12% and 1%. Chapter 4's fights are 54% and 64%.
  - Four new tests (`feedback.test.mjs`, `combat.test.mjs`): the puzzle; the fighting ground in three worlds; the whole lesson through the sim, with the fight lost, left and won; and the tender's rules. The panel is solved by keys alone and by taps alone.
  - The lesson played in the real page with a GPU, both calls, the fight, the panel. It found an error in the objective line that no test had seen, now fixed. In the fight, the pointer picks the right square everywhere in view.
  - All 287 engine, kit and story tests, all 155 client tests, lint, the build and the browser smoke test pass. The recorded story run plays chapters 2 to 5 to the end; its player had to be taught to stop the tender first.
  - The world of seed harbor-falcon-42 against v23.7: the same. 56 camera shots against v23.7: none differs by more than 0.1%. (A first set, taken while other checks ran, had one at 0.12%, in fog; taken again alone it was gone.)
  - A frame in the hall takes 16 to 24 ms on an Intel HD 4600, and 21 to 31 ms in the fight.
  - Not checked: how hard the fight feels to a person; the RTX 3080 Ti; a real gamepad or phone; the Docker images.

## v23.7 — Interlock

- **Chapter 5 begins,** *Machines & Control* (`docs/CONTROL-DESIGN.md`). A story that had ended at ANNEX gets a call from Harold and goes on.
- **Pascal,** a new Electron, thirty years on pumps and boilers, waits by a van in the field before ANNEX's fence.
- **Lesson 5.1, Interlock.** The steel door has no lock. It opens when a rule made of switches says it is safe. The panel behind the hall shows the rule as a ladder diagram: contacts in a line must all pass, of lines side by side one is enough, and a struck contact passes when its thing is off. Set six things in the yard so that the door's coil pulls in and the alarm's doesn't. Don't bridge the guard. After a try you see how far the power got. By mouse, keys, gamepad or touch.
- **ANNEX's hall.** 90 by 50 m: a cooling floor, eight blocks of machines, and one more at the end with a screen you can read. The door stays open to you from then on.
- **Pascal's van gives you a lift** once you have met: from the field to the exchange (E at the van), and from anywhere in the city out to ANNEX (the journal, J).
- **Fixed:** if a call ended while an Electron stood waiting for you, they walked off and came back.
- For cartridges: `room` may give a whole inside of its own (`docs/MAKING-A-CARTRIDGE.md`).
- **Generator 41:** ANNEX's hall has an inside, and two more lamps stand there. Nothing else in the world has moved.
- **Checked:**
  - The ladder on 2,000 seeds: one or two of the 64 settings are right, never with the jumper in, and every kind of wrong one is told apart.
  - Four new tests (`interlock.test.mjs`): the puzzle on 400 seeds; the hall in three worlds, every bit of its floor reached from the door; the whole lesson through the sim, with the door shut until the panel is solved; and an old save at the fence. The panel is solved by keys alone and by taps alone.
  - The lesson played in the real page with a GPU: both calls, Pascal, the van both ways, the shut door, the panel, the hall and out again.
  - All 281 engine, kit and story tests, all 155 client tests, lint, the build and the browser smoke test pass. The recorded story run plays chapters 2 to 5 to the end.
  - The world of seed harbor-falcon-42 against v23.6: the same but for ANNEX's own chunk. 56 camera shots against v23.5: none differs by more than 0.1%.
  - A frame in the hall takes about 30 ms on an Intel HD 4600, and 38 ms in the city's largest warehouse.
  - Not checked: the RTX 3080 Ti; a real gamepad or phone; the Docker images. The operator's vans in lesson 2.3's closed street are now drawn by the same code as Pascal's; they should look as before, but weren't compared.

## v23.6 — Glancing Blows

- **A sideswipe is no longer a dead stop.** The speed along the wall is kept, less some for the scraping; only the speed into it is lost or thrown back. At 90 km/h and 15 degrees a car keeps about four fifths of its speed. Before, any touch took nine tenths, whatever the angle.
- **The car turns with the blow.** A knock on a front corner swings the nose off the wall, and the tyres slide for a moment.
- **Head on, it bounces back,** more for its speed when slow; in a fast crash the bodywork takes most of it.
- **Damage goes by how hard you hit the wall,** not how fast you were going. A scrape marks the paint and makes a quieter sound, without the "Crash!" message.
- **Cars meet walls with their bodywork.** They were a circle round the middle: a car's side stopped half a metre short of a wall and a bus's over two, and their noses went in.
- **Car against car:** a hit off the middle spins both. How hard they push each other is as before.
- Parked cars and traffic knocked into a building deflect the same way. Aircraft are as they were.
- Generator 40 is unchanged.
- **Checked:**
  - Seven new tests (`walls.test.mjs`): sideswipes, head on, corners, backing out, and never into a wall for five kinds of vehicle at any angle and speed tried.
  - 480 cars driven at random through two towns, old physics and new: none stuck at the end (one was before), none with its nose or tail in a wall (28% of looks before), and 80% further driven.
  - The way into every parking deck there and every stunt ramp still work.
  - In the game itself, the player's coupe at 90 km/h: at 15 degrees it goes on at four fifths of its speed with a scratch and no crash counted; head on it rolls back with one crash counted and the engine hurt.
  - All 275 engine, kit and story tests, all 155 client tests, lint, the build and the browser smoke test pass.
  - The recorded story run (chapter 1) is the same up to the moment its car scrapes a wall, and differs after it, as it should; every mission in it still ends at the same moment.
  - Not checked: how it feels to drive, which needs a person at the wheel; the RTX 3080 Ti; the Docker images. The 56 camera shots weren't taken again, as nothing that is drawn has changed.

## v23.5 — Kerbs

- **Fixed: kerbs and pavements that changed brightness.** The band of dirt along each kerb was a different darkness each time the page loaded, so patches of the same street were lighter or darker. The dirt took its darkness from one run of random numbers for a whole town, and a junction with a neighbouring road that loaded a moment earlier or later moved every number after it. Each stretch of kerb now has its own, from its place and the seed.
- **The same for litter:** the same pieces lie in the same places every time.
- **Dirt and litter near you are laid first.** Towns were done in the order they loaded, wherever you were.
- **Dirt no longer waits for litter:** a kerb with no litter near it had none.
- Streets look a little different from v23.4 in where the dirt and litter lie; there is as much of it as before. Generator 40 is unchanged.
- **Checked:**
  - The dirt and litter in view at four places, with the background work slowed ten times, normal and fifty times faster: before, up to 153 of 154 stretches of kerb had a different darkness; now none do, and no piece of litter laid is in a different place.
  - 56 camera shots taken twice, once alone and once with another heavy job running: 55 the same within 0.1%. The other is the fog shot, 0.12%, nearly all of it on and around one lamp post; that shot was over once in v23.4's checks too.
  - Against v23.4, 15 of 56 shots differ by more than 0.1% (1.49% at most): the dirt and litter lie differently.
  - The recorded story run (chapter 1, seed harbor-falcon-42) is line for line the same. Three new tests in `litter.test.mjs`; lint, the client tests, the build and the browser smoke test pass. The full engine and story tests finished after it was pushed: 267 of 268 passed, and the other, the known one that needs the world to load in a set time, passed when its file was run again.
  - Not checked: how it looks and runs on the owner's own machine; the Docker images weren't built.

## v23.4 — Headlights

- **Two beams a vehicle.** Each headlamp lights the road, walls and cars in front of it. Before, there was one beam from the middle of the bumper. Near the car you see two pools of light; further out they run together.
- **From where the lamps are:** each kind's beams start at its own lamps, so a bus's and a truck's are wider apart and higher than a car's. They were all at one height before.
- **The glow on the road under far-off cars** is two as well.
- **Street lamps keep their light in traffic:** a vehicle still counts as one of the four lights a patch of ground can have.
- Generator 40 is unchanged.
- **Checked:**
  - Before-and-after pictures at night: a car, a bus and a truck on a road, against a wall, from above and in traffic.
  - Frame time with eight cars close by on the Intel HD 4600: 80 ms against 79 ms, within the noise.
  - The 56 camera shots, which keep cars out of the way: all the night shots are within 0.1% of v23.3's. Three daytime ones of kerbs were over (0.45% at most) in two full runs, and one in fog in the first; run again beside another browser, the daytime set matched v23.3 exactly.
  - Lint clean. 152 client tests pass, one of them new: it measures the lamps in the models. The smoke test passes. Of 268 engine, kit and story tests one failed in the full run, the known one that needs the world to load in a set time ("more than the spawn town is loaded"); it passed when its file was run again.
  - Not tried: the RTX 3080 Ti, and a person driving it.
- **Found, not changed:** by day, patches of kerb and pavement come out some 15 to 20% lighter or darker from one page load to the next. v23.3 does it too. The cause isn't known yet.

## v23.3 — The Swap

The last of the four releases that separate the engine from the game played in it (`docs/CARTRIDGE-DESIGN.md`). The story plays as before. Generator 40 is unchanged.

- **Two games on the title screen.** A GAME row offers The Blackout, the story, and **Free Roam**: the same endless world with the power on, everything open for business, and nothing you have to do. You start it with $25,000. It works by mouse, touch and gamepad.
- **Each game keeps its own** save, money and garage. The story's are where they were. Opening the site without a link goes back to the game and city you played last. A link to a free-roam city carries `&game=free-roam`; links to the story are as before.
- **A site can open with either:** `PM_DEFAULT_CARTRIDGE` in `.env.docker` (`blackout` if it isn't there). The build stops with a clear message if there is no such game.
- **The code is in three parts:** `packages/engine` (the world and its simulation), `packages/kits` (fights in turns, conversations, consoles to solve, a list of missions, each with its own markup and styles and no content) and `cartridges` (the games). `packages/shared` is gone. Lint fails if the engine imports a kit or a game, or a kit a game.
- **[`docs/MAKING-A-CARTRIDGE.md`](docs/MAKING-A-CARTRIDGE.md)** says how to make another, with a small one to copy in `docs/example-cartridge`. Its test plays it, and fails if the engine asks a cartridge for something the guide leaves out.
- **Fixed:** the journal showed `DATA &amp; COMMUNICATIONS`, and the same for chapters 3 and 4. It now shows `&`.
- **Checked:**
  - The whole story in the sim on three seeds: every recorded line is identical to v23.2's.
  - The whole story in the real page, on one seed: all 135 pictures are the same. The words differ only on the title screen, in the journal's `&`, and in four labels of boxes not yet opened, which are now empty until they are used.
  - A gamepad, the mouse and a phone's screen (simulated), in a panel, a conversation and a fight: the same but for the GAME row. All 15 console panels: the same.
  - The computed style of every element, old page against new, on four screens: 7,264 compared, none differ.
  - The example, installed by the guide's own steps and played in the page: talk, delivery, pay and save.
  - Both games chosen by click, tap and gamepad. Free roam doesn't download the story.
  - All 56 camera shots are within 0.1% of v23.2's. `world-sig` and `places-sig` are unchanged.
  - Lint clean, and it does fail on a planted import in each of the four places. 268 engine, kit and cartridge tests and 151 client tests pass. The smoke test passes on the built client, now with free roam in it.
  - A build with free roam as the default opens with free roam, and a link's `#game=blackout` still opens the story.
  - Not tried: a person playing it, a real phone or gamepad, the RTX 3080 Ti, and the Docker build with its new setting (there is no Docker here; the script's check of the name was run by itself).

## v23.2 — Client

The third of four releases that separate the engine from the story (`docs/CARTRIDGE-DESIGN.md`). Nothing changes in play. Generator 40 is unchanged.

- **The page's engine knows no story.** What the story draws, says and takes from the keys moved out of `game.js`, `hud.js`, `journal.js`, `big-map.js`, `touch-hud.js` and `saves.js`. It is in `blackout-client.js` (the joints, ANNEX's hall, the characters' looks, the title's words), `blackout-hud.js` (the objective line, the journal's rows, the map's marks, the grid chip), `blackout-saves.js` and `conversation.js`.
- **One file names the cartridge:** `apps/client/src/cartridge.js`, with `cartridge-places.js` for the background worker. A test fails if anything else of the engine's imports the story or speaks of it.
- **Without a cartridge** the lights are on, the objective line says FREE ROAM, and the journal, the map and the phone's buttons are the engine's own.
- **Saves** keep their keys and format. The rules about what is in one are the cartridge's; another one keeps its own.
- **`dev-tools/page-record.mjs`** (new) plays the whole story in the real page by its own keys and writes down everything it shows: words, journal, map, camera, sounds, and a picture of each new situation.
- **Checked:**
  - The whole story in the real page, on one seed (`page-record.mjs`): of 8,175 recorded lines only the title screen's version number differs from v23.1's, and all 135 pictures are the same. Two runs of v23.1 on chapter 1 gave the same file, so the record repeats.
  - A gamepad, the mouse and a phone's screen (simulated), in a panel, a conversation and a fight: the same on both builds.
  - All 15 console panels, played by keys, by taps and at random: the same.
  - The whole story in the sim on three seeds: all 216,316 recorded lines are identical to v23.1's.
  - All 56 camera shots are within 0.1% of v23.1's. `world-sig` is unchanged.
  - Lint clean; 195 shared and 209 client tests pass, and the smoke test passes on the built client.
  - Not tried: a person playing it, a real phone or gamepad, the RTX 3080 Ti, and the Docker build.
- **Found, not changed:** the journal shows `DATA &amp; COMMUNICATIONS` and `SYSTEMS &amp; SOFTWARE` for chapters 2 and 3. It has since v22.5; this release was to change nothing.

## v23.1 — Places

The second of four releases that separate the engine from the story (`docs/CARTRIDGE-DESIGN.md`). Nothing changes in play. Generator 40 is unchanged.

- **The world generator knows no story.** The municipal relay, the two telephone exchanges, the switching centre's server room and ANNEX moved out of `world.js` and `interiors.js` to `blackout-places.js`.
- **A cartridge can add to the world** in two ways: build in an empty square of country, and furnish a room in a building the town has anyway. The page and the background worker that draws distant towns are both given the story's places before they build.
- **Without the story** those buildings are ordinary offices and a warehouse, and ANNEX's square is fields. Everything round them is the same.
- **`dev-tools/places-sig.mjs`** prints a fingerprint of what a cartridge adds, for comparing two builds.
- **Checked:**
  - The whole story on three seeds: all 216,316 recorded lines are identical to v22.20's and v23.0's.
  - The story's places on four seeds: every inside in the spawn town, the far exchange, and ANNEX's square with its eight neighbours have the same fingerprint as in v23.0.
  - Without the story, on one seed: of the spawn town's offices and warehouses exactly three insides differ, and in the country round ANNEX only its own square (`places.test.mjs`, new).
  - Lint clean; 195 shared and 203 client tests pass. The smoke test passes on the built client. In the built page ANNEX stands with its 27 parts. The worker for distant towns sends the same as in v23.0.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v23.0's.
  - Not tried: a person playing it, a real phone or gamepad, the RTX 3080 Ti, and the Docker build.

## v23.0 — Engine

The first of four releases that separate the engine from the story (`docs/CARTRIDGE-DESIGN.md`). Nothing changes in play. Generator 40 is unchanged.

- **The simulation is two parts.** `sim.js` is the engine: traffic, people, vehicles, trains, garages, towing, building insides, the clock and the weather. It knows no story. `blackout.js` is the story: the campaign and its power grid, consoles, conversations, fights, the lease and the Underlay.
- **The story plugs in as a cartridge.** The engine asks it at twelve named places, each optional. With no cartridge the simulation runs as an open world with the power on and the clock moving. The page can't start it that way yet: that is v23.3.
- **A recorder for the whole story,** `dev-tools/story-record.mjs`: it plays every mission through the simulation and records everything that comes out, so two builds can be compared tick by tick.
- **Checked:**
  - The whole story on three seeds, recorded on v22.20 and on this build: all 216,316 recorded lines are identical. They hold every message, save and status, and the place of every car and person at each tick. Two mistakes planted on purpose were both caught.
  - Lint clean; 193 shared and 203 client tests pass (new: `engine-alone.test.mjs`, which also fails if the engine reaches a story module). The smoke test passes on the built client.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.20's.
  - Not covered by the recording: flying, some of the train ride, and knocked-down fences. That code was not changed, and has its own tests.
  - Not tried: a person playing it, a real phone or gamepad, the RTX 3080 Ti, and the Docker build.

## v22.20 — Root

The end of chapter 4 (`docs/DECK-DESIGN.md`): lesson 4.3, ANNEX, and its place in the world. **Generator 40**: one place in the country is new. Everything else is where it was.

- **Lesson 4.3, Root.** Past the gate the last route is open, a pale bundle to ANNEX. The machine there runs jobs by itself. Each job runs as somebody and runs a file, and somebody may change that file. Find the three jobs that lead from your login, which can do almost nothing, to the top. `who` looks up what an account may change, as often as you like; a wrong climb is explained, and heard.
- **The warden** keeps that machine, and two watchers see for it. While one of them is up, the warden stays at its post and a hit does it half the harm. Blind them, and it comes for you.
- **ANNEX's own records** are what you find at the top. It runs day and night. It was switched on the evening of the surge. Its purpose is left empty, its state is *not finished*, and it has a place.
- **ANNEX is on your map,** with a mark of its own that stays. It is a real place 3.5 to 7.5 km out: a long steel hall without windows, cooling stacks, tanks and switchgear behind a fence. No road goes there. It was always there; you just had no reason to look. The door doesn't open yet.
- **Chapter 4 is complete.** The new open end of the story is ANNEX itself.
- **Checked:**
  - Lint clean; 190 shared and 203 client tests (new: `annex.test.mjs`). In the full run one shared test failed, the one in `lessons.test.mjs` that is known to miss its time limit on a busy machine; it passed three times out of three alone. The smoke test passes on the built client and opens the new panel.
  - The table of jobs on 400 seeds: exactly one right answer, no shortcut, and a wrong turn at every step. The way to ANNEX and its floor in the Underlay on 60 seeds.
  - ANNEX's place on 15 seeds: always found, nothing else inside its fence, and built the same whichever side you come from.
  - The lesson played in the page in two halves: the call and the fight, then the last route, a wrong climb, the right one, the records and the last call. In the fight you were kept healthy and the opponents were weakened after ten actions. Losing is covered by the gate's fight in the simulation's tests. The panel is solved by keys alone and by taps alone.
  - A simple bot wins 54% of 720 fights at full strength.
  - In real time on the built client on an Intel HD 4600 at 1280 by 720: 50 ms a frame at ANNEX's gate, the same as the street in the same run, and 33 ms in the Underlay.
  - `world-sig` is unchanged round Port Meridian, and all 56 camera shots are within 0.1% of v22.19's.
  - Not tried: a person playing the fight at full strength, the trip out to ANNEX by car or air (the player was put there), a real phone or gamepad, the RTX 3080 Ti, and the Docker build.

## v22.19 — Key

Chapter 4's second lesson, and the first fight in the Underlay (`docs/DECK-DESIGN.md`). Generator 39 is unchanged.

- **Lesson 4.2, Key.** Hartley calls: the old machine you connected to still has a copy of the corporation's login file. The passwords in it are scrambled and can't be turned back, but the same word always scrambles the same way. Try words at its terminal, find the one that two people used, and log in with the name that is still open. Guessing on your copy is unheard; a wrong login at the gate adds to the trace.
- **The gate is guarded:** two watchers, and a filter across one of the two ways through. Strike first from the end of the red bundle, or walk on and be seen.
- **Fights under** follow the rules you know, on the corporation's floor. Its edge is a drop: you can't cross it, watchers can, and shots pass over it.
- **The deck's programs** stand in for your tools, all four from the start: SPIKE at a distance, CUT close by, FLOOD all round you, and a DECOY that costs whoever steps on it a turn. They have their own charge, so your kit's is untouched.
- **A filter** takes 25 points off your shots at anyone within four squares of it; those squares are marked. It takes no turns, and you don't have to bring it down to win.
- **The trace is your health there.** Go in half traced and you have half of it. Lose and you are thrown out beside the rack, with nothing taken. You can slip away where the bundle comes in.
- **The gate opens,** and Hartley and Shannon call about what is past it. Lesson 4.3 is the new open end of the story.
- **Checked:**
  - Lint clean; 185 shared and 201 client tests pass. The smoke test passes on the built client and opens the new panel.
  - The login file on 400 seeds: exactly one right answer. The gate's floor on 60 seeds: its squares fit, and every post can be reached.
  - The lesson played in the page from Hartley's call to lesson 4.3's title, in two halves, with a closed login tried first. To save time the opponents were weakened after a few turns and you were kept healthy. Losing, slipping away and being seen are covered in the simulation's tests. The panel is solved by keys alone and by taps alone.
  - A simple bot wins 64% of 720 fights at full strength. That says the fight can be won and lost, not how it feels.
  - In real time on the built client on an Intel HD 4600 at 1280 by 720: 33 ms a frame in the fight, and a mouse click walks you to the square under it.
  - A fight on the street looks the same as in v22.18. `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.18's.
  - Not tried: a person playing the fight at full strength, a real phone or gamepad, the RTX 3080 Ti, and the Docker build.

## v22.18 — Handshake

Chapter 4, *Hacking & Decking*, begins with lesson 4.1 (`docs/DECK-DESIGN.md`). Generator 39 is unchanged.

- **Hartley and the deck.** A new Electron waits outside the telephone exchange. They went in once, years ago, and won't again. They give you a deck, and tell you what they know.
- **Going under.** Plug the deck in at the carrier rack and you stand in the Underlay, the real network beneath the one people see. Sites are floors of woven strands hanging in the dark, links are bundles you walk along, machines are stacks of plates. A lit plate is a port that answers. The city stands still until you come up, and you can go back whenever you like.
- **The watchers** walk the city's old range. In their light a trace fills in about two seconds; behind a machine they can't see you. A full trace throws you out beside the rack, and costs you nothing else.
- **Lesson 4.1, Handshake.** Six old machines. Read what each port says to a knock (it answers, it refuses, or there is silence) and who the machine talks to, and find the one that is a way through. Then open the connection by hand: your next number, and its number plus one. A wrong answer is explained, and heard.
- **The end of it** is a lit bundle to the corporation's edge, a gate that wants a login, and a call. Lesson 4.2 is the new open end of the story.
- You walk, look and press E as on the street, on keys, gamepad and touch, in third and first person. There is no map or radar down there.
- A chapter's title no longer runs off both sides of a phone's screen.
- **Checked:**
  - Lint clean; 181 shared and 199 client tests pass (new: `underlay.test.mjs`). The smoke test passes on the built client and opens the new panel.
  - The puzzle on 400 seeds: exactly one right answer, and every kind of mistake is there and told apart. The space on 60 seeds: every place is reached on foot. Random walking at 20, 60 and 144 steps a second never left the floor or entered a machine.
  - The lesson played in the page with the keyboard, from Hartley to lesson 4.2's title: thrown out once, one wrong machine, the right one, the gate, up, the call. To save time some of the walks were skipped by moving the player. The panel is solved by keys alone and by taps alone in the client tests.
  - In real time on the built client on an Intel HD 4600 at 1280 by 720: 33 ms a frame (median) while walking. The JavaScript takes 17 ms a frame there, the same as inside a building; the street takes 31.
  - A graphics reset while under brings the same picture back.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.17's.
  - Not tried: a real gamepad or phone (the phone's layout was looked at in an emulated one), the RTX 3080 Ti, the Docker build, and a person dodging the watchers: how hard that feels is a guess.

## v22.17 — Porch

Two faults in the scene at the end of the first mission. **Generator 39**: the way into towers changes. What is generated outside is the same.

- **The power-on no longer freezes the picture.** Near the top of the climb the camera's curve could give a value that isn't a number. It depended on the frame rate, and was likeliest at a steady 60, 120, 165 or 240 Hz. The horizon kept that value, so every frame after it failed to draw: the picture stood still until the page was reloaded, while the talk went on over it. The curve can't do that any more, and the horizon gets over a bad frame.
- **Towers: you can't get inside the glass porch.** It was hollow, and leaving a tower put you in it, hidden and hard to get out of. Now it is solid with its doors shut. You go in at the doors in its front and come out in front of them. This holds for every tower, not only the first mission's.
- **Harold finds you in view.** Where the kerb is close to the porch, you walk along the pavement past the glass instead of staying at the door. People who wait for you at a tower's door stand nearer to it, short of the road.
- **Checked:**
  - Lint clean; 176 shared and 197 client tests pass (new: the scene at a tower's door, the camera's curve at eight refresh rates). The smoke test passes on the built client.
  - The freeze was reproduced by forcing one bad frame: 609 failed frames in a row before the fix, 1 after it, and the light goes on across the city.
  - The scene played at two towers, and once in real time on the built client: you stand outside the porch and the camera reaches 170 m. In the simulation, 40 tower doors in four towns: never in the porch, never in the road.
  - `world-sig` is unchanged, all 56 camera shots are within 0.1% of v22.16's, and lesson 3.3 still plays through.
  - Not tried: the RTX 3080 Ti, a high-refresh display, a real phone, and the Docker build.

## v22.16 — Service

Chapter 3's third lesson and its end (`docs/SYSTEMS-DESIGN.md`, "Lesson 3.3"). **Generator 38**: one warehouse in the first town has a server room inside. Nothing outside changes.

- **The switching centre.** Shannon waits down the street from the warehouse lesson 3.2 marked. The operator has fenced off the ground in front of it and the street: containers, pallets, barriers, three guards, a drone and a watch camera.
- **The watch camera** is new. It can't hurt you and takes no turns, but while it sees you the others hit 15 points more often, and they know where you are. The squares it sees carry a red mark, and the hint says WATCHED. Short it with the arc caster or the Pulse, or keep a container between you. You don't have to take it down to win.
- **The firewall.** At the server you write one rule: from where, to where, which port, and its place in the list. It must copy what two collectors send to ANNEX and nothing else. The page shows which rule decides each of seven flows as you change yours. A wrong rule is explained, and you try again: too broad, too narrow, too low in the list, no match, or it opens something they had shut.
- **What the copy says** ends the chapter: the readings on the screen, a call once you step outside, and the title of chapter 4, which is the new open end of the story.
- **Every fight: the squares you can walk to show again.** They were drawn as lamplight, so by day they couldn't be seen at all and at night they had lost their colours. They are blue for one action and amber for two, day and night.
- A long answer in a lesson's panel wraps instead of stretching the panel.
- **Checked:**
  - Lint clean; 175 shared and 196 client tests pass (new: `service.test.mjs`). The smoke test passes on the built client and opens the new panel.
  - The lesson played in the page from Shannon to the chapter 4 title, with a wrong rule and a right one. To save time the opponents were weakened for that run. The panel is solved by keys alone and by taps alone in the client tests.
  - In 15 towns: a way from the gate to the warehouse door and from there to the server, cover within five squares of the gate, open ground where Shannon stands. A right rule and all five mistakes exist on 400 seeds.
  - The fight's difficulty: a simple bot wins 0 to 45% on the forecourt (15 towns) and 0% on lesson 2.3's street (3 towns). That says it is not harder than 2.3, not how it feels to play.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.14's.
  - Not tried: a person playing the fight at full strength, a real phone or gamepad, the RTX 3080 Ti, and the Docker build.
  - Seen and left alone (v22.15 does it too): on leaving a building with a canopy over its door, the camera can look down on the canopy until you walk on.

## v22.15 — Harold

The scene at the end of the first mission. Lesson 3.3 moves to v22.16. Generator 37 is unchanged.

- **You meet him properly.** When Harold comes running, you walk out from the building to the kerb and a few steps along the pavement, never into the road, and turn to face him. You keep facing him while you talk. Everyone else who talks to you on foot is faced too, without the walk. Afterwards the camera is behind you, looking the way you face.
- **The power-on is seen from above.** The camera lifts to about 170 m over the city, on the side that shows the most of it. The lights go on once it is up there, and for 8 seconds the front runs out between the towers. Then it flies back down, and Harold speaks when it has arrived. The HUD makes way, except the status panel, which turns from EMERGENCY to BORROWED POWER. The moment takes 13.4 seconds (it was 7.5).
- **Checked:**
  - Lint clean; 168 shared and 192 client tests pass (new: `sky-camera.test.mjs`, and the walk-out in `scene.test.mjs`). The smoke test passes on the built client.
  - The scene played in the page in two towns, from the door to Harold's line after the lights. In nine more towns (in the simulation) you end up on the pavement, clear of the wall, facing him.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.14's.
  - Not tried: a real phone, first person during the scene, the RTX 3080 Ti, and the Docker build.

## v22.14 — Walking

Walking and the camera on foot. Lesson 3.3 moves to v22.15. Generator 37 is unchanged.

- **The figure turns.** In third person, A and D no longer slide you sideways and S no longer walks you backwards: the body comes round to where you're going and walks the way it faces. A quarter turn takes about a quarter of a second, a full about turn under half. It steps round when it turns on the spot and leans into a turn on the move. Inside buildings it turns too, instead of snapping. The same for the keys, the stick and touch.
- **The camera is its own.** Moving it doesn't turn you. Left alone, it swings gently round behind you as you walk: most when you cross the view, not at all when you walk straight at it. A look by hand (mouse, right stick, finger) stops that until 1.2 seconds after you let go.
- **First person** is as it was: you face where you look, and A and D sidestep.
- **Getting out of a car** keeps the view where it was (it swung to where you looked before you got in), and **leaving a building** puts the camera behind you, facing the street.
- **The maps:** on foot, the arrow points the way you face; the radar's cone is the camera's.
- **Checked:**
  - Lint clean; 167 shared and 189 client tests pass (new: `foot.test.mjs`, `foot-camera.test.mjs`). The smoke test passes on the built client.
  - In the page, by keys and mouse: A, D and S turn the body and walk that way, the camera comes round for A and D and holds for S, the mouse turns the camera and not the body, first person sidesteps, and the view is right out of a door and out of a car.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.13's.
  - Not tried: a real gamepad, a real phone, how it feels at a high frame rate on the RTX 3080 Ti, a parachute, and the Docker build.

## v22.13 — Route

Chapter 3's second lesson (`docs/SYSTEMS-DESIGN.md`, "Lesson 3.2"). Generator 37 is unchanged.

- **Lesson 3.2, Route.** Shannon is still outside the exchange and has the second carrier copied onto a spare port. At the rack's terminal you follow one packet's source back through three of the corporation's routers, then its destination on from the next city's. Each table has a default, a broad route and a narrower one that all hold the address, and near misses beside them; the longest prefix wins. The picked route's 32 bits are drawn over the address's, for you to compare.
- **A wrong route misleads.** A shorter match takes you to a router that only sends you back where you came from. `back` steps out. A route that doesn't hold the address can't be followed.
- **The switching centre.** The trail ends at a warehouse in Port Meridian's industrial district, worked out from the seed. Shannon calls with its street address and it is marked on the map; nothing happens there until lesson 3.3. The other way, the last router knows only a default, to a name with no address.
- **The terminal** is split into the line (`terminal.js`), each lesson's commands (`terminal-address.js`, `terminal-route.js`) and the shared screen (`panels/terminal-screen.js`). The new panel cost what v22.12 promised: its module, one row in `consoles.js` and its mission.
- **Checked:**
  - Lint clean; 162 shared and 185 client tests pass, among them 400 seeds of the puzzle (one right answer each, every wrong one refused), the lesson run through in the sim, and the panel solved by keys alone and by taps alone. The smoke test passes on the built client.
  - The whole lesson played in the page with the keyboard: the scene, a wrong route and `back`, the trail, the call, the marker and the journal.
  - The ten older panels are the same to the pixel, and `world-sig` is unchanged. The world's drawing code wasn't touched, so the camera shots weren't retaken.
  - On 24 seeds, every spawn town has at least 89 large warehouses with a door by a road.
  - Not tried: a real phone, a real gamepad, and the Docker build.

## v22.12 — Panels

The last release of the maintenance cycle (`docs/MAINTENANCE-PLAN.md`; the design is `docs/PANELS-DESIGN.md`). Generator 37 is unchanged, and saves load as before.

- **Fixed: lesson 3.1 can be finished on a phone.** The terminal's suggestions stop at five to a page, and touch had no way to turn it, so `/30` for the link couldn't be reached. A ▼ button now turns the page. (Since v22.8; found by solving every panel with taps alone.)
- **Fixed: the clock, the weather and your cash show again**, on the status card and on the phone's status line. Since v22.4 a comment had swallowed the line that writes them, so the page kept its first values. v22.11 then removed `clockString` and `weatherTag` as dead code; they are back.
- **One module per lesson panel.** `apps/client/src/panels/` holds all ten and their host (`host.js`), which does what they share. In the sim, one table (`packages/shared/src/consoles.js`) and one `consoleSolve` replace `RACK_LESSONS` and six `…Solve` functions. A new panel is one module, one row and its mission.
- **`game.js` is 526 KB (was 674 KB).** Out of it, unchanged: the fights (`fight-sites.js`, `fight-view.js`), the maps and GPS (`big-map.js`), the HUD (`hud.js`), the journal (`journal.js`) and the phone's controls (`touch-hud.js`). Each is given one shared object; none imports `game.js`.
- **Tests that play.** Every panel is solved by keys alone and by taps alone, over eight seeds, through the sim's own table. The fight's controls, the map, the GPS, the HUD, the journal and the phone's controls are driven on a fake page (`fake-page.mjs`, `ui-modules.test.mjs`), in place of tests that matched `game.js` as text.
- **Review tools:** `dev-tools/panel-shots.mjs` (each panel's pixels, sounds and answers) and `dev-tools/ui-shots.mjs` (28 stops round the HUD, journal, map, sites, fights and phone layout).
- **Checked:**
  - Lint clean; 159 shared and 181 client tests pass. The smoke test passes on the built client.
  - Every panel's pixels, sounds, feed lines and answers are the same before and after the move (solves by keys and by taps, and 250 random inputs on each); only the terminal's new button differs from v22.11.
  - The tour of the HUD, map, journal, sites, fights and phone layout: the page's markup identical and all 28 pictures within 0.1% after the split. The clock fix then changes the HUD's words, as meant.
  - `world-sig` is unchanged, and all 56 camera shots are within 0.1% of v22.11's.
  - Not tried: a real phone, a real gamepad, the RTX 3080 Ti, and the Docker build.

## v22.11 — Checks

The third release of the maintenance cycle (`docs/MAINTENANCE-PLAN.md`). Nothing in the game changes. Generator 37 is unchanged.

- **A browser test in CI.** `apps/client/tests-browser/smoke.mjs` serves the **built** client and plays it in headless Chromium without a GPU (480 by 270, a tenth of the scale):
  - the page boots with no page error, and PLAY starts;
  - walking moves you;
  - the first mission completes through the sim (into the office, E at the relay cabinet, the circuit closed) and the journal shows the next one;
  - every lesson panel (ten, the relay included) opens and draws;
  - leaving and opening `/` offers CONTINUE on that mission, and plays on.
  CI runs it as a second job after `vite build`. Breaking `game.js` at start-up on purpose fails it; all 143 client tests still passed with that break, since they read `game.js` as text.
- **ESLint is a real dev dependency** (root `package.json` and lockfile, with Playwright); `npm run check` lints first. ESLint replaces the hand-made `node --check` list, which missed `combat-ui.js`, `gamepad.js` and `touch.js`.
- **A repeatable build.** The client's lockfile is committed; the image builds on `node:22-slim` with `npm ci`, and serves with `nginx:1.30-alpine` (the stable branch; was 1.27).
- **Dead code** gone, with the world signature and all 56 camera shots unchanged:
  - in `game.js`: the imports `cableDistance`, `glowColour`, `TYPE_PRICE` and `physGround`; `clockString`, the function `weatherTag` (the element of that id stays), `WARM`, `farGroundBuilt`, `propKeyN`, `fmtT`, and 19 unused locals. A call that draws (`signPanel`) keeps its call.
  - in `world.js`: `railPath`, `railPathsNear`, `onOtherAsphalt` (its explanation now heads `asphaltCands`), `buildJoints`, `buildCity`, `buildProps`, `unloadUnit`, `isShopFront`, `stationDoorNear`, `shopAt`, `nearestYard`.
  - unused exports: `SHAPES`, `gridString`, `interiorOut`, `PLANE_CEILING`.
  - The two pre-v21.22 building shaders (`MP.obj[2]`, `[3]`) are kept until the owner says the plates haven't come back on the 3080 Ti.
- **Docs.** `CLAUDE.md` is 7.5 KB (was 27.5 KB): what the project is, the layout, how to check, the rules. Its notes moved word for word into `docs/NOTES-RENDERER.md`, `NOTES-WORLD.md`, `NOTES-STORY.md` and `NOTES-CONTROLS.md`, with a table of which to read for which files. README keeps only the newest release at the top and links here; its Blackout section no longer calls mission 2 a stub, and the limitations lose the police and till robberies, say what water there is, and describe doors as they are. `DETAIL-PLAN.md`: the several-doors note is marked fixed (v21.25), `game.js`'s size updated, and the 908 MB note closed with the v22.8 measurements.
- **A version script.** `npm run bump -- X.Y` (`scripts/bump-version.mjs`) writes every version place in the checklist; `versions.test.mjs` fails if any two disagree, and checks a bump and its undo change nothing else. This release was bumped with it.
- `dev-tools/perf.mjs` presses PLAY inside the page and, without a GPU, uses a 480 by 270 window (`PM_VIEW` for another size). The sim exposes `openConsole` for the smoke test.
- **Checked:**
  - `npm run check`: lint clean, then 159 shared and 145 client tests pass.
  - The smoke test passes on the built client (22 checks).
  - `world-sig` is unchanged.
  - All 56 camera shots are within 0.1% of v22.8's (0.00% each).
  - Not tried: the Docker build (no Docker on the test machine), and CI on GitHub before the push.

## v22.10 — Saves

The second release of the maintenance cycle (`docs/MAINTENANCE-PLAN.md`). Generator 37 is unchanged.

- **CONTINUE.** The title opens the link's city (`#seed=`), else the last city a game was started in (`pm.last.v1`, written when a game starts, never when the title rolls a city), else a new one. For a player without `pm.last.v1` yet, the readable save with the most missions done. When the city has a game, the main button is CONTINUE with its chapter and mission (`CHAPTER 3 · LESSON 3.1 · ADDRESS`), and NEW CITY is beside it; when a link opened another city, the second button is CONTINUE for the last one. The pad walks both buttons, as every title button; on a phone they sit side by side.
- **Never lose a save.** Before the sim reads a city's save, one this build can't read (an unknown mission, another version) is copied, as the very text it was, to `pm.campaign.bak.<seed>` (then `.2` … `.9`: a backup is never written over), and the title says so. If no copy can be written, that city's campaign isn't saved at all. A backup this build can read, and further on than the game there, is offered back (RESTORE); the game it replaces is backed up in its turn.
- **Room to grow.** A save's lists (missions done, flags, access…) hold 512 entries, and `setFlag` stops at the same bound (both were 64; there are 32 missions already).
- **Saving that fails is said once** (private mode, storage full), instead of silently.
- **Saved when hidden.** The profile, and the campaign once a game has started, are saved on `pagehide` and when the page is hidden, as well as `beforeunload` (phones often skip it). The sim exposes `saveCampaign` for it.
- The rules are in a new DOM-free module, `apps/client/src/saves.js`; `campaign.js` gains `savedCampaignState` and `LIST_MAX`.
- **Tests:** new `saves.test.mjs` (5): the city the title opens, the buttons, a save this build can't read backed up and never written over (and blocked when there's no room), restore keeping the replaced game, the hidden-page saves. In `campaign.test.mjs` (3): every mission id ever saved loads (`trace-feeder` included), what can't be read, and 100 missions and flags surviving a save and load.
- **Checked:**
  - All tests pass (shared 159, client 143); lint is clean. One full run had a timing failure in an untouched test (`lessons.test.mjs`, "more than the spawn town is loaded": how much streams in a 99 ms budget under the suite's load); it passed alone and in the next full run.
  - A headless page on this machine's Intel GPU, one browser profile across visits, ran 15 checks, all passed:
    - a first visit to `/` shows PLAY alone;
    - after playing into lesson 3.1 and leaving, `/` opens the same city with CONTINUE · CHAPTER 3 · LESSON 3.1 · ADDRESS and NEW CITY, and CONTINUE lands on the same mission;
    - a link to another city shows PLAY and CONTINUE for the last one, which plays it;
    - a save with a newer build's mission is kept as a backup (the same text) and the title says so;
    - once readable, it is offered back and RESTORE brings it back, keeping the replaced game;
    - the phone layout shows both buttons;
    - no page errors.
- **Not checked:**
  - The camera shots: the world and the HUD in play are unchanged, and only the title changed (judged from screenshots).
  - A real phone (Safari's handling of `pagehide`), a real gamepad on the new button (the pad walks every visible title button, but I didn't drive it), and storage actually filling up in a browser (only a fake storage that throws).

## v22.9 — Solo

The first release of the maintenance cycle (`docs/MAINTENANCE-PLAN.md`). Multiplayer is removed; solo play is otherwise unchanged. Generator 37 is unchanged, and there is no protocol any more.

- **Removed:** the game server (`apps/server`, its tests, `Dockerfile.server`, `scripts/dev-server.sh`), the client's network code (`net.js`), the snapshot format (`protocol.js`), `PROTOCOL_VERSION` and the server's constants, and in the client the prediction and reconciliation, other players (drawing, shadows, name tags, maps, interiors), the roster, the server clock and weather, and the online parked cars.
- **The sim is solo only:** `createSim` takes no `offline`, and every rule keeps what it did offline. The command budget, idle kick, chat, emotes, pings, the clock vote, late joiners' cars and the fix and despawn broadcasts are gone.
- **Chat and emotes are gone,** with the chat panel, the drawer's CHAT and emote buttons, Enter, and the QUICK page's emotes. The FREE ROAM line now says, per device, how to open the journal, which the chat panel's welcome line used to.
- **Q drops a pin on the map** where you look, using the big map's GPS pin (beam, route, "You've arrived"); Q again clears it. The pad's RB, the QUICK page (DROP A PIN) and the phone drawer (PIN) do the same.
- **T skips the hour at once** (`skipHour`), and is still refused while the blackout's night holds.
- **The start screen** has one PLAY button; the name and server fields are gone. The old online keys (`pm.token.v9`, `pm.server.v9`, `pm.name.v9`) are removed from the browser at load. Solo saves (`pm.profile.v9`, `pm.campaign.v21.<seed>`) are untouched.
- **Docker:** one image and one container, the client. `run-docker.sh` and `stop-docker.sh` remove an older release's `<prefix>-server` container. The data volume is never deleted; `run-docker.sh` says it is there and unused. The old server settings in `.env.docker` are ignored.
- **Docs:** README, CLAUDE.md and the lint command lose the server; lessons 3.2 and 3.3 move to v22.13 and v22.14 in `docs/SYSTEMS-DESIGN.md`.
- **Tests:** the snapshot, server-mode, reconciliation, command-pump and remote-plane tests went with what they tested. New: T skips an hour, is refused in the blackout's night, and nobody else can skip it. The rest were edited to match.
- **Checked:**
  - All tests pass (shared 156, client 138); lint is clean; the plan's grep for online names finds nothing in `apps` and `packages`.
  - `world-sig.mjs` prints the same lines as on v22.8 (run time aside).
  - The 56 camera shots on this machine's Intel GPU, v22.8 against v22.9: 0 over 0.1%, every one 0.00% (the HUD is hidden in them, so the chat panel doesn't show).
  - `story.mjs` runs to the lit city with no page error.
  - A headless page ran 20 checks, all passed: a save made by the v22.8 page on the same origin loads in v22.9 with its cash, garage and mission; the old online keys are removed; no chat, badge or online fields; T refused in the blackout, then an hour; Q sets a pin and clears it; the QUICK page's DROP A PIN; the corner hint and pause keys; a phone's drawer (PIN, no CHAT) setting a pin; no page errors.
- **Not checked:**
  - The Docker upgrade: there is no Docker on this machine. The scripts pass `bash -n` only. Whether upgrading leaves only the client running and the volume in place is untested.
  - A real gamepad or phone, and the 3080 Ti.
  - `model-shots.mjs` was not run; it reads none of the removed `__pm` fields.

## v22.8 — Chapter 3, *Systems & Software*: lesson 3.1, *Address*

Protocol 53 (the terminal's answer). Generator 37 is unchanged.

- **Harold calls** on a closed channel once the link is up: Baud stays in the next city, and Shannon, who ran the city's network until the corporation walked everyone out, is waiting at the exchange. Shannon is a new Electron and chapter 3's teacher.
- **Shannon's lesson:** addresses, the /24 and what the number after the slash means, subnets that start on a multiple of their own size, the two addresses in every subnet you can't use, gateways, and why the link between the cities is a /30.
- **The terminal**, a new panel at the carrier rack and the one the rest of chapter 3 will use:
  - a command line (`subnet`, `gateway`, `show plan`, `show needs`, `commit`, `help`, `clear`, `exit`);
  - every word can be picked from a list under the line (↑ ↓, then → or Tab, Enter runs), and on a keyboard it can also be typed, completed from the same list;
  - the pad picks with the D-pad, takes with ▶ or A, steps back with ◀, and runs with A; on touch, tap a row, ⌫ and RUN;
  - the block's 256 addresses drawn as four rows of 64, each site in its colour, the city's range grey, any clash red; and the plan as a table.
- **The puzzle** (from the seed): Harold's place needs 40 to 100 hosts, the exchange and the far cell 10 to 30 each, the link 2, and the city's old /27 still sits somewhere in the block. Any plan that keeps the rules passes. A wrong one is explained without the answer: incomplete, the link not a /30, misaligned, too small, over the city's range, overlapping, or the wrong gateway.
- `address-done` (lesson 3.2, *Route*) is the open stub.
- **Checked:**
  - All tests pass (shared 160, client 142, server 6); lint is clean. New `systems.test.mjs` (2 tests): the puzzle over 400 seeds (each solvable, every rule caught) and the whole lesson in the sim. New `terminal.test.mjs` (4 tests): typed commands give the plan the sim accepts (60 seeds); picking alone reaches every command; completion, the back step and what the terminal refuses; the client's wiring. `campaign.test` and `far.test` now expect `address-done` as the open stub.
  - A headless page on this machine's Intel GPU ran 15 checks, all passed: Harold's call, Shannon at the exchange, the marker, the terminal opening, typed letters going to the terminal and not the game, picking by arrows, a wrong gateway explained, RUN by pointer, the network up, the rack afterwards. The screenshots showed output breaking mid-word; it now wraps by words.
- **Not checked:**
  - A real gamepad or phone on the terminal (the pad's route and the touch rows are tested in code only).
  - The 3080 Ti.
  - Online play: the lesson has no fight, so it should work online, but I did not run it against the server.

## v22.7 — Chapter 2, lesson 2.3, *Far end*: the end of chapter 2

Protocol 52 (the far end's panel). Generator 37 is unchanged.

- **Baud calls:** the light leaves at the right level and nothing comes back, because the far end is cut and the operator holds the next city's exchange. You drive there yourself, along the roads the cable follows. Baud waits on the verge where the road comes into town.
- **The closed street:** the operator has fenced off the street in front of the far exchange. There are barriers across the road at both ends of the block, two vans, jersey barriers and floodlights, plus four guards, a drone and a jammer.
  - The gate is in the barrier on the side from Port Meridian. You go through on foot and breach as before.
  - Traffic stops at the barriers while the street is held.
  - Lose the fight and you wake beside Baud at the edge of town.
- **The far end**, at the far exchange's carrier rack:
  - Splice the cable from Port Meridian to the far pigtails (lesson 2.1's tray, with its own pigtails).
  - Patch the far receiver onto the strand your transmitter lights (lesson 2.2's answer).
  - Bring the link up. The meter reads exactly the launch minus loss you worked out in 2.2, plus a second carrier on the lit pair that isn't yours.
- **The chapter's end:** Baud and Harold on the commlink, then the title card for chapter 3, *Systems & Software*, which is an open stub.
- The next city is built only when you get there. Its exchange is worked out from that city's own buildings, so it is the same whatever else has loaded, and the city then stays loaded for the session.
- **Checked:**
  - All tests pass (shared 158, client 138, server 6); lint is clean. `scene-camera.test`, which matches the traffic-halt line in sim.js, now also accepts the closed street. New `far.test.mjs` (5 tests): the far exchange however the world was streamed, with the spawn town untouched; the closed street on four seeds; 300 panels; the whole lesson in the sim; a lost fight and the stopped traffic.
  - A headless page on this machine's Intel GPU ran 17 checks, all passed: the call, the edge of town, Baud, the closed street, the breach, the fight, the far rack, a wrong patch explained, the link, Harold, chapter 3. I looked at the screenshots and fixed three things they showed: overlapping headings, a cut-off label, and the "OFFICE" toast at the far exchange.
- **Not checked:**
  - A real drive there: the run put the player at the town's edge.
  - A phone or pad on the new page.
  - The 3080 Ti.
  - Online play: fights are solo only, so online play stops at the barriers, as with lessons 3 to 5.

## v22.6 — Chapter 2, lesson 2.2, *Budget*

Protocol 51 (the optics page at the carrier rack); generator 37 is unchanged.

- **Baud calls** after the splice: the light has to get to the next city, the nearest city outside Port Meridian's metro, measured along the roads (Beacon Bay, 3.6 km, for `harbor-falcon-42`).
- **The optics page** at the same carrier rack:
  - **The cable's loss**, as a sum: 0.35 dB a km, 0.1 dB a splice (one at each end and one per 2 km reel joint), 0.5 dB for each of two connectors.
  - **The far receiver's window:** its sensitivity, its overload, and Baud's 3 dB to spare.
  - **Three optics:** short, long and extended reach. One delivers launch minus loss inside the window. The weaker ones don't reach, and the stronger ones blind the receiver.
  - **Polarity:** the far side's tag names the receiver's place in the far tube from lesson 2.1. Look that place's colour up, put TX on it and RX on the other strand of the pair.
  - **Send light.** It leaves, and nothing comes back: the far end is still cut. Lesson 2.3 takes you there.
- Every wrong answer says why (too weak, blinded, or the wrong strand) without giving the right one.
- **Checked:**
  - All tests pass (shared 153, client 138, server 6); lint is clean. In the full run one older test failed once and passed alone: `lessons.test`'s "sites" streams the world under a 99 ms time budget, and under the suite's parallel load only the spawn town got built in time. It is timing-dependent, not caused by this change; I left it alone.
  - New `budget.test.mjs` (3 tests):
    - the next city on six seeds: never in the spawn metro, a sane length, the same whatever the world has built;
    - 450 puzzles: the loss adds up, exactly one optic, never on the window's edge, the tag's place gives the receiver's colour, every wrong answer classed;
    - the whole lesson in the sim.
  - A headless page on this machine's Intel GPU, 7 checks, all passed: Baud's call naming the city and length, the brief, the rack, the panel worked by keys (a wrong choice explained, then the right one), the mission after, the toast. I looked at the panel's screenshot.
- **Not checked:** a phone or pad on the new page; the 3080 Ti; online play.

## v22.5 — Chapter 2, *Data & Communications*: lesson 2.1, *Splice*

Protocol 50 (the splice tray, the chapter in the journal); generator 37 (the telephone exchange's inside has a carrier rack).

- **The story has chapters:** 1, *Electricity* (everything so far); 2, *Data & Communications*; then *Systems & Software* and *Hacking & decking* (not designed yet). The journal shows the chapter, and a new one opens with its title card.
- **Harold calls** after the ceremony. The city has power but no voice: the corporation cut the fiber to the next city. He sends you to the telephone exchange downtown.
- **Baud**, a new Electron who ran the exchange for thirty years, teaches the lesson outside its door: what a fiber is, the strands' colour code, and loss in decibels. Baud also mentions a lit pair in the rack that belongs to nobody it should.
- **The splice tray** at the carrier rack in the exchange's back room. The cut cable's far side was re-terminated out of order. Give each of six strands its partner by colour, line the two cores up on the splicer's X and Y views, and fuse. Every splice must stay under 0.07 dB. A wrong colour, or a sloppy splice, and Baud makes you redo it.
- Lesson 2.2 (the budget) is the next release.
- **Checked:**
  - All tests pass (shared 150, client 138, server 6); lint is clean. The relay test now allows the exchange's rack. New `fiber.test.mjs` (4 tests): the exchange in four seeds (its own office, never the relay's, the same each time, a person fits at the rack); the splice puzzle over 400 seeds (its answer; a wrong colour, two steps off, or a malformed answer refused); the whole lesson in the sim; the relay unchanged. `campaign.test` now holds every mission's next to exist.
  - A headless page on this machine's Intel GPU, 16 checks, all passed: Harold's call, the chapter card, Baud, in through the door, the rack, the panel worked by keys (a wrong colour, a lossy splice, six good ones), the mission after, the journal. It found a bug, now fixed: after a wrong colour, the arrows went on moving the core and keys could not pick another strand.
  - I looked at screenshots of Baud, the carrier room and the panel.
- **Not checked:** a phone or a pad on the panel (they use the same keys and taps as the other panels); the 3080 Ti; online play (the lesson has no fight, so it should work online like lessons 1 and 2, but I did not run it).

## v22.4 — A bigger world, with an edge you can see

Generator 36 (countryside ids); protocol 49 is unchanged.

- **30,000 km each way**, Minecraft's size: `WORLD_LIMIT` is 3e8 units (it was 3e6, 300 km). Flying out used to end at an invisible wall.
- **The edge:** within 3 km, a 400 m wall of faint blue stripes drifting upward stands along the line (glowing at night). Within 50 km the HUD's town line reads "EDGE OF THE REGION · N KM". Aircraft within 300 m of it, heading out, are turned back with their speed kept; cars and people stop.
- **The ground far out:** texture coordinates and the shader's ground noise lost precision past about 1,500 km (squares from 2,000 km, coarse blocks at 10,000). Each polygon's texture coordinates now drop whole 500-repeat steps near its first corner (`uvShift`), and the ground noise repeats every 10 km with the camera's position wrapped on the CPU (`vnp`). Clean at 3,000 and 20,000 km.
- **Duplicate ids fixed (a bug since the countryside got ids):** ids of anything but towns passed 2⁵³, where numbers stop being exact. Round the spawn, 40 countryside buildings had such ids and 17 shared one with another, mixing up their insides. `idBase` packs them under 2⁵³; towns keep theirs.
- **Keys:** `hkey` and the client's cell keys widened (they wrapped within the new size).
- **Checked:**
  - All tests pass (shared 146, client 138, server 6); lint is clean. New `edge.test.mjs` (6 tests): the size; keys unique at the edge; every id round home exact and unique; id bases at the edge in range; a world 25,000 km out the same twice; an aircraft turned back and a car stopped at the edge.
  - The 56 camera shots against v22.3: 48 within 0.1%; 8 over (up to 2.85%), all in the grass and lawn tint, where the noise's pattern changed as decided. Roads, pavements, buildings and facades are unchanged.
  - Screenshots on this machine's Intel GPU at 3,000 and 20,000 km (the squares are gone), and at the edge by day and night.
- **Not checked:** the 3080 Ti, a phone, multiplayer near the edge, and why a spot far out takes longer to settle in a headless page (120 s at 20,000 km, 13 s at 3,000).

## v22.3 — Lesson 5, *Short circuit*, and the callsign

Protocol 49 (the short's panel and result, the callsign, the Society on the steps); generator 35 is unchanged: the plaza's fence, cabinet and furniture are worked out from the spawn town's civic plaza. Builds on v22.2. The design is in `docs/COMBAT-DESIGN.md`, "Lesson 5" (decided 2026-12-20).

- **The story's first act ends.** After lesson 4, Harold calls: the corporation has taken City Hall, ringed its plaza with a live fence and floodlights, and is running them off the civic line itself. **Joule**, a new Electron, meets you outside the plaza and teaches the deliberate short.
- **The live fence:** from Harold's call until the short, the plaza's fence hums blue and sparks, the floodlights are on, and walking into it throws you back out (10 charge).
- **The short (the panel)**, at the fence's cabinet outside the plaza's front. The panel shows the supply (240 V and its source's resistance), the civic breaker's and the fence breaker's trip ratings, and the fence's cable as six points with each length's ohms. Pick a point to read the total resistance to it; then short it. Amps are the volts over that resistance, and a short trips every breaker it beats:
  - **the right point:** only the fence's breaker trips. The fence and the floodlights die, City Hall stays lit, and you breach the gate in the dark and move first;
  - **too near the supply:** the civic breaker trips too. City Hall goes dark and the fight starts at once with the guards moving first;
  - **too far along:** nothing trips; the bar glows red and you try again.
  Each seed has one right point, never the first or the last.
- **The plaza fight**, the largest yet: three guards, two drones and the jammer, among City Hall (full cover), the fountain, planters, benches and the operator's barriers (half cover). Knocked out, you wake at Joule's door. The win is the job: the civic feeder is locked in, so all five are, the lease ends (its countdown leaves the HUD), and the rank is **ARC**.
- **The ceremony:** Harold, Farad, Ohm, Henry and Joule wait on City Hall's steps. Each Electron says a line, and Harold offers three callsigns drawn from the seed (out of Volt, Ampere, Tesla, Weber, Hertz, Siemens, Gauss and Kelvin). The one you pick goes into the save, the journal's new line (ELECTRON · callsign · RANK ARC) and the closing toast. The story then stops at `short-done`, an open stub.
- **Also:**
  - Henry was drawn in Harold's clothes (no look of his own since v22.0); he and Joule now have their own.
  - A dialogue's choices can be filled from the game (the callsigns).
  - A scene can show several people at once.
- **Checked:**
  - All tests pass; lint is clean.
  - New `short.test.mjs` (4 tests):
    - the plaza for both test seeds, the same each time;
    - the short over 60 seeds: one right point, civic before it, nothing after, no point on a breaker's edge, bad answers refused;
    - the full lesson 5 run: Harold's call; Joule; the fence throwing you out; a short too far along; the right short; the breach; the win; every feeder locked and the lease gone; the whole Society on the steps; a callsign picked, saved and checked on loading;
    - the civic breaker tripped: City Hall dark, the guards first; knocked out, you wake at Joule's door; then the win brings City Hall back.
  - Over 16 seeds every spawn town has the plaza, with no added part in a building and every post on the fight's grid. Over 400 seeds every short puzzle has its answer, spread evenly over points 2 to 5.
  - A headless page on this machine's Intel GPU, 19 checks, all passed. It ran Joule at the fence, the fence throwing you out, the panel worked by clicks (a short too far along, then the right one), the breach and the win, the five on the steps, a callsign picked from the dialogue's buttons, and the journal's line.
  - I looked at screenshots of the live fence, the dead fence, the panel, the steps and the callsign choice.
- **Not checked:**
  - The plaza fight's balance (no win-rate sweep; in the browser run the opponents were brought next to the player to finish it quickly).
  - Lesson 5 on your RTX 3080 Ti, on a phone or with a real gamepad.
  - The ceremony's framing on every seed: on the test seed a plaza tree stands between the steps and the camera.
- **Caveats:**
  - Online play still never starts a fight. Online, a short that trips the civic breaker only says so, and lesson 5 stops at the gate.
  - The Electrons on the steps don't walk away: they go when Harold does.

## v22.2 — Lesson 4, *Induction*

Protocol 48 (the coil's action, the fight's coils, and the jammed and stunned flags travel with the fight); generator 35 is unchanged: the plant and its transformer bay are worked out from the spawn town's own plant lot. Builds on v22.1. The design is in `docs/COMBAT-DESIGN.md`, "Lesson 4" (decided 2026-12-19).

- **The story goes on.** After lesson 3, Harold calls: the plant's big transformer is failing, the whole industrial line hangs off it on borrowed current, and the corporation has put a new kind of drone on it. **Farad meets you at the plant gate**, teaches induction, and warns you about the jammer.
- **The plant** is the spawn town's own plant lot, fought among its own buildings (full cover), pipe-rack posts and barrels (half cover), with a transformer bay and a few barriers added on open ground. The grid starts at the gate. The same rules as lesson 3: walk in and they see you, breach at the gate and you move first. Knocked out, you wake at Farad's door.
- **The jammer drone:** within 3 squares of it, your arc caster won't fire. Its field shows on the grid in magenta, the HUD says JAMMED, and a jammed shot is refused with the reason, costing nothing. It flies in close to keep you in its field. Answer it with the baton, or short it with the Pulse.
- **The tap changer**, the lesson's panel: the transformer's primary is live (its volts and turns shown, *do not touch*), and three plant loads each need a voltage on their own secondary winding. Each winding gives the primary's volts per turn times its turns. Set each winding's tap with the core open, then close the core, and the meters read. Touching the primary, or changing a tap with the core closed, is an ARC FLASH that resets the panel. Each seed has one answer.
- **Reward:** the industrial feeder is locked in (live after the lease), the rank **CURRENT**, and the **induction coil**: a trap set on an open square in sight within 4 (one action, 20 charge, one at a time). The first opponent to step on it stops there and loses its next turn. Opponents never know where it is. Key 4, the pad's X (next tool) or the COIL button on touch.
- **Also:** the fight code now serves any site (`FIGHT_SITES` in sim.js), and the USE prompt names the panel (the switchgear, the tap changer). The story now stops at `induction-done`, an open stub, with civic the one feeder left.
- **Checked:**
  - All tests pass; lint is clean.
  - New `induction.test.mjs` (4): the plant for both test seeds, the same each time, with Farad outside the gate and nothing new in a building; the tap puzzle over 8 seeds (its answer, one answer only, the core rule, bad answers refused); a full run of lesson 4, from Harold's call through Farad at the gate, the breach, a jammed shot refused, the win and the panel to industrial locked in, CURRENT and the coil; knocked out at the plant, you wake at Farad's door, and the coil goes into the fight.
  - Two new combat tests: the jammer (the field, a refused shot, the Pulse shorts it, it closes in) and the coil (where it may go, one at a time, catching a guard, the lost turn, opponents not knowing).
  - Over 16 seeds every spawn town has a plant with its bay, and no added part stands in a building.
  - A headless page on this machine's Intel GPU, 16 checks, all passed: the plant gate, the breach, the jammer in the fight, the coil by key 4 and a mouse click, JAMMED in the HUD and a refused shot, the win, and the tap changer worked by clicks (both arc flashes, the taps, closing the core) through to CURRENT.
- **Not checked:**
  - The fight's balance with the jammer. The rules are tested, but I didn't run a win-rate sweep for the plant the way I did for lesson 3.
  - The plant fight on your RTX 3080 Ti.
  - Lesson 4 on a phone, and with a real gamepad.
- **Caveats:** online play still never starts a fight, so lesson 4, like lesson 3, stops at the gate online. The plant's chain fence counts as half cover where it crosses the grid.

## v22.1 — No browser bar on a phone

Client only: protocol 47 and generator 35 are unchanged. Builds on v22.0. On a phone the browser's address bar and buttons took a slice of the screen; now the game can fill it (`docs/MOBILE-DESIGN.md`, "The browser's bars").

- **Android and iPad:** tapping PLAY SOLO or PLAY ONLINE puts the game in fullscreen. Leaving the app drops fullscreen (the browser's rule), so **FULLSCREEN** is now the first button in the drawer to get back in (and out).
- **iPhone:** Apple lets no page hide Safari's bars (every iPhone browser is Safari underneath), but a game added to the home screen opens with none. The start screen says so once: *Share → Add to Home Screen*, then play from the icon; GOT IT puts the tip away. That copy keeps its own saves, apart from the browser's.
- **Add to Home Screen** works on both: a web app manifest (`display: fullscreen`), Apple's web-app tags with a see-through status bar (the HUD already keeps clear of the notch), and icons of the game's ◆ mark (180, 192, 512 and a maskable 512), drawn by the new `dev-tools/make-icons.mjs`. On Android, Chrome may also offer to install it.
- **Also:** PLAY on a phone no longer asks for pointer lock; there's no mouse to lock.
- **Checked:**
  - All tests pass; lint is clean.
  - Two new tests in `touch.test.mjs`. One covers the plan by device: Android and iPad, an iPhone in Safari, either from the home screen, and a browser without fullscreen; plus what a device reports (Safari's prefixed names, fullscreen switched off, both display modes). The other covers the wiring, the manifest and every icon (a PNG of the size it claims), and nginx's manifest type.
  - A headless phone page, 16 checks, all passed. On Android, PLAY goes fullscreen and the drawer button comes back in after leaving and goes out again. On an iPhone (no fullscreen API), the tip shows, GOT IT keeps it away after a reload, and PLAY starts. From either home screen, no tip, no button, and no fullscreen request. On a desktop, none of it.
  - The dev server serves the manifest as `application/manifest+json`.
- **Not checked:**
  - A real phone, which is the only true test of whether the bars go. Headless Chrome grants fullscreen without bars to hide.
  - Safari itself: the iPhone was imitated by removing the fullscreen API, and the home-screen launch by faking the display mode.
  - The nginx change in a built image (no Docker or nginx on this machine).
- **Caveats:** a home-screen copy on an iPhone starts with fresh saves. The tip shows once per browser.

## v22.0 — Turn-based combat; lesson 3, *Load*

Protocol 47 (a fight's state travels in the status, and the client sends its moves as a `combat` action); generator 35 is unchanged: the substation's yard and Henry's house are worked out from the spawn town's existing lots and houses. Builds on v21.35. The design is in `docs/COMBAT-DESIGN.md` (decided 2026-12-19). Fights are solo only for now; online, the server never starts one.

- **Lesson 3, *Load*.** After lesson 2 Harold calls: the Society needs the transit feeder, and the regional substation at the edge of town is guarded. Henry, a new Electron, meets you at his door, hands you an **arc caster** and an **insulated baton**, and explains charge. At the substation's gate, **E breaches** the fence and you move first; walk in without breaching and the guards see you and move first. Win, then work the control hut's switchgear: a new panel where you divert the export line's load onto the two transformers. That locks the transit feeder live, gives you the rank **SPARK** and the **Pulse** (a burst that shorts drones). The story then stops at `load-done`, an open stub.
- **The fight.** When it starts, the world holds still where it is (traffic, people and the clock, all verified) and the yard becomes a grid of 1.5 m squares. Turns go by **initiative**: each round everyone rolls, and fighters act from highest to lowest, sides mixed (a breach gives you +6 in round 1; an ambush gives them +3). On a turn a fighter has **2 action points**: move up to 6 squares for one, strike for one, or set **overwatch** for both (fire at the first opponent who moves in sight). **Cover** comes from what you stand beside: barriers, drums and the fence are half cover (−20%), transformers and the hut are full cover (−40%), and you lean out round a corner. A hit chance shows before you commit. Your chance falls 3% a square past four. Fights are **non-lethal**: guards are stunned and drones shorted; lose and you wake at Henry's door 10% lighter, with your charge topped up. From the grid's edge you can **slip away**.
- **The opponents** are the grid operator's security: **guards** (a stun rifle and a stick) and **drones** (which fly over low cover, never get cover themselves, and zap at short range). They know only what any of them has seen, and share it; they never use your true position when they've lost you.
- **Charge.** The arc caster costs 10 a shot and the Pulse 35; the baton is free. Charge refills beside any **lit street lamp** (while any feeder is live): about 25 a second.
- **The view.** A raised, tilted view, as indoors. Everything taller than **3 m** fades out by dithering up to **6 m**, and cut buildings get a dark cap. **Fog of war** comes from what you can see: squares in sight are clear, squares seen before are dim (with any opponents there hidden), and the rest is black. The view turns in quarter steps. Your reach shows blue for one action and amber for two, with the path to the cursor, the cover beside it, and each fighter's health pips.
- **Controls.** Mouse: point at a square or an opponent and click. Keys: WASD or the arrows move the cursor, Enter or F acts, 1–3 pick a tool (R the next), Tab the next target, O overwatch, Space end turn, X slip away, Q/E turn the view, C back to you. Pad: the left stick moves the cursor, A acts, X picks the next tool, Y ends the turn, D-pad ↑ overwatch, ↓ slip away, ← → targets, LB/RB turn the view, B back to you. Touch: tap a square, tap it again to go; buttons for the tools, GO, OVERWATCH, END TURN, NEXT TARGET, turning the view and SLIP AWAY (on the edge only).
- **The rules live in `packages/shared/src/combat.js`**: pure and deterministic, from the fight's own seed. The sim runs them, and the client only shows what the sim sends (opponents in sight, the fog strings and a filtered log). The yard is `raidSite` in lessons.js, and the client draws it from the same parts. The view's cut and fog are in the shared pixel shader (`uCut`, `uFogM`), and the controls are in `apps/client/src/combat-ui.js`.
- **Checked:** all tests pass; lint is clean. New tests:
  - `combat.test.mjs` (9): the grid, sight and leaning, cover and chances, movement, initiative, replay determinism, opponents acting only on what they've seen, overwatch and the Pulse, charge, slipping away and the end of a fight.
  - `raid.test.mjs` (6): the sites, the yard's solidity and the hut panel. A full run of lesson 3, from the call through Henry, the breach, the frozen world, the win and the panel to transit locked and SPARK. Being spotted, never at the gate, knocked out, slipping away, and only visible opponents sent, with no `plot`. Charge at lamps, and an old save without a kit.
  - `combat-ui.test.mjs` (5): every fight action is reachable from the keys, the pad and touch; the view's turning and the cursor; the screen-to-ground pick against the renderer's projection; the fog; the wiring.
  - A headless page on this machine's Intel GPU ran a whole fight, 23 checks, all passed: no fight before the breach, E at the gate, the HUD, you first, the order chips, the black fog outside the grid, Tab to a target, tools, Q turning the view, a mouse hover and click walking you there, a strike, their turns coming back to you, the clock standing still, the pad (LB, stick, X, Y, its hints), the win, and the hut's panel.
  - Balance: in 300 scripted fights against 2 guards and 2 drones, a simple bot wins about 70% after a breach and about 50% when ambushed.
- **Fixed on the way:** letting go of the mouse at a fight's start counted as Escape and paused the game. The camera followed the mouse's cursor, so the square under the pointer slid away. The old 'held still' check in the test read positions the catalog never had; it now compares the live vehicles.
- **Not checked:** a fight on the RTX 3080 Ti, so the cut and fog's GPU cost there is unknown; on this machine's HD 4600 the page ran, but frame times weren't measured. A real phone or touch screen (the touch flow is checked in Node and the page wiring only). The Pulse in a page: it comes after lesson 3, and the sim tests cover it. Losing or slipping away in a page (the sim tests cover both). The balance with a human player.
- **Caveats:** the yard is a vacant lot of 20 to 46 m. In a lot with a fence of its own, that fence and its gate are the yard's (the gate faces the street). Everything outside the grid is black in a fight. Online play never starts a fight and the server ignores `combat`, so online, lesson 3 stops at the substation's gate (the story is solo first).

## v21.35 — A phone HUD that gets out of the way

Client-side only: protocol 46 and generator 35 are unchanged. Builds on v21.34. On a phone the HUD covered half the screen and a controller left every touch control up; now the picture comes first (`docs/MOBILE-DESIGN.md`, decided 2026-12-19).

- **The phone layout is chosen by the device**, not the screen's width: any touch device gets it (`body.mobile`). Before, a phone held sideways (844 px wide) got the desktop panels. Measured in a headless phone page, the HUD now covers **20%** of a 844×390 landscape screen (was 54%) and **16%** of a 390×844 portrait one (was 42%).
- **What stays on screen:** a slim status line (clock, power or the lease, cash), the objective on one line (tap it to read it whole), the radar without its captions, the speed under it in a vehicle, the pause button, the stick, and only the buttons that apply. Notched screens keep clear of the notch and home bar.
- **The drawer:** a handle on the left edge; drag it out or tap it. It holds the status card (town, district, weather, power), the vehicle and radio card (station, back, next, mute, volume, with thumb-sized buttons), big buttons for JOURNAL, MAP, CAMERA, PING, TOW, SKIP HOUR, CHAT and PAUSE, the six emotes, and the chat. A tap outside or a swipe back shuts it. The game keeps running while it is out.
- **Buttons follow what you are doing:** on foot or indoors, USE (lit, with what it would do: ENTER SPORTS COUPE, GO INSIDE…); in a car USE, HANDBRAKE, HORN; in a plane USE (hold to bail out), CLIMB, DIVE, AIR BRAKE; in a helicopter USE, CLIMB, DESCEND. Descending had no touch button before.
- **Run** by pushing the stick to its rim (it glows); touch had no run before.
- **Indoors** a pinch zooms the view.
- **The big map** takes a finger: drag to pan, pinch to zoom, tap a place, hold for a pin and a route. In portrait the list is a sheet along the bottom.
- **Panels at phone size:** the dialogue goes full width with 44 px choices; the consoles and the journal fit the screen; the pause screen drops the keyboard's help (with a controller it shows only the controller's rows).
- **A controller on a phone or tablet** hides the stick and buttons; a touch brings them back. The drawer's handle stays.
- **The phone's rules live in `apps/client/src/touch.js`** (the button sets, the context, the drawer's actions, the USE caption, the stick's run point); game.js builds them.
- **Checked:** all tests pass; lint is clean. New `touch.test.mjs`: everything the old eight buttons did is still reachable; the sets by context (and the new climb, dive and run); the USE caption; the layout by device; a controller hides the touch controls; the drawer and map touch wiring. A headless phone page with touch events, in landscape and portrait, 16 checks each, all passed: the drawer by drag and by tap, the radio from it, a tap outside shuts it, JOURNAL from it; the stick walks at half and runs at the rim (28 and 107 units/s); the buttons on foot and in a car, the speed under the radar, HANDBRAKE stops the car; the map pans, pinch-zooms (6×) and drops a pin on a long press; a pad hides the controls and a touch restores them; dialogue choices are 44 px; the II button pauses.
- **Not checked:** a real phone (the sandbox has none): how the drawer's drag, the stick's rim and the pinch feel, real safe-area insets, iOS Safari. A plane or helicopter on touch in a page (no aircraft streamed in near the test spot; the sets are tested in Node). Indoors pinch in a page.
- **Caveats:** a touch-screen laptop also gets the phone layout. The objective is cut to one line; tap it for the rest. In landscape the drawer scrolls to reach the emotes and chat.

## v21.34 — The controller does everything

Client-side only: protocol 46 and generator 35 are unchanged. Builds on v21.33. You played on an Xbox controller and kept needing the keyboard; now every function has a button, laid out as GTA V's default controls wherever the game has the same function (`docs/GAMEPAD-DESIGN.md`, decided 2026-12-19). Only typed text (chat messages, the seed box) still needs a keyboard.

- **On foot:** left stick walks, right stick looks, hold A to run, Y enters a vehicle, uses or talks, RB pings.
- **In a car:** RT/LT gas and brake (reverse), RB handbrake, X brakes without reversing, L3 horn, hold R3 to look behind, Y gets out.
- **In the air:** planes and jets: RT/LT the throttle lever, left stick turns, pull it back to climb and push to dive, LB/RB turn too, B air brake, hold Y to bail out. Helicopters: RT/LT climb and descend, the stick flies and turns. Before, climb was B and descend LB.
- **Everywhere in play:** D-pad up is the phone (the journal), D-pad left and right step the radio back and forward, View changes the camera, Menu pauses.
- **The phone's QUICK page** (journal ▸ QUICK, or LB/RB in the journal): the keyboard's one-key actions that have no button of their own: tow, skip the hour, ping, the three radio presets, mute, ground textures, fullscreen, frame timings and the six emotes. Keyboard players see it too.
- **Panels:** the D-pad or left stick moves, A picks, B goes back. Dialogue choices light up and A picks one (before, only the number keys could). The relay and lesson consoles move with the D-pad and act on A; before, A closed them and the D-pad called a tow. The pause and start screens light their buttons in turn and A presses one; on the start screen Menu starts, X rolls a random city and Y today's.
- **The big map** opens from the pause screen's new MAP button (as GTA's does): the left stick pans under a crosshair, RT/LT zoom, A routes to the place under the crosshair (or drops a pin there), Y clears the route, D-pad up and down step through the list, B closes.
- **Indoors** the right stick zooms the view, as the mouse wheel does.
- **Prompts follow the device you last used:** with the pad, the dialogue's footer, the corner hints, the chat and map hints and the game's own messages ("press E", "press C") name the pad's buttons.
- **Fixed on the way:** offline, the pause screen stopped the frame loop before the pad was read, so the pad could not resume or press anything there. The browser's refusal of fullscreen (it does not count a pad button as a user's gesture) now says so instead of doing nothing.
- **The layout lives in `apps/client/src/gamepad.js`** (no DOM: the buttons per context, the drive command, new presses, the stick's repeat in panels, the QUICK page and the prompts); game.js does the actions.
- **Checked:** all tests pass; lint is clean. New `gamepad.test.mjs`: every key `pressKey` handles has a route from the pad (a play button, the QUICK page, or the pause screen's MAP) and each route exists; the play buttons; the drive command for foot, car, plane and helicopter; new presses and the stick's repeat; the panels' wiring; the prompts. A headless page played with a fake Xbox pad and no keyboard, 21 checks, all passed: start, Farad's conversation with a choice picked by D-pad and A, walking and running, the phone and a QUICK action, pause to MAP, panning, zooming, routing and clearing on the map, changing a pause setting, resuming, the continuity cabinet (open, probe, close), and a car (in, drive, handbrake, out).
- **Not checked:** a real controller (this machine has none), how the stick's sensitivities feel, aircraft flown from the pad in a page (the drive command is tested in Node), a PlayStation pad, the touch controls with a pad connected.
- **Caveats:** labels are Xbox letters on any pad. FULLSCREEN from the pad is likely refused by the browser (F or the browser's own key works). COPY SHARE LINK from the pad may be refused the same way. Typed chat needs a keyboard; the emotes are on the QUICK page.

## v21.33 — Lessons 1 and 2: Continuity and Resistance

Protocol 46 and generator 35 are unchanged: the lesson sites are worked out from the spawn town's existing lots, houses, shops and roads, and the panels' answers travel in the relay console's message. The missions and scenes live in the shared simulation, so the client and the server change together. Builds on v21.32. The story's first lessons, as designed in `docs/LESSONS-DESIGN.md` (decided 2026-12-18).

- **The chain:** Harold's scene now ends with an address. At it, an Electron called **Farad** waits by her door and gives lesson 1, *Continuity*: go to the town's substation, follow the residential feeder's buried cable from the fence along the streets (orange-topped marker posts every 30 m, and a CABLE meter on the objective line that rises, with a ticking hum, as you stay over it) to a green street cabinet among the houses, and find the open link with a continuity tester. Harold then calls on the commlink (no one walks up; it waits until you are on foot or stopped) with a second address, where **Ohm** gives lesson 2, *Resistance*: at the commercial cabinet outside his shop, move six shops' loads between three breakers until none is over its rating. Lessons end on an open stub (`lessons-done`) until v22.0.
- **Feeders locked in:** each lesson locks a feeder (`locked` in the campaign; older saves load with none): when the lease runs out a locked feeder stays live. Lesson 1 locks the residential feeder, lesson 2 the commercial one (the fuel pumps). Finishing lesson 2 makes you an Electron of rank STATIC.
- **The places** (`packages/shared/src/lessons.js`, `lessonSites`): worked out once from the spawn town and the seed, like the relay office: the substation is the plainest lot 22 to 70 m across nearest the relay (preferring an empty vacant lot), drawn as a substation (chain-link fence with warning signs, two transformers, a gantry, a control hut); Farad's house is 100 to 600 m from it; the residential cabinet stands by a house 400 to 800 m away, and the cable follows the road route between them (`findRoute`); Ohm's shop is a shop, store or diner in town, with the commercial cabinet on the pavement outside. An address is a number from the place along the road and the street's name.
- **The panels:** Continuity shows 8 terminals and the 7 links between them, which all look alike; click two terminals to test (a beep means every link between them is whole; the last six tests are listed), then click the link to replace. Resistance shows each breaker's load against its rating (amps = 240 V over the load's resistance) and a row per shop; the panel is built from an answer, so it always has one, and starts wired to trip. Keys work too (arrows, Space, 1 to 3). The sim checks every answer, and only at the cabinet.
- **Scenes:** Harold's body is now the scene's actor, which can also be an Electron waiting at a door (`wait` mode: shown within 150 m, the conversation starts on foot within 9 m; traffic stops and the scene camera frames you only while they talk). A conversation can come over the commlink (`radio: true`). A line can name an address as `{farad}` or `{ohm}`, filled in by the sim.
- **Street names moved** from game.js to the shared `lessons.js` (unchanged: the dialogue needs the same names on the server); the client imports them.
- **Fixed on the way:** the console overlay never took mouse clicks (it sits in the HUD layer, which ignores the pointer), so the relay console only worked from the keyboard; it now takes clicks.
- **Checked:** all tests pass; lint is clean. New: `lessons.test.mjs` (every site is found for two seeds, differs between them and is the same after more of the world streams in; the cable runs from the gate to the cabinet with its markers beside it; the tester's beeps and the answer; every load panel has an answer and starts tripped; a locked feeder survives the lease and old saves load; Harold's address is filled in; both lessons played through the sim: Farad waits then talks, the gate, the meter, the cabinet refuses a wrong link and an answer from down the street, Harold's call after 25 s, Ohm, the load panel, rank and both feeders live after the lease). The dialogue test accepts the new speakers. A headless page played both lessons through, with views of each site by day and night.
- **Not checked:** how the lessons feel in play, the panels on a touch screen, other seeds in a browser (the sites test covers two in Node), multiplayer.
- **Caveats:** the substation, cabinets and markers are drawn each frame and are not solid; a cabinet can stand next to a bus stop or other pavement furniture. The sites need the spawn town loaded (it always is first). The marker posts stand on the right of the route, which on a two-way street can be the far pavement.

## v21.32 — Harold's scene, tightened

Protocol 46 and generator 35 are unchanged; the scene and the clock live in the shared simulation, so the client and the server change together. Builds on v21.31. Four fixes you asked for after playing the Harold scene.

- **The lights come on with the pause.** The power-on was tied to the radio's line ("Copy, Harold. Throwing it."), so the surge and the light wave started while that line was on screen and the 7.5 s pause came only after you clicked past it. It now fires as the pause begins (`n8b` in dialogue.js): you click past the radio, the text clears, and the wave crosses the city.
- **A scene camera.** While Harold runs up and talks you stand still (movement is blocked, as in a menu) and the camera pulls back to about 17 m on the side away from him, turned to whichever side is clear of buildings, looking just past you toward him, so you see him come; once he is talking it closes to 10 m for the two of you. It eases in and out and hands back to your own camera when he leaves. The sim now sends his mode with his position (`m`: run, talk, leave).
- **Traffic waits.** While Harold is on the street, every traffic car within 60 m of the conversation brakes to a stop and waits (no horn, no turning round) until he leaves. Before, cars stopped only for something in their lane and could run into you or him.
- **The blackout is night.** Every game started at 14:32 and a day lasts about 32 minutes of play, so the scene was in daylight unless you took ten minutes in the office. The clock now starts at 21:30 and stands still until the Society's power-on (the T key says the night holds); after it, the clock runs as before. A save whose lights were already thrown starts at 21:30 and runs. Holding the night is a first step toward the story explaining it, which waits for later.
- **Checked:** all tests pass; lint is clean. `scene.test.mjs` now holds the surge back on the radio line and fires it on the pause, checks the night start and that the clock stands until the power-on and runs after, and Harold's mode; `engine.test.mjs`: the hour vote is refused while the night holds and works after; new `scene-camera.test.mjs` (the input block, the camera's pose and order, the traffic halt and the clock hold in the code). Played headless with the GPU: Harold ran up from 62 m and stopped at 6.7 m, the camera stood 16 to 17 m out during his run and 10 m while talking, both traffic cars within 60 m stopped (one had been doing 13 m/s) and stayed stopped, the clock read 21:30 until the pause and moved after it.
- **Not checked:** how the camera feels in play (two headless views, at night); the scene in multiplayer.
- **Caveats:** in multiplayer the night holds for the whole room until someone's Society scene throws the switch (the campaign is the room's). Cars already in the middle of a junction stop where they are. The scene camera ignores the mouse.

## v21.31 — Light per pixel on the world

Client only: the protocol (46) and the world (generator 35) are unchanged. Builds on v21.30. Step 10 of `docs/RENDERER-DESIGN.md`, the last open row of `docs/DETAIL-PLAN.md` (decided 2026-12-18: round things and hills smoothed, flat shapes kept crisp, far ground unchanged; what is drawn every frame lit per pixel too). Every detail row is now built; the story comes next.

- **What you see:** round things are lit per pixel from their own surface, as cars and people are: lamp posts, signal poles, pipes, bins, barrels and anything else drawn as a cylinder of 6 sides or more show a smooth roll of light instead of flat stripes, bushes and domes shade round, and hillsides lose their triangle edges. Walls, roofs, roads, kerbs and boxes keep one direction per face and look as before. The change is slight by design. Sheet: `/home/user/v21.31-pixel-light.png` (off left, on right).
- **How it works:** a polygon's corners can carry their own direction (`p.N`): `prismW` the radial direction tilted by its taper (caps stay flat), `ellipsoidW` the true direction of the squashed surface, terrain corners the slope between the grid corners round them (`terrainN`), so the cells that share a corner agree. Kept meshes store it in the normal they already had, marked smooth (`w` = -1), so no memory is added; the per-frame vertex grows from 36 to 40 bytes for the same normal, and the clipper carries it across a cut. The pixel shader builds the light and surface detail on that direction (`Ns`) and keeps the true flat face (`Nf`) for the shadow map. The far, tree and model programs are unchanged.
- **Switch:** `__pm.pixelLight` (off: smooth surfaces lit by their face, as before).
- **Measured once,** GPU (Intel HD 4600, 1600×900, clock pinned at 1000 MHz, on and off alternated 4 times): the start 132.8 → 131.5 ms, downtown 130.8 → 131.4 ms, moving 115.0 → 113.5 ms, all within noise. CPU (`dev-tools/perf.mjs`, i5-4590, against v21.30 measured the same hour): typical frame standing 16.5 → 16.3 ms, driving 16.7 → 16.7 ms; slowest 5% driving 43.6 → 45.3 ms; the single worst frame was higher in this run (544 against 380 ms driving). The first build was slower driving (typical frame 18.0 ms): it made a small function and an array for every corner of every round thing each frame, worked out directions for faces it then skipped, and looked up terrain heights no other cell used; fixed before release.
- **Checked:** all tests pass; lint is clean. New: `pixel-light.test.mjs` (a smooth corner packs its own direction with `w` -1, a flat polygon its face, an unshaded one is left alone; which shapes carry directions; the shaders light a smooth corner per pixel and keep the true face for the shadow map). In the same page and frame, off against on: 0.06 to 0.4% of pixels change by more than 2 of 255, at most 29 (a lamp post's lit edge). Camera shots, off against on: 6 of 56 over 0.1%, every one also differing between earlier runs of the same build (trees still loading, a shadow's timing); run to run they now vary 0.2 to 0.7%, more than this change, so they could not judge it.
- **Not checked:** your F3 on the RTX 3080 Ti; how it looks to you in play (the sheet is two views); a tank farm (none near the start).
- **Caveats:** roads lying on a hill are still lit by their own flat face, so where grass meets a road on a slope the two can differ a little more than before. Thin 4-sided prisms (wires, braces) stay flat.

## v21.30 — Knocked signals fall as they stood

Client only: the protocol (46) and the world (generator 35) are unchanged. Builds on v21.29. A fix reported after the bigger signals came in (v18.1).

- **The bug:** a knocked traffic signal was drawn by `drawProp`'s own `signal` shape, the 4 m post with two heads, whatever the city's mount. Hitting a mast-arm pole or a span-wire city's pole swapped it for the small post as it fell.
- **Now:** a knocked signal is drawn as `drawSignal` draws it standing: the city's pole (5.2 m and thicker for mast arms and span wires, its colour), the two heads on it facing their roads, and for a mast arm the arm, its brace, the name blade and the two hanging heads, all dark. The arm's geometry comes from one place, `signalMast`, which the standing signal (`signalOverhead`) now uses too, so the two can't drift apart again. A span pole falls without its wire (the hub and the other poles stay).
- **The fall:** a pole falls away from what hit it, so its arm could end up pointing straight up. A mast pole now turns on its own axis as it falls (to the nearer side, eased over the fall) so the arm lands flat beside it. `subFrame` (a turned frame inside a vehicle frame) does the turning for the arm and each head.
- **Checked:** all tests pass; lint is clean. A mast-arm signal knocked in a headless page with the GPU, photographed mid-fall and lying down; the same pole set to span and to post (the nearest town has only mast arms, so the other two styles were set by hand in the page). Camera shots against v21.29 (standing signals, after `signalOverhead` moved its arm into `signalMast`): 4 of 56 over 0.1% (13-3-eye 1.04%, 13-6-eye 0.18%, 13-5-eye 0.13%, 13-3-chase 0.12%), every difference in trees still loading as stand-ins in one run (the known timing effect), none at a signal.
- **Not checked:** a span-wire city's own signal knocked in play; multiplayer (a knock from the server takes the same drawing).
- **Caveats:** the street-name words are not drawn on a fallen blade, and the heads on the pole can sink into the ground once it lies down, as the old post's did.

## v21.29 — Street furniture kept on the graphics card

Client only: the protocol (46) and the world (generator 35) are unchanged; no new files. Builds on v21.28. Step 9 of `docs/RENDERER-DESIGN.md` (decided 2026-12-18: lots' ground in this release; knocked props hidden in the kept copy and drawn the old way). From this release the engine work comes first and the story last (`docs/DETAIL-PLAN.md`).

- **Kept, not rebuilt every frame:** street props (benches, bins, hydrants, news boxes…), lamp posts, traffic signals' poles, mast arms and span wires, the ground of lots (car parks and their bays, plazas, fields with their rows and bales, gardens, courts, pitches), fences, lot furniture and wrecks are recorded once per 140 m square and kept on the graphics card, as buildings are since v21.6. The picture is the same.
- **One change you may see:** a lamp head above the top of the screen now casts its shadow (before, polygons off the screen never reached the shadow map).
- **What stays as it was:** something you knock over, and any lot with a fence segment down, is hidden in the kept copy and drawn the old way, tumbling and lying where it fell (up to 32 nearest at once; past that their square is drawn the old way). Signal lamps, street names, utility-pole wires, canopies, entrances, road signs and ramps are still drawn each frame (they change, face the camera, or cost under 0.15 ms together).
- **How it works:** the drawers change detail with distance (a lamp post's arm within 90 m, a fence's boards within 45 m, a car park's bays within 110 m), so each object is recorded at a distance inside every step its drawer distinguishes, by day and lit, and a polygon the same in neighbouring steps is kept once with the range it shows over. A new program (`MESH_PROP`) shows each polygon over its range, fades lamps out as before, and hides what is drawn the old way. A square's near part (within 300 m) is built when you come within 300 m of it; its far part (fields, big lots, lamp heads at night) out to the drawing distance. Building takes up to 2 ms a frame, nearest first (0.6 ms while nothing near waits). Lots' ground is drawn with the ground, not in the ground's own chunks as the design first said: its detail changes per lot, finer than their bands.
- **Switch:** `__pm.propMeshes` (off: everything the old way); `__pm.propGPU` (squares, parts built, waiting, MB, triangles, drawn, hidden).
- **Measured once,** CPU (`dev-tools/perf.mjs`, this machine's i5-4590, after the start's props are built): standing downtown the frame's drawing fell from 5.6 to 4.2 ms, the median frame 17.1 → 17.0 ms; driving through the metro the median 17.3 → 15.1 ms and the slowest 5% 43.7 → 40.0 ms (lots' ground 0.8 → 0.1 ms; lamps, street props and fences down 80 to 90%; building the kept copies costs about 0.8 ms a frame while driving). GPU (Intel HD 4600, 1600×900, clock pinned at 1000 MHz, on and off alternated 4 times): the start 136.1 → 132.3 ms, downtown 130.1 → 130.1 ms, moving 113.3 → 111.3 ms. Memory: about 8 MB of kept copies at the start.
- **The first try was slower** and was changed before release: every square kept whole out to the drawing distance (a field reaches 880 m) cost about 20 MB for the first 34 squares and recording all the time (the median frame standing went to 18.6 ms).
- **Checked:** all tests pass. New: `prop-meshes.test.mjs` (the steps, the merge of neighbouring steps, each vertex's range and tag in the packed mesh, the shader's range and hide tests, the drawers skipping what is kept, near and far parts meeting at 300 m). `mesh-audit.test.mjs` counts the true-depth pass's new triangle drop. Camera shots with the kept copy against the old way (both through the same `PM_SET` step): 1 of 56 over 0.1% (13-1-chase, 0.16%: the lamp-head shadow above). A knocked bin and a broken fence by eye: no standing double, 0.01% and 0.03% of pixels against the old way. `perf.mjs` now waits for the props around the start before it measures.
- **Not checked:** your F3 on the RTX 3080 Ti; multiplayer (knocks and breaks from the server take the same path as offline ones, but were not run).
- **Caveats:** lot furniture and wrecks still walk every lot each frame to find what to draw the old way (about 0.2 ms; left as is); the far parts out to the drawing distance take a while to build after a long jump (things show the old way until then).

## v21.28 — People

Client only: the protocol (46) and the world (generator 35) are unchanged; six model files are new. Builds on v21.27. Step 8 of `docs/RENDERER-DESIGN.md` (decided 2026-12-17: poses in code, varied clothes now, everyone in one release).

- **Everyone is a jointed body.** Pedestrians, the neighbourhood's people, Harold, drivers and passengers, the people indoors, other players and you are drawn from skinned model files: smooth limbs and body that bend at the elbows, knees and shoulders instead of meeting as prisms; hands with a thumb; faces with eyes, brows, a nose, lips and ears; per-pixel light, local lights at night and real shadows from the sun (they cast their own shape into the shadow map).
- **Varied clothes.** What a person wears comes from their seed: a fitted top (short or long sleeves), a hoodie or a long coat; trousers, a skirt or a dress, with tights or bare legs; hair cropped, short, long or tied back; two body shapes. In the rain a hoodie's hood goes up; others carry an umbrella as before. Drivers, passengers and people seated indoors now wear their own clothes (they all wore the player's jacket). Your own figure keeps its open jacket over a tee, jeans and boots.
- **The same movement.** Poses are worked out in code by the formulas the figures have used since v17.5 (walk to sprint, sitting, getting in and out of a car, knocked flat, panic, the trampoline), now in `people.js`, which both the models' bones and the old drawing use.
- **How it works:** a skeleton of 16 bones; each vertex follows up to four. Each frame a person's pose gives 16 bone matrices and 9 colours (skin, hair, top, sleeve, bottom, legs, shoes, coat, umbrella), and the person is four to six draws, one per part (body, legs, garment, skirt, hair, umbrella). About 3,000 triangles a person near, about 700 from 36 m (it also replaces the three boxes people were beyond 85 m). The files are generated by `dev-tools/make-people.mjs`; the old drawing stays as the fallback until they load.
- **Switches and tools:** `__pm.peopleModels` (off: the old figures), `__pm.people` (files, notes, how many drawn; F3 shows the count), `__pm.stagePeople` (people stood for review). `dev-tools/people-shots.mjs` shoots seven sheets (outfits, four turns, poses, faces, night, rain, far) with the models and with the old figures. `camera-shots.mjs` waits for the people's files and takes `PM_SET` to set switches.
- **Measured once** (Intel HD 4600, 1600×900, GPU clock pinned at 1000 MHz, noon, on and off alternated 4 times): the start, 9 or 10 people in view, 136.1 → 134.8 ms; downtown, one person in view, 130.1 → 129.5 ms; driving at 15 m/s 114.0 → 112.7 ms. No measurable cost (the models came out slightly faster, within the noise). A crowd was not timed.
- **Checked:** all tests pass. New: `people.test.mjs` (the files are what the generator writes; every vertex's weights add up to one on real bones; across 48 poses, both rigs, every bone lands on the joints the old drawing uses; a seated head is no taller than the figure the vehicle roofs were checked against; the skinned shadow program). `cars.test.mjs` and `doors.test.mjs` follow the move. Camera shots against v21.27 with the models off: the same picture (the three shots over 0.1% are trees still loading in the v21.27 run); with them on, 1 of 56 over 0.1% (the room, where the office workers changed): people are rarely in the fixed shots, so they were judged from the people sheets.
- **Not checked:** your F3 on the RTX 3080 Ti; a crowded street's frame time; multiplayer by eye (remote players use the player's figure).
- **Caveats:** a running person's legs can show through the front of a coat or a skirt; shoulders turn with the chest (there is no shoulder joint, as before); the far file is about twice the triangles first planned (700 against 300).

## v21.27 — Sun shadows; street lights further out

Client only: the protocol (46), the world (generator 35) and the model files are unchanged. Builds on v21.26. The second release of step 7 of `docs/RENDERER-DESIGN.md`.

- **Real shadows near you.** Within about 150 m ahead, shadows now come from a shadow map: a building's shadow has its true shape and lies across cars, people, walls and the building's own setbacks, not only on the ground; a car, a person, a lamp post or a sign casts its own outline; trees cast on walls. Beyond the map the flat shadows carry on as before, and they meet without a seam: inside the map a shadow darkens exactly as the flat ones always did (the same strength and colour, faded by the sun's height and cloud), on whatever faces the sun.
- **Fixed on the way:** flat building shadows sometimes lay as a slab in the middle of the road, not touching the building (seen in the noon street shots); inside the map they now meet their building.
- **Street lights further out.** Lamps and headlights light the street out to 120 m (was 80 m, the 64 nearest lights instead of 32), the painted pools under lamps carry on to 300 m and fade (they stopped dead at 110 m), and street props (benches, bins, signs, hydrants) are drawn to 120 m (was 76 m). The lit street and its furniture seemed to switch on close ahead when driving.
- **How it works:** a 2048 by 2048 depth map, 150 m square on the ground, centred 45 m ahead of the camera and snapped to its texels so edges don't crawl. Points are slid along the sun onto the ground plane (the flat shadows' own direction), so the map stays that square however low the sun. The shadow pass uses the picture's own vertex shaders, swapping only the projection, so the building meshes' hiding (deep windows, `OBJ_CUT`) is the same in both. Buildings (glass included: they are hollow behind it) and trees are kept in one map, drawn again when the camera has moved 5 m, the map 10 m or the sun a little, or a building mesh near it loads; vehicles and everything drawn each frame go on a copy every frame. Buildings out of view whose shadow reaches the map are drawn in the shadow pass only. None at night, indoors, or when cloud has taken the shadows.
- **Switches:** `__pm.sunShadows` (off: the old picture), `__pm.shadowMap` (each pixel's shadow alone: white lit, black full shadow), `__pm.shadowInfo`.
- **Measured once** (Intel HD 4600, 1600×900, GPU clock pinned at 1000 MHz, noon, on and off alternated 4 times): the start +7.9 ms (130 → 138 ms), downtown +6.0 ms (125 → 131 ms), driving at 15 m/s +4.4 ms (107 → 111 ms). The longer light reach was not timed.
- **Checked:** all tests pass (107 shared, 106 client, 6 server). New: `sun-shadows.test.mjs` (every casting vertex shader ends with the sun's projection after everything it decides, the look-up finds the place the pass drew to, the darkness and colour are the flat shadows', none at night or indoors, buildings out of view still cast, a mesh change redraws the kept part); `mesh-audit.test.mjs` counts the shadow pass's `OBJ_CUT`; `local-lights.test.mjs` checks the new reaches. Camera shots against v21.26: 23 of 56 over 0.1%, all looked at: 17 noon street shots (shadows from the map, at most 1.5%), the overhead and fog shots, and 4 night shots (light reach). Settled street shots at 1 pm and 5 pm with `__pm.sunShadows` off and on, and views at the airport, by buildings and from above, at 12:30 and 4 pm.
- **Not checked:** your F3 on the RTX 3080 Ti (the case `OBJ_CUT` was made for: the shadow pass drops the same triangles). Dawn and dusk, rain and fog by eye (cloud fades the map with the flat shadows, by the same number). Multiplayer (nothing in it changed).
- **Caveats:** something small just outside the view (a person, a sign, a near tree beside or behind you) casts nothing until it is in view, because those are only built when on screen; a building's shadow behind the camera is there. Right after a teleport a building out of view casts nothing until its mesh is built (a fraction of a second; when driving they are built well ahead). The night shots differ slightly from v21.26 (0.12 to 0.42% of pixels) from the longer light reach.

## v21.26 — Local lights; each town its own glow

Client only: the protocol (46), the world (generator 35) and the model files are unchanged. Builds on v21.25. The first release of step 7 of `docs/RENDERER-DESIGN.md`.

- **Lamps light the street, not only a painted disc.** A street lamp now lights the ground, walls, cars and people below it, in its own colour (orange sodium, white LED, warm LED). Its head faces down, so it lights the pavement and the shopfront under it and not the wall above it. A white car under a lamp is lit on top and dark underneath.
- **Headlights light what is in front.** A driven vehicle's headlights throw a cone that lights the road, a wall and the car ahead, out to about 35 m. In the blackout these are most of the light there is. A tow truck on a call lights its surroundings amber as its bar flashes.
- **Rooms are lit by their ceiling lamps.** Inside, the floor is brightest under each lamp and falls off toward the walls, from a dimmer base light; the painted pools are gone.
- **Ground pools:** the painted pools under lamps and in front of cars stay in the distance and fade out between 60 and 80 m, where the real light takes over. They now follow the grid: in the blackout, dead lamps no longer lay a pool on the street (they did before).
- **Each town its own glow.** The haze over a town at night was the same purple for every town. It is now the average light of that town's large buildings (towers and blocks of six floors or more), each counted by its lit windows, with the colour lifted so it still reads. Large towns mix cool towers with warm blocks, so most glows come out cream to amber; a few come out violet, magenta or cyan. The far worker works out the colour of every glowing town within 14 km; until a town's colour arrives it glows the old purple, then moves to its own over a few seconds. Inside a town the haze all round you is its colour.
- **How it works:** each frame the game lists the lit lamps, headlights and light bars within about 80 m and picks the 32 nearest (`local-lights.js`). A 20 by 20 grid of 8 m cells over the ground names, for each cell, up to 4 lights that reach it, so a pixel adds at most 4. The lights are added to the night light in the one shader everything near is drawn with, so bump, brick courses and wet roads catch them. No shadows from these lights (the sun shadow map is next, v21.27).
- **Switches:** `__pm.localLights` (off: the old picture), `__pm.lightGrid` (1: each cell's count of lights as red; 2: the added light alone; 3: everything sent but the shader skips it, for timing).
- **Measured** (Intel HD 4600, 1600×900, GPU clock pinned at 1000 MHz, on and off alternated 5 times, twice): night downtown (27 lights) +11.1 ms, night at the start (39 lights) +24.2 ms, the blackout behind the player's car (headlights, 3 lights) +10.5 ms, noon +0.1 ms (frames there are about 120 ms with a read-back each frame; a shorter run of the start view measured +17.4). By day nothing is listed and the cost is nil. Keeping the light list in a small float texture instead of a uniform array cut the cost by a third on this GPU; the per-frame uploads cost nothing measurable.
- **Checked:** all tests pass (107 shared, 101 client, 6 server). New: `local-lights.test.mjs` (the 32 nearest and each cell's 4, the same in any order; the shader adds them to the night light, near programs only; lamps and their pools follow the grid; rooms; a town's glow from its buildings). `far.test.mjs` checks that `lightToneOf`, moved to `far-data.js` for the far worker, keeps its results and that its copies of `hash3` and the shader's tones agree. 56 camera shots against v21.25: every daytime street shot within 0.1% of pixels; the 25 above are the night shots (intended), the interior, and the daytime fog shot (2.1%: in fog the lamps are lit and their light now tints the pavement under them, where a faint pool was before).
- **Not checked:** your F3 on the RTX 3080 Ti. Multiplayer (nothing in it changed).
- **Caveats:** the cost on the HD 4600 is more than the design hoped for (it runs on every covered pixel near a light, hidden ones included). Strengths are tuned by eye from a few views; lamps through a parked car still light the wall behind it (no shadows yet).

## v21.25 — A shop behind every door

The world changed (generator 35) and so did the protocol number (46, no new field): client and server must both be 21.25. Builds on v21.24. The last issue noted from play before step 7; the design and decisions are in `docs/RENDERER-DESIGN.md` ("v21.25").

- **A shop behind every door.** A row of shops drew up to eight doors a wall, and every one opened on the same inside; you came out at the middle of the wall, not where you went in, and the doors on a side street could not be used at all. Now each unit's door opens on its own shop, made from the door itself: the seed and the door's place in the world give its rooms, the unit's width its size, so any door in any town is the same every time on every machine, with nothing listed ahead. A unit is a small store with a till or a boutique, its shelves laid out for a 6 to 8 m front. You leave by the door you came in. Near the start of seed `harbor-falcon-42`: 177 rows, 846 shops, 256 of them on side streets.
- **One business, several doors.** A store, a mall or the city hall that draws several doors is one inside with a doorway for each, where the door is outside (front-wall doors along the front, side-wall ones along the sides): come in by one, leave by another. Two doors closer than a doorway share one; a doorway that would open on a sealed room (a bank's vault) or an inside wall moves along its wall to the nearest place it works. Near the start: 65 such buildings, 186 doors, 127 doorways.
- **Unchanged:** every building with one door has exactly the inside it had (835 near the start, the relay's office among them; a test compares every part).
- **Parked cars no longer overlap.** Where two rows of bays are parked back to back, pickups and vans (longer than the 5 m bay) reached into the bay behind; 13 pairs near the start. They now stand 0.45 m forward into the aisle.
- **Sidewalk joints along the edges.** The paving slabs were 2.4 m squares laid out from the road's centre line, so on most streets a joint ran along the 2.2 m walk somewhere across it, often near the middle. The slabs are now laid out from the kerb, one slab the walk's width: a joint along the kerb and one along the back edge, square 2.2 m slabs along the street, round the corners too (client only; the world is unchanged by it). Every daytime street shot changes on the walks (0.2% to 2.3% of pixels).
- **No kerb in a cul-de-sac's turning circle.** Where a street ended in a cul-de-sac, a curved kerb and a paved corner stuck out into the turning circle at the mouth, at every one. The road joints took the street meeting the ring's side, and the ring's two ends meeting each other, for a corner between two roads. Those joints are now an asphalt patch only.
- **Steps and porches are solid.** You walked through the steps up to a door and through a tower's glass porch. Now you walk up the steps (where they reach out further than the 0.8 m a person keeps from a wall: deep runs on slopes, a tower's), and a tower porch's glass, a bank's columns, a mall's canopy posts and a house porch's posts stop you; cars too. Through a porch's doors and between a bank's columns there is room for a person. A bank now always has an even number of columns, so its door is between two, not behind one (some banks lose or gain a column). The steps, the tower porch and the columns are drawn from the same numbers the physics uses (`entranceParts` in world.js). Near the start, every one of 899 drawn entrances to a building with an inside can be walked to from the street but 12 (10 of them sheds), whose door faces another building's wall about a metre away, as before.
- **Under the hood:** a building's doors are worked out from it (`doorsOf`, `doorAtPoint` in world.js); the client draws shopfront units from the same function (`shopUnits`), so a drawn door is always a way in. Which door a player is behind is worked out from where they are kept, as before sent in the snapshot, the same way on client and server.
- **Checked:** all tests pass (107 shared, 96 client, 6 server). New: `doors.test.mjs` (shared: every door's way in and out, units' insides from their doors and the same after a rebuilt world, single businesses' doorways all reachable, one-door insides unchanged, parked cars clear by the models' sizes) and `doors.test.mjs` (client: units drawn from world.js, every doorway drawn inside, the car sizes match the model files). 56 camera shots against v21.24: 52 within 0.1%; above it, fog and steep (0.55%, 0.36%: litter and frame timing, as before) and one street place (0.59% chase, 0.15% eye) where the whole view sits 1 to 2 pixels lower, nothing drawn differently; I did not find why (no parked car within 40 m, the same camera and ground). Pictures of a shop row, two units and a two-door store; sidewalks before and after, straight and at corners.
- **Not checked:** your F3 (nothing changed in drawing the street; insides are built on entry). Multiplayer with two browsers in the same unit.
- **Caveats:** on this seed no single business has a door in a side wall, so side and back doorways are checked on the generator alone. A unit's inside does not follow its sign (a "PIZZA" unit is a small store or a boutique).

## v21.24 — Tower doors; no half windows under the eaves

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.23. Two issues noted from play.

- **Towers have a way in you can see.** Every tower could be entered (the opening mission can send you to one), but none drew a door, so you walked into the glass. A tower now has a glazed porch at its door: about 4.6 m wide, standing 1.6 m out from the curtain wall, a pair of glass doors, glass sides, a flat canopy with lights under it, and steps where the ground falls away. Lit from inside at night like the other doors.
- **No half windows under the eaves.** A one-storey building is 4.2 m high but the facade repeats every 2.9 m floor, so its wall showed the bottom half of a second row of windows, cut off by the roof (about 30% of brick and siding buildings near the start of seed `harbor-falcon-42`, some taller ones too). Where a wall's top falls inside a row of windows, the wall above that row is now plain: up close with a version of the same texture without windows (three new layers, 35 materials), far off by the far shader dropping the windows above the same line. `windowLine` in textures.js is the one rule both use; `facade-line.test.mjs` checks it.
- **Checked:** all tests pass (97 shared, 91 client, 6 server). Before-and-after shots by day and night of a one-storey house, a one-storey block and a tower's door. 56 camera shots against v21.23: 46 within 0.1%; the 10 above (0.11% to 0.54%) are litter moved by frame timing, as since v21.22, and the cut rows gone from low buildings in the distance.
- **Not checked:** frame time (the porch is a few dozen polygons for each tower within 90 m; the strips one quad a wall); your F3.

## v21.23 — Brick, siding and grain on near walls

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.22. Finishes step 6 of `docs/RENDERER-DESIGN.md`.

- **Bricks at true size.** The brick texture's courses were 3 texels (13 cm) and blurred close up. The shader now draws them from the wall's coordinates: 37 courses a floor (7.6 cm), stretchers 22.6 cm, running bond, each brick its own shade (a few burnt dark), the joints a pixel sharp and struck back. Below a pixel they fade to their mean, so from a distance the wall's colour is as before. The brick texture now holds only the wall's tone, grime and streaks.
- **Siding:** the dark line under each board's lip is drawn by the shader, sharp at any distance; the boards' relief stays in the texture.
- **Fine grain within 25 m** on brick, render and tower spandrels (`dStone`), siding (new `dWood`) and the sheds' metal (new `dMetal`): 32 materials.
- **Only on the wall:** windows, frames, sills, lintels, trim and shutters are left alone, using rectangles exported from the facade textures (`WALL` in textures.js; `wall-detail.test.mjs` holds them to the textures).
- **Switches:** `__pm.wallDetail` (the grain; the detail setting at zero also turns it off) and `__pm.wallJoints` (the courses and laps; off only for timing, the wall goes plain).
- **Measured** (Intel HD 4600, 1600×900, GPU clock pinned at 1000 MHz, on and off alternated, middle of the paired differences): the grain costs nothing measurable (−0.7 ms at the start, +0.2 downtown, +0.05 at a brick wall 2 m away); the joints cost 1.7 ms when a brick wall fills the view, 0.6 ms downtown, nothing measurable at the start.
- **Checked:** 56 camera shots against v21.22: 47 within 0.1% of pixels; of the 9 above (0.12% to 0.82%), the largest is a close brick wall (intended), the rest litter and frame timing as in v21.22, brick specks at 50 to 100 m, and one far block about 2% darker. All night shots within 0.1%. Lit windows on v21.14's set-back glass checked at night for the first time: they glow as painted.
- **Caveats:** raking sun on the grain shows a mild streak along the side faces of tower fins. Your F3 on the RTX 3080 Ti not yet read for this build.

## v21.22 — No more window-frame plates

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.21.

- **Fixed:** on an NVIDIA RTX 3080 Ti, after driving a while, window frames sometimes drew a solid plate in the horizon's colour (pale by day, pink at dusk) out toward the middle of the screen. The building shader hides a vertex by moving it behind the camera, so it relies on every corner of a polygon coming to the same answer; on that GPU one corner sometimes didn't. `__pm.meshAudit()` replayed the hiding on exactly the data the GPU held and found every polygon's corners agree, so the GPU decided differently from identical inputs; no cause on the game's side was found. The building shader now drops, pixel by pixel, any triangle with a hidden corner (v21.21's `objDebug` 256), which removed the plates there. On the Intel HD 4600 it cost nothing measurable: frame medians alternating five times each, 120.5 ms without and 120.0 ms with, at the start; 108.1 and 108.5 downtown. All 56 camera shots are unchanged. `objDebug` 256 now goes back to the old programs for comparison.
- **Fixed:** the tire on the Raven Tires billboards showed black streaks across its yellow middle, and close up at an angle the middle could vanish. Its two discs lay in the same plane at the same depth bias. A logo shape drawn over another colour now sits .4 of bias above it; the disc, stripes, flame and cup logos had the same fault. `signs.test.mjs` checks every logo.

## v21.21 — Audit the building meshes as drawn

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.20. Nothing on screen changes unless a switch is set or the call is made.

- **For debugging:** on the NVIDIA RTX 3080 Ti, the window-frame plates turn green with `objDebug = 16` (a triangle with hidden and shown corners), but none of switches 1, 2, 4 and 8 clears them, and neither `meshRewire()` nor `meshReload()` does. `__pm.meshAudit()` reads back every building mesh drawn in the last frame and replays the shader's hiding per corner, with that frame's camera and settings: it lists triangles whose corners disagree (mixed), that join two polygons (joined), or that have a corner far from its building (stray), with each corner's position, building, tag and the tests that hid it. If it finds the plate, the data is wrong and it says where; if not, the GPU decides differently from the same inputs.
- **`objDebug` bit 256:** separate builds of the building shader that drop, pixel by pixel, any triangle with a hidden corner. Checked by corrupting a mesh on the GPU on purpose (the night-only bit on some corners, by day): plates like the reported ones appeared, `meshAudit` listed 424 mixed triangles, bit 16 turned the plates green, and bit 256 removed them (within 0.02% of the clean picture). With nothing corrupted, the audit finds nothing in 130,100 triangles and bit 256 changes no pixel. All 56 camera shots are unchanged.

## v21.20 — Redo a building mesh's GPU objects

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.19. Nothing on screen changes unless the calls are made.

- **For debugging:** v21.19's switches showed the window-frame plates on an NVIDIA RTX 3080 Ti are triangles whose corners the building shader hid differently (`objDebug = 16` turns them green), though every corner of a polygon carries the same inputs and `meshCheck` finds the GPU's data right. Its VAO check, though, reads WebGL's record of the wiring, not the driver's. `__pm.meshRewire()` gives every building mesh a new VAO on the same buffers; `__pm.meshReload()` uploads every building mesh's buffers again from a fresh pack, under the same VAO. Run on a live plate, the one that clears it says whether the driver's attribute wiring or its copy of the data went wrong. Checked on an Intel HD 4600: 187 meshes each way, `meshCheck` clean after each, no GL errors, buildings unchanged on screen; all 56 camera shots unchanged.

## v21.19 — Switches for the building shader

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.18. Nothing on screen changes unless a switch is set.

- **For debugging:** on an NVIDIA RTX 3080 Ti, window frames sometimes show a solid plate in the horizon's colour (pale by day, pink at dusk) running from a window toward the middle of the screen, which is how a triangle looks when the building shader hides some of its corners and not others. It never shows on the test machine (Intel HD 4600), and the building meshes on the affected GPU match a fresh build byte for byte. `__pm.objDebug` (a sum of bits) switches parts of the shader so it can be bisected there: 1 window depth always shown, 2 no hiding of the building the camera is by, 4 no one-sided faces, 8 no fading, 16 hidden corners drawn bright green (a split triangle shows green), 64 the far program, 128 the near program. All 56 camera shots are unchanged with the switches off, and each switch was checked to render without errors.

## v21.18 — A closer look at bad building meshes

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.17. Nothing on screen changes.

- **For debugging:** `__pm.meshCheck()` found a building mesh with two wrong vertices on a player's GPU (an NVIDIA RTX 3080 Ti), where the pale shapes and grey wedges show. Each building mesh now keeps a checksum of the bytes it uploaded, so the check can tell which went wrong: the GPU's copy after upload, or the building recorded differently when its mesh was built. For each wrong vertex it lists the building, the polygon and its corners, the material, and each field that differs, on the GPU and as recorded now. The checksum costs about 1 ms per megabyte of mesh, once, when the mesh is built (a few milliseconds for a large downtown chunk).

## v21.17 — The game keeps running out of focus

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.16.

- **Changed:** switching away from the game (the developer console, another window) no longer pauses it. It lets go of the mouse and of any keys held down, and keeps running, so a flight can be left on screen. Only ESC pauses. A hidden tab still stops drawing, as browsers do, and picks up without a jump.

## v21.16 — Clouds that stay in the sky

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Builds on v21.15.

- **Fixed:** the faint oval clouds in a clear sky were drawn on the screen, not in the sky: they kept their place as you turned left and right (only looking up and down moved them) and could show over tall buildings. They are now fixed in the sky by direction, drift slowly, and sit behind buildings. Same colour, size and faintness as before.
- **For debugging:** `__pm.meshCheck()` in the browser console records every finished building mesh again and compares it, byte for byte, with what the GPU holds (read back). It also checks each mesh's VAO wiring (its index buffer, and each attribute's buffer, size, type, stride and offset) and that every position is a number. It reports how many meshes differ, and how (`badVerts`, `badIdx`, `badVao`, `nonFinite`). It is for chasing the pale floating shapes some players still see, which go away when the building meshes are rebuilt (`__pm.deep = false`) but cannot be reproduced on the test machine. It takes about a second.

## v21.15 — No more slivers from awnings; the seed box lets go

Client only: the protocol (45), the world (generator 34) and the model files are unchanged.

- **Fixed:** grey sheets and long pale streaks that pointed toward the middle of the screen and stayed while you stood still. They came from shop awnings in the building meshes (since v21.6). Each awning hides its top or its underside depending on which side of it the camera is, and the shader decided that at each corner separately, with the awning's tilt stored in two bytes. With the camera within a few centimetres of an awning's plane (carried on, it crosses the pavement at eye height and rises behind the building), some corners were hidden and the rest stretched out toward the screen's middle. Each polygon now carries where its plane lies, and all its corners decide from the same numbers.
- Building meshes take 4 more bytes a vertex (56).
- **Fixed:** typing a seed on the start menu and pressing Enter started the game with the seed box still focused, so you had no control and every key went into the box; leaving it (Esc) then rebuilt the city on the seed with your keys added (`foggy-falcon-44` became `foggy-falcon-44ewswaawsd`). Starting now lets go of the menu's fields, and the seed box only changes the city while the menu is up.

## v21.14 — Window depth

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Design: step 6 of `docs/RENDERER-DESIGN.md`.

- **Windows are set into the walls** on the lowest three floors of buildings within about 70 m: real openings with reveals, the window set back 15 to 22 cm and a sill standing out below it, exactly where the facade texture paints them, so the curtains, bars and lights carry over. Towers' lowest two floors get mullion fins and a ledge standing out from the glass. Higher up and farther off the walls are as before.
- Measured on an Intel HD 4600 (1600×900): about 1 ms a frame at the start; about 7.6 ms (some 6%) on a downtown street lined with large blocks. Why the reveals and sills cost that much on this GPU is not yet understood; see the design notes. Near building meshes take about twice as long to build as you move.
- `__pm.deep = false` turns it off for comparison.

## v21.13 — Sharper ground

Client only: the protocol (45), the world (generator 34) and the model files are unchanged. Design: step 6 of `docs/RENDERER-DESIGN.md`.

- **The ground at your feet is sharp.** Within 25 m, roads and car parks show their stones, paving and concrete their pores and speckle, and lawns their blades, from three new fine-grain detail layers drawn over the ground's materials at four times their frequency. Farther off the ground is unchanged, and so are its colours; close up it is 1 to 3% darker, from the added bump.
- Measured on an Intel HD 4600 (1600×900): about 2.5 ms a frame (2 to 3%) where near ground fills the view, for example 118.8 against 122.1 ms in the player's view at the start. Start-up takes 0.11 s longer to build the three layers.
- `__pm.groundDetail = false` turns it off for comparison; the detail setting at zero turns it off too.

## v21.12 — Headroom

Client only: the protocol (45) and the world (generator 34) are unchanged; the model files are unchanged.

- **Fixed: headrests and drivers' heads showing through the roof** of the compact, the sport and the pickup. Seats were placed for the old flat-topped body, but the models' roofs (v21.9) are rounded and lower over the driver, who sits off-centre: the headrests stood out by up to 8 cm and a tall driver's head by up to 15.
- The compact's seats sit 10 cm lower and the pickup's 18 cm lower. The sport's seats were already on its floor: their cushion is thinner (5 cm lower) and the seat backs and the driver recline by 24 degrees, with the steering wheel brought in to meet the hands.
- A new test holds every model's roof, straight above, against each front headrest and the tallest driver's head as the game places them (now 2.6 cm to spare at the least, in the pickup; on v21.11 the pickup's roof was 15 cm short of a tall driver's head).

## v21.11 — Open bed and mirrors

Client only: the protocol (45) and the world (generator 34) are unchanged. Design: step 5 of `docs/RENDERER-DESIGN.md`.

- **The pickup's bed is open**, as in the built-in drawing: a rim, inner walls and a floor in a new spray-on bed-liner material (`liner`, ribs along the floor), humps over the rear wheels, the back of the cab as its front wall, and a flat tailgate with a shut line and a handle. The distant model has the open bed too.
- **Mirrors on every vehicle:** cars have a rounded housing in the body colour on a short arm, with the glass on the back; the bus and the trucks a tall mirror on two arms. The glass is a new shiny `mirror` material. About 100 triangles a car.
- **Fixed: v21.10 made every model slower to draw on the GPU.** With one shader for textured and untextured parts, the driver kept the texture code for every model pixel: at the starting car park on an Intel HD 4600, 135 ms a frame against 120 in v21.9, with the same triangles and draws. Untextured parts now have their own program again, and only the trucks' box and deck use the textured one.
- Measured on an Intel HD 4600 (1600×900, the starting car park): 120.2 ms a frame with the models against 121.2 in v21.9, with the new mirrors and bed (478,000 triangles against 470,000). The pickup is 7,693 triangles (8,161 in v21.10).
- Known gaps: only the driver's door opens; the box truck's front marker lamps and side under-run guards are not modelled.

## v21.10 — Textures and trucks

Client only: the protocol (45) and the world (generator 34) are unchanged. Design: step 5 of `docs/RENDERER-DESIGN.md` (agreed with two releases: this one, then the pickup's bed and mirrors in v21.11).

- **Models can use the game's own materials.** A material in a model file names one of the procedural materials in `textures.js` (`"extras": { "pmTexture": "metal" }`), and its polygons carry texture coordinates in tiles. The model is drawn with that material's colour, bump, gloss and crevice maps, as the world's surfaces are. The files hold no pictures, so a textured surface costs no download. An unknown name, or a name without coordinates, is noted and drawn untextured.
- **The model vertex grows from 20 to 24 bytes** (two half-float coordinates). The cars' files are unchanged byte for byte, and their pictures match v21.9's.
- **The box truck is a model:** a lofted cab with an opening driver's door, a roof fairing and a step; a load box in corrugated metal (ribs up the sides, across the roof) with aluminium posts and rails, a roll-up door with slats, rear lamps, markers and a plate, its floor clear of the wheels; a fuel tank, mud flaps, and two rear axles of dual tyres. 9,000 triangles near, 1,500 far.
- **The tow truck is a model:** the same kind of cab, a recovery deck and toolboxes in a new diamond-plate material (`plate`), a headboard, the boom with its ram, cable and hook, a wheel lift, and the light bar on the cab roof, which flashes from side to side on a call as before. 6,700 triangles near, 1,200 far.
- The far models leave textures out (at 40 m a rib is under a pixel).
- The reader refuses a file whose attributes disagree in length.
- `dev-tools/model-shots.mjs` shoots a type with none near the start on a parked car that stands in for it, so every model gets its sheet.
- Known gaps: the pickup's bed is still a flat cover and the mirrors are small boxes (v21.11); the box truck's front marker lamps and side under-run guards are not modelled.

## v21.9 — Modern car bodies

Client only: the protocol (45) and the world (generator 34) are unchanged. Design: step 4 of `docs/RENDERER-DESIGN.md`.

- **The five vehicle models are redesigned.** The compact, sports coupe, pickup, van and bus are now lofted, curved bodies: a crowned bonnet and roof, sides that lean in, domed ends, side glass as one band that follows the roofline with raked pillars, and wheel arches cut into the flank. They replace the extruded profiles with rectangular windows.
- **Detail:** slim lamps that wrap the corners, grilles with chrome bars, number plates, tail pipes, dark sills and valances, door, bonnet and boot shut lines, door handles, an aerial, five- and six-spoke alloys with a brake disc behind, and a light bar across the coupe's tail. The bus has a row of side windows between pillars.
- **Front wheels steer** with the vehicle, and **the driver's door opens** when someone gets in or out, hinged at its front edge, where the built-in drawing opens it (`doorSpan` in `vehicle-shapes.js` is shared by both).
- **The built-in cabin is fitted inside the new bodies:** drawn narrower and shorter so its trim stays inside, without the rear bench. `models/index.json` carries the fit per vehicle.
- A model is now 7,500 to 9,000 triangles and about 240 KB (1.2 MB for the five), up from 1,800 triangles and 70 KB.
- **Distant vehicles use a simpler model.** Each vehicle has a second file, `<type>-far.glb`, generated from the same body at lower detail: fewer sections, no shut lines, handles, aerial, tail pipes or grille bars, 10-sided wheels with a plain hub, no separate door. About 1,200 triangles (1,800 for the bus) and 53 KB. It takes over beyond 40 m (`index.json`: `far`), never while the cabin is drawn inside the model. At the switch distance the two are pixel-identical round the vehicle on the shots. `__pm.farModels = false` draws full detail at every distance.
- `__pm.door = 1` holds every model's door open for review shots.
- Measured without a GPU at the starting car park: drawing objects takes about 7 ms a frame with the models against 16 ms with the built-in vehicles.
- Measured on a real GPU (Intel HD 4600, 1600×900, the starting car park, middle frame time): with full detail at every distance the new bodies sent 849,000 triangles and took 122 ms, level with the built-in drawing (124 ms) and behind v21.8's models (116 ms). With the far models: 469,000 triangles and 119 ms; looking along the parked rows, 108 ms against 114 with full detail and 112 for v21.8.
- Known gaps: only the driver's door opens; the pickup's bed is a flat cover; mirrors are small boxes; the box truck and tow truck still use the built-in drawing (they wait for textures).

## v21.8 — Loaded vehicle models

Step 4 of `docs/RENDERER-DESIGN.md`. Client only: the protocol (45) and the world (generator 34) are unchanged.

- **Vehicles from model files.** The compact, sports coupe, pickup, van and bus are drawn from binary glTF files when near: round wheels with a rim and hub cap, rounded shoulders on body and roof, side glass set into its frame. Paint colours, dents, wheel styles and the night lamp rule work as before. Wheels now roll.
- **A model reader** (`apps/client/src/gltf.js`), written for the game with no library: meshes, the node tree, base colours, alpha and emissive. It refuses what it cannot read (required extensions, morph targets) and the built-in drawing takes over. Textures are not read yet.
- **Per-pixel light for models.** A model's own normals reach the pixel shader, so round shapes shade smoothly and highlights move across them. The rest of the world is lit as before.
- **The models are generated** by `dev-tools/make-models.mjs` from the same body profiles the built-in drawing uses (now in `apps/client/src/vehicle-shapes.js`), about 70 KB each, 360 KB in all. A test fails if the files and the generator disagree.
- **The built-in drawing stays** for the box truck and tow truck, aircraft, the far shape of every vehicle, and whenever a model is missing. Up close the built-in cabin and driver are drawn inside the model, behind see-through glass.
- `__pm.models = false` turns the models off; F3 shows models loaded and drawn. `dev-tools/model-shots.mjs` shoots each model from four sides, at night and beside the built-in drawing.
- Measured without a GPU at the starting car park (about a hundred vehicles): drawing objects fell from 19.6 to 10.1 ms a frame, and triangles sent rose from 126,000 to 271,000. Not measured on a real GPU.
- Known gaps: doors do not open on a loaded model, wheels do not steer, a wreck is only darker paint.

## v21.7 — Clean-up

The first release of `docs/DETAIL-PLAN.md`. Client and tooling only: the protocol (45) and the world (generator 34) are unchanged.

- **Checks on pull requests.** `.github/workflows/check.yml` runs `npm run check` (shared, client and server tests) on every pull request and on pushes to `main`.
- **Project notes in the repo.** `CLAUDE.md` holds the current state, the layout, the working rules and how to run the checks. `docs/DETAIL-PLAN.md` is the plan for more detailed models, meshes and textures.
- **Lamps only on driven vehicles.** At night a vehicle's head and tail lamps are lit when someone is driving it (the same test as its headlight pool); parked cars stay dark, which suits the blackout.
- **Software-renderer leftovers removed.** The 64-pixel texture chains built at start-up (a material now carries a plain `emit` flag), the `'software'` answers of the debug hooks, `?renderer=` in the dev scripts, and the checks for a missing GPU renderer in `game.js`, with the software-only branches behind them.
- **F3 shows JavaScript memory** where the browser reports it (Chrome does).
- **`story.mjs` takes the port first**, then the output folder, like the other dev scripts, and refuses to run without both.
- **Documentation pass:** the README's opening paragraph, the status line of `docs/RENDERER-DESIGN.md`, and stale comments in `mesh.js`, `gl-renderer.js` and `game.js`.
- Not done here: ESLint as a dev dependency. It needs a lockfile generated where npm can be reached; `dev-tools/eslint.config.mjs` still says how to run it by hand.

## v21.6 — Trees and buildings on the GPU

Step 3 of `docs/RENDERER-DESIGN.md`. Client-only: the protocol (45) and the world (generator 34) are unchanged.

- **Tree cards are instances.** The flat mid- and far-distance trees and their shadows are five shapes drawn thousands of times from per-tree data kept in graphics memory (1.6 km tiles, packed about 1.5 ms a frame at most, nearest first). The vertex shader picks each tree's version by distance as the CPU did; one shape table feeds both, so they match. 3D trees near the camera are still drawn on the CPU. Card shadows no longer look up the ground height ten times per tree per frame.
- **Buildings are meshes.** Each 1.4 km chunk's buildings are recorded once without a camera, into a far-detail mesh (within the drawing distance) and a near-detail one (within 1.8 km), freed again when far away. The shader picks day or lit windows, near or far detail and the fade toward the drawing distance per vertex. Until a chunk is ready it is drawn the old way. Models, decks, turbines and piers stay on the CPU, as do entrances, tags, shop details, roof signs and tower beacons.
- **Camera-free building code.** Faces that used to be dropped by which side the camera was on are now kept, and the depth test hides them. A gable's rake boards remember which side they face, an awning's top and underside are each seen only from their own side of its plane, and a building the camera is over, inside or within 2.4 m of (standing on a roof, under an awning) is drawn the old way.
- **Fix: lighting on real GPUs.** Mesh normals were packed in a 10-bit format (`INT_2_10_10_10_REV`) that at least one driver (VirtualBox's 3D) reads wrongly: meshed buildings came out 15–25% too dark or bright, and v21.4/v21.5's ground meshes were slightly off too (their normals point nearly straight up, so it showed less). Normals are now four signed bytes, which every driver reads alike. SwiftShader read both correctly, which is why the earlier checks missed it.
- **Fix: awnings from across the street.** The old drawing chose the underside whenever the camera was below the awning's lower edge, but out there the camera is usually above its sloping plane and sees the top; which one showed depended on the driver. Both paths now use the plane.
- **Security: server `ws` 8.18.3 to 8.23.0.** Clears three GitHub advisories. Two are denial of service by memory exhaustion: a peer that floods pings and stops reading (GHSA-37g9-w4hg-h9qr), and a flood of one-byte message fragments (GHSA-96hv-2xvq-fx4p). The third (GHSA-58qx-3vcg-4xpx) needs a typed array as a close reason, which this server never passes. With the game's own socket options, the ping flood took an 8.18.3 server from 55 MB to 1.7 GB in six seconds; on 8.23.0 the connection is dropped at about 65 MB. Rebuild the server image to pick it up.
- **Fix:** the far worker could take an empty slot from its queue after a reset and log `[far] could not build undefined`.
- **F3** shows tree cards, tiles and memory, and building chunks still to build. `__pm.treeInst = false` and `__pm.bldMeshes = false` draw them the old way, for comparison; they go in a later release.
- Frame time on a software GPU, mean of three alternating runs (p50, frames over 33 ms), v21.5 → v21.6: standing downtown 23.7 → 14.8 ms (21 → 6), driving 16.3 → 15.2 ms, flying low 18.5 → 17.9 ms, flying high at night 15.4 → 15.7 ms (9 → 12). Downtown the objects pass went from 15.4 to 6.6 ms. Triangles sent rise 8–57%, since meshes carry vertices the shader hides; a software GPU pays for those, a real one should not much. F3 on a real machine decides.
- **Checks on a real GPU.** With `PM_GPU=1` the dev-tools browser scripts use the GPU (`--use-angle=gl-egl`; in the sandbox run them with `sudo -g render`) instead of SwiftShader, which stays the default. `perf.mjs` gains `PM_SCALE` (render scale) and, on the GPU, reads a pixel back each frame so the GPU's work is timed (`PM_SYNC`); it prints the renderer it got. `ground-check.mjs` now waits for building and tree meshes and for a new town's fade-on, which on a fast GPU it used to shoot halfway through.
- `dev-tools/far-check.mjs` takes a switch to compare (`treeInst`, `bldMeshes`) and has four street-level scenes and two low ones; it now moves the player under the camera, so the world loads around it. Both ways, 16 scenes each: trees at most 0.01%, buildings at most 0.03%. The 56 camera shots match v21.5 (none over 0.1%, worst 0.02%).

## v21.5 — Far towns on the GPU

Step 2 of `docs/RENDERER-DESIGN.md`. Client-only: the protocol (45) and the world (generator 34) are unchanged.

- **Far blocks are instances.** Every distant building is one 64-byte instance of four shapes (box, two house ridges, round tower), kept in graphics memory per 4 km tile. The CPU only picks how many of the largest are big enough to see; the vertex shader does the rest per block: the distance cut, the fade into the near town, the screen-door blend, window bays and sun light. Setback towers are two boxes.
- **Far street lamps are instances** too: camera-facing points with the same thinning, fade and minimum size as before, worked out on the GPU.
- **Far terrain, highways and town streets are meshes,** built a little at a time (2 ms of a frame at most, nearest first) and freed when unused for a while. Until a piece is ready it is drawn the old way. Distant streets are now drawn whole instead of thinned, so a few far street edges show slightly more.
- **Fix:** mesh packing turned array colours white, which would have made far streets and highways white.
- **F3** shows far blocks, draw calls and memory. `__pm.farInst = false` draws far content the old way, for comparison; it goes in a later release.
- CPU per frame without graphics calls, middle of three alternating runs, v21.4 → v21.5: standing downtown 24.7 → 23.8 ms, driving 17.5 → 16.8 ms, flying low 34.2 → 18.3 ms, flying high at night 25.6 → 15.1 ms. Far-town, far-terrain and far-road code together went from 15.2 to 0.7 ms a frame flying low, and 12.8 to 0.8 ms at night. Measured on a software GPU: the real gain needs F3 on a real machine.
- `dev-tools/far-check.mjs` draws ten scenes both ways (day, dusk, night, blackout, above town, after a graphics reset); the worst difference is 0.11%. The 56 camera shots match v21.4 (none over 0.1%).

## v21.4 — The ground lives on the GPU

Step 1 of `docs/RENDERER-DESIGN.md`. Client-only: the protocol (45) and the world (generator 34) are unchanged.

- **Terrain and roads are built once.** They are packed into meshes of 140 m square chunks and kept in graphics memory, instead of every polygon being rewritten every frame. Building takes about 3 ms of a frame at most, what's in view and nearest first; until a chunk is ready it is drawn the old way, so there are no holes. 5–12 MB in the places tested. New files: `mesh.js` (packing) and `ground-chunks.js` (what to build, keep and free).
- **Light in the shader.** The sun's shading of the ground is worked out on the GPU, so time passing, the blackout and the light wave no longer cause it to be recorded again.
- **Road markings near the camera are whole.** Their depth offset is now per pixel near the camera. Centre lines, lane dashes and crosswalks used to be cut short just ahead of you at some spots.
- **Pavement corners don't flicker.** Where two roads' pavements overlap, one of them is now always on top.
- **The game survives a graphics reset** (driver crash, switching GPU, long sleep): it rebuilds its textures and meshes instead of staying black.
- **Detail by chunk:** pavements and markings switch off per chunk rather than per piece, so from the air some carry on a little further than before.
- **F3** shows meshes drawn and held, their memory, and chunks still to build. `__pm.meshes = false` draws the ground the old way, for comparison; it goes in a later release.
- CPU per frame without graphics calls, middle of three runs, v21.3 → v21.4: standing downtown 29.2 → 23.9 ms, driving 20.8 → 18.5 ms, flying low 37.2 → 34.9 ms (far towns, the next step, dominate there). Measured on a software GPU: the real gain needs F3 on a real machine.
- `dev-tools/ground-check.mjs` draws the same frame both ways in 15 situations; `camera-shots.mjs` gives every build the same time to settle.

## v21.3 — GPU projection; software renderer removed

First of the foundational render-and-engine releases (the lessons and combat work is on hold). It is client-only: the protocol (45) and the world (generator 34) are unchanged.

- **Projection moved to the GPU.** The CPU used to rotate, near-clip and project every polygon into screen space, then pack screen-space vertices every frame. Now the scene code only does a cheap frustum cull and writes camera-relative world positions; the vertex shader does the yaw, pitch and perspective (interior ISO view included). Profiled under SwiftShader, JS projection time went from 6.2 ms to 0 per frame in the street scene and from 8.9 ms to 0 in the 600 m over-town scene (the new cull costs 4–5 ms, so the net is about 2 ms and 4 ms), and garbage-collector time in the over-town scene fell from 23.8 ms to 1.6 ms.
- **The software renderer is gone.** No more `?renderer=software`, no renderer switch on the pause card, no CPU depth buffer or CPU fog and finish. If the browser has no WebGL2 the page shows a "GRID OFFLINE // WEBGL2 REQUIRED" message. About 600 lines went.
- **Near plane.** Polygons that cross the near plane (1 m, as before) are still trimmed on the CPU; everything else is clipped by the GPU. The depth bias that keeps road markings on top of the road is worked out per vertex, and without the trim the markings just ahead of you at eye level sank into the road.
- Verified: 35 client tests, `node --check`, an undefined-identifier scan, and pixel comparison of eight fixed camera shots against v21.2 (`v21.3-diff-sheet.png`).
- Caveat: SwiftShader has no GPU, so real frame-time gains must be measured on a real machine (F3 readout).
- Next on the renderer track: retained per-unit meshes with shader lighting (no more per-polygon lighting bakes), instancing for cars and people, per-mesh culling and LOD.

## v21.2 — The Society of Watt

The first story beat after the relay. It changes the protocol (45: the `scene` action) but not the world (generator 34).

- **Harold.** Step out of the relay office and a lineman in a hi-vis vest runs up the street. The conversation is data (`packages/shared/src/dialogue.js`): a graph of nodes with choices, remembered flags and effects. The sim walks it and the client just draws the current node, so it survives a reconnect. A closed game that had already thrown the switch resumes after it.
- **The walkie-talkie line.** "All circuits closed — switch now." A radio voice answers, the city lights up as a neon wave sweeping out of the relay door (a shader front: lights outside it stay dark until it passes), and the sim emits a surge sound.
- **Borrowed power.** The grid now runs on a lease of three game days (5760 s of sim time, about 96 minutes of play). The HUD chip shows the countdown ("BORROWED POWER · 2d 14h"), it pulses at the last quarter day, the journal has a row for it, and warnings come at one day and two hours. When it runs out the live feeders fall back to emergency, not to dead. Skipping hours with T does not spend it; it is saved every 15 s.
- **Missions.** `meet-harold` replaces the old placeholder, and `continuity` (Lesson 1) is the next stop. Old saves waiting on the placeholder are moved to `meet-harold`.
- **Dialog box.** A neon terminal panel with a glyph portrait, typewriter text and numbered choices (keys 1–3, or click; E/Space/Enter to advance or finish the line).
- **Online play is parked.** The title screen shows only the name field and PLAY SOLO. The server code, protocol and tests are all still there; `?online=1` brings the controls back.
- Tests: `scene.test.mjs` (dialogue graph, lease, scene, wave, save resume, migration).
- Not yet: lessons 1–2 (v21.3), turn-based combat and lessons 3–5 (v22.0), the transcripts journal.

## v21.1 — Neon Noir (first pass)

The cyberpunk look starts here: Blade Runner rain-and-neon by way of Shadowrun screens. It is a client-only change, so the protocol (44) and the world (generator 34) are unchanged.

- **The HUD is a terminal.** Monospace type, uppercase labels with `//` markers, thin cyan edges with magenta corner brackets, angled buttons, and a neon glow on the numbers that matter (speed, clock, cash, the grid chip). A faint scanline layer and a vignette sit over the whole screen, and the radar is tinted into a cyan hologram.
- **The title screen** has a glitching chromatic-aberration logo ("ZONE 01 // GRID OFFLINE"). The pause card, journal and relay console share the skin. The console's couplers are now neon: cyan when powered, violet when dead.
- **Night is violet.** The night sky and haze are deep indigo into magenta (dusk burns pink), the ambient light is cool, and the glow round a city is magenta instead of teal.
- **Lights have colour.** Window lights now include cyan, violet, mint and magenta (more mixed-colour windows in flats and houses). Street lamps are sodium, cyan or pink instead of sodium, white or warm. Shop fascias are neon signs: each shop's sign colour is brighter and casts its own coloured glow at night.
- All of it still follows the grid: a dark feeder means no neon at all, which is the point.
- Respects `prefers-reduced-motion` (no logo glitch, no chip flicker).
- Not yet (ideas for next passes): rain-slick streets that mirror the neon by default, holographic billboards, a night-time default for the title scene, and distinct districts (corporate towers vs. the undercity).

## v21.0 — The Blackout (baseplate)

The game's direction changes: from a crime sandbox to a cyberpunk power-grid story. You start in a blacked-out Port Meridian. The regional plant is not broken, someone is diverting its power, and missions restore it a feeder at a time. This release is the baseplate: the grid, a data-driven campaign, the first mission, and the removal of the old assumptions.

- **The grid** (`grid.js`). Five feeders (civic, residential, commerce, transit, industrial), each `dead`, `emergency` or `live`. The HUD chip reads BLACKOUT, EMERGENCY POWER, PARTIAL POWER or POWER RESTORED. A dark feeder means dark street lamps, windows, shopfronts, signs and traffic signals, and no city glow.
- **Power has consequences.** The radio needs civic power, fuel pumps need commerce, trains need transit. Workshops (mechanic pads, garage actions) are off when dead and half speed on emergency power.
- **The campaign** (`campaign.js`). Missions are plain data: brief, hint, grid changes, access and gear granted, next mission. The first is **DARK CITY**: find the marked office in the spawn city, reach its back-room utility closet, and wire the relay console. It brings the civic feeder up on emergency power and grants the municipal-network access and a commlink. **TRACE THE FEEDER** is a stub that marks where the campaign continues.
- **The hidden plot.** The plant is running; its power goes to a secret facility. That truth lives on the server and is never put in a client summary (a test checks that it never crosses the wire).
- **The relay console.** A 7×7 couplers puzzle (the wiring puzzle from the ChatGPT `trans` branch, with live power highlighting added). It opens on **E** at the cabinet; the sim alone checks the answer, so it's the same online and solo.
- **The relay site is deterministic**: an office in the spawn settlement, chosen from the seed (not from whatever has streamed in), verified by generating its interior with the closet. Interiors take a `feature` option that is part of how they're generated, so client and server always agree.
- **Journal (J)** replaces the activities menu: mission, power, access and gear, and the garage.
- **Removed.** Wanted stars, police, helicopters and roadblocks; busts and fines; hold-ups (the till is just furniture); races, getaway, demolition derby, taxi, courier and diner jobs; stunt rewards; records, leaderboards and ghosts (and the `/scores` and `/ghost` endpoints). Carjacking is no longer a crime, and dealer cars can be driven away freely for now.
- **Kept untouched on purpose:** the world generator, including data these systems used (race routes, ramps, police data). `GENERATOR_VERSION` stays 34 and the world fingerprint is unchanged, so no existing world shifts. Pruning that data is a later, separate generator bump.
- **Persistence.** The server store has a `campaigns` table (JSON fallback too), one row per seed; the room resumes from it. Solo play keeps the campaign in this browser per seed. The old `scores` and `ghosts` tables are left alone and unread.
- **Fixed on the way:** opening a console used to release pointer lock and pause the game behind it.
- Protocol 44 (client and server must match). Tests: `campaign.test.mjs` 8, `relay-puzzle.test.mjs` 4; the tests for removed systems are gone and the rest run on a powered city.

## v20.4 — The Interceptor, tamed

- **The Meridian Interceptor tops out at 2,048 km/h** (was 7,200).
- **Below 200 m it flies like the black jet.** It goes no faster than the jet's 620 km/h, and builds speed at the jet's rate. Climb above 200 m (over the ground or roof below) and the warp field opens: it pulls on up to 2,048 km/h.
- **Dipping below 200 m keeps whatever speed you have.** It just won't gain more down there, and the throttle still slows it as before.
- The HUD says which you're in (WARP FIELD FURLED · BELOW 200M, or WARP FIELD OPEN), and the drive ring burns dimmer while the field is furled.
- Above 200 m it now takes about 5 s from 620 to 2,048 km/h. Pulled back, it sheds speed a little more gently.
- Protocol 43 (the flight model changed: client and server must match). Tests: `interceptor.test.mjs` 6.
## v20.3 — Smooth flight

- **Fixed: the camera bobbing up and down in flight.** An aircraft's `alt` is its height over the land below it; the physics keeps its true height steady by changing `alt` as the land rises and falls.
  - **The camera** (since 20.2, every aircraft above about 220 km/h) read the plane's height as `alt` alone, so it rose and fell against every hill and building the plane crossed. Measured flying the Interceptor level over hills: the camera's height over the plane swung by 260 units, jumping up to 80 in a frame. It now follows the plane's true height: zero change frame to frame, for the Interceptor, the jet and the Skyhopper.
  - **Online, your own plane:** when a correction from the server is eased in, the plane is drawn a little off where the client last had it. Its height over the ground there was taken as unchanged, so it bobbed with the land at each correction. It now keeps its true height. A fast aircraft's corrections (up to 12% of its speed) are eased in too, instead of snapping.
  - **Online, other players' planes:** they're now eased toward their true height, not their height over land at a place they've already left, so they no longer bob over hills.
- Client only: protocol 42, nothing to clear.
## v20.2 — The Meridian Interceptor

- **A new aircraft: the Meridian Interceptor**, an experimental warp-drive test plane. Top speed is **2,000 m/s (7,200 km/h)**, flat out in about 8 s, and it sheds speed hard when you pull the lever back.
  - **Only at Port Meridian's airport, and always there:** one, on the first jet stand of the spawn city's airport (about 340 m from where you start), and at no other airport.
  - **It goes home.** Leave it anywhere for two minutes with nobody within 150 m, and it's back on its stand, repaired. If the world clears it away far off, a new one is on the stand when the airport is next loaded.
  - It's on the map (✦ INTERCEPTOR) wherever it is.
- **It looks nothing like a business jet:**
  - a flat graphite body with a tinted bubble canopy;
  - a cropped delta wing with glowing cyan leading edges, tip fences, canards, and twin canted fins with lit tips;
  - two warp nacelles whose exhaust rings brighten with the lever, and the drive's halo ring on struts behind the tail, pulsing faster as the lever comes up;
  - cyan flank stripes and nav lights, and a plasma wake behind the nacelles that grows with speed.
- **It sounds like a warp drive, not a turbine.** Its own synth:
  - a low hum of detuned tones a fifth apart, with a sub-bass, throbbing faster as it speeds up;
  - a whine that climbs with speed through a sweeping resonant filter, with vibrato, and a thin shimmer over the top;
  - a rising chirp as the drive powers up when you climb in, and a sweep-down "whoom" each time you go through Mach 1.
  - Another player's Interceptor nearby is heard too, panned.
- **The chase camera keeps up with fast vehicles.** It's carried along with the vehicle's own motion, ramping in from about 220 km/h, so at 7,200 km/h the Interceptor stays in frame instead of shrinking to a dot. Cars feel exactly as before.
- **Snapshots carry vehicle speed in whole units/s**, so other players see speeds up to about 11,800 km/h; 1/8-unit steps topped out at about 1,500 km/h. Protocol 42.
- New test: `packages/shared/tests/interceptor.test.mjs` (4).
## v20.1 — Inside, in detail

- **The street's own people indoors.**
  - Interiors are now drawn by the same 3D renderer as the rest of the game, so you and everyone inside are the same figures as on the street. They walk, run and stand like outside, and remote players appear as their own figures.
  - Office workers sit at their desks with their hands at the keyboard. Diners sit in the booths, worshippers in the pews, hands in their laps. Clerks, tellers, the cook and the priest stand at their posts, and everyone casts a soft shadow.
  - The view is unchanged: a fixed isometric cutaway, now made by a camera far off with a long lens. Walls in front of you are cut down, and tall furniture in front of you turns see-through.
- **A detail pass.**
  - **Floors** are textured: wood boards, carpet, square tiles, the diner's black-and-white checkerboard, concrete, stone and earth.
  - **Walls** have skirting boards. Windows have frames, a centre bar, a transom and a sill, and glow with the sky outside (dark at night). Every doorway has a frame and a lintel, and an open door against the wall.
  - **Furniture:** bookshelves full of books, and sofas and armchairs with cushions. Tables and chairs have real legs, and desks have a monitor, keyboard, mouse and office chair. Kitchens have wall cabinets, a sink and tap, and cupboard doors; fridges have handles and stoves have burners.
  - **Plants and stools** are round, plants with a leafy top in a pot.
  - **Pictures** hang on the walls of homes, offices, the diner and the bank. Bathrooms have a mirror, and meeting rooms a whiteboard.
  - **Ceiling lights** pool on the floor.
- **Life-size furniture.** It was laid out for the old flat figures, so a counter stood 1.9 m tall and a bed was over 4 m long. Heights are now real (tables 75 cm, counters 85 cm, fridges 2 m) and so are footprints, so beds fit in their bedrooms again.
- Protocol 41: the furniture you walk round changed, so client and server must both be 20.1.
## v20.0 — Inside

- **Almost every building has an inside.** Walk up to its front door (a shop: anywhere along its shopfront) and press **E**. The interior is its own little place, not part of the street map, so the city costs nothing more to draw.
  - **Generated per door.** The world seed and the building's place decide the rooms: the same door always opens on the same inside, on the server and for every player, and every door's is different.
  - **What's inside follows the building.**
    - Houses (and terraces, trailers) and apartments are split into rooms — living room or hall at the door, kitchen, bedrooms, bathroom — each furnished to suit.
    - Offices have desks in rows, a reception, a row of offices, a meeting room and toilets along the back; city halls the same in wood.
    - Stores and gas station shops have shelving aisles, drinks fridges, a counter with a clerk and a stockroom; boutiques have clothes rails and display tables; showrooms have cars on the floor.
    - Diners have a checkerboard floor, booths, a counter with stools and a kitchen behind.
    - Banks have a teller counter and a vault; warehouses racking, crates, a forklift and a site office; factories machines and a conveyor; barns stalls, hay bales and a tractor.
    - Churches have pews either side of a red aisle up to the altar; motels, cabins, garages and sheds are one furnished room.
  - **Everyone gets in and about.** Every room has a door, furniture never blocks one off (each piece is checked as it's placed), and people stand where they're out of the way.
- **An isometric cutaway view inside**, in place of the street camera: a fixed three-quarter view from above.
  - Walls between you and the camera drop to their footings (the near outside walls always do), and tall furniture in front of you turns see-through.
  - Floors are planks, tiles, carpet, checkerboard, concrete or stone; windows show the sky outside (dark at night), and the ceiling lights pool on the floor.
  - WASD walks in screen directions (W up the screen; S+A straight out of the door), Shift runs, the mouse wheel zooms. Walking toward the front wall near the door draws you into the doorway.
  - Walk out of the door, or press E by it, to leave. Going in and out fades through black.
- **Hold-ups moved inside.** The till is at the counter now: walk in, go up to it, press E (a yellow marker shows when you can).
  - You can't go in with stars.
  - Rob a till and you're stuck inside: a police unit near the door stops the search clock, and one that pulls up and stops at the door comes in and arrests you after a few seconds.
  - Activities and car deliveries wait until you're outside.
- **Online.** Players in the same building see each other inside, with their names. Anyone in another building is hidden on the street.
- Protocol 40: snapshots carry your place inside, and a flag on other players. The world is unchanged (generator 34).
- The rule for which blocks have shopfronts is now shared (`W.shopSides`), so the doors you can use are where they're drawn.
- New test: `packages/shared/tests/interiors.test.mjs` (5). Updated the hold-up and police tests in `shared.test.mjs`.
## v19.7 — Glow round the city

- **City glow now sits on the city.** Before, each town's light pollution was a dome painted behind the world and pinned to the horizon. So the land cut it off in a hard line, and as you came in over a city the glow stayed out on the skyline instead of round it.
- Now each town's glow rises from the town itself and is laid over the finished world:
  - From far off it still lifts off the horizon where the town lies, long before the town is built.
  - Closer in, it wraps the skyline and lights the haze over the land round it.
  - From above, it spreads across the town's footprint.
- Inside a town, a soft haze all round replaces the bright band along the horizon.
- Client only: same world, same protocol (39).
## v19.6 — The Meridian Shadow

- The black business jets are now the **Meridian Shadow**, flat out at about **620 km/h** (the white Swifts stay at about 414 km/h). They climb to speed faster too. Same airframe, handling and controls otherwise; the HUD shows its name and FAST BUSINESS JET.
- It's worked out from the paint (`specOf`), which the server and every client already share, so prediction agrees with the server. Protocol 39.
- New test: `packages/shared/tests/jets.test.mjs`.

## v19.5 — The map and GPS

- **A full-screen map.** Press **N** or **Tab**, or click the radar, to open it; drag to pan and use the wheel (or + / −) to zoom.
  - **Zoomed out** (about 15 km across) it shows your city and its neighbours: town names, street grids, highways, interstates with their shields, lanes, rail lines, lakes, rivers and airports. It's drawn from the world's plan, so it covers places that haven't been built round you yet.
  - **Closer in** it switches to the radar's detailed tiles (lots, fields, parks, car parks) and then to every building. Fully in, it shows a block or two.
- **Places of interest**, each with its own icon and colour: garages, gas stations, car dealers, diners, rail stations, airports, races and jumps.
  - Toggle categories at the top of the side list. The list is sorted by distance.
  - Click a place on the map or in the list to select it, and double-click to route there. Right-click anywhere drops a pin.
- **GPS.** The route runs over the real road network and respects one-way carriageways and ramps. It recalculates every few seconds, or as soon as you leave it.
  - It's drawn on the map and on the radar, and as a dashed cyan line on the road ahead of you.
  - The HUD arrow and beacon point at the destination, and a GPS bar under the radar shows how far is left.
  - Arriving clears it, and so does CLEAR GPS on the map.
  - Out where the world isn't built yet, it shows a straight line until the roads appear.
- Routing (GPS, tow trucks) now never sends you the wrong way down a one-way road.
- New test: `apps/client/tests/map.test.mjs` (2), plus a one-way routing check in `interstates.test.mjs`.

## v19.4 — Clear verges

- **Trees stood on the interstates.** The countryside's test for "is this spot on a road" only looked about 10 m around each point of a road. That's fine for a two-lane road, but an interstate is 37 m across. So woods, orchards and farm trees were planted on the carriageways and the median, and buildings could be put close up against the road.
- **Now, along every interstate:**
  - Trees keep at least 11 m off the edge (a mown verge).
  - No building stands within about 26 m of the edge.
  - No farmhouse faces an interstate. A farm on another road may back onto one.
  - Stunt ramps no longer turn up on interstate verges.
- The long shared test suite is down from about 58 minutes to about 12. One test spent 50 of them: it sampled the ground at 4,000 random spots across 5,000 km, and each spot far from the last builds everything around it from nothing (towns, highways, interstates, rail lines, lakes, about 1 s apiece). It now samples 120; it still checks the same things.
- `interstates.test.mjs` gains a test that loads the countryside along a stretch and checks every tree and building is clear (it fails on 19.3).

## v19.3 — Tougher cars

- **Two kinds of damage.** Every knock dents the **body**, which only changes the look: the paint goes duller as it fills up. Only a **hard** hit (about 72 km/h or more into a wall, or a hard closing speed between cars) reaches the **engine**, which slows the car and at 100% wrecks it.
  - Sideswipes, kerb bounces and soft shunts cost nothing under the bonnet.
  - Hard hits do about a fifth of the engine damage they used to, so it takes about five times as many to wreck a car.
  - Flat-out crashes still hurt more than that: a few at 200 km/h finish it.
- **Fences:** smashing through a fence dents the body, and only touches the engine if you're going fast.
- **On screen and at the mechanic:**
  - The HUD shows ENGINE and BODY separately.
  - Smoke still comes from engine damage.
  - The mechanic fixes both, and the price includes the bodywork.
- Network: each vehicle record carries its body damage (one more byte). Protocol 37.
- New test: `packages/shared/tests/damage.test.mjs` (2).

## v19.2 — Look up, look down

- **Look all the way up and all the way down** (about ±86°), on foot, in a car and on a train. The camera used to tilt by sliding the picture up and down, which only works for small angles, so the look range was clamped to about ±20°. It now really pitches.
  - Look straight up and the towers lean in toward the sky.
  - Look straight down and you see the street (or, flying, the city) beneath you.
- **Third person:** looking down swings the camera up over you, and looking up swings it down toward the ground. Past that, the view itself tilts.
- Under the hood: camera space is rotated before the near-plane clip, the GPU shader turns it back for fog and lighting, and the sky, stars, sun, clouds, rain, labels, the delivery marker and the city glow use the same projection. The culling widens when you look steeply, to take in the ground beside and behind you.

## v19.1 — Under the flyover

- Where two interstates cross, the east–west carriageways were drawn climbing up onto the north–south bridge and down again, instead of passing under it. Traffic on them was lifted onto the deck too. Each interstate's bridges now only raise that interstate's own carriageways: the lower road keeps its level under the flyover, for drawing and for traffic.
- `interstates.test.mjs` checks it.

## v19.0 — Interstates

A new tier of road above the highways: divided four-lane freeways that link the whole lattice of metros, cities, towns and airparks.

- **The network.** East–west interstates run along every fourth line of cell edges, and north–south ones along every fourth column, so they pass between the towns, never through them.
  - Each 3 km stretch runs from one cell corner (a node) to the next. It is routed round the towns, their airports and the metros on a coarse grid, then straightened and rounded into long, easy curves.
  - East–west routes are even (I-10 to I-90), north–south routes odd (I-5 to I-95). One always passes Port Meridian.
- **Built like freeways.** Two one-way carriageways (two lanes and shoulders each) either side of a grass median.
  - Markings: a white right edge, a yellow left edge and dashed lane lines.
  - The profile is smoothed over about a kilometre and never steeper than 6%. It rides on embankments and through cuttings graded into the land.
- **Bridges.** Wherever an interstate crosses a highway it goes over on a bridge, about 7 m clear, and the highway keeps its own level underneath. Where two interstates cross, the north–south one flies over.
  - Each bridge has a concrete deck, parapets, a median barrier and a pier bent of three columns either side of the road below.
  - You drive across on the deck and under it on the road below. Traffic does both too.
- **Interchanges.** The first highway each stretch crosses gets a diamond interchange.
  - For each direction there is an off-ramp before the bridge, teeing into the highway with a stop sign, and an on-ramp after it.
  - Exit numbers count miles along the route.
- **Signs.**
  - Green guide signs ahead of each exit (the exit number tab, the highway and the town it leads to, NEXT RIGHT), and an EXIT sign in the gore.
  - Interstate shields with the direction at the foot of each on-ramp, and reassurance shields along the way.
  - The shield is the game's own design: a blue badge with a red crown.
- **Traffic.**
  - Cars drive the interstates at about 120 km/h. They take the exits and on-ramps and never go the wrong way: carriageways and ramps are one way.
  - Nobody walks on them. An interstate meets only its own ramps; every other road crosses over or under.
- **The rest of the world makes room.**
  - Country lanes no longer cross an interstate, and lakes keep off them.
  - Rail lines bridge over them, as they do over highways.
  - Utility poles stay clear. Interstates show on the map (blue) and in the far view (both carriageways).
- New test: `packages/shared/tests/interstates.test.mjs` (4).

## v18.3 — City glow

Towns light up the night haze above them, so when you fly at night you can see where the cities are long before they're drawn.

- **A teal dome over every town, out to 14 km.** That's more than twice as far as the farthest towns are drawn (6.2 km), so on a night approach the glow comes into view first and the town builds up underneath it.
  - Cities glow brightest and widest, then towns, airfields and villages. The metro's cells add up.
  - An overcast sky throws back more light. Fog and rain smother the glow at range.
  - It starts as the day fades and is at full strength by night. By day nothing is drawn and it costs nothing.
- **Haze around a town you're looking at from outside.** A faint glow lies over the drawn town too, and covers the line where the land cuts the dome off.
- **Glow along the whole horizon inside a town.** When you're among a town, its glow wraps all the way round you.
- **Cheap to draw.** The glow is painted at quarter size, then smoothed over the frame. Painting it takes about 1–2 ms a frame in the headless test browser.
- New test: `apps/client/tests/glow.test.mjs` (3).

## v18.2 — Same city, every time

Two bugs that only showed when you typed a seed on the title screen, plus a spawn fix.

- **A city built after another is the city built fresh.** The title screen builds a random city; typing a seed then built the second city in the same page. Many of the world's lookups (stations, rail lines, lakes, rivers, metros, town outlines, wind farms, byways) were remembered from the first city and never cleared.
  - Stations stood at the last city's height. A platform could hang 20 to 30 m in the air with its escalators starting nowhere near the ground, or sink below it.
  - The city could even differ from the same seed loaded from a link. Now every one of those lookups is cleared when a new city is built, and the client drops its recorded terrain cells and city styles too.
- **You always start at Port Meridian's airport.** The airport car park was only laid out when a downtown street ended within about 260 m of the station. That failed in about 40% of seeds (`olive-comet-40` is one), and you started downtown instead. A metro airport now always gets its car park beside the station, with the airport drive running from the nearest street end, however far.
- The radar's district name stays on one line (long names such as the international airport ran into the RADAR label).
- New test: `packages/shared/tests/rebuild.test.mjs` (3).

## v18.1 — Signs

The cities get their signage, and each city has its own way with it.

- **Each city's style.** Rolled from the town's name, so the same in every game. A metro's cells share one style.
  - **Street-name blades:** green, blue, brown, black, or white with black letters.
  - **Signals:** on corner posts; on mast arms reaching over the lanes, with the cross street's name on the arm (Port Meridian); or hung from span wires over the middle of the junction, with name signs hanging beside them.
  - **Traffic signs:** US style (SPEED LIMIT rectangles, YIELD, ALL WAY plaques, yellow diamonds) or European style (round speed limits with a red ring, blue crossing and no-through-road signs).
  - **Smaller things:** speed limits of 25/30 to 50; signal pole colour; how many billboards and how much graffiti.
  Villages mostly keep their signals on posts.
- **Street names.** Every street has a name, worked out from the road itself:
  - **Downtown grids:** numbered streets one way (1ST ST, 2ND ST…) and MAIN, MARKET, BROAD, HIGH… the other.
  - **The metro's avenues:** numbered too (12TH AVE).
  - **Everything else:** trees, birds, flowers and landmarks with a suffix for the road: ST, RD, LN, DR, WAY or PL; AVE, BLVD or PKWY for the main roads; CT or CL for a cul-de-sac.
  The names are on a post at a corner of each junction, two blades crossed, or overhead where the signals hang over the road.
- **Traffic signs.**
  - **Junctions:** a STOP (or YIELD) at the end of every T-junction; an all-way stop where two local streets cross (US-style cities only); the lesser road stops where a local street crosses a main road.
  - **Along the roads:** speed limits a little way into each road, facing the traffic that's just turned in; crossing signs either side of every zebra crossing; DEAD END (or NO THROUGH ROAD) at the mouth of every cul-de-sac street.
  - **City limits:** a sign with the town's name (and POP. or EST.) where each road enters a town; a big one on the main roads and highways.
- **Billboards** along the main roads and highways, set back and angled to the traffic, on one or two legs with a catwalk, floodlit at night. Sixteen invented brands, each with its colours, a logo and a line: MERIDIAN COLA, KESTREL AIR, HOLLOW PINE soda, ORCHID MOBILE, ZEPHYR MOTORS, WHARF 9 RADIO, COMET PIZZA and more.
- **Shop signs.**
  - **Trade signs:** the barber's turning red-white-and-blue pole by the door, the pharmacy's lit green cross, the pawnshop's three gold balls.
  - **Projecting boards:** other shops now and then hang a board over the pavement with their trade's icon: a loaf, a cup, a key, a book, a shirt, a flower, scissors, an apple, a bottle, a boot, a slice.
  - **Rooftop signs:** some downtown roofs carry big letters on a steel frame (UNION MUTUAL, HARBORLINE, THE CANAL HOTEL…), lit in colour at night.
- **Graffiti.** Eight procedural tags (bubble letters, outlines, highlights, drips) in a dozen colours. Big ones on warehouse and garage walls, low ones under the sills on other buildings, rarely on a house or a building's front, never across a shopfront; more in some cities than others.
- **Text on signs.** A new font atlas lets any sign carry words: street names, limits, brands, town names. The letters are drawn only up close (about 27 m for small signs, 95 m for billboards). Frame cost is about the same as v18.0 (within 1.5% more triangles).
- Tests: a new client test checks that every word any sign can show is in the font, that each city's style is its own (posts, mast arms and span wires, several blade colours, both sign styles) and shared across a metro, and that street names come out the same each time, with CT or CL for cul-de-sacs.
- Client-only: protocol 34 and generator 31 are unchanged, so nothing needs clearing.

## v18.0 — The cars update

Cars and trucks are now something you get into, not a box you vanish into.

- **Getting in.** Press E by a car and you walk to the driver's door, it swings open on its front hinge, you drop into the seat and it shuts behind you. Getting out runs the same backwards: the door opens, you rise out and step clear, and it shuts as you walk off. It all takes about a second. The game still puts you in (or out) the moment you press E, so you can drive off at once: the animation plays over that. Other players are animated getting in and out too.
- **People sit in them.** You, other players, and a driver in every traffic car (and police cruiser) sit in the driver's seat (left-hand drive), hands on the wheel. The seated pose is fitted per vehicle:
  - low and legs-out in the coupe;
  - upright in the compact;
  - high in the van, pickup, tow truck and box truck cabs;
  - the bus driver at the front.
  Heads clear every roof. Traffic drivers get varied clothes and skin tones. Parked cars, and cars someone has just left, are empty.
- **See-through glass, and a cabin behind it.** Windows are framed by real pillars and roof rails, in tinted, reflective glass you can see through on both sides, with a headliner above. Inside: floor, door trims, dashboard, seats with headrests (and a rear bench in the compact and coupe) and a steering wheel on its column.
- **Body detail.**
  - The driver's door is its own panel: outer skin, window, inner trim, handle.
  - Door handles on every door, and the compact's front door is the longer one, as on a real four-door.
  - The coupe's belt line sits lower, so its side glass is a proper 35 cm.
- **Scale.** Lengths, widths, roof heights and wheels were already true to life (a compact is 4.2 × 1.8 × 1.55 m, beside a 1.75 m person). They stay that way; what changed is that the car now reads at that size, with a person in it.
- **Cost.** Interiors and drivers are drawn up close only: 60 m for occupied and moving vehicles, 32 m for parked ones. Over a full car park that's 3–9% more triangles.
- Tests: new client tests check every road vehicle's cabin (the seat under the glasshouse, inside the body's width, head under the roof, wheel ahead, a door at least 0.8 m wide within the body), that the door opens past 57° and shuts again by the end of getting in and out, and that the seated and getting-in figures are wired in.
- Client-only: protocol 34 and generator 31 are unchanged, so nothing needs clearing and a 17.8 server still accepts an 18.0 client.

## v17.8 — Buildings at real scale: shopfronts, doors, houses

A fresh pass over how buildings look from the street. Much of the ground-floor detail was still sized for the early small-scale demos (1.3 m doors and storefronts, awnings at knee height), and every 2+ storey block had a lit shop band running round all four sides, houses included.

- **Shopfronts only where shops are.** A storefront is now on the street side of commercial buildings only:
  - **Where:** most of downtown, about half of uptown, the odd corner shop on residential streets, very few in the suburbs.
  - **Never** on a house or a pitched-roof block.
  - **Corners:** downtown and uptown, a shop turns the corner onto the side street.
  - **Store parcels:** stores, strips and malls keep theirs on the front.
- **Real shopfronts.** The full 2.9 m ground floor, split into 5–8 m units divided by stone piers. Each unit has:
  - a polished stall riser and display glass on slim mullions, with stocked shelves behind;
  - a recessed glazed door with a push bar;
  - a fascia with the shop's name (BAKERY, DELI, HARDWARE, PHARMACY, LAUNDRY, …) in letters that light up at night;
  - on about half, a fabric awning at 2.1–2.4 m with a valance and closed ends.
  A cornice caps the ground floor. After dark most shops are lit warm inside with the stock still visible; some are closed.
- **Houses look like houses.** A new painted lap-siding facade has one trimmed six-over-six window per bay, shutters on some and a trim board at each floor. Each house has:
  - a panelled front door in a painted frame with a fanlight and knob, under a small porch roof on two posts;
  - a wall light by the door;
  - a concrete foundation;
  - on the gables, white rake boards and a louvred attic vent;
  - a brick chimney on most.
  Terraced rows stay brick.
- **Brick blocks.** A pair of tall sash windows per bay (in place of one wide window), each with a stone sill, a soldier-course brick lintel, a meeting rail and blinds or curtains. Bricks are finer with softer mortar, there are faint rain streaks under the sills, and a stone plinth runs along the foot of the walls.
- **Entrances at real scale.** Doors are 2.1–2.3 m tall. Flats get a glazed double door with a transom light, a metal canopy with a downlight and a wall lamp.
- **Windows fit the walls.** Each wall now holds a whole number of bays, symmetrical from corner to corner, instead of the window grid being cut off at the edges. Doors sit between window bays rather than over a window.
- **Far view matches.** The distant-building shader draws the same paired windows and the new house windows, with the same bay fitting, so buildings don't change as they come closer.
- Client-only: the world generator and protocol are unchanged (protocol 34, generator 31), so nothing needs clearing. Client tests updated for the new facade layer.

## v17.7 — No more steps in the land between metro cells

- **Fixed: invisible walls on hills inside the metro.** Where the cells of a metro meet (Port Meridian, East and South Meridian), the land had a sudden step of 1–10 m along dead-straight lines 260 m either side of each seam. The terrain and the road over it were drawn smoothly across the step, so a car hit it like a wall from the low side and dropped off it from the high side. The cause: each town levels its land toward its own height, fading out past its edge, but a metro cell has no edge on the side where it joins its neighbour. Its levelling ran on into the next cell at full strength and stopped dead 260 m in. Each cell's levelling now fades out smoothly by 260 m past its own boundary. On the spawn seed the old code had 106 such steps across the metro and on tidal-quarry-87 146 (up to about 5 m along a seam, over 10 m where seams cross). Now there are none.
- The fix only changes the land within 260 m either side of a seam (it is a little less flattened there now), but anything built there sits on the new ground.
- Tests: a new check walks across every metro seam and fails on any step.
- **Protocol 34, generator 31:** the land changed, so client and server must both be 17.7. Clear race and jump records and ghosts (README → Upgrading).

## v17.6 — Streets that tie together

City streets now join up the way real ones do from the air, instead of the old stubs and swoops off the main roads.

- **The metro's superblocks** (the 240 m squares between avenues) each get a street pattern, picked by how far into the city they are and a roll of the dice:
  - **Grid**, toward the middle: two through-streets across and one along, making blocks about 80 m on a side.
  - **Ladder:** three parallel through-streets about 60 m apart, joining avenue to avenue.
  - **Spine:** one through-street down the middle, with cul-de-sacs branching off it.
  - **Crescent,** out in the suburbs: a loop in from one avenue and back out onto it, with a cul-de-sac in from the far side.
  The streets run nearly straight, with just a little drift. The old curving dead-end stubs are gone.
- **Dead ends get joined.** After the network is laid, two dead ends that nearly meet and roughly face each other are joined with a smooth curve. A dead end pointing at a street close ahead runs on into it. The loose ends of downtown's grid now reach the avenues around it.
- **Cul-de-sacs.** Whatever is still a dead end finishes in a classic turning circle: a ring of road around a planted island with a tree, kerbs and sidewalks on both sides. Up to six houses go around the outside, each facing the circle. At the edge of town the street is cut back to where the houses are, so it doesn't end in a ring out in the fields. Around an airport the lots are depots and sheds rather than homes.
- **Gentler streets.** Town side streets bend about half as much as before (no more swooping S-bends), and the plain links between districts keep their sweep.
- **Denser frontage.** House lots along local streets now sit close together (lot width plus about 1.5 m, where it used to be 18 m or more) and are skipped less often, so suburban streets are lined with houses the way aerial photos show them.
- **Zoning by the airfield.** Anything within about 100 m of an airport is treated as works and sheds whichever district it's in, so the denser streets don't put homes against the runway fence.
- Numbers across the six towns around Port Meridian: dead-end streets down from 2,371 to about 100, with 370 or so now finishing in cul-de-sacs; buildings up from 17,100 to 23,000; houses up from 4,100 to 5,600.
- Tests: a new street test checks that dead ends are rare and none nearly meet another, and that cul-de-sacs are closed rings joined to their street with houses around them and nothing built on the circle. It also checks that most streets go through, that few streets swoop, and that Port Meridian has its homes.
- **Protocol 33, generator 30:** the streets and everything along them have moved, so client and server must both be 17.6. Clear race and jump records and ghosts (README → Upgrading).

## v17.5 — Faster on foot, a proper player figure

- **Speed.** Walking is now the old run, a brisk 6.2 m/s jog (was 3 m/s). Running (hold Shift) is a real sprint at 11.5 m/s (was 6.2). The sprint has its own longer stride, about 5.2 m per cycle at full speed against 3.8 m at the walk, so the legs open up rather than just pedalling faster.
- **The player figure.** Players are now drawn as people rather than pedestrians, at GTA III-era detail and with an original look:
  - **Clothes:** an open zip jacket in your player colour (others see you in your colour, as before) with a ribbed hem, turned-up collar and cuffs, a white tee showing in the opening, a belt with a buckle, jeans with hems over tan work boots with dark soles.
  - **Shape:** rounded shoulders, mitten hands with thumbs, a proper neck.
  - **Head:** a skull and jaw with a shadow of stubble, ears, a short crop with a hairline, and a face (eyes, brows, nose, mouth) that shows from the front.
- **The gait** runs from the jog to a full sprint: the body leans in more the faster you go, the knees drive higher, the arms pump harder with the elbows bent further, the shoulders counter-turn against the hips, and the boots tip up on the swing. Other players get the same figure close up; further off they keep the simpler model, as pedestrians do.
- **Protocol 32:** foot speeds are part of the shared physics that client prediction and server must agree on, so client and server must both be 17.5. The world generator is unchanged (no need to clear records).

## v17.4 — Walk-in stations

The express stations are now places you walk through, in the style of an elevated BART station: in through the hall, a ticket from a machine, up the escalator, wait on the platform, and step aboard when your train is in.

- **The hall.** Under the middle of the platforms, the full width of the station: glass walls on mullions, two entrances in each long side (lit red bands over the doors), a pale terrazzo floor, lit ceiling panels, a row of fare gates, and ticket machines by the west doors. It's open inside now: you walk in and the camera follows you.
- **Escalators and stairs.** Each island has a well over the hall with an up escalator, stairs and a down escalator side by side, behind glass balustrades with black handrails. The escalators carry you along at 0.6 m/s if you just stand on them (walking up them is quicker). Glass rails go round the opening up top.
- **Spacious island platforms.** 10–11 m wide, 1.2 m above the tracks, with a dark granite edge and a yellow strip, on a 220 m deck. A long butterfly canopy over each island stands on a row of columns down its middle (a pair where the well opens), with strip lights underneath and lit lamps after dark. The waiting areas have back-to-back benches between the columns and two glass windscreen shelters with benches on each island. Hanging departure signs glow amber, and every island has its own ticket machine. The platform edges and ends hold you back from the tracks.
- **Tickets from the machines.** At any ticket machine, in the hall or on a platform, **E** opens the ticket menu: each destination with its **platform number**, the line, next departure, distance, journey time and fare. Buying no longer moves you anywhere: you walk to your platform. On a platform the HUD shows that platform's departures ("in now, leaves 1:16"). With a ticket it shows your platform and when your train pulls in and leaves.
- **Boarding.** Your train pulls in at least 45 s before it leaves. Stand on its platform beside it and **E** boards you, with the doors closing at departure. Miss it and your ticket moves to the next train from the same platform. The J menu cancels a ticket for a refund, or skips the trip (or, once aboard, the rest of the ride).
- **Arriving.** You step out onto the destination's platform beside your car, then take the escalator down and walk out through the hall. The station layout comes from the line network alone, so its platforms, escalators and hall walls are there to walk even before the town around it has been generated, as in a solo game.
- **Taller trains.** The cars stand about 15% taller, so at the platform they're the right size next to a person. Track centres are now 6 m apart (were 9 m), which leaves a 30 cm gap between train and platform edge.
- Tests: two new rail tests. One walks a person in through the doors, across the hall, up the escalator and along the platform: the edge holds, standing on the escalator carries you up, and the hall's end wall stops you. The other buys a ticket at a machine (which shows platforms), cancels and rebuys, can't board before the train is in, boards when it is, rides, steps out on the far platform at platform height, and checks that a missed train rolls the ticket over.
- **Protocol 31, generator 29:** the stations are rebuilt and the ticket messages changed, so client and server must both be 17.4. Clear race and jump records and ghosts (README → Upgrading).

## v17.3 — Industry round the airports

Towns now have zoning around their airports: the land round the field is almost always industrial, and that's where the new heavy industry stands.

- **Zoning.** Every city with an airport, nine towns in ten and six villages in ten get works districts along the airport's town side and off both its ends, all under one name (… INDUSTRIAL PARK, … WORKS, … TRADING ESTATE). They keep clear of the airport drive and, at a metro, the station strip. The industrial yard goes beside the field when it fits. Streets in those districts get their own mix of parcels, heavy industry and distribution first, and about half of their plain buildings are single-storey sheds with sawtooth roofs. Around Port Meridian's airport (downtown aside), over 40% of the buildings within 150 m are now industry.
- **Works with smokestacks.** A long sawtooth-roofed shed, with glazed north lights that glow warm after dark and loading doors with trucks at them. Beside it stands the boiler house with one to three tapered chimneys, 30–62 m tall, banded red and white at the top, with a pipe rack running into the shed.
- **Grain mills.** One or two rows of tall concrete silos with low cones on top, the elevator headhouse standing over them (slit windows, a cab on top), and a covered conveyor gallery on trestles down to the mill shed by the road.
- **Chemical plants.** Control building by the gate, then a main pipe rack (silver, yellow gas line, red fire main), distillation columns with platform rings and a ladder cage, pressure spheres on legs, storage tanks, and a flare stack with its gas flame burning at the top.
- **Tank farms.** Two rows of big storage tanks inside a concrete bund, pipes along the rows, a pump house by the gate.
- **Distribution warehouses.** Big sheds with a long row of loading doors and trailers backed up to them.
- **Smoke.** Most stacks smoke: puffs leave the top, rise and spread as they drift downwind with the weather's wind, white steam or grey smoke depending on the stack, dimmer after dark. The plumes come from the clock, not from particles, so you see them from kilometres off, over the far towns too. Flares flicker. At night stacks carry red obstruction lights (the top one blinking), columns and headhouses a red light on top, and flares glow orange.
- **At a distance** the new round shapes (stacks, columns, silos, spheres, flares) keep their silhouette as prisms in the far layer, without lit windows. Near, the new models keep their full detail out to 400 m (other models switch to blocks at 100 m), and pipe racks and conveyors show out to 2.4 km.
- **Lights fixed:** the express trains' head and tail lights and the station canopy lights now actually glow at night. They were being darkened like any other surface.
- Tests: an industry test checks that Port Meridian's airport has its works districts and yard, that over 40% of the buildings round the field are industry, and that stacks, mills, columns, spheres, flares, tank farms, a chemical plant, pipe racks and distribution warehouses all appear, clear of the roads and with no roof clutter.
- **Protocol 30, generator 28:** towns round their airports are laid out anew, so client and server must both be 17.3. Clear race and jump records and ghosts (README → Upgrading).

## v17.2 — No express lines over runways

- **Airports keep clear of the lines.** A town airport tries its four candidate sites in its own order and takes the first that's free. Until now that check ignored the express lines, which keep off those sites where they can but can't always avoid all four. A town now skips any site an express line passes over, and one is always left: on the network around Port Meridian, 7 of 168 town airports had a candidate site crossed by a line and none had all four. In 17.1, Granite Airpark, Juniper Airpark and Granite Port each had a line running over a runway; they now sit on clear sites. Metro (international) airports were already clear: each is laid out beside its own station, and the lines leave along it.
- Tests: the rail test lays out every town with a candidate airport site a line touches and checks that it still has its airport and that no line passes over a runway or taxiway.
- **Protocol 29, generator 27:** those towns' airports (and the streets and buildings around them) moved, so client and server must both be 17.2. Clear race and jump records and ghosts (README → Upgrading).

## v17.1 — Track on the ground, viaducts in town

The express lines no longer ride high across the whole country. They're up on the viaduct through the towns, at the stations and over roads, and on the ground everywhere else. And you're never left stuck on a platform at the end of a ride.

- **At grade in the country.** Outside towns the track runs on a ballast bed laid on a smoothed line of the land, held to 4%, and the land is graded to it, in cuttings and on embankments with slopes about 1:2.5, the same way the highways are graded. The near view draws the ballast shoulder, both tracks and the overhead line; from far off it's a ballast-coloured strip.
- **Up where it has to be.** Through every town's footprint, plus a 40 m margin, the line is on the 11 m viaduct with the streets passing under. It's also up at the stations, over every highway and country lane it crosses (a short bridge with its deck 8 m over the road, about 5.6 m of headroom, on embankment approaches), and wherever a road runs close alongside, so the earthworks never cut into a road's bed. It's up as well where it flies over another line (17 m above that line's deck), and across a valley too deep for an embankment (over 7 m). Leaving a town it ramps down to the ground at 4%. On the network around Port Meridian about half the length is at grade; about two thirds of the viaduct is over towns.
- **Tunnels with portals.** Where a cutting would go deeper than 15 m the line goes into a tunnel, with a concrete portal at each end. The ride camera stays above the hill while you're underground.
- **Piers only under the viaducts**, out to about 3 km in the distance.
- **No more stuck on the platform (solo).** In a solo game your browser generates the destination town itself, much more slowly than a server, and arrival used to hold you on the platform until that town's station hall existed. Skipping the ride, where nothing there has loaded at all, made it worse. Now you step off at the hall door if it's there. If not, you're set down on the ground beside the platforms, on the town side of the strip under the station, which is kept clear of roads and buildings.
- **Smoother streaming.** Each express line is now worked out a step at a time inside the streaming budget, rather than in one go of up to about 0.8 s, including the lanes along it (one at a time). The prefetch also covers lines from stations further away whose track passes nearby. The longest single step is now about 40–80 ms, like the rest of world generation.
- Tests: a rail test checks that stations are up, that the bed sits on the graded ground (within 0.2 m) wherever the line is at grade, that a good share of the network runs at grade, and that every road crossing is a bridge with clearance. The highway grading test passes again, now that rail earthworks never reach a road.
- **Protocol 28, generator 26:** client and server must both be 17.1. Clear race and jump records and ghosts (README → Upgrading).

## v17.0 — High-speed rail between the metros

Express lines now link the big metros, from stations beside their international airports, and you can ride them.

- **The network.** Every metro core has a station. Each one links to its nearest neighbours: a line joins two stations when no third station sits closer to both (a relative-neighbourhood graph), up to 45 km apart, at most four lines a station and always both ways. Around Port Meridian that's 28 lines and 18 stations within 120 km. Lines are named by their towns: SIGNAL – MERIDIAN EXPRESS, MERIDIAN – QUARRY EXPRESS. Like the highways, everything is a pure function of the seed: every player and the server see the same lines, and the server only works out the stretches near someone.
- **Stations by the airport.** A 110 m strip is kept free between the downtown grid and the international airport, and the station stands in it: a 220 m elevated deck with an island platform for each line, a long canopy on columns (lit along its fascia and underneath after dark), and the ticket hall underneath. The hall is tinted glass in a frame of mullions, with a white fascia and the red sign band, and an entrance canopy over lit doors facing the airport drive. The airport drive was moved to suit, and Port Meridian's airport has moved to a new site to make room.
- **Built like real high-speed lines.** Each line runs on a viaduct deck 11 m up, on concrete piers every 32 m, with two tracks on ballast, parapets and overhead line masts every 50 m with their wires. Every bend is at least about 2.5 km in radius: each line leaves its platform straight, then takes the shortest arc–straight–arc path to the other station's lead, bowed sideways round town centres and airports where that's cheaper. Grades stay at 4% or less: the deck follows a smoothed ridge of the land and goes through hills (no piers there) rather than over them. Where two lines cross, the later one flies over the other, 17 m higher on 4% ramps. Buildings, trees, poles and wind turbines keep out of the corridor; the piers keep off the roads, runways and airport.
- **The trains.** Six-car high-speed sets (153 m), white with the line's own colour along the side, a long tapered nose at each end, a dark window band (lit warm at night), bogies, roof gear and white headlights and red tail lights. They run on a shared timetable that every player sees alike: a departure from each end of every line every 4 minutes, accelerating at 2 m/s² to **360 km/h**, a dwell at each platform and a crossover at the ends. Far off, the deck is a plain strip to the horizon (with its piers out to about 3 km) and the trains are simple boxes, so you can watch one cross the country from a hill or a plane.
- **Riding.** Walk to a station's door: the prompt names where its trains go. **E** opens the departures board: each destination with its line, minutes to the next train, distance and journey time, for **$30**. Buy a ticket and you're on the island platform beside your train. The J menu then has **CANCEL TICKET** (refund, back at the door) and **SKIP THE RIDE**. When it leaves, the camera rides along behind your car of the train (the mouse looks around), the HUD reads HIGH-SPEED TRAIN with its speed (up to 360 km/h), and the objective line shows the line, destination, speed and time to arrival. At the far end you step out at that station's door. A ride between neighbouring metros takes about 3½–5 minutes.
- **On the radar.** Lines are drawn in their colours on a dark casing, stations as white bars along their platforms, trains as moving white dashes.
- **Streaming.** The rail skeleton for the stations around you is worked out ahead of need inside the streaming budget, as the water and lanes are. The first world build is about a second slower; after that there's no extra cost, and the triangle count in busy views is unchanged.
- Tests: a rail test covering two-way links, stations beside their airports, bends over 1.5 km, grades of 4% or less, decks at least 15 m apart at crossings, 300+ km/h runs both ways, the hall, door and piers clear of roads and buildings, and a ticket bought, cancelled, bought again and ridden to the next metro's door. The town-fill, footprint and far-record tests now leave the viaduct piers out, since piers stand on verges and in the open country by design.
- **Protocol 27, generator 25:** client and server must both be 17.0. Clear race and jump records and ghosts (README → Upgrading).

## v16.9 — The countryside: lanes, hamlets, poles and wind farms

The cities had all the attention; between them there were only the lattice highways, fields and the odd farm. Now there's a web of country lanes, hamlets where they meet the highways, power lines along the roads and wind farms on the open ground.

- **Country lanes.** Each square of the settlement lattice (bounded by the four highways that join its corner towns) gets none, one or two lanes (fewer in dry country): a 6.4 m two-lane road from a point on one side's highway, across the farmland on a gentle S-curve, to the opposite side's. Both ends are T-junctions with the highway. Two lanes in a square run the same way and keep 120 m apart, so lanes never cross each other or a highway except where they join it. They keep 40 m outside a town's built-up footprint and off its airport sites (they may pass through a box's rural margin, where the town keeps them clear and its outskirts streets can join them), round lakes and playas, and across rivers on an embankment. About three squares in four have one in the area around Port Meridian.
- **Graded like the highways.** A lane has its own smoothed height profile with the land graded to it; its ends are pinned to the highway's own graded height and ease off over 220 m, so junctions are flush (no step) and grades stay under about 8% even in the hills. Lanes are graded before the highways, so a highway's bed keeps exactly its level across a lane's mouth.
- **Lanes are skeleton roads**, like the highways: pure functions of the seed and lattice, each its own streamed unit, named (FERRY ROAD, LANTERN LANE, CHAPEL RUN…), on the minimap and drawn far off as strips. Traffic is sparse on them: most spawn spots on a lane are passed over.
- **Hamlets.** Where a lane tees into a highway, a little under half the time, a few houses line both roads near the corner, and often a chapel (with its steeple), a gas station or a diner stands on it.
- **Utility poles.** Wooden poles (9.6 m; 11.8 m beside highways) every 44–50 m on one side of every lane, most country routes and some highways, a crossarm across the road and three wires sagging to the next pole. They're placed from the road's own line (towns, water and junction mouths are known to every unit), so a wire crossing a chunk border meets the same pole on the other side. Wires turn to face the camera and stay about a pixel wide far off.
- **Wind farms.** About one lattice square in six away from the metros has one: one or two staggered rows of 3–9 turbines across the wind, clear of towns, roads and water. Each is an 80 m tapered tower (solid: mind it in a plane), a nacelle into the wind, three 45 m blades turning at about 15 rpm, and at night a red light on top blinking with the farm. Inside 880 m they're drawn in full; past that from the skeleton, so you see them on the horizon from several kilometres away.
- **Hay bales.** Round bales lie in loose rows on cut hay fields and on about a third of the wheat.
- **Streaming.** Lanes, wind farms and road grading are worked out ahead of need inside the streaming budget (alongside the water), each lane check is cheap (lakes tested directly, every 18 m, cheap tests first), and the streaming list only counts lanes already worked out, so a new square never stalls a frame. Long generation slices stay in line with 16.8 (a few of 30–40 ms in a 40 km flight, none over 50 ms outside the first load).
- Tests: a countryside test (lanes tee into highways at both ends, flush, never near each other; poles 40–52 m apart; wind farms clear of roads with solid 80 m towers). The roof-landing tests now pick a roof with 20 m clear around it (the world no longer has one with 30 m near the spawn).
- **Protocol 26, generator 24:** client and server must both be 16.9. Clear race and jump records and ghosts (README → Upgrading).

## v16.8 — Less blocky: shape from depth, bevelled corners

The first step from flat, box-built shading toward a GTA3-to-GTA4 look. Every face used to be lit as one flat plane and every corner met on a hard edge.

- **Ambient occlusion.** The finishing pass rebuilds each pixel's position from the depth buffer and takes twelve samples in the hemisphere over its surface. Creases, the undersides of awnings, cornices and ledges, and the foot of every wall where it meets the ground darken softly. It is limited to the near range (fading out by about 250 m), weaker at night, and rotated in a 4×4 pattern that the blur averages away (no grain).
- **Edge shading.** From the same depth, how the surface bends two pixels either side: convex edges catch a little light and concave ones darken, so box corners, kerbs and ledges read as slightly rounded instead of razor-cut. Silhouettes (depth jumps) are left alone.
- **Its own pass and a depth-aware blur.** Both go into a shading target first, then get a 4×4 blur that only mixes pixels at similar depth, so nothing bleeds across a silhouette. The first version showed last frame's shading as a ghost image: the target was still bound for reading while being drawn into, which WebGL refuses. Fixed by unbinding it first.
- **Bevelled building corners.** Within the near range each building's four vertical corners are chamfered (2–5.5 units, 3% of the shorter side): the walls stop short and an angled face in the wall colour closes the gap, with its foundation, and the brick blocks' ledges between floors wrap around it, meeting the wall ledges exactly.
- **LOOK** now cycles FULL (shading + smoothing + haze), SMOOTH EDGES (smoothing only, the cheap setting), SHARP.
- **Cost:** on the 2-core emulated GPU used for testing, FULL costs about 17% more frame time than SMOOTH EDGES at street level; on a real GPU about 40 depth reads per pixel, around a millisecond at 1080p. The bevels add one or two faces per visible near building.
- Debug hooks for the screenshot harness: `__pm.postDebug` (2 shows the shading factor, 3 depth bands).
- Client-only: protocol 25 and generator 23 are unchanged.

## v16.7 — Soft edges and distant haze

A cheap finishing pass for the GPU renderer, to take the hard edge off the polygons and let distance read as distance.

- **The scene renders offscreen** into a 4× multisampled target (the canvas had multisampling before; now the frame's colour and depth are resolved into textures), and one full-screen pass finishes it.
- **Smoother edges.** FXAA runs on top of the multisampling: it smooths what MSAA can't reach (the cut-out edges of trees and fences, fine window lines, shading edges) and the stair-steps left when the dynamic render scale drops in heavy scenes. Flat areas and single bright pixels are left alone.
- **Atmospheric softening.** Past about 400 m each pixel is softened by a small gaussian that grows to about a pixel by 3 km. It mixes only with samples that are themselves far, so near edges stay crisp and never smear into the skyline behind; the pixel keeps most of its own weight (a touch, not a smear). Anything brighter than its surroundings (street lamps, lit windows, beacons) keeps its sharpness, and at night the softening is halved, so the lights carry the view and the dark gaps pick up only a faint glow. As a bonus, it dissolves the dithered checks where the far blocks cross-fade.
- **Heat shimmer.** On a sunny day in clear air (none in fog, rain, storms or at night), distant rows sway sideways by a fraction of a pixel, slowly, more toward the horizon.
- **LOOK setting** on the start menu: SOFT + HAZE (default), SMOOTH EDGES, SHARP. Saved per browser.
- **Cost:** one full-screen pass of about a dozen texture reads (more only on distant pixels), well under a millisecond on a real GPU. If a driver can't build the multisampled target the pass runs without MSAA, and if it can't build any target the scene draws straight to the canvas as before.
- Client-only: the world, protocol 25 and generator 23 are unchanged.

## v16.6 — Airports by region

The plane from the early versions was still parked at the start of every runway, in the way of anyone taking off or landing, and every airport was the same 740 × 230 m copy: one runway, a terminal, a tower and two hangars in the same places.

- **The runway plane is gone.** Nothing is parked on any runway now; aircraft stand on the apron, at the piers or on the helipads.
- **Three sizes, by region.** Each 4 × 4 block of the lattice (12 km, the metros' blocks) is a region with one jet airport:
  - **International** at a metro's core: two staggered parallel 840–920 m runways, each with its taxiway; a terminal hall (a taller centre block between two wings) with two to four piers out across the apron and airliners parked down both sides of them; an 11–14 storey control tower; cargo and maintenance sheds with a small-aircraft apron in front; helipads; a big car park. About 1 km × 420 m.
  - **Regional** at one city in each region without a metro: a 600–680 m jet runway and full taxiway, terminal and tower, two to four hangars, sometimes a cargo shed and a fire station, helipads, the apron stunt ramps where there's room.
  - **Small fields** at every other city (named "… AIRFIELD") and every airfield settlement: a 340–480 m strip (an airfield's own 440–560 m), 20–24 m wide, with a taxiway along part of it, a club house, one to five hangars or a row of T-hangars, sometimes a small tower and a helipad, one to three light aircraft and now and then a business jet.
- **No two alike.** Each airport rolls its own layout: runway length and stagger, which end the buildings start from, their order, number, sizes and colours, where the tower stands, how many helipads, what's parked where.
- **Lighting to match.** Small fields have runway edge and threshold lights and PAPI only (no centreline, touchdown zone or approach lights); the jet runways keep the full set, on each runway at an international. Floodlight masts stand where each layout leaves room.
- **Parked aircraft stay visible from the air** out to about 600 m (they used to drop out with parked cars at 250 m).
- Port Meridian's airport is now **Port Meridian International**; you still start in its car park.
- Test tidy-up: the street-lamp test now checks the overall share of lamps off their area's kind (8%) rather than holding every area to 80%, which a single street could tip by chance.
- Test tidy-ups for the new layouts: the roof-landing tests pick a free-standing building (the biggest flat roof is now a terminal section joined to its wings), and the police-jacking test parks your coupe out of the way (arriving units now come up that street and could shove it into reach).
- **Protocol 25, generator 23:** client and server must both be 16.6. Airport grounds changed size, and town layouts shifted around them: clear race and jump records and ghosts (README → Upgrading).

## v16.5 — Organic town edges

From the air, towns read as rectangles: their streets, houses and the land they're levelled to all ran out to the edges of each town's box and stopped on a ruled line.

- **Each town has a footprint inside its box.** The outer sides waver inward (by 6–18% of the town's size, with straight stretches here and there and the odd side straight all along) and the corners are rounded. Sides one metro cell shares with the next stay whole, and no side reaches the town centre or the airport sites.
- **Houses and lots** keep inside it and thin out raggedly over the last 40 m, in clumps, so the edge of the built-up area is soft rather than drawn.
- **Side streets** may run a little past the edge (25 m), no further. A metro's avenues stop at the edge, and its shopping-centre blocks stay inside. Main roads and the downtown grid are unchanged, so every town still meets its highways.
- **The plateau** a town is levelled to, and the metro's built-up ground tint (now fading over 250 m), follow the footprint too.
- Towns have about 20% fewer outer-suburb buildings (the cut-in edges were mostly suburbs); downtowns, airports and the metro seams are untouched.
- **Protocol 24, generator 22:** client and server must both be 16.5. Town race routes and stunt ramps moved: clear race and jump records and ghosts (README → Upgrading).

## v16.4 — A horizon the sun can set behind

- From the air the sun set behind a line in the haze above the land. The sky ended at eye level (the horizon of an endless plane) but the drawn land stops at its far edge (about 6 km up high), which from any height sits lower on screen, and the strip in between was painted in the sky's own horizon colour, so it read as sky.
- That strip is now painted as distant land fading into haze, starting from the land's colour at its edge (the lowest edge across the view, smoothed in flight) and a shade darker than the sky. The horizon stays at eye level, dipped slightly for height as on the real Earth (about 1° at 800 m), so the sun sets on time, behind land, a little later the higher you are.
- The band is strongest at dusk and night, faint in daytime haze, and not there at all when the land's edge is lost in fog. Stars, clouds, lightning and the painted distant ranges keep to the new horizon.

## v16.3 — Distant lights as points

- Street lights in the far distance used to be drawn "fewer but bigger": as they were thinned out with distance, the ones left were enlarged to make up for it, up to squares of five or six pixels at the horizon that seemed to shrink as you flew closer. Now every far lamp keeps its own size with a floor of one rendered pixel (at any resolution scale), so far off it's a single point of light and it only grows as you come in.
- Far lamps are thinned out a little less with distance (they're small now), so a distant town reads as a carpet of points rather than a scatter of blocks.
- Aircraft warning lights, tower crowns and airport lights are unchanged.

## v16.2 — Smoother around the metros

A performance pass. Around the big cities, solo play had two kinds of lag: frames that were simply heavy, and stalls of up to half a second whenever a metro cell was being built. The world itself is unchanged: everything generated (buildings, lots, props, road pieces, junctions, lanes, ramps, races, parked cars) was checked to be identical to 16.1.

- **No more generation stalls.** World generation now pauses every few milliseconds (it used to run single steps of up to 0.6 s while building a metro cell), so streaming keeps to its per-frame budget. The worst generation step went from 596 ms to about 45 ms in the sandbox.
  - Fixed scans that grew with the square of a city's size: props were checked against every lamp and parked car of the unit, scattered trees against every lot, and pavement widths against all nearby road samples once per test point. A metro cell now builds in about 3.7 s of CPU instead of 4.3 s.
  - Lakes and rivers (16.1) are worked out ahead of need inside the streaming budget, instead of inside whichever step first touched the terrain nearby (that cost up to 0.2 s at once).
  - Units dropping out of range are removed together in one pass, and the ground-surface cache now forgets only the area a unit covered (it used to forget everything, so the simulation's ground queries all missed after every load).
  - Laying out street litter for a newly loaded metro cell (0.2–0.4 s at once) now happens in the background, and litter works out its height only when first seen. Minimap tiles keep showing while the world changes under them and redraw one every few frames.
  - The client gives generation whatever is left of a 60 fps frame (5–10 ms), and 12 ms when the ground right where you are is still missing, so cities still fill in promptly when flying in fast.
- **Lighter frames.**
  - Roads, terrain cells and building shadows don't change, so they're now built once and replayed (refreshed gradually as the sun moves), instead of re-sampling the terrain for every corner each frame.
  - Drawing reuses its projected points instead of allocating new ones for every vertex (much less garbage collection).
  - The index of what's in view follows units as they load, instead of being rebuilt from scratch (100k+ items in a metro) each time any unit loads.
  - Simulation: parked cars stop re-sampling the ground once they've settled, and traffic more than 400 m from every player updates its pitch and roll every fourth tick (its height still follows the ground every tick). The sim tick is about half 16.1's: 2.4 ms against 5.3 ms downtown, measured side by side.
- **Measured in the sandbox** (headless Chrome on 2 cores, software GPU, so absolute numbers are several times a real machine's): per-frame CPU without GPU waits, 16.1 → 16.2.
  - Standing downtown: median 49 → 30 ms, 95th percentile 84 → 52 ms.
  - Driving through the metro: median 48 → 35 ms, 95th percentile 76 → 56 ms.
  - Flying low: median 55 → 44 ms, worst frame 732 → 217 ms.
  - Flying high at night: median 43 → 38 ms, worst frame 211 → 98 ms.
  - Pictures are unchanged: a pixel comparison of five views against 16.1 differs only where random traffic and pedestrians stand.
- **F3 performance readout** (or `?perf` in the URL): fps and frame time, and where the time goes (simulation, world generation, drawing the ground, far towns and objects, and waiting on the GPU). If the GPU wait dominates on your machine, the resolution is the thing to lower.
- `dev-tools/perf.mjs`, `frames.py` and `world-sig.mjs`: the frame-time harness and the world-identity check used for this release.
- Protocol 23 and generator 21 are unchanged: 16.1 and 16.2 clients and servers work together, and nothing needs clearing.

## v16.1 — Lakes, rivers and climate

The terrain had plenty of hollows that looked like they ought to hold water. Now they do, and the country around them is wetter or drier by region.

- **Climate regions.** A slow moisture field across the world (patches a few kilometres across) gives four climates: desert, dry, temperate and wetland. Port Meridian's surroundings are always temperate. The ground is tinted by climate (sand and ochre in the desert, straw in dry country, deep green in wetlands), woods are denser where it's wet and sparse where it's dry, lone trees likewise, and farmland thins out toward the desert.
- **Lakes.** Each corner of the town lattice (the open country between four towns) may hold a lake, with four more candidates around it. A candidate searches for the lowest ground nearby, away from towns and highways, grows rings out from it until the water would spill, and fills to just under the spill height, so the shoreline follows the land. Wetlands have many lakes, dry country few; in the desert they're dry salt pans (playas). From 140 m ponds to lakes about 1 km across (half are over 500 m).
- **Rivers.** Out of a lake's spill point: a river aims for a lower lake within 1.6 km when the land allows (otherwise it just runs downhill) and ends in a lake, a pond, or where it meets a town. Water never runs uphill; the river cuts its own bed where it has to (at most 2.2 m) and widens downstream (from about 2 m to 11 m, wider in wet country). Highways stay graded over them, on embankments.
- **Drawn near and far** with the far layer, as their own open-water material: a broad slow swell with ripples up close, glossy sky reflection, and dark water at night. Also on the minimap and map.
- **Wading.** A car driven into water deeper than about 40 cm slows hard (more the deeper it gets). Traffic never goes there; nothing is built in it.
- Countryside chunks keep trees, farm fields, woods and stunt ramps off water.
- Towns, their ramps and race routes are unchanged (checked against 16.0); about 1 in 14 countryside ramps moved or were replaced. Terrain lookups cost about 30% more; the server tick is unchanged (2.8 ms).
- **Protocol 23, generator 21:** client and server must both be 16.1 (README → Upgrading).

## v16.0 — Metros

Some places should be more than a city: a conurbation where towns have grown into each other and the space between them is all city. Port Meridian is now one, and now and then you'll fly over another.

- **Metro areas.** Neighbouring lattice cells (two or three: a pair, a line or an L) grow into one metro. Each cell is a city filling its whole 3 km cell, edge to edge with the next, all eased toward one level (a basin). The core has a big downtown (6–8 blocks a side), the others smaller downtowns of their own (3–5), named after the core (EAST MERIDIAN, SOUTH MERIDIAN). The airport is in the core.
  - An arterial grid: avenues every 240 m both ways (boulevards every third), aligned to the world so they run straight on into the next cell and join up there for traffic; curving residential streets branch off into every block. More districts and parks, and three superblocks per cell are kept open for shopping centres (two per cell).
  - The highways between the cells are four-lane urban freeways all the way.
  - The ground inside a metro is tinted dry suburban grey-beige (patchy), so from the air it reads as one city. At night it's a carpet of street lights in sodium and LED patches.
  - **Port Meridian** is always a metro: Port Meridian with East Meridian (east) and South Meridian (south). The lattice is cut into 4×4 blocks, each holding at most one metro (so they never touch), with 18% odds; about one cell in thirty is part of one.
- **Faster to build.** Building overlap checks during generation scanned every building (the building grid was left empty while a town was built); the grid is now kept live, with identical results. Road crowding and lot checks use growing grids too. A metro cell builds in about 1.6–3 s (render data included); Port Meridian's room builds in about 2.6 s on the server; a normal city builds about 20% faster than before.
- **Cheaper to draw.** Road pieces, buildings, trees, lamps and lots are indexed in 1.6 km cells, so a frame visits only what's in reach and in view (a metro cell has 33,000 road pieces). Far records are split into 4 km tiles. Far blocks under ~3 px fade out (were 2 px), and far street lights thin out from 6 km (fewer, bigger).
- Fixes: a plain building could land on a parcel's playground or patio (now lots are checked); police stopped half a block short of a suspect in a big downtown, steering straight at them through the buildings (they follow the roads until 26 m out); every airport's first helipad always has a helicopter.
- Server tick: about 3.4 ms (from 2.6 ms) with the metro's denser streets.
- **Protocol 22, generator 20:** client and server must both be 16.0. Port Meridian's ramps and races are new and some ramps elsewhere moved: clear jump and race records (README → Upgrading).

## v15.9 — Lights on the runway

Coming in to land, the airport was hard to make out: its pavement only appeared within about 900 m, a piece at a time, and at night the runway was dark. Now the field is there from the horizon and lit like a real one.

- **Airports at every distance.** The apron, runway, taxiway and helipads are drawn from the town's far record at any range, with coarser cells further out, the same rects near and far, so there's nothing to hand over. On the ground it looks as before.
- **Runway lighting** (at night, in fog and in storms):
  - white edge lights every 20 m, blue on the taxiway, green rings round the helipads;
  - threshold/end bars: green seen from the approach, red seen from the runway;
  - centreline lights, red/white alternating then red over the last 90 m toward the end you're rolling to; touchdown-zone bars over the first 90 m;
  - an approach light system at each end, 240 m out on posts, level with the threshold: centre bars, a crossbar at 100 m, red side rows near the runway, and seven sequenced flashers running in toward it twice a second;
  - **PAPI**: four lights left of each runway end, white or red by your angle (3.5°, 3.17°, 2.83°, 2.5°): two white and two red is on the glide slope. Lit by day as well;
  - floodlight masts along the apron with pools of white light, and a rotating beacon (white, then green) on the control tower.
- Airfield lights cut through fog far better than anything else (a material of their own in the shader), so the approach lights show in murk.
- Cost: an airport is about 550 lights; drawing them is a fraction of a millisecond.
- Client only: works with a 15.5 to 15.8 server. Protocol 21, generator 19 as before.

## v15.8 — Every light its own

Flying over a real city, the lights aren't one colour: buildings differ, neighbourhoods differ, and the street lighting changes from area to area. Now Port Meridian's do too.

- **Each building its own tone** of light, from a palette of incandescent, warm white, soft white, neutral, cool white, daylight LED, office fluorescent and bluish. An office tower is one tone throughout; flats and houses are mixed, about 40% of windows picking their own. Each area of a town (about 1.6 km across) leans warm or cool; offices and sheds lean cool, homes warm. Lit windows vary a little in brightness too.
- **Street lights by area** (about 2.4 km across): orange sodium, white LED or warm LED, with the odd replacement that doesn't match its neighbours. Car-park lamps are white. The pool of light on the ground takes the lamp's colour, and from the air you see the patches.
- **Aircraft warning lights flash.** Most towers' red lights flash, each in its own rhythm (some are steady), and the tallest (over 90 m) also mark the four corners of their roof. Lit crowns on setback towers come in a few colours (cool white, blue, teal, amber, violet, white, salmon).
- Near and far agree: the far layer draws the same tone per building, the same lamp colours and the same flashing as up close, so nothing changes colour as you come in.
- Cost: no measurable change (a few extra lights per tower).
- Client only: works with a 15.5 to 15.7 server. Protocol 21, generator 19 as before.

## v15.7 — City lights

Flying, distant towns looked like cardboard: plain boxes, a dull amber at night. Coming in, the stand-in vanished seconds before the real town turned up, and buildings snapped from blank blocks to windows. Now a far town looks like itself, lit at night, and detail fades on.

- **Real distant towns.** Every town in view is drawn from its real layout: the same buildings you'd find there (a gable for a house, the setback on a tall tower), its streets, and a red light on each tower. Towns you haven't been near are built in the background by a worker thread, nearest first, about a second each; a stand-in from the street grid fills in until then and the real town fades over it. Towns you've been to keep their far version after you leave.
- **City lights.** Far buildings wear the same windows as up close, drawn on the GPU without a texture: the same bays, floors and lit windows, so nothing changes when the detail arrives. As windows shrink below a pixel they light up or stay dark in groups, so a far tower is grains of warm and cool light, not a glow. Street lamps become points of light (where the real lamps stand) out to the horizon, and lights carry through the haze a little better once you're up high.
- **Fades instead of pops** (a screen door: two versions share the pixels, no transparency sorting):
  - far blocks ↔ detailed buildings over about 800–880 m;
  - houses ↔ their blocks over about 270–320 m, and roadside buildings (diners, gas stations …) over about 85–100 m;
  - small parcel buildings, trees, lamps, ramps and cars fade out at the end of their range, and cars fade into their distance blocks;
  - a town that has just finished loading fades its detail on over about 1.5 s, while its far version fades out.
- **Fixed:** a town's stand-in disappeared as soon as the town *started* loading, so for a few seconds there was nothing there. It now stays until the town is ready and then hands over.
- **Facade windows no longer repeat.** The facade textures repeat their lit windows every 4 × 4 windows, which showed as diagonal stripes on towers at night; about 30% of lit windows are now switched off at random per window, up close and far away alike.
- Cost, up high: the far layer draws about 10,000–13,000 triangles (was 2,000–3,000) and takes a few milliseconds of script a frame; the worker runs on its own thread and only once you climb. On the ground nothing changes. `__pm.farInfo` shows the records, the towns still waiting and the far layer's cost per frame.
- Client only: works with a 15.5 or 15.6 server. Protocol 21, generator 19 as before.
- **Fix (re-released 15.7):** on some GPUs (Apple/Metal and many mobile ones) no window ever lit up, near or far: the shader's window hashes need 32-bit integers and it didn't ask for them. It does now, and if a GPU still gets the hash wrong, windows stay lit rather than going dark.

## v15.6 — Far horizon

Flying, the world used to end in a fog wall about 1 km out with a ragged terrain edge and painted mountains behind it. Now you can see the next town.

- **A far layer past the detailed world** (which still stops at about 900 m), drawn cheaply:
  - **terrain** out to about 6 km, in rings of coarser cells on a fixed grid so it doesn't swim as you move;
  - **highways and country roads** as strips, so you can follow one to the next town;
  - the **bigger buildings** of towns that are loaded, as plain blocks;
  - and for towns and cities further out, a **skyline** built from their street grid: towers downtown, low blocks toward the edge, scattered houses for a village. The real town replaces it when it loads, about 1 km out. At night the far towns glow amber.
- **The haze lifts as you climb.** On the ground nothing changes: it closes in at about 1 km and the painted hills stay. From about 9 m up the haze thins and spreads into an even veil, and from about 150 m up it reaches the far layer's 6 km. Fog, rain and storms still pull it in.
- Cost: about 2,000 extra triangles a frame when you're up high (on the order of 10,000–13,000 in total), nothing at street level.
- Client only: works with a 15.5 server.

## v15.5 — Back in town

- **You start at the airport.** The story is that you've just got back: you're standing by your red sports coupe in the Port Meridian airport car park, facing it, with nothing else parked within reach, so E gets you straight into your own car. The welcome message says so. (A seed whose airport has no car park still starts you downtown as before.)
- **Airport car parks and drives.** A downtown street that runs out toward a city's airport now carries on as the airport drive (PORT MERIDIAN AIRPORT DRIVE) into a car park on the airport grounds, between the terminal side and town, about half full. Airports used to have no road in at all.
- Protocol 21, generator 19 (the starting city gained the car park and drive). Records and ghosts carry over.

## v15.4 — Aviation

- **A mix of aircraft at every airport.** The Skyhopper still waits on the runway; one or two more light aircraft sit on the apron with their noses to the taxiway, a city's airport has one or two **Meridian Swift** business jets (a field now and then has one), and two **helipads** past the hangars usually have a **Meridian Kestrel** helicopter each, in civilian colours.
- **Throttle lever for planes and jets.** W pushes the lever up and S pulls it back, and it stays put: throttle up, take off, let go and cruise. The HUD and the cockpit display show the lever (THR %). Level flight now holds its height (it used to drift down unless you held SPACE); below stall speed you sink, faster the slower you go. On the ground with the lever closed, S brakes and then taxis backwards.
- **The jet**: about 410 km/h flat out, takes off from about 90 km/h, climbs fast to 380 m, turns wide. Turbine sound follows the lever.
- **The helicopter**: SPACE lifts off, W/S fly forward and back, A/D turn on the spot, X comes down; it hovers wherever you leave it and lands anywhere, roofs included. Rotor sound and downwash like the police helicopter's.
- **Hills are real for aircraft.** An aircraft keeps its height above sea level (it used to follow the ground), so the new hills rise to meet you; fly into one fast and the aircraft takes damage.
- **Bail out (hold E in the air).** A tap in the air tells you how; hold E (or A on a gamepad) for about 0.7 s and you jump. The canopy opens, you come down at about 4.5 m/s and steer with WASD, and the camera pulls back so you can see the canopy. The aircraft flies on without you: a plane or jet slowly noses down, a helicopter spins and autorotates, and either way it comes down hard and is a wreck. Other players see your parachute.
- Protocol 20 (vehicle state carries the throttle lever; player records carry the parachute), generator 18 (airport aircraft and helipads). Records and ghosts carry over.

## v15.3 — Hill country

The endless world had flattened out: every town levelled a huge area around itself (room for its airport), and the hills in between were broad and low. The land now changes between biomes.

- **Four kinds of land**, changing every few kilometres: **plains** (almost flat: about 1% average slope, a few metres of rise across 200 m), **rolling** country (about 2%, 5–10 m), **hills** (about 7%, 10–20 m, sometimes 40 m) and **high hills** (about 17% average with steep sides, ridges and knolls, typically 30–60 m). About a quarter of the world is each. Port Meridian sits in the hills.
- **Towns keep some of the land.** A town is eased toward its own level so its streets stay drivable: downtowns keep about 40% of the local relief, towns half, villages two thirds, and the outskirts more (less in hill country, so the ring roads don't lean). Before, a city flattened everything for about 1 km around it.
- **Level airfields**: every site a city's airport could take is levelled, so runways stay flat (within about 40 cm over 680 m) however hilly the town.
- **Graded roads.** Highways and country roads follow a smoothed line through the hills and the land is cut and filled to it: a level road bed with 1:3 slopes either side, so you drive through cuttings and along embankments instead of leaning across hillsides. Grades stay under about 15%, and roads don't tilt sideways.
- **Region names follow the land**: FLATS, PRAIRIE and FARMS on the plains; DOWNS and VALE in rolling country; HILLS, KNOBS and HOLLOWS in the hills; CRAGS, PEAKS and HIGHLANDS in the high hills.
- Buildings on slopes stand on plinths as before. Some multi-storey car parks no longer fit on hillier downtowns, so a few stunt ramps moved; race routes are unchanged.
- Protocol 19, generator 17. Server cost is about the same (1.8 → 2.0 ms a tick in the benchmark).

## v15.2 — Passing zones

- **Passing zones in the double yellow.** Two-lane roads outside towns now mark where you may pass, the way US roads do: a double solid line where nobody may, a solid line beside a broken one where only one direction may (the line nearest your lane is the one that counts), and a single broken yellow line where both may. Broken lines are 3 m dashes with 9 m gaps.
- Zones follow the road: passing closes for about 110 m before a bend or a crest you can't see past, near junctions and through towns. Some stretches are marked no-passing anyway, for both directions or just one, so zones open and close on one side at a time as well as both.
- **Highways are two-lane outside towns.** Traffic only ever used one lane each way, and the drawn lane lines ran right under it. Out in the country the highways now have two wide lanes with paved shoulders and white edge lines (and passing zones); through towns they keep four lanes and a solid double yellow.
- Markings only: the world, records and protocol are unchanged from 15.1.

## v15.1 — Smoother roads

Where roads meet end to end, or a road bends, the surfaces now join up properly.

- **Width changes taper.** Where a wider road runs straight on into a narrower one (a four-lane avenue into a local street, a highway entering a town), the wider road narrows over its last 5–16 m instead of stopping square against the narrow one. The outer lane lines stop where the narrowing starts, so the lanes visibly merge, and kerbs, pavements, gutters and verges follow the new edge. Kerbside parked cars, lamps, bins, meters, road works and pedestrians use the narrowed edge too, and traffic stays inside it.
- **Joins are filled.** Two roads meeting end to end at an angle, or with a small gap between them, get a patch: asphalt across the join, a rounded outer kerb with its pavement, and a pavement corner on the inside. No more grass wedges, notches or square sidewalk ends at those joins.
- **No more grass slivers on curves.** Every bend in a road left a thin crack on its outside edge where two pieces met, and the grass showed through as long green wedges across the road and pavement. Piece ends are now mitred so neighbouring pieces share an edge. This was the main thing making transitions look rough, and it was on nearly every curved road.
- Protocol 18, generator 16. Buildings, ramps and race routes are unchanged, so records and ghosts carry over.

## v15.0 — Smash, shop, live

v14 filled the streets; v15 makes them physical and gives you reasons to stop.

### Smashable scenery
- **Fences break.** Wood, picket, chain-link and rail fences, hedges and site hoardings give way to a car and fall flat away from it (hedges get flattened, with a burst of leaves; panels with splinters). Iron railings stop a car slower than about 22 km/h and brick walls one slower than about 32 km/h; faster, they come down (a wall costs a little damage, and both add a little heat if a cop sees). Each fence is cut into fixed segments with stable keys, so breaks are tracked like knocked props: the server sends each once, late joiners get the list, your own breaks are predicted instantly, and they stand again about 3 minutes after nobody's near.
- **Garden and playground furniture** are props now: trampolines, swing sets, patio sets (some with a parasol), kennels, playhouses, barbecues, slides, climbing frames, roundabouts, springers, basketball hoops and goals. Light ones fly; swing sets, slides, climbing frames, hoops and goals topple over once you're going fast enough.

### Drive-up places
- **Gas stations**: stop under the canopy for a quick patch-up (up to 35% of your damage, a few dollars).
- **Hold-ups**: on foot at a shop's door (gas station shop, corner store, strip mall, diner), E empties the till for $120–380 and two stars; the alarm always reports it, and each shop needs about 5 minutes to refill. The HUD tells you when you're at a door.
- **Car dealers**: forecourt cars are test drives. The prompt shows the price; buy from the garage menu wherever you are on the drive, or drive more than about 70 m off the lot and it's reported as stolen.
- **Diner drive-thru**: stop by a diner's door and take an order to someone's drive before it goes cold (it shows as HOT FOOD, like a courier job, with a tip for speed).
- **Stunt yards**: half the bigger container yards keep a strip clear with two container ramps facing each other, and some building sites have a plank ramp. They're named ramps with jump records like any other.

### Neighbourhood life
- **People**: residents on the patio, kids bouncing on trampolines and running round playgrounds, pick-up basketball, a gardener at the allotments, someone visiting the graveyard, customers outside diners. Drawn by each browser from the lot's seed (no server cost), out in the daytime and dry weather, and they scatter off a car's line before it reaches them.
- **Cars pull out of drives**: every few seconds, somewhere out of your way, a car reverses or drives off a house's drive to the kerb and joins the traffic.
- Houses now get the cars on their drives they were meant to have: a clearance check was clipping the house beside the drive, and the drives also had to share the town's parked-car budget with the car parks. Drives have their own budget now (220 per town).

### Distance detail
- Road markings fade out beyond 2.4 km (3.6 km for the yellow centre lines), pavements beyond 3.8 km and verges beyond 3 km.
- Street lamps are a plain pole and lamp head beyond 900 m, just the head (at night) beyond 2.4 km.
- Vehicles become body-coloured blocks beyond 1.9 km; parked cars drop out beyond 2.6 km.
- Small parcel buildings become plain blocks beyond 1 km (sheds, pumps and cabins drop out past 1.5–2.4 km), houses beyond 3.2 km; churches and steeples keep their detail as landmarks.
- Measured on three test views: 32–44% fewer triangles per frame, with no visible difference near you. The parcels themselves were never the main cost (roads, lamps, trees and vehicles were), so the pass went after those.

### Fixed
- Mechanics could be placed over a lot or a parked car now that parcels with cars are built before them.

### Compatibility
- Protocol `17` and generator `15`: the world (props, parked cars, ramps) and the shared physics (fences) changed, so 14.0 clients can't join 15.0 servers or the other way round.
- **Race routes changed, once.** They were drawn from the same random stream that names the stunt ramps, so the new yard ramps moved them. Races now have a stream of their own (ramps and parcels can't move them again) and new ids, so old race records and ghosts no longer attach to the new routes; ramps moved as well. The README's upgrade notes have a one-line command to clear the old race and jump records and ghosts. Profiles, garages, cash and stats carry over.
- The server's tick went from about 1.9 to 3.1 ms with one player on the spawn city (about 200 more parked cars on drives).

## v14.0 — Neighbourhoods

The ground between the streets was a handful of fill types (a house, a store, a junk yard …) scattered on their own. It is now built from *parcels*: small composites laid out facing their street, so things combine the way they do in a real town, and there are many more kinds of them. They're in `packages/shared/src/parcels.js`.

### Homes
- **A house, its drive and a fenced back garden.** The drive runs down one side from the street, often with a car on it; some homes have a garage at the end of it. The garden is behind the house, fenced in picket, wood, hedge, brick wall, iron railings or chain-link (by neighbourhood), with a gate by the drive.
- **Gardens are furnished**: sheds (solid), pools, trampolines, swing sets, patios with a table and sometimes an umbrella, vegetable beds, washing lines, kennels, playhouses, barbecues and trees, mixed by neighbourhood (pools and trampolines in the suburbs, sheds and veg beds in the country). Bins by the drive.
- **Messy homes** keep the junk-filled yard of before, now as the back garden, sometimes with a wreck.
- **Terraces** of three to five two-storey houses wall to wall (roofs run along the street), each with a small walled garden; **blocks of flats** with a car park behind.

### Around town
- **Churches** with a steeple and spire, lit clock faces and a graveyard (headstones, yews, an iron or hedge boundary). **Schools** with a basketball court and a playground.
- **Playgrounds** (swings, slide, climbing frame, sandpit, roundabout, springers, benches), **basketball and tennis courts** with lines, hoops and nets behind chain-link, **sports pitches** with lines, goals and a clubhouse, **allotments** with crop plots, sheds and water butts, **pocket parks**.
- **Building sites**: a coloured hoarding, a concrete frame part-way up (columns, slabs, rebar), a site cabin, sand, gravel, pipes and bricks, cones and barriers, and on the bigger ones a tower crane.

### On the main roads
- **Gas stations**: a lit canopy over two or three pump islands, the shop at the back, a price sign on the corner. **Strip malls** with a sign per shop, **motels** with a walkway and a pole sign, **diners** with a stripe and a roof sign, **car dealers** with a glass showroom, a forecourt full of cars and bunting.

### Industrial
- **Container yards** (stacks one to three high), **self storage** (rows of roll-up doors), **depots** with trucks at the loading doors, **lumber yards**, **fuel tanks** and **trailer parks**.

### Countryside
- Farms get a fenced garden behind the house, silos by the barn, a farmyard of hay bales, and sometimes a livestock pen, an orchard or greenhouses. Highways get billboards and the odd gas station, diner or motel.

### Details
- Parcels line the streets outside downtown as they're built (about four in five slots in the suburbs, fewer further in), and also fill gaps, downtown block leftovers and open ground. Each kind has a per-town cap so the rarer ones stay rare.
- Small buildings in parcels (sheds, garages, containers, pump islands, tanks, silos, site frames, cabins, mobile homes, greenhouses) are solid and walkable on top; fences, hedges, garden and playground furniture, canopy posts and crane masts are scenery.
- A house with its own drive gets its dirt track (when it's set back) from the drive's street end. Lots you drive in (drives, forecourts, depots, container and storage yards) get a short apron to their road.
- The cap on parked cars per town is 320 (was 150): drives, dealers and motels take their share. Random trees no longer grow inside parcels.
- The radar shows the new lot kinds in their own colours.
- **CITY DENSITY** thins parcels like the rest of the fill; where a street slot loses its parcel it gets the plain building it would have had before.

### Fixed
- **A tow truck could get stuck behind a car parked at the kerb** on the wider roads: it drove in a lane that overlapped the parking lane. It now keeps to the inside of it.

### Tests
- A new test covers homes (drive at the front, fenced garden behind, in several styles and with the expected furniture), that every parcel kind turns up, that parcel buildings stay off the street and don't overlap, and the countryside extras.
- Three tests that leaned on the old layout were made layout-independent: the tow test breaks down back in town (the taxi drop-off can now be kilometres out), the server's prop test walks an L-shaped route to its prop, and the dirt-track test counts a house's own drive as its way in.

### Compatibility
- Protocol `16` and generator `14`: the world changed, so 13.x clients can't join 14.0 servers or the other way round. Race routes are unchanged (they follow the roads), so race records and ghosts carry over; outside the starting city a stunt ramp can have moved (see the README's upgrade notes to clear jump records).

## v13.2 — Steal a police car

- **Jack a cruiser from its officer.** Police units that pull up beside you on foot can be jacked like any other car: press E before they cuff you, the officer is dragged out and that unit drops out of the chase (others are sent to replace it). It's a serious crime (90 heat, witnessed by the officer, so usually two stars or more). Cars from a roadblock could already be taken; now they get the same treatment.
- **Siren.** In a police car, H (or the pad's X) switches the siren and lights on and off instead of honking. Traffic pulls over for it, other players hear and see it, and getting out switches it off. With the siren off the car keeps an unlit light bar, so it still reads as a police car.
- A stolen cruiser is yours: getting back in isn't another crime, and it's cleared away like other abandoned cars. Driving one doesn't fool the police.
- Protocol `15` is unchanged; vehicle info gains a "police" flag that 13.1 clients ignore.

## v13.1 — Drive-in car parks

The parking decks were shells with an outside ramp to the roof. They are now real multi-storey car parks you drive into and lap up, floor by floor.

### Car parks
- **A gate off the street and a helix to the roof.** Each floor is one lap: a flat lane along the street side with painted bays, a hairpin at the end, a ramp climbing one floor along the back, and another hairpin into the next floor's lane. The two lanes are split by a solid core wall; low walls round each floor follow the ramps. Three or four floors plus the roof deck, about 55–62 m long and 34–40 m deep.
- **Everything inside is real.** Parked cars on every floor and the roof are jackable vehicles (about a third of the bays are taken), floors stop you falling through and ceilings stop you bouncing through, and you can get in and out of a car, or walk, on any floor.
- **Placed with the downtown blocks**, one to three per city (more often near the centre), instead of as fill. The outside ramps, their approach aprons and the fill-deck type are gone.
- **Drawn as car parks**: floor tops and undersides, ramp slabs, the core wall, columns, low walls with a gap for the gate, a yellow height bar over the entrance, arrows up the ramps, and ceiling lights at night.
- **Camera.** Inside a car park the chase camera drops under the floor above and pulls in closer, and the camera's wall check treats the open floors as open.

### Fixed
- Two tests picked a street prop to run into from a side that could be inside a building; they now pick a prop with open ground beside it.

### Compatibility
- Protocol `15` and generator `13`: the world (car-park placement) and the shared physics changed, so 13.0 clients can't join 13.1 servers or the other way round. Profiles, garages, race records and ghosts carry over (the race routes are unchanged). A few stunt ramps moved to make room for the car parks, so old jump records can be listed under a different ramp; the README's upgrade notes have a one-line command to clear just those.

## v13.0 — Clean-up and sanity pass

No new features. A review of the code after the v12 run of changes, removing what no longer earns its place and fixing the few things that no longer made sense. The generated world is identical to 12.1.3 (checked piece by piece across three seeds, with a scripted play session), and protocol `14` is unchanged, so 12.1.3 and 13.0 clients and servers work together.

### Removed
- Leftovers of the old single-map design: the river stub (`riverShoreX`), the `WORLD` bounds object, a vehicle-id allocator, road-graph and road-length accessors, and `seededVehicleCount` (always 0) that nothing called; the `waterfront` district (never generated since v12) from the fill, prop, clutter, litter and grime tables.
- The world fingerprint's `fill` field (a copy of `hash` since the fill layer stopped having its own hash), and the client check for it.
- Unused exports and helpers: `VEHICLE_SPEED_LIMITS` (superseded by the vehicle table), `finiteNumber`, `normalizeAngle` and a second `clamp` in `index.js`; internal generator helpers no longer exported; a debugging stub in the lot-placement check; a counter that was written but never read; unused imports and variables in the client (found with a linter, now clean); a duplicate copy of `vehAxes` in the client.
- A client test for a long-gone v9 concern, and a countryside assertion that compared a value with itself (replaced with a real check that open country reads as countryside).
- Release-number tags in code comments and test names ("v10.1", "v11:" …) — that history lives here.

### Fixed
- **Parking decks are drawn with their real 3 m floors.** The renderer still spaced intermediate floors 2.4 m apart (from before v12.1), so on 2–3 level decks the slabs and parked-car levels didn't line up with the building.
- **Planes on the ground collide with cars on the server too.** The server measured a plane's height from the terrain and a car's as an absolute height, so a taxiing plane never touched traffic there while client prediction said it did. Both now use the same floor height.
- The downtown blocks and the grid streets share one definition of the streets' gentle wave and widths (it had been copied, so the two could drift apart).

### Docs
- The README is rewritten to describe the game as it is (33 KB → 16 KB): the world, playing, deployment, upgrading, architecture, development and current limitations. Release-by-release detail stays in this changelog.
- `.env.docker.example` sections are by topic instead of by release, its side-by-side example is the right way round (the newer copy takes the prefix), and default image tags are `v13.0`.

## v12.1.3 — Roofs you can use

### The plane
- **Roofs are solid for the plane.** Its altitude is measured from the ground, and nothing treated a roof as a floor; worse, a plane sitting at roof height still counted as "inside" the building, so once it dropped onto a roof every move was blocked and it was stuck. Now the lowest it can go over a building is the roof: you can land on one, taxi across it, take off again or roll off the edge (and sink gently to the ground). Below a building's roofline its walls still stop you.
- A plane already stuck inside a building is lifted out onto the roof.
- The plane's wheels show whenever it's within 2.5 m of whatever is under it, roof or ground.

### People and cars
- **People have a height.** You can get out of the plane or a car on a roof and walk about up there. A roof is a floor once you're on it; walk off the edge and you drop to whatever is below (the street, or a lower roof). From street level a building is still a wall.
- **Getting out on a roof** puts you beside the vehicle on the same roof when there's room. The old "you can't get out up here" rule is gone for cars on parking-deck roofs and for the plane.
- **Only things at your level are in reach:** you can't climb into a car on the street from a roof above it (or the plane on a roof from the street), you don't bump into vehicles on another level, and a police car on the street can't arrest you on a roof.
- **Parked cars stay on roofs.** A car left on a deck roof used to sink back to ground level the moment you got out (inside the deck); it now stays up top.
- Online: your feet height is part of your snapshot (and replayed in prediction), and other players' heights are sent too, so you see a friend standing on a roof. People standing on roofs don't cast a ground shadow on the street below.
- Teleports (respawn, bust, races, tow rides) always put you back on the ground.

### Other
- Protocol `14` (shared physics and the snapshot format changed). New tests cover landing on, taxiing across and taking off from a roof; getting out on a roof, walking about, dropping off the edge and walls from street level; getting out on a parking-deck roof and back in; and feet height in snapshots (56 tests).

## v12.1.2 — Dirt tracks

- **Every house, yard and lot set back from the street now has a way in.** Short ones get a gravel drive; longer ones a dirt track. A track heads for the nearest road edge or, when it's cheaper, joins an existing track, so the houses out on the edge of town hang off little branching networks that lead back to a main road. Farmhouses get a drive, and their barns a track.
- Tracks go round buildings, lots, fields, ramps and parks, and dog-leg when something is in the way; long straight runs get a gentle bend. In Port Meridian every house more than about 4 m back from the street is served.
- **Drawing.** Tracks are dirt with two darker wheel ruts; drives are pale gravel. Both follow the terrain and show on the radar as tan lines. No trees, grass tufts or street furniture sit on them.
- They are ground, not roads: you can drive on them like any open ground, and traffic stays on the streets.
- Generation: building the starting city takes about 0.9 s instead of 0.5 s, spread over frames (no step over ~35 ms).
- Protocol `13` (street furniture shifted off the new tracks, so older tabs are asked to reload). A new test checks tracks lead to a road or another track, avoid buildings, and serve the set-back houses (52 tests).

## v12.1.1 — Banking the right way

- **The plane banks into its turns.** Its roll had the wrong sign: turning right raised the right wing. Now the wing on the inside of the turn drops, and the first-person view tilts with it. The police helicopter had the same mistake and is fixed too.
- **The plane's ceiling is 250 m** (was 90 m), so it can fly over the new towers (the tallest are about 170 m). Below that, a tower is still something to fly around.
- Protocol `12`: the banking and ceiling are part of the shared physics, so older tabs are asked to reload.
- A new test flies the plane both ways and checks the inside wing is the low one (51 tests).

## v12.1 — Real scale

Roads, city blocks and car lengths were already life-sized, but buildings, trees and the airport were left over from the smaller pre-v8 city, people were oversized and cars too wide. Everything is now scaled to the roads (1 unit = 10 cm).

### Buildings
- **Downtown is built up.** Buildings line all four sides of every block at the back of the pavement, following the gentle wave of the streets, with courtyards behind for car parks and decks. Frontages are 17–40 m in a city (11–24 m in towns), 20–38 m deep.
- **Heights.** City blocks are 3–14 floors (taller toward the centre); towers take corner lots near the middle, 10–45 floors (about 40–170 m). Towns are 2–3 floors, villages 1–2.
- **City Hall** now stands at the back of its plaza, facing the fountain.
- **Sizes across the board** (before → now): houses 6 × 7 m → 10 × 12 m; corner stores 6 × 8 m and 3 m tall → 10–15 m and 4.5–7.5 m; banks → 15–20 m and 7.8 m tall; warehouses → 30–56 m and 7–10 m tall; malls 16 × 39 m → about 60 × 120 m behind a big car park; parking decks 14 × 17 m → 33–44 × 30–38 m with 3 m floors and a ramp long enough for a sane gradient; garages (mechanics) → 18 × 15 m with a 9 m forecourt; farmhouses and barns about double.
- **Outside downtown**, building size follows the district (suburban houses 10–14 m, residential 12–23 m, uptown 18–36 m, industrial 30–60 m), set back from the road by their own depth and spaced by their own width.

### People, cars, trees
- **People** are 1.75 m tall on average (1.6–1.9 m), with normal shoulders and head size; the first-person eye height follows.
- **Cars** have real widths: compact 1.8 m, coupe 1.9, pickup 2.0, van 2.05, tow truck 2.4, box truck 2.45, bus 2.55. A few lengths were nudged to match (pickup 5.3 m, van 5.5, box truck 7.5, bus 12). Collisions, AI spacing and handling follow the narrower bodies.
- **Parked cars sit in the parking lane** instead of half on the kerb.
- **Trees** are drawn at real size (about 6–14 m tall, with crowns to match). Trees whose crown would sit inside a building are dropped.
- Kerbs were already right (an 11–17 cm step from road to pavement), so they're unchanged.

### Airports
- **A 680 m runway** (was 320 m) with edge lines, centreline dashes, threshold bars and a taxiway, on a 740 × 230 m airport beside every city and airfield. The terminal, control tower and two hangars face the town; the airport sits north or south of town, clear of the highway leaving by the middle street.
- **The plane** is Cessna-sized: 8.3 m long with an 11 m wingspan, parked at the start of the runway.
- Cities and airfields reserve a wider margin to fit it, and places shift a little less off their lattice cell (±15%) so neighbouring towns never overlap. Checked on 75 cities and airfields across six seeds: all have their airport.

### Other
- Every seed's world changes (fingerprint and layout), so the protocol is now `11`; open 12.0.x tabs are asked to reload.
- Downtown parking-meter runs stop at the edge of downtown.
- Frame cost is unchanged: about 28k triangles in a city view and 11k in the country.
- Tests: the spawn-city test also checks towers over 50 m, a built-up downtown, 10 m houses, City Hall, real car widths and the runway length (50 tests).

## v12.0.1 — Every city has its airport

- **Airports are back in the cities.** In 12.0 only the separate airfields (14% of places, usually 6–12 km out) had runways, so Port Meridian and the other cities had none. Now every city gets an airport on the edge of town, just past a corner of the downtown grid, as the v11 city had: two runways, a terminal, control tower, hangar, apron, two stunt ramps and a plane. The HUD calls it "<CITY> AIRPORT"; airfields keep their own names ("ASH AIRPARK"). Checked on 37 cities across four seeds: all 37 got one.
- Cities reserve a wider margin (480 m) around the grid to make room, the same as airfields. This changes the layout of every city, so the fingerprint changes and the protocol is now `10`: a 12.0 tab is asked to reload.
- Parking-meter runs no longer spill over the edge of downtown into an industrial district.
- The spawn-city test now also checks Port Meridian's airport, its plane and its HUD name.

## v12.0 — Endless world

A seed is no longer one city. It is an endless world of cities, towns, villages and airfields, joined by highways and country roads through farmland and woods, generated around each player as they travel. v11 stays available as "classic" and can run beside v12 (see the README).

### The world skeleton (pure functions of the seed)
- **Places on a lattice.** One settlement per 30,000-unit (3 km) cell, jittered up to ±18% of a cell. Kinds: city 30%, town 32%, airfield 14%, village 24%. Cell (0, 0) is always the city of **Port Meridian**, where everyone starts.
- **Sizes.** Cities have a 4–6 block downtown grid, towns 2–3 blocks, villages and airfields a single crossroads block. Each place has a bounding box, gates at the ends of its main streets, a ground height and a "relief" that sets how much the land rolls inside it.
- **Highways.** Every place connects east and south to its lattice neighbours, so each has four roads out. A road runs straight 70 m out of the gate, then follows a seeded S-curve, resampled along a spline.
  - Touching a city: a 124-unit **highway** ("HWY n"). Touching a village: an 80-unit country road. Otherwise 96-unit **routes** ("ROUTE n").
- **Terrain.** Layered value noise (1.1 km, 420 m and 150 m wavelengths), flattened toward each place's base height over 260 m, clamped to −3…34 m. There is no water.
- **World limit.** ±3,000,000 units (300 km) each way; spatial hashes and caches use wide integer keys.

### Units: generated in pieces, streamed in and out
- The world is built in independent **units**: each settlement, each highway, and each 4,000-unit (400 m) countryside chunk. Each unit has its own seeded random stream and id range, so it comes out identical whatever order units are built in (checked across load orders, render flags and server/browser).
- **Generation is incremental.** Each generator yields between stages (layout, arterials, side streets, network, pruning, organic roads, lamps, road pieces, parking, sites, malls, corners, frontage, open ground, fill, races, props). The streamer runs them a few milliseconds at a time; the worst single step is about 20–40 ms.
- **Foreign roads.** A unit sees the highways that pass through it for clearance and frontage, but only commits its own roads. Junctions between units are linked when a unit loads and unlinked when it unloads, with free road slots reused.
- **Streaming.** `streamWorld(foci, { load, keep, budget })` builds the nearest missing units first and drops units nobody is near. `ensureAround` builds synchronously. `onUnits` tells listeners about loads and unloads.
- **Settlement layout.** The v10–v11 city generator now runs per place: districts, parks, civic centre, industrial yard (most cities, some towns), airfield with runways, terminal, tower and hangar, mechanics (two per city, one per town, sometimes one in a village), races (about two per city), ramps, parking decks, malls and the fill layer, all scaled to the kind of place.
- **Countryside chunks.** Farm fields (wheat, corn, ploughed, hay, green), farmsteads beside the road (house, red barn, sometimes a junk yard, a pickup), woods, and the odd stunt ramp on a verge.
- **Rural roads.** Outside towns, highways and country roads have gravel verges and white edge lines instead of kerbs and pavements; the surface height follows (no kerb step). Through a town they get kerbs again.
- **Parking decks** keep a clear 7.5 m apron in front of the ramp so nothing is built across the approach.

### Simulation
- **Traffic and pedestrians follow players.** Every 0.5 s the sim tops up each player's surroundings, spawning out of sight (cars 230–380 m away, pedestrians 130–260 m, behind the player unless far off) and dropping what's beyond 560 m (cars) or 360 m (pedestrians). Targets depend on where you are: cars 26 in a city, 16 in a town, 7 in a village or airfield, 6 in the country; pedestrians 40/22/8/6/0.
- **A player who has just arrived** (joined, respawned or teleported more than 600 m) gets a full street at once, closer in.
- **Traffic mix** follows the area (more pickups and trucks in the country), and AI cruises ×1.6 faster on highways and ×1.3 on country roads.
- **Parked cars** are part of each unit and stay dormant (and unsent) until someone touches them. Cars driven off are remembered by their parked-car id and never reappear in their spot; the server tells late joiners which.
- **Ids.** Vehicles and pedestrians use small recycled 16-bit pools. A pedestrian's look is a pure function of its id, so it isn't sent.
- **Unloading** drops that unit's dormant cars, its traffic and pedestrians, cancels tows routed through it, and resets its knocked props.
- **Activities use the nearest place.** Busts release you at the nearest City Hall, the derby uses the nearest industrial yard (within 900 m), taxi fares and courier jobs pick nearby road spots, and races, ramps and signals are looked up by id. Stunt records are keyed `jump:<ramp id>`.

### Server and protocol
- **Protocol 9.** Every snapshot carries an origin (rounded to 25.6 m) near its player. Vehicles and pedestrians are sent relative to it at 2.5 cm; players absolutely at 32 bits; your own car relative in float32, ramp ids in float64. Precision is the same 300 km out as in Port Meridian.
- The server builds Port Meridian at start-up and keeps it loaded; the rest streams around connected players (1.25 km built, dropped beyond 1.55 km).
- The welcome carries the list of parked cars already driven off (`woken`). The catalog only lists live vehicles.
- `/ghost` race ids are full integers.

### Client
- **Streams the world** around the camera each frame (1.05 km built, dropped beyond 1.35 km, 5 ms per frame; 12 ms before the game starts).
- **Online**, the client instantiates the parked cars of each unit it builds (local ids from 1,000,000) and swaps in the server's copy by parked-car id when one wakes up.
- **The HUD** shows the place you're in (or the road you're on) under the title.
- **The radar** draws from 205 m map tiles rendered on demand and refreshed as units arrive.
- **Rendering.** Per-unit street detail and litter, field and verge drawing, pitched roofs by area kind, and a lighter tree LOD (cards sooner, cheap far billboards, simpler shadows) so countryside frames stay at about 7–15k triangles (a city about 28k).

### Deployment
- **Side by side with classic.** `PM_CONTAINER_PREFIX` (default `port-meridian`) names the containers, and the stop, status and logs scripts use it. In host mode the containers now listen on `PM_SERVER_PORT` and `PM_CLIENT_PORT` directly (nginx renders its listen port at start-up). The client's default server port is baked from `PM_SERVER_PORT`.
- Default image tags are `v12.0`.

### Removed
- The single bounded map: `WORLD`, `WORLD_BOUNDS`, the river and harbour, the single airport, yard, civic centre and downtown box, and `riverShoreX`.
- The fixed v8.6-compatible layout. Seeds now build a different world; the v11 city for a seed isn't inside its v12 world.

### Tests
- 50 tests (shared 32, client 12, server 6). New or rewritten ones cover:
  - unit determinism across load order;
  - places of every kind in every direction, and road routes from Port Meridian to its neighbours;
  - clean unloading (no dangling junctions);
  - finite terrain everywhere, and a town 120 km away built on demand;
  - countryside fields, farms and woods, and verges on rural highways;
  - a streaming server sim that fills a far-away highway with traffic;
  - snapshot precision 250 km from the origin.

## v11.0 — Weather, the helicopter and city density

### Weather (shared, deterministic)
- **New `packages/shared/src/weather.js`.** `weatherAt(seed, t)` is a pure function of the city seed and the shared sim clock. The server, every browser and client-side prediction agree on the weather without sending any of it over the network.
- **The cycle.**
  - Spells are clear 36%, overcast 24%, rain 20%, fog 10% and storm 10%.
  - Each spell lasts 3 to 6 minutes and blends over 40 seconds. A city always opens clear.
  - Each spell sets cloud, rain, fog, wind and storm levels.
  - Wetness lags behind the rain and dries over about three minutes.
- **Grip.** `setWetness()` in `physics.js` scales cornering grip (up to −32%), braking (−20%), engine braking (−20%) and handbrake grip (−25%). The sim sets it every tick, and online clients set the same value before predicting.
- **Lightning.** `lightningAt()` gives seeded strikes in 6-second slots, so every player sees and hears the same strike.
- **Client.**
  - Sky, light, fog and shadow strength follow the weather, and lights come on in gloom.
  - The sky gets an overcast cloud deck, plus bolts and flashes in storms.
  - Rain is world-space streaks around the camera, with ground splashes and tyre spray.
  - Pedestrians put up umbrellas.
  - Sounds: rain hiss (muffled in cars), wind and distance-delayed thunder.
  - The HUD shows a weather tag.
- **GPU shader.** A new `uWet` uniform darkens wet surfaces and makes them glossy (grass less so) and flattens fine normal detail under the water film. Noise-placed puddles on flat hard ground reflect the sky and ripple in the rain. Ripples fade with distance to avoid shimmer.
- **Settings.**
  - Offline, the pause menu sets **WEATHER**: live, or one of the five kinds pinned.
  - Server: `PM_WEATHER` (default `live`). Pinned weather is sent in `welcome.weather`.

### Police helicopter (★★★★★)
- **One per five-star suspect.** It is simulated by the sim, not by physics, and isn't a vehicle, so it never collides.
- **How it flies.**
  - It cruises at 230 above the ground (or 120 above the roof below it) at up to 300 units/s.
  - It orbits the suspect and leads them by their velocity.
- **The searchlight.**
  - The beam slews at 360 units/s and reaches at most 520 from the aircraft.
  - When the beam isn't on you, it sweeps around your last sighting.
  - "Seen" means within 105 of the beam's centre and not under a roof. It counts in `copSees`, so it resets the escape clock and makes crimes witnessed.
- **Leaving.** It leaves 8 s after you drop below five stars, and despawns 3,400 units from every player.
- **Network.** The server broadcasts a small `heli` message to everyone at 10 Hz while any helicopter is up. The client extrapolates and smooths it. `statusFor().wanted.heli` is 1 when one is hunting you and 2 when its beam is on you.
- **Client.**
  - Model: two-tone body, canopy, tail boom and fin, skids, blurred main and tail rotors, nav lights and strobe.
  - Light: a translucent searchlight cone and lit ground pool (emissive at night).
  - Also: a sun shadow, a radar marker, panned rotor audio, debris downwash and a **POLICE HELICOPTER** warning.

### Sun shadows for moving things
- Vehicles (airborne ones included), pedestrians, players, street lamps and the helicopter cast shadows angled with the sun.
- Each is the convex hull of its footprint swept along the sun direction, laid on the terrain as a stencilled decal, so it never darkens twice over a building's shadow.
- Strength follows sun height and cloud cover.

### City density
- `buildWorld(seed, { fill })` accepts `full` (the default, identical to v10.2), `medium`, `light` or `off`:
  - **Medium:** about 60% of the fill, and one shopping centre.
  - **Light:** about 30%, and no shopping centres.
  - **Off:** the v10.0 city.
- The core city and its fingerprint `hash` never change. The fingerprint now includes `density`.
- Server: `PM_FILL_DENSITY` (default `full`), sent in `welcome.density`; the client builds with it. Offline, it's a pause-menu setting that rebuilds the city.

### Other
- Protocol `8`. The welcome gains `weather` and `density`; the `heli` message is new.
- `run-docker.sh` passes `PM_WEATHER` and `PM_FILL_DENSITY`. `.env.docker.example` documents them.
- 44 tests (shared 26, client 12, server 6). New ones cover:
  - the weather cycle's determinism, range, blending and drying lag;
  - lightning;
  - wet braking distance;
  - the sim's weather override;
  - the helicopter (arrives, finds you, holds the escape clock, leaves);
  - density;
  - server weather and density settings in the welcome;
  - client wiring.

## v10.2.2 — Spikes, second pass

The one-frame spikes kept appearing in v10.2.1, but only during the first few minutes of a session. That timing points at the GPU vertex buffers. They grow early on while new, busier views raise their peak size, and then never again. On some drivers (seen on Linux/Mesa), a draw right after a buffer is resized in place can read stale storage, which shows up as a sliver shooting off real geometry.

- **Allocated up front.** Vertex buffers are sized for the busiest views at startup:
  - About 34 MB on each of CPU and GPU.
  - Covers 160k ground and 240k object triangles, against a measured peak of about 55k.
- **Never resized in place.** If a list ever outgrows its buffer, the renderer switches to a brand-new buffer and VAO and deletes the old pair five frames later. It logs `[gl] vertex buffer replaced …` to the browser console when that happens.
- The renderer test now checks that `draw()` never reallocates a buffer.

## v10.2.1 — Renderer hardening

Fixes the one-frame "spikes": a thin line shooting up into the sky, or a hairline across the whole screen at horizon height, while driving or running.

- **Guard-band clipping.**
  - **Cause.** A polygon clipped at the near plane can have corners that project 10⁵ px or more off-screen. That's mathematically correct, but many GPUs (integrated and Mesa drivers especially) only clip reliably within a few thousand pixels of the screen. Beyond that they can fire a one-frame sliver off the polygon's far corner. v10.2 added many more large ground polygons near the camera (car parks, driveways, dirt patches, kerb grime), so it happened far more often.
  - **Fix.** Every projected polygon is now clipped on the CPU to a margin one screen wide around the view, before it reaches the GPU. Depth (1/d) and texture coordinates (u/d, v/d) are interpolated perspective-correctly, so nothing visible changes. Reference renders match to within a few pixels at kerb corners.
- **Persistent GPU vertex buffers.**
  - **Before.** Each vertex list was uploaded with `bufferData` on every draw, which re-created GPU storage each time. The opaque list was uploaded twice per frame.
  - **Now.** Each list owns a grow-only buffer and VAO, is written in place with `bufferSubData`, and is uploaded once per frame. That's less driver memory churn and a third less upload bandwidth, and it removes another possible source of the same glitch.
- **Debug tooling.** `__pm.step(dt)` renders exactly one frame of a fixed timestep (and `__pm.resume()` returns to normal). Automated visual tests use it.
- A new test pins both fixes. 37 tests in all.

## v10.2 — A fuller city

### Urban fill (shared, deterministic)
- **A new generator layer** (`buildFill` in `world.js`) runs after traffic and pedestrians are seeded, with its own RNG, so the original city is untouched. The core fingerprint is still `d49d2d80`, and a new `fill` hash covers the added layer.
- **What it places:**
  - Corner stores at junction corners.
  - Banks (12 at most).
  - Two shopping centres, each with a big car park, sited on the largest open ground.
  - Car parks with bays, lamps and real parked cars (150 at most).
  - Open-sided parking decks (9 at most) with ramps.
  - Houses with junk-filled yards, scrap yards, vacant lots and plazas.
  - The mix follows the area: downtown, uptown, residential, suburb, industrial or waterfront.
- **Deck ramps** follow an S-curve that meets the roof level. Cars drive up onto the roof, which already counts as ground from above, and down again. Deck ramps don't count as stunt jumps.
- **Surfaces.** Car parks, plazas and scrap yards raise the drivable surface (`surfaceOffset`) exactly as they're drawn.
- **New junk props**, knockable and synced like the rest: tyre stacks, old appliances, pallets and shopping trolleys. Yards and scrap yards are stocked with barrels, crates and bags.
- **Street fronts.** Every building records which side faces the street (`front`). Fill shops show their shopfront on that side only.

### Rendering
- **Lots.**
  - Asphalt car parks with painted bays, edging, oil stains and a driveway to the street.
  - Tiled plazas with planters, gravel scrap yards with oil, bare-earth vacant lots and worn yards.
- **Fences and wrecks.**
  - Wooden board fences and chain-link fences (posts, rail and a see-through mesh), with gates.
  - Rusting wrecks, some crushed flat and stacked.
- **Buildings.**
  - Parking decks: slabs, parapets with a gap where the ramp meets the roof, columns, a stair tower, lights under the slabs at night, and parked cars on every level.
  - Banks: columns, a pediment and a gold sign.
  - Malls: entrance canopy, glazing and shop signs.
  - Corner stores: a neon OPEN sign.
  - Doors, door canopies and entrance steps on street fronts, with steps reaching down to the ground on slopes.
- **Ground (GPU).** Grass blends a rotated, rescaled second texture sample, with large dry, lush and dark zones and worn-earth patches. Asphalt, gravel, rock, concrete, slabs and tiles get the lighter anti-tiling blend.
- **Ground (software).** Smooth noise colour patches replace the diagonal stripes.
- **Ground clutter.** Tufts, wildflowers, clover, stones, shrubs and weeds near the camera, with the mix and density set by the area. Vacant lots and yards are weedier.
- **Radar.** It shows lots, decks and malls.

### On foot
- Walking is 3 m/s and running 6.2 m/s, up from 2.3 and 4.6.
- Stride length grows with speed (`strideRate`), with bigger leg swing, more bob and a forward lean when running.
- Panicking pedestrians sprint faster.

### Network
- **Dormant lot cars.** Parked lot cars stay dormant until something moves, drives or tows them, and dormant cars are left out of snapshots.
  - The join catalogue flags them, so clients show them at their generated spots.
  - Snapshot size is unchanged at about 1.6 KB.
- Protocol 7, generator 10.

### Tests
- New:
  - Fill sanity: what gets placed, clearance from roads and the original buildings, no overlapping lots, parked cars not inside buildings, and every building has a street front.
  - Every deck can be driven onto.
  - On-foot speeds and stride length.
- 36 tests in all.

## v10.1 — Street life

### Knockable street furniture
- Street furniture is generated from the seed in shared code (`world.js`), so prop ids agree between server and browsers. That covers lamps, signals, parking meters, hydrants, bus shelters, benches, bins, newspaper boxes, rubbish bags, cones, barrels, crates and roadworks barriers.
- **What's placed depends on the area:**
  - Downtown: meters, newspaper boxes, bag piles.
  - Industrial: barrels, crates, cones.
  - Parks: benches along the paths.
  - Suburbs: bins and hydrants.
  - A few roadworks with cone tapers.
  - About 2,600 props on `harbor-falcon-42`, built in about 30 ms. The city fingerprint is unchanged.
- **Physics** (`props.js`, shared):
  - A hook in the vehicle and foot steps runs the same code on the server and in client prediction.
  - Heavy props block at walking pace and topple at speed, costing the car 5–26% of its speed.
  - On foot you punt light props.
  - Police units smash through things too.
- **Knock records.**
  - Each knock is a small record (`id, t0, impulse, spin`); the pose at any time is a pure function of the record and the clock.
  - The server sends each knock once (`fx: prop`), and the welcome lists current knocks for late joiners.
  - Clients predict their own knocks, tagged with the command that caused them, so input replay applies the slowdown exactly once.
  - Fling distance is clipped at walls and at the river.
  - Props are put back after 150 s once nobody is within 140 m.
- **Rendering and effects.**
  - One renderer draws every prop in a local frame that the pose tilts, so posts topple and bounce and bins tumble and roll.
  - Hydrants burst into a geyser with a jet, spray and a spreading puddle.
  - Shelters shatter into glass shards.
  - Crates splinter.
  - Bins, bags and newspaper boxes spill rubbish.
  - New sounds: metal clang, glass smash, plastic and wood knocks, and water spray.
- Property damage where a cop can see it adds 1–4 heat.

### Litter, grime and wind
- **Static litter.**
  - About 49,000 pieces in gutters and on pavements: paper, newspapers, wrappers, cans and bottles (small cylinders up close), cardboard and leaves.
  - Density and mix per area: downtown, industrial and waterfront are heaviest, suburbs lightest, and parks and tree bases get leaves.
  - A grime band runs along each kerb, darker downtown and in industrial areas.
- **Loose debris.**
  - A pool of loose pieces is sized to how dirty the area is.
  - Gusty wind makes paper skitter and lift, bags float, and leaves swirl.
  - Fast cars suck litter up in their slipstream.
  - Knocked bins top up the pool.

### Pedestrians
- Zebra crossings are now shared data (`road.crossings`, each linked to its signal).
- Pedestrians walk up, wait at the kerb until their road shows red for at least 4.5 more seconds, and cross. Traffic stops for anyone in the road.
- On minor roads without lights they jaywalk now and then, when there's a gap in traffic.

### Police
- **Roadblocks at four stars and up.**
  - Police cars (and sometimes a van) are parked across the road 65–140 m ahead in your direction of travel, angled, sometimes with a gap.
  - They watch for you like any unit, and stopping next to them is a bust.
  - They shove aside if rammed, and you can steal them.
  - A roadblock clears when you drop below three stars, or after 90 s once it's left behind.
- **Warning.** A **ROADBLOCK AHEAD** banner, a siren chirp and a red radar marker.

### Protocol and tests
- Protocol 6, generator 9: there's a `props` list in the welcome and new `prop`, `propfix` and `roadblock` fx.
- New tests:
  - Prop determinism and area mix.
  - Knock, slow-down, block and punt.
  - Pose determinism, settling and respawn.
  - Crossings only on red.
  - Roadblock placement, bust and clean-up.
  - Server knock sync to a second player and to a late joiner.
- 33 tests in all.

## v10.0 — Law and order

### Wanted level and police
- Heat and stars, 1–5. Crimes only count when someone sees them:
  - Carjacking, if a pedestrian or cop is nearby.
  - Hitting a pedestrian, and stealing or ramming a police car: always.
  - Reckless driving and running a red light: only in view of a cop.
- **Dispatch.** Police are sent along the road graph, scaling from 2 to 6 units, 12 at most citywide.
  - They chase, pull up alongside and box you in.
  - Line-of-sight checks against buildings decide whether they can see you.
- **Escape.** Stay out of sight for 8 s + 3.5 s per star.
  - The clock runs at half speed until a unit reaches the last-seen area.
  - Switching cars unseen drops a star.
- **Bust.** Boxed in at low speed for 2.6 s, or caught on foot.
  - Fine of 10% (at least $100); release at City Hall.
  - Units stand down afterwards.
- **HUD.**
  - Star row with SPOTTED or SEARCHING plus a countdown.
  - A wanted line in the objective bar.
  - The red search area on the radar.
  - Star and bust banners with a siren chirp.

### Traffic signals
- Lights at every major junction, computed purely from the shared sim clock (a 26 s cycle with amber). Server, client prediction and every player agree without any extra network traffic.
- Signal poles with lit heads and stop lines, in both renderers.
- AI traffic stops at red and amber lines and queues behind them. It doesn't count waiting at a light as being stuck, and it moves aside for sirens.
- Route finding now uses a heap (faster on big seeds).

### Pedestrians
- Knocked down by cars over walking pace. They tumble, lie down for 4–6 s, then get up.
- Downed state is sent in the snapshot (`PF.DOWN`). Nearby pedestrians scatter.

### Gamepad
- Standard-mapping controllers:
  - RT/LT to drive, sticks to steer and look.
  - A/B/X/Y for enter, handbrake/run, horn and camera.
  - Shoulder buttons for radio and ping; Back opens activities, Start pauses.
  - The D-pad does tow, clock, mute and station, and moves through menus.
- The activities menu highlights the selected item. A connection toast names the pad.

### Race ghosts
- Your line is recorded at 5 Hz on the sim/server clock, so slow-mo and dropped frames don't skew it.
- The personal best is saved per seed and route.
- Online, the ghost is uploaded and the server only accepts it if that player just finished that race. It stores the time the server measured, never a time sent by the client. The server keeps the fastest ghost (SQLite `ghosts` table, or the JSON fallback).
- `GET /ghost?seed=…&race=N`. On the start line you race a translucent ghost car with a name tag.

### Protocol and tests
- Protocol 5 (pedestrian DOWN flag, `ghost` message). The generator's city layout is unchanged (fingerprint `d49d2d80`).
- New tests:
  - Signal exclusivity and queuing.
  - Witnessed carjack, then dispatch, then bust and fine.
  - Escaping out of sight.
  - Pedestrian knockdown and recovery.
  - Ghost rejection and keep-fastest storage.
- 27 tests in all.

## v9.2 — Materials, light and street detail

### Materials
- 256×256 procedural materials (was 64×64); each has colour, height (turned into a bump map), gloss and cavity darkening. Startup cost is about 0.6 s.
  - **Asphalt:** stone chips, oil stains, sparse cracks, patch repairs.
  - **Pavements:** slabbed with chipped joints.
  - **Grass:** blades, clover and worn patches.
  - **Gravel:** pebbles.
  - **Rock:** layered, with lichen.
  - **New clay/slate roof tiles,** with moss on some.
- New facades:
  - **Brick:** bonded brickwork, stone sills and lintels, framed windows with mullions, blinds and curtains, glass that reflects the sky.
  - **Towers:** curtain walls with mullions and spandrels.
  - **Industrial:** corrugated metal with rust streaks.
  - **Shopfronts:** doors and glazing.
- The software renderer gets the same materials scaled down to 64×64.

### GPU lighting
- Each pixel's world position is reconstructed, which drives:
  - Per-pixel bump lighting from the bump maps.
  - Sun highlights and sky reflections for glass, car paint, metal and water; water ripples are animated.
  - Warm sunlight against cool shade, warmer still at dusk.
  - Large-scale variation that hides tiling on upward-facing surfaces.
  - A light colour grade.
- **Building shadows:** cast along the sun direction and laid over kerbs and slopes. The stencil buffer stops overlapping shadows from darkening twice. They fade out at dusk.
- **Tree shadows:** shift with the sun and change strength with it.

### Models and street detail
- **Houses:** suburban and residential houses get tiled gable roofs with eaves and gable ends.
- **Towers:** towers of nine or more storeys get a stepped crown, either a lit penthouse or a tall spire. Collision still uses the original box.
- **Building bases:** contact darkening where walls meet the ground.
- **Downtown junctions:** zebra crossings and stop lines, plus signal poles at every corner, with two working heads cycling green → amber → red on opposing phases. They are visual only; traffic does not obey them yet.
- **Kerbside:** hydrants, litter bins, benches, bus shelters (lit at night) and manhole covers.
- **Cars:** wheel arches, door shut-lines and a chrome rubbing strip on the visible side. Paint is glossy and glass reflective; hubs and trim are metal.

## v9.1 — Kerbs and trees

- **Shallow intersections:** sidewalks, kerbs, gutters and lane markings no longer run across the other road where two roads meet at a shallow angle.
  - The generator used to ignore any road within about 32° of parallel, and it checked only three points per 70-unit road piece.
  - Each piece is now checked in 10-unit slices against the other road's actual asphalt, at every angle.
  - Each slice's sidewalk narrows to the room it has (22, 15, 10 or 5 units, or none), so pavements taper into a merge.
  - Markings stop at the junction but continue where two roads simply carry on in line.
  - This is client-only; the server-side city and its fingerprint are unchanged.
- **Branching (fractal) trees:**
  - Broadleaf trees grow recursively (trunk → 3–4 limbs → 2–3 branches, depth 3), bending toward the light, with irregular leaf clumps that are brighter on the sun side.
  - Conifers have drooping branch whorls that shorten toward the top, carrying spiky needle sprays.
  - Shapes are seeded from each tree's position, so a seed always grows the same forest.
  - Three levels of detail: full branches up close, a trunk plus 3–4 merged clumps in the middle distance, and the old cards far away. The distances adapt to frame rate.
- Debug hook `window.__pm.cam(x, y, z, yaw, pitch)` for framing screenshots; call it with no arguments to release.
- No protocol change: v9.1 clients and v9.0 servers work together.

## v9.0 — Shared City

### Netcode and server
- Replaced the Python server with a Node server. It shares `packages/shared` (generator, physics and game simulation) with the browser, so every rule is written once.
- The server builds the city from the seed itself; clients no longer upload a 248 KB manifest. The welcome message carries a world fingerprint, which the client checks against its own city.
- One room per (room path, seed), each in its own worker thread. `PM_MAX_ROOMS` caps the number of rooms and `PM_MAX_PLAYERS` caps players per city. Idle rooms shut down after `PM_ROOM_IDLE_SECONDS`.
- Binary, interest-managed snapshots: 17-byte vehicles, 8-byte peds and 12-byte players, encoded once per tick. Within 350 m, every snapshot; within 650 m, every third. About 1.8 KB per snapshot, or about 0.22 Mbit/s per player (was about 12 Mbit/s).
- Client-side prediction with the identical physics:
  - Input commands carry their own `dt` and sequence number, and the server acknowledges the last one processed.
  - The client replays unacknowledged commands after each correction and smooths visible error.
  - A teleport counter forces clean snaps.
- Commands are sent on a 30 Hz timer and cover real time in slices of at most 50 ms. Slow devices no longer brake-lock.
- The server's time budget rejects speed hacks; an idle player coasts, then rolls to a stop.
- Hardening:
  - Origin check and flood guard.
  - 64 KB payload cap and sanitised chat and names.
  - Clear protocol-mismatch error (protocol 4).
  - Warning when `ALLOWED_ORIGINS` is `*`.
- `/health` reports per-room average snapshot bytes, kbit/s per player and tick time. New `/scores?seed=` endpoint.

### Gameplay (solo and online)
- Courier jobs, tow trucks, mechanics and stunt bonuses now work online.
- 🏁 Named race routes per seed, with lobby, grid, countdown, checkpoints, results, rewards and leaderboards.
- 🛹 Named stunt jumps, with per-ramp distance records.
- 🚨 Getaway: three road-routed AI interceptors with a heat meter; players can join as pursuers.
- 💥 Demolition derby in the industrial yard, with AI rammers filling the grid.
- 🚕 Taxi fares with pickup, meter and tips.
- 🔧 Garage:
  - Buy the car you're in, respray it (10 colours) or swap wheels (4 styles).
  - Deliver an owned car to the kerb.
- Social:
  - Chat (Enter), with emotes and speech bubbles.
  - Pings (Q) on the radar and in 3D.
  - Other players shown on the radar.
  - Join and leave notices.
- The clock skip is a majority vote online, with a 60 s cooldown.
- Abandoned cars quietly rejoin traffic away from players, so streets no longer empty out.
- 📅 Daily seed (`daily-YYYY-MM-DD`).
- Persistence:
  - Server: SQLite in a Docker volume stores cash, garage and stats per player token, plus leaderboards per seed.
  - Solo: the same data is kept in `localStorage`.

### Feel and presentation
- WebGL2 rasterizer backend:
  - Same models, textures, fog and night lighting; textures are mipmapped with anisotropic filtering.
  - Software fallback (pause menu or `?renderer=software`), adaptive resolution.
- Per-vehicle-type engine sounds, four positional traffic engines, tyre squeal, skid marks, sirens, race cues.
- Speed lines, camera kick, slow motion at the apex of big jumps (solo), letterboxing.
- The radio is muffled when you're outside a car. Only same-origin tracks are routed through Web Audio, so remote fallbacks never go silent.
- New HUD elements:
  - Activities menu (J), chat panel, big-text cues.
  - Objective bar driven by real state (no debug copy).
  - Records board, expanded pause stats, key reference.
- Layout fixes:
  - The start card fits 1280×720.
  - The corner hint no longer overlaps the radar.
  - The radar footer truncates long seeds.

### Deployment
- Same `.env.docker`, scripts, ports and URLs. New optional settings: `PM_DATA_VOLUME`, `PM_MAX_ROOMS`, `PM_MAX_PLAYERS`, `PM_ROOM_IDLE_SECONDS`.
- `scripts/music-index.sh` writes `/music/index.json` on every build. Nginx gains gzip and immutable caching for hashed assets.
- Health checks use `wget` (no Python in the image).
- Tests: shared (9), client (10), server (3).

## v8.6 — CC0 radio soundtrack

- Replaced procedurally generated radio notes with three curated music stations containing six tracks each.
- Meridian FM now plays lo-fi/chillhop; Coastline Radio plays synthwave/retrowave; WXRK City Beat plays funk/jazz fusion/bossa nova.
- Added shuffled playlists, two-deck 3.2-second crossfades, current track/artist metadata, independent radio volume, and a radio mute control.
- Kept engine, horn, collision, and other game sounds on the Web Audio effects path; radio is independently mixed using HTML audio elements.
- Added local-first `/music/` playback with original OpenGameArt URL fallbacks.
- Added `scripts/fetch-soundtrack.sh`; the bare-Docker build fetches the 18 selected CC0 assets into the client image by default. `PM_FETCH_SOUNDTRACK=0` disables fetching.
- Added a soundtrack provenance/license ledger and Nginx static caching for local music assets.
- Left multiplayer radio selection client-local; one player's station/volume does not change another player's audio.

## v8.5 — Expanded city and model detail

- Expanded the generated world bounds to 14,080 × 11,440 world units: 2.2× each dimension and approximately 4.84× the previous map area.
- Preserved physical scale for vehicles, pedestrians, road widths, building heights, movement speeds, and the world-to-metre conversion.
- Reduced terrain amplitudes and increased hill radii/wavelengths so relief reads as broader, gentler regional geography.
- Increased the maximum district count and scaled road-network links, district spacing, airport footprint, parks, plaza, industrial yard, and waterfront features with the new geography.
- Increased ambient traffic to 88 moving vehicles, parked traffic to 36 vehicles plus waterfront work vehicles, and pedestrians to 150.
- Extended terrain draw distance, fog range, object visibility, and LOD thresholds for the larger world.
- Increased polygon detail on car wheels/hubs, pedestrian limbs and heads, tree canopies/trunks, streetlamps, tanks, fountain geometry, and ramp details.
- Updated the shared JS/Python bounds and generator version to 8; Python now rejects world manifests with incompatible dimensions.
- Retained the v8.4 third-person camera and the `docker run --env` deployment correction.

## v8.4 — Third-person camera

- Made an over-the-shoulder third-person follow camera the default on foot and in vehicles/aircraft.
- Added a locally rendered animated player character in third-person mode, using the existing jointed pedestrian model.
- Occupied vehicles are now rendered as world geometry in third-person; cockpit/dashboard overlays remain available in first-person.
- Added `V` to toggle between third-person and first-person, including a VIEW button on touch controls.
- Added camera boom collision checks against building volumes and terrain to reduce camera clipping in tight streets and on hills.
- Added smoothed camera follow with a slightly offset shoulder perspective and a stable horizon when driving/flying.
- Preserved local camera-look ownership and multiplayer reconciliation from the v8.3 camera-look hotfix.
- Updated startup/help text and added regression tests for camera mode, boom clearance, local avatar rendering, and vehicle visibility.
- Corrected the bare-Docker run script to use `docker run --env` for the allowed-origin setting.


## v8.3 — Python-authoritative simulation

- Moved live player movement, vehicle control/ownership, traffic AI, pedestrian movement, collision checks, damage, and the shared clock into a fixed-step Python simulation.
- Kept the v7 Canvas renderer and offline game intact; added an input-based multiplayer mode.
- Added lightweight local player/vehicle prediction with authoritative snapshot correction.
- Added server-mediated horn events and pedestrian panic behavior visible to other clients.
- Added stale-input safety release after 450 ms, protecting against suspended tabs and dropped clients.
- New room arrivals spawn near existing players and adopt the room's canonical city seed.
- Required a valid v7 world manifest and usable road network to create a multiplayer room.
- Bumped the WebSocket protocol to version 3.
- Expanded automated coverage for input timeout safety, horn/pedestrian response, world manifest validation, vehicle ownership, movement, and two-client room sharing.

## v8.3-docker — Bare Docker deployment edition

- Removed Swarm and Compose deployment dependencies from this package.
- Added plain `docker build` and `docker run` scripts; no registry is needed when building directly on the target host.
- Made Linux host networking the default to avoid Docker bridge/overlay runtime networking requirements on constrained kernels.
- Added optional user-defined Docker bridge networking where supported.
- Changed the Nginx client listener to port 8080 so host-network containers expose the intended game URL without Docker port publishing.
- Added container restart policies, health checks, status/log helpers, and image transfer instructions.

## v8.2 — Python multiplayer foundation

- Replaced the Colyseus backend with FastAPI, Uvicorn, and native JSON WebSockets.
- Established separate browser client, Python server, and shared protocol/seed packages.
- Added room/session handling and a first multiplayer player replication path.

## v8.3 camera-look hotfix

- Separated the on-foot first-person camera yaw (`footLookYaw`) from the server-authoritative player/body heading (`player.a`).
- Incoming multiplayer snapshots continue to reconcile body heading and position without overwriting local camera look.
- On-foot movement prediction and input packets now use the local view heading, keeping WASD camera-relative while the server remains authoritative for movement.
- Preserved view direction when entering or exiting a network-owned vehicle; vehicle free-look behavior is unchanged.
- Added client regression tests for camera/input/reconciliation ownership.
