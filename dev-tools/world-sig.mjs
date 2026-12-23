// World identity check (16.2): node dev-tools/world-sig.mjs <projectRoot> [budget=5]
// Streams a path through the Port Meridian metro the way the client does (small budget, units
// interleaved) and hashes everything generated: buildings, lots, lamps, trees, props, road pieces with
// their pavement and marking runs, junctions, lanes, ramps, races, parked cars. Run it on two builds
// (or two budgets): a change meant to be performance-only must print the same lines (ms aside).
// Run it alone: the budget is time, so on a busy machine less gets loaded and the lines differ.
import { where } from './where.mjs';
const W = await import(process.argv[2] + '/' + where(process.argv[2], 'world'));
W.buildWorld('harbor-falcon-42');
const budget = +(process.argv[3] || 5);
let x = -16000, y = 2000; const T0 = performance.now(), seen = new Map();
const H = s => { let h = 7; for (let k = 0; k < s.length; k++) h = (h * 31 + s.charCodeAt(k)) >>> 0; return h; };
const f = v => typeof v === 'number' ? v.toFixed(2) : String(v);
for (let i = 0; i < 900; i++) {
  if (i < 600) x += 50;
  W.streamWorld([{ x, y }], { load: 10500, keep: 1e9, budget });
  for (const k of ['S:0:0', 'S:1:0', 'S:0:1', 'S:-1:0']) { const u = W.unitOf(k); if (u && u.state === 'ready' && !seen.has(k)) {
    const sig = [u.buildings.map(b => [b.x, b.y, b.w, b.h, b.top, b.model].map(f).join(',')).join('|'), u.lots.map(L => [L.x, L.y, L.w, L.h, L.kind].map(f).join(',')).join('|'),
      u.lamps.map(l => [l.x, l.y].map(f).join(',')).join('|'), u.trees.map(t => [t.x, t.y].map(f).join(',')).join('|'), u.props.map(p => [p.x, p.y, p.k, p.id].map(f).join(',')).join('|'),
      u.pieces.length + ':' + u.pieces.slice(0, 2000).map(p => [p.mx, p.my].map(f).join(',')).join('|'), u.ramps.map(r => r.id + '@' + f(r.x)).join('|'), u.races.map(r => r.id + '@' + f(r.x)).join('|'),
      u.parked.map(c => [c.x, c.y, c.type].map(f).join(',')).join('|'), u.roads.length].join('#');
    seen.set(k, `${k} b${u.buildings.length} p${u.props.length} pc${u.pieces.length} h${H(sig)}`); } }
}
console.log([...seen.values()].join('\n'));
// everything else loaded: buildings+trees+props by unit, summed into one hash
const tot = H(W.buildings.map(b => [b.x, b.y, b.w].map(f).join(',')).sort().join('|') + '#' + W.trees.map(t => f(t.x) + ',' + f(t.y)).sort().join('|') + '#' + W.RAMPS.map(r => r.id + '@' + f(r.x)).sort().join('|'));
const jh = H(W.roadPaths.map(r => r ? r.index + ':' + r.junctions.map(j => f(j.s) + '>' + j.to + '@' + f(j.ts) + (j.end ? 'e' + f(j.gap) : '')).join(',') : '-').join('|'));
const ph = H(W.roadPieces.map(p => p.joint ? 'J' + f(p.mx) + ',' + f(p.my) + (p.ring ? 'r' + p.ring.inn.length : '') + (p.miter ? 'm' : '') : [p.mx, p.my, p.h0, p.h1].map(f).join(',') + p.side.map(sd => sd.map(q => f(q.t0) + '-' + f(q.t1) + ':' + q.w).join(';')).join('/') + '#' + p.markRuns.map(q => f(q.t0) + '-' + f(q.t1)).join(';') + (p.verge ? 'v' : '')).join('|'));
console.log('junctions h', jh, 'roads', W.roadPaths.filter(Boolean).length, 'pieces h', ph, W.roadPieces.length, 'lanes', W.LANES.length);
console.log('all loaded: buildings', W.buildings.length, 'trees', W.trees.length, 'ramps', W.RAMPS.length, 'h', tot, 'ms', Math.round(performance.now() - T0));
