import test from 'node:test';
import assert from 'node:assert/strict';
import { fakePage, fakeElement, fire, press } from './fake-page.mjs';

// v22.12 (docs/PANELS-DESIGN.md, 3): the map, the HUD, the journal and the phone's controls, each made on a page that only remembers
const W = await import('../../../packages/shared/src/world.js');
const { createBigMap } = await import('../src/big-map.js');
const { createHud } = await import('../src/hud.js');
const { createJournal } = await import('../src/journal.js');
const { createTouchHud } = await import('../src/touch-hud.js');
const { QUICK } = await import('../src/gamepad.js');
const { DRAWER_ACTIONS } = await import('../src/touch.js');
W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 600, y: 600 }], 6000);

function page(opts) {
  const P = fakePage(opts), said = [], sent = [], pressed = [];
  const game = {
    $: P.$, canvas: fakeElement('canvas'), mini: fakeElement('mini'), mctx: {}, ctx: {}, esc: x => String(x), viewVeh: () => null, toast: m => said.push(m), bigText: m => said.push(m), shadeN: () => 0, worldPolyT() {}, sigTime: () => 0,
    objectiveTarget: () => null, ISO: { zoom: 1 }, padPrompts: () => false, sendAction: m => sent.push(m), pressKey: c => pressed.push(c), pad: { on: false }, cameraState: () => ({ x: 600, y: 600, z: 200, yaw: 0, pitch: -.4 }),
    cart: {}, elsewhere: null, isAir: t => t === 'jet' || t === 'heli', towTruck: () => null, railNow: () => null, BAIL_HOLD: 1, store: { get: (k, d) => d, set() {} }, touchAxis: { x: 0, y: 0 }, promptsChanged() {}, applyLook() {},
    fsElement: () => null, enterFullscreen: () => said.push('FULL'), toggleFullscreen: () => said.push('TOGGLE'), clockString: () => '21:47', weatherTag: () => '☂ RAIN',
    me: { id: 'P', x: 600, y: 600, z: W.groundZ(600, 600), vx: 0, vy: 0 }, status: { cash: 1250 }, currentVehicle: null, gameStarted: true, paused: false, menuOpen: null, menuSel: 0, elapsed: 0, frameNo: 0, keys: {}, dragging: true,
    footLookYaw: 0, riding: false, toastTimer: 0, bigTimer: 0, crashToastCool: 0, blockedCool: 0, deadCool: 0, gridK: 1, eHold: null, lastInput: 'keys', updateTouchHUD() {},
    renderMenu() {}
  };
  return { ...P, game, said, sent, pressed };
}
// everything together, as game.js puts it together
function all(opts, cart = {}) {
  const P = page(opts), g = Object.assign(P.game, { cart }), map = createBigMap(g), take = (o, ...n) => { for (const k of n) g[k] = o[k]; };
  Object.defineProperty(g, 'gps', { get: () => map.gps }); take(map, 'bm', 'bmc', 'placeName', 'openBigMap', 'bmToWorld', 'bmZoom', 'poiAtScreen', 'renderBmSide', 'setGps', 'clearGps');
  const hud = createHud(g); take(hud, 'textCache', 'setText', 'setHTML');
  const journal = createJournal(g); take(journal, 'mmss', 'renderMenu');
  const touch = createTouchHud(g); take(touch, 'updateTouchHUD');
  return { ...P, map, hud, journal, touch };
}
const poi = kind => [...all().map.gatherPois()].find(p => p.kind === kind);

