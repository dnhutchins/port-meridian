// Traffic, pedestrians, street props, the tow and drive-up places.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { FOOT_RUN, FOOT_WALK, strideRate } from '#engine/physics';
import { PROP_SPEC, propPose, makeKnock } from '#engine/props';
import { offlineSim, put, gridTraffic, townSim } from './helpers.mjs';

test('tow to the nearest mechanic, garage purchase and respray', () => {
  const { sim, P, run } = offlineSim(), home = { x: P.vehicle.x, y: P.vehicle.y };
  put(P, home.x, home.y);   // break down back in town, so the tow stays near (the drop-off can be kilometres out)
  // follow the car (as riding along would): left behind more than 560 m off, a repaired car is tidied away
  const towed = P.vehicle; towed.damage = 1.2; sim.callTow('local');
  for (let k = 0; k < 18 && !sim.statusFor('local').stats.tows; k++) { run({}, 30 * 10); if (!P.vehicle) { P.x = towed.x + 40; P.y = towed.y; } }
  assert.equal(sim.statusFor('local').stats.tows, 1, 'tow delivered the car'); assert.ok(towed.damage < .01 && sim.pkMap.get(W.SPAWN.pk) === towed, 'and it was repaired');
  const m = W.MECHANICS[0]; P.x = m.cx; P.y = m.cy; P.vehicle = null; const car = sim.pkMap.get(W.SPAWN.pk);
  Object.assign(car, { x: m.cx, y: m.cy, z: undefined }); P.x = car.x + 15; sim.interact('local'); P.cash = 5000;
  sim.garage('local', { op: 'buy' }); sim.garage('local', { op: 'paint', c: 3 }); sim.garage('local', { op: 'wheels' });
  const st = sim.statusFor('local');
  assert.equal(st.garage.length, 1); assert.equal(st.garage[0].color, '#c0392b'); assert.equal(st.garage[0].wheel, 1); assert.equal(st.cash, 5000 - 2600 - 120 - 80);
});

test('traffic signals: opposing axes never both green, and traffic queues at red stop lines', () => {
  const { sim, run } = townSim();
  assert.ok(W.SIGNALS.length > 10, 'junctions get signals');
  for (const S of W.SIGNALS) for (let t = 0; t < 26; t += .25) assert.ok(!(W.signalState(S, t, 0) === 2 && W.signalState(S, t, 1) === 2), 'never green both ways');
  gridTraffic(3);
  run({}, 30 * 40);
  let stopped = 0;
  for (const v of W.vehicles) if (v.ai && v.ai.speed < 2) {
    const r = W.roadPaths[v.ai.ri]; if (!r) continue;
    for (const sg of r.signals || []) { const ahead = (sg.s - v.ai.s) * v.ai.dir - sg.stop; if (ahead > -5 && ahead < 60 && W.signalState(W.signalOf(sg.sig), sim.elapsed, sg.axis) !== 2) stopped++; }
  }
  assert.ok(stopped >= 2, `cars wait at red lights (${stopped})`);
});

test('pedestrians are knocked down by fast cars and get back up', () => {
  const { sim, P, run, log } = townSim();
  run({}, 30);
  const v = sim.pkMap.get(W.SPAWN.pk); P.x = v.x + 15; P.y = v.y; sim.interact('local');
  assert.ok(P.vehicle, 'in the car');
  const ped = W.peds.find(q => !q.hidden && !(q.down > 0)), a = P.vehicle.a;
  Object.assign(P.vehicle, { x: ped.x - Math.cos(a) * 40, y: ped.y - Math.sin(a) * 40, speed: 120, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, z: undefined, air: false });
  ped.vx = ped.vy = 0;
  run({ f: 1 }, 15);
  assert.ok(log.some(m => m.k === 'pedhit'), 'impact reported');
  assert.ok(ped.down > 0, `the pedestrian is knocked over (${ped.down})`);
  run({}, 30 * 12);
  assert.ok(!(ped.down > 0), 'and gets back up');
});

