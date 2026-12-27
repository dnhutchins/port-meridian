// (v25.17) The maps mark tunnels: broken edges under the cover, a bar at each mouth, the streets above whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakePage, fakeElement } from './fake-page.mjs';
globalThis.devicePixelRatio ??= 1;
const W = await import('#engine/world');
const { createBigMap } = await import('../src/big-map.js');

// a canvas that notes each stroke: its colour, width, dashes, points and whether it was clipped
function recorder() {
  const all = [], st = { strokeStyle: '', lineWidth: 1, dash: [], clipped: false }, stack = []; let path = [];
  const g = new Proxy(st, { get(t, k) {
    if (k === 'all') return all; if (k in t) return t[k];
    return (...a) => { if (k === 'beginPath') path = []; else if (k === 'moveTo' || k === 'lineTo') path.push({ x: a[0], y: a[1] }); else if (k === 'setLineDash') t.dash = a[0]; else if (k === 'clip') t.clipped = true;
      else if (k === 'save') stack.push({ ...t }); else if (k === 'restore') Object.assign(t, stack.pop()); else if (k === 'stroke') all.push({ col: t.strokeStyle, w: t.lineWidth, dash: t.dash, clip: t.clipped, pts: path }); };
  } });
  return g;
}
test('map: a tunnel is marked from mouth to mouth, on the plan and on the tiles', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: -7000, y: -3000 }], 6000);
  const r = W.roadPaths.find(q => q && q.tunnels), F = r.tunnels[0]; assert.ok(F, 'the city has one');
  const P = fakePage(), ctx = []; const canvas = () => { const e = fakeElement('canvas'), g = recorder(); e.getContext = () => g; ctx.push(g); return e; };
  P.$('bigMapCanvas').getContext = () => plan; const plan = recorder(), make = document.createElement; document.createElement = canvas;
  try {
    const game = { $: P.$, canvas: fakeElement('canvas'), mini: fakeElement('mini'), mctx: {}, esc: String, viewVeh: () => null, toast() {}, shadeN: () => 0, worldPolyT() {}, sigTime: () => 0, objectiveTarget: () => null, ISO: {}, padPrompts: () => false,
      cart: {}, elsewhere: null, gameStarted: true, frameNo: 1, elapsed: 0, me: { x: F.x, y: F.y, a: 0 } };
    const map = createBigMap(game); map.openBigMap();
    const check = (list, what) => {
      const near = (q, k) => Math.hypot(q.x - F.pts[k].x, q.y - F.pts[k].y) < 220, broken = list.filter(s => s.dash.length && s.col === '#2b3436' && s.pts.length === F.kb - F.ka + 1);
      assert.ok(broken.some(s => near(s.pts[0], F.ka) && near(s.pts.at(-1), F.kb)), `${what}: broken edges under the cover`);
      for (const k of [F.ka, F.kb]) assert.ok(list.some(s => s.col === '#f4f4ee' && s.pts.length === 2 && near(s.pts[0], k) && !s.dash.length), `${what}: a bar at each mouth`);
    };
    map.bm.s = .05; map.drawBigMap(); check(plan.all, 'plan'); plan.all.length = ctx.length = 0;
    map.bm.s = .2; for (let i = 0; i < 12; i++) map.drawBigMap(); const tiles = ctx.flatMap(g => g.all); assert.ok(tiles.length, 'tiles were made'); check(tiles, 'tiles');
    assert.ok(tiles.some(s => s.clip && !s.dash.length && s.col === '#3f474a'), 'the street above is drawn again, whole');
  } finally { document.createElement = make; }
});
test('map: a built town\'s airport is where it really is, for the map and for the GPS', () => {
  const P = fakePage(), S = [...W.layouts()].find(([, L]) => L.airport?.w > 0); assert.ok(S, 'a built town with an airport'); const A = S[1].airport;
  const map = createBigMap({ $: P.$, canvas: fakeElement('canvas'), mini: fakeElement('mini'), mctx: {}, esc: String, viewVeh: () => null, toast() {}, cart: {}, me: { x: A.x, y: A.y, a: 0 } });
  const near = map.gatherPois().filter(q => q.kind === 'airport')[0]; assert.ok(Math.abs(near.x - A.x - A.w / 2) < 1 && Math.abs(near.y - A.y - A.h / 2) < 1, 'marked in its middle');
});
test('map: an express line is broken exactly where it runs in a tunnel', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/big-map.js', import.meta.url), 'utf8'), a = src.indexOf('const railRuns'), b = src.indexOf('function renderMapTile(');
  const out = [], strokeRail = new Function('bmStroke', src.slice(a, b) + ';return strokeRail;')((g, pts) => out.push([g.dash.length > 0, pts[0].x, pts.at(-1).x]));
  strokeRail({ setLineDash(d) { this.dash = d; } }, { col: '#fff', mode: [0, 0, 2, 2, 2, 1, 1], pts: [0, 1, 2, 3, 4, 5, 6].map(x => ({ x, y: 0 })) }, 20, 50);
  assert.deepEqual(out, [[false, 0, 2], [true, 2, 5], [false, 5, 6]]);
});
