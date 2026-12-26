// v25.6: buildings of several wings (shapes.js): inside their plots, solid as drawn, with doors you can reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { planeFloor } from '#engine/physics';

const SEED = process.env.PM_SEED || 'harbor-falcon-42';
W.buildWorld(SEED, { render: false });
const all = W.buildings.filter(b => b._u && b._u.spawn), shaped = all.filter(b => b.wings), N = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const name = b => `${b.shape} ${b.kind} at ${Math.round(b.x)}, ${Math.round(b.y)}`;

test('the wings fill a plot no larger than the building had, stand on something, and reach its height', () => {
  const kinds = new Set(shaped.map(b => b.shape)), bad = [];
  for (const k of ['base', 'steps', 'pair', 'cut', 'step', 'court', 'forecourt', 'U', 'L', 'low', 'setback', 'aisle', 'front wing', 'back wing']) assert.ok(kinds.has(k), `no building of the kind "${k}"`);
  assert.ok(shaped.length > all.length * .3, `${shaped.length} of ${all.length}`);
  for (const b of shaped) {
    if (Math.abs(Math.max(...b.wings.map(w => w.top)) - b.top) > .01) bad.push('height ' + name(b));
    for (const w of b.wings) {
      if (w.x < b.x - .01 || w.y < b.y - .01 || w.x + w.w > b.x + b.w + .01 || w.y + w.h > b.y + b.h + .01) bad.push('out of its plot ' + name(b));
      if (!(w.w > 15 && w.h > 15 && w.top > w.z0 + 20)) bad.push('a sliver ' + name(b));
      if (w.z0 > b.base + 1 && !w.over && !b.wings.some(q => q !== w && Math.abs(q.top - w.z0) < 1.1 && q.x <= w.x + .01 && q.y <= w.y + .01 && q.x + q.w >= w.x + w.w - .01 && q.y + q.h >= w.y + w.h - .01)) bad.push('stands on nothing ' + name(b));
    }
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test('it is solid where there is a wing and open where there is none', () => {
  const bad = []; let open = 0, roofs = 0;
  for (const b of shaped) for (const [u, v] of [[.12, .12], [.5, .12], [.88, .12], [.12, .5], [.5, .5], [.88, .5], [.12, .88], [.5, .88], [.88, .88]]) {
    const x = b.x + b.w * u, y = b.y + b.h * v, d = Math.min(...b.wings.map(w => W.wingDist(w, x, y))), w = W.wingOver(b, x, y), z = b.base + 2;
    if (d > 12 && W.solidAt(x, y, 4, 4, z, 2) === b && !W.entranceParts(b)?.solids.length) bad.push('shut ' + name(b));
    if (d > 12 && W.roofTop(x, y) > -Infinity) bad.push('a roof over nothing ' + name(b));
    if (d > 12) open++;
    if (w && d < -1) {
      if (!w.over && W.solidAt(x, y, 4, 4, z, 2) !== b) bad.push('walk through ' + name(b));
      const G = W.playerGround(x, y, w.top + 1); if (Math.abs(G.g - w.top - 1.3) > .01) bad.push('no roof ' + name(b)); else roofs++;
      if (Math.abs(planeFloor(x, y) - Math.max(0, w.top + 1.3 - W.groundZ(x, y))) > .01) bad.push('nowhere to land ' + name(b));
      if (!W.wallAt(x, y, 20, w.top - 10)) bad.push('flies through ' + name(b));
      if (W.wallAt(x, y, .5, w.top + 1) && !b.wings.some(q => q.top > w.top && W.wingDist(q, x, y) < 1)) bad.push('cannot fly over ' + name(b));
    }
  }
  assert.ok(open > 300 && roofs > 5000, `${open} open, ${roofs} roofs`); assert.deepEqual(bad.slice(0, 5), []);
});

test('a closed courtyard can be walked into, and driven into', () => {
  const C = shaped.filter(b => b.shape === 'court'), shut = []; assert.ok(C.length > 3, C.length + ' courtyards');
  for (const b of C) {
    const o = b.wings.find(w => w.over), cx = b.x + b.w / 2, cy = b.y + b.h / 2, px = o.x + o.w / 2, py = o.y + o.h / 2, X = Math.abs(px - cx) / b.w > Math.abs(py - cy) / b.h, dx = X ? Math.sign(px - cx) : 0, dy = X ? 0 : Math.sign(py - cy);
    for (let t = -30; t < 60 + (X ? o.w : o.h); t += 4) { const x = px - dx * t, y = py - dy * t; if (W.solidAt(x, y, 13, 13, b.base, 2)) { shut.push(name(b)); break; } }
    const G = W.playerGround(px, py, W.groundZ(px, py)); if (!(G.ceil === o.z0 && !G.roof)) shut.push('no ceiling ' + name(b));
  }
  assert.deepEqual(shut, []);
});

test('every door of a shaped building is in its wall with room before it, and a shed does not open against a wall', () => {
  const bad = []; let doors = 0, sheds = 0, blocked = 0;
  for (const b of shaped) {
    if (!W.interiorKindOf(b)) continue;
    for (const d of W.doorsOf(b)) {
      doors++; const o = d.porch ? 18 : 0, x = d.x - d.nx * o, y = d.y - d.ny * o;
      if (!W.wingOver(b, x - d.nx * 6, y - d.ny * 6) || W.wingOver(b, x + d.nx * 3, y + d.ny * 3)) bad.push('not in the wall ' + name(b));
      const p = W.doorPost(b, d); if (W.solidAt(p.x, p.y, 4, 4, b.base, 2) === b) bad.push('no room ' + name(b));
    }
  }
  for (const b of all) if (b.model === 'shed') { sheds++; const [nx, ny] = N[b.front], E = W.entranceOf(b); if (W.buildings.some(q => q !== b && E.x + nx * 11 > q.x - 3 && E.x + nx * 11 < q.x + q.w + 3 && E.y + ny * 11 > q.y - 3 && E.y + ny * 11 < q.y + q.h + 3)) blocked++; }
  assert.ok(doors > 1000, doors + ' doors'); assert.deepEqual(bad.slice(0, 5), []); assert.ok(blocked <= sheds * .02, `${blocked} of ${sheds} sheds`);
});

test('the shapes are the same however the world is built', () => {
  const sig = () => W.buildings.filter(b => b._u && b._u.spawn && b.wings).map(b => b.shape + b.wings.map(w => [w.x, w.y, w.w, w.h, w.top].map(v => v.toFixed(2)).join()).join(';')).join('|'), a = sig();
  W.buildWorld(SEED, { render: true }); assert.ok(sig() === a, 'drawn or not, the same shapes');
});
