# Making a cartridge

Port Meridian is an engine, an open world with cars, trains, planes, people and weather, and a game played in it. The game is a **cartridge**. The Blackout, the story, is one (`cartridges/blackout`); Free roam is another, with nothing in it, and Cops & Robbers a third. This is how to make your own. The design behind it is `docs/CARTRIDGE-DESIGN.md`.

There is a small one to copy in `docs/example-cartridge`: a dispatcher by your car has a parcel for an office across town. It has a conversation, an arrow, money and a save, in about 70 lines. Its test plays it with the other tests, so what it does still works.

## In five steps

1. Copy `docs/example-cartridge` to `cartridges/<id>` (small letters, digits and `-`). Change `id` and `name` in `index.js`. The test goes in `cartridges/<id>/tests/`, without its second part (that one checks this guide).
2. Add a row to `cartridges/index.js`: `{ id, name, about, api: 1, load }`. If it adds places to the world, add a row to `cartridges/places.js` too.
3. `npm run dev` and choose it on the title screen, or open `#game=<id>`.
4. `npm run lint` says so if something imports what it may not. `npm run check` plays every cartridge's tests.
5. To have a site open with it, set `PM_DEFAULT_CARTRIDGE=<id>` in `.env.docker` and build.

## Two halves

| File | What it is |
| --- | --- |
| `index.js` | The rules. They run in the simulation, 30 times a second, and may not know the page, the time of day outside, or chance: the same seed must always give the same game. Numbers by chance come from `engine.random()`. |
| `client.js` | How it looks, what it says and which keys it takes. It is what `load` brings, and it brings the rules with it. |

`client.js` exports `{ id, name, api: 1, sim, create, title, saves, start, look }`:

- `sim`: the rules, `{ id, name, api, createSim(engine, saved, onSave), world }`. Leave `createSim` out for a game with no rules.
- `create(game)`: the page's half (below).
- `title`: words for the title screen: `introKicker`, `introText`, `introFeatures`.
- `saves`: `{ read(seed, saved) → { ok, done, … }, where(info), named(info) }`: can this build carry a save on, how far on is it, and the words under CONTINUE. The keys in the browser are `pm.cart.<id>.…`; each game has its own money and garage.
- `start`: `{ cash }`, what you have the first time.
- `look`: the city's colours and the page's styles (below). Without it your game wears the engine's own look, a plain gritty city.

## The look

`look` is plain data, and only what you change: everything left out stays the engine's. `apps/client/src/look.js` has every value, with what it colours. A name it doesn't know, or the wrong number of colours, stops the game with a message.

| Part | What it colours |
| --- | --- |
| `sky` | overhead and at the horizon, by day, night and dusk; what is added to the light at dusk and at night; the bare ground |
| `windows` | `tones`, nine colours of window light; `mixed`, how many windows in flats and houses have their own |
| `lamps` | three kinds of street lamp: `head`, the lamp, and `light`, what it throws |
| `signs` | eight shop signs: `paint`, the tone each casts at night, and how brightly |
| `glow` | the haze over a far town, until its own colour is known |
| `page` | `title`, `themeColor`, and `css`, added after the page's own styles |

The page's two accents are `--cyan` and `--mag`, with `--cyan-rgb` and `--mag-rgb` for see-through ones, and `--mono` is the panels' type. Change them in your `css` and the HUD and the kits' panels follow. Use them in your own styles, and `accent('cyan')` from `#kits/mount` on a canvas. `cartridges/blackout/look.js` is a whole look.

A look can't change shapes, textures or the world itself.

**Who may import whom:** a cartridge may use the engine (`#engine/world`, `#engine/physics`…) and the kits (`#kits/talk`…). A kit may use the engine. Nothing may use a cartridge.

The page tells the rules something with `game.sendAction({ t: 'my-thing', … })`, which arrives at `action`. The rules tell the page something by adding it to `status`, which the page reads from `game.status`; for a single event, `emit(P.id, { t: 'my-event', … })` arrives at `message`.

## The rules: what `createSim` returns

