// Overpasses (v25.1): a main road carried over another. You drive over it, walk under it, and its walls hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { offlineSim, put } from './helpers.mjs';

const { sim, P, run } = offlineSim();
const all = () => W.roadPaths.filter(r => r && r.overs).flatMap(r => r.overs.map(F => ({ r, F })));
const list = all().sort((a, b) => a.F.id - b.F.id);
const at = (F, s, l = 0) => { const p = F.pts[Math.max(0, Math.min(F.pts.length - 1, Math.round(s / F.step)))]; return { ...p, x: p.x - p.ty * l, y: p.y + p.tx * l }; };

test('overpasses: some in the city, apart from one another, no junction on one, none too steep, and room beneath', () => {
  assert.ok(list.length >= 3, `${list.length} in the city`);
  for (const { r, F } of list) {
    for (const j of r.junctions) assert.ok(j.s < F.s0 || j.s > F.s1, 'no road joins on it');
    for (let k = 1; k < F.pts.length; k++) assert.ok(Math.abs(F.pts[k].z - F.pts[k - 1].z) / F.step <= .12, 'its slope');
    const low = r.apart.find(q => Math.hypot(q.x - F.x, q.y - F.y) < 5).o;   // (a street that only ends at r is in its own list of junctions)
    for (const q of W.roadPaths) if (q && q !== r && q !== low) for (let s = 0; s <= q.len; s += 20) { const p = W.sampleRoad(q, s); if (Math.hypot(p.x - F.x, p.y - F.y) < F.rad + 50) assert.ok(!W.overAt(p.x, p.y, q.half), 'no street runs through a ramp'); }
    const m = at(F, F.sc - F.s0);
    for (let q = -50; q <= 50; q += 10) for (const l of [-F.half, 0, F.half]) {
      const x = m.x - m.ty * l + m.tx * q, y = m.y + m.tx * l + m.ty * q, u = W.playerGround(x, y, m.g), d = W.playerGround(x, y, F.top);
      assert.ok(!u.over && d.over, 'two levels'); assert.ok(d.g - W.OVER.slab - u.g - u.surf > 42, 'room beneath');
    }
  }
});

test('overpasses: a car goes over, staying on it, and another goes under', () => {
  for (const { F } of list.slice(0, 3)) {
    for (const over of [true, false]) {
      const m = at(F, F.sc - F.s0), n = F.pts.length, a = over ? at(F, 0, F.half * .4) : { x: m.x - m.ty * 330, y: m.y + m.tx * 330 }, dx = over ? m.tx : m.ty, dy = over ? m.ty : -m.tx, h = Math.atan2(dy, dx);
      if (over) { a.x -= dx * 120; a.y -= dy * 120; }
      for (const v of W.vehicles) if (v !== P.vehicle && Math.hypot(v.x - F.x, v.y - F.y) < 1400) { v.x += 30000; v.ai = null; }
      put(P, a.x, a.y, h); const v = P.vehicle; let top = -1e9, far = 0, went = 0; const want = over ? (n - 1) * F.step + 200 : 600;
      for (let i = 0; i < 900 && went < want; i++) {
        const off = -(v.x - a.x) * dy + (v.y - a.y) * dx, aim = h - Math.max(-.3, Math.min(.3, off * .02)), d = Math.atan2(Math.sin(aim - v.a), Math.cos(aim - v.a));
        run({ f: v.speed < 150 ? 1 : 0, s: Math.max(-1, Math.min(1, d * 4)) }, 1);
        went = (v.x - a.x) * dx + (v.y - a.y) * dy; far = Math.max(far, Math.abs(off)); if (Math.hypot(v.x - F.x, v.y - F.y) < 40) top = Math.max(top, v.z);
      }
      assert.ok(went >= want, `${over ? 'over' : 'under'}: went ${Math.round(went)} of ${Math.round(want)}, ${Math.round(far)} off its line`);
      assert.ok(over ? Math.abs(top - F.top) < 8 : top < F.top - 40, `${over ? 'over' : 'under'} at its own height`);
      assert.ok(Math.abs(v.z - W.physGround(v.x, v.y)) < 3, 'and back on the street');
    }
  }
});

test('overpasses: the parapet keeps you on, the wall keeps you out, and you can walk under', () => {
  const { F } = list[0], m = at(F, F.sc - F.s0), walk = (h, n) => run({ f: 1, h, run: true }, n);
  Object.assign(P.vehicle, { vx: 0, vy: 0, speed: 0 }); run({ hb: true }, 10); sim.interact('local'); assert.ok(!P.vehicle, 'on foot');
  const side = Math.atan2(m.tx, -m.ty), place = (q, z) => { P.x = q.x; P.y = q.y; P.z = z; P.vx = P.vy = 0; };
  place(at(F, F.sc - F.s0), F.top + 3); walk(side, 90); assert.ok(P.z > F.top - 1, 'still up there'); const O = W.overAt(P.x, P.y); assert.ok(O && Math.abs(O.l) < F.hw, 'inside the parapet');
  const q = at(F, F.L * .75, F.hw + 14); place(q, W.groundZ(q.x, q.y)); walk(side + Math.PI, 90); assert.ok(Math.abs(W.overAt(P.x, P.y, 40).l) > F.hw, 'outside the ramp\'s wall');
  const u = at(F, F.sc - F.s0, F.hw + 40); place(u, W.groundZ(u.x, u.y)); walk(side + Math.PI, 45); assert.ok(W.overAt(P.x, P.y, 900).l < -20, 'out the other side'); assert.ok(P.z < F.top - 40);
});
