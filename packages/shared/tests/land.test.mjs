// Terrain, countryside, water, metros and airports.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';

test('terrain: highways and country roads are graded through the hills, and runways are level', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let maxG = 0, maxX = 0, hilly = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const d of [0, 1]) {
    const H = W.highway(i, j, d);
    for (let k = 0; k + 3 < H.pts.length; k += 3) {
      const a = H.pts[k], b = H.pts[k + 3], l = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, h = H.width / 2;
      const za = W.terrainHeight(a.x, a.y), zb = W.terrainHeight(b.x, b.y);
      maxG = Math.max(maxG, Math.abs(zb - za) / l);
      maxX = Math.max(maxX, Math.abs(W.terrainHeight(a.x + nx * h, a.y + ny * h) - W.terrainHeight(a.x - nx * h, a.y - ny * h)) / (2 * h));
      if (W.biomeName(a.x, a.y) === 'high hills') hilly++;
    }
  }
  assert.ok(hilly > 100, `${hilly} samples of road through high hills`);
  assert.ok(maxG < .2 && maxX < .03, `steepest grade ${(maxG * 100).toFixed(1)}%, most sideways tilt ${(maxX * 100).toFixed(1)}%`);
  W.ensureAround([{ x: 0, y: 0 }], 9000);
  const rw = W.layoutAt(0, 0).RUNWAYS[0], zs = [];
  for (let t = 0; t <= 1; t += .05) zs.push(W.terrainHeight(rw.x + rw.w * t, rw.y + rw.h / 2));
  assert.ok(Math.max(...zs) - Math.min(...zs) < 8, `runway rises ${(Math.max(...zs) - Math.min(...zs)).toFixed(1)} over its length`);
});

test('countryside: farms, fields and woods between the towns', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let fields = 0, farms = 0, trees = 0, chunks = 0;
  for (let i = 0; i < 4; i++) {
    W.ensureAround([{ x: W.SET_CELL * (i + .5), y: W.SET_CELL * .5 }], 9000);
    for (const u of W.loadedUnits()) if (u.kind === 'chunk') chunks++;
  }
  fields = W.LOTS.filter(l => l.k === 'field').length; farms = W.buildings.filter(b => b.farm).length; trees = W.trees.length;
  assert.ok(chunks > 10, `${chunks} countryside chunks`);
  assert.ok(fields > 3 && farms > 2 && trees > 500, `fields ${fields}, farm buildings ${farms}, trees ${trees}`);
  const open = W.loadedUnits().find(u => u.kind === 'chunk' && !W.settlementsNear(u.box).length), ox = open.box.x + open.box.w / 2, oy = open.box.y + open.box.h / 2;
  assert.equal(W.areaKind(ox, oy), 'country', 'out between the towns it is countryside');
  assert.equal(W.townAt(ox, oy), W.regionName(ox, oy), 'named after its region');
  // highways out in the country have verges, not pavements
  const H = W.roadPaths.find(r => r && r.kind === 'highway'), rural = W.roadPieces.filter(p => p.road === H && p.verge);
  if (H) assert.ok(rural.length > 0, 'rural stretches have verges');
});

test('metros: Port Meridian and a rare few spread over two or three cells, one continuous city', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const S = (i, j) => W.settlement(i, j), pm = S(0, 0);
  assert.ok(pm.metro && pm.metro.role === 'core' && pm.name === 'PORT MERIDIAN');
  assert.deepEqual(pm.metro.cells, [[0, 0], [1, 0], [0, 1]], 'the core with East and South Meridian');
  assert.equal(S(1, 0).name, 'EAST MERIDIAN'); assert.equal(S(0, 1).name, 'SOUTH MERIDIAN');
  assert.ok(S(1, 0).kind === 'city' && S(1, 0).metro.role === 'sat' && S(1, 0).pads.length === 0, 'satellites are cities without an airport');
  assert.equal(pm.box.x + pm.box.w, S(1, 0).box.x, 'the boxes meet edge to edge'); assert.equal(pm.box.y + pm.box.h, S(0, 1).box.y);
  assert.ok(pm.cols >= 6 && S(1, 0).cols <= 5, 'a big downtown in the core, smaller ones around it');
  // rare, never touching another metro
  let cells = 0, inMetro = 0;
  for (let i = -24; i < 24; i++) for (let j = -24; j < 24; j++) {
    const M = S(i, j).metro; cells++; if (!M) continue; inMetro++;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const N = S(i + a, j + b).metro; assert.ok(!N || N.key === M.key, 'metros never touch'); }
    assert.ok(M.cells.length >= 2 && M.cells.length <= 3);
  }
  assert.ok(inMetro / cells > .015 && inMetro / cells < .08, `rare: ${inMetro} of ${cells} cells`);
  // one city: the avenues run on into the next cell and join up there, and one level of ground
  W.ensureAround([{ x: 15000, y: 0 }], 2000);
  const A = W.unitOf('S:0:0'), B = W.unitOf('S:1:0');
  assert.ok(A.state === 'ready' && B.state === 'ready');
  const edge = 15000, endsOn = u => u.roads.flatMap(r => [r.pts[0], r.pts[r.pts.length - 1]]).filter(p => Math.abs(p.x - edge) < 1);
  const ea = endsOn(A), eb = endsOn(B), met = ea.filter(p => eb.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 1));
  assert.ok(met.length >= 6, `avenues meet across the edge (${met.length})`);
  const joined = A.roads.filter(r => r.junctions.some(j => B.roads.some(q => q.index === j.to)));
  assert.ok(joined.length >= 6, 'and are joined for traffic');
  assert.ok(Math.abs(S(1, 0).base - pm.base) < 1e-9, 'one basin: every cell eased toward the core level');
  for (const u of [A, B]) assert.equal(u.buildings.filter(b => b.mall).length, 2, 'two shopping centres in every cell');
  assert.ok(A.buildings.length > 4000 && B.buildings.length > 4000, 'densely built');
});

