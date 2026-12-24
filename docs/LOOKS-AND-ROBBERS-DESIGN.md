# Looks, and Cops & Robbers: design

Written against v23.9 (2026-12-23). Status: **agreed 2026-12-23** (section 6). The request: the city's cyberpunk theming belongs to the cartridge, not to the engine; free roam and a new crime-sandbox cartridge get the original gritty city; the crime sandbox that v21.0 removed comes back as that cartridge.

## 1. What is there now

**The look.** The neon arrived in v21.1, over a plainer city, and was written straight into the engine. Later releases (each town's glow v21.26, the lamps' real light) built on it. Today it is in these places:

| What | Where | Before v21.1 |
| --- | --- | --- |
| Night sky, haze, dusk, ambient light | `environment()` in `game.js` | dark blue night, orange dusk, neutral light |
| Window light, 12 tones | `TONES` in `gl-renderer.js`, and a copy in `far-data.js` | warm to cool whites |
| Share of odd windows in a mixed building | `winCol` in the shader | 40%, now 60% |
| Street lamps: the head, the far dot, the light on the ground | `LAMP_TYPES`, `LAMP_LIGHT` in `game.js`, and `TONES` again | sodium, white, warm |
| Shop signs and the light they cast | `UNIT_SIGNS`, `NEON_TONES` in `game.js` | duller paint, no coloured cast |
| A town's glow before its own colour is known | `GLOW_RGB` in `game.js` | teal |
| The HUD, title and menus | the "neon noir" block in `style.css`, and 17 neon colours written into later rules | rounded dark panels; those rules are still there, underneath |
| The kits' panels, conversations and fights | 42 neon colours in four files | (newer than the old look) |
| Page title and theme colour | `index.html` | plain |

**A trial** (a scratch copy, not in the repository) put the old values into today's renderer. It works: the same streets at 22:00 and from the air at dusk lose the violet and pink, and keep everything drawn since. It also showed the lamp colours are kept in three places that must agree.

**The crime game.** The last version with it is v20.4 (`a9cc189`). Its police (chases, stars, roadblocks, helicopter) are about 250 lines of the simulation, and its races, getaway and derby about 200. Still in the engine: the tills, the race routes and stunt ramps, City Halls, the scrap yards, driving for a car with no player in it, and the siren and rotor sounds.

## 2. The look belongs to the cartridge

A cartridge's client half may have a `look`. It is plain data:

```js
look: {
  sky:     { night, day, horizonNight, horizonDay, dusk, duskAmount, ambientNight, ground },
  windows: { tones: [...], mixed: .4 },
  lamps:   [{ head, light }, ...],
  signs:   [{ paint, cast }, ...],
  glow:    [r, g, b],
  page:    { title, themeColor, css }      // css: a string, as the kits bring theirs
}
```

- **The engine's own look is the gritty city.** A cartridge with no `look` gets it, and one with a few values changes only those. Free roam and Cops & Robbers name nothing.
- **The neon moves to `cartridges/blackout/look.js`**, values unchanged. The Blackout must look exactly as it does today.
- **One table each.** The shader's tones are written in when it is compiled, from the same table the far worker is sent, so there is no copy to forget and no cost per frame.
- **The page.** `style.css` keeps the plain HUD. The neon block goes to the Blackout. Colours written into later rules, and into the kits, become the variables `--cyan`, `--mag`, `--vio` and `--gold`, so a kit's panel takes the look of the game it is in.
- **What a look can't change:** shapes, textures, roads, people, weather. The world stays the same for a seed.
- Changing game on the title screen already reloads the page, so a look is never changed while playing.

"Gritty" here means the v20.4 palette on today's renderer, not the v20.4 renderer. The wet roads, local lights, bricks, models and headlights since then stay.

## 3. Cops & Robbers

Id `cops-n-robbers`, shown as **COPS & ROBBERS**. An open city, the lights on, and the police. No story, and nothing you must do. You start with little money.

**Back as it was:**

- **Stars, 1 to 5.** A crime counts only if somebody sees it or an alarm goes: taking a car from its driver, hitting a pedestrian, ramming the police, a hold-up, driving a dealer's car away. Reckless driving and red lights count only in front of the police.
- **The chase.** Two to six units come by road, chase, pull alongside and box you in. Out of sight, the search runs down: 8 s, and 3.5 s more for each star.
- **Busted.** Boxed in and stopped, or caught on foot: a fine of 10% (at least $100, or all you have), and you are let go at City Hall.
- **Hold-ups** at the till, on foot, inside. The alarm always rings, and they wait at the door.
- **Four stars:** roadblocks ahead. **Five:** the helicopter and its searchlight.
- **Stealing a police car**, with its siren, which traffic gives way to.
- **Jobs:** courier, taxi, diner deliveries, races, getaway, demolition derby, with best times and takings kept in this browser.

