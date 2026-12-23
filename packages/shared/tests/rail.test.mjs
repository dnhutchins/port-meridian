import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import './story.mjs';
import { createSim } from '../src/blackout.js';
import { createCampaign } from '../src/campaign.js';
import { FEEDERS } from '../src/grid.js';
const litCity = () => { const c = createCampaign(W.worldSeed()); for (const f of FEEDERS) c.grid.feeders[f.id] = 'live'; return c; };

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

test('station: walk in through the hall, ride the escalator up, along the platform; walls and edges hold', async () => {
  const Ph = await import('../src/physics.js');
  const st = W.stationAt(0, 0), G = W.stationGeom(st), town = st.airport.y + st.airport.h / 2 > st.y ? -1 : 1;
  assert.ok(G.islands.length === G.n + 1 && G.islands.every(I => I.hi - I.lo >= 100), 'an island platform at least 10 m wide between each pair of slots');
  for (const l of G.lines) { const I = G.islands[l.k]; assert.ok(Math.abs(l.tv) < G.w / 2 && (Math.abs(I.lo - l.tv) <= 21 || Math.abs(I.hi - l.tv) <= 21), `${l.name}: its train stands beside platform ${l.k + 1}`); }
  const P = { x: st.x + W.STN.doors[0], y: st.y + town * (G.w / 2 + 80), a: 0, vx: 0, vy: 0, vz: 0 };
  const go = (tx, ty, s = 40) => { for (let t = 0; t < s * 30; t++) { if (Math.hypot(tx - P.x, ty - P.y) < 5) return true; Ph.stepPlayer(P, { f: 1, s: 0, h: Math.atan2(ty - P.y, tx - P.x) }, 1 / 30); } return false; };
  const I = G.islands[town < 0 ? 0 : G.n], Wl = G.wells[I.k], lane = Wl.c - W.STN.well.w / 2 + 8.5;
  assert.ok(go(P.x, st.y + town * (G.w / 2 - 40)), 'in through the door');
  assert.ok(go(st.x + Wl.u0 - 25, st.y + lane), 'across the hall to the escalator');
  assert.ok(go(st.x + Wl.u1 + 25, st.y + lane, 60) && Math.abs(P.z - G.zp) < 1, `up to the platform (${Math.round(P.z)} vs ${Math.round(G.zp)})`);
  const S = W.stationSurface(P.x, P.y, P.z); assert.equal(S.level, 'platform');
  go(P.x + 300, st.y + (town < 0 ? I.hi : I.lo) - town * -300, 3);   // push at the edge over the tracks
  assert.ok(Math.abs(P.z - G.zp) < 1 && W.stationSurface(P.x, P.y, P.z).island, 'the platform edge holds you back from the tracks');
  P.x = st.x + Wl.u0 + 20; P.y = st.y + lane; P.z = Wl.gb + 2; const u0 = P.x; for (let i = 0; i < 150; i++) Ph.stepPlayer(P, { f: 0, s: 0, h: 0 }, 1 / 30);
  assert.ok(P.x - u0 > 25 && P.z > Wl.gb + 15, 'standing still on the up escalator carries you up');
  P.x = st.x + 150; P.y = st.y; P.z = undefined; go(st.x + 600, st.y, 4); assert.ok(P.x - st.x < W.STN.hallHalf, 'the hall’s end wall stops you');
  assert.ok(W.ticketMachineNear(st.x + G.machines[0].u, st.y + G.machines[0].v - Math.sign(G.machines[0].v) * 12, undefined), 'a ticket machine in the hall');
});

test('station: buy at a machine, board your train at its platform, step out on the far platform', () => {
  const toasts = [], sim = createSim({ emit: (to, m) => { if (m.t === 'toast') toasts.push(m.text); }, random: W.rngFactory(3), campaign: litCity() });
  const P = sim.addPlayer({ id: 'local', name: 'T' });
  const st = W.stationAt(0, 0), G = W.stationGeom(st), m = G.machines.find(q => q.k < 0);
  P.x = st.x + m.u; P.y = st.y + m.v - Math.sign(m.v) * 12; P.cash = 100;
  let q = 0; const run = n => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30 }]); sim.tick(1 / 30); } };
  run(2);
  const board = sim.statusFor('local').station;
  assert.ok(board && board.to.every(o => o.plat >= 1), 'the machine shows each destination and its platform');
  const to = W.stationLinks(st)[0], E = G.lines.find(l => l.key === to.key);
  sim.rail('local', { op: 'go', to: to.key });
  assert.ok(P.rail && P.rail.phase === 'ticket' && !P.riding && P.cash === 70 && P.rail.plat === E.k + 1, 'a $30 ticket; still on your feet');
  sim.rail('local', { op: 'cancel' }); assert.ok(!P.rail && P.cash === 100, 'cancelled: refunded');
  sim.rail('local', { op: 'go', to: to.key });
  const R = P.rail, L = W.railLine(st, to), T = (R.fromA ? W.railPoint(L, L.sA) : W.railPoint(L, L.sB));
  // on the island beside the train, while it stands there
  const I = G.islands[E.k]; P.x = T.x; P.y = st.y + E.tv + Math.sign(I.c - E.tv) * 33; P.z = G.zp; P.tp++;
  sim.elapsed = R.dep - L.time.D - 30; run(1); sim.interact('local'); assert.equal(P.rail.phase, 'ticket', 'not yet: the train isn’t in');
  sim.elapsed = R.dep - L.time.D + 5; run(1);
  assert.ok(sim.statusFor('local').rail.board, 'the HUD says you can board');
  sim.interact('local'); assert.ok(P.rail.phase === 'aboard' && P.riding, 'aboard');
  sim.elapsed = R.dep + 2; run(1); assert.equal(P.rail.phase, 'ride');
  sim.elapsed = R.arr + 1; run(2);
  const Gd = W.stationGeom(to), S = W.stationSurface(P.x, P.y, P.z);
  assert.ok(!P.rail && !P.riding && S && S.level === 'platform' && Math.abs(P.z - Gd.zp) < 1, `out on ${to.name}'s platform`);
  // missing a train keeps the ticket for the next one
  P.x = st.x + m.u; P.y = st.y + m.v - Math.sign(m.v) * 12; P.z = undefined; P.tp++; P.cash = 100; run(1);
  sim.elapsed += 5000; run(1); sim.rail('local', { op: 'go', to: to.key }); const d0 = P.rail.dep;
  sim.elapsed = d0 + 1; run(1);
  assert.ok(P.rail && P.rail.phase === 'ticket' && P.rail.dep > d0 && toasts.some(t => /left without you/.test(t)), 'missed it: the ticket moves to the next train');
});