test('water: lakes sit in real hollows, rivers run downhill out of towns, chunks stay dry', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const box = { x: -60000, y: -60000, w: 120000, h: 120000 };
  const lakes = W.lakesNear(box), rivers = W.riversNear(box);
  assert.ok(lakes.length > 15 && lakes.some(L => L.dry) && lakes.some(L => !L.dry), `${lakes.length} lakes, some of them playas`);
  assert.ok(rivers.length >= 3 && rivers.some(R => R.end === 'lake'), 'rivers, some joining two lakes');
  for (const L of lakes) {
    const c = W.waterAt(L.x, L.y);
    assert.ok(c && c.z === L.L && c.kind === (L.dry ? 'playa' : 'lake'), 'the centre is under water');
    assert.ok(W.terrainHeight(L.x, L.y) < L.L - 2, 'the bed is below the surface');
    let held = 0; for (let a = 0; a < 48; a++) held += W.terrainHeight(L.x + Math.cos(a / 48 * 6.283) * L.R, L.y + Math.sin(a / 48 * 6.283) * L.R) > L.L ? 1 : 0;
    assert.ok(held >= 46, `the rim holds the water all round but its outlet (${held}/48)`);
    for (const O of lakes) if (O !== L) assert.ok(Math.hypot(O.x - L.x, O.y - L.y) > Math.max(O.R, L.R) * .6, 'no lake is found twice');
  }
  for (const R of rivers) {
    for (let i = 1; i < R.wl.length; i++) assert.ok(R.wl[i] <= R.wl[i - 1] + 1e-9, 'water never runs uphill');
    for (const p of R.pts) {
      const [i, j] = [Math.round(p.x / W.SET_CELL), Math.round(p.y / W.SET_CELL)], S = W.settlement(i, j);
      if (S && S.box) assert.ok(!(p.x > S.box.x + 200 && p.x < S.box.x + S.box.w - 200 && p.y > S.box.y + 200 && p.y < S.box.y + S.box.h - 200), 'rivers stay out of towns');
    }
  }
  assert.ok(W.moistureAt(0, 0) > .3 && W.moistureAt(0, 0) < .8, 'Port Meridian is temperate');
  const names = new Set(); for (let x = -80000; x <= 80000; x += 4000) for (let y = -80000; y <= 80000; y += 4000) names.add(W.moistureName(x, y));
  assert.ok(names.size >= 3, `several climates: ${[...names]}`);
  // chunks near water keep their trees, fields and ramps on dry land
  const wet = lakes.find(L => !L.dry);
  W.streamWorld([{ x: wet.x, y: wet.y }], { load: 10, keep: 1e9, budget: Infinity });
  const inWater = o => { const w = W.waterAt(o.x, o.y); return w && w.kind !== 'playa'; };
  const near = o => Math.hypot(o.x - wet.x, o.y - wet.y) < wet.R + 3000;
  assert.ok(W.trees.some(near), 'the shore still has trees');
  assert.equal(W.trees.filter(near).filter(inWater).length, 0, 'no trees standing in water');
  assert.equal(W.RAMPS.filter(inWater).length, 0, 'no ramps in water');
  assert.ok(wet.L - W.terrainHeight(wet.x, wet.y) > 4, 'deep enough to wade');
});