Every one is optional. `P` is the player: `x`, `y`, `a`, `cash`, `vehicle`, `inside`…

| Hook | What it answers or does |
| --- | --- |
| `interact(P)` | E was pressed. true: the key was yours, and the engine does nothing with it |
| `use(P)` | the same, but after the engine's ways out of a building; before doors and cars |
| `tick(dt)` | each tick, after the players and before the traffic |
| `status(P, st)` | adds to what the page is told |
| `action(P, m)` | what your page sent. true: it was yours |
| `save()` | save now (the page is closing). `onSave(state)` does it at any time |
| `commands(P)` | true: you moved the player yourself this tick |
| `holdsWorld(dt)` | true: the world stands still this tick, and only your part ran |
| `clockHeld()`, `noSkip(P)` | true: the clock doesn't move; why the hour can't be skipped, or null |
| `trafficStops(v)` | true: this car pulls up and waits |
| `yields(v)` | true: this car moves over to the kerb and slows down, as for a siren |
| `mayEnter(P, b)` | why building `b`'s doors are shut to this player, or null |
| `took(P, v, jacked)` | the player got into vehicle `v`; `jacked`: somebody was driving it |
| `horn(P, v)` | the player pressed the horn of `v`. true: it was something else (a siren) |
| `hitPed(P, p)` | the player ran into a pedestrian |
| `exploded(v, P)` | (v25.15) a car has blown up; `P` is the player whose doing it was, or null |
| `wasted(P)` | a blast caught them: they are out for a few seconds and wake up a few streets away |
| `spares(P)` | true: no blast may hurt them just now (a scene, a fight) |
| `crashed(a, b, speed, by)` | two vehicles met hard; `by` is the one that was driving into the other. May return how much of the blow counts: 1 as it is, less for a softer one, more for a harder |
| `doorText(P, b, I)` | what is said on going into a building, or null |
| `service(id)` | `{ state: 'online' or 'offline', why }` for `transit`, `workshop` and `fuel` |
| `away(P)` | true: the player isn't in the world just now |
| `calls` | functions of your own on the sim, for your tests and tools |

`engine` is `{ players, emit, broadcast, toast(P, text), chime(P, good), notice(text), hop(P), posOf, hooksFor, processPlayer, leaveBuilding, random, elapsed, spawnVehicle, dropVehicle, drive, scarePeds, roadSpotNear, farFromPlayers, cancelTow }`. Call `hop(P)` after moving a player far, and set `P.dirty = true` after changing their cash.

**A car with a driver of yours** (v24.1): `spawnVehicle(type, x, y, a, colour, { transient: true })`, set `v.driver` to a name of your own and `v.occupied = true`, and each tick `drive(v, { f, s, hb }, dt)`: gas and brake, steering, handbrake, through the same physics as the player's. Set `v.driver = null` to leave it standing, or `dropVehicle(v)`. What it wears: `v.bar` (`'off'` or `'on'`: a light bar, red and blue), `v.mark` (a word along its sides) and `v.crew` (`{ shirt }`: the driver's clothes; `figure: 'officer'` for a uniform, v25.10). An aircraft of yours isn't for `drive`: move it yourself (`x`, `y`, `a`, `alt` over the ground, `pitch`, `roll`, `throttle: 1` for its rotor). `v.spot` (`{ x, y, z, on }`) is where a helicopter's searchlight falls (v24.2).

## The world: `sim.world`

| Hook | What it does |
| --- | --- |
| `reset()` | a new world is being built: forget the last one's places |
| `chunk(B, T)` | a generator, asked by each piece of countryside before anything stands in it: build something there |
| `room(b, kind)` | for an office, a city hall (v24.10) or a warehouse: a room of your own in it, or null. `{ own: { label, L, D, build(B) } }`: the whole inside is yours, at most L by D |

Work a place out from where it is and the seed, never from a list or the order things are built in: the page and the background worker that draws the horizon build the same world separately. `cartridges/blackout/places.js` shows all three.

## The page: what `create(game)` returns

