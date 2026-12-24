# Engine and cartridges: design

Written against v22.20 (2026-12-22). Status: **agreed 2026-12-22** (the title screen chooses; shared kits; free roam ships beside the story); built as v23.0 to v23.3 ("As built" at the end). The request: the Port Meridian engine stands alone as an open-world generator and simulation; the missions, story and minigames become a cartridge that can be swapped; the current story ships as the included demo.

## 1. What is there now

About 2,900 lines of the story are already in files of their own in `packages/shared/src`: `campaign`, `dialogue`, `lessons`, `consoles`, `systems`, `relayPuzzle`, `combat`, `underlay`, `grid`. So are the client's `panels/`, `terminal*.js`, `fight-*.js` and `underlay-view.js`. Four places tie them to the engine:

| Knot | What ties it |
| --- | --- |
| `sim.js` (1,512 lines) | About 240 lines name story things. It imports seven story modules, and holds the conversations, the fights, the Underlay, the consoles, the mission targets and the held clock. |
| `world.js`, `interiors.js` | The generator places the relay, the exchanges, the switching centre's server room and ANNEX itself. |
| `game.js` (6,886 lines), `hud.js`, `big-map.js`, `journal.js`, `touch-hud.js` | The engine draws the story: the characters' looks, conversations, the light wave, the Underlay's frame, ANNEX's hall, and HUD lines chosen by mission name. |
| `saves.js` | The only save is the campaign's, and the title screen speaks of chapters. |

The dependency runs the wrong way: the engine imports the story. After this work the story imports the engine, and the engine names no story.

## 2. The parts

- **Engine** (`packages/engine`, `apps/client`): the seeded world, roads, traffic, pedestrians, vehicles, flight, trains, doors and insides, weather, clock, towing, garages, money, collisions, renderer, camera, controls, sound, radio, map and GPS, the HUD's frame, settings, saves.
- **Kits** (`packages/kits`): rules without content, for any cartridge to use or ignore. The turn-based fight (`combat.js` and its view), the conversation player, the console panel host, the terminal, a mission list runner. A kit may import the engine and never a cartridge.
- **Cartridges** (`cartridges/<id>`): content. `cartridges/blackout` is the current game: missions, dialogue, characters, puzzles, panels, the power grid's feeders, the Underlay, ANNEX, fight sites. `cartridges/free-roam` is the engine with nothing added.

One repository, one build. A lint rule fails the build if the engine imports a kit or a cartridge, or a kit imports a cartridge.

## 3. What a cartridge is

A folder with two halves, because half of the game must stay deterministic and free of any page:

```js
// cartridges/blackout/index.js: pure. The simulation and the far worker load it.
export default {
  id: 'blackout', name: 'The Blackout', api: 1,
  world: { places: [...], rooms: [...] },     // what it adds to the generated world
  createSim(engine, saved) { return { ... } } // its rules, given the engine's sim
};
// cartridges/blackout/client.js: how it looks and sounds
export default { id: 'blackout', create(game) { return { ... } } };
```

**The world.** `places` are asked for by the chunk or town being built, from its own place and the seed, as wind farms are: a cartridge may claim free country (ANNEX) and build there with the parcel tools. `rooms` mark an existing building and add a feature to its inside (relay, exchange, server room). The same seed and cartridge always give the same world. Without the cartridge those places are ordinary country and ordinary offices.

**The simulation.** Every hook is optional (this is the plan; the hooks as they are built are in "As built: v23.0"):

| Hook | Used by the story for |
| --- | --- |
| `interact(P)`: true if it took the key | consoles, breaching a gate, the steel door, going under |
| `tick(dt)`, `holdsWorld(P)` | conversations; the world standing still in a fight or the Underlay |
| `action(P, a)` | dialogue choices, answers, fight moves |
| `status(P, st)` | what the client may know (the hidden plot stays out, as now) |
| `services()` | which of lights, garages and trains have power. The engine's own answer: all of them |
| `clock()`, `trafficStops(v)`, `drives(P)` | the held night, the halted street, walking the player to Harold |
| `save()` | its own saved state |

The cartridge gets an `engine` object: players, vehicles, moving a player, entering a building, toasts, sounds, money, roads, and the seed's random streams.

**The client.** `create(game)` may return: panels, objective and map marks, HUD lines, journal pages, things drawn in the world, building models, a scene that replaces the world's picture (the Underlay), camera shots, people's looks, title-screen text, styles.

**Version.** `api: 1` is checked on loading. A cartridge for another version is listed and can't be started.

## 4. Choosing one

Recommended: every folder in `cartridges/` is built in, and the title screen offers them when there is more than one. `#game=free-roam` in the link picks one directly. `DEFAULT_CARTRIDGE` in `.env.docker` sets the default and `blackout` is its default. Each is its own download, so an unused one costs nothing.

Loading a cartridge from someone else's address while the game runs is **not** in this plan. It would run a stranger's code in the player's page. The boundary here is the one it would need, so it can come later.

## 5. Saves

