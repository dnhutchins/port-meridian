// Port Meridian — a phone's controls on the page (split from game.js in v22.12, docs/PANELS-DESIGN.md); what they are is touch.js.
import { KMH_PER_WORLD_SPEED } from '@port-meridian/shared/physics';
import { TOUCH_SETS, DRAWER_ACTIONS, touchContext, useCaption, RUN_AT, fullscreenPlan, deviceFacts, FULLSCREEN_ACTION } from './touch.js';
import { touchButtons } from './combat-ui.js';
import * as W from '@port-meridian/shared/world';
const { clamp } = W;

export function createTouchHud(game) {
const {
  isAir, canvas, $, store, esc, touchAxis, ISO, promptsChanged, applyLook, fsElement, enterFullscreen, toggleFullscreen, pressKey
} = game;
// ===========================================================================
// TOUCH (v21.35, touch.js and docs/MOBILE-DESIGN.md): on a phone the picture comes first. A slim status line, the
// radar, the buttons that apply now, and a drawer from the left edge holding the status card, the radio and the actions.
// The stick runs at its rim. With a controller in use the stick and buttons hide.
// ===========================================================================
let touchRun = false, touchSet = '', drawerOpen = false;
const isMobile = () => document.body.classList.contains('mobile');
function setDrawer(open) {
  drawerOpen = open; $('drawer').classList.toggle('open', open); $('drawer').style.transform = ''; $('drawerVeil').classList.toggle('on', open);
  if (open) { touchAxis.x = touchAxis.y = 0; }
}
// the buttons for what you are doing, rebuilt only when that changes; USE carries what it would do
function updateTouchHUD() {
  if (!isMobile()) return;
  if (game.cb.on) {   // (v22.0) a fight's buttons: the tools you carry, the actions, the view
    const P = game.cbMe(), V = game.cb.view, B = touchButtons(V && V.opts, P && P.tools), key = 'cb|' + B.map(b => b.act).join() + '|' + game.cb.tool + '|' + (V && V.mine);
    if (key !== touchSet) { touchSet = key; $('tbtns').innerHTML = B.map(b => `<button class="tbtn cb${b.tool === game.cb.tool ? ' live' : ''}" data-cbact="${b.act}">${b.label}</button>`).join(''); }
    game.setText('mSpeed', ''); return;
  }
  const v = game.currentVehicle, ctx = touchContext({ vehicleType: v && v.type, air: !!v && isAir(v.type), heli: !!v && v.type === 'heli', riding: game.riding, inside: !!(game.me && game.me.inside) });
  const cap = useCaption(game.textCache.get('vehSub'));
  const key = ctx + '|' + cap;
  if (key !== touchSet) {
    touchSet = key;
    $('tbtns').innerHTML = TOUCH_SETS[ctx].map(b => `<button class="tbtn${b.use ? ' tuse' : ''}${b.use && cap ? ' live' : ''}" data-k="${b.code}">${b.label}${b.use && cap ? `<small>${esc(cap)}</small>` : ''}</button>`).join('');
  }
  const kmh = v ? Math.round(Math.abs(v.speed || 0) * KMH_PER_WORLD_SPEED) : null;
  game.setText('mSpeed', kmh === null ? '' : `${kmh} KM/H`);
}
(function setupTouch() {
  const touchDevice = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  if (!touchDevice) return;
  document.body.classList.add('mobile');
  $('touch').classList.add('on');
  // the panels move into the drawer: their buttons and fields keep working where they are
  $('dNow').appendChild(document.querySelector('.brand')); $('dRadio').appendChild(document.querySelector('.bottomright'));
  // (v22.1) the browser's bars: gone on the PLAY tap where the browser allows it, a drawer button to come back after
  // leaving the app; on an iPhone in the browser, the start screen's tip to play from the home screen
  const fsp = fullscreenPlan(deviceFacts(window));
  const acts = fsp.button ? [FULLSCREEN_ACTION, ...DRAWER_ACTIONS] : DRAWER_ACTIONS;   // first: needed after every app switch, and above the fold in landscape
  $('dActs').innerHTML = acts.map(a => `<button class="dbtn" data-k="${a.code}">${a.label}</button>`).join('');
  if (fsp.onStart) $('startButton').addEventListener('click', () => { if (!fsElement()) enterFullscreen(true); });
  if (fsp.tip && !store.get('pm.hometip.v1', '')) { $('homeTip').classList.remove('hidden'); $('homeTipOk').addEventListener('click', () => { $('homeTip').classList.add('hidden'); store.set('pm.hometip.v1', '1'); }); }
  const act = code => {
    if (code === 'map') { setDrawer(false); game.openBigMap(); return; }
    if (code === 'fullscreen') { setDrawer(false); toggleFullscreen(); return; }
    setDrawer(false); pressKey(code); game.keys[code] = false;
  };
  for (const id of ['dActs']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) act(b.dataset.k); });
  // the handle: drag it out (or tap it); a swipe back or a tap on the veil shuts it
  const dr = $('drawer'), hd = $('drawerHandle'); let drag = null;
  const width = () => dr.querySelector('.drawerbody').getBoundingClientRect().width || 300;
  hd.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; drag = { id: t.identifier, x0: t.clientX, moved: false, from: drawerOpen, handle: true }; dr.classList.add('drag'); }, { passive: false });
  dr.addEventListener('touchstart', e => { if (!drawerOpen || drag || e.target.closest('button,input')) return; const t = e.changedTouches[0]; drag = { id: t.identifier, x0: t.clientX, moved: false, from: true }; dr.classList.add('drag'); }, { passive: true });
  addEventListener('touchmove', e => { if (!drag) return; for (const t of e.changedTouches) if (t.identifier === drag.id) {
    const dx = t.clientX - drag.x0, w = width(); if (Math.abs(dx) > 6) drag.moved = true;
    const x = clamp((drag.from ? 0 : -w) + dx, -w, 0); dr.style.transform = `translateX(${x}px)`; drag.x = x; } }, { passive: true });
  const dragEnd = e => { if (!drag) return; for (const t of e.changedTouches) if (t.identifier === drag.id) {
    dr.classList.remove('drag'); const w = width();
    if (!drag.moved) { if (drag.handle) setDrawer(!drag.from); } else setDrawer((drag.x ?? -w) > -w * .6);   // a tap on the handle toggles; a drag opens past 40%
    drag = null; } };
  addEventListener('touchend', dragEnd); addEventListener('touchcancel', dragEnd);
  hd.addEventListener('click', () => { if (!('ontouchstart' in window)) setDrawer(!drawerOpen); });   // a mouse on a touch-screen laptop
  $('drawerVeil').addEventListener('touchstart', e => { e.preventDefault(); setDrawer(false); }, { passive: false });
  $('drawerVeil').addEventListener('click', () => setDrawer(false));
  // the objective: one line; a tap shows it whole for a few seconds
  let objT = 0; $('objective').addEventListener('click', () => { $('objective').classList.add('full'); clearTimeout(objT); objT = setTimeout(() => $('objective').classList.remove('full'), 5000); });
  // a touch anywhere: the touch controls come back if a controller had hidden them
  addEventListener('touchstart', () => { if (game.lastInput !== 'touch') { game.lastInput = 'touch'; promptsChanged(); } }, { passive: true, capture: true });
  // the stick: at its rim you run
  const stick = $('stick'), knob = $('knob'); let stickId = null, lookId = null, lx = 0, ly = 0, pinch = null;
  const setStick = t => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2 - 12; let dx = (t.clientX - cx) / rad, dy = (t.clientY - cy) / rad; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    touchRun = m >= RUN_AT; stick.classList.toggle('run', touchRun);
    touchAxis.x = Math.abs(dx) < .12 ? 0 : dx; touchAxis.y = Math.abs(dy) < .12 ? 0 : dy; knob.style.transform = `translate(${dx * rad * .78}px,${dy * rad * .78}px)`; };
  stick.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; setStick(t); }, { passive: false });
  addEventListener('touchmove', e => {
    if (pinch && game.me && game.me.inside && !game.me.under) { const [a, b] = [...e.touches].filter(t => t.identifier === pinch.a || t.identifier === pinch.b); if (a && b) { const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); ISO.zoom = clamp(pinch.z * d / pinch.d, .6, 1.8); } return; }
    for (const t of e.changedTouches) { if (t.identifier === stickId) setStick(t); else if (t.identifier === lookId && game.gameStarted && !game.paused) { applyLook((t.clientX - lx) * 1.5, (t.clientY - ly) * 1.5); lx = t.clientX; ly = t.clientY; } } }, { passive: true });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === stickId) { stickId = null; touchAxis.x = touchAxis.y = 0; touchRun = false; stick.classList.remove('run'); knob.style.transform = ''; } if (t.identifier === lookId) lookId = null; if (pinch && (t.identifier === pinch.a || t.identifier === pinch.b)) pinch = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  canvas.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    if (game.me && game.me.inside && !game.me.under) { const cv = [...e.touches].filter(x => x.target === canvas); if (cv.length >= 2) { const [a, b] = cv; pinch = { a: a.identifier, b: b.identifier, d: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), z: ISO.zoom }; lookId = null; return; } }   // indoors: pinch to zoom
    if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } }, { passive: true });
  // the buttons: held while touched, whichever set is up (they are rebuilt as you get in and out)
  const held = new Map();
  $('tbtns').addEventListener('touchstart', e => { const b = e.target.closest('.tbtn'); if (!b) return; e.preventDefault(); if (b.dataset.cbact) { game.combatDo(b.dataset.cbact); touchSet = ''; return; } const code = b.dataset.k; b.classList.add('down'); for (const t of e.changedTouches) held.set(t.identifier, { code, b }); pressKey(code); }, { passive: false });
  const up = e => { for (const t of e.changedTouches) { const h = held.get(t.identifier); if (!h) continue; held.delete(t.identifier); h.b.classList.remove('down'); game.keys[h.code] = false; } };
  addEventListener('touchend', up); addEventListener('touchcancel', up);
  $('tpause').addEventListener('touchstart', e => { e.preventDefault(); pressKey('Escape'); }, { passive: false });
  // the big map: drag to pan, pinch to zoom, tap a place, hold for a pin
  let mt = null;
  game.bmc.addEventListener('touchstart', e => {
    e.preventDefault(); const r = game.bmc.getBoundingClientRect(), T = [...e.touches];
    if (T.length >= 2) { const [a, b] = T; mt = { pinch: true, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: game.bm.s, mx: (a.clientX + b.clientX) / 2 - r.left, my: (a.clientY + b.clientY) / 2 - r.top }; return; }
    const t = T[0]; mt = { x0: t.clientX, y0: t.clientY, bx: game.bm.x, by: game.bm.y, moved: false, t0: performance.now() };
    mt.hold = setTimeout(() => { if (mt && !mt.moved && !mt.pinch) { const p = game.bmToWorld(t.clientX - r.left, t.clientY - r.top), P = { kind: 'pin', name: 'Pin · ' + game.placeName(p.x, p.y), x: p.x, y: p.y }; game.bm.sel = P; game.setGps(P); game.renderBmSide(); mt.done = true; } }, 550);
  }, { passive: false });
  game.bmc.addEventListener('touchmove', e => {
    if (!mt) return; e.preventDefault(); const T = [...e.touches];
    if (mt.pinch && T.length >= 2) { const [a, b] = T, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); game.bmZoom(mt.s * d / Math.max(10, mt.d) / game.bm.s, mt.mx, mt.my); return; }
    if (mt.pinch) return;
    const t = T[0], dx = t.clientX - mt.x0, dy = t.clientY - mt.y0; if (Math.abs(dx) + Math.abs(dy) > 8) mt.moved = true;
    game.bm.x = mt.bx - dx / game.bm.s; game.bm.y = mt.by - dy / game.bm.s;
  }, { passive: false });
  game.bmc.addEventListener('touchend', e => {
    if (!mt) return; clearTimeout(mt.hold);
    if (!mt.pinch && !mt.moved && !mt.done) { const r = game.bmc.getBoundingClientRect(), t = e.changedTouches[0]; game.bm.sel = game.poiAtScreen(t.clientX - r.left, t.clientY - r.top); game.renderBmSide(); }
    if (!e.touches.length) mt = null;
  });
})();
return {
  isMobile, updateTouchHUD, get touchRun() { return touchRun; }, get touchSet() { return touchSet; }, set touchSet(v) { touchSet = v; }
};
}
