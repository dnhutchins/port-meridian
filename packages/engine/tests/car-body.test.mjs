import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { stepVehicle, stepLoose, initVehicleZ, collidePair, vehicleFloorZ } from '#engine/physics';
import { startBody, strike, SHAPE, G, KERB } from '#engine/car-body';

// v25.15: a car is a rigid body whenever its wheels aren't flat on the ground. The place: the first runway, level and wide.
W.buildWorld('harbor-falcon-42', { render: false });
const R = W.layoutAt(0, 0).RUNWAYS[0], ROAD = Object.keys(SHAPE), dt = 1 / 30;
const car = (type, o = {}) => { const v = { type, x: R.x + R.w / 2, y: R.y + R.h / 2, a: 0, vx: 0, vy: 0, speed: 0, steer: 0, throttle: 0, damage: 0, body: 0, bumpCooldown: 0, ...o }; initVehicleZ(v); return v; };
const drive = (v, cmd, n, each) => { for (let i = 0; i < n; i++) { stepVehicle(v, cmd, dt, {}); if (each?.(v, i)) return i; } return n; };
const rest = (v, secs = 12) => { for (let i = 0; i < secs * 30; i++) { stepLoose(v, dt); if (!v.rb || v.rb.rest > .6) return i / 30; } return null; };
const flat = v => Math.abs(vehicleFloorZ(v) - W.playerGround(v.x, v.y, v.z).g);