The Blackout keeps its present keys and format, so every save carries on. Other cartridges save under `pm.cart.<id>.<seed>`. The last city played also remembers its cartridge.

## 6. Order of work

Each release plays exactly as the one before and can be merged alone.

1. **v23.0, the record and the sim.** First a recorder: a script plays the whole story through the sim on three seeds and hashes every message and status. Then the sim's story moves out behind the hooks until the record matches with no line different.
2. **v23.1, the world.** `places` and `rooms`. Proof: `world-sig`, ANNEX and the story's rooms identical, so generator 40 stays with the Blackout.
3. **v23.2, the client.** The story's drawing, HUD, map, title and saves move out behind `create(game)`. Proof: the 56 camera shots, panel shots, the smoke test.
4. **v23.3, the swap.** The folders of section 2, the lint rule, `free-roam`, the title screen's choice, and `docs/MAKING-A-CARTRIDGE.md` with a small example that is itself tested.

**Risks.** Hidden order: the sim's story shares one random stream and one tick order with the traffic, so moving a call can change everything after it. The recorder comes first for that reason. The far worker and the page must load the same world half, or the horizon and the ground disagree.

**Not in this plan:** splitting the engine's own `game.js` further, new story, changes to how anything looks. (The look became the cartridge's in v24.0: `docs/LOOKS-AND-ROBBERS-DESIGN.md`.)

## 7. Decided (2026-12-22)

1. **Swapping:** on the title screen, from the cartridges built in.
2. **The kits:** fights, conversations, panels and the terminal are shared kits.
3. **The engine alone:** a free-roam cartridge, with the power on, a moving clock and no objectives.
4. **Start:** v23.0 as above.

## As built: v23.0

- **`sim.js` is the engine** (979 lines, from 1,512) and imports no story module, directly or through another. **`blackout.js`** is the story's half. Its own `createSim` puts the two together, so the client and the tests changed only an import.
- **The hooks**, all optional, in the order the engine meets them. The cartridge's `createSim(engine, saved, onSave)` returns them:

| Hook | What it answers |
| --- | --- |
| `holdsWorld(dt)` | true: the world stands still this tick, and the cartridge ran its own part |
| `clockHeld()` | true: the clock doesn't move |
| `commands(P)` | true: it dealt with the player's movement itself |
| `tick(dt)` | after the players, before the traffic |
| `trafficStops(v)` | true: this car pulls up and waits |
| `horn` | (v24.2) true: this car's horn was something else, a siren |
| `took`, `hitPed`, `crashed`, `mayEnter`, `yields` | (v24.1) what the player took, hit and drove into; a door that is shut; traffic that makes way |
| `interact(P)` | true: it took the key, before anything of the engine's |
| `use(P)` | true: something of its own is at the player's feet (after the ways out, before doors and cars) |
| `doorText(P, b, I)` | what is said on entering a building, or null |
| `service(id)` | `{ state, why }` for `transit`, `workshop` and `fuel` |
| `noSkip(P)` | why the hour can't be skipped, or null |
| `away(P)` | true: the player isn't in the world just now (no tow) |
| `status(P, st)` | adds to what the client is sent |

- **Changed from the plan:** `drives` became `commands`, `save()` became the `onSave` it is handed, `clock()` became `clockHeld` and `noSkip`. `action` waits for v23.2, when the client's calls go through the cartridge; until then `blackout.js` puts the story's calls on the sim as before.
- **The record** (`dev-tools/story-record.mjs`) came first, as planned. Two mistakes were planted to test it. It caught one and missed the other, so its reach was measured line by line and widened until both were caught.
- **Still tied:** the fights and the conversation player are inside `blackout.js`. They become kits with the folders in v23.3.

## As built: v23.1

- **`W.usePlaces(places)`**, called before `buildWorld`, says what a cartridge adds. The Blackout's is `PLACES` in `blackout-places.js`, also `BLACKOUT.world`. The page and `far-worker.js` both call it. It is a call and not an effect of importing the file, so that a page can hold two cartridges and swap them.
- **The hooks**, all optional:

| Hook | What it does |
| --- | --- |
| `reset()` | a new world is being built: forget the last one's places |
| `chunk(B, T)` | a generator, asked by each countryside chunk before anything stands in it. `T.api(salt)` gives the parcel tools with a stream of numbers of their own, `T.lamp` a lamp |
| `room(b, kind)` | for an office or a warehouse: `{ first, last }`, or null. `first(B)` runs before a warehouse's racks and returns the corner it took; `last(B)` runs after an office is furnished |

- A building with `sealed: true` has no way in.
- **Changed from the plan:** `places` and `rooms` were to be lists; they are functions, because every place is worked out from where it is.
- How ANNEX's hall is drawn moved in v23.2.

## As built: v23.2

- **The client's half** is a plain object: `{ id, name, api, sim, saves, title, create(game) }`. `sim` is the pure half. `title` is the title screen's words, by the element they go in (`introKicker`, `introText`, `introFeatures`). `game` is what the engine shares with its own modules.
- **`apps/client/src/cartridge.js`** is the only file that says which one. The far worker has no page, so it takes only the places, from `cartridge-places.js`.
- **What `create(game)` returns**, all optional:

