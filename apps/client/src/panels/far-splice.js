// Lesson 2.3, Far end (v22.7): the same tray from the far side, then the patch: the far receiver onto the strand the near
// transmitter lights, and the link up. `stage`: 'tray' or 'patch'. The patch's actions: 'rx' (the other strand), 'link', 'tray' (back).
import { farSplicePuzzle, FIBER_COLOURS } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, UP, DOWN, GO, hit, dbm } from './common.js';
import { trayState, trayAct, trayKey, trayTap, trayDraw, trayFeed, trayAnswer } from './splice-tray.js';

const FPATCH = { rxY: 214, link: { x: 124, y: 380, w: 200, h: 46 } };
export default {
  id: 'far-splice', title: 'FAR EXCHANGE · THE FAR END',
  hint: 'Splice the cable from Port Meridian to the far pigtails: every strand to its own colour (find it in the far tube by place), lined up under 0.07 dB. Then put the far receiver (RX) on the strand your transmitter in Port Meridian lights, and bring the link up.',
  hold: 3600,   // the meter and the second carrier stay up a while
  open: m => ({ ...trayState(farSplicePuzzle(m.seed)), stage: 'tray', rx: 0 }),
  act(C, i, ctx) {
    if (C.stage === 'tray') { trayAct(C, i, ctx, () => { C.stage = 'patch'; ctx.sfx.blip(); }); return; }
    C.fault = null;
    if (i === 'tray') { C.stage = 'tray'; C.mode = 'rows'; ctx.sfx.blip(); }
    else if (i === 'rx') { C.rx = 1 - C.rx; ctx.sfx.beep(false); }
    else if (i === 'link') { ctx.sfx.blip(); ctx.send([...trayAnswer(C), C.rx]); }
  },
  key(C, code, ctx) {
    if (C.stage === 'tray') { trayKey(C, code, i => this.act(C, i, ctx)); return; }
    if (LEFT(code) || RIGHT(code) || UP(code) || DOWN(code)) this.act(C, 'rx', ctx);
    else if (GO(code)) this.act(C, 'link', ctx); else if (code === 'Backspace') this.act(C, 'tray', ctx);
  },
  tap(C, x, y, ctx) {
    if (C.stage === 'tray') { trayTap(C, x, y, i => this.act(C, i, ctx)); return; }
    if (hit(FPATCH.link, x, y)) this.act(C, 'link', ctx);
    else if (Math.abs(y - FPATCH.rxY) < 22 && x > 20 && x < 428) this.act(C, 'rx', ctx);
    else if (y < 30) this.act(C, 'tray', ctx);
  },
  result(C, m, ctx) { if (m.ok) for (let t = 250; t < this.hold; t += 250) ctx.redraw(t); },   // the second carrier blinks
  feed: C => C.done ? 'LINK UP · AND A SECOND CARRIER' : C.stage === 'patch' ? 'FAR RX ON THE STRAND YOUR TRANSMITTER LIGHTS · THEN LINK UP' : trayFeed(C),
  draw(g, cv, C, ctx) { (C.stage === 'tray' ? trayDraw : drawPatch)(g, cv, C, ctx); }
};
// the near TX strand (2.2's answer), the far transceiver's RX and TX, the light meter
function drawPatch(g, cv, C, ctx) {
  const P = C.puzzle, I = FPATCH, col = k => FIBER_COLOURS[k];
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#39ff9c'; g.fillText('SIX STRANDS SPLICED UNDER 0.07 dB · BACKSPACE: THE TRAY', 224, 18);
  // Port Meridian on the left, the far transceiver on the right, the working pair between
  const box = (x, y, w, h, t, c) => { g.fillStyle = '#0d1020'; g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); g.stroke(); g.fillStyle = c; g.fillText(t, x + w / 2, y + 14); };
  box(14, 44, 120, 110, 'PORT MERIDIAN', '#7f8db8'); box(314, 44, 120, 110, 'FAR TRANSCEIVER', '#19f3ff');
  g.font = '600 12px ui-monospace, monospace';
  const near = [P.nearTx, 1 - P.nearTx], rxOn = C.rx, line = (y, k) => { g.strokeStyle = col(k)[1]; g.lineWidth = 5; g.beginPath(); g.moveTo(134, y); g.lineTo(314, y); g.stroke(); };
  line(84, 0); line(124, 1); g.fillStyle = '#9fb2c8'; g.fillText('BLUE', 224, 74); g.fillText('ORANGE', 224, 114);
  g.textAlign = 'left'; g.fillStyle = '#e6fdff';
  g.fillText(near[0] === 0 ? 'TX →' : 'RX ←', 26, 84 + 1); g.fillText(near[0] === 1 ? 'TX →' : 'RX ←', 26, 124 + 1);
  g.textAlign = 'right'; g.fillStyle = '#19f3ff'; g.fillText(rxOn === 0 ? '→ RX' : 'TX ←', 422, 84 + 1); g.fillText(rxOn === 1 ? '→ RX' : 'TX ←', 422, 124 + 1); g.textAlign = 'center';
  g.fillStyle = '#7f8db8'; g.font = '600 11px ui-monospace, monospace'; g.fillText(`IN PORT MERIDIAN, TX IS ON ${col(P.nearTx)[0]} (LESSON 2.2)`, 224, 172);
  // the choice
  const y = I.rxY, sel = !C.done; g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020'; g.beginPath(); g.roundRect(26, y - 20, 396, 40, 6); g.fill(); g.stroke();
  g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#19f3ff'; g.fillText('◀', 44, y + 1); g.fillText('▶', 404, y + 1); g.fillStyle = '#e6fdff'; g.fillText(`FAR RX ON ${col(C.rx)[0]} · FAR TX ON ${col(1 - C.rx)[0]}`, 224, y + 1);
  // the meter: nothing until the link is up; then what arrives, and a second carrier on the lit pair
  box(26, 252, 396, 104, 'LIGHT METER · FAR RX', '#8ab4ff');
  g.font = '700 22px ui-monospace, monospace';
  if (C.done) {
    g.fillStyle = '#39ff9c'; g.fillText(`${dbm(P.arrive)}  LINK UP`, 224, 292);
    g.font = '600 12px ui-monospace, monospace'; g.fillStyle = (ctx.now() % 1) < .6 ? '#ff6a8a' : '#7a3346'; g.fillText(`2ND CARRIER ${dbm(P.second)} · THE LIT PAIR · NOT OURS`, 224, 326);
  } else { g.fillStyle = '#4a5a80'; g.fillText('— NO LIGHT —', 224, 300); }
  const B = I.link; g.fillStyle = C.awaiting || C.done ? '#2a3350' : '#19f3ff'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 8); g.fill();
  g.fillStyle = '#04050c'; g.font = '700 15px ui-monospace, monospace'; g.fillText('LINK UP', B.x + B.w / 2, B.y + B.h / 2 + 1);
}
