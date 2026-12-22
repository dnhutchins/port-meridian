// Lesson 4's panel, Induction (v22.2): set each winding's tap with the core open, then close it; the primary is live and
// never touched. `sel`: 0 the core, 1 to 3 the windings. Actions: 'core', 'primary' (touching the live side), [winding, ±1].
import { inductionPuzzle, windingVolts, TAPS } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, UP, DOWN, GO, hit, clamp } from './common.js';

const IND = { prim: { x: 24, y: 14, w: 400, h: 62 }, core: { x: 144, y: 92, w: 160, h: 34 }, rowY: i => 168 + i * 86, left: 196, right: 300 };   // the layout, shared by the drawing and the pointer
function flash(C, why, ctx) { C.flash = ctx.now(); C.fault = why; C.core = 0; C.taps = C.puzzle.start.slice(); ctx.sfx.smash(.7); ctx.redraw(260); }
export default {
  id: 'induction', title: 'PLANT TRANSFORMER · TAP CHANGER',
  hint: 'Set each winding\'s tap (◀ ▶) to the turns its load needs: a winding\'s volts = the primary\'s volts per turn × its turns. Change taps only with the core open, then close it. Never touch the primary.',
  open: m => { const puzzle = inductionPuzzle(m.seed, m.id); return { puzzle, taps: puzzle.start.slice(), core: 0, sel: 1 }; },
  act(C, i, ctx) {
    const P = C.puzzle; C.fault = null;
    if (i === 'primary') return flash(C, 'ARC FLASH · The primary is live. You never touch it. The panel is reset.', ctx);
    if (i === 'core') { C.core = C.core ? 0 : 1; ctx.sfx.knock(.8, C.core ? 1.2 : .8); }
    else { const [w, d] = i; if (C.core) return flash(C, 'ARC FLASH · A tap changed under load. Open the core first. The panel is reset.', ctx); C.taps[w] = clamp(C.taps[w] + d, 0, TAPS.length - 1); ctx.sfx.blip(); }
    if (C.core && C.taps.every((t, k) => windingVolts(P, t, 1) === P.loads[k].volts)) ctx.send([...C.taps, 1]);
  },
  key(C, code, ctx) {
    if (UP(code)) C.sel = Math.max(0, C.sel - 1); else if (DOWN(code)) C.sel = Math.min(3, C.sel + 1);
    else if ((LEFT(code) || RIGHT(code)) && C.sel > 0) this.act(C, [C.sel - 1, LEFT(code) ? -1 : 1], ctx);
    else if (GO(code) && C.sel === 0) this.act(C, 'core', ctx);
  },
  tap(C, x, y, ctx) {
    const I = IND, mid = (I.left + I.right) / 2;
    if (hit(I.prim, x, y)) { this.act(C, 'primary', ctx); return; }
    if (hit(I.core, x, y)) { C.sel = 0; this.act(C, 'core', ctx); return; }
    for (let i = 0; i < 3; i++) {
      if (Math.abs(y - I.rowY(i)) > 20) continue;
      C.sel = i + 1;
      if (x < mid && x > I.left - 26) this.act(C, [i, -1], ctx); else if (x >= mid && x < I.right + 26) this.act(C, [i, 1], ctx);
      return;
    }
  },
  feed: C => C.done ? 'TAPS SET · EVERY WINDING ON ITS VOLTAGE' : C.core ? 'CORE CLOSED · CHECK THE METERS' : 'CORE OPEN · SET THE TAPS',
  draw
};
function draw(g, cv, C, ctx) {
  const P = C.puzzle, I = IND;
  // the primary: live, hazard-striped, touch it and it flashes
  g.save(); g.beginPath(); g.rect(I.prim.x, I.prim.y, I.prim.w, I.prim.h); g.clip();
  for (let x = -60; x < 460; x += 22) { g.fillStyle = (x / 22) % 2 ? '#2a0c22' : '#3d1030'; g.beginPath(); g.moveTo(x, I.prim.y + I.prim.h); g.lineTo(x + 22, I.prim.y + I.prim.h); g.lineTo(x + 44, I.prim.y); g.lineTo(x + 22, I.prim.y); g.fill(); }
  g.restore(); g.strokeStyle = '#ff2bd6'; g.lineWidth = 2; g.strokeRect(I.prim.x, I.prim.y, I.prim.w, I.prim.h);
  g.fillStyle = '#ff9be8'; g.fillText(`PRIMARY · LIVE · ${P.v1} V · ${P.n1} TURNS`, 224, I.prim.y + 22); g.fillStyle = '#c47ab4'; g.font = '600 12px ui-monospace, monospace'; g.fillText('DO NOT TOUCH', 224, I.prim.y + 44); g.font = '600 15px ui-monospace, monospace';
  // the core
  const cs = C.sel === 0; g.fillStyle = C.core ? '#19f3ff' : '#0d1020'; g.strokeStyle = cs ? '#ff2bd6' : '#19f3ff'; g.lineWidth = cs ? 3 : 1.5;
  g.beginPath(); g.roundRect(I.core.x, I.core.y, I.core.w, I.core.h, 6); g.fill(); g.stroke();
  g.fillStyle = C.core ? '#04050c' : '#e6fdff'; g.fillText(C.core ? 'CORE · CLOSED' : 'CORE · OPEN', I.core.x + I.core.w / 2, I.core.y + I.core.h / 2 + 1);
  // the windings
  P.loads.forEach((L, i) => {
    const y = I.rowY(i), sel = C.sel === i + 1, v = windingVolts(P, C.taps[i], C.core), good = C.core && v === L.volts;
    g.textAlign = 'left'; g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#e6fdff'; g.fillText(L.name, 12, y - 10); g.fillStyle = '#7f8db8'; g.fillText(`NEEDS ${L.volts} V`, 12, y + 10);
    g.textAlign = 'center'; g.font = '600 15px ui-monospace, monospace';
    g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020';
    g.beginPath(); g.roundRect(I.left - 24, y - 20, I.right - I.left + 48, 40, 6); g.fill(); g.stroke();
    g.fillStyle = C.core ? '#4a5a80' : '#19f3ff'; g.fillText('◀', I.left - 8, y + 1); g.fillText('▶', I.right + 8, y + 1);
    g.fillStyle = '#e6fdff'; g.fillText(`${TAPS[C.taps[i]]} TURNS`, (I.left + I.right) / 2, y + 1);
    g.fillStyle = good ? '#39ff9c' : C.core ? '#ffb23e' : '#4a5a80'; g.fillText(C.core ? `${Math.round(v)} V` : '— V', 392, y + 1);
  });
  if (C.flash && ctx.now() - C.flash < .24) { g.fillStyle = 'rgba(255,240,255,.85)'; g.fillRect(0, 0, cv.width, cv.height); }
}