| Part | What it is |
| --- | --- |
| `smokes(q)` | is the smokestack at `q.x`, `q.y` smoking? `false` puts it out |
| `inside` (v23.8) | inside a building: `draw(c, night)`, and `view()` for a fight on its floor. ANNEX's hall |
| `elsewhere()`, `space` | your body when you are in a space of the cartridge's own, and that space: `fog`, `noMap`, `camera(dt)`, `draw(c, dt)`, `labels()`. The Underlay |
| `panelOpen()`, `busy()`, `holds()` | a panel or conversation is open; that or a fight, so the mouse is let go; that or a scene, so you don't walk |
| `faces()` | the sim turns you, and the view follows |
| `typing(e)`, `keyDown(e)`, `key(code)` | true: it took the key. The first before anything, the second before the game's keys, the third when a panel is open |
| `padPanel(steps, edges)`, `padPlay(dt, edges, ax)`, `prompts()` | the gamepad with a panel open, and in a fight; the last device used changed |
| `buttons()`, `press(act)` | a phone's buttons in place of the engine's: `{ key, html }` |
| `message(m)`, `fx(m)` | what the sim sends that isn't the engine's |
| `update(dt)` | each tick of the HUD. With one, the city's lights (`game.gridK`) are its business |
| `first(status)`, `line(status)` | the objective line: before the engine's own, and after them in place of FREE ROAM |
| `here()`, `place()`, `closed(what)` | what is at your feet (`name`, `sub`, `whole`); where you are when the map can't say; why trains or workshops are shut |
| `objective()`, `marks()`, `markKinds`, `journal()` | the arrow and beam; places on the map and their kinds; the journal's first rows (a row's `close`, v24.6, shuts it) |
| `models` | building models, by `b.model`: `{ draw(b, C, c, night), range }` |
| `draw(c, night)`, `board(c)`, `labels()` | things in the world; a fight's grid, above which the picture is cut away; labels in place of the world's |
| `camera()`, `flight(dt, pose)` | a pose with a `focus` and a `follow` speed; true when it moved the camera itself |
| `debug` | what it adds to `window.__pm` |

- **The sim's side:** `sim.act(id, msg)` hands the cartridge's `action(P, msg)` what the client sends that the engine doesn't know, and `sim.save()` calls its `save()`. Its `calls` go on the sim for tests and tools.
- **`saves.js`** is made with a cartridge's rules (`createSaves({ prefix, backup, read, where, named })`).
- **Street names** are the engine's and moved from `lessons.js` to `streets.js`.
- **The record of the page** (`dev-tools/page-record.mjs`) came first, as the sim's did. It plays the same script, now `story-play.mjs`.
- **Still tied:** the markup and styles of the conversation, the console panel and the fight's HUD are in `index.html` and `style.css`. They move with their kits in v23.3.

## As built: v23.3

- **The folders** are as planned: `packages/engine` (the world, the sim, physics), `packages/kits`, `cartridges/blackout` and `cartridges/free-roam`. The page of the engine stays in `apps/client`. `cartridges/index.js` is the list; `cartridges/places.js` gives the far worker a cartridge's places without the rest of it.
- **Which game:** the link's `#game=`; a link to a city without one opens the default; no link, the one last played; else the default (`PM_DEFAULT_CARTRIDGE`, else the first on the list). A link names the game only when it isn't the default, so links to the story are what they were. Choosing another on the title screen reloads the page: nothing of the first is left running.
- **What is downloaded** is the engine and the one cartridge. The story is about 270 kB that free roam doesn't load.
- **Saves:** another cartridge's keys are `pm.cart.<id>.…`, with money and garage of its own. The Blackout keeps the old keys.
- **The kits**, pure half and page half:

| Kit | Rules | Page |
| --- | --- | --- |
| Fights in turns | `combat.js`, `fights.js` | `fight-view.js`, `fight-page.js`, `combat-ui.js` |
| Conversations | `talk.js` | `conversation.js`, `conversation-page.js`, `scene-camera.js` |
| Consoles | `panel-rules.js` | `panel-host.js`, `panel-page.js`, `panel-common.js`, `terminal.js`, `terminal-screen.js` |
| Missions | `missions.js` | |

- A kit brings its own markup and styles (`mount.js`). `index.html` and `style.css` hold only the engine's.
- **Lint** says who may import whom, and `cartridge.test.mjs` says it again and reads the engine and the kits for words of the story.
- **`docs/MAKING-A-CARTRIDGE.md`** and `docs/example-cartridge`, which is played by its own test. The test also fails if the engine asks for something the guide doesn't list.
- **Changed from the plan:** a cartridge says `lights: true` to have the city's lights; before, having an `update` was enough, which a cartridge with only a conversation would have tripped on. A cartridge may say what you `start` with.
- **Still the story's:** the person who walks up to you in a scene, who stands guard and where, and the Underlay. They can become kits when a second game wants them.
