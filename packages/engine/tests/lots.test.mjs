// What fills the blocks: shops, parcels, fences, car parks, dirt tracks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { townSim, deckLap, segD } from './helpers.mjs';

test('urban fill: shops, banks, malls, parking, yards — clear of roads, buildings and each other', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const fill = W.buildings.filter(b => b.fill && b.kind !== 'pier'), core = W.buildings.filter(b => !b.fill);   // (viaduct piers: rail.test)
  const n = k => fill.filter(b => b[k]).length;
  assert.equal(n('mall'), 2, 'two shopping centres'); assert.ok(n('store') > 25, 'corner stores'); assert.ok(n('bank') >= 3 && n('bank') <= 12, 'a few banks');
  assert.ok(W.buildings.filter(b => b.deck).length >= 2, 'drive-in car parks downtown'); assert.ok(n('house') > 40, 'houses');
  const lots = k => W.LOTS.filter(l => l.k === k).length;
  for (const k of ['parking', 'scrap', 'vacant', 'plaza', 'garden', 'drive']) assert.ok(lots(k) > 0, `has ${k} lots`);
  const ov = (a, b, p = 0) => a.x < b.x + b.w + p && a.x + a.w > b.x - p && a.y < b.y + b.h + p && a.y + a.h > b.y - p;
  for (const b of fill) {
    assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 20), `fill building ${b.id} is off the street`);
    assert.ok(!core.some(c => ov(b, c)), `fill building ${b.id} doesn't overlap the original city`);
  }
  for (let i = 0; i < W.LOTS.length; i++) for (let j = i + 1; j < W.LOTS.length; j++) assert.ok(!ov(W.LOTS[i], W.LOTS[j]), `lots do not overlap (${W.LOTS[i].k} · ${W.LOTS[j].k})`);
  const parked = W.unitOf('S:0:0').parked.filter(c => c.lot);
  assert.ok(parked.length > 30 && parked.length <= 600, `cars parked in lots (${parked.length})`);
  for (const v of parked) assert.ok(!W.hitBuilding(v.x, v.y, 10, 6), 'parked cars are not inside buildings');
  assert.ok(W.buildings.every(b => b.front >= 0 && b.front <= 3), 'every building knows which side faces the street');
});