**Different from then:**

- Doors have more than one way out now (v22), so a shop with a back door is a way to lose them. A unit covers only the door it is at.
- Cars deflect off walls and spin (v23.6), so ramming and boxing in must be tuned again, not copied.
- The police are the present car models in police paint with a light bar, and the bar throws red and blue light on the street as the lamps do.
- Online play is gone, so its lobbies and shared getaways are not brought back.

**No guns.** There were none before, and none are planned: you are chased, not shot at. No real police force's badge or livery, and no other game's names.

## 4. Where it goes

| Part | Place |
| --- | --- |
| Stars, witnesses, pursuit driving, roadblocks, helicopter | a kit, `packages/kits/src/police.js`, with its drawing in `police-view.js` and nothing about what a crime is |
| Which acts are crimes and what they weigh, tills, fines, jobs, races, records | `cartridges/cops-n-robbers/` |

New joints in the engine, each optional and useful to any cartridge:

| Joint | What it is for |
| --- | --- |
| `took(P, v, jacked)`, `hitPed(P, p)`, `crashed(a, b, speed)` | the engine tells the cartridge what happened; it changes nothing itself |
| `mayEnter(P, b)` | why a door is shut to you now, or null |
| `spawnVehicle`, `dropVehicle`, `drive(v, command, dt)` in `engine` | cars the cartridge owns, driven by the player's physics |
| `yields(v)` | traffic pulls aside for this car |
| a vehicle's `bar` | which light bar is on its roof, if any |

With no cartridge using them, the simulation runs as before. That is proved with the story recorder, and the generator stays at 42.

## 5. Order of work

Each can be merged alone.

1. **v24.0, Looks.** Section 2. The Blackout unchanged; free roam gritty.
2. **v24.1, Cops & Robbers.** The cartridge, the joints and the kit: stars, chases, arrest, stealing cars, hold-ups. Playable from here.
3. **v24.2, Four and Five Stars.** Roadblocks, the helicopter, stealing police cars and the siren.
4. **v24.3, Odd Jobs** (built as v24.6). Courier, taxi, diner, races, getaway, derby, records.

Chapter 6 waits until these are done, unless you say otherwise.

**Checks.** v24.0: the 56 camera shots of the Blackout within 0.1% of v23.9, its panels and title compared too, and the same 56 in free roam as the new baseline for you to judge. From v24.1: a scripted driver robs a till, is chased, escapes and is caught, on three seeds; the story recorder with no line different; the time a tick takes with six units chasing.

**Risks.** Pursuit driving is the hard part: units that get stuck make the game dull, and the city's streets and collisions have both changed since. How a chase feels can't be measured here; that is for you to play.

## 6. Decided (2026-12-23)

1. **How gritty:** the v20.4 palette as it was, on today's renderer.
2. **The HUD** in free roam and Cops & Robbers: the old rounded dark panels, extended to what was added since.
3. **Which side:** the robber first, as before. Playing as the police may be a later release.
4. **The jobs and races:** all of them, last (v24.3).

## As built: v24.0

- **`apps/client/src/look.js`** holds the engine's own look, `lookOf(own)` lays a cartridge's changes over it, and `dressPage(look)` puts its title and styles on the page. The Blackout's is `cartridges/blackout/look.js`.
- **Changed from the plan:** the tone a lamp throws is part of `lamps`, and the twelve tones the shader knows are made from windows and lamps together (`tonesOf`). `signs` also says how brightly they shine, because the old signs were a little dimmer.
- **A town's glow** keeps its v21.26 colour, the average of its own lights, so in the plain look it comes out cream and not the teal of v19.7. Teal is only what it starts from.
- **The accents** are `--cyan` and `--mag` with an `-rgb` twin each. In the plain look the second is amber.
- **The title stays hidden** until the look is on, so the Blackout doesn't flash up plain first.
- **The installed app's name card** (`manifest.webmanifest`) is one file for every game and still speaks of the blackout.

## As built: v24.1

