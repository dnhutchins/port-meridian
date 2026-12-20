# v21.35: a phone HUD and touch controls

Status: built in v21.35 (see As built).

## The problem

Measured in a headless phone page (a 844×390 landscape and a 390×844 portrait view, with touch):

- **Coverage:** the HUD covers **54%** of the screen in landscape and **42%** in portrait. Landscape is worse because
  the small layout is chosen by width (`max-width: 700px`). A phone held sideways is 844 px wide, so it gets the
  desktop panels: the status card, the radio and vehicle card, and the corner hints.
- **Overlaps:** the eight touch buttons sit on top of the radar in landscape and over the radio card in portrait.
  The objective line runs into the status card.
- **Missing controls:** touch has no way to run on foot or to descend in an aircraft.
- **Too many buttons:** eight fixed buttons (ENTER, BRAKE, LOG, HORN, TOW, PING, VIEW, RADIO) show whatever you are
  doing. HORN shows on foot, and TOW shows in flight.
- **Map and pause:** the big map pans and zooms only with a mouse. On a phone it cannot be dragged or pinched.
- **With a controller:** a pad connected to a phone or tablet leaves every touch control on screen.

## Goal

The picture comes first on a phone. The radar stays as it is. Everything else is either a slim line at the top, a
button that appears only when it applies, or tucked into a drawer you swipe out from a handle.

## The phone layout (`body.mobile`)

`body.mobile` is set on a touch device (the existing `pointer: coarse` test), whatever the screen's width. The
width-based rules remain for small desktop windows.

- **Status line**, top left: one row of small text with the clock, the power state (an icon, plus the lease when
  power is borrowed) and the cash. The town, district and weather move into the drawer.
- **Objective**, under the status line: one line, cut off with "…". A tap opens it in full for a few seconds.
- **Radar**, top right: as it is, without its header and footer text. A tap opens the big map, as now.
- **Speed**, in a vehicle only: a small number under the radar.
- **Hidden:** the radio and vehicle card, the chat panel and the corner hints are not shown. They move into the drawer.
- **Toasts** sit above the stick, out of the way of the buttons.
- **Notched screens:** `viewport-fit=cover` with `env(safe-area-inset-*)` keeps panels clear of the notch and the
  home bar.

## The drawer

A short handle tab sits on one edge of the screen. Dragging it, or tapping it, slides a panel out over about 60% of
the screen in landscape (85% in portrait). A swipe back, or a tap outside it, closes it.
The drag starts on the handle, so it does not fight the phone's own edge gestures.

The drawer holds:

1. **Now:**
   - the town, district, weather, clock and cash;
   - the power line: state, lease and services;
   - the vehicle's name, speed and damage.
2. **Radio:**
   - station and track;
   - back, next and mute, large enough for a thumb;
   - volume.
3. **Actions:** large buttons for:
   - JOURNAL, MAP, CAMERA and PING;
   - TOW and SKIP HOUR;
   - the six emotes;
   - CHAT (it opens the phone's own keyboard);
   - PAUSE.
4. **Chat:** the last few lines.

## Touch controls that follow what you are doing

The stick stays bottom left. The buttons bottom right are only the ones that apply now, two to four of them, large:

| Where | Buttons |
| --- | --- |
| On foot | USE (it glows when there is something to use) |
| Car | USE (get out), HANDBRAKE, HORN |
| Plane / jet | USE (hold to bail out), CLIMB, DIVE, AIR BRAKE |
| Helicopter | USE (hold to bail out), CLIMB, DESCEND |

- **Running:** push the stick to its rim to run. This adds the missing run.
- **Look:** drag anywhere else on the screen, as now.
- **Indoors:** pinch to zoom the view.
- **Everything else** (journal, tow, ping, camera, radio) is in the drawer.

## A controller on a phone or tablet

Once the pad is the last thing used (v21.34's `padprompts`), the stick and buttons are hidden. Touching the screen
brings them back. The drawer's handle stays, because it is also a way into the radio.

## Big map, panels and pause on a phone

- **Big map:** drag with one finger to pan, pinch to zoom, tap a place to select it, long-press to drop a pin. The
  side list becomes a sheet along the bottom.
- **Dialogue, consoles, journal, pause:** these are checked at both phone sizes and made to fit without scrolling
  where they can. The dialogue box goes full width at the bottom, and choices get thumb-sized rows.

## Decisions (owner, 2026-12-19)

- **Drawer:** it comes from the left edge, with the handle at mid-height above the stick.
- **Pause:** the drawer does not pause the game. The world keeps going, so you can change station while driving.
- **Buttons:** they follow what you are doing.

## Not changed

- The desktop layout, the keyboard and the gamepad.
- The sim and the protocol (46) and the generator (35). Client-side only.

## Checks

- A headless phone page at 844×390 and 390×844, before and after:
  - the share of the screen the HUD covers (target: under 20% in play, drawer shut);
  - screenshots on foot, in a car, in a plane and indoors, with the drawer open;
  - the big map;
  - a conversation;
  - the pause screen.
- Touch emulated in that page:
  - the drawer opens and closes;
  - the radio buttons work;
  - a run from the stick's rim;
  - climb and dive in a plane;
  - map pan and pinch;
  - the touch controls hide with a pad and come back on a touch.
- A test holds that every action the old eight buttons gave can still be reached by touch.
- Not possible here: a real phone. The owner's phone is the final check.

## As built (v21.35)

- `apps/client/src/touch.js` holds the button sets by context, the drawer's actions, the USE caption (taken from the
  vehicle card's "E · …" line) and the stick's run point. `setupTouch` in game.js moves the status, radio and chat
  panels into the drawer, so their ids and handlers keep working. `updateTouchHUD` rebuilds the buttons only when the
  context or the caption changes.
- **Measured:** the HUD covers 20% of a 844×390 screen (was 54%) and 16% of a 390×844 screen (was 42%), drawer shut.
- **Added during the build:**
  - The pause screen drops the keyboard's help on a phone, and with a pad it shows only the pad's rows.
  - The chat's welcome line says where the journal is on touch.
  - `__pm.bm` reads the big map's view, for the review script.
- **Not done:** a sheet-style map list in landscape (it stays a narrower side column).

## The browser's bars (v22.1, agreed 2026-12-19)

A page can go fullscreen only from a tap, and only where the browser lets an element fill the screen.
- **Android and iPad:** the PLAY SOLO and PLAY ONLINE taps ask for fullscreen. **FULLSCREEN** comes first in the drawer, so you can get back in after switching apps (Android leaves fullscreen then); it sits above the fold in landscape.
- **iPhone:** every iPhone browser is Safari underneath, and Safari allows fullscreen for a video only. So the start screen shows a one-time tip (GOT IT keeps it away): Share → Add to Home Screen, then play from the icon. That copy keeps its own saves, because solo progress lives in the browser. In landscape the tip takes the blurb's place, so PLAY stays on screen.
- **From the home screen** there are no bars to hide. `manifest.webmanifest` asks for `display: fullscreen`; Apple's tags (`apple-mobile-web-app-capable`, a `black-translucent` status bar) do the same on an iPhone, and the safe-area insets from v21.35 keep the HUD clear of the notch. Neither the tip nor the button shows there.
- **Icons:** the ◆ brandmark at 180, 192 and 512, plus a maskable 512, drawn by `dev-tools/make-icons.mjs` (no image library).
- **The rules** are `fullscreenPlan` and `deviceFacts` in touch.js. nginx serves the manifest as `application/manifest+json`.
- **Also fixed:** PLAY on a touch device no longer asks for pointer lock (there's no mouse).