test('car parks: drive in through the gate and lap up every level to the roof', () => {
  const { sim, P, run } = townSim(4);
  run({}, 3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const decks = W.buildings.filter(b => b.deck);
  assert.ok(decks.length >= 2, `car parks in town (${decks.length})`);
  for (const b of decks) {
    const v = P.vehicle, lvl = deckLap(sim, run, P, b);
    assert.equal(lvl, b.deck.n, `deck ${b.id}: reached the roof (level ${lvl} of ${b.deck.n})`);
    assert.ok(W.inRect(v.x, v.y, b, 0) && v.onRoof && Math.abs(v.z - (b.top + 1.3)) < 6, `deck ${b.id}: driving on the roof (z ${v.z?.toFixed(1)} vs ${(b.top + 1.3).toFixed(1)})`);
    assert.ok(v.damage < 20, `deck ${b.id}: without hitting much (${v.damage.toFixed(1)})`);
  }
  // the walls hold: nothing gets in except through the gate, and the core splits the lanes
  const b = decks[0], D = b.deck, side = W.deckXY(b, D.L / 2, -30), mid = W.deckXY(b, D.L / 2, D.W / 2);
  assert.ok(W.solidAt(side.x + D.vx * 30, side.y + D.vy * 30, 20, 9, b.base, 2), 'the street wall away from the gate is solid');
  assert.ok(!W.solidAt(W.deckXY(b, (D.g0 + D.g1) / 2, 4).x, W.deckXY(b, (D.g0 + D.g1) / 2, 4).y, 20, 9, b.base, 2), 'the gate is open');
  assert.ok(W.solidAt(mid.x, mid.y, 20, 9, b.base + W.DECK_FH, 2), 'the core wall is solid on every floor');
  const lane = W.deckXY(b, D.L / 2, D.W / 4);
  assert.ok(!W.solidAt(lane.x, lane.y, 20, 9, b.base + W.DECK_FH, 2), 'the lanes are open');
});

test('parcels: homes with drives and back gardens, and a wide mix of everything else', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 14000);
  const lots = k => W.LOTS.filter(l => l.k === k), models = m => W.buildings.filter(b => b.model === m);
  // a home: its drive runs from the street side, the fenced garden is behind the house
  const homes = W.buildings.filter(b => b.driveLot);
  assert.ok(homes.length > 300, `plenty of homes with their own drive (${homes.length})`);
  let behind = 0;
  for (const h of homes.slice(0, 200)) {
    const g = h.garden, f = h.front, d = h.driveLot;
    // the garden is on the far side of the house from the side facing the street; the drive comes from that side
    const back = f === 0 ? g.y >= h.y + h.h : f === 1 ? g.y + g.h <= h.y : f === 2 ? g.x >= h.x + h.w : g.x + g.w <= h.x;
    const drive = f === 0 ? d.y < h.y + h.h / 2 : f === 1 ? d.y + d.h > h.y + h.h / 2 : f === 2 ? d.x < h.x + h.w / 2 : d.x + d.w > h.x + h.w / 2;
    if (back && drive) behind++;
  }
  assert.equal(behind, 200, 'gardens sit behind their houses, drives come in from the street side');
  assert.ok(lots('garden').every(l => l.fence && l.fence !== 'none'), 'gardens are fenced (picket, wood, hedge, wall …)');
  const fences = new Set(lots('garden').map(l => l.fence)); assert.ok(fences.size >= 5, `in several styles (${[...fences]})`);
  // what's in them
  const items = new Set(lots('garden').flatMap(l => l.items.map(i => i.t).concat(l.props.map(p => p.k))));
  for (const t of ['pool', 'tramp', 'swingset', 'patio', 'patioset', 'beds', 'line', 'kennel', 'bbq']) assert.ok(items.has(t), `some gardens have a ${t}`);
  assert.ok(models('shed').length > 50 && models('garage').length > 50, 'sheds and garages');
  // the rest of the catalogue turns up around town
  for (const k of ['forecourt', 'court', 'playground', 'allotment', 'cemetery', 'containers', 'storage', 'depot', 'site', 'trailers', 'green']) assert.ok(lots(k).length > 0, `has ${k}`);
  for (const m of ['church', 'steeple', 'container', 'storage', 'frame', 'cabin', 'mobile', 'island', 'diner']) assert.ok(models(m).length > 0, `has ${m} buildings`);
  assert.ok(W.buildings.some(b => b.terrace) && W.buildings.some(b => b.apts), 'terraces and flats');
  // parcel parts stay inside their parcel's lots or clear of the street, and nothing overlaps
  for (const b of W.buildings.filter(b => b.part)) assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 10), `parcel part ${b.model} is off the street`);
  const ov = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const parts = W.buildings.filter(b => b.fill);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (ov(parts[i], parts[j])) {
    const a = parts[i], b = parts[j], touch = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) < .01 || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < .01;
    assert.ok(touch, `buildings ${a.model || a.kind} and ${b.model || b.kind} don't overlap (terraces only touch)`);
  }
  // and the countryside: farms get gardens, silos, farmyards; billboards by the highways
  W.ensureAround([{ x: 0, y: 0 }], 30000);
  assert.ok(models('silo').length > 3 && lots('farmyard').length > 3, 'farms with silos and farmyards');
  assert.ok(lots('verge').some(l => l.items.some(i => i.t === 'billboard')), 'billboards along the highways');
});

