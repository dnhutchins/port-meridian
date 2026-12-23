import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hash3, rngFactory } from '../../../packages/engine/src/world.js';

// v23.5: a kerb's grime and the litter on it come from their own place, so the same street looks the same however the world
// happened to load. The generator is game.js's own, run on a unit of two straight roads.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const cut = (a, b) => { const i = game.indexOf(a); assert.ok(i >= 0, a); return game.slice(i, game.indexOf(b, i) + b.length); };
const src = cut('const LITTER_COL=', 'let LIT_U=null;') + cut('function addLitter(', '\n}') + cut('const placeRng=', 'return it.off;};') + cut('function* litterGen(u){', '\n}\n');
const lay = (junctions, order = [0, 1]) => {
  const roads = [0, 1].map(i => ({ index: i, kind: 'local', half: 40, len: 900, pts: [{ x: i * 500, y: 0 }, { x: i * 500, y: 900 }], junctions: junctions[i] || [] }));
  const W = { hkey: (a, b) => a * 134217728 + b, halfAt: r => r.half, areaKind: () => 'downtown', hitBuilding: () => false, onOtherRoad: () => false }, sampleRoad = (r, s) => ({ x: r.pts[0].x, y: s, tx: 0, ty: 1 });
  const F = new Function('W', 'sampleRoad', 'hash3', 'rngFactory', 'rgbaColor', 'roadPaths', src + ';return { litterGen, litterGrid, grimeGrid, atJunction };')(W, sampleRoad, hash3, rngFactory, c => c, roads);
  const u = { num: 77, roads: order.map(i => roads[i]), layout: { parks: [{ x: 100, y: 100, w: 200, h: 200 }] }, trees: [{ x: 60, y: 60 }, { x: 90, y: 400 }], litterKeys: new Set() }; for (const step of F.litterGen(u)) void step;
  const shown = pad => it => !it.r || !F.atJunction(it, pad);
  return { roads, grime: () => [...F.grimeGrid.values()].flat().filter(shown(20)).map(g => [g.a.x, g.a.y, g.lat, g.w, g.col].join()).sort(), litter: () => [...F.litterGrid.values()].flat().filter(shown(6)).map(l => [l.x, l.y, l.kind, l.a, l.w, l.c].join()).sort() };
};
test('litter: a junction there from the start or added later gives the same street, and changes nothing away from it', () => {
  const J = { s: 450, to: 1 }, none = lay({}), first = lay({ 0: [J] }), late = lay({}); assert.ok(none.grime().length > 80 && none.litter().length > 100);
  late.roads[0].junctions.push(J); assert.deepEqual(late.grime(), first.grime()); assert.deepEqual(late.litter(), first.litter());
  const all = new Set(none.grime()), lit = new Set(none.litter()); assert.ok(first.grime().length < all.size, 'no grime across the junction');
  for (const g of first.grime()) assert.ok(all.has(g), 'the same darkness as without it'); for (const l of first.litter()) assert.ok(lit.has(l));
});
test('litter: the order of the roads doesn\'t matter, and kerbs do differ from each other', () => {
  const a = lay({}), b = lay({}, [1, 0]); assert.deepEqual(a.grime(), b.grime()); assert.deepEqual(a.litter(), b.litter());
  assert.ok(new Set(a.grime().map(g => g.split('rgba')[1])).size > 40);
});
test('litter: the nearest unit first, grime where there is no litter, and the shots wait for it', () => {
  assert.match(cut('function pumpLitter(', '\n}'), /LITTER_Q\.unshift\(LITTER_Q\.splice\(k,1\)\[0\]\)/);
  assert.doesNotMatch(cut('function drawLitter(', '\n}'), /if\(!l\)continue/);
  assert.match(readFileSync(new URL('../../../dev-tools/camera-shots.mjs', import.meta.url), 'utf8'), /pm\.litterTodo/);
});
