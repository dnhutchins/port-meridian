// Aircraft, roofs, and starting out at the airport.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { stepPlayer, vehAxes, planeHeight } from '#engine/physics';
import { createSim } from '../src/sim.js';
import { createPlayerState } from '#engine/sim';
import { alone, townSim } from './helpers.mjs';

test('you start back in town: by your coupe in the airport car park, with a drive into town', () => {
  const { sim, P } = (() => { W.buildWorld('harbor-falcon-42', { render: false }); const sim = createSim({ emit: () => {}, random: W.rngFactory(2) }); return { sim, P: sim.addPlayer({ id: 'local', name: 'T' }) }; })();
  const A = W.layoutAt(0, 0).airport, car = sim.pkMap.get(W.SPAWN.pk);
  assert.ok(A.lot && W.areaKind(P.x, P.y) === 'airport' && P.x > A.lot.x && P.x < A.lot.x + A.lot.w, 'standing in the airport car park');
  assert.ok(car && car.type === 'sport' && Math.hypot(car.x - P.x, car.y - P.y) < 30, 'by the red coupe');
  for (const v of W.vehicles) if (v !== car) assert.ok(Math.hypot(v.x - P.x, v.y - P.y) > 50, 'nothing else parked within reach');
  sim.interact('local'); assert.equal(P.vehicle, car, 'E gets you into your own car');
  const drive = W.roadPaths.find(r => r && r.name === 'PORT MERIDIAN AIRPORT DRIVE');
  assert.ok(drive && W.findRoute(drive.index, drive.len, W.nearestRoadSample(0, 0, 900).ri, 0), 'the airport drive joins the streets');
});

test('aviation: planes, jets and helicopters at the airport; throttle lever, hover, bail out under a parachute', () => {
  const { sim, P, run } = townSim(3); W.ensureAround([{ x: 0, y: 0 }], 9000);
  const parked = W.unitOf('S:0:0').parked.filter(c => W.AIR.has(c.type)), kinds = new Set(parked.map(c => c.type));
  assert.ok(kinds.has('plane') && kinds.has('jet') && kinds.has('heli'), `the airport has ${[...kinds].join(', ')}`);
  assert.ok(W.layoutAt(0, 0).airport.pads.length >= 1, 'helipads');
  const board = type => { if (P.vehicle) { P.vehicle.speed = 0; P.vehicle.alt = 0; sim.interact('local'); } const c = parked.find(q => q.type === type && W.specOf(q) === W.TYPES[type]); P.x = c.x + 5; P.y = c.y; P.z = undefined; P.chute = false; run({}, 5); sim.interact('local'); assert.ok(P.vehicle && P.vehicle.type === type, `boarded the ${type}`); return P.vehicle; };
  // the jet: W moves the lever and it stays; the speed follows the lever without holding anything
  const jet = board('jet'), R = W.layoutAt(0, 0).RUNWAYS[0]; Object.assign(jet, { x: R.x + 1500, y: R.y + R.h / 2, a: 0 });
  run({ f: 1 }, 45); const lever = jet.thr; assert.ok(lever > .4 && lever < .7, `lever at ${lever.toFixed(2)} after 1.5 s of W`);
  run({}, 150); assert.ok(Math.abs(jet.thr - lever) < 1e-9 && Math.abs(jet.speed - lever * W.TYPES.jet.max) < 20, `cruising at ${jet.speed.toFixed(0)} with the lever left at ${jet.thr.toFixed(2)}`);
  run({ f: 1 }, 60); run({ hb: true }, 90); assert.ok(jet.alt > 200, `jet climbed to ${jet.alt.toFixed(0)}`);
  const alt = jet.alt; run({}, 60); assert.ok(Math.abs(jet.alt - alt) < 60, 'level flight holds its height');
  run({ f: -1 }, 120); run({}, 30 * 16); assert.ok(jet.alt < alt - 50, `throttled back to ${jet.speed.toFixed(0)}, below stall speed, it sinks`);
  // the helicopter: lifts on SPACE, hovers where it's left, turns on the spot
  const heli = board('heli'); run({ f: 1 }, 30); assert.ok(Math.abs(heli.speed) < 5, 'no rolling about on the ground');
  run({ hb: true }, 120); assert.ok(heli.alt > 150, `helicopter up to ${heli.alt.toFixed(0)}`);
  const hov = heli.alt, a0 = heli.a; run({ s: 1 }, 30); run({}, 60); assert.ok(Math.abs(heli.alt - hov) < 40 && Math.abs(heli.speed) < 5 && Math.abs(heli.a - a0) > .5, 'it hovers and turns on the spot');
  // bail out: a parachute brings you down slowly; the helicopter comes down on its own and is a wreck
  sim.bail('local'); assert.ok(!P.vehicle && P.chute && heli.pilotless, 'bailed out under a canopy');
  let fastest = 0; for (let i = 0; i < 30 * 30 && P.chute; i++) { run({ f: 1 }, 1); fastest = Math.min(fastest, P.vz || 0); }
  assert.ok(!P.chute && fastest > -60, `landed, falling no faster than ${(-fastest).toFixed(0)} units/s`);
  run({}, 30 * 10); assert.ok(!heli.pilotless && heli.damage >= 1, 'the empty helicopter crashed');
  // on the ground E just gets you out; in the air a tap says how
  const plane = board('plane'); plane.alt = 300; plane.speed = 400; plane.thr = .8; sim.interact('local'); assert.ok(P.vehicle === plane, 'no stepping out in mid-air');
});