test('map: opens on you with the places round you, and only once the game has started', () => {
  const { map, game } = all(); game.gameStarted = false; map.openBigMap(); assert.equal(map.mapOpen, false);
  game.gameStarted = true; fire(game.mini, 'click'); assert.equal(map.mapOpen, true, 'a click on the radar'); assert.equal(map.bm.x, game.me.x); assert.equal(game.dragging, false);
  const kinds = new Set(map.bm.pois.map(p => p.kind)); for (const k of ['garage', 'gas', 'diner']) assert.ok(kinds.has(k), k);
  assert.ok(map.bm.pois.every(p => p.name && Number.isFinite(p.x) && Number.isFinite(p.y)));
  map.closeBigMap(); assert.equal(map.mapOpen, false);
});
test('map: zooms from the city and its neighbours down to a block, about the point under the cursor', () => {
  const { map } = all(), across = () => 1280 / map.bm.s / 10;   // metres across a 1280-pixel-wide map
  map.bm.x = map.bm.y = 600; const a = map.bmToWorld(120, 80); map.bmZoom(1.5, 120, 80); const b = map.bmToWorld(120, 80);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, 'the point stays put');
  for (let i = 0; i < 40; i++) map.bmZoom(.7); assert.ok(across() > 12000, `out: ${across()} m`);
  for (let i = 0; i < 40; i++) map.bmZoom(1.5); assert.ok(across() < 300, `in: ${across()} m`);
});
test('map: a place picked becomes a GPS route over the roads, and arriving ends it', () => {
  const { map, game, said, $ } = all(), P = poi('garage'); map.openBigMap(); map.bm.sel = P; fire($('bmSel'), 'click', press('route', 'act'));
  assert.equal(map.gps.name, P.name); assert.ok(map.gps.pts.length > 4, 'routed'); assert.ok(map.gps.pts.slice(1, -1).every(p => W.roadPaths[p.ri]), 'every point between is on a road');
  map.gpsTick(); assert.ok(map.gps.left >= Math.hypot(P.x - 600, P.y - 600) - 1, 'no shorter than a straight line'); assert.equal($('gpsName').textContent, P.name.toUpperCase());
  game.me.x = P.x; game.me.y = P.y; map.gpsTick(); assert.equal(map.gps, null); assert.match(said.at(-1), /arrived/);
});

test('HUD: your place, and what E does at a door', () => {
  const { hud, game, $ } = all(); hud.updateHUD(1 / 30);
  assert.equal($('townName').textContent, W.townAt(600, 600)); assert.match($('objective').innerHTML, /FREE ROAM/);
  let door = null; W.buildingsNear(600, 600, 4000, b => { if (door || !W.interiorKindOf(b)) return; const e = W.doorsOf(b)[0]; if (e && !W.vehicles.some(v => Math.hypot(v.x - e.x, v.y - e.y) < 200)) door = e; });
  Object.assign(game.me, { x: door.x, y: door.y, z: W.groundZ(door.x, door.y) }); hud.updateHUD(1 / 30); assert.equal($('vehSub').textContent, 'E · GO INSIDE');
  game.menuOpen = 'main'; let drawn = 0; game.renderMenu = () => drawn++; hud.updateHUD(1 / 30); assert.equal(drawn, 1, 'an open journal stays fresh');
});

test('HUD: the time, the weather and your cash, on the card and on the phone\'s line', () => {
  const { hud, game, $ } = all(); hud.updateHUD(1 / 30); const read = () => ['clock', 'mClock', 'weatherTag', 'cash', 'mCash'].map(id => $(id).textContent);
  assert.deepEqual(read(), ['21:47', '21:47', '☂ RAIN', '$1,250', '$1,250']);
  game.status.cash = 40; hud.updateHUD(1 / 30); assert.equal($('cash').textContent, '$40');
});

