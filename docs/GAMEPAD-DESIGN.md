# v21.34: gamepad controls

Status: built in v21.34 (see As built).

## The problem

The owner played on an Xbox controller and kept needing the keyboard. In `pollGamepad` (game.js) today:

- **No button:** the big map, previous radio station, the three station presets, fullscreen, ground textures,
  F3 timings, chat and emotes.
- **Broken:** in the console panels (the relay puzzle and both lessons), A sends `KeyE`, which closes the panel,
  and the D-pad sends `KeyC`/`KeyT` (tow and vote), so a panel cannot be played.
- **Dialogue:** a choice is picked only by its number key.
- **Pause and start screens:** only A or Start does anything (resume or start). The other buttons (look, weather,
  density, copy seed, new city, random or daily city, go online) cannot be reached.
- **Big map:** panning, zooming, pinning a place and routing need the mouse.
- **Aircraft:** climb is B (the handbrake bit) and descend is LB, unlike any game.
- **Prompts:** these say `E`, `C` or `T` even when the player uses a pad.

## Goal

Every function can be reached from the pad. The layout follows GTA V's default Xbox layout wherever the game has
the same function, so a player who knows it does not have to learn a new one. Only typed text (chat messages and
the seed box) still needs a keyboard; an on-screen keyboard is out of scope.

## The layout (Xbox standard mapping)

### On foot

| Input | Does | GTA V |
| --- | --- | --- |
| Left stick | walk | same |
| Right stick | look | same |
| A (hold) | run | sprint |
| Y | enter vehicle / use / talk (E) | enter vehicle |
| D-pad up | phone: journal and quick actions (below) | phone |
| D-pad left / right | radio station back / next | radio, in a vehicle |
| View (tap) | camera mode | camera |
| Menu | pause | pause |
| RB | ping where you look | (cover) |

### In a car

| Input | Does | GTA V |
| --- | --- | --- |
| RT / LT | throttle / brake and reverse | same |
| Left stick | steer | same |
| RB | handbrake | same |
| L3 | horn | same |
| R3 (hold) | look behind | same |
| Y | get out | same |
| D-pad, View, Menu | as on foot | same |

### In the air

| Input | Plane / jet | Helicopter | GTA V |
| --- | --- | --- | --- |
| RT / LT | throttle up / down | climb / descend | same |
| Left stick X | turn | turn | roll / yaw |
| Left stick Y | pull back to climb, push to dive | forward / back | same |
| LB / RB | turn left / right | turn left / right | yaw |
| Y (hold) | bail out | bail out | exit / parachute |

### Every panel: menus, dialogue, consoles, pause, start

This is the usual console convention: the D-pad or left stick moves a highlight, A picks, B goes back or closes.

- **Dialogue:** A finishes the line, then continues. Choices get a highlight that the D-pad moves; A picks.
- **Consoles:** the D-pad or stick moves the cursor, A turns a tile, probes or sets a breaker, and B closes.
  This fixes A closing the panel.
- **Journal, garage, tickets:** as now. D-pad left and right choose the paint colour.
- **Big map:** the left stick pans and a crosshair marks the centre. RT and LT zoom. A routes to the place under the
  crosshair (a place on the map, or a pin). Y clears the route. D-pad up and down step through the side list's places.
  B closes it. It opens from the pause screen's new MAP button, as GTA's map opens from its pause menu.
- **Pause and start:** the D-pad moves a highlight over the page's buttons, and A presses the one highlighted.
  On the start screen, X picks a random city and Y today's city.
- **Indoors:** the right stick's Y zooms the view, as the mouse wheel does.

### The phone (D-pad up)

GTA's phone holds the extras. The journal menu gains a second page, QUICK, which holds the keyboard-only actions:

- call a tow (C) and vote to skip the hour (T);
- ping (Q), and the emotes (the chat row's five);
- the station presets 1 to 3, and mute (M);
- ground textures (G), fullscreen (F) and timings (F3).

Keyboard players also see the page. Their keys stay as they are.

## Prompts follow the last device

`lastInput` is `'pad'` or `'keys'`. It is set by whichever was last pressed or moved past the dead zone.
A small table maps each action to its keyboard label and its pad label (`btnLabel('use')` gives `E` or `Y`).
Prompts built in the client use it: the dialogue footer, the help card's pad rows and the bail-out ring.
The sim's hint text (for example "Press E to…") is rewritten on the client the same way, so the sim and protocol do
not change.

## Decisions (owner, 2026-12-19)

- The extra actions go on the phone, D-pad up: the journal with a QUICK page.
- Planes: pull the stick back to climb, as GTA does.
- Running: hold A.
- The big map opens only from the pause screen (a MAP button), as in GTA. D-pad down stays free.

## Not changed

- Keyboard and mouse controls, and touch controls.
- The sim, the protocol (46) and the generator (35). The pad still feeds the same `f`, `s`, `run`, `hb` and `dn`.
  Aircraft climb on the stick sets `hb` or `dn` past a threshold, as the keys do.

## Caveats known in advance

- **Fullscreen:** browsers allow fullscreen only from a "user gesture", and Chrome does not count a gamepad button
  as one. The phone's FULLSCREEN item may be refused. The toast will say so, and F or the browser's own key still
  works.
- **Rumble:** not in this release.
- **Other pads:** a PlayStation pad in the standard mapping gets the same layout, with Cross for A and so on.
  Labels stay in Xbox letters.

## Checks

- A test drives `pollGamepad` with a fake `navigator.getGamepads` and checks each button above, in each context,
  against the action it should cause.
- A test checks that every `pressKey` case and every visible on-screen action is reachable from the pad, so a
  keyboard-only function cannot come back unnoticed.
- In a headless page with a fake pad: play the relay and both lessons, pick a dialogue choice, route on the big map,
  and change a pause setting.
- The owner's real Xbox controller is the final check. This sandbox has no pad.

## As built (v21.34)

- The layout is in `apps/client/src/gamepad.js` and has no DOM. `PLAY` holds the buttons per context, `padDrive` the
  drive command, `padEdges` the new presses and `padNav` the stick's repeat in panels. `QUICK` is the phone's page,
  `REACH` the route to each key and `padText` the prompts. `pollGamepad` in game.js does the actions.
- **Added during the build:**
  - Two held keys had no place in the plan. Shift (brake without reversing in a car, air brake in a plane) went to
    X in a car and B in a plane.
  - In the journal, LB and RB switch between JOURNAL and QUICK. The journal also has a QUICK item.
  - The HUD's corner hints, the chat and map hints and the start screen's footnote follow the device, using
    `kbonly`/`padonly` spans.
- **Fixed on the way:** offline, the pause screen returned from the frame before the pad was read.
- **Not done:** rumble, an on-screen keyboard, and PlayStation labels.