test('town footprints: organic edges inside the box, metro seams left whole, nothing built outside', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  for (const [i, j] of [[-1, 0], [-1, -1], [2, 0], [1, 0]]) {
    const S = W.settlement(i, j), B = S.box;
    assert.ok(W.townInset(S, S.cx, S.cy) > 0, 'the middle is in town');
    let inside = 0, n = 0;
    for (let a = 0; a < 900; a++) { const x = B.x + (a % 30 + .5) / 30 * B.w, y = B.y + (Math.floor(a / 30) + .5) / 30 * B.h; n++; if (W.townInset(S, x, y) > 0) inside++; }
    assert.ok(inside / n > .7 && inside / n < .995, `${S.key}: the footprint cuts in, but not too far (${Math.round(inside / n * 100)}%)`);
    if (S.metro) for (const q of S.metro.cells) if (q[0] === i - 1 && q[1] === j) assert.ok(W.townInset(S, B.x + 5, S.cy) > 0, 'a side shared with the next metro cell stays whole');
    W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 1e9, budget: Infinity });
    const u = W.unitOf(S.key), out = r => W.townInset(S, r.x + r.w / 2, r.y + r.h / 2) < 0;
    assert.equal(u.lots.filter(out).length, 0, `${S.key}: no lots outside the footprint`);
    assert.ok(u.buildings.filter(b => !b.mech && !b.hall && b.kind !== 'pier' && out(b)).length <= 2, `${S.key}: buildings keep inside it`);   // (piers carry the express lines through)
  }
});

test('airports by region: an international at each metro core, one regional per region, small fields elsewhere; runways clear', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const S = W.settlement, regions = new Map();
  for (let i = -9; i <= 10; i++) for (let j = -9; j <= 10; j++) {
    const s = S(i, j), k = Math.floor((i + 1) / 4) + ':' + Math.floor((j + 1) / 4);
    if (!regions.has(k)) regions.set(k, { intl: 0, regional: 0, field: 0, metro: false });
    const R = regions.get(k); if (s.metro) R.metro = true; if (s.air) R[s.air.tier]++;
    if (s.metro) assert.equal(s.air ? s.air.tier : null, s.metro.role === 'core' ? 'intl' : null, 'a metro: its core has the international airport, satellites none');
    else if (s.kind === 'city' || s.kind === 'airfield') assert.ok(s.air && s.air.tier !== 'intl', 'every other city and airfield has a field or the regional');
    else assert.equal(s.air, null, 'towns and villages have none');
    if (!s.air) continue;
    const A = s.air, L = A.runways.map(r => r.w);
    if (A.tier === 'intl') assert.ok(A.runways.length === 2 && L.every(w => w >= 8400) && A.taxiways.length === 2 && A.bld.some(b => b.pier), 'two long runways, piers');
    if (A.tier === 'regional') assert.ok(A.runways.length === 1 && L[0] >= 6000 && L[0] <= 6800, 'a 600–680 m jet runway');
    if (A.tier === 'field') assert.ok(A.runways.length === 1 && L[0] >= 3400 && L[0] <= 5600 && A.runways[0].h <= 240, 'a short strip');
    for (const q of A.spots) for (const r of A.runways) assert.ok(q.dy < r.y - 120 || q.dy > r.y + r.h + 120, 'nothing parked on a runway');
  }
  for (const [k, R] of [...regions].filter(([k]) => !/^-3:|:-3$|^3:|:3$/.test(k))) {   // whole regions only
    assert.ok(R.metro ? R.intl === 1 && R.regional === 0 : R.regional <= 1, `region ${k}: ${JSON.stringify(R)}`);
  }
  assert.ok([...regions.values()].filter(R => !R.metro && R.regional === 1).length >= 4, 'regions have their regional airport');
  // no two alike: layouts differ within a tier
  const sig = A => JSON.stringify([A.W, A.H, A.bld.map(b => [b.kind, b.x, b.w])]), seen = new Map();
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const A = S(i, j).air; if (A) { const t = seen.get(A.tier) || new Set(); t.add(sig(A)); seen.set(A.tier, t); } }
  for (const [t, set] of seen) assert.ok(set.size > 1 || t !== 'field', `${t}: ${set.size} layouts`);
  // at the spawn: the old plane that sat on the runway is gone, the runways are clear
  const A = W.layoutAt(0, 0).airport, u = W.unitOf('S:0:0');
  assert.ok(u.parked.filter(c => W.AIR.has(c.type)).every(c => A.runways.every(r => !W.inRect(c.x, c.y, r, 60))), 'no aircraft on a runway');
  assert.ok(u.parked.filter(c => c.type === 'jet' && W.inRect(c.x, c.y, A, 0)).length >= 6, 'airliners at the piers');
});