test('body: driving is as it was: speed, braking and turning with a body match those without, within 5%', () => {
  for (const type of ROAD) for (const [name, plan] of [['pull away', [[{ f: 1, s: 0 }, 60]]], ['brake', [[{ f: 1, s: 0 }, 90], [{ f: -1, s: 0 }, 12]]], ['a gentle bend', [[{ f: 1, s: 0 }, 60], [{ f: 1, s: .3 }, 40]]]]) {
    const run = forced => { const v = car(type); for (const [cmd, n] of plan) drive(v, cmd, n, q => { if (forced) { startBody(q); q.rb.calm = 0; } }); return v; };
    const a = run(false), b = run(true), top = W.TYPES[type].max;
    assert.ok(Math.abs(a.speed - b.speed) < top * .05, `${type}, ${name}: ${a.speed.toFixed(0)} and ${b.speed.toFixed(0)}`);
    assert.ok(Math.abs(W.angleWrap(a.a - b.a)) < .12, `${type}, ${name}: turned ${a.a.toFixed(2)} and ${b.a.toFixed(2)}`);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 5 + .05 * Math.hypot(a.x - R.x - R.w / 2, a.y - R.y - R.h / 2), `${type}, ${name}: ${Math.hypot(a.x - b.x, a.y - b.y).toFixed(0)} apart`);
  }
});
test('body: flat out round the tightest corner a car stays on its wheels', () => {
  for (const type of ['compact', 'sport', 'pickup', 'bus']) { const v = car(type); drive(v, { f: 1, s: 0 }, 90); let least = 1; drive(v, { f: 1, s: 1 }, 45, q => { if (q.rb) least = Math.min(least, q.rb.u[2]); }); assert.ok(least > .9, `${type}: ${least.toFixed(2)}`); }
});
test('body: a car on level ground needs none, and gets rid of one it was given', () => {
  const v = car('compact'); drive(v, { f: 1, s: 0 }, 60); assert.ok(!v.rb);
  startBody(v); drive(v, { f: 0, s: 0 }, 40); assert.ok(!v.rb && !v.air && flat(v) < .5);
});
test('body: struck hard in the side it rolls over; a light knock does not do it', () => {
  for (const type of ['compact', 'sport', 'pickup']) for (const [dv, over] of [[40, false], [230, true]]) {
    const v = car(type, { vx: 80, speed: 80 }); v.vy += dv; strike(v, 0, dv, { x: v.x, y: v.y - W.TYPES[type].width / 2 }, 4.2, .24);
    let least = 1; for (let i = 0; i < 150 && v.rb; i++) { stepLoose(v, dt); if (v.rb) least = Math.min(least, v.rb.u[2]); }
    assert.equal(least < .2, over, `${type} at ${dv}: ${least.toFixed(2)}`);
  }
});
test('body: a van run into another car broadside can put it over, with the speed shared by weight', () => {
  const a = car('truck', { vx: 205, speed: 205 }), o = car('compact', { x: R.x + R.w / 2 + 48, a: Math.PI / 2 }), m = v => W.TYPES[v.type].mass, p = m(a) * a.vx; let least = 1, hit = 0;
  for (let i = 0; i < 120; i++) { hit = Math.max(hit, collidePair(a, o)); if (i === 0 || (hit && !a.seen)) { if (hit) { a.seen = 1; assert.ok(Math.abs(m(a) * a.vx + m(o) * o.vx - p) < p * .02, 'nothing gained'); } } stepVehicle(a, { f: 0, s: 0 }, dt, {}); stepLoose(o, dt); if (o.rb) least = Math.min(least, o.rb.u[2]); }
  assert.ok(hit > 100 && least < .3, `${hit.toFixed(0)}, ${least.toFixed(2)}`);
});
test('body: dropped any way up it falls, comes to rest and lies on the ground', () => {
  for (const type of ROAD) for (const [pitch, roll] of [[0, 3], [-1.4, .2], [0, 1.5], [1.3, 0], [.4, -2.2]]) {
    const v = car(type, { vx: 120, speed: 120 }); Object.assign(v, { pitch, roll }); v.z += 45; startBody(v); const t = rest(v);
    assert.ok(t !== null, `${type} ${pitch} ${roll}: still moving`); if (!v.rb) continue;
    const S = SHAPE[type], u = v.rb.u[2]; assert.ok(flat(v) < S.h * .8 + 2, `${type}: ${flat(v).toFixed(1)} off`); assert.equal(!!v.over, u < .5);
    for (const k of ['x', 'y', 'z', 'a', 'pitch', 'roll', 'vx', 'vy', 'vz']) assert.ok(Number.isFinite(v[k]), k);
  }
});
test('body: it falls as anything falls, and its angles give back its axes', () => {
  const v = car('compact'); v.z += 200; v.pitch = .2; v.roll = -.7; const z = v.z; startBody(v); for (let i = 0; i < 24; i++) stepLoose(v, dt);
  const t = 24 * dt; assert.ok(v.air && Math.abs(z - v.z - G * t * t / 2) < 6, `${(z - v.z).toFixed(1)} in ${t} s`);
  const { f, r, u } = v.rb; assert.ok(Math.abs(f[0] * r[0] + f[1] * r[1] + f[2] * r[2]) < 1e-9 && Math.abs(Math.hypot(...u) - 1) < 1e-9);
  assert.ok(Math.abs(Math.sin(v.pitch) - f[2]) < 1e-9);
});
test('body: off a stunt ramp a car lands on its wheels, and with one side on it it tips', () => {
  const jump = (r, off) => { const back = r.len / 2 + 60, l = off * r.wid, v = { type: 'compact', x: r.x - r.ca * back - r.sa * l, y: r.y - r.sa * back + r.ca * l, a: Math.atan2(r.sa, r.ca), vx: r.ca * 240, vy: r.sa * 240, speed: 240, steer: 0, throttle: 1, damage: 0, body: 0, bumpCooldown: 0 };
    initVehicleZ(v); let least = 1, land = null; for (let i = 0; i < 100; i++) { stepVehicle(v, { f: 1, s: 0 }, dt, { land: (q, m) => { if (!land || m.airT > land.airT) land = m; } }); if (v.rb) least = Math.min(least, v.rb.u[2]); } return { least, land }; };
  const list = W.RAMPS.slice(0, 12); assert.ok(list.length >= 6);
  const straight = list.map(r => jump(r, 0)), half = list.map(r => jump(r, .5));
  assert.ok(straight.filter(q => q.land && q.land.airT > .6 && q.least > .5).length >= list.length * .75, straight.map(q => q.least.toFixed(1)).join(' '));
  assert.ok(half.filter(q => q.least < .4).length >= list.length * .4, half.map(q => q.least.toFixed(1)).join(' '));
});
test('body: left leaning on the side of a ramp, a car can be driven off it', () => {
  for (const [type, off, sp] of [['compact', .4, 120], ['sport', .4, 200], ['van', .5, 200], ['truck', .5, 200]]) for (const r of W.RAMPS.slice(0, 12)) {
    const back = r.len / 2 + 60, l = off * r.wid, v = { type, x: r.x - r.ca * back - r.sa * l, y: r.y - r.sa * back + r.ca * l, a: Math.atan2(r.sa, r.ca), vx: r.ca * sp, vy: r.sa * sp, speed: sp, steer: 0, throttle: 0, damage: 0, body: 0, bumpCooldown: 0 };
    initVehicleZ(v); for (let i = 0; i < 120; i++) stepVehicle(v, { f: 0, s: 0, hb: i > 40 }, dt, {}); if (v.over) continue;
    const x = v.x, y = v.y; let far = 0; for (const c of [{ f: -1, s: 0 }, { f: 1, s: 0 }, { f: -1, s: 1 }, { f: 1, s: -1 }]) drive(v, c, 75, () => { far = Math.max(far, Math.hypot(v.x - x, v.y - y)); }); assert.ok(far > 25 || v.over, `${type}: moved ${far.toFixed(0)}`);
  }
});
test('body: the same drive twice ends in the same place', () => {
  const run = () => { const v = car('sport', { vy: 260 }); strike(v, 0, 200, { x: v.x + 6, y: v.y - 9 }, 4.2, .24); drive(v, { f: 1, s: .7 }, 120); return [v.x, v.y, v.z, v.a, v.roll]; };
  assert.deepEqual(run(), run());
});
test('body: a kerb slows a sliding car, and tips it only in a hard, fast slide', () => {
  W.ensureAround([{ x: 0, y: 0 }], 4000);
  const spots = [];   // plain stretches of street, kerb and pavement on both sides and no wall behind
  for (const q of W.roadPaths) if (q && ['local', 'avenue', 'boulevard'].includes(q.kind) && !q.raised) for (let i = 2; i < q.pts.length - 3; i += 3) {
    const a = q.pts[i], b = q.pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L; if (L < 20 || Math.hypot(x, y) > 3000) continue;
    let plain = true; for (const s of [1, -1]) for (const t of [-120, -60, 0, 60, 120]) { const at = d => W.surfaceOffset(x + ny * t + nx * s * d, y - nx * t + ny * s * d); if (at(q.half + 8) !== 4 || at(q.half - 8) > 2.95 || at(q.half - 8) < 2.2) plain = false; }
    if (plain) spots.push({ x, y, a: Math.atan2(b.y - a.y, b.x - a.x), nx, ny, half: q.half });
  }
  assert.ok(spots.length >= 12, `${spots.length} places`); const some = spots.filter((_, i) => i % Math.floor(spots.length / 12) === 0).slice(0, 12);
  const slide = (type, side) => { let over = 0, n = 0; for (const p of some) for (const s of [1, -1]) {
    const st = p.half - W.TYPES[type].width / 2 - 14, v = car(type, { x: p.x + p.nx * s * st, y: p.y + p.ny * s * st, a: p.a, speed: 120, vx: Math.cos(p.a) * 120 + p.nx * s * side, vy: Math.sin(p.a) * 120 + p.ny * s * side });
    let least = 1; drive(v, { f: 0, s: 0, hb: true }, 60, q => { if (q.rb) least = Math.min(least, q.rb.u[2]); }); n++; if (least < .3) over++;
  } return over / n; };
  for (const type of ['compact', 'sport', 'pickup', 'van']) {
    const slow = slide(type, KERB.from - 20), hard = slide(type, KERB.full);
    assert.ok(slow <= .05, `${type}: ${(slow * 100).toFixed(0)}% over at ${KERB.from - 20}`); assert.ok(hard >= .4, `${type}: ${(hard * 100).toFixed(0)}% over at ${KERB.full}`);
  }
});
