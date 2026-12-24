import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { createPolice, starsFor, hideTime, STAR_HEAT, UNITS } from '#kits/police';

// v24.1: the police kit with a cartridge of nothing else (docs/LOOKS-AND-ROBBERS-DESIGN.md)
const SEED = 'harbor-falcon-42';
function game() {
  W.buildWorld(SEED, { render: false }); const out = [], caught = []; let force = null;
  const cart = { id: 'toy', name: 'Toy', api: 1, createSim(E) { force = createPolice(E, { car: { mark: 'LAW' }, caught: P => caught.push(P.id) }); return { tick: force.tick, status: force.status, yields: force.yields }; } };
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
  const b = W.buildings.find(q => W.interiorKindOf(q) === 'office' && W.doorsOf(q).length), d = W.doorPost(b); Object.assign(P, { x: d.x, y: d.y, z: undefined }); run(.1); force.report(P, 62, 'x', { alarm: true }); P.inside = { id: b.id, b, I: W.interiorFor(b, W.doorsOf(b)[0]) };
  Object.assign(P, { ix: 0, iy: 0 }); assert.ok(run(40, () => force.units.some(u => Math.hypot(u.v.x - d.x, u.v.y - d.y) < 500)) !== null); const at = w.unseen; run(1); assert.ok(Math.abs(w.unseen - at) < .05 || !w.level, 'the clock stands still');
});

test('the traffic makes way for a siren, and the same seed gives the same chase', () => {
  const play = () => { const g = game(); g.force.report(g.P, 130, 'x', { alarm: true }); g.run(6); const u = g.force.units.find(q => q.state === 'chase'); u.v.speed = 200; const o = { x: u.v.x + 100, y: u.v.y }; assert.equal(g.force.yields(o), true); assert.equal(g.force.yields({ x: u.v.x + 900, y: u.v.y + 900 }) && g.force.units.length < 2, false); return g.force.units.map(q => [q.state, q.v.x, q.v.y, q.v.a]); };
  assert.deepEqual(play(), play());
});
