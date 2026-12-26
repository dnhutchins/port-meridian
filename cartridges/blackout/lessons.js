// Port Meridian — Harold's lessons (v21.33): where they happen and the two panel jobs.
//
// Everything here is worked out from the spawn town and the world seed, as the relay office is
// (world.js relaySite): no list of sites, the same places for the same seed. The sim checks the
// answers; the client draws the sites, the panels and the cable markers from the same functions.
import * as W from '#engine/world';
import * as Pl from './places.js';
import { hash3 } from '#engine/world';

import { site as plotOf } from '#engine/parcels';
import { streetName } from '#engine/streets';
import { groundAt, settle } from '#kits/fights';

// a seeded random stream from the world seed and a tag
function rngOf(seed, tag) {
  let h = 2166136261; const s = `${String(seed ?? '').toLowerCase()}|${tag}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let st = h >>> 0 || 0x9e3779b9;
  return () => { st ^= st << 13; st ^= st >>> 17; st ^= st << 5; return (st >>> 0) / 4294967296; };
}

// ---- lesson 1, Continuity: a cabinet's terminals in a row, joined by links, one of them open. A probe between
// two terminals beeps when every link between them is closed. The answer is the open link.
export const TERMINALS = 8;
export function continuityPuzzle(seed, key = 'continuity') {
  const r = rngOf(seed, key + '|continuity-v1'), broken = Math.floor(r() * (TERMINALS - 1));
  const labels = Array.from({ length: TERMINALS }, (_, i) => `T${i + 1}`);
  return { terminals: labels, links: TERMINALS - 1, broken };
}
export function probeContinuity(P, a, b) {
  const lo = Math.min(a | 0, b | 0), hi = Math.max(a | 0, b | 0);
  if (lo < 0 || hi >= TERMINALS || lo === hi) return false;
  return !(P.broken >= lo && P.broken < hi);
}
export const continuityCheck = (P, link) => Number.isInteger(link) && link === P.broken;

// ---- lesson 2, Resistance: six shop loads on three breakers. Each load draws 240 V over its resistance; move them
// until no breaker carries more than its rating. Built from an answer, so there always is one (and usually more).
export const SUPPLY_V = 240;
const LOAD_NAMES = ['BAKERY OVENS', 'LAUNDROMAT', 'COLD STORE', 'NEON SIGNS', 'ARCADE', 'NOODLE KITCHEN', 'PHARMACY FRIDGES', 'PRINT SHOP', 'BARBER', 'HARDWARE'];
const OHMS = [10, 12, 15, 16, 20, 24, 30, 40, 48, 60];   // 240 V over these: 24, 20, 16, 15, 12, 10, 8, 6, 5, 4 A
// (v22.0) lesson 3, Load: the same panel at the regional substation's hut. The loads are the town's feeders and the
// breakers its transformers; the third is the export line to the corporation, rated 0 here: every feeder comes off it.
const FEEDER_LOADS = ['HARBOR WARDS', 'HOSPITAL ROW', 'RAIL YARDS', 'WATER WORKS', 'NORTH ESTATES', 'MARKET DISTRICT', 'SCHOOLS', 'PUMPING STATION'];
export const EXPORT_LINE = 2;
export function loadPuzzle(seed, key = 'resistance') {
  const r = rngOf(seed, key + '|load-v1'), pick = a => a.splice(Math.floor(r() * a.length), 1)[0], divert = key === 'load';
  const names = (divert ? FEEDER_LOADS : LOAD_NAMES).slice(), loads = [];
  for (let i = 0; i < 6; i++) { const ohm = OHMS[Math.floor(r() * OHMS.length)]; loads.push({ name: pick(names), ohm, amps: SUPPLY_V / ohm }); }
  // an answer: two loads per breaker (lesson 3: three on each transformer, none on the export line); each rating is
  // its share's draw plus a little headroom, rounded up to 5 A
  const order = [0, 1, 2, 3, 4, 5]; for (let i = 5; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const answer = new Array(6); order.forEach((li, k) => { answer[li] = divert ? k % 2 : k >> 1; });
  const ratings = [0, 1, 2].map(b => divert && b === EXPORT_LINE ? 0 : Math.ceil((loads.reduce((s, L, i) => s + (answer[i] === b ? L.amps : 0), 0) + 1 + Math.floor(r() * 3)) / 5) * 5);
  if (divert) {   // as the corporation left it: most of the town on the export line
    const start = loads.map((L, i) => i % 3 === 0 ? Math.floor(r() * 2) : EXPORT_LINE);
    return { loads, ratings, start, supply: SUPPLY_V, divert: true };
  }
  // the start: as it was wired by the corporation, every load piled where it trips something
  let start = null;
  for (let t = 0; t < 40 && !start; t++) { const s = loads.map(() => Math.floor(r() * 3)); if (!loadCheck({ loads, ratings }, s)) start = s; }
  if (!start) start = loads.map(() => 0);
  return { loads, ratings, start, supply: SUPPLY_V };
}
export function breakerAmps(P, assign) { const a = [0, 0, 0]; P.loads.forEach((L, i) => { const b = assign[i]; if (b >= 0 && b < 3) a[b] += L.amps; }); return a; }
export function loadCheck(P, assign) {
  if (!Array.isArray(assign) || assign.length !== P.loads.length || assign.some(b => !(b === 0 || b === 1 || b === 2))) return false;
  return breakerAmps(P, assign).every((a, b) => a <= P.ratings[b] + 1e-9);
}

// ---- the places. Worked out once per world seed when the spawn town is loaded (it always is first), from its own
// lots, buildings and roads, so the client and the server find the same ones.
let SITES = null;
const spawnLots = () => W.LOTS.filter(L => L._u && L._u.spawn);
const spawnBuildings = () => W.buildings.filter(b => b._u && b._u.spawn);
const byPos = (p, q) => p.x - q.x || p.y - q.y;
function relayDoor() { const b = Pl.relaySite(); return b ? W.doorPost(b) : { x: 0, y: 0 }; }
// the nearest street of the town (x, y) is in. Not a highway's or the next town's road: those come and go with what is
// loaded, and an address changed with them (v25.1). Out of town, whichever road there is.
function streetNear(x, y, rad) { return W.nearestRoadSample(x, y, rad, -1, r => !!r.unit?.S && W.inRect(x, y, r.unit.box)) || W.nearestRoadSample(x, y, rad); }
// a spot on the pavement beside the road nearest (x, y), on (x, y)'s side
function pavementBy(x, y) {
  const s = streetNear(x, y, 900); if (!s) return null;
  const r = W.roadPaths[s.ri], half = W.halfAt(r, s.s), side = Math.sign(-(x - s.x) * s.ty + (y - s.y) * s.tx) || 1;
  return { x: s.x - s.ty * side * (half + 16), y: s.y + s.tx * side * (half + 16), a: Math.atan2(-s.tx * side, s.ty * side), ri: s.ri, s: s.s, side };
}
// "24 MAPLE ST": a number from how far along the road, odd on one side and even on the other
function addressOf(x, y) {
  const p = pavementBy(x, y); if (!p) return '';
  const r = W.roadPaths[p.ri], n = 2 * Math.max(1, Math.round(p.s / 160)) + (p.side > 0 ? 1 : 0);
  return `${n} ${streetName(r)}`;
}
function personAt(b) {   // where an Electron waits: a step out from the building's front door
  const d = W.doorPost(b); return { x: d.x, y: d.y, a: d.a, buildingId: b.id, ...(W.doorsOf(b)[0]?.porch ? { step: 8 } : {}) };   // (v22.17) in front of a tower's glass: a shorter step, short of the road
}
export function lessonSites() {
  const seed = W.worldSeed();
  if (SITES && SITES.seed === seed) return SITES;
  const R = relayDoor(), rnd = rngOf(seed, 'lesson-sites');
  // the substation: a lot 22 to 70 m across, the plainest first, then nearest the relay
  const lots = spawnLots().filter(L => (L.k === 'vacant' || L.k === 'scrap' || L.k === 'storage') && L.w >= 220 && L.h >= 220 && L.w <= 700 && L.h <= 700).sort(byPos);
  const plain = L => (L.k === 'vacant' ? 0 : 2) + (L.wrecks && L.wrecks.length ? 1 : 0);   // an empty vacant lot first: a scrap or storage lot's own contents would stand in the yard
  lots.sort((p, q) => plain(p) - plain(q) || Math.hypot(p.x + p.w / 2 - R.x, p.y + p.h / 2 - R.y) - Math.hypot(q.x + q.w / 2 - R.x, q.y + q.h / 2 - R.y));
  const L = lots[0] || null;
  const sub = L ? { x: L.x, y: L.y, w: L.w, h: L.h, cx: L.x + L.w / 2, cy: L.y + L.h / 2, gate: pavementBy(L.x + L.w / 2, L.y + L.h / 2) } : null;
  const houses = spawnBuildings().filter(b => W.interiorKindOf(b) === 'house').sort((p, q) => p.id - q.id);
  const shops = spawnBuildings().filter(b => ['boutique', 'store', 'diner'].includes(W.interiorKindOf(b))).sort((p, q) => p.id - q.id);
  const pickFrom = (arr, ok) => { const c = arr.filter(ok); return c.length ? c[Math.floor(rnd() * c.length)] : null; };
  const far = (b, x, y, lo, hi) => { const d = Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y); return d >= lo && d <= hi; };
  // Farad's house: 100 to 600 m from the substation; the residential cabinet: by a house 400 to 800 m from it, reached along the roads
  const farad = sub && pickFrom(houses, b => far(b, sub.cx, sub.cy, 1000, 6000));
  let cab1 = null, route = null;
  if (sub && sub.gate) for (const b of houses.filter(b => far(b, sub.cx, sub.cy, 4000, 8000)).slice(0, 60)) {
    const p = pavementBy(b.x + b.w / 2, b.y + b.h / 2); if (!p) continue;
    const rt = W.findRoute(sub.gate.ri, sub.gate.s, p.ri, p.s, 14000); if (!rt) continue;
    cab1 = p; route = W.routePoints(rt, 300).map(q => ({ x: q.x, y: q.y, tx: q.tx, ty: q.ty })); break;
  }
  // the cable markers: on the verge to the right of the route, every 30 m (the last at the cabinet itself is left out)
  const markers = (route || []).slice(1, -1).map(q => {
    const s = streetNear(q.x, q.y, 200), half = s ? W.halfAt(W.roadPaths[s.ri], s.s) : 40;
    return { x: q.x + q.ty * (half + 12), y: q.y - q.tx * (half + 12), a: Math.atan2(q.ty, q.tx) };
  });
  // Ohm's shop, and the commercial cabinet on the pavement outside it
  const ohm = pickFrom(shops, b => far(b, R.x, R.y, 0, 9000)) || shops[0] || null;
  const cab2 = ohm ? pavementBy(ohm.x + ohm.w / 2 + 40, ohm.y + ohm.h / 2 + 40) : null;
  // (v22.0) lesson 3: the regional substation, the plainest lot of 26 to 46 m that is furthest from the relay (the
  // edge of town), and Henry's house, 150 m to 1.2 km from the relay, which is also where you wake after a lost fight
  // (a vacant lot, of 20 to 46 m: nothing else may stand in the fight's grid; an old wreck in it joins the grid as cover.
  // A lot with a fence of its own keeps it as the yard's fence, so its gate must face the street.)
  const rl = spawnLots().filter(L => L !== lots[0] && L.k === 'vacant' && (L.wrecks || []).length <= 1 && L.w >= 200 && L.h >= 200 && L.w <= 460 && L.h <= 460).sort(byPos);
  rl.sort((p, q) => (p.fence === 'none' ? 0 : 2) + (p.wrecks || []).length - (q.fence === 'none' ? 0 : 2) - (q.wrecks || []).length || Math.hypot(q.x + q.w / 2 - R.x, q.y + q.h / 2 - R.y) - Math.hypot(p.x + p.w / 2 - R.x, p.y + p.h / 2 - R.y));
  const bare = L => { let hit = false; W.buildingsNear(L.x + L.w / 2, L.y + L.h / 2, Math.max(L.w, L.h), b => { if (b.x < L.x + L.w && b.x + b.w > L.x && b.y < L.y + L.h && b.y + b.h > L.y) hit = true; }); return !hit; };   // (a storage lot's units are buildings)
  const gateOk = L => L.fence === 'none' || streetSide(L, pavementBy(L.x + L.w / 2, L.y + L.h / 2)) === 'NSWE'[L.gate];
  const RL = rl.find(L => bare(L) && pavementBy(L.x + L.w / 2, L.y + L.h / 2) && gateOk(L)) || null;
  const raid = RL ? raidSite(RL, pavementBy(RL.x + RL.w / 2, RL.y + RL.h / 2)) : null;
  const henry = pickFrom(houses, b => b !== farad && far(b, R.x, R.y, 1500, 12000)) || houses.find(b => b !== farad) || null;
  // (v22.2) lesson 4: the town's plant, its own fence and buildings kept; the one whose gate meets a pavement, the
  // most open first
  const PL = spawnLots().filter(L => L.k === 'plant' && L.fence !== 'none').sort(byPos).map(L => ({ L, g: lotGate(L) })).filter(o => o.g)[0] || null;
  const plant = PL ? plantSite(PL.L, PL.g) : null;
  if (plant) plant.posts = settle(groundAt(plant.cx, plant.cy, (x, y) => raidSolid(plant, x, y), false), plant.door.x, plant.door.y, plant.posts);   // (v25.0) no guard behind a building nobody can walk round
  if (plant) {   // Farad waits outside the gate (an Electron stands 2.2 m out from `meet`, facing `a`); the plant's address
    const G = PL.g; plant.meet = { x: G.x + G.nx * 14, y: G.y + G.ny * 14, a: Math.atan2(G.ny, G.nx) };
    plant.address = addressOf(G.x, G.y);
  }
  // (v22.3) lesson 5: City Hall's plaza in the spawn town, its steps (the ceremony), and Joule's house (where you wake)
  const C = W.nearestCivic(R.x, R.y), hall = C && C.w > 0 ? W.buildings.find(b => b.hall && b.x >= C.x - 1 && b.x < C.x + C.w && b.y >= C.y - 1 && b.y < C.y + C.h) : null;
  const civic = hall ? civicSite(C, hall) : null;
  if (civic) civic.address = addressOf(civic.cx, C.y + C.h + 40);
  const steps = hall ? personAt(hall) : null;
  const joule = civic && pickFrom(houses, b => b !== farad && b !== henry && far(b, civic.cx, civic.cy, 1000, 9000)) || houses.find(b => b !== farad && b !== henry) || null;
  // (v22.5) chapter 2: the telephone exchange (world.js exchangeSite); Baud waits a step out from its door
  const XB = Pl.exchangeSite(), exchange = XB ? { ...personAt(XB), address: addressOf(XB.x + XB.w / 2, XB.y + XB.h / 2) } : null;
  if (exchange) exchange.meet = { x: exchange.x, y: exchange.y, a: exchange.a, step: exchange.step };
  // (v22.13) chapter 3: the corporation's switching centre, a large warehouse in the industrial district; one with an open
  // lot beside it first (lesson 3.3's yard), never a lot a fight already uses, nor a building inside the plant's fence
  const taken = [lots[0], RL, PL && PL.L].filter(Boolean), inLot = (b, L) => b.x < L.x + L.w && b.x + b.w > L.x && b.y < L.y + L.h && b.y + b.h > L.y;
  const depots = spawnBuildings().filter(b => W.interiorKindOf(b) === 'warehouse' && b.model !== 'storage' && Math.max(b.w, b.h) >= 160 && Math.min(b.w, b.h) >= 120 && !taken.some(L => inLot(b, L)) && pavementBy(b.x + b.w / 2, b.y + b.h / 2)).sort((p, q) => p.id - q.id);
  const works = depots.filter(b => W.areaKind(b.x + b.w / 2, b.y + b.h / 2) === 'industrial');
  const open = spawnLots().filter(L => ['vacant', 'parking', 'yard'].includes(L.k) && !taken.includes(L) && L.w >= 200 && L.h >= 200 && L.w <= 700 && L.h <= 700);
  const beside = b => open.some(L => Math.max(L.x - b.x - b.w, b.x - L.x - L.w, L.y - b.y - b.h, b.y - L.y - L.h) < 400);
  const pickSwitch = rngOf(seed, 'switch-site'), best = [works.filter(beside), works, depots].find(a => a.length) || [];
  const SB = best.length ? best[Math.floor(pickSwitch() * best.length)] : null;
  const from = exchange || R, yard = SB ? forecourtSite(SB, from) : null;   // (v22.16) lesson 3.3: its forecourt, the gate on the side you come from
  SITES = {
    switchyard: yard, switchmeet: yard && { ...yard.meet, meet: yard.meet },
    seed, substation: sub, exchange, switch: SB ? { ...personAt(SB), address: addressOf(SB.x + SB.w / 2, SB.y + SB.h / 2) } : null,
    raid, plant, civic, steps: steps && { ...steps, meet: { x: steps.x, y: steps.y, a: steps.a } },
    joule: joule ? { ...personAt(joule), address: addressOf(joule.x + joule.w / 2, joule.y + joule.h / 2) } : null, henry: henry ? { ...personAt(henry), address: addressOf(henry.x + henry.w / 2, henry.y + henry.h / 2) } : null,
    farad: farad ? { ...personAt(farad), address: addressOf(farad.x + farad.w / 2, farad.y + farad.h / 2) } : null,
    ohm: ohm ? { ...personAt(ohm), address: addressOf(ohm.x + ohm.w / 2, ohm.y + ohm.h / 2) } : null,
    cabinets: { residential: cab1 && { x: cab1.x, y: cab1.y, a: cab1.a }, commerce: cab2 && { x: cab2.x, y: cab2.y, a: cab2.a } },
    markers, route   // the cable markers; the residential feeder's buried cable, from the substation's gate to the cabinet: a point every 30 m
  };
  return SITES;
}
export function resetLessonSites() { SITES = null; FAR = null; }
Pl.setSwitchPick(() => lessonSites().switch?.buildingId);   // (v22.16) world.js furnishes it (interiorFor)

// ---- (v22.0) the regional substation: what stands in its yard, where its guards wait, and how solid each thing is
// for a fight's grid (combat.js: 1 half cover, 2 full). The client draws it from the same parts.
// Parts are boxes along the axes: { kind, x, y, w, h, z (height), cover }.
// the side of a lot (N -y, S +y, W -x, E +x: a lot's fence sides 0 to 3 in that order) nearest the street point g
function streetSide(L, g) {
  const cx = L.x + L.w / 2, cy = L.y + L.h / 2, gdx = (g ? g.x : cx) - cx, gdy = (g ? g.y : cy - L.h) - cy;
  return Math.abs(gdx) / (L.w - 12) > Math.abs(gdy) / (L.h - 12) ? (gdx > 0 ? 'E' : 'W') : (gdy > 0 ? 'S' : 'N');
}
function raidSite(L, gate) {
  const x0 = L.x + 6, y0 = L.y + 6, x1 = L.x + L.w - 6, y1 = L.y + L.h - 6, cx = L.x + L.w / 2, cy = L.y + L.h / 2, w = x1 - x0, h = y1 - y0;
  // the gate is on the side nearest the street; the yard is laid out looking out of it (u across, v in from the gate)
  const g = gate || { x: cx, y: y0 - 40 }, side = streetSide(L, g), own = L.fence !== 'none';
  const U = side === 'N' || side === 'S' ? w : h, V = side === 'N' || side === 'S' ? h : w;
  // (u, v) in the yard → world: u along the gate side, v away from it
  const at = (u, v) => side === 'N' ? { x: x0 + u, y: y0 + v } : side === 'S' ? { x: x1 - u, y: y1 - v } : side === 'W' ? { x: x0 + v, y: y1 - u } : { x: x1 - v, y: y0 + u };
  const box = (kind, u, v, bu, bv, z, cover) => { const p = at(u, v), sw = side === 'N' || side === 'S'; return { kind, x: p.x - (sw ? bu : bv) / 2, y: p.y - (sw ? bv : bu) / 2, w: sw ? bu : bv, h: sw ? bv : bu, z, cover }; };
  const parts = [];
  // three transformers across the middle, the control hut at the back, the gantry behind them (posts only: no cover)
  for (const k of [-1, 0, 1]) parts.push(box('transformer', U / 2 + k * U * .28, V * .5, 22, 17, 22, 2));
  parts.push(box('hut', U * .25, V * .84, 38, 22, 27, 2));
  for (const k of [-1, 1]) parts.push(box('gantry', U * .66 + k * U * .14, V * .82, 3, 3, 46, 0));
  // concrete barriers inside the gate and cable drums in the yard: half cover
  parts.push(box('barrier', U * .32, V * .2, 18, 5, 8, 1), box('barrier', U * .68, V * .2, 18, 5, 8, 1));
  parts.push(box('drum', U * .12, V * .45, 9, 9, 9, 1), box('drum', U * .88, V * .62, 9, 9, 9, 1), box('drum', U * .5, V * .72, 9, 9, 9, 1));
  // the fence: four sides with a gate gap of 4.5 m on the street side, or the lot's own fence (its gate there too)
  const gateU = U / 2, fence = [];
  const seg = (ua, va, ub, vb) => { const a = at(ua, va), b = at(ub, vb); fence.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y }); };
  if (own) for (const f of W.fenceSegs(L)) fence.push({ ax: f.x0, ay: f.y0, bx: f.x1, by: f.y1 });
  else { seg(0, 0, gateU - 22, 0); seg(gateU + 22, 0, U, 0); seg(U, 0, U, V); seg(U, V, 0, V); seg(0, V, 0, 0); }
  // the guards: two by the transformers, and two drones over the yard
  const post = (id, kind, u, v) => ({ id, kind, ...at(u, v) });
  const posts = [post('g1', 'guard', U * .3, V * .64), post('g2', 'guard', U * .74, V * .38), post('d1', 'drone', U * .2, V * .3), post('d2', 'drone', U * .8, V * .74)];
  // an old wreck already in the lot: half cover (the game draws it as ever); whatever of ours it would stand in goes
  for (const w of L.wrecks || []) {
    const wr = { kind: 'wreck', x: w.x - 24, y: w.y - 24, w: 48, h: 48, z: 12, cover: 1 }, hit = p => p.x < wr.x + wr.w && p.x + p.w > wr.x && p.y < wr.y + wr.h && p.y + p.h > wr.y;
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].kind !== 'hut' && hit(parts[i])) parts.splice(i, 1);
    parts.push({ ...wr, x: w.x - 20, y: w.y - 20, w: 40, h: 40 });
  }
  const hut = parts.find(p => p.kind === 'hut'), panel = at(U * .25, V * .84 - 15);
  return { x: L.x, y: L.y, w: L.w, h: L.h, cx, cy, gate: g, side, own, door: at(gateU, 0), parts, fence, posts, panel: { x: panel.x, y: panel.y }, hut: { x: hut.x + hut.w / 2, y: hut.y + hut.h / 2 } };
}
// how solid the yard is at (x, y): 0 nothing, 1 half cover (a barrier, a drum, the fence), 2 full (a transformer, the hut)
export function raidSolid(S, x, y) {
  let c = 0;
  for (const p of S.parts) if (p.cover && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) c = Math.max(c, p.cover);
  if (c < 1) for (const f of S.fence) {   // the fence counts within 5.5 units of its line, so a grid square on it catches it
    const dx = f.bx - f.ax, dy = f.by - f.ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - f.ax) * dx + (y - f.ay) * dy) / L2));
    if (Math.hypot(f.ax + dx * t - x, f.ay + dy * t - y) < 5.5) { c = 1; break; }
  }
  return c;
}
// ---- (v22.2) lesson 4: the plant. Its fence, buildings, pipe racks and barrels stay as the world has them; the
// transformer bay is added on open ground. A plant is longer than the fight's grid (48 m), so the grid's middle
// (cx, cy) is 21 m in from the gate, and the gate is on the grid's edge.
const SIDE_OF = 'NSWE';   // a lot's fence sides 0..3
// the lot's own gate: the middle of its gate side, and the pavement in front of it (null if none is near)
function lotGate(L) {
  const i = L.gate, sd = SIDE_OF[i], mx = sd === 'W' ? L.x : sd === 'E' ? L.x + L.w : L.x + L.w / 2, my = sd === 'N' ? L.y : sd === 'S' ? L.y + L.h : L.y + L.h / 2;
  const nx = sd === 'W' ? -1 : sd === 'E' ? 1 : 0, ny = sd === 'N' ? -1 : sd === 'S' ? 1 : 0;
  const pv = pavementBy(mx + nx * 30, my + ny * 30); if (!pv || Math.hypot(pv.x - mx, pv.y - my) > 260) return null;
  return { x: mx, y: my, nx, ny, side: sd, pave: pv };
}
const PLANT_IN = 210;
function plantSite(L, G) {
  const ix = -G.nx, iy = -G.ny, cx = G.x + ix * PLANT_IN, cy = G.y + iy * PLANT_IN, z = W.terrainHeight(cx, cy);
  // (u, v) → world: u across the gate side (from the grid's left as you walk in), v in from the gate
  const at = (u, v) => ({ x: G.x + ix * v + iy * u, y: G.y + iy * v - ix * u });
  const box = (kind, u, v, bu, bv, h, cover) => { const p = at(u, v), sw = G.side === 'N' || G.side === 'S'; return { kind, x: p.x - (sw ? bu : bv) / 2, y: p.y - (sw ? bv : bu) / 2, w: sw ? bu : bv, h: sw ? bv : bu, z: h, cover }; };
  const inLot = (x, y, m) => x > L.x + m && x < L.x + L.w - m && y > L.y + m && y < L.y + L.h - m;
  const parts = [];
  // what the lot already holds: a pipe rack's posts (half cover; its run is overhead) and the barrels
  for (const it of L.items || []) if (it.t === 'piperack') {
    for (let k = 0; k <= it.n; k++) { const x = it.x0 + (it.x1 - it.x0) * k / it.n, y = it.y0 + (it.y1 - it.y0) * k / it.n; parts.push({ kind: 'rackpost', x: x - 3, y: y - 3, w: 6, h: 6, z: it.h, cover: 1, keep: true }); }
  }
  for (const p of L.props || []) if (p.k !== 'cone') parts.push({ kind: p.k, x: p.x - 5, y: p.y - 5, w: 10, h: 10, z: 10, cover: 1, keep: true });
  const clear = (b, m = 8) => {   // open ground for a new part: no building, no part, inside the lot
    if (!inLot(b.x, b.y, 10) || !inLot(b.x + b.w, b.y + b.h, 10)) return false;
    for (let y = b.y - m; y <= b.y + b.h + m; y += 6) for (let x = b.x - m; x <= b.x + b.w + m; x += 6) if (W.solidAt(x, y, 3, 3, z, 2)) return false;
    return !parts.some(p => p.x < b.x + b.w + m && p.x + p.w > b.x - m && p.y < b.y + b.h + m && p.y + p.h > b.y - m);
  };
  // the transformer bay, deep in the grid: two transformers side by side, the panel in front of them
  let bay = null;
  for (const v of [330, 300, 360, 270, 390, 240]) { for (const u of [0, -60, 60, -120, 120, -170, 170]) { const b = box('bay', u, v, 64, 30, 0, 0); if (clear(b, 14)) { bay = { u, v }; break; } } if (bay) break; }
  if (!bay) bay = { u: 0, v: 330 };
  for (const k of [-1, 1]) parts.push(box('transformer', bay.u + k * 16, bay.v + 4, 24, 20, 24, 2));
  // concrete barriers inside the gate (somewhere to go on the way in) and a cable drum or two, where there is room
  for (const [kind, u, v, bu, bv, h, c] of [['barrier', -70, 55, 18, 5, 8, 1], ['barrier', 70, 55, 18, 5, 8, 1], ['drum', -120, 170, 9, 9, 9, 1], ['drum', 110, 220, 9, 9, 9, 1], ['barrier', 0, 150, 18, 5, 8, 1]]) {
    const b = box(kind, u, v, bu, bv, h, c); if (clear(b, 4)) parts.push(b);
  }
  const panel = at(bay.u, bay.v - 22);
  // the security team: two guards and a drone round the bay, the jammer near the gate side
  const post = (id, kind, u, v) => ({ id, kind, ...at(u, v) });
  const posts = [post('g1', 'guard', bay.u - 70, bay.v - 40), post('g2', 'guard', bay.u + 75, bay.v - 90), post('d1', 'drone', bay.u + 40, bay.v - 150), post('j1', 'jammer', bay.u - 30, 190)];
  return { x: L.x, y: L.y, w: L.w, h: L.h, cx, cy, gate: G.pave, side: G.side, own: true, door: at(0, 6), parts, fence: W.fenceSegs(L).map(f => ({ ax: f.x0, ay: f.y0, bx: f.x1, by: f.y1 })), posts, panel: { x: panel.x, y: panel.y }, bay: at(bay.u, bay.v) };
}

// ---- (v22.3) lesson 5: City Hall's plaza. City Hall stands at its back facing the fountain (world.js); the operator's
// fence runs from City Hall's front corners round the plaza, with a gate in the front across the fountain from it. The
// fence's cabinet stands outside the fence by the front. The fight's grid runs from the gate (its bottom edge) towards
// City Hall. The fountain is drawn by the world and in no solid list: here it is a part, `keep`.
const FENCE_IN = 30;
function civicSite(C, hall) {
  const x0 = C.x + FENCE_IN, x1 = C.x + C.w - FENCE_IN, y1 = C.y + C.h - FENCE_IN, hf = hall.y + hall.h;
  const cx = C.x + C.w / 2, cy = Math.max(C.y + C.h + 10 - FN_HALF, (hf + C.y + C.h + 10) / 2), top = cy - FN_HALF + 30;
  const fx = C.x + C.w / 2, fy = C.y + C.h / 2, z = W.terrainHeight(cx, cy);
  const parts = [{ kind: 'fountain', x: fx - 62, y: fy - 62, w: 124, h: 124, z: 7, cover: 1, keep: true }];
  const clear = (b, m = 6) => {
    for (let y = b.y - m; y <= b.y + b.h + m; y += 6) for (let x = b.x - m; x <= b.x + b.w + m; x += 6) if (W.solidAt(x, y, 3, 3, z, 2)) return false;
    return !parts.some(p => p.x < b.x + b.w + m && p.x + p.w > b.x - m && p.y < b.y + b.h + m && p.y + p.h > b.y - m);
  };
  const add = (kind, x, y, w, h, zz, cover) => { const b = { kind, x: x - w / 2, y: y - h / 2, w, h, z: zz, cover }; if (clear(b)) parts.push(b); };
  // planters and benches along the walks (half cover), the operator's barriers inside the gate, floodlights at the corners
  for (const k of [-1, 1]) {
    add('planter', cx + k * 165, fy + 150, 18, 18, 9, 1); add('planter', cx + k * 165, Math.max(top + 20, fy - 120), 18, 18, 9, 1);
    add('bench', cx + k * 110, fy + 95, 18, 5, 5, 1); add('bench', cx + k * 210, fy + 20, 5, 18, 5, 1);
    add('barrier', cx + k * 70, y1 - 60, 18, 5, 8, 1);
    add('flood', cx + k * 220, y1 - 14, 3, 3, 70, 0); add('flood', cx + k * 220, Math.max(top, hf + 30), 3, 3, 70, 0);
  }
  add('barrier', cx, y1 - 140, 18, 5, 8, 1);
  // the fence's cabinet, outside the fence by the front; you stand south of it
  const cab = { x: cx - 150, y: y1 + 13 };
  parts.push({ kind: 'cabinet', x: cab.x - 9, y: cab.y - 5, w: 18, h: 10, z: 15, cover: 1 });
  const fence = [];
  const seg = (ax, ay, bx, by) => fence.push({ ax, ay, bx, by });
  seg(hall.x, hf, x0, hf); seg(x0, hf, x0, y1); seg(x0, y1, cx - 22, y1); seg(cx + 22, y1, x1, y1); seg(x1, y1, x1, hf); seg(x1, hf, hall.x + hall.w, hf);
  // the security team: three guards, two drones and the jammer
  const post = (id, kind, x, y) => ({ id, kind, x, y: Math.max(top, y) });
  const posts = [post('g1', 'guard', cx - 120, fy + 90), post('g2', 'guard', cx + 130, fy - 40), post('g3', 'guard', cx - 20, hf + 40),
    post('d1', 'drone', cx - 170, hf + 70), post('d2', 'drone', cx + 170, fy + 130), post('j1', 'jammer', cx + 40, y1 - 150)];
  const pv = pavementBy(cx, C.y + C.h + 40);
  return {
    x: x0, y: hf, w: x1 - x0, h: y1 - hf, cx, cy, gate: pv && Math.hypot(pv.x - cx, pv.y - y1) < 300 ? { x: pv.x, y: pv.y } : { x: cx, y: y1 + 20 }, side: 'S', own: false,
    door: { x: cx, y: y1 - 6 }, parts, fence, posts, panel: { x: cab.x, y: cab.y + 14 }, cabinet: cab, hall: { x: hall.x, y: hall.y, w: hall.w, h: hall.h },
    meet: { x: x0 + 40, y: y1 + 4, a: Math.PI / 2 }
  };
}
const FN_HALF = 240;   // half the fight's grid (combat.js: 32 squares of 15 units)

// ---- (v22.3) lesson 5's panel, *Short circuit*: the fence hangs off the civic line through its own small breaker.
// A shorting bar across the run at a point draws the supply's volts over the resistance up to there (the source's and
// each length of cable). A short trips every breaker it beats: too near the supply the civic breaker goes too (City
// Hall goes dark and the guards are alerted), too far along nothing trips, and one point trips only the fence's.
export const SHORT_V = 240;
const SHORT_POINTS = 6;
export function shortPuzzle(seed, key = 'short') {
  const r = rngOf(seed, key), pick = a => a[Math.floor(r() * a.length)], within = (a, b) => a + (b - a) * r();
  const fence = pick([30, 40, 50, 60, 80]), civic = pick([150, 200, 250, 300]), want = 1 + Math.floor(r() * (SHORT_POINTS - 2));   // the right point: never the first or the last
  const Rc = SHORT_V / civic, Rf = SHORT_V / fence, r2 = x => Math.round(x * 100) / 100;
  for (let t = 0; t < 50; t++) {
    // where each point's total resistance must fall: under Rc (the civic breaker trips), between, over Rf (nothing)
    const src = r2(Rc * within(.3, .45)), R = [], last = Rc * within(.75, .88);
    for (let k = 0; k < want; k++) R.push(src + (last - src) * (k + 1) / want * (k === want - 1 ? 1 : within(.85, 1)));
    R.push(within(Rc * 1.15, Rf / 1.15));
    let x = Rf * within(1.15, 1.4); for (let k = want + 1; k < SHORT_POINTS; k++) { R.push(x); x += Rf * within(.06, .3); }
    const segs = R.map((v, k) => Math.max(.01, r2(v - (k ? R[k - 1] : src))));
    let acc = src; const points = segs.map(v => (acc = r2(acc + v)));
    const P = { volts: SHORT_V, src, segs, points, fence, civic };
    const cls = points.map((_, k) => shortTrip(P, k));
    const clearOf = points.every(o => { const a = SHORT_V / o; return Math.abs(a - fence) > fence * .06 && Math.abs(a - civic) > civic * .06; });
    if (clearOf && cls.filter(c => c === 'fence').length === 1 && cls[want] === 'fence') return { ...P, answer: want };
  }
  return null;
}
export const shortAmps = (P, k) => P.volts / P.points[k];
// what a bar at point k trips: 'civic' (both), 'fence', or 'none'; null for no such point
export function shortTrip(P, k) {
  if (!P || !Number.isInteger(k) || k < 0 || k >= P.points.length) return null;
  const a = shortAmps(P, k); return a > P.civic ? 'civic' : a > P.fence ? 'fence' : 'none';
}
export const shortCheck = (P, ans) => Array.isArray(ans) ? shortTrip(P, ans[0]) : null;

// ---- (v22.3) the callsign: Harold offers three units nobody in the Society uses yet, drawn from the seed
export const CALLSIGNS = ['Volt', 'Ampere', 'Tesla', 'Weber', 'Hertz', 'Siemens', 'Gauss', 'Kelvin'];
export function callsignOptions(seed) {
  const r = rngOf(seed, 'callsign'), a = CALLSIGNS.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, 3);
}

// ---- (v22.2) lesson 4's panel, *Induction*: the plant transformer's three secondary windings. The primary is live
// (V1 over N1 turns: so many volts a turn); each load needs a voltage, so its winding needs that many turns. Set the
// taps with the core open (it is dead then), close the core, and every meter reads true.
export const TAPS = [20, 30, 40, 50, 60, 80, 100, 120, 150];
const PLANT_LOADS = ['ARC FURNACE', 'PUMP HOUSE', 'CONVEYOR LINE', 'COMPRESSORS', 'KILN', 'GANTRY CRANE', 'YARD LIGHTS', 'CONTROL ROOM'];
export function inductionPuzzle(seed, key = 'induction') {
  const r = rngOf(seed, key + '|taps-v1'), pick = a => a.splice(Math.floor(r() * a.length), 1)[0];
  const vpt = [2, 3, 4, 5, 6][Math.floor(r() * 5)], n1 = [400, 600, 800, 1000, 1200][Math.floor(r() * 5)];
  const names = PLANT_LOADS.slice(), taps = [0, 1, 2, 3, 4, 5, 6, 7, 8], loads = [];
  for (let i = 0; i < 3; i++) { const t = pick(taps); loads.push({ name: pick(names), volts: TAPS[t] * vpt, tap: t }); }
  const start = loads.map(L => { let t; do t = Math.floor(r() * TAPS.length); while (t === L.tap); return t; });
  return { v1: vpt * n1, n1, loads: loads.map(L => ({ name: L.name, volts: L.volts })), answer: loads.map(L => L.tap), start, taps: TAPS };
}
// a winding's voltage with the core closed (0 with it open)
export const windingVolts = (P, tap, core) => core ? P.v1 * TAPS[tap] / P.n1 : 0;
// the answer: [tap0, tap1, tap2, core (1 closed)]
export function inductionCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 4 || a[3] !== 1) return false;
  return P.loads.every((L, i) => Number.isInteger(a[i]) && a[i] >= 0 && a[i] < TAPS.length && Math.abs(windingVolts(P, a[i], 1) - L.volts) < 1e-6);
}

// how close (x, y) is to the buried cable, in world units (Infinity with no route)
export function cableDistance(x, y) {
  const S = lessonSites(), P = S.route; if (!P || P.length < 2) return Infinity;
  let best = Infinity;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2));
    const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y); if (d < best) best = d;
  }
  return best;
}

// ---- (v22.5) chapter 2, lesson 2.1, *Splice*: the exchange's end of the cut fiber. The near end's strands are in the
// standard colour order; the far side's tube was re-terminated, so its 12 strands sit in another order. Join each of
// the first six near strands to the far strand of its own colour; on the splicer the far core sits off the near one
// by (dx, dy) steps, and a fusion's loss grows with what is left of that offset. Losses are in hundredths of a dB.
export const FIBER_COLOURS = [['BLUE', '#2f6fe0'], ['ORANGE', '#f08a24'], ['GREEN', '#2fae4f'], ['BROWN', '#8a5a32'], ['SLATE', '#7d8a96'], ['WHITE', '#eef1f3'],
  ['RED', '#e03a3a'], ['BLACK', '#1c1c1c'], ['YELLOW', '#f2d23a'], ['VIOLET', '#8e4fd6'], ['ROSE', '#f2a0b8'], ['AQUA', '#3fd8d8']];
export const SPLICE_N = 6, SPLICE_LIMIT = 7, SPLICE_STEP = 3, SPLICE_REACH = 4;   // six strands; at most 0.07 dB a splice; 0.03 dB per square step
export function splicePuzzle(seed, key = 'splice') {
  const r = rngOf(seed, key + '|tray-v1'), far = [...FIBER_COLOURS.keys()];
  do { for (let i = far.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [far[i], far[j]] = [far[j], far[i]]; } }
  while (far.slice(0, SPLICE_N).filter((c, k) => c === k).length > 1);   // (re-terminated: hardly any strand in its own place)
  const off = [], base = [];
  for (let i = 0; i < SPLICE_N; i++) {
    let dx, dy; do { dx = Math.floor(r() * 7) - 3; dy = Math.floor(r() * 7) - 3; } while (Math.abs(dx) + Math.abs(dy) < 2);
    off.push([dx, dy]); base.push(2 + Math.floor(r() * 3));
  }
  return { far, off, base, limit: SPLICE_LIMIT };
}
// a fusion's loss (hundredths of a dB) for near strand i with the far core moved by (ax, ay)
export const spliceLoss = (P, i, ax, ay) => { const ex = P.off[i][0] + ax, ey = P.off[i][1] + ay; return P.base[i] + SPLICE_STEP * (ex * ex + ey * ey); };
// the answer: for each near strand, [the far strand's place in the far tube, ax, ay]
export function spliceCheck(P, a) {
  if (!Array.isArray(a) || a.length !== SPLICE_N * 3 || !a.every(Number.isInteger)) return false;
  for (let i = 0; i < SPLICE_N; i++) {
    const f = a[i * 3], ax = a[i * 3 + 1], ay = a[i * 3 + 2];
    if (f < 0 || f >= P.far.length || P.far[f] !== i || Math.abs(ax) > SPLICE_REACH || Math.abs(ay) > SPLICE_REACH) return false;
    if (spliceLoss(P, i, ax, ay) > P.limit) return false;
  }
  return true;
}

// ---- (v22.6) chapter 2: the next city, and how long the fiber to it is. The nearest city outside the spawn metro,
// measured along the roads: a shortest path over the lattice of towns, each step the trunk highway between two
// neighbours (world.js highway(i, j, dir): from (i, j)'s east or south gate to the neighbour's west or north gate).
// Worked out from the seed alone: towns and trunks are computed on demand, whatever has been built.
let NEXT = null;
const plen = pts => { let s = 0; for (let k = 1; k < pts.length; k++) s += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y); return s; };
const townAt = (i, j) => W.settlementsNear({ x: i * W.SET_CELL - 1, y: j * W.SET_CELL - 1, w: 2, h: 2 }).find(S => S.key === `S:${i}:${j}`) || null;
function trunk(i, j, dir) { const k = `H:${i}:${j}:${dir}`; return W.highwaysNear({ x: i * W.SET_CELL, y: j * W.SET_CELL, w: W.SET_CELL, h: W.SET_CELL }).find(h => h.key === k) || null; }
export function nextCity() {
  const seed = W.worldSeed(); if (NEXT && NEXT.seed === seed) return NEXT;
  const home = townAt(0, 0), mk = home && home.metro && home.metro.key, X = Pl.exchangeSite(), start = X ? W.doorPost(X) : { x: 0, y: 0 };
  const best = new Map([['0:0', { d: 0, at: start, prev: null }]]), open = ['0:0'], LIM = 6;
  let found = null;
  while (open.length) {
    open.sort((a, b) => best.get(a).d - best.get(b).d || (a < b ? -1 : 1)); const k = open.shift(), B = best.get(k), [i, j] = k.split(':').map(Number), S = townAt(i, j);
    if (S && k !== '0:0' && S.kind === 'city' && !(mk && S.metro && S.metro.key === mk)) { found = { k, S }; break; }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj; if (Math.abs(ni) > LIM || Math.abs(nj) > LIM) continue;
      const H = trunk(Math.min(i, ni), Math.min(j, nj), dj ? 1 : 0); if (!H || !H.pts || H.pts.length < 2) continue;
      const fwd = di > 0 || dj > 0, a = fwd ? H.pts[0] : H.pts[H.pts.length - 1], b = fwd ? H.pts[H.pts.length - 1] : H.pts[0];
      const d = B.d + Math.hypot(a.x - B.at.x, a.y - B.at.y) + plen(H.pts), nk = ni + ':' + nj, n = H.pts.length, q = fwd ? H.pts[n - 2] : H.pts[1];
      if (d < (best.get(nk)?.d ?? Infinity)) { if (!best.has(nk)) open.push(nk); best.set(nk, { d, at: b, prev: k, dir: Math.atan2(b.y - q.y, b.x - q.x) }); }
    }
  }
  if (!found) return (NEXT = { seed, name: null, len: 0 });
  const E = best.get(found.k), mid = { x: found.S.box.x + found.S.box.w / 2, y: found.S.box.y + found.S.box.h / 2 };
  const len = E.d + Math.hypot(mid.x - E.at.x, mid.y - E.at.y), path = []; for (let k = found.k; k; k = best.get(k).prev) path.unshift(k);
  // (v22.7) the gate: where the trunk road comes into the town; Baud waits on its verge, facing the road
  const ga = E.dir, side = { x: E.at.x - Math.cos(ga) * 120 + Math.sin(ga) * 70, y: E.at.y - Math.sin(ga) * 120 - Math.cos(ga) * 70 };
  const gate = { x: Math.round(E.at.x), y: Math.round(E.at.y), a: ga, meet: { x: Math.round(side.x), y: Math.round(side.y), a: ga + Math.PI / 2 } };
  return (NEXT = { seed, key: found.S.key, name: found.S.name, x: mid.x, y: mid.y, len, km: Math.round(len / 1000) / 10, path, gate });
}
export const titleCase = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());

// ---- (v22.6) lesson 2.2, *Budget*: the loss over the cable (dB in hundredths), three optics, the far receiver's
// window; and polarity: the far tag names the receiver's place in the far tube (lesson 2.1's), TX goes to that colour.
export const FIBER_DB_KM = 35, SPLICE_DB = 10, CONNECTOR_DB = 50, REEL_KM = 2, MARGIN_DB = 300;
export const OPTICS = ['SR · SHORT REACH', 'LR · LONG REACH', 'ER · EXTENDED REACH'];
export function linkLoss(km) {
  const splices = 2 + Math.max(0, Math.ceil(km / REEL_KM) - 1), fiber = Math.round(km * FIBER_DB_KM);
  return { km, fiber, splices, splice: splices * SPLICE_DB, connectors: 2, connector: 2 * CONNECTOR_DB, total: fiber + splices * SPLICE_DB + 2 * CONNECTOR_DB };
}
export function budgetPuzzle(seed, key = 'budget') {
  const r = rngOf(seed, key + '|optics-v1'), N = nextCity(), loss = linkLoss(N.km || 3);
  const sens = -1400 + 100 * Math.floor(r() * 4), over = sens + 900, lo = sens + MARGIN_DB;   // the far receiver; Baud's window: [lo, over]
  const right = Math.floor(r() * 3);
  let launch = null;
  for (let t = 0; t < 40 && !launch; t++) {
    const got = lo + 100 + Math.floor(r() * 5) * 50, L0 = Math.round((got + loss.total) / 50) * 50;   // what the right optic delivers: 1 to 3 dB inside the window
    const L = [0, 1, 2].map(k => L0 + (k - right) * 800), rx = L.map(x => x - loss.total);
    if (rx.filter(x => x >= lo + 50 && x <= over - 50).length === 1 && rx[right] >= lo + 50 && rx[right] <= over - 50 && rx.every((x, k) => k === right || x < lo - 50 || x > over + 50)) launch = L;
  }
  const far = splicePuzzle(seed).far, rxColour = Math.floor(r() * 2);   // the working pair: blue (0) and orange (1)
  return { next: N.name, loss, sens, over, margin: MARGIN_DB, launch, optics: OPTICS, right, far, rxPlace: far.indexOf(rxColour) + 1, rxColour };
}
// the answer: [optic, the strand on TX (0 blue, 1 orange)] → 'ok', 'weak', 'blind', 'polarity' or null
export function budgetCheck(P, a) {
  if (!P || !P.launch || !Array.isArray(a) || a.length !== 2 || !a.every(Number.isInteger) || a[0] < 0 || a[0] > 2 || a[1] < 0 || a[1] > 1) return null;
  const rx = P.launch[a[0]] - P.loss.total;
  return rx < P.sens + P.margin ? 'weak' : rx > P.over ? 'blind' : a[1] !== P.rxColour ? 'polarity' : 'ok';
}

// ---- (v22.7) lesson 2.3, *Far end*: the next city's exchange, its closed street, and Baud at the town's gate.
// The exchange is only known once the next city is built (Pl.farExchangeSite): null until then, unless build.
let FAR = null;
export const FAR_KEYS = new Set(['fargate', 'farex', 'farx']);
export function farGate() { const N = nextCity(); return N.gate ? { x: N.gate.meet.x, y: N.gate.meet.y, a: N.gate.meet.a, meet: N.gate.meet, gate: N.gate } : null; }
export function farSites(build = false) {
  const seed = W.worldSeed(); if (FAR && FAR.seed === seed) return FAR;
  const N = nextCity(); if (!N.key) return null;
  const b = Pl.farExchangeSite(N.key, build); if (!b) return null;
  const p = personAt(b), farex = { ...p, address: addressOf(p.x, p.y), meet: p };
  return (FAR = { seed, farex, farx: farxSite(b, N.gate) });
}
// (v22.20) ANNEX as its own records place it: how far from the city and which way, and the name of the land it stands on.
// The sim asks only once it is found.
let ANX = null;
const COMPASS = ['EAST', 'SOUTH-EAST', 'SOUTH', 'SOUTH-WEST', 'WEST', 'NORTH-WEST', 'NORTH', 'NORTH-EAST'];   // (up the map is north, and y runs down it)
export function annexPlace() {
  const seed = W.worldSeed(); if (ANX && ANX.seed === seed) return ANX;
  const A = Pl.annexSite(); if (!A) return null;
  return (ANX = { seed, x: Math.round(A.gate.x), y: Math.round(A.gate.y), door: A.door, km: Math.round(Math.hypot(A.x, A.y) / 1000) / 10, dir: COMPASS[(Math.round(Math.atan2(A.y, A.x) / (Math.PI / 4)) + 8) % 8], land: titleCase(W.regionName(A.x, A.y)) });
}
// (v24.11) the corporation's tower: its door and its address
let TOWER_AT = null;
function towerDoor() { const b = Pl.towerSite(); if (!b) return null; if (TOWER_AT && TOWER_AT.of === b) return TOWER_AT; const p = W.doorPost(b); return TOWER_AT = { of: b, x: p.x, y: p.y, a: p.a, buildingId: b.id, address: addressOf(b.x + b.w / 2, b.y + b.h / 2) }; }
// (v23.7) ANNEX's own spots: where Pascal stands by the van, the panel behind the hall, the door
const ANX_SPOT = { annexvan: A => A.van, annexpanel: A => A.panel, annexdoor: A => A.door };
export function siteOf(key) { if (key === 'tower') return towerDoor(); if (key === 'cabin') return cabinYard(); if (key === 'cabinwake') return cabinYard()?.wake || null; if (key === 'street') return streetSpot(); if (ANX_SPOT[key]) { const A = Pl.annexSite(); return A && ANX_SPOT[key](A); } return key === 'annex' ? annexPlace() : key === 'fargate' ? farGate() : FAR_KEYS.has(key) ? (farSites() || {})[key] || null : lessonSites()[key] || null; }
// (v24.12) Gilbert's cabin and the yard before it: the machine by the door, what there is to stand behind, where Gilbert waits.
// Two waves come at it: from the vans at the front, and then from both sides. Whoever is `after` the machine goes for that.
let YARD_AT = null;
function cabinYard() {
  const C = Pl.cabinSite(); if (!C) return null; if (YARD_AT && YARD_AT.of === C) return YARD_AT;
  const S = plotOf(C.box, C.front), P = (u, v) => { const q = S.pt(u, v); return { x: Math.round(q.x), y: Math.round(q.y) }; }, parts = [];
  const add = (kind, u, v, du, dv, z, cover) => parts.push({ kind, ...S.rect(u - du / 2, v - dv / 2, du, dv), z, cover });
  add('van', 96, 34, 58, 24, 27, 2); add('van', 372, 30, 58, 24, 27, 2);
  add('wall', 150, 196, 74, 9, 9, 1); add('wall', 300, 186, 74, 9, 9, 1); add('wall', 60, 262, 9, 60, 9, 1); add('wall', 414, 238, 9, 60, 9, 1);
  add('logs', 128, 268, 40, 13, 11, 1); add('logs', 338, 276, 13, 40, 11, 1); add('trough', 236, 214, 26, 11, 8, 1); add('crate', 262, 128, 12, 12, 10, 1); add('drum', 196, 118, 9, 9, 9, 1); add('logs', 330, 118, 40, 13, 11, 1); add('logs', 116, 132, 13, 40, 11, 1);
  const at = P(208, 276), post = (id, kind, u, v, after) => ({ id, kind, ...P(u, v), ...(after ? { after } : {}) }), meet = P(262, 284), c = P(240, 240);
  return YARD_AT = { of: C, x: C.box.x, y: C.box.y, w: C.box.w, h: C.box.h, cx: c.x, cy: c.y, own: false, parts, fence: [], gate: P(240, 150), door: P(208, 252), panel: at, machine: { ...at, a: S.vdir + Math.PI }, step: P(208, 246),
    posts: [post('g1', 'guard', 160, 40, 'keep'), post('d1', 'drone', 240, 40, 'keep')],
    waves: [[post('g2', 'guard', 20, 190, 'keep'), post('g3', 'guard', 460, 170), post('d2', 'drone', 462, 210, 'keep')]],
    meet: { ...meet, a: S.vdir + Math.PI, step: 8 }, wake: { ...P(262, 262), a: S.vdir + Math.PI } };
}
// how far the cabin is, which way, and in what country
export function cabinPlace() { const C = Pl.cabinSite(); return C && { km: (Math.hypot(C.x, C.y) / 10000).toFixed(1), dir: COMPASS[(Math.round(Math.atan2(C.y, C.x) / (Math.PI / 4)) + 8) % 8].toLowerCase(), land: titleCase(W.regionName(C.x, C.y)) }; }
// where the small machine ends up: beside the feeder cabinet of lesson 1.1, with the chair next to it (u: along the cabinet's front)
function streetSpot() {
  const q = lessonSites().cabinets.residential; if (!q) return null;
  const p = u => ({ x: q.x - Math.sin(q.a) * u, y: q.y + Math.cos(q.a) * u, a: q.a }), open = u => { const s = p(u); return !W.solidAt(s.x, s.y, 5, 5, W.terrainHeight(s.x, s.y), 2); }, k = open(16) && open(30) ? 1 : -1;
  return { ...p(16 * k), chair: p(30 * k) };
}
// The operator has closed the street in front of the exchange: barriers across the road at both ends of a 38 m block
// and along the far pavement, the exchange's own front for the fourth side; the gate is in the barrier nearer the
// road from Port Meridian. Its vans and barriers are the cover. (A door is 1.5 to 2 m from the kerb downtown: a
// forecourt alone is too shallow for the 48 m grid.)
// the ground in front of a door and the street beyond it, fenced off across both ends with the gate in one (v22.16:
// shared by lesson 2.3's street and lesson 3.3's forecourt). (u, v): out from the door, and along the front.
function closedStreet(b, from) {
  const d = W.doorPost(b), ux = Math.round(Math.cos(d.a)), uy = Math.round(Math.sin(d.a)), vx = -uy, vy = ux;
  const w = (u, v) => ({ x: Math.round(d.x + ux * u + vx * v), y: Math.round(d.y + uy * u + vy * v) });
  const s = streetNear(d.x + ux * 40, d.y + uy * 40, 900), half = s ? W.halfAt(W.roadPaths[s.ri], s.s) : 40;
  const D = s ? Math.max(20, (s.x - d.x) * ux + (s.y - d.y) * uy) : 60, far = Math.round(D + half + 14), L = 190;
  const end = from ? (Math.sign((from.x - d.x) * vx + (from.y - d.y) * vy) || 1) : 1;
  const A = w(-2, -L), B = w(far, L), x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), y0 = Math.min(A.y, B.y), y1 = Math.max(A.y, B.y);
  const bv = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => (x - d.x) * vx + (y - d.y) * vy), bv0 = Math.max(-L, Math.min(...bv)), bv1 = Math.min(L, Math.max(...bv));
  const fence = [], seg = (P, Q) => fence.push({ ax: P.x, ay: P.y, bx: Q.x, by: Q.y });
  for (const e of [-1, 1]) {
    if (e === end) { seg(w(-2, e * L), w(D - 24, e * L)); seg(w(D + 24, e * L), w(far, e * L)); } else seg(w(-2, e * L), w(far, e * L));
  }
  seg(w(far, -L), w(far, L));
  if (bv0 > -L + 4) seg(w(-2, -L), w(-2, bv0)); if (bv1 < L - 4) seg(w(-2, bv1), w(-2, L));
  const z = W.terrainHeight(d.x, d.y), parts = [];
  const box = (kind, u, v, du, dv, zz, cover) => { const c = w(u, v), sx = Math.abs(ux) * du + Math.abs(vx) * dv, sy = Math.abs(uy) * du + Math.abs(vy) * dv; return { kind, x: c.x - sx / 2, y: c.y - sy / 2, w: sx, h: sy, z: zz, cover }; };
  const clear = (q, m = 4) => {
    for (let y = q.y - m; y <= q.y + q.h + m; y += 6) for (let x = q.x - m; x <= q.x + q.w + m; x += 6) if (W.solidAt(x, y, 3, 3, z, 2)) return false;
    return !parts.some(p => p.x < q.x + q.w + m && p.x + p.w > q.x - m && p.y < q.y + q.h + m && p.y + p.h > q.y - m);
  };
  const add = (...a) => { const q = box(...a); if (clear(q)) parts.push(q); };
  return { d, w, D, half, far, L, end, x0, y0, x1, y1, fence, parts, clear, add };
}
function farxSite(b, from) {
  const { d, w, D, half, far, L, end, x0, y0, x1, y1, fence, parts, add } = closedStreet(b, from);
  // two vans across the lanes, jersey barriers in the road, crates on the pavement; floodlights at the far corners
  add('van', D - half * .45, -70, 20, 50, 22, 2); add('van', D + half * .45, 95, 20, 50, 22, 2);
  add('barrier', D, -150 * end, 5, 18, 8, 1); add('barrier', D + half * .5, 20, 5, 18, 8, 1); add('barrier', D - half * .5, 150, 5, 18, 8, 1);
  add('crate', 10, -130, 10, 10, 9, 1); add('crate', far - 10, 40, 10, 10, 9, 1);
  add('flood', far - 4, -(L - 10), 3, 3, 70, 0); add('flood', far - 4, L - 10, 3, 3, 70, 0);
  // the crew: four guards, a drone and the jammer by the exchange's door
  const post = (id, kind, u, v) => ({ id, kind, ...w(u, v) });
  const posts = [post('g1', 'guard', D - half * .5, -110), post('g2', 'guard', D + half * .4, 60), post('g3', 'guard', 12, 120), post('g4', 'guard', far - 16, -20),
    post('d1', 'drone', D, -20), post('j1', 'jammer', 14, -36)];
  const c = w(far / 2, 0), gate = w(D, end * (L + 40)), door = w(D, end * (L - 6)), meet = w(D + half + 20, end * (L + 60));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: c.x, cy: c.y, gate, side: 'street', own: false, street: true, door, parts, fence, posts,
    panel: { x: Math.round(d.x), y: Math.round(d.y) }, meet: { ...meet, a: Math.atan2(c.y - meet.y, c.x - meet.x) }, exchange: { x: Math.round(d.x), y: Math.round(d.y), a: d.a } };
}
// ---- (v22.16) lesson 3.3: the switching centre's forecourt. The warehouse stands 5 to 18 m back from the road, and that
// ground with the street in front of it is the yard: containers and pallets being unloaded, the operator's barriers, and
// a watch camera on a mast by the door. Shannon waits outside the gate, on whichever end has open ground.
function forecourtSite(b, from) {
  const open = q => { const z = W.terrainHeight(q.x, q.y); for (const [dx, dy] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) if (W.solidAt(q.x + dx, q.y + dy, 4, 4, z, 2) || W.waterAt(q.x + dx, q.y + dy, 6)) return false; return true; };
  let S = closedStreet(b, from), meet = null;
  const spots = S => [[S.D + S.half + 18, 60], [S.D - S.half - 16, 60], [S.D + S.half + 18, 90], [S.D - S.half - 16, 90], [S.D + S.half + 30, 130]].map(([u, v]) => S.w(u, S.end * (S.L + v)));
  meet = spots(S).find(open);
  if (!meet) { const far = S.w(S.D, -S.end * 600), T = closedStreet(b, far), q = spots(T).find(open); if (q) { S = T; meet = q; } else meet = spots(S)[0]; }
  const { d, w, D, half, far, L, end, x0, y0, x1, y1, fence, parts, add } = S, F = D - half - 14, e = end;   // F: from the wall to the pavement
  // containers (full cover) on the forecourt where it is deep enough, and one across the near lane
  if (F > 62) { add('container', F * .5, 118 * e, 24, 62, 26, 2); add('container', F * .5, -112 * e, 24, 62, 26, 2); }
  add('container', D + half * .35, 34 * e, 24, 60, 26, 2); add('container', D - half * .4, -128 * e, 24, 60, 26, 2);
  // barriers inside the gate and along the road, pallets by the wall, cable drums between
  add('barrier', D - 6, 146 * e, 5, 18, 8, 1); add('barrier', D + half * .55, 118 * e, 5, 18, 8, 1); add('barrier', D - half * .5, 78 * e, 5, 18, 8, 1); add('barrier', D, -60 * e, 5, 18, 8, 1); add('barrier', D + half * .4, -100 * e, 5, 18, 8, 1);
  add('pallet', 12, 62 * e, 13, 13, 10, 1); add('pallet', 12, -58 * e, 13, 13, 10, 1); add('pallet', Math.max(14, F * .8), -20 * e, 13, 13, 10, 1);
  add('drum', Math.max(12, F * .6), 40 * e, 9, 9, 9, 1); add('drum', D + half + 6, -40 * e, 9, 9, 9, 1);
  add('flood', far - 4, -(L - 10), 3, 3, 70, 0); add('flood', far - 4, L - 10, 3, 3, 70, 0);
  // three guards, a drone, and the camera where it looks down the road to the gate
  const post = (id, kind, u, v) => ({ id, kind, ...w(u, v) });
  const posts = [post('g1', 'guard', D - half * .3, -88 * e), post('g2', 'guard', D + half * .7, -6 * e), post('g3', 'guard', 14, 30 * e), post('d1', 'drone', D, -30 * e), post('c1', 'camera', Math.max(18, D - half - 6), 6 * e)];
  const c = w(far / 2, 0), gate = w(D, e * (L + 40)), door = w(D, e * (L - 6)), a = Math.atan2(c.y - meet.y, c.x - meet.x);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: c.x, cy: c.y, gate, side: 'street', own: false, street: true, door, parts, fence, posts,
    panel: { x: Math.round(d.x), y: Math.round(d.y) }, meet: { ...meet, a } };
}
// the far end's panel: lesson 2.1's tray from the far side (its own pigtails, re-terminated by place), then the far
// transceiver's RX onto the strand the near TX lights (2.2's answer); the meter then reads 2.2's launch minus loss.
export function farSplicePuzzle(seed) { const T = splicePuzzle(seed, 'far-splice'), Bp = budgetPuzzle(seed); return { ...T, nearTx: Bp.rxColour, arrive: Bp.launch ? Bp.launch[Bp.right] - Bp.loss.total : null, second: -1700 - Math.floor(rngOf(seed, 'far-carrier')() * 6) * 50 }; }
export function farSpliceCheck(P, a) {
  if (!P || !Array.isArray(a) || a.length !== 3 * SPLICE_N + 1) return null;
  const t = spliceCheck(P, a.slice(0, 3 * SPLICE_N)); if (t !== true) return t;
  return Number.isInteger(a[3 * SPLICE_N]) && a[3 * SPLICE_N] === P.nearTx ? true : 'polarity';
}