test('fences: cars go through wood, picket and hedges, brick walls stop slow cars, and breaks respawn', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  const { sim, P, run } = townSim(3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local'); const v = P.vehicle;
  // a fence side with open ground outside and inside, for a clean run at it
  // (and no other fence across the run-up or just inside)
  const segs = W.LOTS.filter(l => l.fence).flatMap(l => W.fenceSegs(l));
  const lotOf = k => k.slice(0, k.lastIndexOf(':')), otherFence = (g, x, y) => segs.some(q => lotOf(q.key) !== lotOf(g.key) && (() => { const ux = q.x1 - q.x0, uy = q.y1 - q.y0, l2 = ux * ux + uy * uy || 1, t = Math.max(0, Math.min(1, ((x - q.x0) * ux + (y - q.y0) * uy) / l2)); return Math.hypot(q.x0 + ux * t - x, q.y0 + uy * t - y) < 16; })());
  const clear = (g, L) => { const mx = (g.x0 + g.x1) / 2, my = (g.y0 + g.y1) / 2; for (let d = 8; d <= 120; d += 8) if (W.solidAt(mx + g.nx * d, my + g.ny * d, 24, 12, 0, 2) || otherFence(g, mx + g.nx * d, my + g.ny * d)) return false; for (let d = 6; d <= 40; d += 6) if (W.solidAt(mx - g.nx * d, my - g.ny * d, 24, 12, 0, 2) || otherFence(g, mx - g.nx * d, my - g.ny * d)) return false; return true; };
  const drive = (g, sp, f) => { const mx = (g.x0 + g.x1) / 2, my = (g.y0 + g.y1) / 2, a = Math.atan2(-g.ny, -g.nx); sim.broken.clear(); Object.assign(v, { x: mx + g.nx * 70, y: my + g.ny * 70, a, z: undefined, speed: sp, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, damage: 0, air: false }); run({ f }, f ? 30 : 150); return (v.x - mx) * g.nx + (v.y - my) * g.ny < 0; };
  for (const kind of ['wood', 'picket', 'hedge', 'wall']) {
    let g = null; const L = W.LOTS.find(l => l.fence === kind && (g = W.fenceSegs(l).find(q => clear(q, l))));
    assert.ok(L, `a ${kind} fence to try`);
    assert.ok(drive(g, 160, 1) && sim.broken.size > 0, `${kind}: a fast car goes through and breaks it`);
    assert.ok([...sim.broken.keys()].every(k => W.fenceSegOf(k)), `${kind}: every break names a real segment`);
    if (kind === 'wall') { assert.ok(!drive(g, 60, 0) && sim.broken.size === 0, 'a car at about 20 km/h is stopped by a brick wall'); }
    else { drive(g, 15, 0); assert.ok(sim.broken.size > 0, `${kind}: even a slow car pushes into it`); }
  }
  // a broken segment stands again once nobody is around
  const [key] = sim.broken.keys(); P.vehicle.x += 20000; sim.tick(1 / 30);
  run({}, 30 * 190);
  assert.ok(!sim.broken.has(key), 'broken fences are put back after a while');
});