test('street props: generated identically from the seed, with area-dependent furniture', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const a = W.PROPS.map(p => `${p.k}:${p.x.toFixed(2)}:${p.y.toFixed(2)}`).join('|');
  W.buildWorld('another-seed', { render: false }); W.buildWorld('harbor-falcon-42', { render: false });
  assert.equal(W.PROPS.map(p => `${p.k}:${p.x.toFixed(2)}:${p.y.toFixed(2)}`).join('|'), a, 'same seed, same props');
  const kinds = new Set(W.PROPS.map(p => p.k));
  for (const k of ['lamp', 'signal', 'hydrant', 'bin', 'bench', 'meter', 'cone', 'crate']) assert.ok(kinds.has(k), `has ${k}`);
  const dt = W.PROPS.filter(p => W.areaKind(p.x, p.y) === 'downtown'), ind = W.PROPS.filter(p => W.areaKind(p.x, p.y) === 'industrial');
  assert.ok(dt.some(p => p.k === 'meter') && !ind.some(p => p.k === 'meter'), 'parking meters downtown, not in the yards');
  assert.ok(ind.some(p => p.k === 'barrel' || p.k === 'crate'), 'barrels and crates in industrial areas');
  for (const p of W.PROPS) assert.ok(!W.hitBuilding(p.x, p.y, 1, 1) || p.k === 'lamp' || p.k === 'signal', `${p.k} ${p.id} not inside a building`);
});

test('street props: cars knock things over (and are slowed), slow bumps are blocked, feet punt bins', () => {
  const { sim, P, run, log } = townSim(4);
  run({}, 10);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const v = P.vehicle;
  const hit = (kind, speed) => {
    const pr = W.PROPS.find(p => p.k === kind && !sim.knocked.has(p.id) && p.nx !== undefined);
    Object.assign(v, { x: pr.x - pr.nx * 40, y: pr.y - pr.ny * 40, a: Math.atan2(pr.ny, pr.nx), speed, vx: pr.nx * speed, vy: pr.ny * speed, z: undefined, air: false, damage: 0 });
    run({ f: speed > 50 ? .3 : .15 }, 20);
    return pr;
  };
  for (const kind of ['hydrant', 'bin', 'bench', 'meter']) { const pr = hit(kind, 160); assert.ok(sim.knocked.has(pr.id), `${kind} knocked`); }
  assert.ok(log.filter(m => m.k === 'prop').length >= 4, 'knocks are broadcast');
  const lamp = W.PROPS.find(p => p.k === 'lamp' && !sim.knocked.has(p.id));
  const la = lamp.a + Math.PI;   // approach from the road side
  Object.assign(v, { x: lamp.x - Math.cos(la) * 24, y: lamp.y - Math.sin(la) * 24, a: la, speed: 14, vx: Math.cos(la) * 14, vy: Math.sin(la) * 14, z: undefined });
  run({ f: .2 }, 45);
  assert.ok(!sim.knocked.has(lamp.id), 'a lamp post stops a car at walking pace');
  assert.ok(Math.hypot(v.x - lamp.x, v.y - lamp.y) > W.TYPES[v.type].length / 2 - 2, 'and the car does not pass through it');
  const s0 = 150; Object.assign(v, { x: lamp.x - Math.cos(la) * 40, y: lamp.y - Math.sin(la) * 40, a: la, speed: s0, vx: Math.cos(la) * s0, vy: Math.sin(la) * s0, z: undefined });
  run({}, 12);
  assert.ok(sim.knocked.has(lamp.id), 'at speed it goes over');
  Object.assign(v, { speed: 0, vx: 0, vy: 0 }); sim.interact('local'); run({}, 3);
  assert.ok(!P.vehicle, 'on foot');
  // a bin with open pavement on the side we run in from
  const clear = (p, k) => !W.solidAt(p.x + p.nx * k, p.y + p.ny * k, 10, 9, 0, 6);
  const bin = W.PROPS.find(p => p.k === 'bin' && !sim.knocked.has(p.id) && p.nx !== undefined && (clear(p, 30) || clear(p, -30)));
  const k = clear(bin, 30) ? 30 : -30;
  P.x = bin.x + bin.nx * k; P.y = bin.y + bin.ny * k; P.z = undefined; P.vx = P.vy = 0; run({ f: 1, h: Math.atan2(-bin.ny * k, -bin.nx * k), run: true }, 40);
  assert.ok(sim.knocked.has(bin.id), 'running into a bin punts it');
});

