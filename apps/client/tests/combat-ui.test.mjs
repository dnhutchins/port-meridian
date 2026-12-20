import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CB_ACTIONS, CB_KEYS, CB_CURSOR_KEYS, CB_PAD, CB_TOUCH, touchButtons, camYaw, bestSide, cursorStep, screenToGround, fogBytes } from '../src/combat-ui.js';

// v22.0: the fight's controls and view (docs/COMBAT-DESIGN.md)
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const glr = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// a cycle reaches what its steps would: the next tool reaches every tool, the next target every target
const covers = acts => { const s = new Set(acts); if (s.has('tool-next')) for (const t of ['tool:arc', 'tool:baton', 'tool:pulse', 'tool:coil']) s.add(t); if (['tool:arc', 'tool:baton', 'tool:pulse', 'tool:coil'].every(t => s.has(t))) s.add('tool-next'); if (s.has('target-next')) s.add('target-prev'); if (s.has('target-prev')) s.add('target-next'); return s; };

test('combat: every action is reachable from the keys, the pad and touch', () => {
  const keys = covers(Object.values(CB_KEYS)), pad = covers(Object.values(CB_PAD)), touch = covers(CB_TOUCH.map(b => b.act));
  for (const a of CB_ACTIONS) { assert.ok(keys.has(a), `keys: ${a}`); assert.ok(pad.has(a), `pad: ${a}`); assert.ok(touch.has(a), `touch: ${a}`); }
  for (const m of [...Object.values(CB_KEYS), ...Object.values(CB_PAD), ...CB_TOUCH.map(b => b.act)]) assert.ok(CB_ACTIONS.includes(m), `${m} is an action`);
  // the cursor: WASD and the arrows; the pad's stick; on touch a tap (twice to go)
  assert.equal(Object.keys(CB_CURSOR_KEYS).length, 8);
  assert.match(game, /function combatPad\(dt, edges, ax\)/);
  assert.match(game, /canvas\.addEventListener\('touchstart', e => \{\n {2}if \(!cb\.on \|\| paused\) return;/);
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
  assert.match(game, /\(cb\.on && e\.code === 'Tab'\)\) e\.preventDefault\(\); if \(cb\.on && !paused && !menuOpen && !chatOpen && !consoleUI && combatKey\(e\.code\)\) return; pressKey/);
  assert.match(game, /if \(cb\.on\) \{ pad\.f = pad\.s = 0;[^\n]*combatPad\(dt, edges, ax\); return; \}/);
  assert.match(game, /case 'combat': sim\.combatAct\(id, msg\.a\); break;/);
  // letting go of the mouse at a fight's start is not Escape: it must not pause
  assert.match(game, /!consoleUI && !dlg && !cb\.on\) \{/);
  assert.match(game, /!consoleUI && !dlg && !cb\.on\) setPaused\(true\)/);
  // the cut and the fog in the shared pixel shader, the fog texture on its own unit
  assert.match(glr, /uniform vec4 uCut; uniform highp sampler2D uFogM; uniform vec4 uFogG;/);
  assert.match(glr, /if\(uCut\.z>0\.5\)\{ if\(vP\.z>uCut\.y\) discard;/);
  assert.match(glr, /'uCut'/); assert.match(glr, /'uFogG'/);
  assert.match(glr, /setCombat/);
  // the HUD
  for (const id of ['combatHUD', 'cbRound', 'cbOrder', 'cbHp', 'cbCharge', 'cbAp', 'cbTools', 'cbHint']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(css, /body\.combat [^{]*\.objective\{opacity:0/);
});
