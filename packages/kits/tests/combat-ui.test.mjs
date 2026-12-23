import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CB_ACTIONS, CB_KEYS, CB_CURSOR_KEYS, CB_PAD, CB_TOUCH, touchButtons, camYaw, bestSide, cursorStep, screenToGround, fogBytes } from '#kits/combat-ui';

const { createFightView } = await import('#kits/fight-view');

// v22.0: the fight's controls and view (docs/COMBAT-DESIGN.md)
const game = readFileSync(new URL('../../../apps/client/src/game.js', import.meta.url), 'utf8');
const story = readFileSync(new URL('../../../cartridges/blackout/client.js', import.meta.url), 'utf8');
const glr = readFileSync(new URL('../../../apps/client/src/gl-renderer.js', import.meta.url), 'utf8');
const { PAGE: { css, html } } = await import('../src/fight-page.js');   // (v23.3) the kit's own

// a cycle reaches what its steps would: the next tool reaches every tool, the next target every target
const covers = acts => { const s = new Set(acts); if (s.has('tool-next')) for (const t of ['tool:arc', 'tool:baton', 'tool:pulse', 'tool:coil']) s.add(t); if (['tool:arc', 'tool:baton', 'tool:pulse', 'tool:coil'].every(t => s.has(t))) s.add('tool-next'); if (s.has('target-next')) s.add('target-prev'); if (s.has('target-prev')) s.add('target-next'); return s; };

test('combat: every action is reachable from the keys, the pad and touch', () => {
  const keys = covers(Object.values(CB_KEYS)), pad = covers(Object.values(CB_PAD)), touch = covers(CB_TOUCH.map(b => b.act));
  for (const a of CB_ACTIONS) { assert.ok(keys.has(a), `keys: ${a}`); assert.ok(pad.has(a), `pad: ${a}`); assert.ok(touch.has(a), `touch: ${a}`); }
  for (const m of [...Object.values(CB_KEYS), ...Object.values(CB_PAD), ...CB_TOUCH.map(b => b.act)]) assert.ok(CB_ACTIONS.includes(m), `${m} is an action`);
  // the cursor: WASD and the arrows; the pad's stick; on touch a tap (twice to go)
  assert.equal(Object.keys(CB_CURSOR_KEYS).length, 8);
  // the pad's Menu still pauses: the fight never takes it
  assert.ok(!('MENU' in CB_PAD) && !('START' in CB_PAD));
  // the touch buttons: only tools you carry, and SLIP AWAY only on the edge
  const labels = (o, t) => touchButtons(o, t).map(b => b.label);
  assert.ok(!labels({}, ['arc']).includes('BATON') && labels({}, ['arc']).includes('ARC'));
  assert.ok(!labels({ flee: false }, []).includes('SLIP AWAY') && labels({ flee: true }, []).includes('SLIP AWAY'));
});

test('combat: the view turns in quarters along the diagonals, and the cursor moves the way the screen looks', () => {
  for (let k = 0; k < 4; k++) { assert.ok(Math.abs(camYaw(k) - (Math.PI / 4 + k * Math.PI / 2)) < 1e-9); assert.equal(camYaw(k + 4), camYaw(k)); }
  // looking from behind the player toward the target
  assert.equal(bestSide(0, 0, 10, 10), 0); assert.equal(bestSide(0, 0, -10, 10), 1); assert.equal(bestSide(0, 0, -10, -10), 2); assert.equal(bestSide(0, 0, 10, -10), 3);
  for (let k = 0; k < 4; k++) {
    const y = camYaw(k), up = cursorStep(k, 0, 1), right = cursorStep(k, 1, 0);
    assert.ok(up[0] * Math.cos(y) + up[1] * Math.sin(y) > 0, `side ${k}: up goes away from the camera`);
    assert.ok(right[0] * Math.sin(y) - right[1] * Math.cos(y) > 0, `side ${k}: right goes right`);
    assert.ok(Math.abs(up[0]) <= 1 && Math.abs(up[1]) <= 1 && (up[0] || up[1]));
  }
});

