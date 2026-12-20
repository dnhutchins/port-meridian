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
