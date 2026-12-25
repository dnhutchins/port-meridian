// Lesson 6.3's panel, Teach (v24.12, docs/RECORDS-DESIGN.md): Gilbert's ten nights, four of which go into the machine, and a map of
// all the nights there could be: how warm across, how many at home upwards. After a try the map shows where it was right.
// Actions: { sel } to move to a night (10: the button), { sel, put: true } to put it in or take it out, or 'go'.
import { teachPuzzle, teachCheck, NIGHTS, ROOM, warmth, home, megawatts } from '../teach.js';
import { UP, DOWN, GO, hit } from '#kits/panel-common';

const ROW = i => ({ x: 12, y: 30 + i * 36, w: 226, h: 32 }), RUN = { x: 104, y: 404, w: 240, h: 34 }, MAP = { x: 268, y: 40, s: 160 };
export default {
  id: 'teach', title: 'THE SMALL MACHINE · TEN NIGHTS',
  hint: 'It has room for four nights, and it learns a rule from them. Then it is tried on nights it has never seen. Choose with the arrows and Space, or click a night, then TRY IT.',
  hold: 2600,
  open(m) { return { puzzle: teachPuzzle(m.seed), pick: [], sel: 0, tried: null }; },
  act(C, a, ctx) {
    C.fault = null;
    if (a === 'go') {
      C.sel = NIGHTS; if (C.pick.length < ROOM) { C.fault = `IT HAS ROOM FOR FOUR · ${C.pick.length} SO FAR`; ctx.sfx.beep(false); return; }
      C.tried = teachCheck(C.puzzle, C.pick); ctx.sfx.blip(); ctx.send(C.pick.slice()); return;
    }
    C.sel = a.sel; if (!a.put) { ctx.sfx.beep(false); return; }
    const i = C.pick.indexOf(a.sel);
    if (i >= 0) C.pick.splice(i, 1); else if (C.pick.length === ROOM) { C.fault = 'IT IS FULL · Take one out first.'; ctx.sfx.beep(false); return; } else C.pick.push(a.sel);
    C.pick.sort((x, y) => x - y); C.tried = null; ctx.sfx.beep(true);
  },
  key(C, code, ctx) {
    const s = C.sel;
    if (UP(code)) this.act(C, { sel: Math.max(0, s - 1) }, ctx); else if (DOWN(code)) this.act(C, { sel: Math.min(NIGHTS, s + 1) }, ctx);
    else if (GO(code)) this.act(C, s === NIGHTS ? 'go' : { sel: s, put: true }, ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(RUN, x, y)) { this.act(C, 'go', ctx); return; }
    for (let i = 0; i < NIGHTS; i++) if (hit(ROW(i), x, y)) { this.act(C, { sel: i, put: true }, ctx); return; }
  },
  feed(C) { return C.done ? 'RIGHT ABOUT NIGHTS IT HAS NEVER SEEN' : C.tried ? `RIGHT ON ${C.tried.near.filter(Boolean).length} OF ${C.tried.near.length} NIGHTS IT HASN'T SEEN` : `${C.pick.length} OF ${ROOM} NIGHTS IN IT`; },
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, on = i => C.pick.includes(i), font = (w, n) => { g.font = `${w} ${n}px ui-monospace, monospace`; };
  g.textBaseline = 'middle'; font(600, 11); g.fillStyle = '#7f8db8';
  g.textAlign = 'left'; g.fillText('WARMTH', 44, 16); g.fillText('AT HOME', 104, 16); g.textAlign = 'right'; g.fillText('DREW', 230, 16);
  for (let i = 0; i < NIGHTS; i++) {
    const B = ROW(i), t = P.nights[i], y = B.y + B.h / 2 + 1, sel = C.sel === i;
    g.fillStyle = on(i) ? '#0c1f22' : '#10142a'; g.strokeStyle = sel ? '#ff2bd6' : on(i) ? '#19f3ff' : '#38406e'; g.lineWidth = sel ? 2.5 : 1.5; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill(); g.stroke();
    g.textAlign = 'left'; font(700, 12); g.fillStyle = on(i) ? '#19f3ff' : '#7f8db8'; g.fillText(String(i + 1), B.x + 10, y);
    font(500, 13); g.fillStyle = '#e6fdff'; g.fillText(`${warmth(t.c)}°`, B.x + 34, y); g.fillText(`${home(t.h)}%`, B.x + 96, y); g.textAlign = 'right'; g.fillStyle = '#ffd36b'; g.fillText(`${megawatts(t.y)} MW`, B.x + B.w - 10, y);
  }
  // the map: every night there could be; where it was right after a try (a filled square) and where it wasn't (a cross)
  const X = c => MAP.x + 10 + c * (MAP.s - 20) / 8, Y = h => MAP.y + MAP.s - 10 - h * (MAP.s - 20) / 8;
  g.fillStyle = '#0b0f1f'; g.strokeStyle = '#38406e'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(MAP.x, MAP.y, MAP.s, MAP.s, 6); g.fill(); g.stroke();
  if (C.tried) P.unseen.forEach((t, k) => { const x = X(t.c), y = Y(t.h); if (C.tried.near[k]) { g.fillStyle = '#1f7a55'; g.fillRect(x - 6, y - 6, 12, 12); } else { g.strokeStyle = '#ff6a6a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); } });
  P.nights.forEach((t, i) => { const x = X(t.c), y = Y(t.h); g.beginPath(); g.arc(x, y, C.sel === i ? 6 : 4, 0, 7); g.fillStyle = on(i) ? '#19f3ff' : '#8a93bd'; g.fill(); if (C.sel === i) { g.strokeStyle = '#ff2bd6'; g.lineWidth = 2; g.stroke(); } });
  font(600, 11); g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText('MORE AT HOME ↑', MAP.x, MAP.y - 12); g.textAlign = 'right'; g.fillText('WARMER →', MAP.x + MAP.s, MAP.y + MAP.s + 13);
  g.textAlign = 'left'; const L = C.tried ? ['■ right about it', '× wrong about it', '', 'It was tried on', `${P.unseen.length} nights it`, 'hasn\'t seen.'] : ['● it learns from it', '● left out', '', 'Where it has seen', 'nothing, it guesses.'];
  L.forEach((t, k) => { g.fillStyle = C.tried ? k === 0 ? '#39ff9c' : k === 1 ? '#ff6a6a' : '#9fb2c8' : k === 0 ? '#19f3ff' : '#9fb2c8'; font(500, 12); g.fillText(t, MAP.x, MAP.y + MAP.s + 42 + k * 19); });
  g.fillStyle = C.pick.length === ROOM && !C.awaiting ? '#ff2bd6' : '#4a3d78'; g.beginPath(); g.roundRect(RUN.x, RUN.y, RUN.w, RUN.h, 6); g.fill(); if (C.sel === NIGHTS) { g.strokeStyle = '#e6fdff'; g.lineWidth = 2; g.stroke(); }
  g.textAlign = 'center'; font(700, 15); g.fillStyle = '#04050c'; g.fillText('TRY IT', RUN.x + RUN.w / 2, RUN.y + RUN.h / 2 + 1);
}
