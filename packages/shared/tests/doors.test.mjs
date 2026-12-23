import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { Pl } from './story.mjs';
import { createSim } from '../src/blackout.js';
import { interiorBlocked, genInterior, ISO_H, exitOut, exitAt } from '../src/interiors.js';
import { litCity } from './helpers.mjs';

// v21.25: a door, not a building, has the inside. A shop unit's inside comes from its door (its place
// and the seed); a building of one business has a doorway inside for each of its doors; nothing is
// listed ahead. Seed harbor-falcon-42, 6 km round the start.
W.buildWorld('harbor-falcon-42', { render: false });
W.ensureAround([{ x: 600, y: 600 }], 6000);
const all = []; W.buildingsNear(600, 600, 6000, b => { if (W.interiorKindOf(b)) all.push(b); });
const split = all.filter(W.splitsIntoUnits), multi = all.filter(b => !W.splitsIntoUnits(b) && W.doorsOf(b).length > 1), single = all.filter(b => !W.splitsIntoUnits(b) && W.doorsOf(b).length === 1);

// a flood on a 2-unit grid from a point: which of the given points can be walked to
function walkable(I, from, pts) {
  const S = 2, nx = Math.ceil(I.L / S) + 1, ny = Math.ceil(I.D / S) + 1, seen = new Uint8Array(nx * ny), q = [[Math.round(from.x / S), Math.round(from.y / S)]];
  seen[q[0][1] * nx + q[0][0]] = 1;
  while (q.length) { const [i, j] = q.pop(); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= nx || b >= ny || seen[b * nx + a] || interiorBlocked(I, a * S, b * S)) continue; seen[b * nx + a] = 1; q.push([a, b]); } }
  return pts.map(p => { for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const i = Math.round(p.x / S) + dx, j = Math.round(p.y / S) + dy; if (i >= 0 && j >= 0 && i < nx && j < ny && seen[j * nx + i]) return true; } return false; });
}

test('doors: who has more than one, and how they are split', () => {
  assert.ok(split.length > 100, `${split.length} rows of shop units`);
  assert.ok(multi.length > 20, `${multi.length} single businesses with several doors`);
  assert.ok(single.length > 600, `${single.length} buildings with one door`);
  for (const b of split) { assert.ok(W.doorsOf(b).every(d => d.unit), 'a row of units has only its units\' doors'); assert.ok(!b.mall && !b.bank && !b.hall && !b.gasShop); }
  for (const b of multi) assert.ok(W.doorsOf(b).some(d => d.i < 0), 'a single business keeps its main door');
  // a unit's door is on its wall, in its unit, where the client draws it (shopfront takes shopUnits)
  for (const b of split.slice(0, 40)) for (const d of W.doorsOf(b)) {
    const Wl = W.shopWall(b, d.si), a = (d.x - Wl.x0) * Wl.ux + (d.y - Wl.y0) * Wl.uy, off = (d.x - Wl.x0) * Wl.nx + (d.y - Wl.y0) * Wl.ny;
    assert.ok(Math.abs(off) < 1e-6 && a > d.unit.a0 && a < d.unit.a1, 'on the wall, inside its unit');
  }
});

test('doors: one door, the same inside as before (v21.24)', () => {
  for (const b of single.slice(0, 300)) {
    const E = W.entranceOf(b), I = W.interiorFor(b);
    const old = genInterior({ kind: W.interiorKindOf(b), L: E.along, D: E.si < 2 ? b.h : b.w, seed: W.hash3(Math.round(b.x), Math.round(b.y), W.seedNumber()) * 4294967296, exit: .5 + E.shift / E.along, feature: Pl.relaySite() === b ? 'relay' : null });
    const pick = J => JSON.stringify({ r: J.rooms, i: J.items, w: J.walls, p: J.people, s: J.spawn, d: J.doors, l: J.lights, wi: J.windows, t: J.till, x: J.exit, L: J.L, D: J.D, c: J.utilityCloset });
    assert.equal(pick(I), pick(old));
    assert.equal(I.exits.length, 1);
  }
});

