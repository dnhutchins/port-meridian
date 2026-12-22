# Maintenance plan: v22.9 to v22.12

Status: **agreed 2026-12-21; all four releases are built (v22.12 the last).** Written against `main` at `e0da4d5` (v22.8). It comes before lesson 3.2, which moves to v22.13.

Line numbers are from v22.8 and are only given for v22.9. They drift as soon as you edit, so search for the name. The later releases use names only.

## Decisions (2026-12-21, the owner)

1. **Multiplayer is removed.** If it ever returns, it will be a hard fork with a new multiplayer engine, so nothing is kept "just in case".
2. **Chat and emotes are removed** too.
3. **The Q ping becomes a personal map pin.**

## The releases

| Release | What ships | What the player sees |
| --- | --- | --- |
| v22.9 Solo | Multiplayer, chat and emotes removed; Q drops a map pin | No chat panel or emotes; Q sets a GPS pin |
| v22.10 Saves | CONTINUE, and saves that are never silently lost | A CONTINUE button |
| v22.11 Checks | A browser test in CI, docs, dead code, a version script | Nothing |
| v22.12 Panels | The lesson-panel registry and the first split of `game.js` | Nothing |
| v22.13 | Lesson 3.2, *Route*, as the first panel on the registry | The lesson |

One pull request per release, following the checklist in `CLAUDE.md`. Don't start one release until the owner has merged the one before.

## Where things stand (measured at v22.8)

- `npm run check`: 308 tests pass (160 shared, 142 client, 6 server). The shared tests took 11 minutes on two cores.
- ESLint with the project's config finds no undefined names. There are no circular imports.
- `game.js` is 701 KB (517 KB on 10 December): one closure with 206 `let` variables and 502 functions at its top level.
- `vite build`: 1,022 KB of main script, 405 KB gzipped.
- Memory after a forced garbage collection, downtown on `harbor-falcon-42`: 266 MB of JavaScript heap. After two 12 km round trips it was 305 and then 312 MB, so there is no clear leak. Without a forced collection the same scene read 757 to 852 MB, which may explain the 908 MB seen on F3.

---

## v22.9: solo only

**Goal:** remove multiplayer, chat and emotes with no other change to solo play. The generated world stays the same, so `GENERATOR_VERSION` stays 37.

### Before you start

- Ask the owner to tag the last multiplayer version: `git tag multiplayer-final e0da4d5 && git push origin multiplayer-final`.
- Take the `camera-shots.mjs` "before" pictures.

### 1. Delete these files

- `apps/server/` (all of it, tests included)
- `apps/client/src/net.js`
- `packages/shared/src/protocol.js`
- `Dockerfile.server`
- `scripts/dev-server.sh`

### 2. `packages/shared/src/sim.js`

The sim now always behaves as it did with `offline: true`.

- Remove the `offline` option and constant. Keep the offline side of every test: `addPlayer`, `hooksFor`, `processPlayer`, `horn` (its `except`), the collision `impact` message, `shortSolve`, `updateRaid` and the fight start.
- `addPlayer`: remove `ensureCarNear`, which only served late joiners.
- `processPlayer`: keep only the offline line. Remove the budget and idle code after it, and `budget`, `idle`, `pingT` and `chatT` from `createPlayerState`.
- Remove `chat`, `emote`, `ping`, `EMOTES`, `catalog`, `knockedList`, `brokenList`, the `weatherFix` getter and `sanitizePlayerName`, after checking that nothing else reads each one.
- **The T key:** `voteHour` is how solo play skips an hour. Rename it `skipHour`, keep the `clockHeld()` refusal and the offline line, and remove `vote`, `voteCooldown`, `checkVote` and `st.vote`. The client's action becomes `{ t: 'skip' }`.
- Remove the `propfix`, `fencefix` and `despawn` broadcasts. Solo ignores all three.
- Keep `players` as a Map and the loops over it. Rewriting 19 loops is risk with no gain.
- Update the header comment, which mentions room workers.

### 3. `packages/shared/src/index.js` and `world.js`

