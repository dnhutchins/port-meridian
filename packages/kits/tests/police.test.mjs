import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { createPolice, starsFor, hideTime, STAR_HEAT, UNITS } from '#kits/police';

// v24.1: the police kit with a cartridge of nothing else (docs/LOOKS-AND-ROBBERS-DESIGN.md)
const SEED = 'harbor-falcon-42';
function game() {
  W.buildWorld(SEED, { render: false }); const out = [], caught = []; let force = null;
  const cart = { id: 'toy', name: 'Toy', api: 1, createSim(E) { force = createPolice(E, { car: { mark: 'LAW' }, caught: P => caught.push(P.id) }); return { tick: force.tick, status: force.status, yields: force.yields, horn: force.horn }; } };
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(5), cartridge: cart }), P = sim.addPlayer({ id: 1, profile: { cash: 900 } });
  for (let i = 0; i < 30; i++) sim.tick(1 / 30);
  return { sim, P, out, force, caught, run(s, until) { for (let i = 0; i < s * 30; i++) { sim.tick(1 / 30); if (until?.()) return i / 30; } return null; } };
}
const alone = () => { for (const p of W.peds) p.hidden = true; };

test('stars: what weighs what, and how long each takes to lose', () => {
  assert.deepEqual([0, 19, 20, 60, 120, 200, 300, 999].map(starsFor), [0, 0, 1, 2, 3, 4, 5, 5]); assert.equal(STAR_HEAT.length, UNITS.length);
  assert.equal(hideTime(1), 11.5); assert.equal(hideTime(5), 25.5);
});

test('a crime counts when it is seen or an alarm goes', () => {
  const { P, force, out } = game(); for (const u of force.units.slice()) u.v.x += 1e5; alone();
  assert.equal(force.report(P, 30, 'Whistling'), false, 'nobody about'); assert.equal(force.level(P), 0);
  const p = W.peds[0]; Object.assign(p, { hidden: false, down: 0, x: P.x + 100, y: P.y });
  assert.equal(force.report(P, 30, 'Whistling', { police: true }), false, 'a passer-by, and only police would mind');
  assert.equal(force.report(P, 30, 'Whistling'), true); assert.equal(force.level(P), 1); assert.ok(out.some(m => m.k === 'stars' && m.level === 1 && m.what === 'Whistling'));
  p.hidden = true; assert.equal(force.report(P, 100, 'Singing', { alarm: true }), true, 'an alarm'); assert.equal(force.level(P), 3);
});

test('they come by road, hold whoever stands still, and call it an arrest; then go back to the traffic', () => {
  const { sim, P, force, caught, run } = game(); force.report(P, 62, 'x', { alarm: true });
  const t = run(45, () => caught.length); assert.ok(t !== null && t > 4, `arrested after ${t} s`); assert.equal(force.level(P), 0); assert.equal(sim.statusFor(1).police, undefined);
  const mine = force.units.filter(u => u.v.driver); assert.ok(mine.length >= 1 && mine.every(u => u.v.mark === 'LAW'));
  run(.2); assert.ok(mine.every(u => u.v.bar === 'off'), 'their lights go off'); run(25, () => mine.some(u => u.state === 'patrol')); assert.ok(mine.some(u => u.state === 'patrol' && u.v.ai || !W.vehicles.includes(u.v)), 'one is a patrol car now');
});

