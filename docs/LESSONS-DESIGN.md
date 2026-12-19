# Lessons 1 and 2: Continuity and Resistance (v21.33)

The story resumes after the engine work (order of 2026-12-18). This is the plan for Harold's first two lessons against the code as it is at v21.32. Agreed earlier and not reopened here: Society of Watt, Harold, Electrons; the lease of three game days; lessons 1 and 2 together, with no combat; each lesson has the player act on the grid and **locks a feeder in** (it stays live after the lease); combat and lessons 3 to 5 are v22.0. The hidden plot stays server-side.

## Where it stands

- **Missions** are data in `campaign.js`: `dark-city` → `meet-harold` (Harold's scene) → `continuity`, an open stub: "Harold will call when the first lesson is ready: following a feeder from the substation fence back to the street."
- **The grid** (`grid.js`) has five feeders (civic, residential, commerce, transit, industrial), each dead, emergency or live. After Harold every feeder is live on the lease; when it runs out they fall to emergency. Nothing locks a feeder in yet.
- **No substations exist.** "Substation" appears only in dialogue and the brief. The world has utility poles along lanes and country routes, and lots of kinds such as `works`, `yard`, `plant` and `vacant`.
- **Puzzles:** one, the relay console (`relayPuzzle.js`): a 7×7 grid of rotating tiles, seeded by the world and the building, checked by the sim. The `console` action already names which console it is.
- **Harold** only appears in person (`harold-intro`, run up and talk). The player has a `commlink` from the relay mission, unused so far.

## Proposal

### How a lesson runs

1. **Harold calls on the commlink.** A short radio conversation (the dialogue system, `who: 'harold'` on the radio, no body, no scene camera), a minute or so after the previous mission ends and while you are on foot. It sets the objective.
2. **You go somewhere real.** An objective marker, as for the relay.
3. **You do the electrical job** at a panel: a small puzzle, checked by the sim like the relay.
4. **The feeder is locked in.** The campaign gains `locked: [feederIds]`; `expireLease` leaves a locked feeder live. A toast says what changed (e.g. "RESIDENTIAL FEEDER LOCKED IN · the houses keep their lights when the lease runs out").
5. **Harold calls back** with a few lines and the next lesson's hook.

### Lesson 1, *Continuity*: follow the feeder

- **Where:** the town's substation, found from the town itself (like `relaySite`): the nearest `works`, `yard` or `vacant` lot of the right size to the edge of the spawn settlement's residential area, seeded by the world. No list; the same lot for the same seed. It is drawn as a substation: a chain-link fence with warning signs, two transformers, a steel gantry, insulators and a control hut. (A drawing of an existing lot, so the world generator is unchanged.)
- **The trace:** at the fence, Harold explains the residential feeder leaves underground. Buried-cable marker posts ("CAUTION · HIGH VOLTAGE CABLE BELOW", orange tops) run along the streets from the substation to a green **street cabinet** on a pavement 400 to 800 m away in the houses, along the road network. The commlink shows a signal strength meter on the HUD that rises as you stay over the cable, so a missed turn is noticed. The marker posts are derived from the route (seeded path along roads), not listed.
- **The job, *continuity* itself:** the cabinet's panel has 8 terminals joined by links, one of them open. You have a continuity tester: pick two terminals and it beeps if current flows between them. Find the open link with as few probes as you can (there is no limit; Harold comments on a tidy search), then replace it. The layout and the broken link are seeded. This teaches what continuity means.
- **Reward:** the residential feeder is locked in.

### Lesson 2, *Resistance*: share the load

- **Where:** the commercial street cabinet that feeds the town's shops, from the commerce district (seeded), with a short radio briefing: the borrowed current is overheating the commercial line.
- **The job, *resistance*:** the panel shows three breakers with ratings and six shop loads (a bakery's ovens, a laundromat, a cold store…), each drawing a current. Move the loads between breakers so none goes over its rating; the ammeters and a heat bar show the effect of each move (a load's current is its supply voltage over its resistance, shown in plain words). Seeded so there is always an answer, and more than one.
- **The double meaning:** Harold's call-back names the Society as the resistance, and introduces the rank ladder: you are now a *Static*.
- **Reward:** the commerce feeder is locked in (fuel pumps stay live after the lease).

### Technical shape

- **Sim (shared):** `substationSite()`, `cableRoute()`, `streetCabinet(kind)` in world.js, derived and cached like `relaySite`; the generic `console` action carries the puzzle id (`continuity`, `resistance`) and the answer; `continuityPuzzle(seed, id)` and `loadPuzzle(seed, id)` in new shared files, each with a checker the sim runs; radio conversations as dialogues with a `radio: true` flag (no Harold body, no traffic halt, no scene camera; the clock is not held).
- **Campaign:** missions `continuity` and `resistance` with `console` ids and `done.lock`; `locked` in the save (empty on older saves, like `flags`); `CAMPAIGN_VERSION` stays 2.
- **Client:** the substation and cabinet drawings (kept in the props meshes), marker posts, the commlink signal meter, the two panels (as the relay console's screen is built).
- **Versions:** generator unchanged (everything is derived from existing lots and roads); the protocol likely unchanged (the `console` message already names its console). If a new message turns out to be needed, protocol 47.

## Costs and how it is checked

- **Tests:** the sites and routes are the same for a seed and different between seeds; every cabinet is reachable on foot from the substation along roads; each puzzle has an answer and its checker refuses wrong ones; a locked feeder stays live when the lease expires; the plot never reaches a client summary (existing test).
- **Play:** a headless run of both lessons start to finish; shots of the substation, a marker post, the cabinet and both panels for your review.
- **Performance:** a few hundred props more near the route; measured once.

## Open questions

1. **Lesson 1's job:** the continuity tester (probe pairs, find the open link; recommended), or reuse the relay's rotating tiles?
2. **Lesson 2's job:** sharing loads between breakers under their ratings (recommended), or something else you had in mind for *Resistance*?
3. **Substations:** one in the spawn town, drawn on an existing lot (recommended; no generator change), or generated in every town now, ready for v22.0's raids (a generator bump)?
4. **Harold's calls:** by radio (recommended), or in person each time with the scene camera?

## Decisions (2026-12-18)

1. **Lesson 1:** the continuity tester.
2. **Lesson 2:** sharing the load between breakers.
3. **Substation:** one, in the spawn town, drawn on an existing lot; the generator is unchanged.
4. **How lessons are given** (the user's own answer): "After each encounter he gives you an address, then you go to each of those locations, and meet an electron that introduces each mission." So:
   - Harold's first scene ends with the first address. When lesson 1 is done, Harold gives the second address over the commlink (a short call; the in-person scene stays his first meeting).
   - At each address an **Electron** waits by the door and meets you in person (the scene camera and the traffic halt, as for Harold): **Farad** for *Continuity*, **Ohm** for *Resistance* (callsigns from the agreed list). They set the job and send you to the substation or the cabinet.
   - An address is a building's door in the spawn town, worked out from the seed (like the relay), and named by its street in the dialogue.

### The chain of missions

`meet-harold` (ends with address 1) → `continuity` (go to address 1, meet Farad) → `continuity-trace` (from the substation fence along the cable to the street cabinet; the tester) → `resistance-call` (Harold on the commlink: address 2) → `resistance` (go to address 2, meet Ohm) → `resistance-load` (the commercial cabinet; share the load) → `lessons-done` (an open stub: Harold will be in touch; v22.0).

## As built (v21.33)

- As proposed, with the decisions above. The places are in `lessons.js` (`lessonSites`); the missions in `campaign.js`; the scenes in `dialogue.js`; the sim's part in `sim.js` (`missionTarget`, `meetElectron`, `lessonConsoleNear`, `checkFence`, `lessonSolve`); the drawings, the cable meter and the panels in game.js (`drawLessonSites`, `objectiveHTML`, `openLessonPanel`).
- The marker on the map points at the substation gate until you reach it (within 20 m); past the fence there is no marker, only the CABLE meter (full within 2.5 m of the cable, nothing past 40 m).
- Harold's call comes 25 s of play after lesson 1, when you are on foot or stopped.
- Not solid: the substation, the cabinets and the marker posts are drawn each frame and can be walked through. A later release can make them solid (`entranceParts`-style) or keep them on the GPU with the props.
