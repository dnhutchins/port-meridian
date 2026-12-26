// Units streaming in and out around a player.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '../src/sim.js';
import { unitHashes } from './helpers.mjs';

test('endless world: every unit is the same whatever order it is generated in', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  const seed = 'harbor-falcon-42', a = [{ x: 0, y: 0 }], b = [{ x: 30000, y: 0 }], c = [{ x: -15000, y: 32000 }];
  W.buildWorld(seed, { render: false }); W.ensureAround([...a, ...b, ...c], 9000);
  const first = unitHashes();
  W.buildWorld(seed, { render: false, pinSpawn: true }); W.ensureAround(c, 9000); W.ensureAround([...c, ...b], 9000); W.ensureAround([...c, ...b, ...a], 9000);
  const second = unitHashes();
  let same = 0;
  for (const [k, h] of first) if (second.has(k)) { assert.equal(second.get(k), h, `unit ${k}`); same++; }
  assert.ok(same > 20, `compared ${same} units`);
  assert.ok([...first.keys()].some(k => k[0] === 'H') && [...first.keys()].some(k => k[0] === 'C'), 'highways and countryside chunks are units too');
});

test('endless world: towns spread out in every direction, joined by highways', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const kinds = new Set(), names = new Set();
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const S = W.settlement(i, j); kinds.add(S.kind); names.add(S.name); assert.ok(Number.isFinite(S.cx) && Number.isFinite(S.cy)); }
  assert.deepEqual([...kinds].sort(), ['airfield', 'city', 'town', 'village']);
  assert.ok(names.size > 120, `towns are named (${names.size} names for 169 places)`);
  const far = W.settlement(70, -55); assert.ok(Math.abs(far.cx - 70 * W.SET_CELL) < W.SET_CELL / 2, 'a town 210 km away is where the lattice says');
  // drive the graph: from downtown Port Meridian to the next place east and south
  W.ensureAround([{ x: 0, y: 0 }, { x: W.SET_CELL, y: 0 }, { x: 0, y: W.SET_CELL }], 4000);
  W.ensureAround([{ x: W.SET_CELL / 2, y: 0 }, { x: 0, y: W.SET_CELL / 2 }, { x: 0, y: 0 }, { x: W.SET_CELL, y: 0 }, { x: 0, y: W.SET_CELL }], 22000);
  const from = W.nearestRoadSample(W.SPAWN.x, W.SPAWN.y, 400);
  for (const [i, j] of [[1, 0], [0, 1]]) {
    const S = W.settlement(i, j), to = W.nearestRoadSample(S.cx, S.cy, 1200);
    assert.ok(to, `${S.name} has streets`);
    const route = W.findRoute(from.ri, from.s, to.ri, to.s);
    assert.ok(route, `a road route reaches ${S.name}`);
  }
  const H = W.highway(0, 0, 0);
  assert.ok(/^(HWY|ROUTE) \d+$/.test(H.name), H.name);
  assert.ok(W.roadPaths.some(r => r && r.name === H.name && (r.kind === 'highway' || r.kind === 'country')), 'the highway is drivable');
});

test('endless world: units unload cleanly — no dangling junctions or slots', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  W.ensureAround([{ x: 0, y: 0 }], 9000);
  const base = W.unitStats();
  W.ensureAround([{ x: 0, y: 0 }, { x: 30000, y: 0 }], 9000);
  assert.ok(W.unitStats().roads > base.roads);
  W.setKeepRadius(12000); W.ensureAround([{ x: 0, y: 0 }], 9000);
  for (let k = 0; k < 4; k++) W.streamWorld([{ x: 0, y: 0 }], { load: 9000, keep: 12000, budget: Infinity });
  const after = W.unitStats();
  assert.equal(after.roads, base.roads, 'the east is gone again'); assert.equal(after.buildings, base.buildings);
  for (const r of W.roadPaths) if (r) for (const j of r.junctions || []) assert.ok(W.roadPaths[j.to], `road ${r.index} links only to loaded roads`);
  W.setKeepRadius(15000);
});

test('streaming sim: traffic and pedestrians follow a player across the map', () => {
  W.buildWorld('harbor-falcon-42', { render: false, pinSpawn: true });
  const sim = createSim({ emit: () => {}, stream: true, streamBudget: Infinity });
  const P = sim.addPlayer({ id: 1, name: 'far' });
  const H = W.highway(0, 0, 0), mid = H.pts[Math.floor(H.pts.length / 2)];
  P.vehicle = null; P.x = mid.x + 200; P.y = mid.y + 200; P.frozen = true;
  for (let i = 0; i < 30 * 8; i++) { P.x = mid.x + 200; P.y = mid.y + 200; sim.tick(1 / 30); }
  assert.ok(W.isLoadedAt(P.x, P.y), 'the land under the player is generated');
  const near = W.vehicles.filter(v => !v.dormant && Math.hypot(v.x - P.x, v.y - P.y) < 6000);
  assert.ok(near.some(v => v.ai), `traffic out on ${H.name} (${near.length} cars nearby)`);
  for (const v of W.vehicles) if (v.ai) assert.ok(W.roadPaths[v.ai.ri], 'AI drives only on loaded roads');
  for (const p of W.peds) assert.ok(W.roadPaths[p.ri], 'pedestrians walk only on loaded roads');
  assert.ok(W.unitOf('S:0:0'), 'the server keeps the spawn city');
  sim.dispose && sim.dispose();
});
