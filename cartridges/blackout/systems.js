// Port Meridian — chapter 3, Systems & Software (v22.8): the terminal lessons' puzzles.
//
// Pure and seeded, like combat.js: the same seed gives the same puzzle in the browser and on the server, and only
// the sim checks an answer. Addresses are offsets inside one /24 block (0 to 255); the client prints them dotted.

function rngOf(seed, tag) {
  let h = 2166136261; const s = `${String(seed ?? '').toLowerCase()}|${tag}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let st = h >>> 0 || 0x9e3779b9;
  return () => { st ^= st << 13; st ^= st >>> 17; st ^= st << 5; return (st >>> 0) / 4294967296; };
}

// ---- lesson 3.1, Address: carve one /24 into subnets for the Society's network
export const ADDR_SITES = ['harold', 'exchange', 'farcell', 'link'];
export const ADDR_PREFIXES = [24, 25, 26, 27, 28, 29, 30];
export const LINK_PREFIX = 30;
export const subnetSize = p => 2 ** (32 - p);
export const usableOf = p => subnetSize(p) - 2;
// the smallest prefix that holds `hosts` (plus the network and broadcast addresses)
export function prefixFor(hosts) { for (let p = 30; p >= 24; p--) if (usableOf(p) >= hosts) return p; return null; }
export const dotted = (P, off) => `${P.block[0]}.${P.block[1]}.${P.block[2]}.${off}`;
export const maskOf = p => `255.255.255.${256 - subnetSize(p)}`;

// the block (a private 10.x.y.0/24), the city's old range still in use inside it (a /27), and each site's hosts
export function addressPuzzle(seed) {
  const r = rngOf(seed, 'address|plan-v1');
  const block = [10, 1 + Math.floor(r() * 250), Math.floor(r() * 256)];
  const reserved = { start: Math.floor(r() * 8) * 32, prefix: 27 };
  const hosts = {
    harold: 40 + Math.floor(r() * 61),     // 40 to 100: a /26 or a /25
    exchange: 10 + Math.floor(r() * 21),   // 10 to 30: a /28 or a /27
    farcell: 10 + Math.floor(r() * 21),
    link: 2                                 // the two ends of the link between the cities: a /30
  };
  return { block, reserved, hosts, sites: ADDR_SITES };
}

// The answer: for each site in ADDR_SITES order, [prefix, start, gateway] (offsets in the block; -1 where unset).
// Returns null for a malformed answer, { ok: true }, or { ok: false, why, site } with why one of
// 'unset', 'link' (the link isn't a /30), 'align' (not on its own size, or out of the block), 'small',
// 'reserved' (over the city's range), 'overlap' (over another site, `with` naming it), 'gateway'.
export function addressCheck(P, a) {
  if (!Array.isArray(a) || a.length !== ADDR_SITES.length * 3 || !a.every(v => Number.isInteger(v) && v >= -1 && v <= 255)) return null;
  const S = ADDR_SITES.map((key, i) => ({ key, p: a[i * 3], start: a[i * 3 + 1], gw: a[i * 3 + 2] }));
  for (const s of S) if (s.p < 0 || s.start < 0) return { ok: false, why: 'unset', site: s.key };
  for (const s of S) if (!ADDR_PREFIXES.includes(s.p)) return null;
  const L = S[ADDR_SITES.indexOf('link')];
  if (L.p !== LINK_PREFIX) return { ok: false, why: 'link', site: 'link' };
  for (const s of S) if (s.start % subnetSize(s.p) || s.start + subnetSize(s.p) > 256) return { ok: false, why: 'align', site: s.key };
  for (const s of S) if (usableOf(s.p) < P.hosts[s.key]) return { ok: false, why: 'small', site: s.key };
  const over = (s0, n0, s1, n1) => s0 < s1 + n1 && s1 < s0 + n0;
  for (const s of S) if (over(s.start, subnetSize(s.p), P.reserved.start, subnetSize(P.reserved.prefix))) return { ok: false, why: 'reserved', site: s.key };
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++)
    if (over(S[i].start, subnetSize(S[i].p), S[j].start, subnetSize(S[j].p))) return { ok: false, why: 'overlap', site: S[i].key, with: S[j].key };
  for (const s of S) if (s.gw !== s.start + 1) return { ok: false, why: 'gateway', site: s.key };
  return { ok: true };
}

// one plan that passes (for the tests: every seed must have one)
export function addressSolve(P) {
  const want = ADDR_SITES.map(k => k === 'link' ? LINK_PREFIX : prefixFor(P.hosts[k]));
  const order = ADDR_SITES.map((k, i) => i).sort((i, j) => want[i] - want[j]);   // the biggest first
  const taken = [[P.reserved.start, subnetSize(P.reserved.prefix)]], out = Array(ADDR_SITES.length * 3).fill(-1);
  for (const i of order) {
    const n = subnetSize(want[i]);
    let at = -1;
    for (let s = 0; s + n <= 256 && at < 0; s += n) if (taken.every(([t, m]) => !(s < t + m && t < s + n))) at = s;
    if (at < 0) return null;
    taken.push([at, n]); out[i * 3] = want[i]; out[i * 3 + 1] = at; out[i * 3 + 2] = at + 1;
  }
  return out;
}

// ---- lesson 3.2, Route (v22.13): follow a packet through four routers' tables, the longest match winning
// An address is a whole number of 32 bits; a route is { net, p, via }.
export const ip = (a, b, c, d) => ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
export const ipText = v => [24, 16, 8, 0].map(s => (v >>> s) & 255).join('.');
export const netOf = (v, p) => p === 0 ? 0 : (v & (0xffffffff << (32 - p))) >>> 0;
export const routeText = r => `${ipText(r.net)}/${r.p}`;
export const holds = (r, v) => netOf(v, r.p) === r.net;
// the route a router uses for `v`: of those that hold it, the one with the longest prefix
export function bestRoute(routes, v) { let b = -1; routes.forEach((r, i) => { if (holds(r, v) && (b < 0 || r.p > routes[b].p)) b = i; }); return b; }

// Three hops back toward the packet's source, then the far city's router forward, for its destination. Going back, a
// /16 holds the source and looks right, a narrower route holds it too and doesn't, and near misses stand beside it. A
// shorter match leads to a router that only sends you back (a loop). Going on, only the default holds the destination.
export function routePuzzle(seed) {
  const r = rngOf(seed, 'route|trail-v1'), int = (a, b) => a + Math.floor(r() * (b - a + 1)), two = () => r() < .5 ? [1, 2] : [2, 1];
  const o2 = int(17, 30), o3 = int(16, 119) * 2 + 1;   // odd: no /23 or shorter prints the same third number
  const src = ip(172, o2, o3, int(10, 250)), dst = ip(198, 18, int(16, 119) * 2 + 1, int(10, 250));
  const [e1, e2] = two(), [c1, c2] = two(), [d1, d2] = two(), [p1, p2, p3] = [[3, 7, 5], [7, 5, 3], [5, 3, 7]][int(0, 2)];
  const names = [`edge-${e1}`, `core-${c1}`, `dist-${d1}`, 'far-1'];
  const rows = L => L.sort((a, b) => a.net - b.net || a.p - b.p);
  const back = (p, right, broad, near, dflt) => {
    const size = 2 ** (32 - p), net = netOf(src, p), up = net + size, q = p + 2, quarter = 2 ** (32 - q);
    const same = v => netOf(v, 16) === netOf(src, 16), low = net - size, aside = !same(up) || (same(low) && r() < .5) ? low : up;   // the block beside it, either side
    const inner = net + (((src - net) / quarter | 0) + int(1, 3)) % 4 * quarter;               // a narrower one inside it, not ours
    return rows([{ net: 0, p: 0, via: dflt }, { net: netOf(src, 16), p: 16, via: broad }, { net, p, via: right }, { net: aside, p, via: near[0] }, { net: inner, p: q, via: near[1] },
      { net: ip(172, o2 + 1, 0, 0), p: 16, via: near[0] }]);
  };
  const dp = int(19, 21), dn = netOf(dst, dp), ds = 2 ** (32 - dp), over = netOf(dn + ds, 16) === netOf(dst, 16) ? dn + ds : dn - ds;
  const tables = [
    back(int(18, 19), names[1], `core-${c2}`, [`edge-${e2}`, `core-${c2}`], 'border-1'),
    back(int(20, 21), names[2], `dist-${d2}`, [`dist-${d2}`, `core-${c2}`], names[0]),
    back(int(22, 23), `port ${p1}`, `core-${c2}`, [`port ${p2}`, `port ${p3}`], names[1]),
    rows([{ net: 0, p: 0, via: 'ANNEX' }, { net: netOf(src, 16), p: 16, via: names[0] }, { net: over, p: dp, via: 'port 2' }, { net: netOf(dst ^ (1 << (32 - dp - 1)), dp + 2), p: dp + 2, via: 'port 4' }, { net: ip(198, 19, 0, 0), p: 16, via: 'port 2' }])
  ];
  const hops = tables.map((routes, i) => ({ name: names[i], seek: i < 3 ? 'src' : 'dst', routes, right: bestRoute(routes, i < 3 ? src : dst) }));
  return { src, dst, hops, bytes: int(12, 40) * 8, port: p1 };
}
export const ROUTE_HOPS = 4;
// the answer is the route picked at each hop: { ok } or { ok: false, why: 'miss' | 'short', hop }; null when it doesn't parse
export function routeCheck(P, a) {
  if (!Array.isArray(a) || a.length !== ROUTE_HOPS || !a.every((v, i) => Number.isInteger(v) && v >= 0 && v < P.hops[i].routes.length)) return null;
  for (let i = 0; i < ROUTE_HOPS; i++) if (a[i] !== P.hops[i].right) return { ok: false, why: holds(P.hops[i].routes[a[i]], P[P.hops[i].seek]) ? 'short' : 'miss', hop: i };
  return { ok: true };
}

// ---- Lesson 3.3, Service (v22.16): one firewall rule that copies the traffic to ANNEX and nothing else.
// A rule is { act, src: { net, p }, dst: { net, p }, port } (port 0: any). The list is read from the top and the first
// rule that matches decides. `copy` lets a packet through and sends a copy to the Society. The two collectors sit in one
// small subnet; one of them sent lesson 3.2's packet. An answer is judged by what it does to the flows seen on the wire.
export const SERVICES = { relay: 'telemetry relay', mgmt: 'management', time: 'time', web: 'web', mail: 'mail', names: 'name lookup' };
export const MGMT = 22, MAIL = 25, NAMES = 53, TIME = 123, WEB = 443;
const ANY = { net: 0, p: 0 }, host = v => ({ net: v, p: 32 }), cut = (v, p) => ({ net: netOf(v, p), p });
export const rangeText = r => r.p === 0 ? 'any' : routeText(r);
export function servicePuzzle(seed) {
  const R = routePuzzle(seed), r = rngOf(seed, 'service|firewall-v1'), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const c1 = R.src, annex = R.dst, lan = cut(c1, 23);   // (a /23: the subnet below can be a whole /24, when the collector is .127 or .128)
  // the smallest subnet that holds the first collector as a usable address, and a second one that no smaller subnet shares
  let p = 29; while (c1 === netOf(c1, p) || c1 === netOf(c1, p) + 2 ** (32 - p) - 1) p--;
  const net = cut(c1, p), size = 2 ** (32 - p), half = size / 2, side = c1 - net.net < half ? half : 0;
  const c2 = net.net + side + int(side ? 0 : 1, half - (side ? 2 : 1));
  const taken = [], other = () => { for (;;) { const v = lan.net + int(0, 1) * 256 + int(10, 250); if (!holds(net, v) && !taken.includes(v)) { taken.push(v); return v; } } };
  const lab = other(), admin = other(), desk = other(), desk2 = other();
  const base = lan.net - 256, srv = int(10, 200), web = base + srv, mail = base + srv + int(1, 9), time = base + srv + int(10, 19), names = base + srv + int(20, 29);   // the servers, in the block below
  const port = int(50, 59) * 100 + int(10, 89);
  const D = { act: 'deny', src: host(lab), dst: ANY, port: 0 }, Wb = { act: 'allow', src: lan, dst: host(web), port: WEB }, A = { act: 'allow', src: lan, dst: host(annex), port: 0 };
  const rules = [...[[D, Wb, A], [Wb, D, A], [D, A, Wb]][int(0, 2)], { act: 'allow', src: lan, dst: ANY, port: 0 }, { act: 'deny', src: ANY, dst: ANY, port: 0 }];
  const flows = [{ src: c1, dst: annex, port, want: true }, { src: c2, dst: annex, port, want: true }, { src: c1, dst: time, port: TIME }, { src: admin, dst: annex, port: MGMT },
    { src: lab, dst: annex, port }, { src: desk, dst: web, port: WEB }, { src: desk2, dst: mail, port: MAIL }];
  for (let i = flows.length - 1; i > 0; i--) { const j = int(0, i); [flows[i], flows[j]] = [flows[j], flows[i]]; }
  return {
    annex, port, rules, flows, services: [['relay', annex, port], ['mgmt', annex, MGMT], ['time', time, TIME], ['web', web, WEB], ['mail', mail, MAIL], ['names', names, NAMES]],
    // what a rule may be made of; in this order everywhere (an answer is places in these lists, and the place in the rules)
    src: [ANY, lan, net, host(Math.min(c1, c2)), host(Math.max(c1, c2)), host(lab), host(admin)], dst: [ANY, host(annex), host(time), host(web)], ports: [0, port, MGMT, TIME, WEB]
  };
}
export const ruleHits = (R, f) => holds(R.src, f.src) && holds(R.dst, f.dst) && (!R.port || R.port === f.port);
// the list with your rule in it, and for each flow the place of the rule that decides it
export function serviceList(P, a) {
  const mine = a && a[0] !== null ? { act: 'copy', src: P.src[a[0]], dst: P.dst[a[1]], port: P.ports[a[2]] } : null, rules = P.rules.slice();
  if (mine) rules.splice(a[3], 0, mine);
  return { rules, mine, hits: P.flows.map(f => rules.findIndex(R => ruleHits(R, f))) };
}
// the answer is [source, destination, port, place]: { ok } or { ok: false, why }; null when it doesn't parse
//   low: an earlier rule takes it all first · miss: it doesn't match that traffic · open: it lets through what was denied ·
//   narrow: only one of the two collectors · broad: other traffic is copied too
export function serviceCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isInteger) || [P.src, P.dst, P.ports].some((L, i) => a[i] < 0 || a[i] >= L.length) || a[3] < 0 || a[3] > P.rules.length) return null;
  const { rules, mine, hits } = serviceList(P, a), was = serviceList(P, null), copied = P.flows.map((f, i) => rules[hits[i]] === mine), want = P.flows.filter((f, i) => f.want && copied[i]).length;
  if (P.flows.some((f, i) => copied[i] && was.rules[was.hits[i]].act === 'deny')) return { ok: false, why: 'open' };
  if (!want) return { ok: false, why: P.flows.some(f => f.want && ruleHits(mine, f)) ? 'low' : 'miss' };
  if (want < 2) return { ok: false, why: 'narrow' };
  return P.flows.some((f, i) => copied[i] && !f.want) ? { ok: false, why: 'broad' } : { ok: true };
}
