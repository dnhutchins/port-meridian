import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BTN, PLAY, QUICK, REACH, padDrive, padEdges, padNav, padText, deadZone, PITCH_ON } from '../src/gamepad.js';

// v21.34: the pad reaches every function, in GTA V's layout where the game has the function (docs/GAMEPAD-DESIGN.md).
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const pad = (press = {}, axes = []) => ({ val: i => press[i] ?? 0, ax: i => deadZone(axes[i] ?? 0) });

test('gamepad: every key pressKey handles has a way in from the pad', () => {
  const body = game.slice(game.indexOf('function pressKey('), game.indexOf("addEventListener('keydown', e => { if (lastInput"));
  const codes = new Set([...body.matchAll(/case '(\w+)'/g)].map(m => m[1]));
  codes.add('Escape');   // handled before the switch
  assert.ok(codes.size > 15, 'found the switch');
  for (const c of codes) assert.ok(REACH[c], `no pad route for ${c}`);
  // and each route is real: a button in play, the phone's QUICK page, or the pause screen's MAP
  const inPlay = new Set(Object.values(PLAY).flatMap(m => Object.values(m)));
  for (const c of codes) {
    if (inPlay.has(c) || QUICK.some(q => q.code === c)) continue;
    if (c === 'KeyN' || c === 'Tab') { assert.match(html, /id="mapButton"/); assert.match(game, /\$\('mapButton'\)\.addEventListener\('click', \(\) => \{ setPaused\(false\); openBigMap\(\); \}\);/); continue; }
    if (c === 'Enter') { assert.match(game, /EMOTES\.forEach\(\(e, i\) => items\.push\(\{ key: 'E' \+ \(i \+ 1\)/); continue; }
    assert.fail(`${c} is listed in REACH but no button sends it`);
  }
  // the held keys: WASD, Shift, Space, X/Ctrl come through padDrive in each context
  assert.match(game, /run: !!keys\.ShiftLeft \|\| pad\.run[^,]*, hb: !!keys\.Space \|\| pad\.hb, dn: !!\(keys\.KeyX \|\| keys\.ControlLeft\) \|\| pad\.dn/);   // (v21.35) touch adds its run
});

test('gamepad: play buttons follow GTA V', () => {
  for (const ctx of ['foot', 'car', 'air']) {
    assert.equal(PLAY[ctx].Y, 'KeyE', `${ctx}: Y enters, gets out, uses`);
    assert.equal(PLAY[ctx].MENU, 'Escape'); assert.equal(PLAY[ctx].VIEW, 'KeyV'); assert.equal(PLAY[ctx].UP, 'KeyJ');
    assert.equal(PLAY[ctx].LEFT, 'radioPrev'); assert.equal(PLAY[ctx].RIGHT, 'KeyR');
    assert.equal(PLAY[ctx].DOWN, undefined, 'D-pad down stays free (the map opens from pause)');
  }
  assert.equal(PLAY.car.L3, 'KeyH', 'L3 horn');
  assert.equal(PLAY.foot.RB, 'KeyQ');
});

test('gamepad: the drive command by context', () => {
  const { A, B, X, RB, LB, RT, LT, R3 } = BTN;
  let p = pad({ [A]: 1 }, [0, -1]); let d = padDrive('foot', p.val, p.ax);
  assert.equal(d.f, 1); assert.equal(d.run, true);
  p = pad({ [RT]: .8, [LT]: .2, [RB]: 1, [R3]: 1 }, [.5, 0]); d = padDrive('car', p.val, p.ax);
  assert.ok(Math.abs(d.f - .6) < 1e-9); assert.equal(d.hb, true); assert.equal(d.back, true); assert.ok(d.s > 0);
  p = pad({ [X]: 1 }); assert.equal(padDrive('car', p.val, p.ax).run, true, 'X brakes without reversing');
  // plane: the stick pulled back (down, +y) climbs, pushed dives; triggers are the throttle lever; B the air brake
  p = pad({ [RT]: 1, [B]: 1 }, [0, PITCH_ON + .2]); d = padDrive('air', p.val, p.ax, false);
  assert.equal(d.hb, true); assert.equal(d.dn, false); assert.equal(d.f, 1); assert.equal(d.run, true);
  p = pad({}, [0, -.9]); d = padDrive('air', p.val, p.ax, false); assert.equal(d.dn, true); assert.equal(d.hb, false);
  p = pad({ [LB]: 1 }); assert.equal(padDrive('air', p.val, p.ax, false).s, -1, 'LB turns left');
  // helicopter: triggers climb and descend, the stick flies
  p = pad({ [RT]: 1 }, [0, -1]); d = padDrive('air', p.val, p.ax, true);
  assert.equal(d.hb, true); assert.equal(d.dn, false); assert.equal(d.f, 1);
  p = pad({ [LT]: 1 }); assert.equal(padDrive('air', p.val, p.ax, true).dn, true);
});

test('gamepad: new presses and the stick repeating in panels', () => {
  const st = {}; let held = new Set([BTN.A]);
  assert.deepEqual([...padEdges(st, i => held.has(i))], ['A']);
  assert.deepEqual([...padEdges(st, i => held.has(i))], [], 'held is not pressed again');
  held = new Set(); padEdges(st, i => held.has(i)); held = new Set([BTN.A]);
  assert.deepEqual([...padEdges(st, i => held.has(i))], ['A']);
  const n = {}, ax = i => [0, .9][i] ?? 0, none = new Set();
  assert.deepEqual(padNav(n, none, ax, .016), ['DOWN'], 'first step at once');
  let steps = 0; for (let t = 0; t < 1; t += .016) steps += padNav(n, none, ax, .016).length;
  assert.ok(steps >= 3 && steps <= 6, `repeats while held (${steps} in a second)`);
  assert.deepEqual(padNav(n, new Set(['LEFT']), () => 0, .016), ['LEFT'], 'D-pad steps, stick let go');
});

test('gamepad: panels take the D-pad and A, B', () => {
  // the consoles get arrows and Space from the pad, not E (which closed them)
  assert.match(game, /for \(const d of steps\) consoleKey\('Arrow' \+ d\[0\] \+ d\.slice\(1\)\.toLowerCase\(\)\);\n {4}if \(edges\.has\('A'\)\) consoleKey\('Space'\); else if \(edges\.has\('B'\)\) consoleKey\('Escape'\);/);
  // a dialogue choice can be picked
  assert.match(game, /if \(k && dlg\.chars >= n\.text\.length\) dialogPick\(dlgSel\); else dialogKey\('KeyE'\);/);
  // the QUICK page is built from QUICK, and the journal links to it
  assert.match(game, /for \(const q of QUICK\) items\.push\(\{ key: q\.key, label: q\.label, run: \(\) => \{ closeMenu\(\); pressKey\(q\.code\); \} \}\);/);
  assert.match(game, /label: 'QUICK'.*run: \(\) => \{ menuOpen = 'quick'; \}/);
  // the big map: crosshair routing
  assert.match(game, /const P = poiAtScreen\(Wd \/ 2, Hd \/ 2\) \|\| \{ kind: 'pin'/);
});

test('gamepad: prompts name the pad buttons', () => {
  assert.equal(padText('Back on foot. Press C to call a tow.'), 'Back on foot. Press ▲ QUICK ▸ TOW to call a tow.');
  assert.equal(padText('get on the platform beside it and press E.'), 'get on the platform beside it and press Y.');
  assert.equal(padText('Pressure is high'), 'Pressure is high');
  assert.match(game, /el\.textContent = padPrompts\(\) \? padText\(msg\) : msg;/);
});