test('out of sight long enough, the stars go one at a time; inside with them at the door, the clock stands still', () => {
  const { P, force, run, out } = game(); force.report(P, 62, 'x', { alarm: true }); const w = force.wantedOf(P);
  run(15, () => force.units.some(u => u.state === 'chase'));
  // far off, on a road of its own: they look where it was
  const S = W.roadSpotNear(P.x, P.y, 4500, 7000, W.rngFactory(3), 200); Object.assign(P, { x: S.p.x, y: S.p.y, z: undefined }); w.unseen = 0; for (const u of force.units) { u.sees = false; u.look = .2; }
  const first = run(40, () => force.level(P) < 2); assert.ok(first > hideTime(2) * .9, `the first star after ${first} s`); assert.ok(run(40, () => !force.level(P)) !== null); assert.ok(out.some(m => m.k === 'stars' && m.level === 0));
  const b = W.buildings.find(q => W.interiorKindOf(q) === 'office' && W.doorsOf(q).length && W.nearestRoadSample(W.doorPost(q).x, W.doorPost(q).y, 300)), d = W.doorPost(b); Object.assign(P, { x: d.x, y: d.y, z: undefined }); run(.1); force.report(P, 62, 'x', { alarm: true }); P.inside = { id: b.id, b, I: W.interiorFor(b, W.doorsOf(b)[0]) };
  Object.assign(P, { ix: 0, iy: 0 }); assert.ok(run(40, () => force.units.some(u => Math.hypot(u.v.x - d.x, u.v.y - d.y) < 500)) !== null); const at = w.unseen; run(1); assert.ok(Math.abs(w.unseen - at) < .05 || !w.level, 'the clock stands still');
});

test('the traffic makes way for a siren, and the same seed gives the same chase', () => {
  const play = () => { const g = game(); g.force.report(g.P, 130, 'x', { alarm: true }); g.run(6); const u = g.force.units.find(q => q.state === 'chase'); u.v.speed = 200; const o = { x: u.v.x + 100, y: u.v.y }; assert.equal(g.force.yields(o), true); assert.equal(g.force.yields({ x: u.v.x + 900, y: u.v.y + 900 }) && g.force.units.length < 2, false); return g.force.units.map(q => [q.state, q.v.x, q.v.y, q.v.a]); };
  assert.deepEqual(play(), play());
});

// v24.2: four stars, five stars, and a police car of your own
const STEP = 1 / 30;
function onRoad(g, len = 3500) {   // at the wheel on a long road, going along it at a steady speed
  const S = W.roadSpotNear(g.P.x, g.P.y, 300, 12000, W.rngFactory(4), 2000, r => r.len > len && !r.ist && !r.ramp && r.kind !== 'lane'), r = S.r, s = 200, p = W.sampleRoad(r, s);
  const v = W.vehicles.find(q => q.dormant && q.type === 'compact' && !q.sale); if (g.P.vehicle) g.sim.interact(1); Object.assign(g.P, { x: v.x + 20, y: v.y, z: undefined }); g.sim.interact(1); assert.equal(g.P.vehicle, v);
  let at = s; const put = () => { const q = W.sampleRoad(r, at); Object.assign(v, { x: q.x, y: q.y, a: Math.atan2(q.ty, q.tx), z: undefined, vx: q.tx * 200, vy: q.ty * 200, speed: 200 }); }; put();
  return { r, v, p, go(sec, until) { for (let i = 0; i < sec * 30; i++) { at = Math.min(r.len - 100, at + 200 * STEP); put(); g.sim.tick(STEP); if (until?.()) return true; } return false; } };
}

test('four stars: a roadblock on the road ahead, out of sight, with a way past it; one can be driven away', () => {
  const g = game(), { P, force, out, sim } = g, R = onRoad(g); force.report(P, 130, 'x', { alarm: true }); R.go(5); assert.equal(force.blocks.length, 0, 'not for three stars');
  force.report(P, 80, 'x', { alarm: true }); assert.equal(force.level(P), 4); let far = 0; assert.ok(R.go(60, () => { if (force.blocks.length && !far) far = Math.hypot(force.blocks[0].x - R.v.x, force.blocks[0].y - R.v.y); return far; }), 'one is put up'); assert.ok(far > 650, `${far} away`);
  assert.ok(out.some(m => m.k === 'roadblock')); const B = force.blocks[0]; assert.ok(B.cars.length >= 1 && B.cars.every(c => c.bar === 'on' && c.mark === 'LAW' && force.isUnit(c)));
  // the way past: a car's width clear at the gap
  const gx = B.x - B.ty * B.gap, gy = B.y + B.tx * B.gap; assert.ok(!W.hitBuilding(gx, gy, 12, 12)); for (const c of B.cars) assert.ok(W.vehCircles(c).every(q => Math.hypot(q.x - gx, q.y - gy) - q.r > 9), 'clear of the cars');
  const T = { x: B.x + B.tx * 900, y: B.y + B.ty * 900 }, from = { x: B.x - B.tx * 200, y: B.y - B.ty * 200 };
  assert.equal(force.through(from, from), null); const q = force.through(from, T); assert.ok(Math.hypot(q.x - gx, q.y - gy) < 80, 'a unit steers for the gap');
  P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; const c = B.cars[0]; Object.assign(P, { x: c.x + 22, y: c.y, z: undefined }); sim.interact(1); assert.ok(P.vehicle?.mark, 'taken'); sim.tick(STEP); assert.ok(!B.cars.includes(P.vehicle) && P.vehicle.bar === 'off');
  force.forget(P); Object.assign(P.vehicle, { x: P.vehicle.x + 9000 }); g.run(15); assert.equal(force.blocks.length, 0, 'cleared away');
});

