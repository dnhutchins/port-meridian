// Port Meridian — the Underlay (v22.18, docs/DECK-DESIGN.md): the space inside the network, where chapter 4 is played.
//
// Mats of woven strands hang in the dark (a site each), bundles of strands join them, and machines stand on them as
// stacks of plates. It has its own coordinates, like an inside; nothing of the world is in it. Pure and seeded: the same
// seed gives the same space, and where the watchers are follows from the time you have been under alone.
//
// An underlay: { spawn: {x,y,z,a}, up: {x,y,z}, mats: [{ id, x, y, w, h, z, own, name }] (x, y the middle),
//   links: [{ id, a, b, ax, ay, az, bx, by, bz, len, sag, own, open }], stacks: [{ id, mat, x, y, z, w, d, n, lit, own,
//   name, text | host }], watchers: [{ mat, x0, y0, x1, y1, z, t0 }] }
import { clamp, angleWrap } from '#engine/world';
import { FOOT_WALK, FOOT_RUN, turnToward } from '#engine/physics';
import { addressPuzzle, dotted, routePuzzle, ip, ipText } from './systems.js';

export function rngOf(seed, tag) {
  let h = 2166136261; const s = `${String(seed ?? '').toLowerCase()}|${tag}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let st = h >>> 0 || 0x9e3779b9;
  return () => { st ^= st << 13; st ^= st >>> 17; st ^= st << 5; return (st >>> 0) / 4294967296; };
}

// ---- lesson 4.1, Handshake: which old machine is a way through, and opening a connection to it by hand
// Six machines in the city's old range. Each port was knocked on once: 'ack' it answered (open), 'rst' it refused
// (closed: nothing listens), 'none' silence (filtered: something drops the knock). `peers` are the addresses it was
// heard talking to. One machine both talks to the corporation's range and has a port that answers.
export const HAND_PORTS = [[21, 'files'], [22, 'remote login'], [80, 'web'], [123, 'time'], [161, 'meters']];
const HOST_NAMES = ['PAYROLL', 'TRAFFIC LIGHTS', 'LIBRARY', 'WATER METERS', 'ARCHIVE', 'DOOR LOG', 'BUS TIMES', 'PARKING'];
export const HAND_N = 6;
export function handshakePuzzle(seed) {
  const r = rngOf(seed, 'handshake|v1'), int = (a, b) => a + Math.floor(r() * (b - a + 1)), A = addressPuzzle(seed), corp = routePuzzle(seed).src;
  const mix = L => { const o = L.slice(); for (let i = o.length - 1; i > 0; i--) { const j = int(0, i); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const offs = mix(Array.from({ length: 28 }, (_, i) => A.reserved.start + 2 + i)), names = mix(HOST_NAMES), other = () => dotted(A, A.reserved.start + int(2, 29));
  const corpPeer = () => ipText(ip(172, (corp >>> 16) & 255, int(16, 239), int(10, 250)));
  const ports = open => HAND_PORTS.map((_, i) => open.includes(i) ? 'ack' : r() < .5 ? 'rst' : 'none'), some = n => mix([0, 1, 2, 3, 4]).slice(0, n);
  // the way through; one that talks to them but drops every knock; one that talks to them and has nothing listening; three of the city's only
  const kinds = mix(['door', 'mute', 'shut', 'city', 'city', 'city']);
  const hosts = kinds.map((kind, i) => {
    const both = kind !== 'city', addr = dotted(A, offs[i]), city = () => { let p; do p = other(); while (p === addr); return p; };
    const p = kind === 'mute' ? HAND_PORTS.map(() => 'none') : kind === 'shut' ? HAND_PORTS.map(() => 'rst') : ports(some(kind === 'door' ? 1 : int(1, 2)));
    const c1 = city(); let c2 = city(); while (c2 === c1) c2 = city();
    return { name: names[i], addr, both, ports: p, peers: mix(both ? [c1, corpPeer()] : [c1, c2]) };
  });
  const right = kinds.indexOf('door');
  // the numbers of the handshake: ours, and each machine's own
  return { hosts, right, port: hosts[right].ports.indexOf('ack'), x: int(1000, 8999), ys: hosts.map(() => int(1000, 8999)) };
}
// what the third packet may carry, in the order the panel offers it (y: the machine's number)
export const handNumbers = (P, m) => { const x = P.x, y = P.ys[m]; return [x, x + 1, y, y + 1]; };
export const SEQ_RIGHT = 1, ACK_RIGHT = 3;
// the answer: [machine, port, sequence, acknowledgement] (the last two are places in handNumbers). { ok } or { ok: false, why }:
//   'none' silence there · 'rst' it refuses · 'seq' / 'ack' the wrong number · 'city' connected, but it only knows the city's side
export function handshakeCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isInteger) || !P.hosts[a[0]] || !HAND_PORTS[a[1]] || a[2] < 0 || a[2] > 3 || a[3] < 0 || a[3] > 3) return null;
  const h = P.hosts[a[0]], s = h.ports[a[1]];
  if (s !== 'ack') return { ok: false, why: s };
  if (a[2] !== SEQ_RIGHT) return { ok: false, why: 'seq' };
  if (a[3] !== ACK_RIGHT) return { ok: false, why: 'ack' };
  return h.both ? { ok: true } : { ok: false, why: 'city' };
}

// ---- lesson 4.2, Key: an old copy of the login file (v22.19). Names with scrambled passwords, made up for this panel: the
// scramble is a toy and matches no real one. The same password scrambles the same way every time, so two alike share a
// password; a salt, a few letters mixed in first, hides that. One guess opens both of the pair, and one of the two still works.
export function scramble(word, salt = '') {
  let a = 2166136261, b = 5381; for (const c of `${salt}:${word}:underlay`) { a = Math.imul(a ^ c.charCodeAt(0), 16777619); b = Math.imul(b, 33) ^ c.charCodeAt(0); }
  a ^= b >>> 7; a = Math.imul(a ^ (a >>> 15), 2246822507); return ((a ^ (a >>> 13)) >>> 0).toString(16).padStart(8, '0');
}
const LOGINS = ['brandt', 'okoro', 'silva', 'mercer', 'ishii', 'novak', 'dale', 'farah', 'quill', 'renner'];
const WORDS = ['harbor', 'winter', 'coffee', 'falcon', 'meridian', 'sunday', 'copper', 'letmein', 'orchard', 'thunder'];
export function keyPuzzle(seed) {
  const r = rngOf(seed, 'key|v1'), int = (a, b) => a + Math.floor(r() * (b - a + 1)), mix = L => { const o = L.slice(); for (let i = o.length - 1; i > 0; i--) { const j = int(0, i); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const names = mix(LOGINS), words = mix(WORDS).slice(0, 8), salt = () => Array.from({ length: 4 }, () => 'abcdefghjkmnpqrstuvwxyz'[int(0, 22)]).join('');
  const [w1, w2] = mix([0, 1, 2, 3, 4, 5, 6, 7]);
  // the pair (one closed, one open); one more that a word opens, closed; two open ones no word opens; two salted
  const kinds = mix(['open', 'twin', 'old', 'strong', 'strong', 'salted', 'salted']);
  const rows = kinds.map((k, i) => {
    const s = k === 'salted' ? salt() : '', word = k === 'open' || k === 'twin' ? words[w1] : k === 'old' ? words[w2] : `${names[i]}-${int(1e6, 9e6)}`;
    return { name: names[i], salt: s, hash: scramble(word, s), open: k !== 'twin' && k !== 'old' };
  });
  return { rows, words, right: [kinds.indexOf('open'), w1], twin: kinds.indexOf('twin') };
}
// the answer: [login, word]. 'word': it doesn't open that one · 'closed': it does, and the account is shut
export function keyCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 2 || !a.every(Number.isInteger) || !P.rows[a[0]] || !P.words[a[1]]) return null;
  const R = P.rows[a[0]]; if (scramble(P.words[a[1]], R.salt) !== R.hash) return { ok: false, why: 'word' };
  return R.open ? { ok: true } : { ok: false, why: 'closed' };
}

// ---- lesson 4.3, Root: the jobs a machine runs by itself (v22.20). Each runs as somebody and runs a file, and somebody may
// change that file. Whoever may change what a job runs can do whatever the job's owner can: that is how a login that can do
// nothing gets to one that can do everything. Three such steps lead from yours to the top; the rest go nowhere.
const JOBS = [['fans', 'spin.sh'], ['copy', 'save.sh'], ['doors', 'badges.sh'], ['meters', 'read.sh'], ['sweep', 'logs.sh'], ['clock', 'time.sh'], ['notices', 'post.sh'], ['lamps', 'yard.sh'], ['mail', 'send.sh'], ['stock', 'parts.sh']];
const OWNERS = ['cooling', 'backup', 'porter', 'reader', 'keeper', 'stores', 'postbox'];
export const TOP = 'root', ANYONE = 'anyone', ROOT_STEPS = 3;
export function rootPuzzle(seed) {
  const r = rngOf(seed, 'root|v1'), mix = L => { const o = L.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const K = keyPuzzle(seed), you = K.rows[K.right[0]].name, [a, b, dead, apart, guest] = mix(OWNERS), names = mix(JOBS);
  // the way up; two that lead to somebody who may change nothing; one anyone may change, run by somebody with no rights at
  // all; one at the top that only the top may change, and one at the top whose owner's helper you can't become
  const jobs = mix([[a, you, 0], [b, a, 1], [TOP, b, 2], [dead, you], [dead, a], [guest, ANYONE], [TOP, TOP], [TOP, apart]]).map(([as, by, step], i) => ({ name: names[i][0], file: names[i][1], as, by, step }));
  return { you, jobs: jobs.map(({ name, file, as, by }) => ({ name, file, as, by })), right: [0, 1, 2].map(k => jobs.findIndex(j => j.step === k)) };
}
export const mayChange = (P, who, job) => who === TOP || P.jobs[job].by === who || P.jobs[job].by === ANYONE;
// the answer: the jobs to change, in order. { ok } or { ok: false, why, step, who }: 'may' who you are at that step may not
// change that file · 'low' every step works, and whoever you end as is not the top
export function rootCheck(P, a) {
  if (!Array.isArray(a) || a.length !== ROOT_STEPS || !a.every(j => Number.isInteger(j) && P.jobs[j])) return null;
  let who = P.you; for (let i = 0; i < a.length; i++) { if (!mayChange(P, who, a[i])) return { ok: false, why: 'may', step: i + 1, who, file: P.jobs[a[i]].file }; who = P.jobs[a[i]].as; }
  return who === TOP ? { ok: true } : { ok: false, why: 'low', step: a.length, who };
}

// ---- the space
export const HOST_ANNEX = 9;         // (v22.20) the machine at the end of the last route (the old range's are 0 to 5)
export const UNDER_R = 5;            // how wide you are
export const LINK_HALF = 9;          // how far from a bundle's middle you can walk
export const UNDER_REACH = 30;       // from a stack's middle: E opens it
export const TRACE = { rate: 48, fall: 7, wait: 1, wrong: 25 };   // per second in sight, per second after `wait` seconds out of it, for a wrong answer
export const WATCH = { sp: 40, range: 115, half: .62, turn: 1.4 };   // a watcher: its pace, how far it sees, half its beam (radians), seconds to turn round

export function underlay(seed, { through = false, past = false } = {}) {   // past: the gate is open (v22.20)
  const r = rngOf(seed, 'underlay|v1'), jit = n => Math.round((r() * 2 - 1) * n), f = r() < .5 ? -1 : 1, P = handshakePuzzle(seed);
  const mat = (id, x, y, w, h, z, own, name) => ({ id, x, y: y * f, w, h, z, own, name });
  const mats = [
    mat('exchange', 0, 0, 150, 120, 0, 'society', 'THE EXCHANGE'),
    mat('harold', -40 + jit(20), 270 + jit(15), 120, 100, 16, 'society', 'HAROLD\'S PLACE'),
    mat('farcell', 560 + jit(30), 330 + jit(20), 130, 110, -26, 'society', 'THE FAR CELL'),
    mat('old-a', 340 + jit(15), -90 + jit(20), 230, 170, 18, 'city', 'THE CITY\'S OLD RANGE'),
    mat('old-b', 690 + jit(20), -30 + jit(20), 230, 170, 34, 'city', 'THE CITY\'S OLD RANGE'),
    mat('edge', 1130 + jit(20), -130 + jit(20), 300, 240, 62, 'corp', 'THE CORPORATION\'S EDGE')
  ];
  // (v22.20) past the gate, the last route: its own stream of numbers, so everything before it stands where it did
  const r2 = rngOf(seed, 'annex|v1'), E = mats[5]; mats.push({ id: 'annex', x: E.x + 490 + Math.round(r2() * 24 - 12), y: E.y + (118 + Math.round(r2() * 16 - 8)) * f, w: 330, h: 240, z: 104, own: 'annex', name: 'ANNEX' });
  const M = Object.fromEntries(mats.map(m => [m.id, m]));
  const link = (a, b, own, open = true) => {   // from edge to edge along the line between the middles, a little way onto each mat
    const A = M[a], B = M[b], d = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / d, uy = (B.y - A.y) / d;
    const out = m => Math.min(m.w / 2 / Math.max(1e-6, Math.abs(ux)), m.h / 2 / Math.max(1e-6, Math.abs(uy))) - 12, s = out(A), t = out(B), len = d - s - t;
    return { id: `${a}|${b}`, a, b, ax: A.x + ux * s, ay: A.y + uy * s, az: A.z, bx: B.x - ux * t, by: B.y - uy * t, bz: B.z, len, sag: Math.min(24, len * .07), own, open };
  };
  const links = [link('exchange', 'harold', 'society'), link('exchange', 'farcell', 'society'), link('exchange', 'old-a', 'city'), link('old-a', 'old-b', 'city'), link('old-b', 'edge', 'corp', through), link('edge', 'annex', 'annex', past)];
  const stacks = [], stack = (m, dx, dy, w, n, o) => stacks.push({ id: stacks.length, mat: m.id, x: m.x + dx, y: m.y + dy, z: m.z, w, d: Math.round(w * .62), n, lit: null, own: m.own, ...o });
  stack(M.exchange, -48, 36 * -f, 20, 8, { name: 'THE RACK', text: 'THE RACK · The carrier rack in the exchange, seen from the other side.' });
  stack(M.exchange, 40, 38 * f, 16, 5, { name: 'SHANNON\'S TERMINAL', text: 'SHANNON\'S TERMINAL · Every address you gave out in here is a place now.' });
  stack(M.harold, 0, 22 * f, 18, 6, { name: 'HAROLD\'S RADIO', text: 'HAROLD\'S RADIO · A list of names, going back nine years. Most of them have a line through them.' });
  stack(M.farcell, 18, 20 * f, 18, 7, { name: 'THE FAR CELL', text: 'THE FAR CELL · Three machines and a kettle. Someone in the next city is awake too.' });
  P.hosts.forEach((h, i) => stack(i < 3 ? M['old-a'] : M['old-b'], [-70, 0, 70][i % 3] + jit(7), (i % 2 ? 1 : -1) * (46 + jit(4)), 20 + jit(3), HAND_PORTS.length, { name: h.name, host: i, lit: h.ports.map(p => p === 'ack') }));
  // (v22.19) the corporation's mat is a place to fight: plates to stand behind, low and tall, on squares of 15 from its corner
  // (column, row, how many of each); a tall wall across the middle with two ways through, one of them the filter's
  const place = (id, c, q) => { const m = M[id]; return { x: m.x + (c - (m.w / 15 - 1) / 2) * 15, y: m.y + (q - 7.5) * 15 * f }; };
  const plates = (id, list) => { for (const [c, q, nc, nq, tall] of list) stacks.push({ id: stacks.length, mat: id, ...place(id, c + (nc - 1) / 2, q + (nq - 1) / 2), z: M[id].z, w: nc * 15 - 2, d: nq * 15 - 2, n: tall ? 8 : 3, lit: null, own: M[id].own, name: '', block: tall ? 2 : 1 }); };
  plates('edge', [[3, 4, 1, 2], [3, 10, 1, 2], [6, 7, 1, 2], [7, 2, 1, 1], [7, 13, 1, 1], [10, 0, 1, 3, 1], [10, 5, 1, 7, 1], [10, 13, 1, 3, 1], [13, 4, 1, 1], [13, 11, 1, 1], [15, 7, 1, 2]]);
  const posts = [['edge', 'w1', 'watcher', 13, 6], ['edge', 'w2', 'watcher', 13, 9], ['edge', 'f1', 'filter', 10, 12], ['annex', 'k1', 'warden', 15, 7], ['annex', 'w3', 'watcher', 14, 2], ['annex', 'w4', 'watcher', 14, 13]].map(([mat, id, kind, c, q]) => ({ mat, id, kind, ...place(mat, c, q) }));
  stack(M.edge, 120, 0, 30, 12, { name: 'THE GATE', text: 'THE GATE · LOGIN: It waits. You have no name to give it yet.' });
  plates('annex', [[2, 3, 1, 2], [2, 6, 1, 2], [4, 9, 1, 2], [6, 0, 1, 3, 1], [6, 6, 1, 3], [6, 12, 1, 3, 1], [9, 2, 2, 1], [9, 13, 2, 1], [10, 6, 1, 1, 1], [10, 9, 1, 1, 1], [14, 4, 1, 1], [14, 11, 1, 1]]);
  stacks.push({ id: stacks.length, mat: 'annex', ...place('annex', 18.5, 7.5), z: M.annex.z, w: 56, d: 56, n: 34, lit: null, own: 'annex', name: 'ANNEX', host: HOST_ANNEX });
  const watchers = ['old-a', 'old-b'].map((id, i) => ({ mat: id, x0: M[id].x - 92, x1: M[id].x + 92, y0: M[id].y, y1: M[id].y, z: M[id].z, t0: r() * 8 + i * 3 }));
  return { spawn: { x: -24, y: 0, z: 0, a: 0 }, up: { x: -52, y: 36 * f, z: 0 }, mats, links, stacks, watchers, posts };
}
// the bundle's height a share t of the way along
export const linkZ = (L, t) => L.az + (L.bz - L.az) * t - L.sag * Math.sin(Math.PI * t);

// The nearest place to (x, y) you can stand on: { x, y, z, d (how far off it was), on }. A mat a little in from its frayed edge,
// or an open bundle within LINK_HALF of its middle.
export function underFloor(U, x, y) {
  let b = null;
  const take = (px, py, z, on) => { const d = Math.hypot(px - x, py - y); if (!b || d < b.d - 1e-9) b = { x: px, y: py, z, d, on }; };
  for (const m of U.mats) take(clamp(x, m.x - m.w / 2 + 4, m.x + m.w / 2 - 4), clamp(y, m.y - m.h / 2 + 4, m.y + m.h / 2 - 4), m.z, m.id);
  for (const L of U.links) {
    if (!L.open) continue;
    const ux = (L.bx - L.ax) / L.len, uy = (L.by - L.ay) / L.len, s = clamp((x - L.ax) * ux + (y - L.ay) * uy, 0, L.len), qx = L.ax + ux * s, qy = L.ay + uy * s;
    const dx = x - qx, dy = y - qy, d = Math.hypot(dx, dy), k = d > LINK_HALF ? LINK_HALF / d : 1;
    take(qx + dx * k, qy + dy * k, linkZ(L, s / L.len), L.id);
  }
  return b;
}
// out of the stacks: the point, pushed clear of any it is in
export function underClear(U, x, y) {
  for (const s of U.stacks) {
    const hw = s.w / 2 + UNDER_R, hd = s.d / 2 + UNDER_R, dx = x - s.x, dy = y - s.y; if (Math.abs(dx) >= hw || Math.abs(dy) >= hd) continue;
    if (hw - Math.abs(dx) < hd - Math.abs(dy)) x = s.x + (dx < 0 ? -hw : hw); else y = s.y + (dy < 0 ? -hd : hd);
  }
  return { x, y };
}
// One input command under: as on foot (physics.js stepFoot), on this floor. Nothing falls: an edge holds you.
export function stepUnder(P, cmd, dt) {
  const B = P.under, forward = clamp(+cmd.f || 0, -1, 1), strafe = clamp(+cmd.s || 0, -1, 1), heading = Number.isFinite(cmd.h) ? cmd.h : B.a;
  if (!cmd.turn) B.a = angleWrap(heading);
  let mx = Math.cos(heading) * forward - Math.sin(heading) * strafe, my = Math.sin(heading) * forward + Math.cos(heading) * strafe, mag = Math.hypot(mx, my);
  if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
  if (mag > .02) B.busy = false;   // you walk on: the panel is shut
  if (cmd.turn && mag > .02) { const to = Math.atan2(my, mx); B.a = turnToward(B.a, to, dt); const go = mag * clamp(.25 + .75 * Math.cos(angleWrap(to - B.a)), 0, 1); mx = Math.cos(B.a) * go; my = Math.sin(B.a) * go; }
  const top = cmd.run ? FOOT_RUN : FOOT_WALK, k = 1 - Math.exp(-dt * (mag > 0 ? 9.5 : 12.5));
  B.vx += (mx * top - B.vx) * k; B.vy += (my * top - B.vy) * k;
  const c = underClear(B.U, B.x + B.vx * dt, B.y + B.vy * dt), q = underFloor(B.U, c.x, c.y);
  // (its real speed, so it stops at an edge and slides along one)
  if (dt > 0) { const rx = (q.x - B.x) / dt, ry = (q.y - B.y) / dt; if (Math.hypot(rx, ry) < Math.hypot(B.vx, B.vy)) { B.vx = rx; B.vy = ry; } }
  B.x = q.x; B.y = q.y; B.z = q.z; B.on = q.on;
}

// where a watcher is after t seconds, and which way it looks: up and down its line, turning round at the ends
export function watcherAt(w, t) {
  const dx = w.x1 - w.x0, dy = w.y1 - w.y0, len = Math.hypot(dx, dy), go = len / WATCH.sp, leg = go + WATCH.turn, a0 = Math.atan2(dy, dx), T = (t + w.t0) % (leg * 2), back = T >= leg, s = back ? T - leg : T;
  const k = Math.min(1, s / go), u = back ? 1 - k : k, turn = Math.max(0, s - go) / WATCH.turn;
  return { x: w.x0 + dx * u, y: w.y0 + dy * u, z: w.z, a: angleWrap(a0 + (back ? Math.PI : 0) + turn * Math.PI) };
}
// is a straight line across the mat blocked by a stack?
export function underHidden(U, ax, ay, bx, by) {
  for (const s of U.stacks) {
    let t0 = 0, t1 = 1, out = false;
    for (const [o, d, lo, hi] of [[ax, bx - ax, s.x - s.w / 2, s.x + s.w / 2], [ay, by - ay, s.y - s.d / 2, s.y + s.d / 2]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) out = true; continue; }
      const p = (lo - o) / d, q = (hi - o) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    }
    if (!out && t0 < t1) return true;
  }
  return false;
}
export function watcherSees(U, w, t, x, y) {
  const q = watcherAt(w, t), dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy);
  return d < WATCH.range && (d < 14 || Math.abs(angleWrap(Math.atan2(dy, dx) - q.a)) < WATCH.half) && !underHidden(U, q.x, q.y, x, y);
}
// Time under: the watchers walk and the trace follows. Nothing moves while a panel is open (`busy`). Returns true when it is full.
export function tickUnder(B, dt) {
  if (B.busy) { B.seen = false; return false; }
  B.t += dt; B.seen = B.U.watchers.some(w => watcherSees(B.U, w, B.t, B.x, B.y));
  if (B.seen) { B.trace += TRACE.rate * dt; B.calm = 0; } else if ((B.calm += dt) > TRACE.wait) B.trace = Math.max(0, B.trace - TRACE.fall * dt);
  return B.trace >= 100;
}
// what E does where you stand: 'up' at the way out, a stack, or null
export function underAt(B) {
  if (Math.hypot(B.x - B.U.up.x, B.y - B.U.up.y) < 22) return 'up';
  let b = null, bd = UNDER_REACH; for (const s of B.U.stacks) { if (s.block) continue; const d = Math.max(0, Math.abs(B.x - s.x) - s.w / 2) + Math.max(0, Math.abs(B.y - s.y) - s.d / 2); if (d < 16 && d < bd) { bd = d; b = s; } }
  return b;
}
// (v22.19) a mat as a fight wants it: what stands at a point (combat.js: 0 open, 1 low, 2 tall, 3 a drop),
// where the bundle comes in, and the grid's corner (its squares line up with the mat's)
export function matSite(U, id) {
  const m = U.mats.find(q => q.id === id), L = U.links.find(q => q.b === id);
  const solid = (x, y) => { if (Math.abs(x - m.x) > m.w / 2 || Math.abs(y - m.y) > m.h / 2) return 3; const s = U.stacks.find(q => q.mat === id && Math.abs(x - q.x) < q.w / 2 && Math.abs(y - q.y) < q.d / 2); return s ? s.block || 2 : 0; };
  return { id, ox: m.x - 240, oy: m.y - 240, z: m.z, solid, gate: { x: L.bx, y: L.by }, back: { x: L.bx - (L.bx - L.ax) / L.len * 45, y: L.by - (L.by - L.ay) / L.len * 45 }, posts: U.posts.filter(q => q.mat === id) };
}
export const edgeSite = U => matSite(U, 'edge');
export function goUnder(seed, opts) {
  const U = underlay(seed, opts), s = U.spawn;
  return { U, x: s.x, y: s.y, z: s.z, a: s.a, vx: 0, vy: 0, on: 'exchange', t: 0, trace: 0, calm: 0, seen: false, busy: false };
}
