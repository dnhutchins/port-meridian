// The consoles' host (v22.12, docs/PANELS-DESIGN.md): what every panel has in common, once. A terminal inside a building
// (or a street cabinet) opens a challenge here; the answer goes to the sim, which alone decides whether it is right.
//
// A panel (index.js lists them) is a plain object:
//   id, title, hint      the head and the line under it
//   open(msg) → state    its own fields; the host adds { id, sel: 0, awaiting, done, fault }
//   act(C, action, ctx)  one action, from any input
//   key(C, code, ctx)    keys, and the pad's D-pad and A (arrows and Space) → act
//   tap(C, x, y, ctx)    canvas pixels → act
//   draw(g, cv, C, ctx)  on a cleared canvas; the host draws after every input
//   feed(C, ctx)         the line below, solved or not ('VERIFYING…' and a fault are the host's)
//   type(C, event, ctx)  optional: takes the keyboard before the game does (the terminal)
//   result(C, msg, ctx)  optional: what a verdict changes;  live(C): optional: the line lit before the verdict
//   hold                 optional: ms it stays open once solved
// ctx: { send(answer), sfx, redraw(afterMs), close(), now() in seconds, pad() is a pad in use }. A panel reaches nothing else.
import { mount } from './mount.js';
import { PAGE } from './panel-page.js';

export function createPanels({ list, overlay, title, hint, canvas, line, sfx, send, pad, opened }) {
  let C = null, panel = null;
  const locked = () => !C || C.awaiting || C.done;
  const later = (f, ms) => { const C0 = C; setTimeout(() => { if (C === C0) f(); }, ms); };   // (never on a panel opened since)
  const ctx = {
    sfx, pad, close, now: () => performance.now() / 1000, redraw: ms => later(draw, ms),
    send(answer) { C.awaiting = true; send({ t: 'console', id: C.id, rot: answer }); }
  };
  function open(m) {
    if (C || !Object.hasOwn(list, m.id)) return;
    panel = list[m.id]; C = { id: m.id, sel: 0, awaiting: false, done: false, fault: null, ...panel.open(m) };
    title.textContent = panel.title; hint.textContent = panel.hint; overlay.setAttribute('aria-label', panel.title);
    overlay.classList.remove('hidden'); opened(); draw();
  }
  function close() { C = panel = null; overlay.classList.add('hidden'); }
  function input(f) { if (!locked()) f(); draw(); }
  function draw() {
    if (!C) return;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#04050c'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.font = '600 15px ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    panel.draw(g, canvas, C, ctx);
    line.classList.toggle('live', C.done || !!(panel.live && panel.live(C)));
    line.textContent = C.done ? panel.feed(C, ctx) : C.awaiting ? 'VERIFYING…' : C.fault || panel.feed(C, ctx);
  }
  return {
    open, close, draw,
    get C() { return C; },   // the open panel's state, or null
    get typing() { return !!(panel && panel.type); },
    key(code) { if (code === 'Escape' || code === 'KeyE') close(); else input(() => panel.key(C, code, ctx)); },
    type(e) { if (e.key === 'Escape') close(); else input(() => panel.type(C, e, ctx)); },
    tap(x, y) { input(() => panel.tap(C, x, y, ctx)); },   // in canvas pixels
    result(m) {
      if (!C) return;
      C.awaiting = false;
      if (m.ok) { C.done = true; C.trip = m.trip || null; later(close, panel.hold || 1100); } else C.fault = m.text || 'SIGNAL OPEN';
      if (panel.result) panel.result(C, m, ctx);
      draw();
    }
  };
}

// the host on the game's page: its frame, the mouse and touch on its canvas, its close button. list: the panels, by id
export function createPanelsOnPage(game, list) {
  mount('panels', PAGE);
  const { $ } = game, cv = $('consoleCanvas'), panels = createPanels({
    list, overlay: $('consoleOverlay'), title: $('consoleOverlay').querySelector('.consolehead b'), hint: $('consoleSub'), canvas: cv, line: $('consoleFeed'),
    sfx: game.sfx, send: game.sendAction, pad: () => game.lastInput === 'pad',
    opened() { game.keys = Object.create(null); game.dragging = false; if (document.pointerLockElement) document.exitPointerLock?.(); }
  });
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); panels.tap((e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height); });
  $('consoleClose').addEventListener('click', () => panels.close());
  return panels;
}