test('combat: a screen point finds the ground under it (the renderer\'s projection backwards)', () => {
  // the renderer's projection, forwards (gl-renderer.js's vertex shader, the plain part)
  const cam = { x: 100, y: 50, z: 300, cos: Math.cos(.7), sin: Math.sin(.7) }, pitch = -.82, pc = Math.cos(pitch), ps = Math.sin(pitch), focal = 800, cx = 640, cy = 360;
  const project = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const f = dx * cam.cos + dy * cam.sin, r = -dx * cam.sin + dy * cam.cos;
    const fwd = f * pc + dz * ps, up = -f * ps + dz * pc;
    return { x: cx + r / fwd * focal, y: cy - up / fwd * focal };
  };
  for (const [x, y] of [[300, 260], [180, 140], [260, 90]]) {
    const s = project(x, y, 4), g = screenToGround(cam, pc, ps, focal, cx, cy, s.x, s.y, 4);
    assert.ok(g && Math.hypot(g.x - x, g.y - y) < 1e-6, `${x},${y} → ${JSON.stringify(g)}`);
  }
  assert.equal(screenToGround(cam, pc, ps, focal, cx, cy, cx, -5000, 4), null, 'above the horizon: no ground');
});

test('combat: the fog — in sight clear, seen before dim, never black', () => {
  const g = fogBytes('1000', '1100', 2); assert.deepEqual([...g], [255, 80, 0, 0]);
});