test('countryside: lanes tee into highways at both ends, flush, never crossing; poles, hamlets, wind farms', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const box = { x: -60000, y: -60000, w: 120000, h: 120000 }, lanes = W.lanesNear(box, 0);
  assert.ok(lanes.length >= 8, `${lanes.length} lanes in 12 km square`);
  assert.equal(new Set(lanes.map(l => l.key)).size, lanes.length);
  for (const L of lanes) {
    assert.ok(L.lane && L.kind === 'country' && L.width === 64 && /^[A-Z ]+$/.test(L.name), L.key);
    // both ends lie on the highways they join
    for (const [e, T] of [[L.pts[0], L.ends[0]], [L.pts[L.pts.length - 1], L.ends[1]]])
      assert.ok(T.pts.some(p => Math.hypot(p.x - e.x, p.y - e.y) < 60), `${L.key} ends on ${T.name}`);
    // no two lanes come near each other (so they never cross)
    for (const O of lanes) if (O !== L) assert.ok(L.pts.every((p, k) => k % 4 || O.pts.every((q, m) => m % 4 || Math.hypot(p.x - q.x, p.y - q.y) > 300)), `${L.key} clear of ${O.key}`);
  }
  // skeleton: deterministic, and the graded road joins flush (ends at the highway's own height)
  const L0 = lanes[0];
  W.ensureAround([L0.pts[0]], 900);
  const t = W.terrainHeight, a = L0.pts[0], b = L0.pts[3];
  assert.ok(Math.abs(t(a.x, a.y) - t(b.x, b.y)) < 3, 'no step where the lane leaves the highway');
  const r = W.roadPaths.find(q => q && q.unit && q.unit.key === L0.key);
  assert.ok(r && r.junctions.some(j => j.end && j.s === 0) && W.roadPaths[r.junctions.find(j => j.s === 0).to].name === L0.ends[0].name, 'a junction with the highway');
  // utility poles beside it, about 45 m apart, wires to the next pole
  W.ensureAround([L0.pts[L0.pts.length >> 1]], 2500);
  const poles = W.LOTS.filter(l => l.k === 'verge').flatMap(l => l.items.filter(i => i.t === 'pole'));
  assert.ok(poles.length > 10, `${poles.length} poles`);
  for (const p of poles) if (p.x1 !== undefined) { const s = Math.hypot(p.x1 - p.x, p.y1 - p.y); assert.ok(s > 400 && s < 520, `span ${s}`); }
  // wind farms: a few turbines each, standing clear of every road, and built as towers where streamed
  const farms = W.windFarmsNear({ x: -150000, y: -150000, w: 300000, h: 300000 }, 0);
  assert.ok(farms.length >= 5 && farms.every(f => f.turbines.length >= 3));
  const F = farms[0], q = F.turbines[0];
  for (const T of F.turbines) assert.ok(W.highwaysNear({ x: T.x - 400, y: T.y - 400, w: 800, h: 800 }, 0).every(H => H.pts.every(p => Math.hypot(p.x - T.x, p.y - T.y) > 300)), 'turbines clear of roads');
  W.ensureAround([q], 500);
  const tw = W.buildings.find(b => b.turbine && Math.hypot(b.x + b.w / 2 - q.x, b.y + b.h / 2 - q.y) < 5);
  assert.ok(tw && tw.top - tw.base > 800 && tw.w === W.TURBINE.base, 'a solid tower, 80 m to the hub, 4.2 m across');
});

// (v21.25) a cul-de-sac's mouth: the street meets the ring's side and the ring runs on through it, so
// the joints there are an asphalt patch only (a rounded kerb and a paved corner were drawn out into the
// turning circle, at every cul-de-sac)
test('cul-de-sacs: no kerb or paved corner in the turning circle at the mouth', () => {
  W.buildWorld('harbor-falcon-42');
  W.ensureAround([{ x: 600, y: 600 }], 6000);
  const rings = W.roadPaths.filter(r => r && r.ring), joints = W.roadPieces.filter(p => p.joint);
  assert.ok(rings.length > 20, `${rings.length} cul-de-sacs`);
  let mouth = 0;
  for (const pc of joints) {
    const r = rings.find(q => Math.hypot(q.pts[0].x - pc.mx, q.pts[0].y - pc.my) < 30); if (!r) continue; mouth++;
    assert.equal(pc.ring, null, `ring ${r.index}: no rounded kerb at the mouth`);
    assert.equal(pc.miter, null, `ring ${r.index}: no paved corner at the mouth`);
    assert.ok(pc.poly.length >= 3, 'the asphalt patch stays');
  }
  assert.equal(mouth, rings.length * 2, 'two joints at each mouth: the street and the ring, the ring and itself');
  assert.ok(joints.some(p => p.ring) && joints.some(p => p.miter), 'other joints keep theirs');
});