test('five stars: the helicopter comes, finds whoever stands in the open, loses them under a roof, and flies home', () => {
  const g = game(), { P, force, out, run } = g; force.report(P, 62, 'x', { alarm: true }); run(1); assert.equal(force.air.v, null);
  force.report(P, 300, 'x', { alarm: true }); run(.1); const v = force.air.v; assert.ok(v && v.type === 'heli' && out.some(m => m.k === 'heli')); assert.ok(Math.hypot(v.x - P.x, v.y - P.y) > 1500, 'from far off');
  // (nobody else to see them, or to arrest them)
  const alone = () => { for (const u of force.units) { u.v.x += 3e5; u.sees = false; u.look = 9; } }, w = force.wantedOf(P); let seen = null, low = Infinity;
  for (let i = 0; i < 30 * 25; i++) { alone(); w.unseen = 0; w.hold = 0; g.sim.tick(STEP); const b = W.roofAt(v.x, v.y); if (b) low = Math.min(low, W.groundZ(v.x, v.y) + v.alt - b.top); if (force.air.seen) { seen = i / 30; break; } }
  assert.ok(seen !== null && seen > 3, `found after ${seen} s`); assert.ok(low > 0, 'over the roofs'); alone(); g.sim.tick(STEP); assert.equal(w.seen, true, 'and so they all know'); assert.equal(g.sim.statusFor(1).police.air.on, true); assert.ok(!v.pilotless && W.vehicles.includes(v));
  // in under a roof: a parking deck's lowest level, or any building's
  const b = W.buildings.filter(q => W.roofAt(q.x + q.w / 2, q.y + q.h / 2) === q && q.top > W.groundZ(q.x, q.y) + 40)[0]; assert.ok(b); Object.assign(P, { x: b.x + b.w / 2, y: b.y + b.h / 2, z: W.groundZ(b.x, b.y), vx: 0, vy: 0 });
  Object.assign(v.spot, { x: P.x, y: P.y }); Object.assign(v, { x: P.x + 50, y: P.y }); force.air.tick(STEP, P, w); assert.equal(force.air.seen, false, 'not through a roof');
  // up in an aircraft it comes up after you
  const h = W.vehicles.find(q => q.type === 'heli' && q !== v); assert.ok(h, 'one at the airport'); {
    P.vehicle = h; h.driver = 1; h.occupied = true; const hold = () => { Object.assign(h, { x: b.x - 900, y: b.y - 900, vx: 0, vy: 0, speed: 0 }); h.alt = 900 - W.groundZ(h.x, h.y); };
    let up = false; for (let i = 0; i < 30 * 25 && !up; i++) { hold(); w.last = { x: h.x, y: h.y }; w.unseen = 0; force.air.tick(STEP, P, w); up = force.air.seen && v.alt > 600; } assert.ok(up, 'followed into the air'); P.vehicle = null; h.driver = null; h.occupied = false;
  }
  force.forget(P); run(9); assert.equal(v.spot.on, false); assert.ok(run(30, () => !force.air.v) !== null, 'gone'); assert.ok(!W.vehicles.includes(v));
});