test('combat: the game, the renderer and the page are wired for it', () => {
  // keys reach the fight before anything else; Tab stays in the page; the mouse is let go
  assert.match(game, /'Tab', 'F3'\]\)/); assert.match(game, /if \(PREVENT\.has\(e\.code\)\) e\.preventDefault\(\); if \(cart\.keyDown\?\.\(e\)\) return; pressKey/); assert.match(story, /keyDown: e => cb\.on && !game\.paused && !game\.menuOpen && !panels\.C && fights\.combatKey\(e\.code\)/);
  assert.match(game, /if \(cart\.busy\?\.\(\)\) \{ pad\.f = pad\.s = 0;[^\n]*cart\.padPlay\(dt, edges, ax\); return; \}/);
  assert.match(game, /default: sim\.act\(id, msg\);/); assert.match(story, /busy = \(\) => panelOpen\(\) \|\| cb\.on;/);
  // letting go of the mouse at a fight's start is not Escape: it must not pause
  assert.match(game, /!bigMap\.mapOpen && !cart\.busy\?\.\(\)\) \{/);
  assert.match(game, /!bigMap\.mapOpen && !cart\.busy\?\.\(\)\) setPaused\(true\)/);
  // the cut and the fog in the shared pixel shader, the fog texture on its own unit
  assert.match(glr, /uniform vec4 uCut; uniform highp sampler2D uFogM; uniform vec4 uFogG;/);
  assert.match(glr, /if\(uCut\.z>0\.5\)\{ if\(vP\.z>uCut\.y\) discard;/);
  assert.match(glr, /'uCut'/); assert.match(glr, /'uFogG'/);
  assert.match(glr, /setCombat/);
  // the HUD
  for (const id of ['combatHUD', 'cbRound', 'cbOrder', 'cbHp', 'cbCharge', 'cbAp', 'cbTools', 'cbHint']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(css, /body\.combat [^{]*\.objective\{opacity:0/);
});

// (v22.12) the fight's own module, given a page that only remembers: one opponent in sight on an open 24 by 24 grid
function fight() {
  const on = {}, sent = [], pressed = [], el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, innerHTML: '', textContent: '' }), els = {}, n = 24;
  globalThis.document ??= { body: { classList: { add() {}, remove() {}, contains: () => false } }, head: { appendChild() {} }, createElement: () => ({}), getElementById: () => null, querySelector: () => ({ insertAdjacentHTML() {} }) };
  const opts = { moves: [], flee: false, jammed: false }, me = { id: 'P', side: 'player', kind: 'player', cx: 6, cy: 6, face: 0, hp: 14, max: 14, charge: 100, ap: 2, tools: ['arc', 'baton', 'pulse', 'coil'] };
  const foe = { id: 'G1', side: 'foe', kind: 'guard', cx: 10, cy: 6, face: 0, hp: 5, max: 5, down: false };
  const game = {
    canvas: { addEventListener: (t, f) => { (on[t] ||= []).push(f); } }, ctx: {}, $: id => els[id] ||= el(), esc: x => x, localAvatar: {}, toast() {}, bigText() {}, nowS: () => 0, padPrompts: () => false,
    sendAction: m => sent.push(m), sfx: new Proxy({}, { get: () => () => {} }), pressKey: c => pressed.push(c), GLR: { setCombat() {} }, paused: false, lastInput: 'touch', keys: {},
    frameCenter: 300, cw: 800, fPC: Math.cos(-1.2), fPS: Math.sin(-1.2), frameFocal: 500,
    status: { combat: { n, ox: 0, oy: 0, z: 0, round: 1, turn: 'P', mine: true, order: ['P', 'G1'], log: [], opts, grid: '0'.repeat(n * n), vis: '1'.repeat(n * n), seen: '1'.repeat(n * n), traps: [], fighters: [me, foe] } }
  };
  const V = createFightView(game, { foe() {}, high: () => false, down: () => 'DOWN', tools: () => ({ arc: 'ARC', baton: 'BATON', pulse: 'PULSE', coil: 'COIL', arcs: 'the arc', coils: 'coil' }), ends: () => ({ won: 'WON', lost: 'LOST' }) }); V.updateCombat(1 / 30); return { V, game, on, sent, pressed };
}
test('combat: the pad plays a fight, and its Menu still pauses', () => {
  const { V, sent, pressed } = fight(); assert.ok(V.cb.on); assert.deepEqual(V.cb.cursor, { cx: 10, cy: 6 }, 'the cursor starts on an opponent in reach');
  const pad = (...e) => V.combatPad(1 / 30, new Set(e), () => 0);
  pad('A'); assert.deepEqual(sent.pop(), { t: 'combat', a: { k: 'attack', target: 'G1', tool: 'arc' } });
  pad('X'); assert.equal(V.cb.tool, 'baton'); pad('B'); assert.deepEqual(V.cb.cursor, { cx: 6, cy: 6 }, 'back to you'); pad('RIGHT'); assert.deepEqual(V.cb.cursor, { cx: 10, cy: 6 }, 'the next target');
  const side = V.cb.side; pad('RB'); assert.equal(V.cb.side, (side + 1) % 4); pad('Y'); assert.equal(sent.pop().a.k, 'end');
  pad('MENU'); assert.deepEqual(pressed, ['Escape']); assert.equal(sent.length, 0);
});
test('combat: the keys move the cursor and act; outside a fight they are the game\'s', () => {
  const { V, game, sent } = fight(); V.combatKey('KeyC'); assert.ok(V.combatKey('ArrowUp')); const q = { ...V.cb.cursor }; assert.notDeepEqual(q, { cx: 6, cy: 6 });
  V.combatKey('Enter'); assert.deepEqual(sent.pop(), { t: 'combat', a: { k: 'move', cx: q.cx, cy: q.cy } });
  game.status.combat = null; V.updateCombat(1 / 30); assert.equal(V.cb.on, false); assert.equal(V.combatKey('Enter'), false);
});
test('combat: touch puts the cursor on a tapped square, and a second tap goes', () => {
  const { V, game, on, sent } = fight(); game.activeCamera = { x: 60, y: 97, z: 200, cos: 1, sin: 0 };
  const tap = (x, y) => on.touchstart.forEach(f => f({ touches: [{}], changedTouches: [{ clientX: x, clientY: y }] }));
  V.cb.cursor = { cx: 0, cy: 0 }; tap(400, 300); const q = { ...V.cb.cursor }; assert.ok(q.cx > 0 && q.cy > 0, JSON.stringify(q)); assert.equal(sent.length, 0, 'one tap only looks');
  tap(400, 300); assert.equal(sent.length, 1); assert.match(sent[0].a.k, /^(move|attack)$/);
  game.paused = true; tap(100, 100); assert.deepEqual(V.cb.cursor, q, 'not while paused');
});

// v22.16: the fight's squares were drawn as pools of lamplight, so by day they didn't show at all and at night had no colour
test('the fight\'s squares are colours over the ground, not lamplight; the watch camera is a machine with its own sign', async () => {
  const { readFileSync } = await import('node:fs'), src = f => readFileSync(new URL(({ 'fight-view.js': '../src/', 'fight-sites.js': '../../../cartridges/blackout/' }[f] || '../../../apps/client/src/') + f, import.meta.url), 'utf8'), view = src('fight-view.js');
  assert.match(view, /const quad = .*game\.matLevel = 254; fp\(.*game\.matLevel = 0;/); assert.match(src('gl-renderer.js'), /glow = !shadow && mat !== 254 &&/); assert.match(src('game.js'), /set matLevel\(v\)/);
  assert.ok(view.indexOf('cb.watch.sees[i]') > view.indexOf('R = reach(S, P'), 'the red marks go over the walking squares'); assert.match(view, /camera: 'C'/); assert.match(src('fight-sites.js'), /'jammer', 'camera'\]/);
});