test('journal: QUICK has every one-key action, each closing the journal and pressing its key', () => {
  const { journal, game, pressed, $ } = all(); journal.openMenu('main'); assert.equal($('actMenuTitle').textContent, 'JOURNAL');
  journal.menuKey('Digit2'); assert.equal(game.menuOpen, 'quick', 'the journal links to it');
  assert.deepEqual(journal.menuItems().slice(0, -1).map(i => i.label), QUICK.map(q => q.label));
  for (const q of QUICK) { journal.openMenu('quick'); journal.runMenuItem(journal.menuItems().find(i => i.label === q.label)); assert.equal(pressed.at(-1), q.code); assert.equal(game.menuOpen, null, q.label); }
  journal.openMenu('garage'); journal.menuKey('Escape'); assert.equal(game.menuOpen, 'main', 'Esc goes back'); journal.menuKey('Escape'); assert.equal(game.menuOpen, null);
});
test('journal: Q drops a pin where you look, and Q again clears it', () => {
  const { journal, map, said } = all(); journal.dropPin(); assert.equal(map.gps.kind, 'pin'); assert.ok(map.gps.x > 600, 'ahead of you'); journal.dropPin(); assert.equal(map.gps, null); assert.match(said.at(-1), /cleared/);
});

const finger = (id, x, y) => ({ identifier: id, clientX: x, clientY: y });
test('touch: not a phone, nothing changes; a phone gets the layout, the radio in the drawer and its actions', () => {
  assert.equal(all().touch.isMobile(), false);
  const { touch, $, pressed, map, said, win, game } = all({ touch: true }); assert.ok(touch.isMobile()); assert.ok($('dRadio').children.includes(document.querySelector('.bottomright')));
  for (const a of DRAWER_ACTIONS) assert.ok($('dActs').innerHTML.includes(`data-k="${a.code}"`), a.code);
  fire($('dActs'), 'click', press('KeyJ')); assert.equal(pressed.at(-1), 'KeyJ'); fire($('dActs'), 'click', press('map')); assert.ok(map.mapOpen); fire($('dActs'), 'click', press('fullscreen')); assert.equal(said.at(-1), 'TOGGLE');
  fire($('tpause'), 'touchstart'); assert.equal(pressed.at(-1), 'Escape'); fire($('startButton'), 'click'); assert.equal(said.at(-1), 'FULL', 'fullscreen on PLAY');
  game.lastInput = 'pad'; fire(win, 'touchstart'); assert.equal(game.lastInput, 'touch', 'a touch brings the controls back');
});
test('touch: the stick runs at its rim, and the drawer opens from its handle', () => {
  const { touch, $, win, game } = all({ touch: true }), at = (x, y) => ({ changedTouches: [finger(1, x, y)], touches: [finger(1, x, y)] });
  fire($('stick'), 'touchstart', at(130, 100)); assert.equal(touch.touchRun, false); assert.ok(game.touchAxis.x > .2); fire(win, 'touchmove', at(199, 100)); assert.equal(touch.touchRun, true);
  fire(win, 'touchend', at(199, 100)); assert.equal(touch.touchRun, false); assert.equal(game.touchAxis.x, 0);
  fire($('drawerHandle'), 'touchstart', at(5, 100)); fire(win, 'touchend', at(5, 100)); assert.ok($('drawer').classList.contains('open')); fire($('drawerVeil'), 'touchstart'); assert.ok(!$('drawer').classList.contains('open'));
});
test('touch: the big map drags, pinches, and a held finger drops a pin', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { map } = all({ touch: true }), one = (x, y) => ({ touches: [finger(1, x, y)], changedTouches: [finger(1, x, y)] }), two = d => ({ touches: [finger(1, 100, 100), finger(2, 100 + d, 100)], changedTouches: [] });
  map.openBigMap(); const x0 = map.bm.x; fire(map.bmc, 'touchstart', one(100, 100)); fire(map.bmc, 'touchmove', one(60, 100)); assert.ok(map.bm.x > x0); t.mock.timers.tick(600); assert.equal(map.gps, null, 'a drag is not a hold'); fire(map.bmc, 'touchend', one(60, 100));
  const s0 = map.bm.s; fire(map.bmc, 'touchstart', two(50)); fire(map.bmc, 'touchmove', two(100)); assert.ok(Math.abs(map.bm.s / s0 - 2) < .01); fire(map.bmc, 'touchend');
  fire(map.bmc, 'touchstart', one(100, 100)); t.mock.timers.tick(600); assert.equal(map.gps.kind, 'pin'); fire(map.bmc, 'touchend', one(100, 100));
});
test('touch: on an iPhone, the home-screen tip and no fullscreen button', () => {
  const { $ } = all({ touch: true, fullscreen: false, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1' }); assert.ok(!$('dActs').innerHTML.includes('fullscreen')); assert.ok($('homeTipOk').on.click, 'GOT IT is wired');
});

// v23.2 (docs/CARTRIDGE-DESIGN.md): the same modules with no cartridge at all (every test above), and with a small one
test('with no cartridge the lights are on, there is nothing to do, and the map has no marks of a story', () => {
  const { hud, map, journal, game, $ } = all(); game.gridK = 0; for (let i = 0; i < 300; i++) hud.updateHUD(1 / 30); assert.ok(game.gridK > .99);
  assert.match($('objective').innerHTML, /FREE ROAM/); assert.deepEqual(journal.menuItems().map(i => i.label), ['GARAGE', 'QUICK']); map.openBigMap(); assert.doesNotMatch($('bmCats').innerHTML, /ANNEX/); assert.ok(!map.bm.pois.some(p => p.kind === 'relay'));
});
test('a cartridge: its words, marks, journal rows and buttons, each where the design says', () => {
  let ticks = 0, shown = false, pressed = null, E = null;
  const { hud, map, journal, game, said, $ } = all({ touch: true }, {
    update() { ticks++; }, first: s => s.odd ? 'FIRST' : null, line: () => 'LINE', here: () => ({ name: 'A BOX', sub: 'E · OPEN', whole: true }), place: () => E && { district: 'NOWHERE', town: 'AT ALL' }, closed: k => k === 'transit' ? 'No trains today.' : null,
    journal: () => [{ key: '!', label: 'A ROW', run: null }], markKinds: { box: { label: 'BOXES', icon: 'b', col: '#fff', shown: () => shown } }, marks: () => [{ kind: 'box', name: 'The box', x: 900, y: 900 }, { kind: 'relay', name: 'Go', x: 1500, y: 900 }],
    buttons: () => ({ key: 'x', html: '<i data-cbact="go">GO</i>' }), press: a => { pressed = a; }, space: { noMap: 'No.' }
  });
  hud.updateHUD(1 / 30); assert.equal(ticks, 1); assert.equal($('objective').innerHTML, 'LINE'); assert.equal($('vehName').textContent, 'A BOX'); assert.equal($('vehSub').textContent, 'E · OPEN'); assert.match($('tbtns').innerHTML, /GO/);
  fire($('tbtns'), 'touchstart', { target: { closest: () => ({ dataset: { cbact: 'go' } }) } }); assert.equal(pressed, 'go');
  game.status.odd = true; hud.updateHUD(1 / 30); assert.equal($('objective').innerHTML, 'FIRST'); game.status = { cash: 0, station: { name: 'X', to: [] } }; hud.updateHUD(1 / 30); assert.match($('objective').innerHTML, /NO POWER.*No trains today\./);
  assert.equal(journal.menuItems()[0].label, 'A ROW');
  map.openBigMap(); assert.doesNotMatch($('bmCats').innerHTML, /BOXES/); assert.ok(map.bm.pois.some(p => p.name === 'The box') && map.bm.pois.some(p => p.kind === 'relay')); map.closeBigMap(); shown = true; map.openBigMap(); assert.match($('bmCats').innerHTML, /BOXES/); map.closeBigMap();
  E = game.elsewhere = { vx: 0, vy: 0 }; hud.updateHUD(1 / 30); assert.equal($('townName').textContent, 'AT ALL'); map.openBigMap(); assert.equal(map.mapOpen, false); assert.equal(said.at(-1), 'No.');
});
