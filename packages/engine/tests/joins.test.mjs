// The ways in (v25.0): every car park has one, square to its road, with the kerb down and nothing standing in it; the airport's
// drive meets its car park square; a street that meets nothing is closed at its end.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';

const SEEDS = ['harbor-falcon-42', 'misty-comet-81'];
const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
for (const seed of SEEDS) {
  test(`${seed}: lots, the airport's drive and street ends`, () => {
    W.buildWorld(seed, { render: true }); W.ensureAround([{ x: 0, y: 0 }], 15000);   // (with the highways through town)
    const U = W.unitOf('S:0:0'), lots = U.lots, parks = lots.filter(l => l.k === 'parking' && !l.airport), drives = lots.filter(l => l.k === 'drive');
    assert.ok(parks.length > 15); assert.equal(parks.filter(l => !l.mouth).map(l => `${Math.round(l.x)},${Math.round(l.y)}`).join(' '), '', 'every car park has a way in');   // (never a lot itself in an assert: a failure prints it, and it leads to the whole city: 4 GB)
    assert.ok(drives.filter(l => l.mouth).length > drives.length * .88, 'and nearly every house drive');
    for (const L of lots) {
      const M = L.mouth; if (!M) continue;
      const near = W.nearestRoadSample(M.q.x, M.q.y, 120); assert.ok(near && Math.abs(M.nx * near.tx + M.ny * near.ty) < .35, 'square to the road');   // (a turning circle is made of 15 degree steps)
      assert.ok(M.side < 2 ? Math.abs(M.y - (M.side ? L.y + L.h : L.y)) < .01 && M.x >= L.x && M.x <= L.x + L.w : Math.abs(M.x - (M.side === 3 ? L.x + L.w : L.x)) < .01 && M.y >= L.y && M.y <= L.y + L.h, "on the lot's edge");
      if (L.fence && L.fence !== 'none') assert.equal(L.gate, M.side, 'the gate is where the way in is');
      for (let i = 0; i <= 8; i++) { const x = M.q.x + (M.x - M.q.x) * i / 8, y = M.q.y + (M.y - M.q.y) * i / 8; assert.ok(!W.hitBuilding(x, y, 8, 8), 'no building in it'); }
      assert.ok(!U.lamps.some(q => len(q, { x: M.q.x + M.nx * 6, y: M.q.y + M.ny * 6 }) < M.w / 2 - 6), 'no lamp in it');
      for (const q of U.props) if (len(q, M.q) < 60) { const u = (q.x - M.q.x) * M.nx + (q.y - M.q.y) * M.ny, v = Math.abs((q.x - M.q.x) * M.ny - (q.y - M.q.y) * M.nx); assert.ok(!(u > 1 && u < Math.min(20, M.len) && v < M.w / 2 - 6), `a ${q.k} in the way in`); }
      if (M.kerb && !M.over) assert.ok(W.surfaceOffset(M.q.x + M.nx * 8, M.q.y + M.ny * 8) < 3.5, 'the kerb is down');
    }
    // no car is parked across one, and every parked car still has a number of its own
    assert.equal(new Set(U.parked.map(c => c.pk)).size, U.parked.length); assert.ok(U.parked.some(c => c.pk === W.SPAWN.pk && c.spawn), 'your own car is still yours');
    assert.ok(lots.some(l => l.k === 'plant' && l.mouth), 'a chemical plant with a way in (the story needs one; chance gave misty-comet-81 none)');
    // the airport's drive
    const A = lots.find(l => l.airport), T = A.throat, r = U.roads.find(q => /AIRPORT DRIVE|AIRFIELD ROAD/.test(q.name || '')), end = W.sampleRoad(r, r.len);
    assert.ok(len(end, T) < 2, "it ends at the car park's edge"); assert.ok(Math.abs(end.ty) > .97, 'square to it'); const st = W.sampleRoad(r, 0); assert.ok(Math.abs(st.ty) > .97, 'and straight on from its street');
    assert.ok(!A.stalls.some(q => Math.abs(q.x - T.x) < T.w / 2 && Math.abs(q.y - T.y) < 76), 'no bay across it'); assert.ok(!U.parked.some(c => Math.abs(c.x - T.x) < T.w / 2 && Math.abs(c.y - T.y) < 70), 'and no car');
    // dropped kerbs and closed ends
    const P = U.pieces, drop = P.filter(p => p.side && p.side.some(s => s.some(q => q.d0 === 1 && q.d1 === 1))); assert.ok(drop.length > 300, 'kerbs dropped');
    for (const p of P) if (p.side) for (const s of p.side) for (let i = 1; i < s.length; i++) assert.ok(s[i].t0 >= s[i - 1].t1 - 1e-6, 'runs in order, none twice');
    const caps = P.filter(p => p.cap); assert.ok(caps.length > 20); for (const c of caps) assert.equal(c.ring.inn.length, c.ring.out.length);
  });
}
test('the same seed gives the same ways in', () => {
  const sig = () => { W.buildWorld(SEEDS[0], { render: false }); return W.LOTS.filter(l => l.mouth).map(l => [l.mouth.x, l.mouth.y, l.mouth.side, l.mouth.w].map(v => v.toFixed(2)).join()).join(';'); };
  assert.equal(sig(), sig());
});