- Remove `PROTOCOL_VERSION`, `SIMULATION_HZ`, `SNAPSHOT_HZ`, `MAX_PLAYERS_PER_ROOM`, `INTEREST_*` and `sanitizePlayerName`.
- `world.js`: the `pinSpawn` option was the server's. Remove it only if `endless.test.mjs` can do without it. **Keep `spawnPin` itself:** `pinSettlement` uses it for the far exchange (lesson 2.3).
- `physics.js`: `captureVehicleState`, `restoreVehicleState` and `VEHICLE_STATE_FIELDS` now serve only the replay test in `engine.test.mjs`. Keep them; the test guards determinism.

### 4. `apps/client/src/game.js`

- **Lines 166 to 382, the ONLINE section.** Remove it, except for these:
  - `knockOf`, `forEachKnock`, `fenceBreakKeys` and `fenceBreakOf`: keep, reading only `sim?.knocked` and `sim?.broken`.
  - `ensureVehicle`: keep. The sim's `spawn` message uses it to set a vehicle's flags. Remove its `mode === 'online'` block.
- **`mode`:** remove the variable and its 41 tests, keeping the offline side. Watch these:
  - `frame`: `dt` is capped at `.1`, and pausing returns early.
  - `setWetness` runs only when `wxForce` is set.
  - `sigTime` is `sim ? sim.elapsed : elapsed`.
- **State to remove:** `myPid`, `roster`, `remotePlayers`, `pendingCmds`, `serverTimeOffset`, `serverClock`, `netWeatherFix`, `playerToken`, `ONLINE_PARKED`, `netStats`, `lastTp`, `curQ`.
- **`predOffset`, `applyPredOffset` and `predAlt`:** in solo they are always zero. Remove them and use `me.x`, `me.y` in `updateLocalAvatar`.
- **`predKnocks` and `predFences`:** remove, with the two clean-up loops in `drawPropEffects`.
- **`wokenPks`, `addLocalParked`, `localVehId` and `v.local`:** online only. In solo the sim creates parked cars.
- **`v.predicted`, `v.net` and `p.net`:** online only (`lampsOn` already tests `currentVehicle`). **Keep `p.hidden`:** the neighbourhood people use it at night and in rain.
- **Every loop over `remotePlayers`:** drawing, shadows, minimap, big map, interiors, `drawNameTags`, `remoteDriverOf`. `drawNameTags` has nothing left to draw, so remove it.
- **`onServerMessage`:** remove `chat`, `emote`, `ping`, `roster` and `despawn`, and `propfix`, `fencefix` and `impact` in `onFx` (the sim only sends `impact` online). Rename it `onSimMessage`.
- **`sendAction`:** goes straight to the sim. Remove `chat`, `emote` and `ping`.
- **Remove** `goOnline`, `leaveOnline`, `defaultGameServerUrl`, `updateRosterUI`, `window.__pmRP`, and from `__pm`: `net`, `netStats`, `goOnline`, `leaveOnline`, `pending`, `predOffset` and `mode`. Fix any dev tool that reads them.
- **The player's name** is only ever shown to other players. Remove the field, `pm.name.v9`, and the name given to `addPlayer`. The callsign (lesson 5) is the player's name in the story and stays.
- Delete the old keys once at start: `pm.token.v9`, `pm.server.v9`, `pm.name.v9`.

Afterwards this should find nothing in `apps` and `packages`, comments included:

```
grep -rnE "remotePlayers|roster|pendingCmds|predOffset|netKnocks|netFences|serverClock|myPid|goOnline|PROTOCOL_VERSION" apps packages --include=*.js --include=*.mjs --include=*.html
```

### 5. Chat and emotes