test('doors: every unit door has its own inside, made from the door, the same every time', () => {
  const keys = new Set(), seen = new Map();
  for (const b of split) for (const d of W.doorsOf(b)) {
    const I = W.interiorFor(b, d);
    assert.equal(I.key, W.interiorKey(b, d)); assert.ok(!keys.has(I.key), 'one inside per door'); keys.add(I.key);
    assert.ok(I.kind === 'store' || I.kind === 'boutique', I.kind); assert.equal(I.kind, W.doorKind(b, d));
    assert.equal(I.exits.length, 1);
    assert.ok(Math.abs(I.L - Math.max(56, d.unit.a1 - d.unit.a0)) < 1, 'as wide as its unit');
    assert.ok(!interiorBlocked(I, I.spawn.x, I.spawn.y), 'you come in clear');
    const pts = [{ x: I.exits[0].x, y: I.exits[0].y - 6 }]; if (I.till) pts.push(I.till);
    assert.ok(walkable(I, I.spawn, pts).every(Boolean), `${I.key}: the door and the till can be reached`);
    if (seen.size < 30) seen.set(I.key, JSON.stringify({ r: I.rooms, i: I.items }));
  }
  // a world built again (as a server and a client each build it) gives the same insides by door
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 600, y: 600 }], 6000);
  for (const [key, json] of seen) {
    const [id, si, i] = key.split(':'), b = W.buildingById(+id, ...(() => { const o = split.find(q => String(q.id) === id); return [o.x, o.y]; })());
    const d = W.doorsOf(b).find(q => q.id === si + ':' + i), I = W.interiorFor(b, d);
    assert.equal(JSON.stringify({ r: I.rooms, i: I.items }), json, key);
  }
});

test('doors: a single business has a doorway inside for every door, laid out as outside', () => {
  let sides = 0;
  for (const b of multi) {
    const D = W.doorsOf(b), I = W.interiorFor(b, D[0]);
    assert.equal(I.outDoors.length, D.length); assert.equal(JSON.stringify(I.doors), JSON.stringify(I.doors.filter(q => q.hinge)), "doors keeps the inside doors"); assert.equal(I.doorExit.length, D.length);
    for (const d of D) assert.equal(W.interiorFor(b, d), I, 'every door, the same inside');
    // every doorway can be walked to from every other's way in
    for (const e of I.exits) assert.ok(!interiorBlocked(I, e.spawn.x, e.spawn.y), 'you come in clear at every doorway');
    const ok = walkable(I, I.exits[0].spawn, I.exits.map(e => e.spawn));
    assert.ok(ok.every(Boolean), `${b.id}: every doorway reachable`);
    // a front door's doorway is in the front wall in the same order along it; a side door's in a side wall
    const E = W.entranceOf(b), along = d => E.si < 2 ? d.x : d.y;
    const front = D.map((d, j) => [d, I.exits[I.doorExit[j]]]).filter(([d]) => d.si === E.si).sort((p, q) => along(p[0]) - along(q[0]));
    for (let j = 1; j < front.length; j++) assert.ok(front[j][1].x >= front[j - 1][1].x, 'front doorways in the order of the doors');
    for (let j = 0; j < D.length; j++) { const e = I.exits[I.doorExit[j]]; if (D[j].si !== E.si) { sides++; assert.notEqual(e.side, 'front'); } }
  }
  // (on this seed no single business has a door in a side wall: the generator's side and back doorways, on their own)
  for (const kind of ['store', 'civic', 'bank']) {
    const I = genInterior({ kind, L: 220, D: 200, seed: 12345 + sides, exits: [{ side: 'front', t: .5 }, { side: 'left', t: .7 }, { side: 'right', t: .3 }, { side: 'back', t: .6 }, { side: 'front', t: .52 }] });
    assert.deepEqual(I.exits.map(e => e.side), ['front', 'left', 'right', 'back'], 'two doors a doorway apart share one');
    assert.deepEqual(I.doorExit, [0, 1, 2, 3, 0]);
    for (const e of I.exits) { assert.ok(!interiorBlocked(I, e.spawn.x, e.spawn.y), `${kind}: clear at the ${e.side} doorway`); assert.equal(exitOut(I, e.x + e.nx * 4, e.y + e.ny * 4), I.exits.indexOf(e)); assert.equal(exitAt(I, e.spawn.x, e.spawn.y), I.exits.indexOf(e)); }
    assert.ok(walkable(I, I.exits[0].spawn, I.exits.map(e => e.spawn)).every(Boolean), `${kind}: every doorway reachable`);
    assert.ok(Math.abs(I.exits[1].y - 140) < 1 && I.exits[1].x === 0 && I.exits[2].x === I.L && I.exits[3].y === 0, 'each where it was asked for');
  }
});

