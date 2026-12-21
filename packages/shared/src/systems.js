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