test('the plane banks into its turns: the wing on the inside of the turn drops', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  for (const s of [1, -1]) {
    const pl = W.addVehicle('plane', 15000, 15000, 0), P = createPlayerState({ id: 1 }); P.vehicle = pl; Object.assign(pl, { speed: 400, alt: 1500 });   // out over the country, well clear of towers
    const a0 = pl.a;
    for (let i = 0; i < 60; i++) stepPlayer(P, { f: 1, s, h: 0, run: false, hb: true, dn: false }, 1 / 30, {});
    const turned = Math.sign(Math.atan2(Math.sin(pl.a - a0), Math.cos(pl.a - a0)));   // + means toward the body's right-hand axis
    const rz = vehAxes(pl).r[2];                                                        // > 0: right-hand wing up
    assert.ok(turned !== 0 && Math.abs(rz) > .1, 'it turns and banks');
    assert.equal(Math.sign(rz), -turned, `steer ${s}: the inside wing is the low one`);
  }
});

test('roofs are solid for the plane: land on one, taxi, take off again, or roll off the edge', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const b = W.buildings.filter(q => !q.fill && !q.wings && !q.deck && !q.model && /block|warehouse/.test(q.kind) && q.w > 250 && q.h > 180 && q.H < 300 && alone(q)).sort((p, q) => q.w * q.h - p.w * p.h)[0];
  assert.ok(b, 'a big flat roof to land on');
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, roofAlt = b.top + 1.3 - W.groundZ(cx, cy);
  const pl = W.addVehicle('plane', cx - b.w / 2 + 60, cy, 0), P = createPlayerState({ id: 1 }); P.vehicle = pl;
  Object.assign(pl, { alt: roofAlt + 150, speed: 0 });
  const step = (c, n) => { for (let i = 0; i < n; i++) stepPlayer(P, { f: 0, s: 0, h: 0, run: false, hb: false, dn: false, ...c }, 1 / 30, {}); };
  step({ dn: true }, 90);                                       // settle down onto the roof
  const absZ = () => W.groundZ(pl.x, pl.y) + pl.alt;
  assert.ok(Math.abs(absZ() - (b.top + 1.3)) < .5, `it rests on the roof (${(absZ() / 10).toFixed(1)} m vs roof ${(b.top / 10).toFixed(1)} m)`);
  assert.ok(pl.onRoof, 'and knows it is on a roof');
  assert.ok(Math.abs(planeHeight(pl)) < .5);
  const x0 = pl.x; step({ f: .6 }, 45);
  assert.ok(pl.x > x0 + 20, 'it can taxi across the roof (not stuck)');
  assert.ok(absZ() >= b.top + .8, 'without sinking into it');
  step({ f: 1, hb: true }, 60);                                 // and take off from it
  assert.ok(planeHeight(pl) > 20, `airborne again (${(planeHeight(pl) / 10).toFixed(1)} m above the floor)`);
  // a plane that somehow ended up inside a building is lifted out onto the roof
  Object.assign(pl, { x: cx, y: cy, alt: 10, speed: 0, vx: 0, vy: 0 }); step({}, 2);
  assert.ok(absZ() >= b.top + .8 && pl.onRoof, 'lifted out of the building');
  // below the roofline a building is still a wall
  Object.assign(pl, { x: b.x - 120, y: cy, a: 0, alt: 20, speed: 300, vx: 300, vy: 0, damage: 0 }); step({ f: 1 }, 30);
  assert.ok(pl.x < b.x, 'flying low into the side of it stops you');
});

test('people on roofs: get out of the plane up there, walk about, step off the edge and drop', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ emit: () => {}, random: W.rngFactory(3) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0;
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, f: 0, s: 0, h: 0, ...c }]); sim.tick(1 / 30); } };
  run({}, 2);
  const b = W.buildings.filter(o => !o.fill && !o.wings && !o.deck && !o.model && /block|warehouse/.test(o.kind) && o.w > 250 && o.h > 180 && o.H > 80 && o.H < 300 && alone(o)).sort((m, n) => n.w * n.h - m.w * m.h)[0];
  const pl = W.vehicles.find(v => v.type === 'plane'), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  Object.assign(pl, { x: cx, y: cy, a: 0, alt: b.top + 1.3 - W.groundZ(cx, cy), speed: 0, vx: 0, vy: 0 });
  P.vehicle = null; P.x = cx; P.y = cy; P.z = b.top + 1.3; sim.interact('local');
  assert.equal(P.vehicle, pl, 'you can climb into a plane on the roof you are standing on');
  run({}, 5); sim.interact('local');
  assert.equal(P.vehicle, null, 'and get out again up there');
  assert.ok(Math.abs(P.z - (b.top + 1.3)) < 1, `standing on the roof (${(P.z / 10).toFixed(1)} m, roof ${(b.top / 10).toFixed(1)} m)`);
  run({ f: 1, h: Math.PI / 2 }, 20);                                   // stroll across the roof
  assert.ok(W.inRect(P.x, P.y, b, 0) && Math.abs(P.z - (b.top + 1.3)) < 1, 'walking about on it');
  run({ f: 1, h: 0, run: true }, 30 * 12);                             // run east until we go over the edge
  const g = W.groundZ(P.x, P.y);
  assert.ok(!W.inRect(P.x, P.y, b, 0) && P.z - g < 8, `dropped off the edge to the ground (${((P.z - g) / 10).toFixed(1)} m up)`);
  // from the street, the building is a wall again and the plane up top is out of reach
  const wx = b.x - 25; P.x = wx; P.y = cy; P.z = undefined; run({ f: 1, h: 0 }, 30);
  assert.ok(P.x < b.x, 'a wall from street level');
  P.x = pl.x - 40; P.y = pl.y; sim.interact('local');
  assert.equal(P.vehicle, null, 'no climbing into a plane on the roof above you');
});
