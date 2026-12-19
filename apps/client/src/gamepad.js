// Gamepad (v21.34, docs/GAMEPAD-DESIGN.md): the layout, as close to GTA V's default Xbox layout as the game's
// functions allow. Pure: game.js reads navigator.getGamepads() and hands the buttons and axes here; what comes back
// is the drive command's parts, the buttons newly pressed, and the panels' move steps. No DOM, so tests can drive it.

// the standard mapping's buttons
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const DEAD = .16;        // stick dead zone
export const PITCH_ON = .45;    // a plane's stick past this, pulled back or pushed, climbs or dives (the sim takes on/off)
export const TRIGGER_ON = .3;   // a helicopter's trigger past this climbs or descends
const NAV_ON = .55, NAV_FIRST = .4, NAV_NEXT = .13;   // the stick as a D-pad in panels: past NAV_ON, repeating
const clamp1 = v => Math.max(-1, Math.min(1, v));
export const deadZone = v => Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);

// What a button does in play. A key code goes through pressKey as that key would; a lower-case name is the client's own.
// Held buttons (run, handbrake, brake, look behind, climb) are in padDrive.
const COMMON = { Y: 'KeyE', UP: 'KeyJ', LEFT: 'radioPrev', RIGHT: 'KeyR', VIEW: 'KeyV', MENU: 'Escape' };
export const PLAY = {
  foot: { ...COMMON, RB: 'KeyQ' },
  car: { ...COMMON, L3: 'KeyH' },
  air: { ...COMMON }
};

// The journal's QUICK page (the phone, D-pad up): the keyboard's one-key actions that have no button of their own.
// Each entry is the key the page shows and the key code it sends. game.js builds the page from this.
export const QUICK = [
  { key: 'C', code: 'KeyC', label: 'CALL A TOW' },
  { key: 'T', code: 'KeyT', label: 'SKIP THE HOUR (VOTE)' },
  { key: 'Q', code: 'KeyQ', label: 'PING WHERE YOU LOOK' },
  { key: '1', code: 'Digit1', label: 'RADIO PRESET 1' },
  { key: '2', code: 'Digit2', label: 'RADIO PRESET 2' },
  { key: '3', code: 'Digit3', label: 'RADIO PRESET 3' },
  { key: 'M', code: 'KeyM', label: 'MUTE / UNMUTE' },
  { key: 'G', code: 'KeyG', label: 'GROUND TEXTURES ON / OFF' },
  { key: 'F', code: 'KeyF', label: 'FULLSCREEN' },
  { key: 'F3', code: 'F3', label: 'FRAME TIMINGS' }
];

// How the pad reaches every key pressKey handles (checked against game.js by gamepad.test.mjs).
export const REACH = {
  KeyE: 'Y', KeyJ: 'D-pad up', KeyR: 'D-pad right', KeyV: 'View', Escape: 'Menu', KeyQ: 'RB, or the phone', KeyH: 'L3 (in a car)',
  KeyN: 'pause ▸ MAP', Tab: 'pause ▸ MAP', Enter: 'phone ▸ emotes (typed chat needs a keyboard)',
  ...Object.fromEntries(QUICK.map(q => [q.code, 'phone ▸ QUICK']))
};

// The drive command's parts from the pad, by context: 'foot', 'car', 'air' (heli says which kind of aircraft).
// val(i) is button i's pressure 0..1, ax(i) axis i after the dead zone.
export function padDrive(ctx, val, ax, heli = false) {
  const lx = ax(0), ly = ax(1), on = i => val(i) > .5, back = on(BTN.R3);
  if (ctx === 'car') return { f: clamp1(val(BTN.RT) - val(BTN.LT)), s: lx, run: on(BTN.X), hb: on(BTN.RB), dn: false, back };
  if (ctx === 'air') {
    const s = clamp1(lx + val(BTN.RB) - val(BTN.LB));
    if (heli) return { f: -ly, s, run: false, hb: val(BTN.RT) > TRIGGER_ON, dn: val(BTN.LT) > TRIGGER_ON, back };
    return { f: clamp1(val(BTN.RT) - val(BTN.LT)), s, run: on(BTN.B), hb: ly > PITCH_ON, dn: ly < -PITCH_ON, back };   // stick back (down, +y) climbs
  }
  return { f: -ly, s: lx, run: on(BTN.A), hb: false, dn: false, back: false };
}

// The buttons newly pressed since the last call, by name. st keeps what was held.
export function padEdges(st, down) {
  const out = new Set(); st.prev = st.prev || [];
  for (const [name, i] of Object.entries(BTN)) { const d = down(i); if (d && !st.prev[i]) out.add(name); st.prev[i] = d; }
  return out;
}

// A panel's move steps this frame: the D-pad's new presses, and the left stick held past NAV_ON, repeating.
export function padNav(st, edges, ax, dt) {
  const out = [];
  for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT']) if (edges.has(d)) out.push(d);
  const x = ax(0), y = ax(1), m = Math.max(Math.abs(x), Math.abs(y));
  const dir = m < NAV_ON ? null : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'RIGHT' : 'LEFT') : (y > 0 ? 'DOWN' : 'UP');
  if (!dir) st.nav = null;
  else if (!st.nav || st.nav.dir !== dir) { st.nav = { dir, t: NAV_FIRST }; out.push(dir); }
  else if ((st.nav.t -= dt) <= 0) { st.nav.t = NAV_NEXT; out.push(dir); }
  return out;
}

// Prompts name the pad's buttons once the pad was the last thing used.
const PAD_LABEL = { E: 'Y', C: '▲ QUICK ▸ TOW', T: '▲ QUICK ▸ VOTE' };
export function padText(s) { return s.replace(/\b([Pp]ress) ([ECT])\b/g, (m, p, k) => `${p} ${PAD_LABEL[k]}`); }