- `game.js`: remove `chatOpen` (every test of it), `openChat`, `closeChat`, `addChat`, `renderChat`, `chatLog`, `bubbles`, the `#chatInput` and `#emoteRow` listeners, `case 'Enter'` in `pressKey`, the emotes on the journal's QUICK page and its subtitle, and the emotes and CHAT action in `setupTouch`.
- `index.html`: remove `#chatPanel`, `#dChat`, `#dEmotes`, `#networkBadge`, `#serverUrl`, `#connectButton`, `.netstatus`, `#playerName`, and the PING, CHAT and "(vote)" hints (corner hint, title footnote, pause screen).
- `style.css`: remove the matching rules, `.parked` included. Check `.netfields`: the title layout may still lean on it.
- `touch.js`: remove the CHAT action and the `chat` and `e0` to `e5` codes. `gamepad.js`: remove `Enter` from `REACH`, and drop "(VOTE)" from the T label.
- **The panel goes completely, message log included.** In solo nothing writes to the log: only the server sent `quiet` toasts. Remove the `quiet` branch too. The panel's one useful line, how to open the journal, is already in the corner hint and the FREE ROAM text; check that it also shows on a phone. The FREE ROAM text also says "Q pings · Enter chats": change it.

### 6. Q drops a pin

The big map's right-click pin already does the job, so reuse it. Add no new marker.

- Replace `dropPing` with `dropPin`. Keep its ray march to find the ground you're looking at.
- Then call `setGps({ kind: 'pin', name: 'Pin · ' + placeName(x, y), x, y })`. That already gives the beam, the route, the map pin and "You've arrived".
- If the current GPS target is a pin, Q clears it instead.
- `gpsTick` counts anything within 140 units as arrived. If the point is nearer than 200, use the existing fallback, 600 ahead.
- Remove `pings` and everything that draws it (`drawTranslucent`, `drawMinimap`, `updateHUD`).
- Labels: gamepad `DROP A PIN`, touch `PIN`, key hint `Q PIN`. `PLAY.foot.RB` stays `KeyQ`.

### 7. Tests

| File | Change |
| --- | --- |
| `endless.test.mjs` | Drop `offline: false` in the streaming test; keep the test |
| `engine.test.mjs` | Remove the two snapshot tests and "server mode". Add one: T skips an hour, and is refused while `clockHeld()`. Keep "physics replay" |
| `interceptor.test.mjs` | Remove only "other players see its full speed" |
| `interiors.test.mjs` | Remove only "the snapshot carries where you are inside" |
| `scene.test.mjs` | `voteHour` becomes `skipHour` |
| `client.test.mjs` | Remove the reconciliation and command-pump tests. Edit "commands carry the camera heading" and "weather … wired in" to match solo |
| `flight-camera.test.mjs` | Remove what reads `updateRemoteVehicles`; keep the camera tests |
| `combat-ui.test.mjs` | Its keydown pattern contains `!chatOpen` |
| `gamepad.test.mjs`, `touch.test.mjs` | Match the new actions; every action must still be reachable. `touch.test.mjs` also expects `connectButton` in the fullscreen list |
| `world-scale.test.mjs` | Remove the protocol assertion |

Other tests pass `offline: true`. It does no harm, but remove it.

### 8. Build, deployment and docs

- `package.json`: remove `dev:server` and `check:server`, and the server step in `check`. `check.yml`: remove the `npm ci --prefix apps/server` step.
- `Dockerfile.client`: remove the `VITE_GAME_SERVER_*` arguments. Rename nothing else, so existing `.env.docker` files still work.
- `.env.docker.example`, `build-docker.sh`, `run-docker.sh`, `status-docker.sh`, `logs-docker.sh`: client only. `PM_CLIENT_*`, the network settings, `PM_BIND_ADDRESS` and `PM_CONTAINER_PREFIX` stay. `PM_WEATHER` and `PM_FILL_DENSITY` were the server's; solo sets both on the pause screen.
- **The old server must stop on upgrade.** It runs with `--restart unless-stopped`, so deleting its code doesn't stop it. `run-docker.sh` and `stop-docker.sh` must keep removing `<prefix>-server`.
- **Never delete the data volume.** Print its name and say it is no longer used.
- `README.md`: remove the online, server, netcode, snapshot and reverse-proxy parts. The upgrade note must say:
  - online cash, garages and campaigns aren't carried into solo;
  - the old volume is kept, and how to delete it;
  - port 8000 and any `/ws/` proxy rule can be closed.
