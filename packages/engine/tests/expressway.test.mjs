// The expressway (v25.4): a raised road that wanders round downtown, with ramps down to the streets
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { vehiclePropContacts } from '#engine/props';
import { offlineSim, put } from './helpers.mjs';

const { P, run } = offlineSim(process.env.PM_SEED);   // (PM_SEED: the same in another city)
const X = W.roadPaths.filter(r => r && r.raised), loops = X.filter(r => r.loop), ramps = X.filter(r => r.ramp);
const clear = () => { for (const v of W.vehicles) if (v !== P.vehicle && Math.hypot(v.x - P.vehicle.x, v.y - P.vehicle.y) < 1500) { v.x += 40000; v.ai = null; } };
// drive along points {x, y}, slower into bends; returns how far it got, and the most it was off its height
function drive(pts, zAt, top = 260) {
  let k = 0, off = 0, still = 0, hits = 0; const v = P.vehicle;
  for (let i = 0; i < 30 * 200 && k < pts.length - 2; i++) {
    if (i % 60 === 0) clear();
    while (k < pts.length - 1 && Math.hypot(pts[k].x - v.x, pts[k].y - v.y) < 45 + Math.abs(v.speed) * .22) k++;
    const T = pts[k], e = W.angleWrap(Math.atan2(T.y - v.y, T.x - v.x) - v.a), was = v.speed;
    run({ f: v.speed < top * (Math.abs(e) > .3 ? .45 : 1) ? 1 : 0, s: Math.max(-1, Math.min(1, e * 2.6)) }, 1);
    if (was - v.speed > 40) hits++;
    still = Math.abs(v.speed) < 5 && i > 60 ? still + 1 : 0; if (still > 90) break;
    const z = zAt(v); if (z !== null) off = Math.max(off, Math.abs(v.z - z));
  }
  return { k, n: pts.length, off, hits };
}
const line = (r, s0, s1, lat = 0) => { const o = []; for (let s = s0; s <= s1; s += 30) { const p = W.sampleRoad(r, r.loop ? s % r.len : s); o.push({ x: p.x - p.ty * lat, y: p.y + p.tx * lat }); } return o; };

test('expressway: a closed ring each way, a way on and off in both directions, high enough over every street, nothing under it', () => {
  assert.equal(loops.length, 2); for (const sd of [1, -1]) for (const on of [true, false]) assert.ok(ramps.some(r => r.side === sd && r.on === on), `side ${sd}, ${on ? 'on' : 'off'}`);
  const [L] = loops, d = L.pts.map(p => Math.hypot(p.x, p.y)); assert.ok(Math.max(...d) - Math.min(...d) > 1200, 'it wanders');
  for (const r of X) for (let k = 1; k < r.pts.length; k++) { assert.ok(Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].y - r.pts[k - 1].y) < 30); assert.ok(Math.abs(r.z[k] - r.z[k - 1]) < 2.8, 'not too steep'); }
  let low = 0, built = 0;
  for (const r of X) for (let k = 0; k < r.pts.length; k += 2) { const p = r.pts[k], rise = r.z[k] - W.terrainHeight(p.x, p.y); if (W.hitBuilding(p.x, p.y, 4, 4)) built++; if (r.loop || rise > 5) { const s = W.nearestRoadSample(p.x, p.y, 90); if (s && !W.roadPaths[s.ri].raised && Math.hypot(s.x - p.x, s.y - p.y) < s.half && rise < 48) low++; } }
  assert.equal(low, 0, 'streets with too little room'); assert.equal(built, 0, 'houses in the way');
  for (const p of loops.find(r => r.piers).piers) { const s = W.nearestRoadSample(p.x, p.y, 90); assert.ok(!s || W.roadPaths[s.ri].raised || Math.hypot(s.x - p.x, s.y - p.y) > s.half + 10, 'a column in the street'); }
});

test('expressway: a car goes all the way round, each way, without touching a wall', () => {
  for (const r of loops) {
    const a = W.sampleRoad(r, 0), h = Math.atan2(a.ty, a.tx), lat = r.width * .2; put(P, a.x - a.ty * lat, a.y + a.tx * lat, h); P.vehicle.z = W.raisedZ(r, 0) + 3;
    const g = drive(line(r, 60, r.len + 60, lat), v => { const H = W.raisedAt(v.x, v.y, v.z); return H ? H.z + 2.9 : -1e3; });
    assert.ok(g.k >= g.n - 3, `got to ${g.k} of ${g.n}`); assert.ok(g.off < 8, `off by ${g.off.toFixed(1)}`); assert.equal(g.hits, 0, 'hit something');
  }
});