Every one is optional too. `game` is what the engine's own modules share: `$`, `status`, `me`, `sendAction`, `toast`, `sfx`, `drawPerson`, `worldBox`, `T` (the materials)…

| Part | What it is |
| --- | --- |
| `line(status)`, `first(status)` | the line at the top, in HTML: in place of FREE ROAM; before anything of the engine's |
| `here()` | what is at your feet: `{ name, sub, whole }` |
| `objective()` | where to go: `{ x, y, color, label }`, for the arrow and the beam |
| `marks()`, `markKinds` | places on the map; kinds of your own: `{ id: { label, icon, col, shown() } }` |
| `journal()` | the journal's first rows: `[{ key, label, sub, run }]`; `close: true` shuts the journal after it |
| `place()`, `closed(what)` | where you are when the map can't say: `{ district, town }`; why `transit` or `workshop` is shut |
| `update(dt)` | each tick |
| `radar(c, me)` | draw on the radar, over the cars, in the world's own measures |
| `lights` | true: `game.gridK`, how far the city's lights are on, is yours. Otherwise they are on |
| `message(m)`, `fx(m)` | what your rules sent; an effect of yours (`t: 'fx'`) |
| `panelOpen()` | something of yours has the keys: a panel, a conversation |
| `busy()` | that or more (a fight): the mouse is let go |
| `holds()` | the player doesn't walk |
| `faces()` | the rules turn the player, and the view follows |
| `key(code)`, `keyDown(e)`, `typing(e)` | true: you took it. With a panel open; before the game's keys; before anything |
| `padPanel(steps, edges)`, `padPlay(dt, edges, ax)` | the gamepad when `panelOpen()`, and when `busy()` |
| `prompts()` | the player went from keys to gamepad or back |
| `buttons()`, `press(act)` | a phone's buttons in place of the engine's: `{ key, html }`, with `data-cbact` on each |
| `draw(c, night)` | things of yours in the world, each frame |
| `models` | building models of yours, by `b.model`: `{ draw(b, C, c, night), range }` |
| `camera()`, `flight(dt, pose)` | a camera of yours: `{ x, y, z, focus, follow }`, or null; true when you moved it yourself |
| `board(c)`, `labels()` | a fight's grid, above which the picture is cut away; true when you drew the labels |
| `smokes(q)` | is the smokestack at `q.x`, `q.y` smoking? `false` puts it out |
| `inside` | inside a building: `draw(c, night)`, things of yours in the room's own measures; `view()`, null or another way to show it, for a fight on its floor: `{ x, y, zoom, cut, me }` |
| `elsewhere()`, `space` | your body when you are in a space of your own, and that space: `fog`, `noMap`, `camera(dt)`, `draw(c, dt)`, `labels()` |
| `debug` | what you add to `window.__pm` |

## The kits

Rules, screens and controls with no content. Use any, or none. Each file's header says what it takes.

| Kit | In the rules | On the page |
| --- | --- | --- |
| Missions, one after another | `#kits/missions` | |
| Conversations | `#kits/talk` | `#kits/conversation` (with its camera) |
| Consoles to solve | `#kits/panel-rules` | `#kits/panel-host`, `#kits/panel-common`; a command line: `#kits/terminal`, `#kits/terminal-screen` |
| Fights in turns, on a grid | `#kits/fights`, `#kits/combat` | `#kits/fight-view`, `#kits/combat-ui` |
| A driver for a car of yours: the way by road, the wheel and the pedals | `#kits/driver` | |
| Police: stars, chases, arrest, roadblocks, a helicopter | `#kits/police` | `#kits/police-view` |
| Markup and styles of your own | | `#kits/mount` |

## Rules of the house

- No real brands and no copyrighted characters.
- Escape what you put in HTML (`game.esc`), unless it is your own text.
- Text for a key says it for each device: `<span class="kbonly">`, `padonly`, `touchonly`.
- `api` is the version of these joints. When one changes so that an old cartridge would break, `CARTRIDGE_API` goes up, and a cartridge for another version is shown on the title screen and can't be started.
- Loading a cartridge from someone else's address is not possible, on purpose: it would run a stranger's code in the player's page.