- `CLAUDE.md`: remove the server, the protocol and the third `package.json` from the text, the layout and the release checklist, and change the check commands.

### Keep

- **The line between the sim and the client.** Actions go in; messages and `statusFor` come out. The tests play whole lessons through it without a browser. Don't let the client reach into the sim to save a step.
- **Determinism.** Share links, the daily city and the far worker still build the same world separately.

### Done when

- `npm run check` passes and the `grep` in part 4 finds nothing.
- `world-sig.mjs` prints the same lines on v22.8 and v22.9 (times aside).
- `camera-shots.mjs` with `shots-diff.py` is within 0.1%, apart from the chat panel.
- `story.mjs` runs with no page error.
- A v22.8 solo save loads with its mission, cash and garage.
- In a page: T, Q (set and clear), the journal's QUICK page and the phone drawer all work.
- With Docker, if there is one: upgrading from v22.8 leaves only the client running, and the volume is still there. If there isn't, say so in the report.

---

### As built (v22.9)

- Everything above, with these details:
  - `dropPin` marches the camera's ray in 4 m steps out to 640 m; with no ground hit, or one nearer than 200 units, it pins 600 units ahead.
  - With the chat panel gone, the FREE ROAM line names the journal per device (`kbonly`, `padonly`, `touchonly`).
  - The start screen's button reads PLAY.
  - Three client assertions about online-only code went with it: other players' boarding (`cars.test.mjs`), and the snapshot's door lookup (`doors.test.mjs`, two lines).
  - The new engine test also checks that another id can't skip the hour.
- Not checked: the Docker upgrade (no Docker on the GPU sandbox).

## v22.10: saves

**The problem, reproduced in Chrome:** saves are kept per seed (`pm.campaign.v21.<seed>`), but opening the site without `#seed=` picks a random seed. A player on lesson 3.1 who opens `/` again gets a new city at mission 1, with no sign that the old one exists. The home-screen app always opens `/`.

### 1. CONTINUE

- Store the last played seed (`pm.last.v1`: the seed and the time). Write it when a game **starts**, not when the title screen rolls a city, or the rolls would overwrite it.
- Which city opens: the link's `#seed=` first, then the last played seed, then a random one.
- When the last seed has a campaign, the title's main button is **CONTINUE**, with its chapter and mission title. A new city is the second choice.
- When a link opens another seed, still offer CONTINUE for the last one.
- CONTINUE needs a pad route and a phone layout, like the title's other buttons.
- Players who have saves but no `pm.last.v1` yet: offer the `pm.campaign.v21.*` save with the most missions done.

### 2. Never lose a save

- `createCampaign` silently starts again when it doesn't know the saved mission, for example after a rollback, and the next save overwrites the old one. Before that can happen, copy the old text to `pm.campaign.bak.<seed>` and tell the player.
- On a later load, if the build knows the backup's mission, offer to restore it.
- `strings()` keeps only the first 64 entries, and `setFlag` stops at 64. There are already 32 missions, so chapter 4 could pass 64 and lose progress. Raise both to 512.
- `store.set` hides failures. Say so once if saving stops working (private mode, storage full).
- Save on `pagehide` and when the page is hidden as well. Phones often skip `beforeunload`.

### Done when

- Tests cover: an unknown mission is backed up and never overwritten; 100 finished missions survive a save and load; every past mission id still loads (`trace-feeder` included).
- In a page: play, close, open `/`, CONTINUE, and you are on the same mission in the same city.

---

### As built (v22.10)

- The rules are in `apps/client/src/saves.js`, without the DOM, so node tests drive them with a fake storage. `campaign.js` gains `savedCampaignState` ('none', 'ok', 'unknown') and `LIST_MAX`.
- Backups go to `pm.campaign.bak.<seed>`, then `.2` to `.9`. A slot already holding the same text is reused, and no slot is ever written over. If no copy can be written, that city's campaign isn't saved at all (`saveGuard.blocked`).
- The restore offer appears only for a backup this build can read **and** that has more missions done than the game there now. Otherwise a game replaced by a restore would be offered back on every visit. Restoring backs up the game it replaces.
- A version mismatch or another seed's save in the key also counts as unreadable and is backed up.
- The campaign is saved on hide only once a game has started, so cities rolled on the title don't create saves.
- Playwright's `context.close()` doesn't fire `pagehide`. The page check leaves for `about:blank` first, which does.

