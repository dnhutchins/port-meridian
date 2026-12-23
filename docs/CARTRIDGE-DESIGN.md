# Engine and cartridges: design

Written against v22.20 (2026-12-22). Status: **proposed, nothing built**. The request: the Port Meridian engine stands alone as an open-world generator and simulation; the missions, story and minigames become a cartridge that can be swapped; the current story ships as the included demo.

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

**The simulation.** Every hook is optional:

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

**Not in this plan:** splitting the engine's own `game.js` further, new story, changes to how anything looks.

## 7. To decide

1. **Swapping:** chosen on the title screen from those built in (recommended); one chosen when the image is built; or loaded from an address at run time.
2. **The kits:** fights, conversations, panels and the terminal as shared kits (recommended); or all of it inside the Blackout, leaving the engine smaller and each new game to write its own.
3. **The engine alone:** a free-roam cartridge with power on, a moving clock and no objectives (recommended); or that plus a small second game type to prove the swap, such as a delivery or race career.
4. **Start:** build v23.0 as above.
