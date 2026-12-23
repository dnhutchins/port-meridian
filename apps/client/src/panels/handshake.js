// Lesson 4.1's panel, Handshake (v22.18, docs/DECK-DESIGN.md): one machine of the city's old range. What each port says to a
// knock, who the machine talks to, and the third packet of the handshake, made by hand.
// Actions: ['port', i], ['knock'], ['dial', 0|1], ['turn', ±1], ['send'], ['back'].
import { handshakePuzzle, handNumbers, HAND_PORTS } from '@port-meridian/shared/underlay';
import { UP, DOWN, LEFT, RIGHT, GO, hit } from './common.js';

const UI = { row: i => 112 + i * 26, seq: { x: 150, y: 330, w: 130, h: 30 }, ack: { x: 300, y: 330, w: 130, h: 30 }, back: { x: 14, y: 396, w: 110, h: 36 }, go: { x: 288, y: 396, w: 146, h: 36 } };
const CYAN = '#58d6e8', AMBER = '#ffb23e', DIM = '#7f8db8', RED = '#ff6a8a', LIT = '#e6fdff';
const REPLY = { ack: ['SYN-ACK', 'it answers', CYAN], rst: ['RST', 'it refuses', RED], none: ['· · ·', 'silence', DIM] };
const SAID = { rst: 'REFUSED · Nothing listens at that port.', none: 'NO ANSWER · Something drops the knock.' };
export default {
  id: 'handshake', title: 'THE UNDERLAY · OLD MACHINE',
  hint: 'Every port was knocked on once. The way through answers, and also talks to the corporation\'s range (172.…). Knock on an open port, then answer the machine: your next number, and its number plus one.',
  open(m) { const puzzle = handshakePuzzle(m.seed), at = puzzle.hosts[m.key] ? m.key : puzzle.right; return { puzzle, at, port: 0, up: false, dial: 0, pick: [0, 0] }; },
  act(C, [k, i], ctx) {
    const h = C.puzzle.hosts[C.at];
    if (k === 'port' && !C.up) { C.port = i; C.fault = null; ctx.sfx.blip(); }
    else if (k === 'knock' && !C.up) { const s = h.ports[C.port]; if (s === 'ack') { C.up = true; C.dial = 0; C.fault = null; ctx.sfx.beep(true); } else { C.fault = SAID[s]; ctx.sfx.beep(false); } }
    else if (k === 'dial' && C.up) { C.dial = i; ctx.sfx.blip(); }
    else if (k === 'turn' && C.up) { C.pick[C.dial] = (C.pick[C.dial] + i + 4) % 4; C.fault = null; ctx.sfx.blip(); }
    else if (k === 'send' && C.up) { ctx.sfx.blip(); ctx.send([C.at, C.port, C.pick[0], C.pick[1]]); }
    else if (k === 'back' && C.up) { C.up = false; C.fault = null; ctx.sfx.blip(); }
  },
  key(C, code, ctx) {   // the ports: ↑ ↓, knock. The packet: ← → turn a number, ↓ the next one, ↑ the one before (and from the first, back to the ports), send
    const n = HAND_PORTS.length;
    if (!C.up) { if (UP(code)) this.act(C, ['port', (C.port + n - 1) % n], ctx); else if (DOWN(code)) this.act(C, ['port', (C.port + 1) % n], ctx); else if (GO(code)) this.act(C, ['knock'], ctx); return; }
    if (LEFT(code)) this.act(C, ['turn', -1], ctx); else if (RIGHT(code)) this.act(C, ['turn', 1], ctx);
    else if (DOWN(code)) this.act(C, ['dial', 1], ctx); else if (UP(code)) this.act(C, C.dial ? ['dial', 0] : ['back'], ctx); else if (GO(code)) this.act(C, ['send'], ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(UI.go, x, y)) { this.act(C, C.up ? ['send'] : ['knock'], ctx); return; }
    if (hit(UI.back, x, y)) { this.act(C, ['back'], ctx); return; }
    for (const [d, B] of [[0, UI.seq], [1, UI.ack]]) if (C.up && hit(B, x, y)) { this.act(C, ['dial', d], ctx); this.act(C, ['turn', x < B.x + B.w / 2 ? -1 : 1], ctx); return; }
    for (let i = 0; i < HAND_PORTS.length; i++) if (Math.abs(y - UI.row(i)) < 13) { this.act(C, ['port', i], ctx); return; }
  },
  feed: C => C.done ? 'CONNECTED · THE WAY THROUGH IS OPEN' : C.up ? '← → TURN A NUMBER · ↑ ↓ WHICH ONE · ENTER SENDS' : '↑ ↓ A PORT · ENTER KNOCKS',
  hold: 1800, draw
};
function draw(g, cv, C) {
  const P = C.puzzle, h = P.hosts[C.at], N = handNumbers(P, C.at), y0 = P.ys[C.at];
  const f = (px, w = 600) => { g.font = `${w} ${px}px ui-monospace, monospace`; }, t = (s, x, y, c, a = 'left') => { g.textAlign = a; g.fillStyle = c; g.fillText(s, x, y); };
  f(17, 700); t(h.name, 14, 22, LIT); f(14); t(h.addr, 434, 22, CYAN, 'right');
  f(12); t('HEARD TALKING TO', 14, 50, DIM); h.peers.forEach((p, i) => t(p, 160 + i * 140, 50, p.startsWith('172.') ? RED : CYAN));
  g.strokeStyle = '#1d2c40'; g.lineWidth = 1; g.beginPath(); g.moveTo(14, 68); g.lineTo(434, 68); g.stroke();
  f(11); t('PORT', 20, 86, DIM); t('SERVICE', 80, 86, DIM); t('A KNOCK GETS', 232, 86, DIM);
  HAND_PORTS.forEach(([n, what], i) => {
    const y = UI.row(i), [r, w, c] = REPLY[h.ports[i]], on = C.port === i;
    if (on) { g.fillStyle = C.up ? '#10263a' : '#1a2438'; g.fillRect(12, y - 12, 424, 24); g.strokeStyle = C.up ? CYAN : AMBER; g.strokeRect(12.5, y - 11.5, 423, 23); }
    f(14); t(String(n), 20, y + 1, LIT); t(what, 80, y + 1, on ? LIT : DIM); t(r, 232, y + 1, c); f(12); t(w, 320, y + 1, DIM);
  });
  // the three packets
  const line = (y, left, from, to, col) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(from, y); g.lineTo(to, y); const s = to > from ? -1 : 1; g.moveTo(to + s * 7, y - 4); g.lineTo(to, y); g.lineTo(to + s * 7, y + 4); g.stroke(); f(12, 700); t(left, 14, y, col); };
  const cell = (x, y, k, v, c) => { f(11); t(k, x, y - 9, DIM); f(15, 700); t(v, x, y + 7, c); };
  if (!C.up) { f(12); t(h.ports[C.port] === 'ack' ? 'IT ANSWERS HERE. KNOCK TO START A CONNECTION.' : 'A PORT THAT ANSWERS STARTS A CONNECTION.', 224, 290, DIM, 'center'); }
  else {
    line(262, 'YOU · SYN', 104, 142, AMBER); cell(150, 262, 'NUMBER', String(P.x), AMBER);
    line(300, 'IT · SYN-ACK', 142, 118, CYAN); cell(150, 300, 'NUMBER', String(y0), CYAN); cell(300, 300, 'ACKNOWLEDGES', String(P.x + 1), AMBER);
    f(12, 700); t('YOU · ACK', 14, 346, LIT);
    for (const [d, B, k] of [[0, UI.seq, 'NUMBER'], [1, UI.ack, 'ACKNOWLEDGES']]) {
      const on = C.dial === d; g.fillStyle = on ? '#2a2110' : '#10182a'; g.strokeStyle = on ? AMBER : '#2b3a55'; g.lineWidth = on ? 2 : 1; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.stroke();
      f(15, 700); t('‹', B.x + 8, B.y + 16, on ? AMBER : DIM); t('›', B.x + B.w - 8, B.y + 16, on ? AMBER : DIM, 'right'); t(String(N[C.pick[d]]), B.x + B.w / 2, B.y + 16, LIT, 'center'); f(11); t(k, B.x + B.w / 2, B.y + 42, DIM, 'center');
    }
    g.fillStyle = '#1a2438'; g.beginPath(); g.roundRect(UI.back.x, UI.back.y, UI.back.w, UI.back.h, 6); g.fill(); f(14, 700); t('PORTS', UI.back.x + UI.back.w / 2, UI.back.y + 19, DIM, 'center');
  }
  const B = UI.go; g.fillStyle = C.awaiting ? '#4a5a80' : C.up ? CYAN : AMBER; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill(); f(15, 700); t(C.up ? 'SEND' : 'KNOCK', B.x + B.w / 2, B.y + 19, '#04050c', 'center');
}
