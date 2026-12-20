import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOUCH_SETS, DRAWER_ACTIONS, touchContext, useCaption, RUN_AT, fullscreenPlan, deviceFacts, FULLSCREEN_ACTION } from '../src/touch.js';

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

// v22.1: the browser's bars
test('fullscreen: on the PLAY tap and from the drawer where the browser allows it; on an iPhone, the home-screen tip', () => {
  assert.deepEqual(fullscreenPlan({ canFs: true, standalone: false, ios: false }), { onStart: true, button: true, tip: false }, 'Android, iPad');
  assert.deepEqual(fullscreenPlan({ canFs: false, standalone: false, ios: true }), { onStart: false, button: false, tip: true }, 'iPhone in Safari');
  assert.deepEqual(fullscreenPlan({ canFs: false, standalone: true, ios: true }), { onStart: false, button: false, tip: false }, 'iPhone from the home screen');
  assert.deepEqual(fullscreenPlan({ canFs: true, standalone: true, ios: false }), { onStart: false, button: false, tip: false }, 'Android from the home screen');
  assert.deepEqual(fullscreenPlan({ canFs: false, standalone: false, ios: false }), { onStart: false, button: false, tip: false }, 'a browser with no fullscreen and no iPhone');
  // what a device says about itself
  const win = ({ fs = true, webkit = false, enabled, mode = '', standalone, ua = '' }) => ({
    document: { documentElement: { requestFullscreen: fs ? () => {} : undefined, webkitRequestFullscreen: webkit ? () => {} : undefined }, fullscreenEnabled: enabled },
    matchMedia: q => ({ matches: !!mode && q.includes(mode) }), navigator: { userAgent: ua, standalone }
  });
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  assert.deepEqual(deviceFacts(win({ fs: false, ua: iphone })), { canFs: false, standalone: false, ios: true });
  assert.deepEqual(deviceFacts(win({ fs: false, ua: iphone, standalone: true })), { canFs: false, standalone: true, ios: true });
  assert.deepEqual(deviceFacts(win({ ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131 Mobile' })), { canFs: true, standalone: false, ios: false });
  assert.deepEqual(deviceFacts(win({ fs: false, webkit: true })), { canFs: true, standalone: false, ios: false }, 'Safari\'s prefixed name (an older iPad)');
  assert.equal(deviceFacts(win({ enabled: false })).canFs, false, 'fullscreen switched off (an iframe)');
  assert.equal(deviceFacts(win({ mode: 'fullscreen' })).standalone, true);
  assert.equal(deviceFacts(win({ mode: 'standalone' })).standalone, true);
  assert.ok(!DRAWER_ACTIONS.some(a => a.code === FULLSCREEN_ACTION.code), 'the drawer adds FULLSCREEN only where it works');
});

test('fullscreen: wired in the game, the page, the manifest and the server', () => {
  assert.match(game, /const fsp = fullscreenPlan\(deviceFacts\(window\)\);/);
  assert.match(game, /if \(fsp\.onStart\) for \(const id of \['startButton', 'connectButton'\]\) \$\(id\)\.addEventListener\('click', \(\) => \{ if \(!fsElement\(\)\) enterFullscreen\(true\); \}\);/);
  assert.match(game, /if \(code === 'fullscreen'\) \{ setDrawer\(false\); toggleFullscreen\(\); return; \}/);
  assert.match(game, /el\.webkitRequestFullscreen/);
  // the tip shows once, until GOT IT
  assert.match(game, /if \(fsp\.tip && !store\.get\('pm\.hometip\.v1', ''\)\)/);
  assert.match(html, /id="homeTip"[^>]*>[^\n]*Add to Home Screen[^\n]*own saves[^\n]*id="homeTipOk"[^\n]*\n\s*<div class="netpanel">/);
  assert.match(css, /\.hometip\.hidden\{display:none\}/);
  for (const t of ['<link rel="manifest" href="/manifest.webmanifest">', '<meta name="apple-mobile-web-app-capable" content="yes">', '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">', '<link rel="apple-touch-icon" href="/icons/icon-180.png">', 'viewport-fit=cover']) assert.ok(html.includes(t), t);
  const M = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(M.display, 'fullscreen'); assert.equal(M.start_url, '/'); assert.ok(M.name && M.short_name.length <= 15);
  const sizes = [...M.icons.map(i => [i.src, +i.sizes.split('x')[0]]), ['/icons/icon-180.png', 180]];
  assert.ok(M.icons.some(i => i.purpose === 'maskable') && M.icons.some(i => i.sizes === '512x512' && i.purpose === 'any') && M.icons.some(i => i.sizes === '192x192'));
  for (const [src, n] of sizes) {   // every icon is there, a PNG of the size it says
    const b = readFileSync(new URL('../public' + src, import.meta.url));
    assert.equal(b.toString('latin1', 1, 4), 'PNG', src); assert.equal(b.readUInt32BE(16), n, src); assert.equal(b.readUInt32BE(20), n, src);
  }
  const nginx = readFileSync(new URL('../../../deploy/nginx.conf', import.meta.url), 'utf8');
  assert.match(nginx, /location = \/manifest\.webmanifest \{\n\s+types \{ \} default_type application\/manifest\+json;/);
});
