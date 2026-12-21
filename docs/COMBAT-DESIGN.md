# Turn-based combat and lessons 3 to 5 (v22.0)

The proposal for the story's next step, against the code as it is at v21.35. Agreed earlier and not reopened here: combat is **turn-based, Shadowrun style**: when a fight starts the world freezes where you are and the ground becomes a tactical grid for moving and attacking; no real-time combat. Lessons 3 to 5 are *Load* (a raid), *Induction* and *Short circuit*, and the last one earns an **Electron callsign**. The rank ladder is Static, Spark, Current, Arc, Surge; the player is a *Static* after lesson 2. The hidden plot stays server-side.

## Where it stands

- **Nothing to fight with or against.** The player has no health, no weapons, no stats; the only damage in the game is vehicles' (`damage`, `body`). Nobody is hostile.
- **The story** stops at `lessons-done`, an open stub ("Harold will be in touch").
- **What can be reused:** the dialogue scenes and Electrons (`meet`, `actor`), derived places (`lessonSites`), the scene halt of traffic (`sceneHalts`), the panels checked only by the sim (`lessonSolve`), the indoor overhead camera (`ISO`), the pad and touch layers (`gamepad.js`, `touch.js`).
- **Multiplayer is parked**, not removed: the server must still build and pass its tests.

## Proposal

### Releases

Combat is a whole system, and the rule is one release per change. So:

- **v22.0:** the combat system, and lesson 3, *Load*, the first fight (a raid on the regional substation).
- **v22.1:** lesson 4, *Induction*.
- **v22.2:** lesson 5, *Short circuit*, and the callsign.

### Who you fight, and with what

The Society raids substations held by the grid operator's private security. Fitting the story (Electrons work with current, they aren't killers), the fights are **non-lethal**: opponents are **guards** (people with stun batons and shock rifles) and **drones** (small flying sentries). A guard brought to zero is *stunned* (lies down, out of the fight); a drone *shorts out* and drops.

The player's tools draw **charge**, one resource that is both ammunition and energy:

