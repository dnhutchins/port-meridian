import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createSim } from '../src/sim.js';

// v17.0: high-speed express lines between the major metros, a station beside each one's airport.
W.buildWorld('harbor-falcon-42', { render: false });
const R = 400000, LINES = W.railLinesNear({ x: -R, y: -R, w: 2 * R, h: 2 * R }, 0, false);

test('rail: the network links neighbouring metros, both ways, from stations beside their airports', () => {
  const st = W.stationAt(0, 0);
  assert.ok(st, 'Port Meridian has a station');
  assert.equal(st.name, 'PORT MERIDIAN');
  const A = st.airport;
  const gap = Math.max(A.x - st.x, st.x - (A.x + A.w), A.y - st.y, st.y - (A.y + A.h));   // (A: the airport's corner and size)
  assert.ok(gap > 0 && gap <= W.STATION_GAP, `the station stands beside the airport (${Math.round(gap / 10)} m off its edge)`);
  assert.ok(LINES.length >= 6, `a network, not a single line (${LINES.length} lines)`);
  const seen = new Set();
  for (const L of LINES) for (const s of [L.A, L.B]) {
    if (seen.has(s.key)) continue; seen.add(s.key);
    const links = W.stationLinks(s);
    assert.ok(links.length >= 1 && links.length <= 4, `${s.name}: 1–4 lines (${links.length})`);
    for (const o of links) assert.ok(W.stationLinks(o).some(q => q.key === s.key), `${s.name} ↔ ${o.name} both ways`);
  }
  for (const L of LINES) assert.ok(/EXPRESS| – /.test(L.name) && L.len > 50000, `${L.name}: a named line over 5 km`);
});

test('rail: high-speed geometry: wide bends, gentle grades, crossings flown over', () => {
  for (const L of LINES) {
    const P = L.pts;
    let minR = Infinity;
    for (let q = 5; q < P.length - 5; q += 2) {
      const a = P[q - 5], b = P[q], c = P[q + 5], h1 = Math.atan2(b.y - a.y, b.x - a.x), h2 = Math.atan2(c.y - b.y, c.x - b.x);
      const dh = Math.abs(((h2 - h1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      minR = Math.min(minR, Math.hypot(c.x - a.x, c.y - a.y) / 2 / Math.max(dh, 1e-9));
    }
    assert.ok(minR > 15000, `${L.name}: no bend tighter than 1.5 km (${Math.round(minR / 10)} m)`);
    let g = 0; for (let k = 1; k < P.length; k++) g = Math.max(g, Math.abs(L.z[k] - L.z[k - 1]) / Math.max(1, L.cum[k] - L.cum[k - 1]));
    assert.ok(g <= .0405, `${L.name}: no grade over 4% (${(g * 100).toFixed(2)}%)`);
    assert.ok(Math.abs(L.z[0] - L.A.z) < 1 && Math.abs(L.z[P.length - 1] - L.B.z) < 1, `${L.name}: level with both platforms`);
  }
  // where two lines cross, one deck passes well over the other
  const seg = (a, b, c, d) => { const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x), d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x), d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x); return d1 * d2 < 0 && d3 * d4 < 0; };
  const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let i = 0; i < LINES.length; i++) for (let j = i + 1; j < LINES.length; j++) {
    const a = LINES[i], b = LINES[j];
    if (!ov(a.box, b.box)) continue;
    const shared = [a.A.key, a.B.key].some(k => k === b.A.key || k === b.B.key), cell = new Map();
    b.pts.forEach((p, q) => { if (q < b.pts.length - 1) { const c = Math.floor(p.x / 1000) + ':' + Math.floor(p.y / 1000); (cell.get(c) || cell.set(c, []).get(c)).push(q); } });
    for (let p = 0; p < a.pts.length - 1; p++) {
      const P0 = a.pts[p], cx = Math.floor(P0.x / 1000), cy = Math.floor(P0.y / 1000);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const q of cell.get((cx + dx) + ':' + (cy + dy)) || []) {
        if (!seg(P0, a.pts[p + 1], b.pts[q], b.pts[q + 1])) continue;
        if (shared && (a.cum[p] < 30000 || a.cum[p] > a.len - 30000)) continue;   // the throat of a shared station
        assert.ok(Math.abs(a.z[p] - b.z[q]) >= 150, `${a.name} × ${b.name}: decks ${Math.round(Math.abs(a.z[p] - b.z[q]) / 10)} m apart`);
      }
    }
  }
});