test('dirt tracks: houses and lots set back from the street are joined to a road', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 14000);   // with the highways out of town
  const u = W.unitOf('S:0:0'), L = u.layout;
  assert.ok(u.lanes.length > 300 && u.lanes.some(l => l.kind === 'drive') && u.lanes.some(l => l.kind === 'lane'), `${u.lanes.length} tracks and drives`);
  // every track ends on a road or on another track
  let ends = 0;
  for (const l of u.lanes) {
    const e = l.pts[l.pts.length - 1], ns = W.nearestRoadSample(e.x, e.y, 200);
    const onRoad = ns && Math.hypot(ns.x - e.x, ns.y - e.y) < W.roadPaths[ns.ri].half + 6;
    const onTrack = u.lanes.some(o => o !== l && o.pts.some((p, i) => i && segD(e, o.pts[i - 1], p) < o.wid / 2 + 3));
    if (onRoad || onTrack) ends++;
  }
  assert.ok(ends / u.lanes.length > .99, `tracks lead somewhere (${ends}/${u.lanes.length})`);
  // and no track runs through a building other than its own
  let through = 0;
  for (const l of u.lanes) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20);
    for (let k = 2; k < n - 1; k++) { const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n; if (W.hitBuilding(x, y, 2, 2) && !W.hitBuilding(l.pts[0].x, l.pts[0].y, 14, 14)) through++; } }
  assert.equal(through, 0, 'tracks go round buildings');
  // almost every house set back more than ~4 m has one at its door
  let need = 0, served = 0;
  for (const b of u.buildings) { if (!b.house || W.inRect(b.x + b.w / 2, b.y + b.h / 2, L.dtBox, 0)) continue;
    const ns = W.nearestRoadSample(b.x + b.w / 2, b.y + b.h / 2, 3000); if (!ns) continue; const dx = Math.max(b.x - ns.x, 0, ns.x - (b.x + b.w)), dy = Math.max(b.y - ns.y, 0, ns.y - (b.y + b.h));
    if (Math.hypot(dx, dy) - W.roadPaths[ns.ri].half < 40) continue; need++;
    // a track at its door, or its own drive, which reaches the road or a track
    const R = b.driveLot || b, near = (x, y) => { const q = W.nearestRoadSample(x, y, 300); return W.onLane(x, y, 4) || (q && Math.hypot(q.x - x, q.y - y) < W.roadPaths[q.ri].half + 60); };
    let ok = false; for (let t = 0; t <= 1 && !ok; t += .1) for (const [x, y] of [[R.x + R.w * t, R.y - 12], [R.x + R.w * t, R.y + R.h + 12], [R.x - 12, R.y + R.h * t], [R.x + R.w + 12, R.y + R.h * t]]) if (b.driveLot ? near(x, y) : W.onLane(x, y, 4)) ok = true;
    if (ok) served++; }
  assert.ok(need > 50 && served / need > .95, `houses away from the street have a way in (${served}/${need})`);
  assert.ok(!W.trees.some(t => W.onLane(t.x, t.y, 0)), 'no trees on the tracks');
});

test('car parks: get out on a level and on the roof, walk about, get back in', () => {
  const { sim, P, run } = townSim(6);
  run({}, 3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const b = W.buildings.find(q => q.deck), v = P.vehicle;
  deckLap(sim, run, P, b);
  assert.ok(v.onRoof && W.inRect(v.x, v.y, b, 0), 'up on the roof');
  run({ f: 0, run: true }, 45); sim.interact('local');
  assert.equal(P.vehicle, null, 'out of the car on the roof');
  assert.ok(Math.abs(P.z - (b.top + 1.3)) < 2, `standing on the roof (z ${P.z?.toFixed(1)})`);
  run({}, 10); sim.interact('local');
  assert.ok(P.vehicle, 'and back in (ours, or one parked up there beside it)');
  assert.ok(Math.abs(P.vehicle.z - (b.top + 1.3)) < 3, 'a car on the roof, not one on the street below');
  // a middle level: park in lane A on level 1 and get out there
  const w = P.vehicle, D = b.deck, at = W.deckXY(b, D.L / 2, D.W / 4), h1 = b.base + W.DECK_FH;
  Object.assign(w, { x: at.x, y: at.y, z: h1, speed: 0, vx: 0, vy: 0, a: Math.atan2(D.uy, D.ux), air: false });
  run({ f: 0 }, 20);
  assert.ok(Math.abs(w.z - h1) < 3, `the car stays on level 1 (z ${w.z?.toFixed(1)} vs ${h1})`);
  sim.interact('local');
  assert.equal(P.vehicle, null, 'out on level 1');
  assert.ok(Math.abs(P.z - h1) < 3, `standing on level 1, not the roof or the street (z ${P.z?.toFixed(1)})`);
  run({ f: 1, h: Math.atan2(D.uy, D.ux) }, 30);
  assert.ok(Math.abs(P.z - h1) < 3 && W.inRect(P.x, P.y, b, 0), 'walks along the level under the floor above');
});
