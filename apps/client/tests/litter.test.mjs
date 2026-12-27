import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hash3, rngFactory } from '../../../packages/engine/src/world.js';

// v23.5: a kerb's grime and the litter on it come from their own place, so the same street looks the same however the world
// happened to load. The generator is game.js's own, run on a unit of two straight roads.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const cut = (a, b) => { const i = game.indexOf(a); assert.ok(i >= 0, a); return game.slice(i, game.indexOf(b, i) + b.length); };
const src = cut('const LITTER_COL=', 'let LIT_U=null;') + cut('const LIT_N=7', 'function addLitter(').replace(/function addLitter\($/, '') + cut('function addLitter(', '\n}') + cut('const placeRng=', 'return false;};') + cut('function* litterGen(u){', '\n}\n');
const lay = (junctions, order = [0, 1]) => {
  const roads = [0, 1].map(i => ({ index: i, kind: 'local', half: 40, len: 900, pts: [{ x: i * 500, y: 0 }, { x: i * 500, y: 900 }], junctions: junctions[i] || [] }));
  const W = { hkey: (a, b) => a * 134217728 + b, halfAt: r => r.half, areaKind: () => 'downtown', hitBuilding: () => false, onOtherRoad: () => false }, sampleRoad = (r, s) => ({ x: r.pts[0].x, y: s, tx: 0, ty: 1 });
  const F = new Function('W', 'sampleRoad', 'hash3', 'rngFactory', 'rgbaColor', 'roadPaths', src + ';return { litterGen, litterGrid, grimeGrid, atJunction, litterRow, grimeRow, dropLitterRows, LIT_N };')(W, sampleRoad, hash3, rngFactory, c => c, roads);
  const u = { num: 77, roads: order.map(i => roads[i]), layout: { parks: [{ x: 100, y: 100, w: 200, h: 200 }] }, trees: [{ x: 60, y: 60 }, { x: 90, y: 400 }], litterKeys: new Set() }; for (const step of F.litterGen(u)) void step;
  const rows = (G, row) => [...G.values()].flatMap(l => Array.from({ length: l.n }, (_, i) => row(l, i)));
  const shown = pad => it => !it.r || !F.atJunction(it, pad);
  return { F, roads, grime: () => rows(F.grimeGrid, F.grimeRow).filter(shown(20)).map(g => [g.a.x, g.a.y, g.lat, g.w, g.col].join()).sort(), litter: () => rows(F.litterGrid, F.litterRow).filter(shown(6)).map(l => [l.x, l.y, l.kind, l.a, l.w, l.c].join()).sort() };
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
test('litter: rows of numbers (v25.16): one unit\'s are taken out and the others stay as they were', () => {
  const { F } = lay({}), l = { n: 0, d: [], r: [], u: [], k: [], c: [] }; for (let i = 0; i < 9; i++) { l.d.push(i, i + .5, 1, 2, 3, NaN, 7); l.r.push(null); l.u.push(i % 3); l.k.push(i % 2 ? 'leaf' : 'can'); l.c.push(i); l.n++; }
  F.dropLitterRows(l, 1, F.LIT_N); assert.equal(l.n, 6); assert.equal(l.d.length, 6 * F.LIT_N);
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => { const q = F.litterRow(l, i); return [q.x, q.y, q.kind, q.c, q.leaf]; }), [0, 2, 3, 5, 6, 8].map(i => [i, i + .5, i % 2 ? 'leaf' : 'can', i, i % 2 === 1]));
});
test('litter: the nearest unit first, grime where there is no litter, and the shots wait for it', () => {
  assert.match(cut('function pumpLitter(', '\n}'), /LITTER_Q\.unshift\(LITTER_Q\.splice\(k,1\)\[0\]\)/);
  assert.doesNotMatch(cut('function drawLitter(', '\n}'), /if\(!l\)continue/);
  assert.match(readFileSync(new URL('../../../dev-tools/camera-shots.mjs', import.meta.url), 'utf8'), /pm\.litterTodo/);
});
