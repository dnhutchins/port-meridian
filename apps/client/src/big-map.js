// Port Meridian — the maps (split from game.js in v22.12, docs/PANELS-DESIGN.md): the radar and its tiles, the big map with
// its places, and the GPS route on the map, the radar and the road.
import * as W from '#engine/world';
const { clamp, rgbaColor, buildings, vehicles, roadPaths, MECHANICS, terrainHeight } = W;

export function createBigMap(game) {
const {
  canvas, mini, mctx, $, esc, viewVeh, toast, shadeN, worldPolyT, sigTime, objectiveTarget, ISO, padPrompts
} = game;
// ---- radar ------------------------------------------------------------------
// Radar: the world is drawn in 2 km tiles on demand (and redrawn when towns stream in or out).
const MAP_SCALE = .25, MTILE = 2048, mapTiles = new Map();
let mapRedrawAt = 0;
function mapTilesDirty(box) { for (const [, t] of mapTiles) if (t.x < box.x + box.w + 200 && t.x + MTILE > box.x - 200 && t.y < box.y + box.h + 200 && t.y + MTILE > box.y - 200) t.stale = true; }
const LOT_MAP = { parking: '#4a5255', plaza: '#a3a99b', scrap: '#8c8670', vacant: '#94866a', yard: '#8f8e6c', garden: '#7a9a58', drive: '#9a9890', forecourt: '#3f4649', court: '#4a6a8a', playground: '#8a6a4a', allotment: '#6a7a48', pitch: '#6f9a4a', cemetery: '#6a8a5a', containers: '#8a8676', storage: '#4f5558', depot: '#8a8c86', site: '#8a7556', lumber: '#8f8a7c', tankfarm: '#8f8a7c', trailers: '#958c78', green: '#74a050', orchard: '#6f8f48', pen: '#6f5a40', farmyard: '#9a8f78' };
const FIELD_MAP = { wheat: '#b9a865', corn: '#7f8f47', furrow: '#7b6650', hay: '#a8a466', green: '#6f9152' };
// (v25.17) Tunnels, as maps show them: the open ramps between their walls, a bar at each mouth, and under the cover a pale road
// with broken edges; the streets that pass over it are drawn again on top, whole. px: the world units in one pixel, for the
// plan far out, where a road is thinner than a line can be drawn.
const mainRoad = r => r && !r.raised && (r.kind === 'avenue' || r.kind === 'boulevard');
function drawTunnels(g, roads, hit, px = 0) {
  const wide = (w, m) => Math.max(w, m * px);
  for (const r of roads) for (const F of (r && r.tunnels) || []) {
    if (!hit(F.x - F.rad, F.y - F.rad, 2 * F.rad, 2 * F.rad)) continue;
    const half = wide(F.half, 1.6), line = (a, b, l, w, col, dash = []) => { g.beginPath(); for (let k = a; k <= b; k++) { const q = F.pts[k], x = q.x - q.ty * l, y = q.y + q.tx * l; k > a ? g.lineTo(x, y) : g.moveTo(x, y); } g.setLineDash(dash); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
    const n = F.pts.length - 1, d = wide(56, 5), e = wide(12, 1.3);
    g.lineCap = 'butt';
    line(F.ka, F.kb, 0, 2 * half + e, '#8fa586'); line(F.ka, F.kb, 0, 2 * half - e, '#7d8f80');
    for (const side of [-1, 1]) { line(F.ka, F.kb, side * half, e, '#2b3436', [d, d * .7]); line(0, F.ka, side * half, e, '#c9cbbf'); line(F.kb, n, side * half, e, '#c9cbbf'); }
    for (const k of [F.ka, F.kb]) { const q = F.pts[k], w = half + wide(24, 2.5); g.beginPath(); g.moveTo(q.x - q.ty * w, q.y + q.tx * w); g.lineTo(q.x + q.ty * w, q.y - q.tx * w); g.setLineDash([]); g.lineWidth = wide(22, 2); g.strokeStyle = '#f4f4ee'; g.stroke(); }
    g.setLineDash([]); g.lineCap = 'round';
    for (const o of roads) {
      if (!o || !o.apart || (px && !mainRoad(o))) continue;   // (far out, only the streets the plan shows)
      for (const A of o.apart) if (A.under && A.o === r && Math.hypot(A.x - F.x, A.y - F.y) < F.rad) {
        g.save(); g.beginPath(); g.arc(A.x, A.y, A.R, 0, Math.PI * 2); g.clip(); g.lineWidth = wide(o.width, 1.4); g.strokeStyle = '#3f474a'; bmStroke(g, o.pts);
        if (!px) { g.lineWidth = 5; g.strokeStyle = 'rgba(225,221,196,.35)'; bmStroke(g, o.pts); }
        g.restore();
      }
    }
  }
}
// an express line in its colour, broken where it runs in a tunnel
const railRuns = new WeakMap();
function strokeRail(g, L, w, dash) {
  let R = railRuns.get(L);
  if (!R) { R = []; for (let k = 0; k < L.pts.length - 1;) { let e = k + 1; const u = L.mode[k] === 2; while (e < L.pts.length - 1 && (L.mode[e] === 2) === u) e++; R.push([u, L.pts.slice(k, e + 1)]); k = e; } railRuns.set(L, R); }
  g.strokeStyle = L.col; g.lineWidth = w;
  for (const [under, pts] of R) { g.lineCap = under ? 'butt' : 'round'; g.setLineDash(under ? [dash, dash * .8] : []); bmStroke(g, pts, 5); }
  g.setLineDash([]); g.lineCap = 'round';
}
function renderMapTile(tx, ty) {
  const x0 = tx * MTILE, y0 = ty * MTILE, cv = document.createElement('canvas'); cv.width = cv.height = MTILE * MAP_SCALE;
  const g = cv.getContext('2d'), hit = (x, y, w, h) => x < x0 + MTILE && x + w > x0 && y < y0 + MTILE && y + h > y0;
  g.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, -x0 * MAP_SCALE, -y0 * MAP_SCALE);
  const tileRivers = W.riversNear({ x: x0, y: y0, w: MTILE, h: MTILE }, 200), wet = tileRivers.length > 0 || W.lakesNear({ x: x0, y: y0, w: MTILE, h: MTILE }, 0).length > 0;
  for (let x = x0; x < x0 + MTILE; x += 64) for (let y = y0; y < y0 + MTILE; y += 64) { const k = clamp(terrainHeight(x + 32, y + 32) / 300, 0, 1), wa = wet ? W.waterAt(x + 32, y + 32) : null; g.fillStyle = wa ? (wa.kind === 'playa' ? '#d6cbb0' : '#5d8ea3') : `rgb(${100 + k * 55 | 0},${128 + k * 32 | 0},${96 + k * 18 | 0})`; g.fillRect(x, y, 65, 65); }
  g.strokeStyle = '#5d8ea3'; g.lineJoin = g.lineCap = 'round';
  for (const Rv of tileRivers) { for (let i = 0; i < Rv.pts.length - 1; i++) { g.lineWidth = Math.max(40, Rv.w[i]); g.beginPath(); g.moveTo(Rv.pts[i].x, Rv.pts[i].y); g.lineTo(Rv.pts[i + 1].x, Rv.pts[i + 1].y); g.stroke(); } }
  for (const L of W.LOTS) if (L.k === 'field' && hit(L.x, L.y, L.w, L.h)) { g.fillStyle = FIELD_MAP[L.crop] || '#6f9152'; g.fillRect(L.x, L.y, L.w, L.h); }
  for (const L of W.layouts().values()) {
    g.fillStyle = 'rgba(128,175,117,.95)'; for (const p of L.parks) if (hit(p.x, p.y, p.w, p.h)) g.fillRect(p.x, p.y, p.w, p.h);
    if (L.civic.w > 0) { g.fillStyle = '#a7ad9f'; g.fillRect(L.civic.x, L.civic.y, L.civic.w, L.civic.h); }
    if (L.airport.w > 0) { g.fillStyle = '#8b9692'; g.fillRect(L.airport.x, L.airport.y, L.airport.w, L.airport.h); g.fillStyle = '#303a3e'; for (const r of L.RUNWAYS) g.fillRect(r.x, r.y, r.w, r.h); }
    if (L.yard.w > 0) { g.fillStyle = 'rgba(150,140,110,.55)'; g.fillRect(L.yard.x, L.yard.y, L.yard.w, L.yard.h); }
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  const roads = roadPaths.filter(r => { if (!r) return false; if (!r.bb) { const xs = r.pts.map(p => p.x), ys = r.pts.map(p => p.y); r.bb = { x: Math.min(...xs) - 70, y: Math.min(...ys) - 70 }; r.bb.w = Math.max(...xs) + 70 - r.bb.x; r.bb.h = Math.max(...ys) + 70 - r.bb.y; } return hit(r.bb.x, r.bb.y, r.bb.w, r.bb.h); });
  for (const r of roads) if (!r.raised) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = r.kind === 'highway' || r.ist ? '#4a4f52' : '#3f474a'; g.lineWidth = r.width; g.stroke(); }
  for (const r of roads) if (!r.raised) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = r.ist || r.ramp ? 'rgba(90,150,230,.75)' : r.kind === 'highway' ? 'rgba(240,200,110,.55)' : 'rgba(225,221,196,.35)'; g.lineWidth = r.ist ? 16 : r.kind === 'highway' ? 9 : 5; g.stroke(); }
  drawTunnels(g, roads, hit);
  // (v25.4) the expressway and its ramps, over everything
  const up = roads.filter(r => r.raised).sort((a, b) => (b.ramp && !b.link ? 1 : 0) - (a.ramp && !a.link ? 1 : 0)), path = r => { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); };
  for (const [w, col] of [[12, '#c9cbbf'], [0, '#3f474a']]) for (const r of up) { path(r); g.lineWidth = r.width + w; g.strokeStyle = col; g.stroke(); }
  for (const r of up) { path(r); g.lineWidth = r.ramp && !r.link ? 9 : 16; g.strokeStyle = 'rgba(90,150,230,.85)'; g.stroke(); }
  // (v25.1) a road over another: its deck drawn again over the street below, with its two parapets
  for (const r of roads) for (const F of r.overs || []) {
    const P = F.pts.filter((q, i) => Math.abs(i * F.step + F.s0 - F.sc) < F.flat + 60), line = (l, w, col) => { g.beginPath(); P.forEach((q, i) => { const x = q.x - q.ty * l, y = q.y + q.tx * l; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
    g.lineCap = 'butt'; line(0, 2 * F.hw, '#3f474a'); line(-F.hw, 12, '#c9cbbf'); line(F.hw, 12, '#c9cbbf'); g.lineCap = 'round';
  }
  g.strokeStyle = 'rgba(176,148,100,.9)'; for (const L of W.LANES) { if (!L.pts.some(p => hit(p.x - 300, p.y - 300, 600, 600))) continue; g.beginPath(); L.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.lineWidth = L.wid * 1.4; g.stroke(); }
  for (const L of W.LOTS) if (LOT_MAP[L.k] && hit(L.x, L.y, L.w, L.h)) {
    g.fillStyle = LOT_MAP[L.k]; g.fillRect(L.x, L.y, L.w, L.h);
    if (L.mouth && L.mouth.quad) { g.beginPath(); L.mouth.quad.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.fill(); }   // (v25.0) its way in
  }
  for (const b of buildings) if (hit(b.x, b.y, b.w, b.h)) { g.fillStyle = b.deck ? '#5b6266' : b.mall ? 'rgba(60,52,44,.85)' : b.barn ? 'rgba(110,52,40,.85)' : 'rgba(30,43,47,.72)'; for (const w of W.wingsOf(b)) g.fillRect(w.x, w.y, w.w, w.h); }
  for (const m of MECHANICS) if (hit(m.cx - 60, m.cy - 60, 120, 120)) { g.fillStyle = '#2f9e62'; g.fillRect(m.cx - 55, m.cy - 55, 110, 110); g.fillStyle = '#fff'; g.fillRect(m.cx - 36, m.cy - 10, 72, 20); g.fillRect(m.cx - 10, m.cy - 36, 20, 72); }
  return { x: x0, y: y0, cv, used: game.frameNo };
}
function drawMapTiles(t, R) {
  let made = 0;
  for (let tx = Math.floor((t.x - R) / MTILE); tx <= Math.floor((t.x + R) / MTILE); tx++) for (let ty = Math.floor((t.y - R) / MTILE); ty <= Math.floor((t.y + R) / MTILE); ty++) {
    const k = W.hkey(tx, ty); let T0 = mapTiles.get(k);
    if (!T0) { if (made++ > 0) continue; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
    // a tile the world changed under keeps showing until it's redrawn, one every 10 frames at most
    else if (T0.stale && !made && game.frameNo - mapRedrawAt > 10) { made++; mapRedrawAt = game.frameNo; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
    T0.used = game.frameNo; mctx.drawImage(T0.cv, T0.x, T0.y, MTILE, MTILE);
  }
  if (mapTiles.size > 30) for (const [k, T0] of mapTiles) if (game.frameNo - T0.used > 120) mapTiles.delete(k);
}
// the express lines on the map: a dark casing and the line's colour, the stations as white bars
// along their platforms, the trains as bright dashes
function drawMapRail(t, R) {
  const box = { x: t.x - R, y: t.y - R, w: 2 * R, h: 2 * R }, lines = W.railLinesNear(box, 0, true);
  if (!lines.length) return;
  mctx.lineCap = 'round'; mctx.lineJoin = 'round';
  for (const pass of [0, 1]) for (const L of lines) {
    if (pass) { strokeRail(mctx, L, 22, 60); continue; }
    mctx.strokeStyle = 'rgba(10,14,18,.85)'; mctx.lineWidth = 40; bmStroke(mctx, L.pts, 5);
  }
  const now = sigTime();
  mctx.fillStyle = '#ffffff';
  for (const L of lines) for (const tr of W.railTrains(L, now)) {
    const a = W.railPoint(L, tr.s + tr.dir * 760, tr.off), b = W.railPoint(L, tr.s - tr.dir * 760, tr.off);
    mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 34; mctx.beginPath(); mctx.moveTo(a.x, a.y); mctx.lineTo(b.x, b.y); mctx.stroke();
  }
  for (const st of W.stationsNear(box, 0)) {
    const sw = W.stationWidth(st);
    mctx.fillStyle = 'rgba(10,14,18,.9)'; mctx.fillRect(st.x - W.RAIL.plat - 30, st.y - sw / 2 - 30, 2 * W.RAIL.plat + 60, sw + 60);
    mctx.fillStyle = '#f4f4ee'; mctx.fillRect(st.x - W.RAIL.plat, st.y - sw / 2, 2 * W.RAIL.plat, sw);
  }
}
// ============================================================================================
// THE MAP (N or Tab, or click the radar): zoom from the city and its neighbours down to a block.
// Far out it draws the world's plan straight from the generator (towns' street grids, highways,
// interstates, lanes, rail, water, airports), so it covers places not yet built; closer in, the
// radar's detailed tiles (lots, fields, parks) and then every building. Places of interest can be
// picked and a GPS route set: it is drawn on the map, on the radar and on the road ahead of you.
// ============================================================================================
const bigMapEl = $('bigMap'), bmc = $('bigMapCanvas'), bctx = bmc.getContext('2d');
const POI_KIND = {
  garage: { label: 'GARAGES', icon: 'G', col: '#3fbf7a' }, gas: { label: 'GAS', icon: 'F', col: '#e8a83a' },
  dealer: { label: 'CAR DEALERS', icon: '$', col: '#5a9be6' }, diner: { label: 'DINERS', icon: 'D', col: '#e06a52' },
  station: { label: 'STATIONS', icon: 'R', col: '#a77ee0' }, airport: { label: 'AIRPORTS', icon: 'A', col: '#9aa8ae' },
  relay: { label: 'OBJECTIVE', icon: '⚡', col: '#63dfe6' }, pin: { label: 'PIN', icon: '•', col: '#46d2ff' }, interceptor: { label: 'INTERCEPTOR', icon: '✦', col: '#38e8ff' },
  ...game.cart.markKinds   // the cartridge's own; each may say when it is listed: shown()
};
const BM_MIN = .009, BM_MAX = .55;   // (out: the city and its neighbours, ~15 km across; in: a block or two)
let mapOpen = false, gps = null;
const bm = { x: 0, y: 0, s: .03, drag: null, sel: null, pois: [], poiAt: -9, cats: { garage: 1, gas: 1, dealer: 1, diner: 1, station: 1, airport: 1, relay: 1, interceptor: 1, ...Object.fromEntries(Object.keys(game.cart.markKinds || {}).map(k => [k, 1])) }, listAt: -9, lakes: new Map() };
// (v25.17) a town that is built has the airport it got, or none; of the others, every place one may come
const airportsOf = S => { const A = W.layouts().get(S.key)?.airport; return A ? (A.w > 0 ? [A] : []) : S.pads || []; };
const placeName = (x, y) => W.townAt(x, y) || W.regionName(x, y) || '';
function gatherPois() {
  const o = viewVeh() || game.me, out = [], seen = new Set(), R = 60000, box = { x: o.x - R, y: o.y - R, w: 2 * R, h: 2 * R };
  const add = (kind, name, x, y) => { const k = kind + Math.round(x / 200) + ',' + Math.round(y / 200); if (seen.has(k)) return; seen.add(k); out.push({ kind, name, x, y, d: Math.hypot(x - o.x, y - o.y) }); };
  for (const m of MECHANICS) add('garage', m.name || 'Garage', m.cx, m.cy);
  for (const b of buildings) { if (b.gasShop) add('gas', 'Gas · ' + placeName(b.x, b.y), b.x + b.w / 2, b.y + b.h / 2); else if (b.model === 'diner') add('diner', 'Diner · ' + placeName(b.x, b.y), b.x + b.w / 2, b.y + b.h / 2); }
  for (const L of W.LOTS) if (L.dealer) add('dealer', 'Car dealer · ' + placeName(L.x, L.y), L.x + L.w / 2, L.y + L.h / 2);
  for (const st of W.stationsNear(box, 0)) add('station', `${st.name} station`, st.x, st.y);
  for (const S of W.settlementsNear(box, 0)) { const P = airportsOf(S)[0]; if (P) add('airport', `${S.name} airport`, P.x + P.w / 2, P.y + P.h / 2); }
  for (const m of game.cart.marks?.() || []) add(m.kind, m.name, m.x, m.y);   // the cartridge's: `relay` is the current objective
  for (const v of vehicles) if (v.type === 'interceptor' && !v.hidden) add('interceptor', 'Meridian Interceptor', v.x, v.y);   // (v20.2) the warp-drive test aircraft
  out.sort((a, b) => a.d - b.d);
  return out;
}
// a lake as a little picture of where waterAt says there is water (made once)
function lakeCanvas(L) {
  let cv = bm.lakes.get(L.key); if (cv) return cv;
  const n = 48, R = L.R * 1.15; cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d');
  g.fillStyle = '#5d8ea3';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = L.x - R + (i + .5) * 2 * R / n, y = L.y - R + (j + .5) * 2 * R / n, w = W.waterAt(x, y); if (w && w.kind !== 'river') g.fillRect(i, j, 1, 1); }
  if (bm.lakes.size > 200) bm.lakes.clear(); bm.lakes.set(L.key, cv); return cv;
}
function openBigMap() {
  if (mapOpen || !game.gameStarted) return;
  if (game.elsewhere) { game.toast(game.cart.space.noMap); return; }   // (v22.18)
  mapOpen = true; game.keys = Object.create(null); game.dragging = false;
  const o = viewVeh() || game.me; bm.x = o.x; bm.y = o.y; if (!bm.opened) { bm.s = .016; bm.opened = true; }
  bm.pois = gatherPois(); bm.poiAt = game.elapsed; bigMapEl.classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
  renderBmSide(true);
}
function closeBigMap() { if (!mapOpen) return; mapOpen = false; bm.drag = null; bigMapEl.classList.add('hidden'); }
function bmView() { const Wd = bmc.clientWidth || 1, Hd = bmc.clientHeight || 1; return { Wd, Hd, box: { x: bm.x - Wd / 2 / bm.s, y: bm.y - Hd / 2 / bm.s, w: Wd / bm.s, h: Hd / bm.s } }; }
const bmToWorld = (sx, sy) => { const { Wd, Hd } = bmView(); return { x: bm.x + (sx - Wd / 2) / bm.s, y: bm.y + (sy - Hd / 2) / bm.s }; };
const bmToScreen = (x, y) => { const { Wd, Hd } = bmView(); return { x: (x - bm.x) * bm.s + Wd / 2, y: (y - bm.y) * bm.s + Hd / 2 }; };
function bmZoom(f, sx, sy) {
  const { Wd, Hd } = bmView(); if (sx === undefined) { sx = Wd / 2; sy = Hd / 2; }
  const p = bmToWorld(sx, sy); bm.s = clamp(bm.s * f, BM_MIN, BM_MAX);
  bm.x = p.x - (sx - Wd / 2) / bm.s; bm.y = p.y - (sy - Hd / 2) / bm.s;
}
function bmStroke(g, pts, step = 1) { g.beginPath(); for (let k = 0; k < pts.length; k += step) k ? g.lineTo(pts[k].x, pts[k].y) : g.moveTo(pts[k].x, pts[k].y); const e = pts[pts.length - 1]; g.lineTo(e.x, e.y); g.stroke(); }
function drawBigMap() {
  const dpr = Math.min(2, devicePixelRatio || 1), { Wd, Hd, box } = bmView();
  if (bmc.width !== Math.round(Wd * dpr) || bmc.height !== Math.round(Hd * dpr)) { bmc.width = Math.round(Wd * dpr); bmc.height = Math.round(Hd * dpr); }
  const g = bctx, s = bm.s, px = 1 / s, wide = (w, minPx) => Math.max(w, minPx * px);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#56704d'; g.fillRect(0, 0, Wd, Hd);
  g.save(); g.translate(Wd / 2, Hd / 2); g.scale(s, s); g.translate(-bm.x, -bm.y);
  g.lineCap = g.lineJoin = 'round';
  const sets = W.settlementsNear(box, 0);
  for (const S of sets) { g.fillStyle = 'rgba(196,188,160,.28)'; g.fillRect(S.core.x, S.core.y, S.core.w, S.core.h); }
  for (const L of W.lakesNear(box, 0)) if (!L.dry) g.drawImage(lakeCanvas(L), L.x - L.R * 1.15, L.y - L.R * 1.15, L.R * 2.3, L.R * 2.3);
  g.strokeStyle = '#5d8ea3';
  for (const Rv of W.riversNear(box, 0)) for (let i = 0; i < Rv.pts.length - 1; i += 2) { g.lineWidth = wide(Rv.w[i] || 60, 1.5); g.beginPath(); g.moveTo(Rv.pts[i].x, Rv.pts[i].y); const q = Rv.pts[Math.min(Rv.pts.length - 1, i + 2)]; g.lineTo(q.x, q.y); g.stroke(); }
  g.fillStyle = '#8b9692'; for (const S of sets) for (const P of airportsOf(S)) g.fillRect(P.x, P.y, P.w, P.h);
  // the plan: towns' streets, lanes, highways, interstates and their ramps
  g.strokeStyle = '#3f474a';
  for (const S of sets) for (const st of S.streets) { g.lineWidth = wide(st.width, st.kind === 'local' ? .8 : 1.4); bmStroke(g, st.pts); }
  g.strokeStyle = '#3f474a'; for (const r of roadPaths) if (mainRoad(r)) { g.lineWidth = wide(r.width, 1.4); bmStroke(g, r.pts, 2); }   // (v25.17) a built town's main roads outside its centre, which the tunnels are on
  drawTunnels(g, roadPaths, (x, y, w, h) => x < box.x + box.w && x + w > box.x && y < box.y + box.h && y + h > box.y, px);   // (v25.17) of the towns built so far
  const hws = W.highwaysNear(box, 0, true);
  for (const H of hws) if (H.lane) { g.strokeStyle = 'rgba(176,148,100,.95)'; g.lineWidth = wide(H.width, 1); bmStroke(g, H.pts, 3); }
  for (const H of hws) if (!H.lane && !H.ist && !H.ramp) { g.strokeStyle = '#1d2326'; g.lineWidth = wide(H.width + 30, 3.4); bmStroke(g, H.pts, 3); g.strokeStyle = H.kind === 'highway' ? '#e3b45c' : '#d8c79a'; g.lineWidth = wide(H.width, 2); bmStroke(g, H.pts, 3); }
  for (const H of hws) if (H.ramp) { g.strokeStyle = '#6fa3e6'; g.lineWidth = wide(H.width, 1.2); bmStroke(g, H.pts, 2); }
  for (const H of hws) if (H.ist) {
    g.strokeStyle = '#13202c'; g.lineWidth = wide(2 * W.IST.half + 40, 5); bmStroke(g, H.pts, 4);
    if (s < .1) { g.strokeStyle = '#4f8fd9'; g.lineWidth = wide(2 * W.IST.half, 3); bmStroke(g, H.pts, 4); }
    else for (const side of [1, -1]) { g.strokeStyle = '#4f8fd9'; g.lineWidth = wide(W.IST.cw, 2); bmStroke(g, W.istCarriage(H, side), 4); }
  }
  for (const r of roadPaths) if (r && r.raised) { g.strokeStyle = '#13202c'; g.lineWidth = wide(r.width + 30, r.ramp && !r.link ? 2 : 4); bmStroke(g, r.pts, 3); }   // (v25.4) a city's expressway, once it is built
  for (const r of roadPaths) if (r && r.raised) { g.strokeStyle = r.ramp && !r.link ? '#6fa3e6' : '#4f8fd9'; g.lineWidth = wide(r.width - 20, r.ramp && !r.link ? 1 : 2.4); bmStroke(g, r.pts, 3); }
  // closer in, where the world is built: the radar's tiles over the plan (they're opaque, and show the real roads, lots and fields)
  if (s >= .12) {
    let made = 0;
    for (let tx = Math.floor(box.x / MTILE); tx <= Math.floor((box.x + box.w) / MTILE); tx++) for (let ty = Math.floor(box.y / MTILE); ty <= Math.floor((box.y + box.h) / MTILE); ty++) {
      const x0 = tx * MTILE, y0 = ty * MTILE; if (!buildings.some(b => b.x < x0 + MTILE && b.x + b.w > x0 && b.y < y0 + MTILE && b.y + b.h > y0)) continue;
      const k = W.hkey(tx, ty); let T0 = mapTiles.get(k);
      if (!T0 || T0.stale) { if (made++ > 1) continue; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
      T0.used = game.frameNo; g.drawImage(T0.cv, T0.x, T0.y, MTILE, MTILE);
    }
  }
  for (const L of W.railLinesNear(box, 0, true)) { g.strokeStyle = 'rgba(10,14,18,.85)'; g.lineWidth = wide(60, 3.5); bmStroke(g, L.pts, 5); strokeRail(g, L, wide(30, 2), wide(60, 5)); }
  // close in: every building, crisp
  if (s >= .3) for (const b of buildings) { if (b.x > box.x + box.w || b.x + b.w < box.x || b.y > box.y + box.h || b.y + b.h < box.y || b.turbine) continue; g.fillStyle = b.deck ? '#5b6266' : b.barn ? '#6e3428' : '#26353a'; for (const w of W.wingsOf(b)) g.fillRect(w.x, w.y, w.w, w.h); }
  // the route
  if (gps && gps.pts) { g.strokeStyle = 'rgba(8,20,30,.9)'; g.lineWidth = wide(60, 7); bmStroke(g, gps.pts); g.strokeStyle = '#46d2ff'; g.lineWidth = wide(34, 4); bmStroke(g, gps.pts); }
  else if (gps) { const o = viewVeh() || game.me; g.setLineDash([12 * px, 9 * px]); g.strokeStyle = '#46d2ff'; g.lineWidth = 3 * px; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(gps.x, gps.y); g.stroke(); g.setLineDash([]); }
  g.restore();
  // labels and markers, in screen space
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (s < .25) for (const S of sets) { const p = bmToScreen(S.cx, S.cy); if (p.x < -100 || p.x > Wd + 100 || p.y < -20 || p.y > Hd + 20) continue; const big = S.kind === 'city' || S.metro; g.font = `900 ${big ? 13 : 11}px system-ui,sans-serif`; g.lineWidth = 4; g.strokeStyle = 'rgba(12,18,22,.85)'; g.strokeText(S.name, p.x, p.y); g.fillStyle = big ? '#ffffff' : '#e8eee8'; g.fillText(S.name, p.x, p.y); }
  if (s < .14) for (const H of hws) if (H.ist) { const m = H.pts[Math.floor(H.pts.length / 2)], p = bmToScreen(m.x, m.y); if (p.x < 0 || p.x > Wd || p.y < 0 || p.y > Hd) continue; g.fillStyle = '#1f4e9a'; g.strokeStyle = '#f4f4ee'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(p.x - 17, p.y - 9, 34, 18, 5); g.fill(); g.stroke(); g.fillStyle = '#c3241d'; g.fillRect(p.x - 16, p.y - 8, 32, 4); g.fillStyle = '#fff'; g.font = '900 10px system-ui,sans-serif'; g.fillText(H.name.slice(2), p.x, p.y + 2); }
  for (const P of bm.pois) {
    if (!bm.cats[P.kind] && P !== bm.sel) continue;
    const p = bmToScreen(P.x, P.y); if (p.x < -12 || p.x > Wd + 12 || p.y < -12 || p.y > Hd + 12) continue;
    const K = POI_KIND[P.kind], r = P === bm.sel ? 12 : 9;
    g.fillStyle = 'rgba(8,14,18,.85)'; g.beginPath(); g.arc(p.x, p.y, r + 2.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = K.col; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0b141c'; g.font = `900 ${r + 1}px system-ui,sans-serif`; g.fillText(K.icon, p.x, p.y + 1);
    if (P === bm.sel || s >= .45) { g.font = '800 11px system-ui,sans-serif'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(8,14,18,.9)'; g.strokeText(P.name, p.x, p.y - r - 10); g.fillStyle = '#fff'; g.fillText(P.name, p.x, p.y - r - 10); }
  }
  if (gps) { const p = bmToScreen(gps.x, gps.y); g.fillStyle = '#46d2ff'; g.strokeStyle = '#08141e'; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x, p.y); g.arc(p.x, p.y - 17, 8, Math.PI * .75, Math.PI * 2.25); g.closePath(); g.fill(); g.stroke(); }
  { const o = viewVeh() || game.me, q = bmToScreen(o.x, o.y), a = game.currentVehicle ? game.currentVehicle.a : game.me.a; g.save(); g.translate(q.x, q.y); g.rotate(a); g.fillStyle = '#fff'; g.strokeStyle = '#0b141c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, 7); g.lineTo(-3, 0); g.lineTo(-7, -7); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  // scale bar
  { const want = 120 / s, mag = 10 ** Math.floor(Math.log10(want)), u = [1, 2, 5, 10].map(k => k * mag).filter(v => v <= want).pop() || mag, w = u * s, x0 = 70, y0 = Hd - 26; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 - 5); g.lineTo(x0, y0); g.lineTo(x0 + w, y0); g.lineTo(x0 + w, y0 - 5); g.stroke(); g.fillStyle = '#fff'; g.font = '800 10px system-ui,sans-serif'; g.textAlign = 'left'; g.fillText(u >= 10000 ? `${u / 10000} km` : `${u / 10} m`, x0 + w + 8, y0 - 3); }
  if (padPrompts()) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(Wd / 2 - 12, Hd / 2); g.lineTo(Wd / 2 - 4, Hd / 2); g.moveTo(Wd / 2 + 4, Hd / 2); g.lineTo(Wd / 2 + 12, Hd / 2); g.moveTo(Wd / 2, Hd / 2 - 12); g.lineTo(Wd / 2, Hd / 2 - 4); g.moveTo(Wd / 2, Hd / 2 + 4); g.lineTo(Wd / 2, Hd / 2 + 12); g.stroke(); }   // (v21.34) the pad's crosshair: A routes here
  $('bmPlace').textContent = placeName(bm.x, bm.y).toUpperCase();
}
function poiAtScreen(sx, sy) { let best = null, bd = 15; for (const P of bm.pois) { if (!bm.cats[P.kind] && P !== bm.sel) continue; const p = bmToScreen(P.x, P.y), d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; best = P; } } return best; }
const fmtDist = d => d >= 10000 ? `${(d / 10000).toFixed(d >= 100000 ? 0 : 1)} km` : `${Math.round(d / 10 / 10) * 10} m`;
function renderBmSide(full) {
  const o = viewVeh() || game.me;
  if (full) $('bmCats').innerHTML = Object.entries(POI_KIND).filter(([k]) => k !== 'pin' && (!POI_KIND[k].shown || POI_KIND[k].shown())).map(([k, K]) => `<button data-cat="${k}" class="${bm.cats[k] ? 'on' : ''}" style="--c:${K.col}">${K.label}</button>`).join('');
  const P = bm.sel;
  $('bmSel').innerHTML = P ? `<b>${esc(P.name)}</b><small>${POI_KIND[P.kind].label} · ${fmtDist(Math.hypot(P.x - o.x, P.y - o.y))} away</small><div class="row"><button data-act="route">${gps && gps.x === P.x && gps.y === P.y ? 'ROUTE SET' : 'SET GPS ROUTE'}</button><button class="alt" data-act="centre">CENTRE</button>${gps ? '<button class="alt" data-act="clear">CLEAR GPS</button>' : ''}</div>`
    : gps ? `<b>${esc(gps.name)}</b><small>GPS · ${fmtDist(gps.left ?? 0)} to go</small><div class="row"><button class="alt" data-act="clear">CLEAR GPS</button></div>` : '';
  const list = bm.pois.filter(q => bm.cats[q.kind]).slice(0, 80);
  $('bmList').innerHTML = list.map((q, i) => `<div data-i="${bm.pois.indexOf(q)}" class="${q === bm.sel ? 'sel' : ''}"><i style="background:${POI_KIND[q.kind].col}">${POI_KIND[q.kind].icon}</i><span>${esc(q.name)}</span><em>${fmtDist(Math.hypot(q.x - o.x, q.y - o.y))}</em></div>`).join('') || '<div><span>Nothing of these kinds nearby yet: places fill in as the city is built round you.</span></div>';
}
$('bmCats').addEventListener('click', e => { const k = e.target.dataset?.cat; if (!k) return; bm.cats[k] = bm.cats[k] ? 0 : 1; renderBmSide(true); });
$('bmList').addEventListener('click', e => { const el = e.target.closest('[data-i]'); if (!el) return; const P = bm.pois[+el.dataset.i]; if (!P) return; bm.sel = P; bm.x = P.x; bm.y = P.y; if (bm.s < .08) bm.s = .08; renderBmSide(); });
$('bmSel').addEventListener('click', e => { const a = e.target.dataset?.act; if (!a) return; if (a === 'route' && bm.sel) setGps(bm.sel); else if (a === 'centre' && bm.sel) { bm.x = bm.sel.x; bm.y = bm.sel.y; } else if (a === 'clear') clearGps(); renderBmSide(); });
$('bmIn').onclick = () => bmZoom(1.6); $('bmOut').onclick = () => bmZoom(1 / 1.6); $('bmMe').onclick = () => { const o = viewVeh() || game.me; bm.x = o.x; bm.y = o.y; };
$('bmClose').onclick = closeBigMap;
mini.addEventListener('click', () => { if (game.gameStarted && !game.paused && !game.menuOpen) openBigMap(); });
bmc.addEventListener('wheel', e => { e.preventDefault(); bmZoom(Math.exp(-e.deltaY * .0016), e.offsetX, e.offsetY); }, { passive: false });
canvas.addEventListener('wheel', e => { if (!game.me || !game.me.inside) return; e.preventDefault(); ISO.zoom = clamp(ISO.zoom * Math.exp(-e.deltaY * .0012), .6, 1.8); }, { passive: false });   // (v20.0) zoom the view inside
bmc.addEventListener('mousedown', e => { if (e.button !== 0) return; bm.drag = { sx: e.clientX, sy: e.clientY, x: bm.x, y: bm.y, moved: false }; bmc.classList.add('drag'); });
addEventListener('mousemove', e => { const D = bm.drag; if (!D) return; const dx = e.clientX - D.sx, dy = e.clientY - D.sy; if (Math.abs(dx) + Math.abs(dy) > 4) D.moved = true; bm.x = D.x - dx / bm.s; bm.y = D.y - dy / bm.s; });
addEventListener('mouseup', e => { const D = bm.drag; if (!D) return; bm.drag = null; bmc.classList.remove('drag'); if (!D.moved && mapOpen) { const r = bmc.getBoundingClientRect(); bm.sel = poiAtScreen(e.clientX - r.left, e.clientY - r.top); renderBmSide(); } });
bmc.addEventListener('dblclick', e => { const P = poiAtScreen(e.offsetX, e.offsetY); if (P) { bm.sel = P; setGps(P); renderBmSide(); } });
bmc.addEventListener('contextmenu', e => { e.preventDefault(); const p = bmToWorld(e.offsetX, e.offsetY), P = { kind: 'pin', name: 'Pin · ' + placeName(p.x, p.y), x: p.x, y: p.y }; bm.sel = P; setGps(P); renderBmSide(); });
// ---- GPS: a route over the road network from wherever you are, kept fresh as you drive
function setGps(P) { gps = { name: P.name, kind: P.kind, x: P.x, y: P.y, pts: null, at: -9, left: 0 }; gpsRoute(); $('gpsBar').classList.remove('hidden'); toast(`GPS set: ${P.name}.`); }
function clearGps() { gps = null; $('gpsBar').classList.add('hidden'); }
function gpsRoute() {
  const o = viewVeh() || game.me; gps.at = game.elapsed;
  const a = W.roadHere(o.x, o.y, o.z, 900), b = W.nearestRoadSample(gps.x, gps.y, 1800);
  const r = a && b ? W.findRoute(a.ri, a.s, b.ri, b.s) : null;
  if (!r) { gps.pts = null; return; }   // not built out there yet: a straight line until it is
  const pts = [{ x: o.x, y: o.y }];
  for (const sg of r.segs) { const R = roadPaths[sg.ri]; if (!R) continue; const n = Math.max(1, Math.ceil(Math.abs(sg.s1 - sg.s0) / 40)); for (let k = 0; k <= n; k++) { const p = W.sampleRoad(R, sg.s0 + (sg.s1 - sg.s0) * k / n); pts.push({ x: p.x, y: p.y, ri: sg.ri }); } }
  pts.push({ x: gps.x, y: gps.y }); gps.pts = pts;
}
function gpsTick() {
  if (!gps) return;
  const o = viewVeh() || game.me, dT = Math.hypot(gps.x - o.x, gps.y - o.y);
  if (dT < 140) { toast(`You've arrived: ${gps.name}.`); clearGps(); return; }
  let off = Infinity, k0 = 0;
  if (gps.pts) for (let k = 0; k < gps.pts.length; k += 2) { const d = Math.hypot(gps.pts[k].x - o.x, gps.pts[k].y - o.y); if (d < off) { off = d; k0 = k; } }
  if (game.elapsed - gps.at > (gps.pts ? 2.5 : 1.2) || off > 260) gpsRoute();
  let left = 0; if (gps.pts) { for (let k = k0; k < gps.pts.length - 1; k++) left += Math.hypot(gps.pts[k + 1].x - gps.pts[k].x, gps.pts[k + 1].y - gps.pts[k].y); } else left = dT;
  gps.left = left; gps.k0 = k0;
  $('gpsName').textContent = gps.name.toUpperCase(); $('gpsDist').textContent = fmtDist(left);
}
// the route on the road ahead of you: a dashed cyan line laid on the surface, the next 1.5 km
const GPS_COL = rgbaColor('rgba(70,210,255,.62)');
function drawGpsRibbon(c) {
  if (!gps || !gps.pts) return;
  const P = gps.pts, mul = shadeN(0, 0, 1); let run = 0, dash = 0;
  for (let k = gps.k0 || 0; k < P.length - 1 && run < 15000; k++) {
    const a = P[k], b = P[k + 1], L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 1) continue; run += L;
    if (Math.hypot(a.x - c.x, a.y - c.y) > 2600) continue;
    const nx = -(b.y - a.y) / L * 4.5, ny = (b.x - a.x) / L * 4.5, R = roadPaths[a.ri], z = (x, y) => { const t = terrainHeight(x, y); if (R && R.ist) { const d = W.istDeckZ(x, y, R.dir); if (d !== null && d > t) return d + 3.8; } if (R && R.raised) { const h = W.raisedHits(x, y, 8).find(o => o.r === R); if (h) return h.z + 3.8; } if (R && R.tunnels) { const U = W.tunnelAt(x, y); if (U && R.tunnels.includes(U.F)) return U.z + 3.8; } if (R && R.overs) { const O = W.overAt(x, y); if (O && R.overs.includes(O.F)) return O.z + 3.8; } return t + 3.8; };
    for (let u = 0; u < L; u += 20) { if ((dash++ % 3) === 2) continue; const t0 = u / L, t1 = Math.min(1, (u + 20) / L), x0 = a.x + (b.x - a.x) * t0, y0 = a.y + (b.y - a.y) * t0, x1 = a.x + (b.x - a.x) * t1, y1 = a.y + (b.y - a.y) * t1;
      worldPolyT([{ x: x0 + nx, y: y0 + ny, z: z(x0, y0) }, { x: x1 + nx, y: y1 + ny, z: z(x1, y1) }, { x: x1 - nx, y: y1 - ny, z: z(x1, y1) }, { x: x0 - nx, y: y0 - ny, z: z(x0, y0) }], GPS_COL, mul, null, 6); }
  }
}
function drawMinimap() {
  const w = mini.width, h = mini.height, t = viewVeh() || game.me, yaw = game.currentVehicle ? game.currentVehicle.a : game.footLookYaw, S = .28, cx = w / 2, cy = h * .6, th = -Math.PI / 2 - yaw;
  mctx.save(); mctx.fillStyle = '#22302e'; mctx.fillRect(0, 0, w, h);
  mctx.translate(cx, cy); mctx.rotate(th); mctx.scale(S, S); mctx.translate(-t.x, -t.y);
  drawMapTiles(t, Math.hypot(w, h) / S * .6);
  drawMapRail(t, Math.hypot(w, h) / S * .6);
  if (gps && gps.pts) { mctx.strokeStyle = 'rgba(8,20,30,.85)'; mctx.lineWidth = 64; bmStroke(mctx, gps.pts); mctx.strokeStyle = '#46d2ff'; mctx.lineWidth = 36; bmStroke(mctx, gps.pts); }
  for (const v of vehicles) {
    if (v.hidden || v === game.currentVehicle || Math.abs(v.x - t.x) > 1100 || Math.abs(v.y - t.y) > 1100) continue;
    mctx.fillStyle = v.bar === 'on' ? (Math.sin(performance.now() / 80) > 0 ? '#ff3b3b' : '#3b6bff') : v.service ? '#ff9a1f' : v.bar ? '#6f9bff' : 'rgba(235,240,235,.8)';
    const s = v.service || v.bar === 'on' ? 13 : 8; mctx.fillRect(v.x - s, v.y - s, s * 2, s * 2);
  }
  game.cart.radar?.(mctx, t);   // (v24.1) in the world's measures, over the cars
  mctx.restore();
  const ct = Math.cos(th), st = Math.sin(th);
  const T = objectiveTarget();
  if (T) {
    const rx = T.x - t.x, ry = T.y - t.y; let sx = (rx * ct - ry * st) * S, sy = (rx * st + ry * ct) * S;
    const k = Math.min(1, (w / 2 - 12) / Math.max(1, Math.abs(sx)), (h * .6 - 12) / Math.max(1, -sy), (h * .4 - 12) / Math.max(1, sy));
    if (k < 1) { sx *= k; sy *= k; }
    mctx.save(); mctx.translate(cx + sx, cy + sy); mctx.fillStyle = T.color; mctx.strokeStyle = '#1b1406'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.moveTo(0, -10); mctx.lineTo(9, 0); mctx.lineTo(0, 10); mctx.lineTo(-9, 0); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  }
  mctx.fillStyle = 'rgba(255,255,255,.08)'; mctx.beginPath(); mctx.moveTo(cx, cy); mctx.arc(cx, cy, 120, -Math.PI / 2 - .6, -Math.PI / 2 + .6); mctx.closePath(); mctx.fill();
  // you: the cone above is the camera's, the arrow the way you face (v22.14: they can differ on foot)
  mctx.save(); mctx.translate(cx, cy); if (!game.currentVehicle && !game.riding) mctx.rotate(game.me.a - yaw);
  mctx.fillStyle = '#e9c46e'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.moveTo(0, -11); mctx.lineTo(8, 8); mctx.lineTo(0, 3); mctx.lineTo(-8, 8); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  const nx = st, ny = -ct, rr = Math.min(w, h) * .44, k = Math.min(1, (w / 2 - 14) / Math.max(1e-3, Math.abs(nx * rr)), (Math.min(cy, h - cy) - 12) / Math.max(1e-3, Math.abs(ny * rr)));
  mctx.fillStyle = 'rgba(8,14,22,.8)'; mctx.beginPath(); mctx.arc(cx + nx * rr * k, cy + ny * rr * k, 11, 0, Math.PI * 2); mctx.fill();
  mctx.fillStyle = '#fff'; mctx.font = '800 13px system-ui'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('N', cx + nx * rr * k, cy + ny * rr * k + 1);
  mctx.strokeStyle = 'rgba(255,255,255,.16)'; mctx.lineWidth = 2; mctx.strokeRect(1, 1, w - 2, h - 2);
  game.setText('mapCoords', `${Math.round(t.x)} / ${Math.round(t.y)}`);
}
return {
  mapTiles, mapTilesDirty, bmc, bm, placeName, gatherPois, openBigMap, closeBigMap, bmView, bmToWorld, bmZoom, drawBigMap, poiAtScreen, renderBmSide,
  setGps, clearGps, gpsTick, drawGpsRibbon, drawMinimap, get mapOpen() { return mapOpen; }, get gps() { return gps; }
};
}