test('street props: knock poses are deterministic, settle, and respawn once nobody is around', () => {
  const { sim, P, run } = townSim(6);
  const bin = W.PROPS.find(p => p.k === 'bin'), lamp = W.PROPS.find(p => p.k === 'lamp');
  const kb = makeKnock(bin, 200, 30, 200, 10, .7), kl = makeKnock(lamp, 0, 120, 120, 10, .2);
  assert.deepEqual(propPose(bin, kb, 11.3), propPose(bin, JSON.parse(JSON.stringify(kb)), 11.3), 'same record → same pose after a network round trip');
  const late = propPose(bin, kb, 20), later = propPose(bin, kb, 40);
  assert.ok(Math.abs(late.x - later.x) < .5 && late.z === 0 && Math.abs(late.tilt - PROP_SPEC.bin.lie) < 1e-6, 'a flung bin comes to rest lying down');
  assert.ok(propPose(lamp, kl, 13).tilt > 1.3, 'a lamp post ends up on the ground');
  // respawn
  const hydrant = W.PROPS.find(p => p.k === 'hydrant' && Math.hypot(p.x - P.x, p.y - P.y) > 3000);
  sim.knocked.set(hydrant.id, makeKnock(hydrant, 100, 0, 100, sim.elapsed, .5));
  run({}, 30 * 160);
  assert.ok(!sim.knocked.has(hydrant.id), 'fixed after a few minutes out of sight');
});

test('pedestrians wait for the red light and cross at zebra crossings', () => {
  const { sim, run } = townSim(5);
  let crossed = 0, badStart = 0, inRoadOnGreen = 0; const was = new Map();
  run({}, 30 * 90);
  for (let i = 0; i < 30 * 60; i++) {
    run({}, 1);
    for (const p of W.peds) {
      const c = p.cross, prev = was.get(p);
      if (prev && !c) crossed++;
      if (c && c.go && !prev?.go && c.c.sig >= 0 && W.signalState(W.signalOf(c.c.sig), sim.elapsed, c.c.axis) !== 0) badStart++;
      was.set(p, c ? { go: c.go } : null);
    }
  }
  assert.ok(crossed > 5, `pedestrians cross roads (${crossed})`);
  assert.equal(badStart, 0, 'nobody steps out while their road has a green or amber');
});

