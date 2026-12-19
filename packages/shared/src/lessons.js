// Port Meridian — Harold's lessons (v21.33): where they happen and the two panel jobs.
//
// Everything here is worked out from the spawn town and the world seed, as the relay office is
// (world.js relaySite): no list of sites, the same places for the same seed. The sim checks the
// answers; the client draws the sites, the panels and the cable markers from the same functions.
import * as W from './world.js';
import { hash3 } from './world.js';

// ---- street names (moved from the client: the dialogue names addresses, and client and server must agree)
export const ST_WORDS=['OAK','ELM','MAPLE','CEDAR','BIRCH','WILLOW','ASH','PINE','HAZEL','LINDEN','CHESTNUT','LAUREL','ALDER','JUNIPER','MAGNOLIA','SPRUCE','HICKORY','POPLAR','HARBOR','MILL','MARKET','CHURCH','BRIDGE','CANAL','LAKE','RIVER','ORCHARD','MEADOW','QUARRY','FERRY','BEACON','LANTERN','SUMMIT','VALLEY','GROVE','STATION','UNION','FOUNDRY','WHARF','SPRING','GARDEN','HIGHLAND','PROSPECT','LIBERTY','SHERIDAN','ASHFORD','KESTREL','WREN','FALCON','HERON','SPARROW','CRANE','OSPREY','LARK','CLOVER','THISTLE','HEATHER','FERN','IVY','HOLLY','ROSE','DAISY','PRIMROSE','BRAMBLE'];
export const DT_AVES = ['MAIN', 'MARKET', 'BROAD', 'HIGH', 'FRONT', 'STATE', 'CENTRAL', 'COURT', 'FEDERAL', 'WATER', 'EXCHANGE', 'CIVIC'];
export const ORD = n => n + (n % 100 > 10 && n % 100 < 14 ? 'TH' : ['TH', 'ST', 'ND', 'RD', 'TH', 'TH', 'TH', 'TH', 'TH', 'TH'][n % 10]);
export function streetName(r) {
  if (!r) return ''; if (r._sn !== undefined) return r._sn;
  if (r.name) return r._sn = r.name;
  const a = r.pts[0], b = r.pts[r.pts.length - 1], dx = b.x - a.x, dy = b.y - a.y, vert = Math.abs(dy) > Math.abs(dx) * 3, horz = Math.abs(dx) > Math.abs(dy) * 3;
  if (r.grid || r.kind === 'avenue' || r.kind === 'boulevard') {   // grid lines: one name the length of the line
    const line = vert ? Math.round((a.x + b.x) / 2 / 330) : Math.round((a.y + b.y) / 2 / 330), hs = hash3(line, vert ? 1 : 2, 9191);
    if (r.grid) return r._sn = vert ? DT_AVES[Math.floor(hs * DT_AVES.length)] + ' ST' : ORD(1 + ((line % 14) + 14) % 14) + ' ST';
    if (vert || horz) return r._sn = (vert ? ORD(1 + ((Math.round((a.x + b.x) / 2 / 2400) % 40) + 40) % 40) + ' AVE' : ST_WORDS[Math.floor(hs * ST_WORDS.length)] + (r.kind === 'boulevard' ? ' BLVD' : ' AVE'));
  }
  const m = r.pts[r.pts.length >> 1], hs = hash3(Math.round(m.x / 40), Math.round(m.y / 40), 8383), w = ST_WORDS[Math.floor(hs * ST_WORDS.length)];
  const suf = r.ring ? 'CT' : r.wantCul ? (hash3(hs * 1e6 | 0, 1, 3) < .5 ? 'CT' : 'CL') : r.kind === 'bypass' ? 'PKWY' : r.kind === 'avenue' ? 'AVE' : r.kind === 'boulevard' ? 'BLVD' : ['ST', 'RD', 'LN', 'DR', 'WAY', 'PL', 'ST', 'RD'][Math.floor(hash3(hs * 1e6 | 0, 2, 3) * 8)];
  return r._sn = w + ' ' + suf;
}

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
export function loadPuzzle(seed, key = 'resistance') {
  const r = rngOf(seed, key + '|load-v1'), pick = a => a.splice(Math.floor(r() * a.length), 1)[0];
  const names = LOAD_NAMES.slice(), loads = [];
  for (let i = 0; i < 6; i++) { const ohm = OHMS[Math.floor(r() * OHMS.length)]; loads.push({ name: pick(names), ohm, amps: SUPPLY_V / ohm }); }
  // an answer: two loads per breaker; each rating is its pair's draw plus a little headroom, rounded up to 5 A
  const order = [0, 1, 2, 3, 4, 5]; for (let i = 5; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const answer = new Array(6); order.forEach((li, k) => { answer[li] = k >> 1; });
  const ratings = [0, 1, 2].map(b => Math.ceil((loads.reduce((s, L, i) => s + (answer[i] === b ? L.amps : 0), 0) + 1 + Math.floor(r() * 3)) / 5) * 5);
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
function relayDoor() { const b = W.relaySite(); return b ? W.doorPost(b) : { x: 0, y: 0 }; }
// a spot on the pavement beside the road nearest (x, y), on (x, y)'s side
function pavementBy(x, y) {
  const s = W.nearestRoadSample(x, y, 900); if (!s) return null;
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
  const d = W.doorPost(b); return { x: d.x, y: d.y, a: d.a, buildingId: b.id };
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
    const s = W.nearestRoadSample(q.x, q.y, 200), half = s ? W.halfAt(W.roadPaths[s.ri], s.s) : 40;
    return { x: q.x + q.ty * (half + 12), y: q.y - q.tx * (half + 12), a: Math.atan2(q.ty, q.tx) };
  });
  // Ohm's shop, and the commercial cabinet on the pavement outside it
  const ohm = pickFrom(shops, b => far(b, R.x, R.y, 0, 9000)) || shops[0] || null;
  const cab2 = ohm ? pavementBy(ohm.x + ohm.w / 2 + 40, ohm.y + ohm.h / 2 + 40) : null;
  SITES = {
    seed, substation: sub,
    farad: farad ? { ...personAt(farad), address: addressOf(farad.x + farad.w / 2, farad.y + farad.h / 2) } : null,
    ohm: ohm ? { ...personAt(ohm), address: addressOf(ohm.x + ohm.w / 2, ohm.y + ohm.h / 2) } : null,
    cabinets: { residential: cab1 && { x: cab1.x, y: cab1.y, a: cab1.a }, commerce: cab2 && { x: cab2.x, y: cab2.y, a: cab2.a } },
    markers, route   // the cable markers; the residential feeder's buried cable, from the substation's gate to the cabinet: a point every 30 m
  };
  return SITES;
}
export function resetLessonSites() { SITES = null; }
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