## v22.11: checks, docs and dead code

### 1. A browser test in CI

Nothing runs `game.js` as a whole. 30 of the 36 client test files read its **text** (about 390 of 920 assertions are pattern matches), so they fail when code moves and can pass when the game doesn't start.

- Add `apps/client/tests-browser/smoke.mjs`, run on the **built** client by a separate CI job. It checks that:
  - the page boots with no page error;
  - PLAY starts the game;
  - walking moves the player;
  - a mission completes through the sim and shows in the journal;
  - closing and opening `/` offers CONTINUE on that mission;
  - each lesson panel opens and draws.
- On two cores without a GPU, use a window of about 480 by 270 and `__pm.setScale(.1)`, and press buttons with `element.click()` inside the page. At 1600 by 900 Playwright's own `click` timed out in `perf.mjs`; fix that script the same way.
- Add `vite build` and ESLint to CI, with ESLint as a real dev dependency.
- `check:client` lists files by hand and misses `combat-ui.js`, `gamepad.js` and `touch.js`. ESLint replaces the list.

### 2. A repeatable build

There is no client lockfile, because one made on glibc breaks on Alpine. Build on `node:22-slim` instead, commit the lockfile and use `npm ci`. Remove `apps/client/package-lock.json` from `.gitignore`, `.dockerignore` and the release-zip rule. Also move `nginx:1.27-alpine` to the current stable version.

### 3. Dead code