test('doors: in by one door, out by another; the door you used is known from where you are kept', () => {
  const sim = createSim({ emit: () => {}, random: W.rngFactory(5), campaign: litCity() });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; }
  let q = 0; const run = (n, c = {}) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, h: ISO_H, ...c }]); sim.tick(1 / 30); } };
  const b = multi.find(q => { const I = W.interiorFor(q); return I.exits.length > 1 && I.exits.some(e => e.side === 'front' && e !== I.exits[I.doorExit[0]]); });
  assert.ok(b, 'a store with two front doorways');
  const D = W.doorsOf(b), I = W.interiorFor(b), k0 = I.doorExit[0], j1 = D.findIndex((d, j) => I.exits[I.doorExit[j]].side === 'front' && I.doorExit[j] !== k0);
  const post = W.doorPost(b, D[0]);
  P.x = post.x; P.y = post.y; P.z = undefined; P.tp++; run(1); sim.interact('local');
  assert.ok(P.inside && P.inside.I === I, 'in');
  assert.ok(Math.hypot(P.ix - I.exits[k0].spawn.x, P.iy - I.exits[k0].spawn.y) < 1, 'at the doorway of the door used');
  assert.equal(W.doorInside(b, Math.fround(P.x), Math.fround(P.y)), D[0], 'the door, from the kept place (as sent: float32)');
  // walk to the other doorway and out through it
  const e1 = I.exits[I.doorExit[j1]]; P.ix = e1.spawn.x; P.iy = e1.spawn.y; run(1);
  for (let i = 0; i < 90 && P.inside; i++) run(1, { f: -1 });
  assert.ok(!P.inside, `out (at ${P.ix?.toFixed(1)},${P.iy?.toFixed(1)}, doorway ${e1.x},${e1.y})`);
  const post1 = W.doorPost(b, W.exitDoor(I, I.doorExit[j1]));
  assert.ok(Math.hypot(P.x - post1.x, P.y - post1.y) < 2, 'out on the step of the other door');
  // a shop unit: in and out of its own door
  const u = split[0], du = W.doorsOf(u)[1] || W.doorsOf(u)[0], pu = W.doorPost(u, du);
  P.x = pu.x; P.y = pu.y; P.tp++; run(1); sim.interact('local');
  assert.ok(P.inside && P.inside.key === W.interiorKey(u, du), 'in the unit behind that door');
  for (let i = 0; i < 90 && P.inside; i++) run(1, { f: -1 });
  assert.ok(!P.inside && Math.hypot(P.x - pu.x, P.y - pu.y) < 2, 'and out of it');
});

test('doors: the door is known from where you are kept, for every door', () => {
  for (const b of all) for (const d of W.doorsOf(b)) { const p = W.doorPost(b, d); assert.equal(W.doorInside(b, Math.fround(p.inX), Math.fround(p.inY)), d); }
});

