# Chapter 2, Data & Communications: proposal

Against the code at v22.4 (2026-12-21). The story so far ends at `short-done`: every feeder is the city's, you are an Electron with a callsign and the rank ARC, and "Harold will be in touch". This document gives the story its chapters and designs the second one. Chapters 3 and 4 are sketched only, to keep the arc in view; each gets its own design later.

## The chapters

| Chapter | Theme | Built |
| --- | --- | --- |
| 1. Electricity | Bring the power back: the relay, Harold, lessons 1 to 5, the callsign | v21.0 to v22.3 |
| 2. Data & Communications | Bring the city's links back: splice and configure fiber between Port Meridian and the next city | this document |
| 3. Systems & Software | Run what the links carry: servers, switching, configuration, the systems the corporation runs | later |
| 4. Hacking & decking | Go into the network itself, with a deck, to reach what the plant's power is feeding | later |

- Each mission gets a `chapter` (1 to 4). The journal shows "CHAPTER 2 · DATA & COMMUNICATIONS" above the mission, and a chapter's first mission opens with a title card (the big text already used for ranks).
- Chapter 1's missions are given `chapter: 1`. Old saves need nothing: a mission's chapter comes from the mission, not the save.
- The hidden plot (`plot` in campaign.js: the plant runs, 586 MW of its 640 go to a facility the player hasn't found) stays hidden through chapter 2. Chapter 2 may plant one clue the player can see (below). The reveal belongs to chapters 3 and 4, and `plot` still never reaches a client.

## Chapter 2's story

The power is back, but the city is still cut off. The phones are dead, the radio only reaches across town, and nothing comes in from outside. The corporation that took City Hall also cut Port Meridian's fiber link to the next city, so nobody beyond the metro knows what is happening here. The Society can't grow past one city without it.

Harold calls: he has found someone who knows light the way the Electrons know current. **Baud**, an old telephone-exchange technician (a new Electron; the Society's names are units, and the baud is the unit of signalling rate), runs the chapter's lessons.

1. **Lesson 2.1, *Splice*** (at Port Meridian's exchange). The exchange is an office building downtown; the carrier room is in the back, like the relay's cabinet in chapter 1. The cable was cut where it leaves the building. Baud shows you the splice tray. You match the strands by their colour code, cleave and fuse each one, and keep every splice under the loss Baud allows. *Teaches:* fiber's colour code, and loss in decibels.
2. **Lesson 2.2, *Budget*** (the same exchange, its rack). Baud has optics of three strengths. You read the link's length (the real road distance to the next city, from the world), add up the loss (fiber per km, each splice, each connector), and pick the optic whose power budget covers it with the margin Baud asks for: the weakest doesn't reach, the strongest blinds the far receiver. You also set the pair's direction: transmit on one strand goes to receive on the other at the far end. *Teaches:* the loss budget, and transmit/receive polarity.
3. **Lesson 2.3, *Far end*** (the next city). The light leaves Port Meridian, but nothing answers. The far exchange is in the next city (a separate city, not one of the metro's own; 3 to 8 km away on every seed measured), and the operator holds it. You travel there (drive, or fly), get in past its guards (a fight, like chapter 1's), and splice and patch the far end. When both ends are lit, the link comes up.

**When the link comes up:** the next city's Society cell answers on the radio, and the Society now spans two cities. The chapter ends with a call from Harold, or a scene with Baud and the far cell (to be decided with the lessons' dialogue).

**The clue:** while the link is down, Baud's light meter shows one more lit pair in the exchange that isn't the city's: the corporation's own dark fiber, carrying traffic out of town toward the plant. Nothing more is said in chapter 2. It points at chapters 3 and 4.

## The panels

Each is a panel like chapter 1's (keys, pad, touch), answered in the client and checked by the sim. The numbers come from the seed.

- **Splice tray (2.1):** two ends of a 12-strand cable, in the standard order of the fiber colour code (blue, orange, green, brown, slate, white, red, black, yellow, violet, rose, aqua). One end's tube is cut short, so its strands sit in a different order. You join each strand to its own colour. Each fusion shows its loss (from a cleave angle you set with a small adjustment): over 0.1 dB, Baud makes you redo it. Six strands are enough; the rest are spares.
- **Loss budget (2.2):** a short sum on the panel: length × 0.35 dB/km, plus splices × 0.1, plus connectors × 0.5, against each optic's launch power and the receiver's range. One optic fits with the margin. A second puzzle on the same panel sets the transmit and receive strands.
- **Far end (2.3):** the same splice tray in the far exchange, then the patch. The far end's strands must cross to match your transmit and receive. If they are wrong, the light meter shows light where there should be none, and you redo the patch.

## The places

Worked out from the world, never listed (like chapter 1's sites):

- **Port Meridian's exchange:** a downtown office building of its own (not the relay's), picked like the relay, with an inside whose back room holds the carrier rack.
- **The next city:** the nearest city that isn't one of the spawn metro's own, measured by road. Its exchange is picked the same way in that city. Its name comes from the world (e.g. Beacon Bay for `harbor-falcon-42`).
- **The far exchange's guards:** a fight site over the exchange building's surroundings, like `plantSite` and `civicSite`. This is the first fight away from the spawn town, so the far city's chunks must be built when the site is worked out. The site is computed on demand, not at start.

## Technical shape

- `lessons.js` gets `exchangeSite` (both ends) and `nextCity()`. `campaign.js` gets the missions, each with a `chapter`, and the link's state (`campaign.links`: `{ id, state: 'cut' | 'near' | 'lit' }`). `dialogue.js` gets Baud and the calls. `sim.js` gets `spliceSolve` and `budgetSolve`, and the far fight's entry in `FIGHT_SITES`.
- The client: three panels, the chapter card, the journal's chapter line, the exchanges' racks and the cable where it was cut (drawn from the sites), and Baud's look.
- Protocol 50 (the new panels' messages and the link state); generator 36 is unchanged, since nothing in the world moves.
- Tests: the sites over many seeds (an exchange in each city; the next city is never in the spawn metro; reachable by road); each puzzle over 400 seeds (one answer, no ties); the whole chapter run in the sim; the hidden plot still absent from every summary.

## Releases

Like chapter 1, one lesson per release:

- **v22.5:** chapters in the journal and the title card; Harold's call; Baud; lesson 2.1 (the exchange, the splice tray).
- **v22.6:** lesson 2.2 (the optic and the budget, polarity; the light leaves, nothing answers).
- **v22.7:** lesson 2.3 (the next city, the fight, the far end, the link up, the chapter's end).

## Chapters 3 and 4 (sketch only)

- **3. Systems & Software:** with the link up, the Society can see the corporation's traffic. Lessons in configuring what the network runs: addressing, routing, a switch's configuration, a server's services, maybe an outage you fix from a console. The dark fiber's far end is found.
- **4. Hacking & decking:** the player gets a deck and goes into the network itself, a space of its own with its own look and rules, to reach the facility behind the diverted power. The word "matrix" is a common term in the genre, but its look and name will be our own (no film's look, no copyrighted names). How that space is drawn is a design of its own (renderer section first).

## Open questions

1. **Who teaches:** Baud, new (recommended); or an existing Electron (Ohm, say); or two new ones, one per city.
2. **The panels:** the three above: the splice tray, the budget with polarity, the far end (recommended). Or simpler: the splice tray only, in both exchanges.
3. **The far exchange:** held by the operator, with a fight (recommended). Or no fight in chapter 2 (get in by a puzzle, like the fence). Or a fight plus a field break: a third splice by the road, found from a light-trace reading.
4. **Which city:** the nearest separate city, 3 to 8 km by road (recommended). Or a far city on the interstate, tens of km away, a proper flight.

## Decisions (2026-12-21)

1. **Teacher:** Baud, a new Electron.
2. **Panels:** all three: the splice tray (2.1), the budget with polarity (2.2), the far end (2.3).
3. **The far exchange:** held by the operator, with a fight.
4. **The next city:** the nearest city outside Port Meridian's metro, by road.

## As built (v22.5): chapters, Harold's call, Baud, lesson 2.1

- **Chapters:** `chapter` on a mission (none: chapter 1), `CHAPTERS` and `chapterOf` in campaign.js; the summary carries `chapter` and `chapterName`. The journal's first row is "CHAPTER n · NAME", and moving into a new chapter shows its title card (`seenChapter` in game.js).
- **Missions:** `short-done` is no longer open: Harold calls 40 s after the ceremony (`harold-call-6`), then `exchange` (meet Baud, `meetAt: 'exchange'`, `baud-splice`) → `splice` (console `splice`; flag `near-spliced`) → `splice-done` (the open stub for lesson 2.2).
- **The exchange:** `exchangeSite()` in world.js, picked like `relaySite` among the spawn town's offices (never the relay's). Its inside gets a carrier rack in a back room (`installUtilityCloset(B, true)`: `utilityCloset.carrier`). That changes one building's interior, so it is **generator 37** (the design expected none). `lessonSites().exchange` has its door, address and `meet`.
- **The splice tray:** `splicePuzzle`, `spliceLoss`, `spliceCheck` in lessons.js. The far tube's 12 strands are shuffled (at most one of the first six in its own place). Each of six splices has a seeded core offset (dx, dy) of 2 to 6 steps in all, and a base loss of 0.02 to 0.04 dB. A splice's loss is base + 0.03 dB × the remaining offset squared; the limit is **0.07 dB** (the design said 0.1), so one step off on one axis passes and a step off both ways fails. The answer is [far strand, ax, ay] per strand; the sim checks it at the rack (`spliceSolve`, `consoleNear` returning 'splice').
- **The panel** (`drawSplicePanel`, `spliceAct`, `SPL` in game.js): strands with ◀ ▶, the far tube by place, the splicer's X and Y views, and FUSE. Keys: ↑ ↓ strand, ◀ ▶ partner, Enter to the splicer; there arrows move the core and Enter fuses. A wrong colour sends you back to the strands. Pointer: rows, arrows, the views (upper half up, lower down), FUSE.
- **Protocol 50:** the `splice` console and the summary's chapter.
- **The clue:** Baud's last line mentions a lit pair in the rack that is neither the Society's nor the city's. Nothing else yet.
- **Checked:** `fiber.test.mjs` (4 tests): the exchange in four seeds, the puzzle over 400 seeds, the whole lesson in the sim, and the relay unchanged. `campaign.test` holds every mission's `next` to exist, with only the last open. A headless page on this machine's Intel GPU ran 16 checks, all passed. That run found a real bug, now fixed: after a wrong colour the arrows still moved the core.

## Lesson 2.2, *Budget* (v22.6): proposal

After the splice, light has to reach the next city: enough to be heard there, not so much it blinds the receiver. Then it has to go down the right strand.

### Flow

1. `splice-done` becomes a call: about 30 s after the splice, Baud calls on the commlink. The cut's near end is done, but there are three optics in the drawer, and only one is right for a cable this long. Baud names the next city.
2. `budget`: back at the same carrier rack (the panel is a second page of the rack). Pick the optic, patch transmit and receive, and SEND LIGHT.
3. The light leaves, and nothing comes back: the far end is still cut. Baud: "Then we go to {nextcity}." The mission after is the open stub for lesson 2.3.

### The next city and the cable's length

- `nextCity()` in lessons.js: the nearest city outside the spawn metro, measured along the roads: a shortest path over the world's lattice of towns, where each step is the trunk highway between two neighbouring towns. It is worked out from the seed alone (highways and towns are computed lazily), so it doesn't depend on what has been built.
- The cable's length is that route's length: the exchange to the town's gate, the highways' own lengths, through any town on the way (gate to gate), and the far town's gate to its middle. Measured over 8 seeds: 2.8 to 6.3 km (Beacon Bay, 3.3 km, for `harbor-falcon-42`).

### The panel

- **The budget**, shown as a sum to fill in:
  - the length × 0.35 dB/km;
  - splices × 0.1 dB: the cable comes on 2 km reels, so one splice per joint between reels, plus the two ends;
  - connectors: 2 × 0.5 dB.

  The panel shows each part's figure as you pick, and the total.
- **Three optics** (generic, no brands): short, long and extended reach, each with a launch power. The far receiver works between a sensitivity and an overload level; Baud wants 3 dB of margin over the sensitivity.
  - The received power is the launch power minus the loss, and exactly one optic lands inside the window.
  - The weakest doesn't reach. The strongest overloads the receiver: Baud's line is "you'll blind it".
  - The numbers come from the seed, arranged so the window holds exactly one optic.
- **Polarity:** the near end has a TX port and an RX port, and blue and orange are the working pair. The far side's tag (it was re-terminated) says which place in its tube the receiver is on, "RX ON #5". You look up that place's colour in the far tube you saw in lesson 2.1 (the panel shows the tube again). Then TX goes to that colour and RX to the other strand of the pair.
- The answer is [optic, the strand on TX]; the sim checks it. A wrong answer is explained without giving the right one: too weak, blinded, or the light going into the far side's transmitter.

### Tests

- `nextCity` over many seeds: never in the spawn metro; the same each time; a route length within a sane range.
- The puzzle over 400 seeds: one right optic, never at the window's edge; the polarity right.
- The flow in the sim, and the panel in a browser.

### Open questions

1. **The cable's length:** along the roads, as above (recommended). Or the straight line between the two towns, simpler but less true.
2. **The polarity clue:** the far tag names the receiver's place in the far tube, so lesson 2.1's tube matters (recommended). Or the tag simply names the colour.
3. **How the lesson starts:** Baud calls you back to the rack (recommended). Or Baud waits in the rack room in person (people inside buildings would be new work).

### Decisions (2026-12-21)

1. **Cable length:** along the roads.
2. **Polarity clue:** the far tag names the receiver's place in the far tube.
3. **Start:** Baud calls you back to the rack.

### As built (v22.6)

- `splice-done` is now Baud's call (`baud-call-budget`, 30 s, outside: a call never comes while you are indoors), then `budget` (console `budget` at the same rack; flag `light-sent`), then `budget-done`, the open stub for lesson 2.3.
- `nextCity()` in lessons.js: a shortest path (lowest total length) over the town lattice from the exchange's door. The steps are the trunk highways (`highwaysNear`, key `H:i:j:dir`); it is free to cross a town between its gates and ends at the far town's middle. `km` is rounded to 0.1. It gives Beacon Bay, 3.6 km, for `harbor-falcon-42`.
- `linkLoss(km)`: 0.35 dB/km, a splice at each end and one per 2 km reel joint at 0.1 dB, two connectors at 0.5 dB. `budgetPuzzle`:
  - the receiver's sensitivity is −14 to −11 dBm and its overload 9 dB above that; Baud's floor is 3 dB over the sensitivity;
  - the three optics' launch powers are 8 dB apart, and the right one arrives 1 to 3 dB inside the window (never within 0.5 dB of an edge).
  `budgetCheck` gives 'ok', 'weak', 'blind' or 'polarity'.
- Polarity: blue and orange are the working pair; the far tag names the receiver's place in lesson 2.1's far tube (`rxPlace`).
- The rack now opens whichever of its lessons is current (`consoleNear` returns 'rack'; `RACK_LESSONS`).
- New fill-ins for missions and dialogue: `{nextcity}` (title case) and `{cablekm}`.
- Protocol 51 (the `budget` console). Generator unchanged (37).
- Checked: `budget.test.mjs` (3 tests):
  - the next city on six seeds: never in the spawn metro, the same whatever has been built;
  - 450 puzzles: the loss adds up, one optic, never on an edge, the tag's place;
  - the whole lesson in the sim, every wrong answer explained.

  A headless page ran 7 checks, all passed.

## Lesson 2.3, *Far end* (v22.7): proposal

The light leaves Port Meridian and nothing answers, because the far end is cut and the operator holds the next city's exchange. Lesson 2.3 takes you there: a fight for the far exchange, the far splice and patch, the link comes up, and chapter 2 ends.

### Flow

1. `budget-done` becomes Baud's call (about 30 s, as in 2.2): the far exchange is in {nextcity}, and the operator's people are in it. Then `far-road`: get to {nextcity}. The marker is the city's gate on the trunk road you came by, then the exchange once it is known (below).
2. `far-fight`: the operator's crew holds the far exchange's forecourt (a `fight` with its own site in `lessonSites()`, `farx`). Lose and you wake beside Baud at the gate (`FIGHT_SITES.farx`).
3. `far-splice`: inside, at the far carrier rack (the same `utilityCloset.carrier`), the far end's panel (below). It opens only after the win.
4. The link comes up: the chapter's ending (below), and `far-done`, the open stub for chapter 3.

### The far exchange: worked out away from the spawn town

- `farExchangeSite()` in world.js picks an office in the next city's middle, the way `exchangeSite()` picks one in the spawn town: downtown first, seeded by the city's key, the first whose inside can take a carrier rack.
- The spawn town is always built; the next city is not. Building the city's middle (the units within 60 m of its centre) costs 0.9 to 2 s and 40 to 80 MB in Node on this machine (3 seeds, 3 to 4 units; it holds 45 to 63 offices). The whole city would cost 4 to 8 s and 200 to 400 MB, which is too much.
- So the site is worked out once `far-road` starts (from the call on, never at load), by building those units and pinning them like the spawn town's (`pinUnits`), on the server and in the offline sim alike. The answer depends only on the seed: a unit's buildings are the same whenever it is built, and the shared tests check it with the world streamed differently first.
- Until it is worked out, the marker is the city's gate.
- The fight's yard is the exchange's forecourt: the street front of its lot, fenced by the operator like the civic plaza (`farxSite`, built the way `civicSite` is: barriers and parked vans as cover, the fence, a gate on the pavement). The crew is four guards, a drone and a jammer, one more than lesson 5, since this is the chapter's last fight.

### The far end's panel

- **Splice:** the same tray as 2.1, from the other side. The near colours (blue, orange and the rest, in order) must go to the far tube's places, which the far side re-terminated by place: you look each colour's place up in the far tube, as you did for the tag in 2.2. Losses and the 0.07 dB limit are as in 2.1. The tray is new, seeded by `far-splice`.
- **Patch:** the far transceiver's RX goes to the strand your TX is on (2.2's answer, shown as "NEAR TX ON BLUE"), its TX to the other.
- **The light meter:** once both are right, the meter reads what arrives. It is exactly launch minus loss from 2.2, so the sum you made there is the number you see now. Then LINK UP.

### The chapter's end

The link comes up and the meter shows a second carrier: the lit pair from 2.1 ("it isn't ours, and it isn't the city's") runs here too, into this exchange and on. Baud, quietly: someone has been using the dark city's fibre the whole time. Harold calls: power and links are back between two cities, and the next job is what runs over them. A title card shows "CHAPTER 3 · SYSTEMS & SOFTWARE", and `far-done` is the open stub.

- The hidden plot (`plot` in campaign.js) stays out of the summary. The lit pair is only a clue, in dialogue.

### Technical shape

- shared: `farExchangeSite`, `pinUnits`, `farxSite`, `farSplicePuzzle`/`farSpliceCheck` (lessons.js), missions `far-road`, `far-fight`, `far-splice`, `far-done`, dialogues `baud-call-far`, `baud-far` and `harold-call-7`, and `FIGHT_SITES.farx`. `consoleNear` returns 'rack' at the far exchange's rack too, and `RACK_LESSONS` gains `far-splice`.
- client: the panel `drawFarPanel` (tray, patch, meter), the yard's drawing from `parts` (as the civic plaza's), and the HUD's name 'EXCHANGE' at the far one too.
- Protocol 52 (a new console). The generator is unchanged unless pinning changes what is generated (it must not).
- Tests: the far site is the same however the world was streamed, and the spawn town is untouched; the yard is reachable and its gate is on the pavement; 400 trays; the whole lesson in the sim; a headless page that drives there (or is put at the gate), fights, splices and sees the link come up.

### Open questions

1. **Getting there:** drive yourself, Baud drives you (a scene, then a ride), or the train?
2. **The fight's site:** the exchange's forecourt fenced off (as above), a fight inside the exchange (a new indoor grid), or a lot beside it?
3. **The far panel:** the splice, patch and meter as above, or an OTDR trace (find the cut by its distance) instead of the splice?
4. **The chapter's end:** the second carrier and Harold's call as above, or only Baud's thanks and the chapter 3 card?

### Decisions (2026-12-21)

- You drive yourself. The marker is on the city's gate, then on the exchange.
- The fight is in the far exchange's forecourt, fenced by the operator: four guards, a drone and a jammer.
- The far panel is the splice, then the patch, then the meter, which reads exactly 2.2's launch minus loss.
- The ending: the second carrier, Baud's line, Harold's call, then the chapter 3 card. Only a clue; the plot stays hidden.

### As built (v22.7)

- **The flow:**
  - `budget-done` is Baud's call (`baud-call-far`).
  - `far-road`: Baud waits at the edge of the next city (`meetAt: 'fargate'`, from `nextCity().gate`, where the trunk road comes in); the scene is `baud-far`.
  - `far-fight`: fight `farx`, which completes the mission on the win.
  - `far-splice`: console `far-splice` at the far rack; flag `link-up`.
  - `link-up`: a call, `harold-call-7`, in which Baud speaks first.
  - `link-done`: chapter 3's open stub, with its title card.
- **The far exchange:** `W.farExchangeSite(key, build)` is null until the next city's settlement unit is built, by streaming as you arrive or with `build`. It is then found from that settlement's own buildings and pinned (`pinSettlement`). `W.isExchange` covers both exchanges (the inside's rack, the HUD, the enter toast). In Node on this machine, building the city's middle took 0.9 to 2 s and 40 to 80 MB. The game never pays that at once: the city is already built when you get there.
- **Changed from the proposal: the closed street.** On three seeds the median office door is 1.8 m from the kerb, too shallow for the 48 m grid. So `farxSite` fences the street in front of the exchange instead: barriers across the road at both ends of a 38 m block, along the far pavement and beside the exchange's own front. The gate is in the barrier on the side of the road in from Port Meridian. Inside are two vans, three jersey barriers, two crates and two floodlights.
  - While the street is held, traffic stops within 7 m of the yard (`streetClosed`); the cars inside become cover.
  - Driving in starts no fight: it is on foot only.
  - Lose the fight and you wake beside Baud at the edge of town (`FIGHT_SITES.farx`).
- `siteOf(key)` in lessons.js is how the sim reads any site by key: `fargate`, `farex`, `farx`, else `lessonSites()`.
- **The panel:**
  - The tray is 2.1's, seeded `far-splice`, so it has its own pigtails and offsets.
  - Then the patch: the far RX goes on the strand the near TX lights, which is 2.2's answer, shown on the page.
  - The answer is 19 integers, checked by `farSpliceCheck`.
  - After LINK UP the meter shows exactly 2.2's launch minus loss, plus a second carrier (−17.0 to −19.5 dBm) for 3.6 s.
- New fill-in: `{farexchange}`. Protocol 52. Generator unchanged (37).
- **Checked:**
  - `far.test.mjs` (5 tests):
    - the far exchange, the same however the world was streamed, and the spawn town untouched;
    - the closed street on four seeds;
    - 300 panels;
    - the whole lesson in the sim;
    - a lost fight, and traffic held at the barriers.
  - A headless page ran 17 checks, all passed.
