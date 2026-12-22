# Chapter 3, Systems & Software: proposal

Against the code at v22.7 (2026-12-21). Chapter 2 ends at `link-done`: Port Meridian and the next city share one fiber link again. The meter at the far end showed a second carrier on the lit pair, which isn't the Society's or the city's. Harold's last words were "Come home. We have work to do." This document designs chapter 3. Chapter 4 is only sketched, to keep the arc in view.

## Where the story stands

- The hidden plot is `plot` in campaign.js: the regional plant runs, and 586 MW of its 640 go to `meridian-research-annex`, which the player hasn't found.
- Chapter 2 planted one clue, the second carrier.
- Chapter 3 follows that carrier:
  - who sends it (the corporation's switching centre, in Port Meridian);
  - what it carries (the plant's telemetry, which says the plant is running);
  - where it goes (an endpoint called ANNEX that no route places on the map).
- Finding the annex and going in belongs to chapter 4.
- `plot` itself still never reaches a client. The dialogue reveals what the player learns as authored text, and `plot.found` stays false.
- The endless night (the perpetual-darkness idea) stays out of this chapter unless you want it in. Here, the telemetry would only show that the plant is running.

## Chapter 3's story

Back in Port Meridian, the Society can see traffic for the first time. The second carrier runs on the corporation's own equipment in the exchange's rack. Harold brings in someone who knows what runs over a link: **Shannon**, a network engineer the corporation laid off when it took City Hall. Shannon is a new Electron; the shannon is the unit of information, as the baud is the unit of signalling rate. Shannon runs the chapter's lessons.

1. **Lesson 3.1, *Address*** (Port Meridian's exchange). The link is lit, but nothing on it can talk yet. The Society's network needs addresses: Harold's place, the exchange, the far cell in {nextcity}, and the link between the two cities. You carve one address block into subnets that fit each site, then set each site's gateway. *Teaches:* addresses, prefixes (the mask), subnets, gateways.
2. **Lesson 3.2, *Route*** (the same rack, the corporation's router). Shannon copies the second carrier onto a spare port so you can read it. Its packets come from addresses in the corporation's range and go out toward {nextcity} and beyond. You read the corporation's router's table (through its console port, read only) and follow one packet back to where it starts.
   - Each hop's table holds a broad route and a narrower one, and the longest match wins. Followed back, the path ends at a building in Port Meridian: the corporation's **switching centre**.
   - Followed forward, the path goes past {nextcity} to a hop called ANNEX, which has no address anyone can place.

   *Teaches:* routing tables, the longest-prefix match, next hops.
3. **Lesson 3.3, *Service*** (the switching centre). The operator holds it: a fight in its yard, like each chapter's last lesson. Inside, at its server's console, you read what it runs (services and their ports) and add one firewall rule. The rule copies the annex traffic to the Society's port without stopping it, because a drop would tell them someone is in. The rules are read top to bottom and the first match wins:
   - a rule too broad copies everything ("they'll see the load");
   - a rule too narrow misses the traffic;
   - a rule in the wrong place never fires, because an earlier rule matches first.

   *Teaches:* services and ports, and the order of firewall rules.

**The chapter's end:** the copied traffic is the plant's telemetry, with feed readings in megawatts: the plant everyone was told had failed is running, and most of its output goes to ANNEX. Shannon reads it out, then Harold, on a closed channel this time. A title card shows "CHAPTER 4 · HACKING & DECKING", and its first mission is the open stub. How much the ending says is an open question below.

## The terminal

The three panels share one new panel, the **terminal**: a console screen of green-on-black text with a command line.

- **Building commands:** each step is picked from a short list (the command, then its arguments), so it works with keys, pad and touch, like every panel so far. On a keyboard you can also type a command, completed from the same lists.
- **Pages:** each lesson adds its own pages, which the client draws:
  - 3.1: the address plan, with a bar of the block's 256 addresses;
  - 3.2: `show route`, plus the captured packets;
  - 3.3: the services, plus the rule list.
- **Checking answers:** the answers go to the sim in the console message, as before, and only the sim checks them.
- **Chapter 4:** the terminal is meant to grow into chapter 4's deck: the same text screen before the deck's own space opens.

## The panels

Each puzzle's numbers come from the seed, and each is checked over 400 seeds.

- **Address (3.1):**
  - A private /24 block. Four needs with host counts from the seed:
    - Harold's place: 40 to 100 hosts;
    - the exchange: 10 to 30;
    - the far cell: 10 to 30;
    - the link: 2.
  - For each need, you pick a prefix length and a start. A subnet must hold its hosts plus 2 (the network and broadcast addresses), must start on its own size, and must not overlap another. The link must be a /30.
  - Then each site's gateway: the first usable address.
  - Any plan that follows the rules passes, so this is a rule check, not one answer.
  - Wrong answers are explained without giving the right one: too small, not aligned, overlapping, or the gateway outside its subnet.
- **Route (3.2):**
  - Three to four hops, each with a table of four to six routes. Each table has a default route, a broad route and a narrower route that differ in the deciding bits.
  - The packet's source address is on the page. At each hop you pick the route that matches it, and that names the next hop. The last hop's interface is the switching centre's, and the answer is that exit.
  - Seeded so the broad route always looks right at a glance, and only the longest match is right.
- **Service (3.3):**
  - A service list of five to seven, from ports and names: web, mail, time, the telemetry relay, the router's management. They are generic, with no product names.
  - A rule list of five to seven. You choose the new rule's source, destination, port and place in the list.
  - Exactly one place and one narrowest match copy the telemetry and nothing else. The sim checks it and explains the three wrong cases above.

## The places

All three are worked out from the world, never listed:

- **3.1 and 3.2:** Port Meridian's exchange. Shannon meets you there (`meetAt: 'exchange'`). There are no new sites.
- **The switching centre (3.3):** a warehouse in the spawn town's industrial district, picked like the exchange (never a building already used). Its lot is the fight's yard, like `raidSite` over a vacant lot (changed: the forecourt, see lesson 3.3 below), and its inside gets a server room.
  - Changing one building's inside is **generator 38** (in v22.16).
  - Before building, I'll measure over many seeds that every spawn town has a warehouse with a usable lot. If one doesn't, the fallback is an office, as for the exchange.

## Technical shape

- **The terminal:** `terminal.js` in the client (drawing, the command lists, typing), as a panel in `panels/`, with its row in `consoles.js` (v22.12), which is how the rack opens its pages.
- **The puzzles:** `addressPuzzle`/`addressCheck`, `routePuzzle`/`routeCheck`, `servicePuzzle`/`serviceCheck` in a new `packages/shared/src/systems.js`. They are pure and seeded, like combat.js.
- **The site:** `switchSite()` in lessons.js for the warehouse and its yard; `FIGHT_SITES.switch` in sim.js.
- **The story:** Shannon in SPEAKERS and ACTOR_LOOK; the missions with `chapter: 3`; the calls and scenes in dialogue.js.
- **Protocol:** a protocol bump each release, for the new console messages.
- **Tests:**
  - each puzzle over 400 seeds;
  - the switching centre over many seeds;
  - each lesson run through in the sim;
  - `plot` still absent from every summary.

## Releases

One lesson per release, as in chapters 1 and 2:

- **v22.8:** the terminal, Shannon, Harold's call to come home, lesson 3.1 (Address).
- **v22.9 to v22.12:** the maintenance cycle (`docs/MAINTENANCE-PLAN.md`); lessons 3.2 and 3.3 moved after it.
- **v22.13:** lesson 3.2 (Route): the captured carrier, the corporation's table, the switching centre found, ANNEX named.
- **v22.14:** walking and the camera on foot (not part of the chapter).
- **v22.15:** Harold's first meeting (not part of the chapter).
- **v22.16:** lesson 3.3 (Service): the switching centre, its fight, the firewall rule, the telemetry, the chapter's end, and chapter 4's stub. Generator 38.

## Chapter 4 (sketch only)

The player gets a deck and goes into the network itself, along the route that 3.2 found and the copy that 3.3 placed, to ANNEX. That space has its own look and rules, and our own name: no film's look and no copyrighted names. How it is drawn is a design of its own, with a renderer section first.

## Open questions

1. **Who teaches:** Shannon, a new Electron (recommended); or Baud carries on; or Harold himself.
2. **The terminal:** commands picked from lists, with typing on a keyboard as well (recommended); or lists only; or a typed shell, with lists only on pad and touch.
3. **The last lesson:** a fight at the switching centre, then the firewall (recommended); or no fight, getting in through a puzzle instead.
4. **How much the ending reveals:** the plant is running and most of its output goes to ANNEX, which has no place yet (recommended); or only that the carrier goes somewhere no one can find; or everything, ANNEX's place included, leaving chapter 4 only the going in.

## Decisions (2026-12-21)

1. **Teacher:** Shannon, a new Electron.
2. **The terminal:** commands picked from lists, with typing (completed from the same lists) on a keyboard.
3. **The last lesson:** a fight at the switching centre's yard, then the firewall rule.
4. **The ending:** the plant is running and most of its output goes to ANNEX, which has no place yet. `plot` stays server-side and `plot.found` stays false.

## As built (v22.8): Harold's call, Shannon, the terminal, lesson 3.1

- **Missions:** `link-done` is Harold's call (`harold-call-8`, 40 s), then `shannon` (`meetAt: 'exchange'`, `shannon-address`), then `address` (console `address` at the rack, through its row in `consoles.js` since v22.12; flag `addressed`), then `address-done`, the open stub for lesson 3.2.
- **The puzzle:** `addressPuzzle`, `addressCheck` and `addressSolve` (one valid plan, for the tests) in `packages/shared/src/systems.js`. The block is 10.x.y.0/24, and the city's old /27 is at a seeded slot. The answer is [prefix, start, gateway] per site, as offsets in the block. Any plan that keeps the rules passes: oversized subnets are allowed if everything still fits, as the proposal said. Over 400 seeds every puzzle has a plan.
- **The terminal:** `apps/client/src/terminal.js` holds the logic only (tokens, suggestions, commands, the answer), with no DOM. `drawTerminal` in game.js draws it.
  - The output is word-wrapped, and suggestion rows carry a note: a prefix's size and usable count, a network's range and whether it is over the city's range or another site.
  - The terminal refuses a misaligned network and a gateway on a subnet's own name or broadcast address. The sim's 'align' check stays as a guard.
  - Typing reaches it before the game's keys (`termKeyDown` in the keydown handler). The pad goes through `lessonKey`, touch through the canvas.
- **Protocol 53.** Generator 37 is unchanged: no world changes in this lesson.
- **Deviation:** the design listed the terminal's pages per lesson. In 3.1 the plan page is always shown above the output, not a separate page.

## Lesson 3.2, *Route* (v22.13): proposal

The Society's network is up, and the second carrier still talks on the pair beside it. Shannon mirrors it onto a spare port. You follow one packet back through the corporation's routers to the building it comes from, then forward to a hop nobody can place.

### Flow

1. `address-done` stops being the stub. Shannon is still at the exchange, so there is no call: you talk to them there (`meet: 'shannon'`, scene `shannon-route`), which also fits a save already waiting at the stub.
2. `route`: console `route` at the same rack.
3. `route-done`: a call. Shannon says what you found: the building is a warehouse on paper, the corporation's switching centre. Then ANNEX: a name on a router, with no address the Society can place. Harold: it will be guarded. This is the open stub for lesson 3.3.

### The puzzle

- One captured packet: a source in the corporation's range (172.16 to 172.31), a destination outside every range the Society knows, and its size and rate (steady, once a second: a clue that it is telemetry, not said yet).
- Four lookups on read-only routers. Three go **back** toward the source (its replies would take this path); the last is **forward**, for the destination.
- Each table has five or six routes: a default (`0.0.0.0/0`), a broad route that holds the address, a narrower one that also holds it, and near misses: narrow routes beside it that look close and don't hold it.
- The narrower route's printed numbers never look like the address's, so the broad one looks right at a glance: `172.20.96.0/19` holds `172.20.113.7`, though 96 isn't 113.
- In the forward lookup nothing matches but the default. Its next hop is ANNEX. That is the default route's lesson: "I don't know, ask them".
- The answer is the route picked at each of the four hops. `routePuzzle` and `routeCheck` go in `systems.js`. Every seed must have exactly one right answer.

### The terminal's page

- The upper half shows the hop you are on, the path so far, and the chosen route's 32 bits above the address's, with the prefix marked. Whether they agree is for you to see.
- Commands: `show packet`, `show route`, `follow ROUTE`, `back`, `commit`, and the same `help`, `clear` and `exit`. Routes are picked from the list or typed.
- `terminal.js` holds lesson 3.1's commands and the line editing together. The line editing becomes common to both, and each lesson brings its own commands. 3.3 will reuse that.

### The switching centre

- `W.switchBuilding()` picks it like the exchange: a large warehouse of the spawn town's industrial district, from the seed, never one a lesson already uses. A warehouse with an open lot beside it comes first, for 3.3's yard.
- Measured on 24 seeds: every spawn town has 89 to 535 large warehouses with a door by a road, and 3 to 29 of those have an open lot of 20 to 70 m within 40 m. If the lot won't do, 3.3 can close the street in front, as `farxSite` does.
- Nothing about the building changes until 3.3, so the generator stays 37.

### Tests

400 seeds of the puzzle: one right answer, the narrow route always decides, the broad one always tempts. The panel by keys alone and by taps alone, the lesson run through in the sim, an old save at `address-done`, the building the same however the world was streamed, and `plot` absent from every summary.

### Open questions

1. **A wrong route:** does the trail lead you astray, or does only the commit say so?
2. **The end:** is the switching centre marked on the map now, or only named?

### Decisions (2026-12-21)

1. **A wrong route misleads:** a shorter match takes you to a router that sends you back where you came from. You see the loop and step back.
2. **The end:** the switching centre is marked on the map, to look at from the street.

### As built (v22.13)

- **Missions:** `address-done` (Shannon at the exchange, `shannon-route`), `route` (console `route`; flag `carrier-traced`), `traced` (a call after 6 s, `shannon-call-switch`, in which Harold speaks last), `route-done` (the open stub, titled LESSON 3.3 · SERVICE). A mission may now have `markAt`, a site to mark with nothing to do there.
- **The puzzle:** `routePuzzle` and `routeCheck` in `systems.js`. The three hops back use prefixes of /18 or /19, /20 or /21, then /22 or /23. The source's third number is odd, so none of those routes prints it. The broad route is always the city's /16.
- **The trail is followed in the terminal,** so the terminal itself knows a wrong turn: a trail with one in it can't be committed. The sim still checks the answer, and has its own words for a miss and a shorter match.
- **The terminal** is now `terminal.js` (the line and the lists) with a file of commands per lesson (`terminal-address.js`, `terminal-route.js`), and `panels/terminal-screen.js` (the lower half of the screen and the input). Lesson 3.1's panel is unchanged to the pixel.
- **The switching centre** is `lessonSites().switch`, in lessons.js and not world.js as proposed, because it needs the lots the other lessons use.
- Generator 37.

## Lesson 3.3, *Service* (v22.16): proposal

The second carrier starts in a warehouse the operator holds. You take its forecourt, get to the server inside, and add one firewall rule that copies the traffic to ANNEX to the Society without stopping it. What the copy shows ends the chapter.

### Flow

1. `route-done` stops being the stub: Shannon waits down the street from the switching centre (`meet: 'shannon'`, `meetAt: 'switchyard'`, scene `shannon-service`). It is already on the player's map, and a save waiting at the stub continues here.
2. `switch-yard`: the fight (`fight: 'switchyard'`), complete on the win. After a lost fight you wake beside Shannon.
3. `service`: the console in the server room (`console: 'service'`, near `'server'`; flag `tapped`).
4. `service-done`: a call on a closed channel (scene `annex-call`), the chapter's end, then the title card CHAPTER 4 · HACKING & DECKING.
5. `tapped-done`: the open stub for chapter 4.

### The fight: the forecourt

- **Not the lot beside it.** The proposal put the fight on a lot next to the warehouse. On 12 seeds the nearest open lot is 2 to 39 m away and often fenced or a car park. The ground in front of the door is better: on 14 seeds it is 98 to 100% open and all in one piece, the road always runs along the front, and it is 10 to 28 m deep from the door to the far pavement.
- `switchSite()` in lessons.js: the forecourt with the road in front closed to traffic, on foot only, as `farxSite` does it. The shared shape (closing the street, the fence, the gap) comes out of `farxSite` as a helper; lesson 2.3's site must stay the same to the unit, with a test.
- It should not look like lesson 2.3's street: loading bays along the wall, stacked containers (full cover), pallets and cable drums (half cover), a barrier arm at the gate.
- The shallowest forecourt (10 m) is seven squares deep: the layout is by depth, with fewer containers when it is shallow. Every seed tried must have a way from the gate to the door, and cover within one move of the gate.

### The inside: a server room (generator 38)

- The marked warehouse gets a room in a back corner: two rows of racks with status lights, a cooling unit, and the console. It is made as the exchange's carrier room is (`feature: 'switch'` in interiors.js), only in this building.
- All 12 warehouses looked at inside are at least 25 m by 21 m, so the room (about 8 by 6 m) fits. To be checked on more seeds, with a clear way from the door.
- Generator 38: one building's inside changes, nothing outside. To check: that saves from generator 37 load, as they did at earlier bumps.
- `lessonSites()` picks the building and world.js makes the inside, so world.js has to know the pick without importing lessons.js: the lesson code hands it over (as `pinSettlement` does), or the pick moves to world.js with the same seed and the same result. Players have it on their map, so a test compares the two on many seeds.

### The puzzle

- **The services:** six on the page, each a name, an address and a port: web, mail, time, name lookup, router management, and the telemetry relay. No product names.
- **The rules:** six, each `allow` or `deny` with a source, a destination and a port. Read from the top; the first that matches decides.
- **The traffic:** eight flows seen in the last minute, with the rule each one hits now. Two of them are the telemetry: two collectors in one small subnet, both sending to ANNEX on one port.
- **Your rule** is `copy`: it lets a packet through as before and sends a copy to the Society. You choose its source, destination, port and place in the list.
- **It is right when** both telemetry flows are copied, nothing else is, and every other flow is treated as before. Any rule that does that passes: it is checked by running the eight flows through the list, not against one answer.
- **Four ways to be wrong,** each explained without the answer:
  - *too broad*: other flows are copied too ("they'll see the load");
  - *too narrow*: one collector's address instead of their subnet, so half the readings are missing;
  - *too low*: an earlier rule already allows the telemetry, so yours never fires;
  - *too high and too broad*: it stands above a `deny` and lets through what they had blocked.
- `servicePuzzle` and `serviceCheck` in `systems.js`. It uses the earlier lessons: a subnet that holds two hosts (3.1), and which entry matches (3.2).

### The terminal's page

- Above: the rule list with your rule in its place, and beside each flow the rule that catches it, updated as you change the rule.
- Commands: `show services`, `show traffic`, `rule SOURCE DESTINATION PORT`, `move PLACE`, `commit`, and `help`, `clear`, `exit`. All can be picked from the lists.
- After the right commit the screen shows the copied readings arriving, line by line, before the panel closes.

### The chapter's end

- The readings: the plant's feeds in megawatts. The city's feeders get a sliver; one line, with no name but ANNEX, gets nearly all of it (decision 4). The figures are authored text. `plot` stays in the sim, and `plot.found` stays false.
- Shannon reads it out. Harold said on the first night that the plant never went down; now there is proof, and a name for where it goes. He asks for one thing: someone to go in along the wire.

### Tests

- The puzzle on 400 seeds: a right rule exists, each of the four mistakes is possible and is named correctly.
- The site and the room on many seeds; the building is the one v22.13 marked; lesson 2.3's street unchanged.
- The panel by keys alone and by taps alone. The lesson run through in the sim, and in the page. An old save at `route-done`. `plot` in no summary.
- `world-sig` and the camera shots: the same, except this one inside.

### Open questions

1. **The opponents:** the same four kinds, or something new for the switching centre?
2. **A wrong rule:** explained and tried again, or does it cost something?
3. **The last scene:** a call, or in person?

### Decisions (2026-12-22)

1. **The opponents:** guards and a drone, and one new kind, the watch camera: it can't attack, but while it sees you everyone's shots at you are more accurate.
2. **A wrong rule** is explained, and you try again.
3. **The last scene:** the readings on the terminal, then a call on a closed channel, then the title card.

### As built (v22.16)

- The missions are `route-done`, `switch-yard`, `service`, `service-done` and `tapped` (the open stub; the proposal called it `tapped-done`).
- **The site** is `forecourtSite` in lessons.js, over `closedStreet`, which came out of `farxSite`. Lesson 2.3's street is the same to the unit on six seeds. There are no loading bays and no barrier arm: containers, pallets, barriers, drums and two floodlights. A deep forecourt gets four containers, a shallow one two, both in the road.
- **The watch camera:** 4 health, sees 13 squares, +15 points. On 15 seeds it sees 26 to 53% of the open squares. A fight is won with it still up.
- **The room** is 84 by 64 units, racks in two rows, the console beside them.
- **The puzzle** has five rules of theirs and seven flows (the proposal said six and eight: the page has room for this many), and a fifth mistake, *no match*. The floor is a /23, because a collector ending in .127 or .128 needs a whole /24 around it. Between 10 and 17 of the 840 possible rules are right.
- **Found on the way:** the fight's walking squares had been invisible by day (see NOTES-RENDERER, "See-through and self-lit").
