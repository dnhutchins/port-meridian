import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { startBody } from '#engine/car-body';
import { initVehicleZ } from '#engine/physics';
import { FUSE, FUSE_MORE, FARE_HOME } from '#engine/fire';
import { createSim } from '../src/sim.js';

// v25.15: a car on its roof or side, or smashed up, burns and then explodes. On the first runway, with nobody else about.
W.buildWorld('harbor-falcon-42', { render: false });
const R = W.layoutAt(0, 0).RUNWAYS[0], at = { x: R.x + R.w / 2, y: R.y + R.h / 2 }, dt = 1 / 30;
function game(cart = {}) {
  W.vehicles.splice(0); W.vehicleById.clear(); W.peds.splice(0); const out = [];
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(11), cartridge: { createSim: () => cart } }), P = sim.addPlayer({ id: 'me', cash: 5000 });
  P.cash = 5000; Object.assign(P, { x: at.x + 900, y: at.y, z: undefined });
  const car = (type = 'compact', dx = 0, dy = 0, o = {}) => { const v = W.addVehicle(type, at.x + dx, at.y + dy, 0); Object.assign(v, { damage: 0, body: 0 }, o); initVehicleZ(v); return v; };
  let q = 0; const run = (secs, until) => { for (let i = 0; i < secs * 30; i++) { sim.queueCmds('me', [{ q: ++q, dt, f: 0, s: 0, h: 0 }]); sim.tick(dt); if (until?.()) return i / 30; } return null; };
  const tip = v => { v.roll = 3; v.z += 24; startBody(v); }, sit = v => { v.driver = 'me'; v.occupied = true; P.vehicle = v; }, said = k => out.filter(m => m.t === 'fx' && m.k === k), told = () => out.filter(m => m.t === 'toast' || m.text || m.msg).map(m => m.text || m.msg || '').join('\n');
  return { sim, P, car, run, tip, sit, said, told, out };
}
test('fire: a car on its roof catches fire, and explodes 4 to 5 seconds later', () => {
  for (let i = 0; i < 4; i++) {
    const g = game(), v = g.car(); g.tip(v); const lit = g.run(8, () => v.fire !== undefined); assert.ok(lit !== null && lit < 4, `lit after ${lit} s`); assert.equal(g.said('fire').length, 1);
    const t = g.run(8, () => v.burnt); assert.ok(t >= FUSE - .1 && t <= FUSE + FUSE_MORE + .1, `${t} s`); assert.equal(g.said('explode').length, 1); assert.ok(!v.over && v.fire === undefined && v.damage === 1);
    assert.equal(g.run(12, () => v.fire !== undefined), null, 'once'); assert.ok(W.vehicles.includes(v), 'a shell is left');
  }
});
test('fire: a smashed-up car burns too; a dented one, one on a hook and an aircraft don’t', () => {
  const g = game(), a = g.car('van', 0, 0, { damage: 1 }), b = g.car('compact', 400, 0, { damage: .9 }), c = g.car('compact', 800, 0, { damage: 1, towed: true }), d = g.car('plane', -900, 0, { damage: 1 });
  g.run(1); assert.ok(a.fire > 0); for (const v of [b, c, d]) assert.equal(v.fire, undefined, v.type); g.run(6); assert.ok(a.burnt && !b.burnt && !c.burnt && !d.burnt);
});
test('fire: back on its wheels in time it doesn’t burn', () => {
  const g = game(), v = g.car(); v.roll = .9; v.z += 8; startBody(v); g.run(6); assert.ok(!v.rb && v.fire === undefined && !v.over);
});
test('fire: the blast throws what is near, sets the nearest alight, and leaves what is far alone', () => {
  const g = game(), v = g.car('sport', 0, 0, { damage: 1 }), near = g.car('compact', 0, 26), mid = g.car('compact', 0, -95), far = g.car('compact', 0, 460), y = near.y, m = mid.y;
  g.run(7, () => v.burnt); g.run(.6); assert.ok(near.fire !== undefined, 'the one beside it burns'); assert.ok(near.y > y + 8, `thrown ${near.y - y}`); assert.ok(mid.y < m - 1 && mid.fire === undefined && mid.damage < 1); assert.ok(far.damage === 0 && Math.abs(far.y - at.y - 460) < 1);
  g.run(7, () => near.burnt); assert.ok(near.burnt, 'and goes up in its turn'); g.run(14); assert.ok(!far.burnt && W.vehicles.filter(q => q.burnt).length <= 3, 'it stops somewhere: ' + W.vehicles.filter(q => q.burnt).map(q => q.type + ' ' + (q.x - at.x).toFixed() + ' ' + (q.y - at.y).toFixed()).join(', '));
});
test('fire: whoever is in it or beside it is out cold, wakes a few streets away and pays; farther off, only thrown', () => {
  let told = 0; const g = game({ wasted: () => told++ }), v = g.car('compact', 0, 0, { damage: 1 }); g.sit(v); g.run(7, () => v.burnt);
  assert.ok(g.P.dead > 0 && !g.P.vehicle && told === 1); assert.equal(g.said('wasted').length, 1); const x = g.P.x, y = g.P.y; g.run(1); assert.ok(g.P.x === x && g.P.y === y, 'nothing you do then counts');
  g.run(6, () => !g.P.dead); const d = Math.hypot(g.P.x - x, g.P.y - y); assert.ok(d > 400 && d < 6500, `${d.toFixed(0)} away`); assert.equal(g.P.cash, 5000 - FARE_HOME); assert.ok(!W.hitBuilding(g.P.x, g.P.y, 6, 6)); assert.ok(!g.P.hidden);
  const h = game(), w = h.car('compact', 0, 0, { damage: 1 }); Object.assign(h.P, { x: at.x, y: at.y + 85, z: undefined }); h.run(7, () => w.burnt); assert.ok(!h.P.dead && h.said('thrown').length === 1 && h.P.vy > 20);
  const s = game({ spares: () => true }), q = s.car('compact', 0, 0, { damage: 1 }); Object.assign(s.P, { x: at.x, y: at.y + 25, z: undefined }); s.run(7, () => q.burnt); assert.ok(!s.P.dead, 'a scene is left in peace');
});
test('fire: out in time and away, you watch it', () => {
  const g = game(), v = g.car(); g.sit(v); g.tip(v); g.run(8, () => v.fire !== undefined); g.sim.interact('me'); assert.equal(g.P.vehicle, null, 'you can get out of a car on its roof'); g.sim.interact('me'); assert.equal(g.P.vehicle, null, 'and not back in');
  Object.assign(g.P, { x: at.x + 600, y: at.y }); g.run(7, () => v.burnt); assert.ok(v.burnt && !g.P.dead); g.P.x = v.x + 22; g.P.y = v.y; g.sim.interact('me'); assert.equal(g.P.vehicle, null, 'a burnt shell is no car');
});
test('fire: a driver of the traffic’s gets out; a car of yours is rebuilt, at a price', () => {
  const g = game(), r = W.roadPaths.find(q => q && !q.raised && q.len > 600 && !q.tunnels && !q.overs), p = W.sampleRoad(r, 300), v = W.addVehicle('compact', p.x, p.y, 0); Object.assign(v, { damage: 0, body: 0, ai: { ri: r.index, s: 300, dir: 1, lat: 0, speed: 0, cruise: 0, wait: 0, stun: 0, cool: 0, honk: 0 } }); initVehicleZ(v);
  Object.assign(g.P, { x: v.x + 500, y: v.y, z: undefined }); const near = () => W.peds.filter(q => Math.hypot(q.x - v.x, q.y - v.y) < 30 && q.down > 0).length; assert.equal(near(), 0); v.damage = 1; g.run(.1); assert.ok(!v.ai && v.fire !== undefined); assert.equal(near(), 1);
  const h = game(), c = h.car('sport', 0, 0, { damage: 1, owner: 'me' }); h.P.garage.push({ type: 'sport', color: c.color }); h.P.ownedCarId = c.id; h.run(7, () => c.burnt); assert.ok(h.P.cash < 5000 && h.P.garage.length === 1 && h.P.ownedCarId === null && !c.owner);
});
test('fire: an explosion you caused is laid at your door', () => {
  const laid = [], g = game({ exploded: (v, P) => laid.push(P && P.id) }), v = g.car('compact', 0, 0, { damage: 1, blame: 'me' }); g.run(7, () => v.burnt); assert.deepEqual(laid, ['me']);
});