test('parked cars: no two overlap (the models\' sizes, mirrors included)', () => {
  const T = W.TYPES, cars = [], seenU = new Set();
  W.buildingsNear(600, 600, 6000, b => { if (b._u && !seenU.has(b._u)) { seenU.add(b._u); cars.push(...b._u.parked); } });
  // the models' own lengths and widths over the mirrors (apps/client/public/models/<type>.glb, in world units)
  const SIZE = { compact: [43, 24], sport: [47, 25], pickup: [54, 26], van: [56, 26], truck: [69, 29], tow: [60, 31], bus: [121, 31] };
  const corners = c => { const [L, w] = SIZE[c.type] || [T[c.type].length + 1, T[c.type].width + 6], ca = Math.cos(c.a), sa = Math.sin(c.a); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [c.x + ca * L / 2 * i - sa * w / 2 * j, c.y + sa * L / 2 * i + ca * w / 2 * j]); };
  const apart = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % 4], nx = y1 - y0, ny = x0 - x1; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [x, y] of A) { const d = x * nx + y * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); } for (const [x, y] of B) { const d = x * nx + y * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); } if (a1 < b0 || b1 < a0) return true; } return false; };
  const bad = [];
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const a = cars[i], b = cars[j];
    if (Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90 || Math.abs((a.z ?? 0) - (b.z ?? 0)) > 5) continue;
    if (!apart(corners(a), corners(b))) bad.push(`${a.type}+${b.type} at ${Math.round(a.x)},${Math.round(a.y)} and ${Math.round(b.x)},${Math.round(b.y)}`); }
  assert.ok(cars.length > 400, `${cars.length} parked cars`);
  assert.deepEqual(bad, []);
});

// (v21.25) entrances are solid: you walk up the steps, and a tower porch's glass, a bank's columns, a mall's
// and a house porch's posts stop you; every door can still be walked to from the street and out again
test('entrances: steps you walk up, porches you cannot walk through, every door still reachable', () => {
  const withE = all.filter(b => W.entranceParts(b)), kinds = { tower: 0, bank: 0, mall: 0, house: 0 }; let facing = 0;
  assert.ok(withE.length > 500, `${withE.length} drawn entrances`);
  for (const b of withE) {
    const e = W.entranceParts(b), at = (a, o) => ({ x: e.ex + e.ux * a + e.nx * o, y: e.ey + e.uy * a + e.ny * o });
    for (const k in kinds) if (k === 'tower' ? e.tower : b[k]) kinds[k]++;
    // standing on the top step at the door; the street side of the steps is the ground
    const G = (p, z) => { const q = W.playerGround(p.x, p.y, z); return q.g + q.surf; }, top = G(at(0, 2), e.zd);
    assert.ok(top >= e.zd - .01, `${b.id}: the top step is the sill (or the walk, where it is higher)`);
    // a straight line from the street to the door is clear for a person, the whole way
    // (a door facing another building's wall a metre or so away is how some sheds were placed: counted, not this test's)
    for (let o = e.reach + 14; o >= (e.tower ? 22 : 10); o -= 2) { const p = at(0, o), z = G(p, e.zd + 2), s2 = W.solidAt(p.x, p.y, 10, 9, z, 6);
      if (s2 && s2 !== b && Math.hypot(p.x - Math.max(s2.x, Math.min(p.x, s2.x + s2.w)), p.y - Math.max(s2.y, Math.min(p.y, s2.y + s2.h))) < 7.8) { facing++; break; }
      assert.ok(!s2, `${b.id} (${b.kind}${b.bank ? ' bank' : ''}): clear ${o} out from the door`); }
    // and each step is a step: never more than 7 (what a person climbs) between neighbours
    let prev = null; for (let o = e.reach + 6; o >= 0; o -= 1) { const g = G(at(0, o), (prev ?? e.zd) + 3); if (prev !== null) assert.ok(g - prev < 7, `${b.id}: a climbable step`); prev = g; }
  }
  assert.ok(kinds.tower > 10 && kinds.bank > 0 && kinds.house > 50, JSON.stringify(kinds));
  assert.ok(facing < withE.length * .02, `${facing} doors face another building close by`);
  // a tower porch's glass side stops a person walking at it from beside the porch
  const t = withE.find(b => W.entranceParts(b).tower), e = W.entranceParts(t), side = { x: e.ex + e.ux * (23 + 8) + e.nx * 8, y: e.ey + e.uy * (23 + 8) + e.ny * 8 };
  const zz = W.playerGround(side.x, side.y, e.zd).g;
  assert.ok(!W.solidAt(side.x, side.y, 10, 9, zz, 6), 'beside the porch: free');
  assert.ok(W.solidAt(side.x - e.ux * 6, side.y - e.uy * 6, 10, 9, zz, 6), 'a step toward its glass side: blocked');
  // (v22.17) and nobody gets inside a porch: its doors are shut, you go in and come out in front of them
  for (const b of withE.filter(b => W.entranceParts(b).tower)) {
    const q = W.entranceParts(b), z = W.playerGround(q.ex + q.nx * 8, q.ey + q.ny * 8, q.zd).g; for (const zz of [z, q.zd, W.terrainHeight(q.ex, q.ey)]) assert.ok(W.solidAt(q.ex + q.nx * 12, q.ey + q.ny * 12, 4, 4, zz, 2), `${b.id}: the porch is solid`);
    if (!W.interiorKindOf(b)) continue; const p = W.doorPost(b), o = (p.x - q.ex) * q.nx + (p.y - q.ey) * q.ny; assert.ok(o >= 21 && !W.solidAt(p.x, p.y, 10, 9, W.playerGround(p.x, p.y, q.zd).g, 6), `${b.id}: you come out in front of the glass (${o})`);
    assert.deepEqual([W.doorPost(b, W.doorsOf(b)[0]).x, W.doorPost(b, W.doorsOf(b)[0]).y].map(Math.round), W.doorsOf(b)[0].i < 0 ? [p.x, p.y].map(Math.round) : [W.doorPost(b, W.doorsOf(b)[0]).x, W.doorPost(b, W.doorsOf(b)[0]).y].map(Math.round));
  }
});