test('rail: raised through towns and over roads, at grade on graded land in the country', () => {
  let grade = 0, total = 0;
  for (const L of LINES) {
    for (let k = 1; k < L.pts.length; k++) { const ds = L.cum[k] - L.cum[k - 1]; total += ds; if (L.mode[k] === 0) grade += ds; }
    // the stations are up on the viaduct
    assert.equal(L.mode[0], 1); assert.equal(L.mode[L.mode.length - 1], 1);
    // at grade the land is graded to the bed
    for (let k = 0; k < L.pts.length; k += 23) if (L.mode[k] === 0 && L.gw[k] === 1) {
      const p = L.pts[k], d = W.terrainHeight(p.x, p.y) - (L.z[k] - W.RAIL.bed);
      assert.ok(Math.abs(d) < 2, `${L.name}: the bed sits on the ground at ${p.x | 0},${p.y | 0} (${d.toFixed(1)})`);
    }
  }
  assert.ok(grade / total > .35, `much of the network runs at grade (${Math.round(grade / total * 100)}%)`);
  // roads go under on bridges, with clearance
  const L = LINES.find(q => q.bridges > 3);
  assert.ok(L, 'lines bridge the roads they cross');
  let checked = 0;
  for (const H of W.highwaysNear(L.box, 0)) for (let q = 0; q < H.pts.length - 1; q++) for (let k = 0; k < L.pts.length - 1; k++) {
    const a = L.pts[k], b = L.pts[k + 1], c = H.pts[q], d = H.pts[q + 1];
    if (Math.abs(a.x - c.x) > 600 || Math.abs(a.y - c.y) > 600) continue;
    const x1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), x2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x), x3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x), x4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
    if (!(x1 * x2 < 0 && x3 * x4 < 0)) continue;
    assert.equal(L.mode[k], 1, `${L.name} crosses ${H.name} on a bridge`);
    const u = x3 / (x3 - x4), px = a.x + (b.x - a.x) * u, py = a.y + (b.y - a.y) * u, deck = L.z[k] + (L.z[k + 1] - L.z[k]) * u;
    assert.ok(deck - W.terrainHeight(px, py) > 60, `${L.name} clears ${H.name} (${Math.round((deck - W.terrainHeight(px, py)) / 10)} m)`);
    checked++;
  }
  assert.ok(checked > 3, `crossings checked (${checked})`);
});

test('rail: no line crosses a runway (a town picks an airport site the lines keep off)', () => {
  const seen = new Set(), towns = [];
  for (const L of LINES) for (const S of W.settlementsNear(L.box, 0)) {
    if (seen.has(S.key) || !S.air || !S.pads.length) continue; seen.add(S.key);
    if (S.pads.some(p => W.railCorridorHit(LINES, p.x, p.y, p.w, p.h, 100))) towns.push(S);   // a candidate site a line touches
  }
  assert.ok(towns.length >= 3, `towns with a site near a line (${towns.length})`);
  for (const S of towns) {
    W.ensureAround([{ x: S.box.x + S.box.w / 2, y: S.box.y + S.box.h / 2 }], S.box.w / 2 + 2500);
    const A = W.layouts().get(S.key)?.airport;
    assert.ok(A && A.w > 0, `${S.name} still has its airport`);
    for (const r of [...A.runways, ...A.taxiways]) assert.ok(!W.railCorridorHit(LINES, r.x, r.y, r.w, r.h, 0), `${S.name}: no line over its runways`);
  }
});

