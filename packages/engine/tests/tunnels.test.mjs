// Tunnels (v25.2): a main road that goes under the streets it used to cross. You drive through, and walk over the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { offlineSim, put } from './helpers.mjs';

const { sim, P, run } = offlineSim();
const list = W.roadPaths.filter(r => r && r.tunnels).flatMap(r => r.tunnels.map(F => ({ r, F }))).sort((a, b) => a.F.id - b.F.id);
const at = (F, s, l = 0) => { const p = F.pts[Math.max(0, Math.min(F.pts.length - 1, Math.round(s / F.step)))]; return { ...p, x: p.x - p.ty * l, y: p.y + p.tx * l }; };

test('tunnels: some in the city, nothing joins them, none too steep, the ground above as it was, and room inside', () => {
  assert.ok(list.length >= 1, 'one at least');
  for (const { r, F } of list) {
    for (const j of r.junctions) assert.ok(j.s < F.s0 || j.s > F.s1, 'no road joins in it');
    for (let k = 1; k < F.pts.length; k++) assert.ok(Math.abs(F.pts[k].z - F.pts[k - 1].z) / F.step <= .126, 'its slope');
    for (let s = F.sa - F.s0 + 30; s < F.sb - F.s0 - 30; s += 60) {
      const m = at(F, s), up = W.playerGround(m.x, m.y, m.g), down = W.playerGround(m.x, m.y, m.z), t = W.terrainHeight(m.x, m.y);
      assert.ok(!up.tunnel && down.tunnel, 'two levels'); assert.ok(Math.abs(up.g - t) < .01, 'the ground above is the ground'); assert.ok(up.g - down.g > 50 && down.ceil < up.g - 6, 'a roof between them');
    }
    const m = at(F, F.L ?? 300); assert.ok(W.playerGround(m.x, m.y, m.g).tunnel, 'on the ramp there is only the road');
  }
});

test('tunnels: a car goes through and comes up again', () => {
  for (const { F } of list.slice(0, 2)) {
    const a = at(F, 0, F.half * .4), h = Math.atan2(a.ty, a.tx); a.x -= a.tx * 120; a.y -= a.ty * 120;
    for (const v of W.vehicles) if (v !== P.vehicle && Math.hypot(v.x - F.x, v.y - F.y) < F.rad + 400) { v.x += 30000; v.ai = null; }
    put(P, a.x, a.y, h); const v = P.vehicle, want = F.s1 - F.s0 + 200; let went = 0, low = 1e9;
    for (let i = 0; i < 1500 && went < want; i++) {
      const T = W.tunnelAt(v.x, v.y, 60), l = T ? T.l - F.half * .4 : 0, dir = T ? Math.atan2(at(F, T.s + 60).ty, at(F, T.s + 60).tx) : h, aim = dir - Math.max(-.3, Math.min(.3, l * .02)), d = Math.atan2(Math.sin(aim - v.a), Math.cos(aim - v.a));
      run({ f: v.speed < 150 ? 1 : 0, s: Math.max(-1, Math.min(1, d * 4)) }, 1); went = (v.x - a.x) * Math.cos(h) + (v.y - a.y) * Math.sin(h);
      if (T) low = Math.min(low, v.z - T.g);
    }
    assert.ok(went >= want, `went ${Math.round(went)} of ${Math.round(want)}`); assert.ok(low < -50, `went down ${Math.round(-low)}`); assert.ok(Math.abs(v.z - W.physGround(v.x, v.y)) < 3, 'and is on the street again');
  }
});

test('tunnels: on foot the parapet stops you at the ramp, you can walk over the top, and the walls hold you inside', () => {
  const { F } = list[0], walk = (h, n) => run({ f: 1, h, run: true }, n), place = (q, z) => { P.x = q.x; P.y = q.y; P.z = z; P.vx = P.vy = 0; };
  Object.assign(P.vehicle, { vx: 0, vy: 0, speed: 0 }); run({ hb: true }, 10); sim.interact('local'); assert.ok(!P.vehicle, 'on foot');
  const across = q => Math.atan2(q.tx, -q.ty), up = at(F, (F.sa - F.s0) * .8, F.hw + 14); place(up, W.groundZ(up.x, up.y)); walk(across(up) + Math.PI, 60);
  assert.ok(W.tunnelAt(P.x, P.y, 60).l > F.hw && P.z > up.g - 3, 'stopped at the parapet');
  const mid = at(F, (F.sa + F.sb) / 2 - F.s0, 0), o = at(F, F.sa - F.s0 + 60, 0); place(o, W.terrainHeight(o.x, o.y) + 1); walk(Math.atan2(-o.ty, -o.tx), 60);
  assert.ok(P.z > o.g - 5, 'over the portal the parapet stops you too');
  place({ x: mid.x, y: mid.y }, mid.z + 3); walk(across(mid), 90); const T = W.tunnelAt(P.x, P.y, 60); assert.ok(T && Math.abs(T.l) < F.hw && P.z < T.g - 45, 'inside the wall');
});

test('tunnels: nothing stands on a ramp, and traffic keeps to its own level, below and above', () => {
  for (const [name, L] of [['lamp', W.lamps], ['tree', W.trees], ['vehicle', W.vehicles.filter(v => !v.ai && v !== P.vehicle)], ['prop', W.props || []]]) {
    let n = 0; for (const o of L) { const T = W.tunnelAt(o.x, o.y); if (T && !T.lid) n++; }
    assert.equal(n, 0, `${name}s on a ramp`);
  }
  const { F } = list[0], up = at(F, F.sa - F.s0 + 100, F.hw + 20); P.x = up.x; P.y = up.y; P.z = W.terrainHeight(up.x, up.y); P.vx = P.vy = 0;
  let below = 0, wrong = 0;
  for (let i = 0; i < 1500; i++) {
    run({}, 1); if (i % 5) continue;
    for (const v of W.vehicles) {
      if (!v.ai || v.hidden || W.AIR.has(v.type)) continue; const T = W.tunnelAt(v.x, v.y); if (!T || T.deep < 20) continue;
      const z = v.z ?? W.groundZ(v.x, v.y), down = Math.abs(z - T.z) < 6, street = T.lid && Math.abs(z - T.g) < 6;
      if (down) below++; else if (!street) wrong++;
    }
  }
  assert.equal(wrong, 0, 'none between the levels'); assert.ok(below > 0, 'some go through');
});