test('a police car taken: its horn is the siren, the traffic makes way, and it stops when nobody drives it', () => {
  const g = game(), { sim, P, force, out } = g, v = W.vehicles.find(q => q.dormant && q.type === 'compact' && !q.sale); Object.assign(v, { mark: 'LAW', bar: 'off' }); Object.assign(P, { x: v.x + 20, y: v.y, z: undefined }); sim.interact(1); assert.equal(P.vehicle, v);
  sim.horn(1); assert.equal(v.bar, 'on'); assert.ok(!out.some(m => m.k === 'horn' && !m.soft)); v.speed = 200; const near = { x: v.x + 100, y: v.y, speed: 0 }; assert.equal(force.yields(near), true); assert.equal(force.yields(v), false, 'not for itself'); v.speed = 0;
  sim.horn(1); assert.equal(v.bar, 'off'); assert.equal(force.yields(near), false); sim.horn(1); sim.interact(1); assert.equal(P.vehicle, null); g.run(.1); assert.equal(v.bar, 'off');
});

test('a tunnel hides you from the street above it, not from a car down there with you (v25.2)', () => {
  const { P, force, run, sim } = game(), F = W.roadPaths.filter(r => r && r.tunnels).flatMap(r => r.tunnels)[0]; assert.ok(F, 'a tunnel in this city'); alone();
  force.report(P, 62, 'x', { alarm: true }); assert.ok(run(20, () => force.units.length) !== null, 'a unit'); const u = force.units[0], m = F.pts[(F.ka + F.kb) >> 1], q = F.pts[((F.ka + F.kb) >> 1) + 5];
  const look = z => {   // the unit stands there, on that level, and looks
    if (P.vehicle) { P.vehicle.driver = null; P.vehicle = null; } P.inside = null; Object.assign(P, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0 });
    for (const o of force.units) if (o !== u) { o.v.x += 3e5; o.sees = false; o.look = 9; } Object.assign(u.v, { x: q.x, y: q.y, z, vx: 0, vy: 0, speed: 0 }); u.look = 0; sim.tick(STEP); return u.sees;
  };
  assert.equal(look(q.g), false, 'not through the lid'); assert.equal(look(q.z), true, 'in the tunnel');
});

test('the expressway hides you from the street under it, and nobody arrests you through it (v25.4)', () => {
  const { P, force, run, sim } = game(), L = W.roadPaths.find(r => r && r.raised && r.loop && r.side === 1); assert.ok(L, 'an expressway in this city'); alone();
  force.report(P, 62, 'x', { alarm: true }); assert.ok(run(20, () => force.units.length) !== null, 'a unit'); const u = force.units[0], w = force.wantedOf(P);
  let s = L.len * .3; while (W.raisedZ(L, s) - W.terrainHeight(W.sampleRoad(L, s).x, W.sampleRoad(L, s).y) < 56) s += 40; const m = W.sampleRoad(L, s), q = W.sampleRoad(L, s + 60), top = W.raisedZ(L, s), low = W.groundZ(q.x, q.y);
  const look = (pz, uz, n = 1) => { for (let i = 0; i < n; i++) {
    if (P.vehicle) { P.vehicle.driver = null; P.vehicle = null; } P.inside = null; Object.assign(P, { x: m.x, y: m.y, z: pz, vx: 0, vy: 0 });
    for (const o of force.units) if (o !== u) { o.v.x += 3e5; o.sees = false; o.look = 9; } Object.assign(u.v, { x: q.x, y: q.y, z: uz, vx: 0, vy: 0, speed: 0 }); u.look = 0; sim.tick(STEP); } return u.sees; };
  assert.equal(look(top, low), false, 'you up, them under it'); assert.equal(look(W.groundZ(m.x, m.y), W.raisedZ(L, s + 60)), false, 'you under it, them up'); assert.equal(look(top, W.raisedZ(L, s + 60)), true, 'both up'); assert.equal(w.last.z !== undefined, true, 'and they know you are up there');
  w.hold = 0; look(top, low, 30); assert.equal(w.hold, 0, 'not held from below');
});