test('expressway: every ramp can be driven: up from its street, or down to it', () => {
  for (const r of ramps) {
    const st = r.junctions.find(j => !W.roadPaths[j.to].raised), dk = r.junctions.find(j => W.roadPaths[j.to].raised), L = W.roadPaths[dk.to], o = W.roadPaths[st.to];
    const ring = r.on ? line(L, dk.ts + 60, dk.ts + 700, L.width * .2) : line(L, dk.ts - 500 + L.len, dk.ts - 60 + L.len, L.width * .2), own = line(r, 30, r.len - 10);
    const e = W.sampleRoad(o, st.ts), pts = r.on ? [...own, ...ring] : [...ring, ...own, { x: e.x, y: e.y }], p0 = pts[0], p1 = pts[2];
    put(P, p0.x, p0.y, Math.atan2(p1.y - p0.y, p1.x - p0.x)); if (!r.on) P.vehicle.z = W.raisedZ(L, (dk.ts - 500 + L.len) % L.len) + 3;
    const g = drive(pts, () => null, 170), v = P.vehicle, up = v.z - W.terrainHeight(v.x, v.y);
    assert.ok(g.k >= g.n - 3, `${r.on ? 'on' : 'off'} ${r.side}: got to ${g.k} of ${g.n}`); assert.ok(r.on ? up > 50 : up < 8, `ended ${up.toFixed(0)} up`); assert.equal(g.hits, 0, `${r.on ? 'on' : 'off'} ${r.side}: hit something`);
  }
});

test('expressway: traffic goes round on it, up and down its ramps and under it, each car on its own level; off an overpass it is on the street again', () => {
  const L = loops[0], p = W.sampleRoad(L, L.len * .3); put(P, p.x + 400, p.y, 0); P.vehicle.z = undefined; run({ hb: true }, 30);
  let up = 0, moved = 0, under = 0; const wrong = new Set(), was = new Map();
  for (let i = 0; i < 1800; i++) {
    run({ hb: true }, 1); if (i % 10) continue;
    for (const v of W.vehicles) {
      if (!v.ai || v.ai.exit || v.ai.stun > 0 || v.hidden) continue; const r = W.roadPaths[v.ai.ri], z = v.z ?? W.groundZ(v.x, v.y);
      if (r.raised) { up++; if (Math.abs(z - W.raisedZ(r, v.ai.s)) > 4) wrong.add('raised'); if (was.has(v) && Math.abs(v.ai.s - was.get(v)) > 5) moved++; was.set(v, v.ai.s); continue; }
      if (W.raisedHits(v.x, v.y).some(h => h.rise > 48)) under++;
      if (!r.ist && !r.ramp && !W.overAt(v.x, v.y, 30) && !W.tunnelAt(v.x, v.y, 30) && Math.abs(z - W.groundZ(v.x, v.y)) > 5) wrong.add(`${r.kind} ${r.overs ? 'over' : r.tunnels ? 'tunnel' : ''}`);
    }
  }
  assert.deepEqual([...wrong], []); assert.ok(up > 100 && moved > up * .5, `on it ${up}, moving ${moved}`); assert.ok(under > 0, 'and under it');
});

test('expressway: a lamp or a bin in the street under the deck is not in the way up there', () => {
  const under = W.PROPS.filter(p => p.k !== 'signal' && W.raisedHits(p.x, p.y).some(h => h.r.loop && h.rise > 48)); assert.ok(under.length > 0, 'some stand under it');
  for (const p of under.slice(0, 40)) {
    const h = W.raisedHits(p.x, p.y).find(o => o.r.loop && o.rise > 48), at = z => { let n = 0; vehiclePropContacts({ type: 'compact', x: p.x, y: p.y, a: 0, z }, () => false, q => { if (q === p) n++; }); return n; };
    assert.equal(at(h.z), 0, `${p.k} from the deck`); assert.equal(at(h.g), 1, `${p.k} from the street`);
  }
});
