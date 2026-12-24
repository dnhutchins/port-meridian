import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { createDriving } from '#kits/driver';

// v24.6: a car with a driver of a cartridge's own gets where it is going by road, the same way every time.
test('a driver finds its way across town by road', () => {
  const go = () => {
    W.usePlaces(null); W.buildWorld('harbor-falcon-42', { render: false }); let engine; const sim = createSim({ emit() {}, random: W.rngFactory(5), cartridge: { createSim(e) { engine = e; return {}; } } }); sim.addPlayer({ id: 1, profile: {} });
    const D = createDriving(engine), S = W.nearestRoadSample(W.SPAWN.x, W.SPAWN.y, 800), p = W.sampleRoad(W.roadPaths[S.ri], S.s), v = engine.spawnVehicle('compact', p.x, p.y, Math.atan2(p.ty, p.tx), '#445566', { transient: true }), u = D.driverOf(v); v.driver = 'me'; v.occupied = true;
    const to = engine.roadSpotNear(v.x, v.y, 2000, 3000).p; let t = 0; while (Math.hypot(v.x - to.x, v.y - to.y) > 150 && t < 60) { const R = D.byRoad(u, to, 1 / 30) || { ...to, cap: 100 }; engine.drive(v, D.command(u, R.x, R.y, Math.min(R.cap, 200), 1 / 30), 1 / 30); sim.tick(1 / 30); t += 1 / 30; }
    return { t, x: v.x, y: v.y };
  };
  const a = go(); assert.ok(a.t < 55, `${a.t.toFixed(0)} s`); assert.deepEqual(go(), a);
});