- **The kit** is `packages/kits/src/police.js` (stars, witnesses, units, the search, the arrest) and `police-view.js` (the row of stars, the ring on the radar, the sirens). It knows no crimes: the cartridge calls `report(P, heat, what, { police, alarm })` and is called back at `caught(P)`.
- **The cartridge** is `cartridges/cops-n-robbers/`. `CRIMES` has every act and its weight. It has no save: your money and garage are kept, as in free roam, and stars go when the page closes.
- **Changed from the plan:**
  - *Patrol cars.* In towns, up to two police cars drive in the traffic with their lights off. Reckless driving and red lights need somebody to see them, and in v20.4 nobody could before the first star. A unit that has lost you, or has made its arrest, goes back to being one.
  - *They go where you were last seen*, not where you are: new units too. In v20.4 they came to you wherever you hid.
  - *A shop that has been robbed is shut* for five minutes (`mayEnter`).
  - *No train tickets* while you have stars.
  - *A police car can be taken* already, from its officer on patrol or when it is wrecked: a crime of its own, two stars. Its siren isn't yours before v24.2, and a unit that is chasing you can't be taken.
  - *`crashed` also says who drove into whom*, and may soften the blow. Police cars lean on you without wrecking you, as before. Only a hard hit by you is ramming, once in five seconds, so being boxed in doesn't raise your stars.
  - *`drive`, `spawnVehicle` and the rest* are in `engine`; a car's `bar`, `mark` and `crew` are drawn by the engine.
- **A unit that is stuck** backs off and turns; after four tries out of your sight it is taken away and another is sent.
- **`dev-tools/chase.mjs`** robs a till and then stands, runs, drives or flees, on any seeds.

## As built: v24.2

- **Roadblocks** are `packages/kits/src/police-blocks.js`. At four stars, while you are driving, one is put up 1,000 to 1,900 units ahead: on the road you are on if it is long enough, or else on the one that lies your way. Never where you would see it appear, at a junction, on an interstate or a ramp, or on top of another car. There are at most two, and each stands 75 seconds.
- **Changed from the plan:** *there is always a way past.* A row of three or more has a gap; a road only two cars wide is shut, and the way is the pavement on one side. v20.4 left a gap only half the time. The police use the same gap, or their own roadblock would stop the chase.
- **The helicopter** is `police-heli.js`. It is one of the engine's own helicopters with a pilot of ours, so its drawing, sound and shadow were there already; the kit moves it, always over the roofs. In its light you are seen, by all of them. A roof, a deck or an interstate bridge hides you, and so does going faster than it does (300 units a second; a sports car does 410). It arrests nobody, and leaves 8 seconds after the fifth star has gone.
- **Changed from the plan:** it follows an aircraft too. The cars can't see you up there, and in v24.1 taking off was a sure way out.
- **The searchlight** is a vehicle's `spot`, drawn by the engine: a beam, a pool, and near the camera a real light.
- **The siren:** the horn of a car with a light bar is its siren (`horn`, a new joint). It stops when nobody is driving. It makes the traffic pull over and people run; it doesn't fool the police.
- **A car can be taken from a roadblock.** Stealing a given police car is one crime, not one each time you get in (it was, in v24.1).

## As built: v24.6

Planned as v24.3; the new vehicle models took v24.3 to v24.5.

- **The jobs** are `cartridges/cops-n-robbers/jobs.js`, and `jobs-view.js` on the page. Pay, distances and time limits are v20.4's. They are chosen in the journal, one at a time.
- **Changed from the plan:**
  - *The courier* is a job you take, not one that comes to you by itself whenever you drive.
  - *The police matter to all of them.* You can't start one with stars, and nobody takes a parcel or gets in or out while you have any. The clock runs on.
  - *The getaway* has the real police after you, three stars, where v20.4 had three cars of its own. Losing them all pays $800; the crew jumping out after 2:30 pays half.
  - *The derby* waits until you are in the yard (it gave you 6 seconds). A hit between its cars counts twice, or it isn't decided in its two minutes: cars have stood more since v23.6.
  - *Races* are against the clock and your own best run, with the gap at each checkpoint. v20.4's others were other players; its ghost of your best run isn't back.
  - *Jump records* weren't in the plan and aren't here. The ramps still are.
- **Kept for each city** (`onSave`): best times with their checkpoints, and how many of each job and what they paid. Money and garage are still the game's own for all cities.
- **`packages/kits/src/driver.js`** is how a unit drives, moved out of the police: the derby's drivers use it. Police cars take exactly the same paths as before.