test('entrances: walk up a building\'s steps from the street and in at its door', () => {
  const sim = createSim({ emit: () => {}, random: W.rngFactory(7), campaign: litCity() });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; }
  let q = 0; const run = (n, c = {}) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  // (the street in front: the walk or the road, where a person stands)
  const street = e => { const p = { x: e.ex + e.nx * (e.reach + 20), y: e.ey + e.ny * (e.reach + 20) }, q = W.playerGround(p.x, p.y, e.zd); return q.g + q.surf; };
  // (steps deeper than the 0.8 m a person keeps from a wall: shallower ones you stand in front of)
  const climb = (b, tower) => { const e = W.entranceParts(b); return e && !!e.tower === tower && W.doorsOf(b).length === 1 && W.interiorKindOf(b) && e.zd - street(e) > 3 && e.reach > 14; };
  for (const pick of [b => climb(b, false), b => climb(b, true)]) {
    const b = all.find(pick), e = W.entranceParts(b), s = { x: e.ex + e.nx * (e.reach + 20), y: e.ey + e.ny * (e.reach + 20) };
    P.x = s.x; P.y = s.y; P.z = undefined; P.vx = P.vy = 0; P.tp++; run(2);
    const z0 = P.z, h = Math.atan2(-e.ny, -e.nx); let zmax = z0;
    for (let i = 0; i < 90; i++) { run(1, { f: 1, h }); zmax = Math.max(zmax, P.z); }
    const o = (P.x - e.ex) * e.nx + (P.y - e.ey) * e.ny;
    assert.ok(e.tower ? o > 17 && o < 26 : o < 14 && o > 3, `${e.tower ? 'tower' : 'block'}: walked up to the door (${o.toFixed(1)} out)`);
    assert.ok(P.z > z0 + 1.5 && P.z <= e.zd + .01, `${e.tower ? 'tower' : 'block'}: up the steps (${z0.toFixed(1)} to ${P.z.toFixed(1)}, the sill ${e.zd.toFixed(1)})`);
    sim.interact('local'); assert.ok(P.inside && P.inside.id === b.id, 'and in');
    for (let i = 0; i < 90 && P.inside; i++) run(1, { f: -1, h: ISO_H });
    assert.ok(!P.inside, 'and out again');
  }
});