- **Arc caster**: a ranged shock, the basic attack.
- **Insulated baton**: melee, costs no charge.
- **Pulse**: a short-range burst that shorts every drone round you (lesson 3's reward, so a raid teaches it).

Charge refills at any live feeder's street cabinet or lamp post outside combat, so the grid the player saves feeds the player. Losing a fight is not death: you wake at the last safehouse (Harold's or an Electron's door), some cash gone, and the raid can be tried again.

### The fight itself

- **Starting:** only where the story puts a fight (a raid's fence line, an ambush in a mission). Nothing in the open city turns hostile. The fight begins when an opponent sees you, or when you choose to strike first (an advantage).
- **Frozen world:** the sim stops everything outside the fight (traffic, people, the clock, the lease); only the combatants act. Solo play only; online, a fight is refused (the server stays as it is).
- **The grid:** 1.5 m squares laid on the ground round the fight (about 30 by 30), worked out from what is solid there: buildings, walls, fences, vehicles, props (the solid parts the game already has). **Cover** comes from the same: half cover (a car, a low wall, a cabinet) and full cover (a building corner, a transformer).
- **Turns:** your side, then theirs. Each fighter has **2 action points**: moving up to 6 squares costs 1, attacking costs 1 and ends the turn, overwatch (shoot the first enemy that moves in sight) costs 2. Chance to hit comes from distance, cover and height, shown before you commit. Rolls come from the fight's seed, so the same choices give the same results (and tests can replay a fight).
- **Camera:** a raised view over the frozen street (like the indoor `ISO` view, tilted), the squares drawn on the ground, the path and the chance to hit shown as you choose. The normal camera returns when the fight ends.
- **Controls:** mouse (click a square, click a target), pad (stick moves the cursor, A confirms, LB/RB cycle targets, Y ends the turn), touch (tap a square, tap a target, buttons for the actions).

### Lesson 3, *Load*

- Farad (or a new Electron, **Henry**) meets you at a derived address and sends you to the **regional substation** on the edge of town: one per spawn town, on an existing lot as in lesson 1, drawn larger (generator unchanged).
- Two guards and two drones hold it. You get in (the fight), then at the control hut **divert the load** to the city: a panel puzzle balancing the substation's three transformers against the town's feeders, the next step from *Resistance*.
- **Reward:** the transit feeder is locked in, the **Pulse**, and the rank of *Spark*.

### Lessons 4 and 5 (outline only; designed in their own releases)

- *Induction*: a mission where you work a transformer's coupling without touching the live side; a fight where the guards bring a jamming drone.
- *Short circuit*: a larger raid where a deliberate short takes a security grid down, then the callsign ceremony.

### Technical shape

- **Shared, deterministic:** `combat.js` (the grid from the solid parts, cover, line of sight, the turn order, the rules and seeded rolls, the opponents' plans: take cover, close in, overwatch), `st.combat` in the sim (fighters, turn, seed). New player fields `hp`, `charge`, `rank`, `tools` (empty on older saves, like `locked`). Opponents are the sim's actors (`st.actors`, like Harold and the Electrons). The plot stays out of summaries (existing test).
- **Protocol 47:** combat messages (`act`: move, attack, overwatch, end turn) and the fight's state in the snapshot.
- **Client:** the combat camera, the grid overlay and path on the GPU (polygons like the rest), the fighters' poses (aiming, firing, stunned, a drone's model), the combat HUD (action points, hit chance, health and charge), the pad and touch routes (`REACH` and `TOUCH_SETS` tests still apply).
- **Generator** unchanged (the substation is drawn on an existing lot).

## Costs and how it is checked

- **Tests:** the grid matches what is solid; line of sight and cover agree with walls; a seeded fight replays exactly; the opponents never cheat (they act only on what they can see); a lost fight wakes you at the safehouse; the world doesn't move during a fight; lesson 3 runs start to finish headless; every combat action has a pad and touch route.
- **Review:** shots of the combat view (grid, path, cover marks, hit chance), the regional substation, the guards and drones.
- **Size:** the largest release since the renderer work. A first cut may leave out overwatch and the Pulse if the rest runs long; I'll say so if it does.

## Open questions

1. **Releases:** combat plus lesson 3 now, lessons 4 and 5 in v22.1 and v22.2 (recommended), or everything in v22.0?
2. **Fights:** non-lethal, security guards and drones, charge-powered tools (recommended), or something else?
3. **Camera:** a raised, tilted view over the frozen street (recommended), or the normal third-person camera with the grid drawn round you?
4. **Turns:** two action points each, your side then theirs (recommended), or each fighter in turn by an initiative order (Shadowrun's own)?

## Decisions (2026-12-19)

1. **Releases:** combat and lesson 3 in v22.0; lesson 4 in v22.1; lesson 5 and the callsign in v22.2.
2. **Fights:** non-lethal. Guards and drones of the grid operator's security; the arc caster, baton and Pulse run on charge, which refills at live feeders; losing wakes you at a safehouse.
3. **Camera** (the user's own answer, refined): the raised, tilted view, outdoors as well as in.
   - Everything tall (buildings, walls, poles, trees) is cut at **3 m**, the indoor walls' height, and fades out from the cut to nothing at **6 m**.
   - A cut building gets a **dark solid cap** across the cut, so it reads as a block on the grid.
   - **Fog of war** from what the player can see: never seen is black; seen before but out of sight now is dim, with enemies there hidden; in sight is full colour.
   - The view turns in **90° steps** (Q/E, the pad's bumpers, a two-finger twist).
4. **Turns: initiative order** (Shadowrun's own), not by side. Each round every fighter rolls initiative from the fight's seed (a base from their kind plus a roll), and they act from highest to lowest, sides mixed. On their turn a fighter has **2 action points** as proposed: move up to 6 squares for 1, attack for 1 (ends the turn), overwatch for 2. The order of the round is shown along the top of the screen.

So the pad's bumpers turn the camera in a fight; cycling targets moves to the D-pad's left and right.

## As built (v22.0)

As decided above, with these settled while building:

- **Numbers:** the player has 14 health, guards 6, drones 4. The arc caster hits for 4–5 at 80% (range 12, 10 charge), the baton for 3 at 90% (adjacent, free), the Pulse for 9 to drones and 1 to guards in a 3.2-square radius (35 charge). Guards' rifles hit for 2–3 at 70%, the stick for 3 at 85%, a drone's zap for 2 at 70% within 7. A chance falls 3% a square past four, cover takes 20 or 40, and the result stays within 5–95%. Initiative is a base (player 8, guard 6, drone 9) plus a d6 each round. A breach gives you +6 in round 1; an ambush gives them +3. With these, a simple scripted player wins about 70% of breaches and about 50% of ambushes (300 seeds).
- **Spotting:** unalerted guards watch the yard, not the street. They see you only inside the fence, within 7 squares, and never in the gate itself, so the gate can always be breached, however small the yard. Once a fight is on they see their full range.
- **The yard** is an empty vacant lot of 20 to 46 m in the spawn town, away from lesson 1's lot, and the farthest such lot from the relay. A lot's old wreck stands in the grid as half cover. If the lot has its own fence, that fence and its gate are the yard's, and only a lot whose gate faces the street is used. Of 16 seeds tried, all had a yard.
- **The view:** the camera stands 30 m out at a pitch of −0.82 and follows the fighter whose turn it is. On your turn, keys or the pad pull it halfway toward the cursor; the mouse never moves it (the square under the pointer would slide). The sky is black in a fight.
- **Losing** costs 10% of your cash and wakes you at Henry's door with full charge. Slipping away cools the yard until you are 60 m off.
- **Not done:** fights online (the server ignores `combat`); a fight anywhere but the substation; the Pulse's own release beat (it comes with lesson 3's reward and is first used in lesson 4).

## Lesson 4, *Induction* (v22.2): proposal

Against the code at v22.1. The story stops at `load-done` with residential, commerce and transit locked in. Civic and industrial still fall back when the lease runs out: lesson 4 takes **industrial**, lesson 5 civic.

### How it runs

1. **Harold calls** (`load-done` becomes his call, as `lessons-done` did). The town's works are drawing on the borrowed current through a failing transformer at the industrial plant, and the grid operator has put a new kind of drone on it.
2. **Farad meets you at the plant's gate.** Faraday found induction, so his Electron namesake teaches it. He explains: you never touch the live side; you work what it induces.
3. **The fight**, in the plant's yard: guards, drones and a **jammer drone** (see the questions). The plant is a real `plant` or `works` lot of the spawn town, chosen from the town (derived, not listed), with its own buildings on the grid as full cover. The yard is not empty: it has the tank farm, pipe racks and the plant's walls.
4. **The job**, at the plant's transformer bay: a panel, checked by the sim (see the questions).
5. **Reward:** the industrial feeder is locked in, the rank **CURRENT**, and a new tool (see the questions). Harold calls back with lesson 5's hook (a deliberate short to bring down a security grid).

### Technical shape

- `plantSite` in lessons.js, like `raidSite`, over a lot that has buildings. `fightGrid` already marks buildings as full cover; the yard's own parts (a transformer bay, pipe racks, drums) are added where the lot is open.
- The jammer is a new `KINDS` entry and the new tool a new `TOOLS` entry in combat.js; the opponents' plan learns to keep the jammer near the player.
- A new panel in lessons.js (`inductionPuzzle`), checked only by the sim, as `loadPuzzle` is.
- Versions: protocol 48 if a message or status field changes (likely: the jammer's field in the fight view); generator unchanged.

### Open questions

1. **The panel's job:** **transformer taps** (recommended): three plant loads each need a voltage; you set the secondary winding's taps (turns ratios) and close the core, while the primary stays live and untouchable (a touch flashes and resets). Or an **inductive pickup**: place a coil beside a live cable to draw power for a dead plant without contact, finding the spot where the field is strongest.
2. **The jammer drone:** it **jams the arc caster** within 3 squares (recommended; you answer with the baton or the Pulse, which shorts drones). Or it **jams your sight** (the fog closes in within 4 squares of it). Or both.
3. **The new tool:** **the coil** (recommended): a trap set on a square within 4; the first opponent to step on it is stunned for its next turn (one action, 20 charge). Or no new tool, but upgrades: the arc's range to 14 and the charge to 120.
4. **Where:** the town's **plant**, among its own buildings (recommended). Or another fenced yard on an empty lot, as in lesson 3.

### Decisions (2026-12-19)

1. **The panel:** transformer taps. Three loads, each on its own secondary winding; set each winding's tap so its voltage matches, then close the core. The primary is live and can't be touched.
2. **The jammer drone** jams the arc caster within 3 squares of it.
3. **The new tool:** the coil, a trap set on a square within 4 (one action, 20 charge); the first opponent to step on it loses its next turn.
4. **Where:** the town's plant, among its own buildings.

### As built (v22.2)

As decided, with these settled while building:
- **Numbers:** the jammer has 5 health, initiative 7, sight 10, a zapper, and a field of 3 squares. While outside its field it spends its first action closing in, and it prefers to stand 2 to 3 squares from where it last saw you. The coil reaches 4 squares, needs open ground in sight, costs 20 charge and one action, and only one is out at a time. It stops a mover on its square, and the lost turn is the mover's next one.
- **The plant:** the spawn town's first plant lot (by position) whose gate meets a pavement; all 16 seeds tried had one. Two guards, a drone and the jammer. The transformer bay goes on the first clear spot found deep in the grid; the barriers and drums only where there is room.
- **The panel:** volts per turn of 2 to 6 and primaries of 400 to 1,200 turns; taps of 20 to 150 turns; three loads on different taps, so there is one answer. Every winding starts on a wrong tap.
- **Not done:** a win-rate sweep for the plant fight; fights online.

## Lesson 5, *Short circuit*, and the callsign (v22.3): proposal

Against the code at v22.2. The story stops at `induction-done` with four feeders locked in; **civic** is the last one that falls back when the lease runs out. The outline asked for "a larger raid where a deliberate short takes a security grid down, then the callsign ceremony". Lesson 5 is the last lesson and closes the first act: all five feeders locked, the rank **ARC**, and the player's **Electron callsign**.

### Where it stands

- **The civic plaza** is there in every spawn town: the 16 seeds tried all have one, about 70 m square, City Hall at the back facing a fountain, 0.6 to 1.7 km from the plant (`civic` in the town's layout, `nearestCivic`; City Hall is the building with `hall`). The generator need not change.
- **Reusable:** fight sites (`FIGHT_SITES`, `fight` and `meetAt` in a mission), the jammer and the coil, the panels checked only by the sim, Harold's calls, the Electrons' scenes.
- **Names left from the agreed list:** members follow electrical units (Ohm, Farad and Henry are in the game; Joule and Coulomb are not yet).

### How it runs

1. **Harold calls** (`induction-done` becomes his call). The grid operator has taken City Hall: its basement switch room feeds the civic line, and they have ringed the plaza with an electrified security fence and floodlights, all fed from the civic feeder itself.
2. **An Electron meets you outside the plaza** (see the questions) and teaches the deliberate short: almost no resistance, so a huge current, so the breaker trips, and you choose *which* breaker.
3. **The job and the fight** (see the questions for the order). The plaza fight is the largest yet: City Hall and the fountain as full cover, benches, planters and the plaza's trees as half cover, and more opponents (three guards, two drones, the jammer).
4. **Reward:** the civic feeder is locked in, so all five are and the lease no longer matters (the countdown leaves the HUD; the city stays lit). The rank **ARC**. Then the **ceremony**, where Harold gives you your callsign (see the questions).
5. **After:** a new open stub ("the Society has more for an ARC"). The hidden plot is still kept server-side: no dialogue line names where the diverted power goes.

### The panel: a short in the right place

The lesson is **selectivity**. The fence's supply hangs off the civic line through a chain: the civic breaker (big), then the fence's breaker (small), then the fence. You place a **shorting bar** across one of several points along the run. Each point's fault current is the supply's volts over the resistance up to that point (the cable's length counts), shown when you test it. A short trips every breaker whose rating it beats:
- too close to the supply: the civic breaker trips too, and City Hall goes dark (a reset, and the guards are alerted);
- too far along: the fault current is under the fence breaker's trip, and the bar just glows (nothing trips);
- right: over the fence breaker's trip and under the civic breaker's. The fence drops and the civic line stays up.
Seeded per game, one right point (or a narrow band), checked by the sim like the others.

### Technical shape

- `civicSite` in lessons.js over the town's civic plaza, like `plantSite`: City Hall and the fountain from the world (`keep`), plus the fence line round the plaza's open sides (drawn by the client while it is live), the floodlight poles, the cabinet with the panel, and the posts. Fight site `civic` in `FIGHT_SITES`.
- `shortPuzzle` and `shortCheck` in lessons.js.
- The callsign: a field in the campaign (`callsign`), on older saves empty; the dialogue fills `{callsign}`; the HUD shows it beside the rank. Online, the player's name stays what it is.
- Versions: protocol 49 (the callsign's action and field, the fence's state); generator unchanged.

### Open questions

1. **The short and the fight, in which order:**
   - **Short first, then fight** (recommended): the cabinet stands outside the fence; the right short drops the fence and the floodlights, and you breach in the dark. A wrong short that trips the civic breaker alerts the guards, so you fight without the first move. It changes the pattern of lessons 3 and 4 (fight, then panel).
   - **Fight first, then the short** at the switch room in City Hall's basement, as in lessons 3 and 4.
   - **The short in the fight:** floodlight pylons shield the guards (their cover counts one step higher) until you short a pylon's junction, standing beside it, for one action. No panel.
2. **Who teaches it:**
   - **Joule, a new Electron** (recommended): a short is all energy turning to heat, and Joule's name is on that law. They meet you at the plaza's corner.
   - **Ohm**, who taught lesson 2: a short is Ohm's law with the resistance near nothing.
3. **The callsign:**
   - **Pick from a list** (recommended): units nobody in the Society uses yet: Volt, Ampere, Tesla, Weber, Hertz, Siemens, Gauss, Kelvin. Harold offers three, drawn from the seed, and you choose.
   - **Type your own**, filtered (a length limit and a word list): no list of brands or bad words can be complete.
   - **Given, not chosen:** Harold names you, from the seed.
4. **The ceremony:**
   - **Everyone on City Hall's steps** (recommended): Harold, Farad, Ohm, Henry (and Joule) stand there when the lights come back, and Harold names you. This needs a scene with several actors at once (new work: the scene code knows one actor).
   - **Harold alone**, in person at the plaza (the scene as it is).
   - **On the radio**, with each Electron saying a line.

### Decisions (2026-12-20)

1. **Order:** the short first, then the fight. The cabinet stands outside the fence. The right short drops the fence and the floodlights, and you breach in the dark and move first. A short that trips the civic breaker alerts the guards: City Hall goes dark, the panel resets, and the fight starts without your first move.
2. **The teacher:** **Joule**, a new Electron, who meets you at the plaza's corner.
3. **The callsign:** Harold offers three, drawn from the seed out of Volt, Ampere, Tesla, Weber, Hertz, Siemens, Gauss and Kelvin, and you choose one.
4. **The ceremony:** everyone on City Hall's steps (Harold, Farad, Ohm, Henry and Joule) as the lights come back, and Harold names you. The scene code learns to show several actors at once.

### As built (v22.3)

As decided, with these settled while building:
- **The plaza:** the spawn town's civic plaza (nearest the relay). The fence runs from City Hall's front corners round the plaza, 3 m in from its edge, with a 4.4 m gate in the front. The cabinet stands outside the fence, 15 m to the west of the gate. The fight's grid runs from the plaza's front edge towards City Hall. On a deep plaza City Hall's front lies beyond it, and the posts are held on the grid.
- **The short:** a 240 V supply, the source's resistance 30 to 45% of the civic breaker's threshold resistance, and six points. The fence breaker trips over 30 to 80 A, the civic breaker over 150 to 300 A. The right point is the second to the fifth, and no point's current is within 6% of a rating. Reading a point shows the total resistance to it.
- **The live fence** throws a player back out (10 charge, at most every 1.5 s) from Harold's call until the short. A civic trip kills the civic feeder until the fight is won.
- **The crowd** stands in a row either side of Harold, 1.4 m out from City Hall's door, and leaves with him.
- **Not done:** a win-rate sweep for the plaza fight; fights online.
