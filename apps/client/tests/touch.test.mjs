import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOUCH_SETS, DRAWER_ACTIONS, touchContext, useCaption, RUN_AT } from '../src/touch.js';

// v21.35: the phone layout (docs/MOBILE-DESIGN.md): buttons by what you are doing, the rest in a drawer.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('touch: everything the old eight buttons did is still reachable', () => {
  const reach = new Set([...Object.values(TOUCH_SETS).flat().map(b => b.code), ...DRAWER_ACTIONS.map(a => a.code)]);
  for (const code of ['KeyE', 'Space', 'KeyJ', 'KeyH', 'KeyC', 'KeyQ', 'KeyV']) assert.ok(reach.has(code), code);
  // the radio (R) through the radio card, which moves into the drawer; pause through its own button
  assert.match(game, /\$\('dRadio'\)\.appendChild\(document\.querySelector\('\.bottomright'\)\)/);
  assert.match(html, /id="nextStation"/);
  assert.match(html, /id="tpause" data-k="Escape"/);
  assert.match(game, /\$\('tpause'\)\.addEventListener\('touchstart', e => \{ e\.preventDefault\(\); pressKey\('Escape'\); \}/);
});

test('touch: the buttons follow what you are doing, and fill the old gaps', () => {
  assert.equal(touchContext({}), 'foot');
  assert.equal(touchContext({ inside: true }), 'inside');
  assert.equal(touchContext({ vehicleType: 'sedan' }), 'car');
  assert.equal(touchContext({ vehicleType: 'jet', air: true }), 'plane');
  assert.equal(touchContext({ vehicleType: 'heli', air: true, heli: true }), 'heli');
  assert.equal(touchContext({ riding: true, vehicleType: 'tow' }), 'ride');
  const codes = k => TOUCH_SETS[k].map(b => b.code);
  for (const k of Object.keys(TOUCH_SETS)) assert.equal(TOUCH_SETS[k][0].code, 'KeyE', `${k}: USE first`);
  assert.ok(TOUCH_SETS.foot.length === 1, 'on foot only USE');
  assert.deepEqual(codes('car'), ['KeyE', 'Space', 'KeyH']);
  for (const k of ['plane', 'heli']) { assert.ok(codes(k).includes('Space'), `${k} climbs`); assert.ok(codes(k).includes('KeyX'), `${k} descends (no touch button before)`); assert.ok(!codes(k).includes('KeyH'), `${k}: no horn`); }
  assert.ok(codes('plane').includes('ShiftLeft'), 'plane air brake');
  // running: the stick's rim (no touch run before)
  assert.ok(RUN_AT > .8 && RUN_AT <= 1);
  assert.match(game, /touchRun = m >= RUN_AT;/);
  assert.match(game, /run: !!keys\.ShiftLeft \|\| pad\.run \|\| touchRun,/);
});

test('touch: USE says what it would do', () => {
  assert.equal(useCaption('E · ENTER SPORTS COUPE'), 'ENTER SPORTS COUPE');
  assert.equal(useCaption('E · GO INSIDE'), 'GO INSIDE');
  assert.equal(useCaption('E OR WALK OUT · LEAVE'), 'LEAVE');
  assert.equal(useCaption('MERIDIAN RECOVERY · E TO HOP OUT'), 'HOP OUT');
  assert.equal(useCaption('PEDESTRIAN · EXPLORE'), '');
});

test('touch: the phone layout is by device, and a controller hides the touch controls', () => {
  assert.match(game, /if \(!touchDevice\) return;\n {2}document\.body\.classList\.add\('mobile'\);/);
  assert.match(css, /body\.padprompts \.touch\{display:none!important\}/);
  assert.match(game, /addEventListener\('touchstart', \(\) => \{ if \(lastInput !== 'touch'\) \{ lastInput = 'touch'; promptsChanged\(\); \} \}/);
  // the drawer is on the left, and its handle is what starts a drag (not the screen's edge)
  assert.match(css, /body\.mobile \.drawer\{display:block;position:absolute;left:0;/);
  assert.match(game, /hd\.addEventListener\('touchstart', e => \{ e\.preventDefault\(\);/);
  // the big map takes a finger: drag, pinch, hold for a pin
  assert.match(game, /bmc\.addEventListener\('touchmove'/);
  assert.match(game, /mt\.hold = setTimeout\(/);
});
