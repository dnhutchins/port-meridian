# Port Meridian: the panel registry and the first split (v22.12)

Design for `docs/MAINTENANCE-PLAN.md`, "v22.12". Nothing changes for the player: same panels, words, keys, taps and saves. Generator 37 stays.

## Where it stands (measured at v22.11)

- `game.js` is 674 KB. The panels, with their dispatch, are about 47 KB of it (lines 7180 to 7680).
- A panel's code is chosen by `C.id === '…'` tests in `openLessonPanel`, `lessonAct`, `lessonKey`, `drawLessonPanel`, `consoleResult`, `drawConsole` and the canvas's `pointerdown`.
- In the sim, `lessonSolve`, `spliceSolve`, `budgetSolve`, `farSpliceSolve`, `addressSolve` and the relay's part of `consoleSolve` do the same steps and differ only in the place, the check and the refusal. `shortSolve` also starts a fight.

## 1. The client: one module per panel

`apps/client/src/panels/<id>.js`, and `panels/index.js`, which lists them. Ten ids, nine modules:

| Module | Panels |
| --- | --- |
| `relay.js` | relay |
| `continuity.js` | continuity |
| `load.js` | resistance and load (already one panel with two puzzles) |
| `induction.js`, `short.js`, `budget.js` | one each |
| `splice.js`, `far-splice.js` | one each, sharing `splice-tray.js` (state, act, key, tap, draw) |
| `address.js` | the terminal's drawing and input; the logic stays in `terminal.js` |

A panel is a plain object:

```js
export default {
  id, title, hint,
  open(msg) {},            // → S, the panel's own state
  act(S, action, ctx) {},  // one action, from any input
  key(S, code, ctx) {},    // keys and the pad's D-pad and A → act
  tap(S, x, y, ctx) {},    // canvas pixels → act
  draw(g, cv, S, ctx) {},
  feed(S) {},              // the line under the panel once solved
  type(S, e, ctx) {},      // optional: raw typing (the terminal)
  result(S, msg, ctx) {},  // optional: what a verdict changes
  hold: 0                  // optional: how long it stays open once solved
};
```

`ctx` is `{ send(answer), sfx, redraw(afterMs), close(), now() }`. A panel imports its puzzle from `packages/shared` and nothing from `game.js`.

**The host** (`panels/host.js`) is what every panel has in common, written once: opening and closing, the title and hint, `awaiting`, `done` and `fault`, Escape and E, clearing the canvas, the feed line, and ignoring input while an answer is being checked. `game.js` creates it with the page's elements and keeps only calls to it.

## 2. The sim: one table

`packages/shared/src/consoles.js`, pure, with one row per console:

```js
budget: { near: 'rack', check: (seed, answer) => ({ ok, why }) }
```

- `near` is `relay`, `cabinet`, `rack` or `far-rack`. It also gives the "CONNECTION LOST" words, and replaces `RACK_LESSONS`.
- One `solve` in `sim.js` does the place check, the refusal, `completeMission`, the save, the toast, the chime and the reply.
- `short` returns `trip: 'civic'` from its check, and its row names an `after` hook. The hook stays in `sim.js`, because it kills the feeder and starts the fight.
- `relay` keeps its two differences: it belongs to `dark-city`, and solving it again just says yes.

## 3. The split

Each step is its own commit, with the checks passing:

1. The sim's table.
2. The host and the panels, one panel at a time.
3. Fights: the sites and the combat view (about 38 KB).
4. The big map and GPS (about 23 KB).
5. The HUD, the journal and touch.

Modules from steps 3 to 5 are made by a function that takes one explicit object of what they share. No module imports `game.js`. Steps 2 and 3 should already bring `game.js` to about 590 KB. The renderer's drawing code and `world.js` stay where they are.

## 4. Tests

- Each panel is solved **by keys alone** and **by taps alone** with a fake `ctx`; the answer it sends goes through the sim's own table and must pass. A wrong answer must be refused with its words.
- The keys-alone test uses only what the pad sends (the arrows, Space for A), so it covers the pad's route too.
- Every mission's `console` has a row in the table and a panel, and nothing is left over.
- Before the panels move, each one's canvas is saved in its opening, half-done, refused and solved states. After the move the pixels must be identical.
- Tests that match moved code as text are replaced by ones that import the module.
- The smoke test, `world-sig` and the 56 camera shots, as in v22.11.

## 5. What a new panel costs afterwards

One client module (and its line in `panels/index.js`), one row in `consoles.js`, and its mission. Lesson 3.2 (v22.13) is the proof.

## As built (v22.12)

- **Sizes:** `game.js` went from 674 KB to 526 KB. Steps 4 and 5 are one commit: the map, the HUD and the journal read each other.
- **The host** also takes `line`, `pad` and `opened`, and a panel's `tap` gets canvas pixels. `ctx` has `now()` and `pad()`.
- **The shared object** is called `game`, between `SHARED` and `END SHARED` in `game.js`. Functions and constants are plain entries; what changes, or is made by a later module, is a getter, with a setter only where a module writes it. The split was made by a script working on the parsed code, so the moved lines are the old ones with `x` turned to `game.x` where needed.
- **Found on the way, both older than this release:** the terminal couldn't be finished by touch (its list stopped at the fifth suggestion; found by the taps-alone test), and the HUD's clock, weather and cash hadn't been written since v22.4 (a comment had swallowed the line). Each is fixed in its own commit.
- **New tools:** `dev-tools/panel-shots.mjs` and `dev-tools/ui-shots.mjs`.
