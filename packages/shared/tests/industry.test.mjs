import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';

// v17.3: the land round an airport is zoned industrial, with heavy industry: works with smokestacks,
// grain mills, chemical plants, tank farms and distribution warehouses.
W.buildWorld('harbor-falcon-42', { render: false });
W.ensureAround([{ x: 0, y: 0 }], 16000);

test('zoning: works districts line the airport, and most of what stands round it is industry', () => {
  const L = W.layouts().get('S:0:0'), A = L.airport;
  assert.ok(A && A.w > 0, 'Port Meridian has its airport');
  const air = L.DISTRICTS.filter(d => d.air);
  assert.ok(air.length >= 2 && air.every(d => d.type === 'industrial'), `works districts by the field (${air.length})`);
  assert.equal(new Set(air.map(d => d.name)).size, 1, 'one name for the lot of them');
  assert.ok(W.inRect(L.yard.x + L.yard.w / 2, L.yard.y + L.yard.h / 2, A, 2600), 'the industrial yard is beside the airport');
  const S = W.settlement(0, 0);
  let near = 0, ind = 0;
  const INDUSTRY = new Set(['factory', 'stack', 'gsilo', 'headhouse', 'column', 'sphere', 'flare', 'tank', 'container', 'storage', 'cabin']);
  for (const b of W.buildings) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (W.inRect(cx, cy, A, 0) || !W.inRect(cx, cy, A, 1500) || !W.inRect(cx, cy, S.box, 0) || W.inRect(cx, cy, L.dtBox, 0)) continue;
    near++; if (b.kind === 'warehouse' || INDUSTRY.has(b.model)) ind++;
  }
  assert.ok(near > 50 && ind / near > .4, `industry round the field, downtown aside (${Math.round(ind / near * 100)}% of ${near})`);
});

test('heavy industry: stacks, mills, plants and tank farms, standing clear of the roads', () => {
  const by = m => W.buildings.filter(b => b.model === m);
  for (const [m, n] of [['stack', 3], ['factory', 3], ['gsilo', 4], ['headhouse', 1], ['column', 2], ['sphere', 1], ['flare', 1]]) assert.ok(by(m).length >= n, `${m}s around Port Meridian (${by(m).length})`);
  for (const b of by('stack')) assert.ok(b.H >= 250 && b.H <= 650 && b.w <= 42, `a stack 25–65 m tall and slim (${Math.round(b.H / 10)} m)`);
  assert.ok(by('stack').some(b => b.smoke !== false), 'some stacks are smoking');
  for (const m of ['stack', 'gsilo', 'headhouse', 'column', 'sphere', 'flare', 'factory']) for (const b of by(m)) {
    assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 0), `${m} at ${b.x | 0},${b.y | 0} is off the road`);
    assert.ok(!b.props || !b.props.length, `${m} has no roof clutter`);
  }
  const lots = k => W.LOTS.filter(l => l.k === k).length;
  assert.ok(lots('works') >= 3 && lots('tankfarm') >= 1 && lots('plant') >= 1, 'works, tank farms and a chemical plant');
  assert.ok(W.LOTS.some(l => l.items && l.items.some(i => i.t === 'piperack')), 'pipe racks run between the plant units');
  assert.ok(W.buildings.some(b => b.kind === 'warehouse' && b.big && b.docks), 'distribution warehouses with their loading doors');
});
