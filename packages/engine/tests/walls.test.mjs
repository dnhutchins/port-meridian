import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { stepVehicle, collidePair, initVehicleZ } from '#engine/physics';
import { alone } from './helpers.mjs';

// v23.6: a car deflects off a wall by its angle. The wall: the south side (y = b.y) of a building with room round it, so into it is +y.
W.buildWorld('harbor-falcon-42', { render: false });
const B = W.buildings.filter(b => !b.deck && !b.hollow && !b.station && b.w > 300 && b.top - b.base > 60 && alone(b));
const wall = B.find(b => { for (let d = 12; d < 160; d += 8) for (let t = -160; t <= 160; t += 20) { const x = b.x + b.w / 2 + t, y = b.y - d; if (W.solidAt(x, y, 8, 8, W.groundZ(x, y)) || Math.abs(W.groundZ(x, y) - W.groundZ(b.x + b.w / 2, b.y - 12)) > 4) return false; } return true; });
const TYPES = ['compact', 'sport', 'van', 'truck', 'bus'];
function drive(type, deg, sp, { f = 0, s = 0, n = 45, gap = 14, back = 0 } = {}) {
  const a = deg * Math.PI / 180, T = W.TYPES[type], reach = T.length / 2 * Math.sin(a) + T.width / 2 * Math.cos(a) + gap;
  const v = { type, x: wall.x + wall.w / 2 - back, y: wall.y - reach, a, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, speed: sp, steer: 0, throttle: f, damage: 0, body: 0, bumpCooldown: 0 };
  initVehicleZ(v); const log = [], path = [];
  for (let i = 0; i < n; i++) { stepVehicle(v, { f, s, h: 0 }, 1 / 30, { crash: (q, p) => log.push(['crash', p]), scrape: (q, p) => log.push(['scrape', p]) }); path.push({ x: v.x, y: v.y, a: v.a, vx: v.vx, vy: v.vy, speed: v.speed }); }
  return { v, log, path, deepest: Math.max(...path.map(p => Math.max(...W.vehCircles({ type, ...p }).map(c => c.r - Math.hypot(c.x - W.clamp(c.x, wall.x, wall.x + wall.w), c.y - W.clamp(c.y, wall.y, wall.y + wall.h)))))) };
}
test('walls: a sideswipe keeps most of its speed, turns away from the wall and costs the engine nothing', () => {
  assert.ok(wall, 'a wall to drive at');
  for (const type of TYPES) for (const deg of [8, 15, 25]) {
    const { v, log, path } = drive(type, deg, 200), i = path.findIndex(p => p.vy <= 0); assert.ok(i >= 0, `${type} ${deg}: it met the wall`);
    const sp = Math.hypot(path[i].vx, path[i].vy); assert.ok(sp > 120, `${type} ${deg}°: ${sp.toFixed(0)} of 200 left`);
    assert.ok(path.at(-1).a < deg * Math.PI / 180 - .03, `${type} ${deg}°: turned off the wall (${(path.at(-1).a * 57.3).toFixed(0)}°)`);
    assert.equal(v.damage, 0); assert.ok(log.every(l => l[1] < 150));
  }
});
test('walls: head on it stops hard and rolls back, further for its speed when slow', () => {
  const back = sp => { const { path } = drive('compact', 90, sp); return -Math.min(...path.map(p => p.vy)); };
  assert.ok(back(100) > 12 && back(250) > 25, `${back(100).toFixed(0)}, ${back(250).toFixed(0)}`); assert.ok(back(100) / 100 > back(250) / 250); assert.ok(back(250) < 100);
  const { v, log } = drive('compact', 90, 280); assert.ok(log[0][0] === 'crash' && log[0][1] > 150 && v.damage > 0, 'and it hurts the engine');
});
test('walls: never in or through one, at any angle, speed or time step, with the pedal down and the wheel into it', () => {
  for (const type of TYPES) for (const deg of [3, 12, 30, 45, 60, 75, 90]) for (const sp of [40, 150, 300, 410]) for (const s of [-1, 0, 1]) {
    const { deepest, path } = drive(type, deg, sp, { f: 1, s, n: 40 }); assert.ok(deepest < .6, `${type} ${deg}° ${sp} steer ${s}: ${deepest.toFixed(1)} in`);
    assert.ok(path.every(p => Number.isFinite(p.x + p.y + p.a + p.speed)));
  }
});
test('walls: a car nose against a wall can always back out and drive away', () => {
  for (const type of TYPES) for (const deg of [10, 45, 90]) {
    const { v } = drive(type, deg, 150, { f: 1, s: 1, n: 60 }), y = v.y, x = v.x; let far = 0; for (let i = 0; i < 75; i++) { stepVehicle(v, { f: -1, s: 0, h: 0 }, 1 / 30, {}); far = Math.max(far, Math.hypot(v.x - x, v.y - y)); }
    assert.ok(far > 40, `${type} ${deg}°: moved ${far.toFixed(0)}`);
  }
});
test('walls: a corner, met anywhere across the front, turns a car or stops it, never lets it in', () => {
  for (const type of TYPES) for (let off = -30; off <= 30; off += 6) for (const sp of [120, 300]) {
    const T = W.TYPES[type], v = { type, x: wall.x + off, y: wall.y - T.length / 2 - 20, a: Math.PI / 2, vx: 0, vy: sp, speed: sp, steer: 0, throttle: 1, damage: 0, body: 0, bumpCooldown: 0 }; initVehicleZ(v);
    for (let i = 0; i < 25; i++) { stepVehicle(v, { f: 1, s: 0, h: 0 }, 1 / 30, {}); for (const c of W.vehCircles(v)) assert.ok(c.r - Math.hypot(c.x - W.clamp(c.x, wall.x, wall.x + wall.w), c.y - W.clamp(c.y, wall.y, wall.y + wall.h)) < .6, `${type} ${off} ${sp}`); }
  }
});
test('walls: it slides round a corner it touches, and one put in a wall can drive out', () => {
  const D = W.buildings.find(b => b.deck && !W.solidAt(b.x + b.w + 60, b.y + b.h + 60, 40, 40, W.groundZ(b.x + b.w + 60, b.y + b.h + 60)) && Math.abs(W.groundZ(b.x + b.w + 60, b.y + b.h + 20) - W.groundZ(b.x + b.w, b.y + b.h + 20)) < 3);
  for (const [b, t] of [[wall, 'compact'], [wall, 'bus'], ...(D ? [[D, 'truck'], [D, 'compact']] : [])]) for (const a of [-.1, -.28, -.5]) {
    const T = W.TYPES[t], r = b.deck ? T.length * .42 * .78 : T.width * .55, v = { type: t, x: b.x + b.w + 1, y: b.y + b.h + r + .5, a, vx: 0, vy: 0, speed: 0, steer: 0, throttle: 0, damage: 0, body: 0, bumpCooldown: 0 }; initVehicleZ(v);
    const x = v.x; for (let i = 0; i < 90; i++) stepVehicle(v, { f: 1, s: 0, h: 0 }, 1 / 30, {}); assert.ok(v.x - x > 30, `${t} ${a}: ${(v.x - x).toFixed(1)}`);
  }
  for (const t of TYPES) for (const [dy, a] of [[-4, Math.PI / 2], [-4, -Math.PI / 2], [3, Math.PI / 2], [-6, .3]]) {
    const v = { type: t, x: wall.x + wall.w / 2, y: wall.y + dy, a, vx: 0, vy: 0, speed: 0, steer: 0, throttle: 0, damage: 0, body: 0, bumpCooldown: 0 }; initVehicleZ(v);
    const f = a > 1 ? -1 : 1, x = v.x, y = v.y; for (let i = 0; i < 90; i++) stepVehicle(v, { f, s: 0, h: 0 }, 1 / 30, {}); assert.ok(Math.hypot(v.x - x, v.y - y) > 40, `${t} ${dy} ${a}: moved ${Math.hypot(v.x - x, v.y - y).toFixed(1)}`);
  }
});
test('walls: a car hit off its middle spins, one hit square doesn\'t', () => {
  const pair = off => { const a = { type: 'compact', x: 0, y: 0, a: 0, vx: 200, vy: 0, speed: 200 }, o = { type: 'compact', x: 26, y: off, a: Math.PI / 2, vx: 0, vy: 0, speed: 0 }; collidePair(a, o); return { a, o }; };
  assert.ok(Math.abs(pair(18).o.spin || 0) > .3); assert.ok(Math.sign(pair(18).o.spin) === -Math.sign(pair(-18).o.spin));
  const h = { type: 'compact', x: 0, y: 0, a: 0, vx: 200, vy: 0, speed: 200 }, k = { type: 'compact', x: 40, y: 0, a: 0, vx: 0, vy: 0, speed: 0 }; collidePair(h, k); assert.ok(Math.abs(k.spin || 0) < 1e-6 && k.vx > 100);
});
export { drive, wall };   // (for looking at the numbers by hand)