- `game.js`: `cableDistance`, `glowColour` (imports); `physGround`, `clockString`, `weatherTag`, `WARM`, `farGroundBuilt`, `propKeyN`, `fmtT`; and the unused locals ESLint lists with `no-unused-vars` on. (`weatherTag` is also an element's id in `index.html`; that one is used and tested, so keep it.)
- `world.js`: `railPath`, `railPathsNear`, `onOtherAsphalt` (keep the comment that explains `asphaltCands`), `buildJoints`, `buildCity`, `buildProps`, `unloadUnit`, `isShopFront`. Keep the generators they wrap.
- Exports nothing uses, tests included: `SHAPES`, `gridString`, `interiorOut`, `PLANE_CEILING`, `stationDoorNear`, `shopAt`, `nearestYard`.
- **Ask the owner first:** two building shaders from before v21.22 (`MP.obj[2]` and `[3]`) compile at every start, only for `objDebug` 256. If the plates haven't come back on the 3080 Ti, remove them.

### 4. Docs

- `CLAUDE.md` grew from 8 KB to 26 KB in a week, and every Claude Code session loads it. Keep what the project is, the layout, how to check and the rules, under about 8 KB. Move the "State at" notes into `docs/NOTES-RENDERER.md`, `docs/NOTES-WORLD.md`, `docs/NOTES-STORY.md` and `docs/NOTES-CONTROLS.md`, with a table saying which to read for which file. Lose none of the warnings.
- `README.md`: keep only the newest release at the top and link to the changelog. Correct what is out of date:
  - Known limitations still describes police, a wanted level and till robberies, "no rivers", and one way into a building;
  - The Blackout still calls mission 2, TRACE THE FEEDER, a stub.
- `docs/DETAIL-PLAN.md`: "A building with several doors has one interior" was fixed in v21.25. Update the size of `game.js`, and close or restate the 908 MB note using the figures above.

### 5. A version script

`scripts/bump-version.mjs <X.Y>` updates every place in the checklist, and a test fails if any two disagree.

### Done when

- CI runs the tests, lint, build and browser test on every pull request.
- Breaking `game.js` at start-up on purpose fails CI. Try it.
- The world signature and the camera shots are unchanged.

---

### As built (v22.11)

- **Smoke test:** opens each panel through a new sim hook, `openConsole(id, which)`, which follows the sim's own path for that console. It completes the relay mission the real way: in through the door, E at the cabinet, then the solution from `relayPuzzleSolution` computed in node (the built page has no shared modules to import).
- **Starting position:** you start facing your own car, so the walk turns round first.
- **Run time:** about 1.5 minutes here with SwiftShader.
- **Lint:** `npm run lint` covers `packages/shared`, `apps/client/src`, `apps/client/tests`, `apps/client/tests-browser` and `scripts`.
- **Dead code:** with `no-unused-vars` on, ESLint still lists 16 unused locals outside `game.js` (in the shared world code and other client files). They're left alone: some sit in seeded generators, where removing a draw would change the world.
- **Not done:** removing `MP.obj[2]` and `[3]`, which waits for the owner.

## v22.12: the panel registry and the first split

### 1. One module per lesson panel

A new panel now means editing about ten places:

- **Client:** `CONSOLE_TEXT`, `openConsole`, `openLessonPanel`, `lessonAct`, `lessonKey`, `drawLessonPanel`, `consoleResult`, the feed text in `drawConsole`, and the canvas's `pointerdown`.
- **Sim:** `RACK_LESSONS`, `consoleSolve`, and one `…Solve` function each, which mostly repeat one another.

Write a short design for the owner before coding. A starting point:

```js
// apps/client/src/panels/budget.js
export default {
  id: 'budget',
  title: '…', hint: '…',
  open(msg) {},              // → the panel's state
  act(S, action, ctx) {},    // one action, from any input
  key(S, code, ctx) {},      // keyboard and pad → act
  tap(S, x, y, ctx) {},      // touch and mouse → act
  draw(g, cv, S) {},
  result(S, msg, ctx) {},    // optional
  feed(S) {}                 // the line under the panel
};
// ctx: { send, sfx, redraw }. A panel reaches nothing else in game.js.
```

- **Sim:** a table of `{ id, near, check(answer) → { ok, why } }` and one `solve` that does the place check, the refusal, `completeMission`, the save, the toast and the chime. `short` starts a fight when the civic breaker trips, so allow a hook.
- Move one panel at a time, all ten, the relay included. `splice` and `far-splice` share a tray: make it a helper.
- Each panel gets tests that import it and play it by keys alone and by taps alone.

### 2. Split `game.js`

In this order, each step its own commit with the checks passing:

1. the panels (about 58 KB with their dispatch);
2. fights: the sites and the combat view (about 38 KB);
3. the big map and GPS (about 23 KB);
4. the HUD, the journal and touch.

- Shared state goes through one explicit object passed in. No module imports `game.js`.
- When a test matches the text of code you move, replace it with one that imports the module. Don't just point it at the new file.
- **Leave the renderer's drawing code** where it is for now. It is the largest part, has the most shared state, and lesson work rarely touches it.
- `world.js` is large but steady (287 KB on 10 December, 303 KB now). Leave it alone.

### Done when

- Every lesson can be finished by keyboard, pad and touch.
- Adding a panel means one client module, one row in the sim's table and its mission. Prove it with lesson 3.2.
- `game.js` is under 600 KB, and the camera shots are unchanged.

### As built (v22.12)

To the design in `docs/PANELS-DESIGN.md`, which has its own "As built". `game.js` is 526 KB. Lesson 3.2 is still the proof that a panel costs one module, one row and a mission.

---

## For the owner: real-device checks

The changelog since v22.0 lists these as "not checked", and no script can do them. One session on each clears most of the list, best done after v22.9 is deployed:

- **RTX 3080 Ti:** a fight (lesson 3, 4 or 5) with F3 up; standing downtown; whether the window-frame plates have ever come back.
- **A real phone, iPhone included:** the drawer, the stick, a lesson panel, the terminal, a fight, and the bars going away.
- **A real gamepad:** the terminal, a fight, and flying.

## Also renumber

`docs/SYSTEMS-DESIGN.md` gives lesson 3.2 as v22.9 and lesson 3.3 as v22.10. They become v22.13 and v22.14. Change it in v22.9, along with the "Next" line in `CLAUDE.md`.