test('rail: the timetable runs trains both ways at high speed, and the station has its hall, door and piers', () => {
  const st = W.stationAt(0, 0), L = W.railLine(st, W.stationLinks(st)[0]);
  const nd = W.railNextDeparture(L, st, 600, 0);
  assert.ok(nd && nd.dep >= 600 && nd.dep < 600 + 900, 'a train within the quarter hour');
  let vmax = 0, s0 = null, s1 = null;
  for (let t = nd.dep; t <= nd.arr; t += 1) { const r = W.railRun(L, nd.j, nd.fromA, t); if (!r) continue; vmax = Math.max(vmax, r.v); s0 ??= r.s; s1 = r.s; }
  assert.ok(vmax * 3600 / 10000 >= 300, `over 300 km/h on the way (${Math.round(vmax * .36)} km/h)`);
  assert.ok(Math.abs(s1 - s0) > L.len * .8, 'it runs the length of the line');
  const both = new Set(); for (let t = 0; t < 1800; t += 20) for (const tr of W.railTrains(L, t)) both.add(tr.dir);
  assert.equal(both.size, 2, 'trains run in both directions');
  W.ensureAround([{ x: st.x, y: st.y }], 2500);
  const d = W.stationDoorOf(st.key);
  assert.ok(d && d.door && W.buildings.some(b => b.station === st.key), 'the ticket hall stands with its door');
  const piers = W.buildings.filter(b => b.kind === 'pier');
  assert.ok(piers.length > 20, `piers carry the viaducts (${piers.length})`);
  for (const p of piers) assert.ok(W.rectClearOfRoads(p.x, p.y, p.w, p.h, 0), `pier at ${p.x | 0},${p.y | 0} stands clear of the road`);
  const lines = W.stationLinks(st).map(o => W.railLine(st, o));
  for (const b of W.buildings) if (b.kind !== 'pier' && b.model !== 'stationHall' && !b.turbine && W.railCorridorHit(lines, b.x + b.w / 2, b.y + b.h / 2, 0, 0, 0)) assert.fail(`a building under the deck at ${b.x | 0},${b.y | 0}`);
});

test('rail: a ticket at the door takes you to the next metro', () => {
  const toasts = [], sim = createSim({ offline: true, emit: (to, m) => { if (m.t === 'toast') toasts.push(m.text); }, random: W.rngFactory(3) });
  const P = sim.addPlayer({ id: 'local', name: 'T' });
  const st = W.stationAt(0, 0); W.ensureAround([{ x: st.x, y: st.y }], 2500);
  const d = W.stationDoorOf(st.key).door; P.x = d.x + Math.cos(d.a) * 20; P.y = d.y + Math.sin(d.a) * 20; P.cash = 100;
  let q = 0; const run = n => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30 }]); sim.tick(1 / 30); } };
  run(2);
  assert.ok(sim.statusFor('local').station, 'the departures board shows at the door');
  const to = W.stationLinks(st)[0];
  sim.rail('local', { op: 'go', to: to.key });
  assert.ok(P.rail && P.riding && P.cash === 70, 'a $30 ticket, on the platform');
  sim.rail('local', { op: 'cancel' });
  assert.ok(!P.rail && !P.riding && P.cash === 100, 'cancelled: refunded, back at the door');
  sim.rail('local', { op: 'go', to: to.key });
  const arr = P.rail.arr;
  W.ensureAround([{ x: to.x, y: to.y }], 2500);   // (the server streams the far town in as you ride)
  for (let k = 0; k < 1200 && P.rail; k++) run(30);
  assert.ok(!P.rail && !P.riding, 'arrived and off the train');
  const dd = W.stationDoorOf(to.key).door;
  assert.ok(Math.hypot(dd.x - P.x, dd.y - P.y) < 120, `at ${to.name}'s door`);
  assert.ok(arr > 0 && toasts.some(t => /SIGNAL|QUARRY|Welcome/i.test(t)), 'welcomed at the far end');
});