test('drive-up places: gas station patch-up and dealer test drives', () => {
  const { sim, P, run } = townSim(7);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local'); const v = P.vehicle;
  P.cash = 5000;
  // gas station: stop under the canopy
  const fc = W.LOTS.find(l => l.k === 'forecourt' && l.canopy); assert.ok(fc, 'a gas station');
  const atPumps = () => Object.assign(v, { x: fc.canopy.x + fc.canopy.w / 2, y: fc.canopy.y + fc.canopy.h / 2, z: undefined, speed: 0, vx: 0, vy: 0, damage: .6 });
  atPumps(); run({}, 60);   // (with the feeder dead they do nothing: the Blackout's night.test.mjs)
  assert.ok(Math.abs(v.damage - .25) < .01 && P.cash < 5000, `patched up at the pumps (damage ${v.damage.toFixed(2)}, cash ${P.cash})`);
  // a shop's door takes you inside; the till is just furniture now (no hold-ups)
  sim.interact('local'); assert.equal(P.vehicle, null, 'out of the car');
  const shop = W.buildings.find(b => b.gasShop), door = W.shopDoor(shop, shop.x + shop.w / 2, shop.y + shop.h / 2);
  Object.assign(P, { x: door.x, y: door.y, z: undefined }); const cash = P.cash; P.vehicle = null;
  Object.assign(v, { x: v.x + 400, y: v.y });
  sim.interact('local'); assert.ok(P.inside && P.inside.I.till, 'E at the shop door: inside (v20.0)');
  { const T = P.inside.I.till; P.ix = T.x; P.iy = T.y; }
  sim.interact('local'); assert.equal(P.cash, cash, 'E at the till does nothing: there are no hold-ups'); assert.ok(P.inside, 'and does not throw you out');
  P.ix = P.inside.I.exit.x; P.iy = P.inside.I.D - 4; sim.interact('local'); assert.ok(!P.inside, 'and out');
  // dealer: a test drive, then buy it
  const lot = W.LOTS.find(l => l.dealer); assert.ok(lot, 'a car dealer');
  const sale = [...sim.pkMap.values()].find(c => c.sale && W.inRect(c.x, c.y, lot, 0)); assert.ok(sale, 'a car for sale on the forecourt');
  Object.assign(P, { x: sale.x, y: sale.y }); sim.interact('local'); assert.equal(P.vehicle, sale, 'in the dealer’s car');
  assert.ok(sim.statusFor('local').sale?.price > 0, 'the HUD knows it’s for sale');
  const g0 = P.garage.length, price = sale.sale; sim.garage('local', { op: 'buy' });
  assert.ok(P.garage.length === g0 + 1 && sale.owner === 'local' && !sale.sale, `bought it for $${price}`);
  // (v24.8) and it is the same car when it is brought out again: its body goes by its place in the world, and the garage keeps it
  const body = W.bodyNumber(sale), bring = () => { P.vehicle = null; sale.driver = null; P.deliverT = 0; sim.garage('local', { op: 'deliver', i: g0 }); return W.vehicleById.get(P.ownedCarId); };
  assert.equal(P.garage[g0].shape, body); const out = bring(); assert.ok(out !== sale && out.type === sale.type); assert.equal(W.bodyNumber(out), body, 'the same body');
  delete P.garage[g0].shape; assert.equal(W.bodyNumber(bring()), 0, 'one bought before v24.8 has the first body of its type');
  // stunt yards have ramps of their own
  W.ensureAround([{ x: 0, y: 0 }], 14000);
  assert.ok(W.RAMPS.some(r => r.style === 'container') && W.RAMPS.some(r => r.style === 'planks'), 'container and plank ramps in the yards');
});

test('on foot: a jog for a walk, a real sprint for a run, and a stride that lengthens with speed', () => {
  const { sim, P, run } = townSim(2);
  run({}, 3);
  run({ f: 1, h: P.a, run: true }, 30);
  assert.ok(Math.hypot(P.vx, P.vy) > FOOT_RUN * .9 || Math.hypot(P.vx, P.vy) === 0, 'running reaches ~11 m/s (unless blocked)');
  assert.equal(FOOT_WALK, 62); assert.equal(FOOT_RUN, 115);   // (v17.5: the old run is the walk now)
  const steps = sp => strideRate(sp) / (2 * Math.PI) * 2;               // steps per second
  const len = sp => sp / steps(sp) / 10;                                 // metres per step
  assert.ok(len(FOOT_RUN) > 2.3 && len(FOOT_RUN) < 3.0, `sprinting step ≈ ${len(FOOT_RUN).toFixed(2)} m`);
  assert.ok(len(FOOT_WALK) > 1.5 && len(FOOT_WALK) < 2.2, `jogging step ≈ ${len(FOOT_WALK).toFixed(2)} m`);
  assert.ok(steps(FOOT_RUN) < 4.6 && steps(FOOT_RUN) > steps(FOOT_WALK), `sprint cadence ${steps(FOOT_RUN).toFixed(1)} steps/s, quicker than the jog's but not a shuffle`);
});
