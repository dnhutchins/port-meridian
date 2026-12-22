// Port Meridian — building interiors (v20.0).
// Every building with a way in has an inside, generated from the world seed and the building's
// place, so the same door always opens on the same rooms (and the server and every client build
// the very same ones). The inside is its own little space, not part of the street: x runs along
// the front wall (0..L), y from the back wall (0) to the front wall (D), where the way out is.
// What's inside follows what the building is: rooms in a house, desks in an office, aisles in a
// shop, booths in a diner, racking in a warehouse, pews in a church.
//
// An interior is plain data: rooms (floor rects), walls and furniture (boxes: x,y,w,h,z0,z1),
// people (who stand about), the way out and, in a shop, the till.

export const IN = { T: 4, H: 30, DOOR: 20, EXIT: 22, R: 5 };   // wall thickness and height, door widths, a person's radius
export const ISO_H = -3 * Math.PI / 4;   // "up the screen" in the isometric view: W walks this way

// ---- what each kind of building is like inside -------------------------------------------------
export const INTERIOR_KINDS = {
  house: { label: 'HOUSE', maxL: 240, maxD: 200 },
  apartment: { label: 'APARTMENT', maxL: 220, maxD: 180 },
  cabin: { label: 'CABIN', maxL: 90, maxD: 90 },
  motel: { label: 'MOTEL ROOM', maxL: 90, maxD: 80 },
  office: { label: 'OFFICE', maxL: 460, maxD: 340 },
  store: { label: 'STORE', maxL: 360, maxD: 280, shop: true },
  mart: { label: 'GAS STATION SHOP', maxL: 200, maxD: 140, shop: true },
  boutique: { label: 'SHOP', maxL: 240, maxD: 200 },
  showroom: { label: 'CAR SHOWROOM', maxL: 320, maxD: 220 },
  diner: { label: 'DINER', maxL: 200, maxD: 120, shop: true },
  bank: { label: 'BANK', maxL: 320, maxD: 240 },
  warehouse: { label: 'WAREHOUSE', maxL: 560, maxD: 360 },
  factory: { label: 'FACTORY', maxL: 560, maxD: 360 },
  barn: { label: 'BARN', maxL: 300, maxD: 220 },
  greenhouse: { label: 'GREENHOUSE', maxL: 160, maxD: 60 },
  garage: { label: 'GARAGE', maxL: 80, maxD: 70 },
  shed: { label: 'SHED', maxL: 60, maxD: 50 },
  church: { label: 'CHURCH', maxL: 220, maxD: 360 },
  civic: { label: 'CITY HALL', maxL: 420, maxD: 300 }
};

const FURN_K = .56, FS = .7;   // (and their footprints were laid out large: × FS in place/placeFree is life size)
const scaleParts = parts => parts.map(p => [p[0] * FS, p[1] * FS, p[2] * FS, p[3] * FS, ...p.slice(4)]);   // furniture heights below are in the old tall units: × FURN_K is life size
const STAFF = new Set(['clerk', 'teller', 'cook', 'receptionist', 'priest']);
function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const overlap = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
const inside = (R, x, y) => x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h;

// colours
const WALLS = {
  house: ['#e9e1d0', '#dfe6e0', '#efe4cf', '#e4dccf', '#dcd8e6', '#f0e8d8'],
  office: ['#e6e8e6', '#dde3e6', '#ecebe4'],
  shop: ['#f0efe8', '#e8ece8', '#efe9df'],
  work: ['#b9bcb6', '#c4c2b8', '#a9b0ad'],
  barn: ['#9a6a48', '#8a5c3e'],
  church: ['#e8e2d2', '#ece6d8']
};
const FLOORS = {
  wood: ['#9b7450', '#8a6646', '#a8835c', '#7e5c3e'], tile: ['#d9d5ca', '#cfd6d4', '#e0dccf'], carpet: ['#8d8aa0', '#7f8f86', '#a08f7e', '#6f7f95'],
  bath: ['#c9dade', '#d8e2dc'], office: ['#6f7a86', '#7d8479', '#5f6c78'], vinyl: ['#dcd8cc', '#d4d6d0'], concrete: ['#8e908b', '#86887f'],
  stone: ['#b8b2a4'], dirt: ['#8f7a52'], check: ['#e9e6de']
};
const pick = (r, a) => a[Math.floor(r() * a.length)];
const WOOD = ['#7b5532', '#8b6340', '#6a4a2e', '#a07a50'], FABRIC = ['#5b6f8a', '#8a4a44', '#4f7a5a', '#7a6a8a', '#b08a4a', '#556065', '#9a5f3a'];
const SHIRTS = ['#c94a3f', '#3f6fa8', '#4f8a5a', '#d9a441', '#7b4f9a', '#e8e4da', '#2f3a44', '#c96f3a', '#5a9aa8'];
const SKIN = ['#c99a76', '#8d5f3f', '#e7c28a', '#6b4430', '#b47e5a'], HAIR = ['#29231f', '#5a3b26', '#b08a4a', '#1a1a1a', '#7a6a5a', '#c9c2b2'];

// ---- the builder --------------------------------------------------------------------------------
function builder(L, D, r) {
  const B = { L, D, r, rooms: [], walls: [], items: [], zones: [], people: [], lights: [], windows: [], till: null };
  // a wall along a line (axis-aligned), cut by the gaps [a0,a1] along it
  B.wall = (x0, y0, x1, y1, side, gaps = []) => {
    const T = IN.T, h = y0 === y1, a = h ? Math.min(x0, x1) : Math.min(y0, y1), b = h ? Math.max(x0, x1) : Math.max(y0, y1);
    const cuts = gaps.slice().sort((p, q) => p[0] - q[0]); let u = a - (side !== 'in' ? T / 2 : 0); const end = b + (side !== 'in' ? T / 2 : 0);
    const seg = (s, e) => { if (e - s < .5) return; B.walls.push(h ? { x: s, y: y0 - T / 2, w: e - s, h: T, side } : { x: x0 - T / 2, y: s, w: T, h: e - s, side }); };
    for (const [g0, g1] of cuts) { seg(u, g0); u = g1; }
    seg(u, end);
  };
  // a doorway: keep the floor clear for a little way either side of it
  B.doorPts = [];
  B.door = (x, y, vert, w = IN.DOOR) => { B.doorPts.push({ x, y, vert: !!vert, w, hinge: r() < .5 ? -1 : 1, swing: r() < .5 ? -1 : 1 }); B.zones.push(vert ? { x: x - 20, y: y - w / 2 - 2, w: 40, h: w + 4 } : { x: x - w / 2 - 2, y: y - 20, w: w + 4, h: 40 }); };
  B.add = (x, y, w, h, z0, z1, c, o = {}) => { const it = { x, y, w, h, z0, z1, c, solid: o.solid !== false, ...o }; B.items.push(it); return it; };
  B.free = (rc, pad = 2) => { for (const z of B.zones) if (overlap(rc, z)) return false; for (const it of B.items) if (it.solid && overlap(rc, it, pad)) return false; for (const w of B.walls) if (overlap(rc, w, -.3)) return false; return true; };
  B.person = (x, y, a, role, o = {}) => {
    const R = B.rooms.find(q => inside(q, x, y));
    const p = { x, y, a, role, shirt: o.shirt || pick(r, SHIRTS), pants: o.pants || pick(r, ['#27333d', '#3a3f48', '#4a4038', '#202c35', '#5a6470']), skin: pick(r, SKIN), hair: pick(r, HAIR), sit: !!o.sit };
    B.people.push(p);
    if (R && !STAFF.has(role) && !roomOK(B, R)) B.people.pop();   // nobody stands where they'd shut a room off (staff have their places)
  };
  return B;
}
// The usable floor of a room (inside its walls), and a frame against one of its walls: side 0 the
// wall at its top (smaller y), 1 the bottom, 2 the left, 3 the right; a runs along the wall, d away
// from it into the room.
const innerOf = R => ({ x: R.x + IN.T / 2, y: R.y + IN.T / 2, w: R.w - IN.T, h: R.h - IN.T });
function frame(R, side, aS) {
  const I = innerOf(R);
  return (a0, a1, d0, d1) => side === 0 ? { x: I.x + aS + a0, y: I.y + d0, w: a1 - a0, h: d1 - d0 }
    : side === 1 ? { x: I.x + aS + a0, y: I.y + I.h - d1, w: a1 - a0, h: d1 - d0 }
    : side === 2 ? { x: I.x + d0, y: I.y + aS + a0, w: d1 - d0, h: a1 - a0 }
    : { x: I.x + I.w - d1, y: I.y + aS + a0, w: d1 - d0, h: a1 - a0 };
}
const sideAng = s => [Math.PI / 2, -Math.PI / 2, 0, Math.PI][s];   // which way something against that wall faces
// Put a piece of furniture (w along the wall, d deep) against a wall of R, clear of doors and the
// rest; parts are [a0,a1,d0,d1,z0,z1,colour,opts] in its own frame. Returns where it went.
// the extent of a recipe's parts in its own frame (chairs round a table reach past the table)
function extent(parts) { let a0 = 0, a1 = 0, d0 = 0, d1 = 0; for (const p of parts) { if (p[7] && p[7].solid === false) continue; a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[1]); d0 = Math.min(d0, p[2]); d1 = Math.max(d1, p[3]); } return [a0, a1, d0, d1]; }
// Does a room still work with what's in it: its doors joined, and most of its floor reachable?
function roomOK(B, R) {
  const I = innerOf(R), S = 4, nx = Math.max(1, Math.floor(I.w / S)), ny = Math.max(1, Math.floor(I.h / S)), rad = IN.R + 2;
  const near = B.items.filter(it => it.solid && overlap(it, R, 8)).concat(B.walls.filter(w => overlap(w, R, 8)), B.people.map(p => ({ x: p.x - 4.5, y: p.y - 4.5, w: 9, h: 9 })).filter(p => overlap(p, R, 8)));
  const free = new Uint8Array(nx * ny).fill(1);
  for (const s of near) {   // stamp each obstacle (grown by a person's radius) onto the grid
    const i0 = Math.max(0, Math.floor((s.x - rad - I.x) / S - .5)), i1 = Math.min(nx - 1, Math.ceil((s.x + s.w + rad - I.x) / S - .5));
    const j0 = Math.max(0, Math.floor((s.y - rad - I.y) / S - .5)), j1 = Math.min(ny - 1, Math.ceil((s.y + s.h + rad - I.y) / S - .5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i; if (!free[k]) continue;
      const x = I.x + (i + .5) * S, y = I.y + (j + .5) * S, cx = Math.max(s.x, Math.min(x, s.x + s.w)), cy = Math.max(s.y, Math.min(y, s.y + s.h));
      if ((cx - x) ** 2 + (cy - y) ** 2 < rad * rad) free[k] = 0;
    }
  }
  const cellOf = p => { let best = -1, bd = 1e9; const ci = Math.floor((Math.max(I.x, Math.min(I.x + I.w - .1, p.x)) - I.x) / S), cj = Math.floor((Math.max(I.y, Math.min(I.y + I.h - .1, p.y)) - I.y) / S);
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= nx || j >= ny || !free[j * nx + i]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = j * nx + i; } } return best; };
  const pts = B.doorPts.concat(B.exits ? B.exits.map(e => ({ x: e.x, y: e.y })) : [{ x: B.exitX, y: B.D }]).filter(p => p.x > R.x - 2 && p.x < R.x + R.w + 2 && p.y > R.y - 2 && p.y < R.y + R.h + 2);
  if (B.till) pts.push(B.till);
  const seeds = pts.map(cellOf); if (seeds.some(c => c < 0)) return false;
  let total = 0; for (const f of free) total += f;
  if (!seeds.length) return true;
  const seen = new Uint8Array(nx * ny), q = [seeds[0]]; seen[seeds[0]] = 1; let n = 1;
  while (q.length) { const c = q.pop(), i = c % nx, j = (c / nx) | 0; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const k = b * nx + a; if (seen[k] || !free[k]) continue; seen[k] = 1; n++; q.push(k); } }
  return seeds.every(c => seen[c]) && n >= total * .72;
}
function commit(B, R, F, parts) {
  const n0 = B.items.length;
  for (const [a0, a1, d0, d1, z0, z1, c, o] of parts) B.add(...Object.values(F(a0, a1, d0, d1)), z0, z1, c, o || {});
  if (roomOK(B, R)) return true;
  B.items.length = n0; return false;
}
function place(B, R, w, d, parts, sides = [0, 1, 2, 3], tries = 10) {
  parts = scaleParts(parts); w *= FS; d *= FS;
  const I = innerOf(R), r = B.r, [e0, e1, , f1] = extent(parts);
  const order = sides.slice().sort(() => r() - .5);
  for (const s of order) {
    const len = s < 2 ? I.w : I.h; if (len < w + 4) continue;
    for (let k = 0; k < tries; k++) {
      const aS = 2 + r() * (len - w - 4), F = frame(R, s, aS), box = F(0, w, 0, d), ext = F(Math.min(0, e0), Math.max(w, e1), 0, Math.max(d, f1));
      if (aS + Math.min(0, e0) < 0 || aS + Math.max(w, e1) > len || !B.free(ext)) continue;
      if (!commit(B, R, F, parts)) continue;
      return { box, side: s, F, a: sideAng(s) };
    }
  }
  return null;
}
// a piece standing free in the room, turned one of four ways
function placeFree(B, R, w, d, parts, margin = 14, tries = 14) {
  parts = scaleParts(parts); w *= FS; d *= FS;
  const I = innerOf(R), r = B.r, [e0, e1, f0, f1] = extent(parts);
  for (let k = 0; k < tries; k++) {
    const s = Math.floor(r() * 4), along = s < 2, ww = along ? w : d, hh = along ? d : w;
    if (I.w - 2 * margin < ww || I.h - 2 * margin < hh) continue;
    const x = I.x + margin + r() * (I.w - 2 * margin - ww), y = I.y + margin + r() * (I.h - 2 * margin - hh), box = { x, y, w: ww, h: hh };
    const F = (a0, a1, d0, d1) => s === 0 ? { x: x + a0, y: y + d0, w: a1 - a0, h: d1 - d0 } : s === 1 ? { x: x + a0, y: y + hh - d1, w: a1 - a0, h: d1 - d0 } : s === 2 ? { x: x + d0, y: y + a0, w: d1 - d0, h: a1 - a0 } : { x: x + ww - d1, y: y + a0, w: d1 - d0, h: a1 - a0 };
    if (!B.free(F(e0, e1, f0, f1), 6)) continue;
    if (!commit(B, R, F, parts)) continue;
    return { box, side: s, F };
  }
  return null;
}

// ---- furniture ------------------------------------------------------------------------------------
const FURN = {
  bed: (r, w = 26) => { const bl = pick(r, FABRIC), d = 34; return [[0, w, 0, 3, 0, 16, pick(r, WOOD)], [0, w, 3, d, 0, 6, pick(r, WOOD)], [1, w - 1, 3, d - 1, 6, 9, '#efece4'], [1, w - 1, 15, d - 1, 6, 9.8, bl], ...(w > 20 ? [[2.5, w / 2 - 1, 4, 11, 9, 11.5, '#f6f4ee'], [w / 2 + 1, w - 2.5, 4, 11, 9, 11.5, '#f6f4ee']] : [[3, w - 3, 4, 11, 9, 11.5, '#f6f4ee']])]; },
  night: r => [[0, 8, 0, 8, 0, 9, pick(r, WOOD)], [2, 6, 2, 6, 9, 13, '#e8d9a8', { solid: false, glow: '#ffe7b0' }]],
  wardrobe: r => { const c = pick(r, WOOD); return [[0, 22, 0, 11, 0, 36, c]]; },
  sofa: r => { const c = pick(r, FABRIC), k = shade(c, 1.12); return [[0, 36, 0, 16, 0, 5, c], [0, 36, 0, 5, 0, 15, c], [0, 4, 0, 16, 0, 11, c], [32, 36, 0, 16, 0, 11, c], [4.3, 17.8, 5, 15.5, 5, 7.6, k, { solid: false }], [18.2, 31.7, 5, 15.5, 5, 7.6, k, { solid: false }], [6, 11, 5.5, 7, 7.6, 12, pick(r, FABRIC), { solid: false }]]; },
  armchair: r => { const c = pick(r, FABRIC); return [[0, 15, 0, 15, 0, 5, c], [0, 15, 0, 4, 0, 14, c], [0, 3, 0, 15, 0, 10, c], [12, 15, 0, 15, 0, 10, c], [3.2, 11.8, 4, 14.5, 5, 7.4, shade(c, 1.12), { solid: false }]]; },
  tv: r => [[0, 30, 0, 8, 0, 8, pick(r, WOOD)], [4, 26, 2, 4, 8, 22, '#15181b', { glow: '#3a5a78' }]],
  shelf: r => { const c = pick(r, WOOD), p = [[0, 24, 0, 1, 0, 34, shade(c, .8)], [0, 1.2, 0, 6, 0, 34, c], [22.8, 24, 0, 6, 0, 34, c], [0, 24, 0, 6, 33, 34.5, c]];
    for (const z of [0, 8.5, 17, 25.5]) { p.push([1.2, 22.8, 0, 6, z, z + 1, c]); for (let u = 1.6; u < 22.2;) { const w = .9 + r() * 1.3; if (r() < .85) p.push([u, Math.min(22.4, u + w), 1, 5.2, z + 1, z + 4.8 + r() * 2.2, pick(r, ['#8a2f2a', '#2f4f7a', '#3f6a3a', '#c9a23f', '#5a3b6a', '#d8d2c2', '#1d1f22', '#a8542a']), { solid: false }]); u += w + .15; } }
    return p; },
  plant: () => [[0, 6, 0, 6, 0, 5.5, '#8a5a3a', { shape: 'pot' }], [-1.5, 7.5, -1.5, 7.5, 5, 16, '#3f7a42', { shape: 'leaf', solid: false }]],
  art: (r, w, kind = 'picture') => { const fr = kind === 'mirror' ? '#c0c4c6' : kind === 'board' ? '#9aa0a5' : pick(r, ['#2a2016', '#c9a23f', '#1d1f22', '#e8e4da', '#6a4a2e']), z0 = kind === 'board' ? 12 : 14, z1 = kind === 'board' ? 25 : 14 + w * (.55 + r() * .3);
    const face = kind === 'mirror' ? '#bcd6e0' : kind === 'board' ? '#f2f2ee' : pick(r, ['#c96f3a', '#3f6fa8', '#d9a441', '#4f8a5a', '#a8546a', '#e0d0b0', '#5a9aa8', '#7b4f9a']), o = { solid: false, onWall: true };
    const p = [[0, w, 0, .7, z0, Math.min(27, z1), fr, o], [1, w - 1, .7, .9, z0 + 1, Math.min(26, z1) - 1, face, o]];
    if (kind === 'picture') { p.push([w * .2, w * .55, .9, 1, z0 + 2, z0 + 2 + (z1 - z0) * .45, shade(face, .7), o], [w * .5, w * .8, .9, 1, z0 + (z1 - z0) * .4, Math.min(26, z1) - 2, shade(face, 1.25), o]); }
    if (kind === 'board') for (let k = 0; k < 4; k++) { const a = 2 + r() * (w - 10); p.push([a, a + 3 + r() * 6, .9, 1, 15 + k * 2.2, 15.5 + k * 2.2, pick(r, ['#2f4f7a', '#c94a3f', '#3f6a3a']), o]); }
    return p; },
  counter: (r, n = 60) => { const c = pick(r, ['#e8e4da', '#3a3f44', '#5f4c3a', '#dfe4e6']), t = pick(r, ['#2f3236', '#d8d2c2', '#9a9a94']), s = n * .35, p = [[0, n, 0, 12, 0, 14, c], [0, n, 0, 12.5, 14, 15.5, t], [s, s + 10, 3, 10, 15.5, 15.8, '#9fb0b8', { solid: false }], [s + 4.4, s + 5.6, 1.5, 3, 15.5, 20, '#c0c4c6', { solid: false }], [0, n, 0, 6, 15, 22, c, { solid: false, onWall: true }]];
    for (let u = 0; u + 10 <= n; u += 10) p.push([u + 4.6, u + 5.4, 12, 12.3, 1, 13, shade(c, .78), { solid: false }], [u + 4.6, u + 5.4, 6, 6.3, 16, 21, shade(c, .78), { solid: false, onWall: true }]);
    return p; },
  stove: () => [[0, 14, 0, 12, 0, 15.5, '#e8e8e4'], [1, 13, 1, 11, 15.5, 16, '#1d1f22'], [2.5, 5.5, 2.5, 5.5, 16, 16.3, '#4a4d50', { solid: false, shape: 'pot' }], [8.5, 11.5, 2.5, 5.5, 16, 16.3, '#4a4d50', { solid: false, shape: 'pot' }], [2.5, 5.5, 7, 10, 16, 16.3, '#4a4d50', { solid: false, shape: 'pot' }], [8.5, 11.5, 7, 10, 16, 16.3, '#4a4d50', { solid: false, shape: 'pot' }], [1.5, 12.5, 11.8, 12.2, 3, 11, '#2a2d30', { solid: false }]],
  fridge: () => [[0, 14, 0, 13, 0, 36, '#eef0ee'], [0, 14, 12.8, 13.1, 23.6, 24.2, '#b8bcbc', { solid: false }], [11, 12, 13, 13.8, 25, 33, '#9aa0a5', { solid: false }], [11, 12, 13, 13.8, 14, 22, '#9aa0a5', { solid: false }]],
  table: (r, w = 24, d = 16) => { const c = pick(r, WOOD), ch = pick(r, WOOD), p = [[0, w, 0, d, 11, 13, c]];
    for (const [a, b] of [[1, 1], [w - 2.5, 1], [1, d - 2.5], [w - 2.5, d - 2.5]]) p.push([a, a + 1.5, b, b + 1.5, 0, 11, shade(c, .85)]);
    for (const a of [w * .2, w * .8 - 7]) { p.push([a, a + 7, -9, -2, 6, 7.5, ch], [a, a + 7, -9, -7.8, 7.5, 16, ch], [a + .5, a + 1.5, -8.5, -7.5, 0, 6, ch], [a + 5.5, a + 6.5, -3.5, -2.5, 0, 6, ch]);
      p.push([a, a + 7, d + 2, d + 9, 6, 7.5, ch], [a, a + 7, d + 7.8, d + 9, 7.5, 16, ch], [a + .5, a + 1.5, d + 2.5, d + 3.5, 0, 6, ch], [a + 5.5, a + 6.5, d + 7.5, d + 8.5, 0, 6, ch]); }
    return p; },
  tub: () => [[0, 30, 0, 14, 0, 10, '#f4f4f0'], [2, 28, 2, 12, 9.5, 10.2, '#b8d4dc', { solid: false }]],
  toilet: () => [[0, 8, 0, 4, 0, 14, '#f4f4f0'], [1, 7, 4, 12, 0, 7, '#f4f4f0']],
  basin: () => [[0, 11, 0, 8, 0, 15, '#f4f4f0']],
  rug: (r, w, d) => [[0, w, 0, d, 0, .3, pick(r, ['#8a4a44', '#4a5f7a', '#7a6a4a', '#5a7a6a', '#a8946a']), { solid: false, flat: true }]],
  desk: (r, w = 26) => { const c = pick(r, ['#d8d2c2', '#8b6340', '#e8e8e4', '#5f6266']); return [[0, w, 0, 13, 11.5, 13, c], [0, 1.6, 0, 13, 0, 11.5, shade(c, .85)], [w - 1.6, w, 0, 13, 0, 11.5, shade(c, .85)], [1.6, w - 1.6, 0, 1, 4, 11.5, shade(c, .9)],
    [w / 2 - 1, w / 2 + 1, 2, 3.5, 13, 15, '#2a2d30', { solid: false }], [w / 2 - 6, w / 2 + 6, 2, 3, 15, 22.5, '#1d2024', { solid: false }], [w / 2 - 5.3, w / 2 + 5.3, 3, 3.2, 15.7, 21.8, '#3a5a78', { glow: '#7ab0d8', solid: false }],
    [w / 2 - 5, w / 2 + 5, 6, 9, 13, 13.6, '#2a2d30', { solid: false }], [w / 2 + 6.5, w / 2 + 8, 6.5, 8.5, 13, 13.6, '#2a2d30', { solid: false }],
    [w / 2 - 4.5, w / 2 + 4.5, 17, 24, 6, 8, '#2f3236'], [w / 2 - 4.5, w / 2 + 4.5, 22.5, 24, 8, 17, '#2f3236'], [w / 2 - .6, w / 2 + .6, 19.9, 21.1, 0, 6, '#5f6266', { shape: 'pot' }]]; },
  filing: () => [[0, 10, 0, 9, 0, 22, '#8f969a']],
  cooler: () => [[0, 7, 0, 7, 0, 16, '#e8eef0'], [1, 6, 1, 6, 16, 23, '#9cc8e0']],
  printer: () => [[0, 14, 0, 11, 0, 10, '#9ea4a8'], [1, 13, 1, 10, 10, 14, '#d8dcde']],
  rack: (r, n) => { const cols = ['#c9a46a', '#a8794a', '#6a8a9a', '#b8b0a0', '#8a5a4a']; const p = [[0, n, 0, 14, 0, 2, '#d86a2a']]; for (const z of [2, 18, 34]) for (let u = 1; u + 11 < n; u += 13) if (r() < .85) p.push([u, u + 11, 1.5, 12.5, z, z + 11, pick(r, cols)]); p.push([0, 2, 0, 14, 0, 46, '#2f5a8a'], [n - 2, n, 0, 14, 0, 46, '#2f5a8a'], [0, n, 0, 14, 45, 46.5, '#d86a2a']); return p; },
  crate: r => [[0, 12, 0, 12, 0, 1.5, '#a8885a'], [.5, 11.5, .5, 11.5, 1.5, 12, pick(r, ['#c9a46a', '#a8794a', '#b8a888'])]],
  forklift: () => [[0, 12, 0, 20, 1, 13, '#e0b230'], [1, 11, 2, 9, 13, 22, '#2a2d30', { solid: false }], [0, 12, -10, 0, 0, 2, '#3a3d40'], [1, 11, -1, 1, 0, 26, '#3a3d40']],
  machine: r => { const c = pick(r, ['#7d8a8f', '#6a7a6a', '#8a8070']); return [[0, 30, 0, 20, 0, 22, c], [3, 14, 19, 20.5, 10, 18, '#2a5a3a', { glow: '#6ad08a' }], [20, 28, 4, 16, 22, 30, shade(c, .85)]]; },
  conveyor: (r, n) => [[0, n, 0, 10, 0, 10, '#4a4d50'], [0, n, 1, 9, 10, 11, '#2a2c2e']],
  shelfUnit: (r, n) => { const p = [[0, n, 0, 10, 0, 2, '#8a8f94']]; for (const z of [2, 10, 18]) for (let u = 0; u + 4 < n; u += 5) p.push([u + .3, u + 4.7, .5, 9.5, z, z + 6 + r() * 1.5, pick(r, ['#c94a3f', '#3f6fa8', '#e0b230', '#4f8a5a', '#e8e4da', '#d86a2a', '#7b4f9a', '#5a9aa8'])]); p.push([0, n, 0, 10, 26, 27, '#8a8f94'], [0, n, 4.5, 5.5, 0, 26, '#9aa0a5']); return p; },
  fridgeCase: (r, n) => [[0, n, 0, 12, 0, 32, '#dfe4e6'], [1, n - 1, 11, 12.4, 3, 29, '#bfe0f0', { glow: '#d8f2ff' }]],
  till: () => [[0, 50, 0, 12, 0, 19, '#5f4c3a'], [0, 50, 0, 12.5, 19, 20.5, '#2f3236'], [8, 16, 3, 9, 20.5, 25, '#2a2d30', { solid: false }]],
  clothes: r => { const c = '#9aa0a5', p = [[0, 30, 4, 6, 0, 26, c, { solid: true }]]; for (let u = 1; u < 29; u += 3) p.push([u, u + 2.4, 0, 10, 8, 24, pick(r, FABRIC), { solid: false }]); return p; },
  display: r => [[0, 22, 0, 14, 0, 11, '#e8e4da'], [2, 8, 2, 7, 11, 14, pick(r, FABRIC), { solid: false }], [12, 19, 6, 12, 11, 13, pick(r, FABRIC), { solid: false }]],
  car: r => { const c = pick(r, ['#c94a3f', '#2f5a8a', '#e8e4da', '#1d2024', '#d9a441', '#4f8a5a', '#9aa0a5']); return [[0, 18, 0, 42, 2, 11, c], [1.5, 16.5, 12, 30, 11, 16.5, '#3a4a58'], [1, 17, 1, 3, 3, 6, '#f0e8c0', { solid: false, glow: '#fff4d0' }]]; },
  booth: r => { const c = pick(r, ['#b8322a', '#2a6a8a', '#c9a23f']); return [[0, 26, 0, 6, 0, 15, c], [0, 26, 6, 9, 0, 7, c], [2, 24, 10, 20, 11, 13, '#e8e4da'], [12, 14, 13, 17, 0, 11, '#9aa0a5'], [0, 26, 21, 24, 0, 7, c], [0, 26, 24, 30, 0, 15, c]]; },
  stool: () => [[1.5, 3.5, 1.5, 3.5, 0, 10, '#c0c4c6', { shape: 'pot' }], [-.5, 5.5, -.5, 5.5, 10, 12, '#b8322a', { shape: 'pot' }]],
  grill: () => [[0, 30, 0, 12, 0, 15, '#9aa0a5'], [1, 29, 1, 11, 15, 15.6, '#1d1f22']],
  pew: (r, n) => { const c = pick(r, WOOD); return [[0, n, 0, 6, 0, 7, c], [0, n, 0, 1.5, 0, 14, c]]; },
  altar: () => [[0, 40, 0, 14, 0, 3, '#8a2a2a', { solid: false, flat: true }], [8, 32, 3, 11, 3, 15, '#f2efe6'], [10, 11.5, 5, 6.5, 15, 19, '#f4e8c0', { glow: '#ffe2a0', solid: false }], [28.5, 30, 5, 6.5, 15, 19, '#f4e8c0', { glow: '#ffe2a0', solid: false }]],
  lectern: () => [[0, 8, 0, 7, 0, 16, '#6a4a2e']],
  column: () => [[0, 8, 0, 8, 0, IN.H, '#d8d2c2']],
  bale: () => [[0, 16, 0, 10, 0, 10, '#d8b85a']],
  tractor: () => [[0, 16, 0, 30, 3, 14, '#3f7a42'], [2, 14, 2, 12, 14, 26, '#2f3236', { solid: false }], [-2, 0, 2, 12, 0, 10, '#1d1f22'], [16, 18, 2, 12, 0, 10, '#1d1f22']],
  stall: n => [[0, n, 0, 2, 0, 12, '#7a5236']],
  planter: (r, n) => { const p = [[0, n, 0, 12, 0, 10, '#8a8f94']]; for (let u = 1; u + 5 < n; u += 6) p.push([u, u + 5, 1, 11, 10, 14 + r() * 5, pick(r, ['#3f7a42', '#4f8a3a', '#5a9a4a', '#c94a6a'])]); return p; },
  bench: (r, n = 40) => [[0, n, 0, 14, 0, 10, '#7b5532'], [0, n, 0, 14, 10, 11, '#4a4d50']],
  tools: () => [[0, 30, 0, 3, 12, 30, '#a8885a', { solid: false }], [3, 6, 1, 3, 18, 26, '#c94a3f', { solid: false }], [10, 12, 1, 3, 16, 27, '#3a3d40', { solid: false }]],
  vault: () => [[0, 32, 0, 6, 0, 28, '#9aa0a5'], [6, 26, 6, 7, 4, 24, '#c0c4c6']],
  posts: n => { const p = []; for (let u = 0; u <= n; u += n / 3) p.push([u, u + 2, 0, 2, 0, 10, '#c9a23f', { solid: false }]); return p; }
};
function shade(c, k) { const n = parseInt(c.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0'); }

// ---- rooms: split a rect into rooms, with a door in every split -----------------------------------
function bsp(B, R0, min, target, maxDepth = 5) {
  const r = B.r, rooms = [], splits = [];
  (function go(R, depth) {
    const canV = R.w >= 2 * min, canH = R.h >= 2 * min;
    if ((!canV && !canH) || depth >= maxDepth || (R.w * R.h < target * 1.6 && r() < .55) || R.w * R.h < target) { rooms.push(R); return; }
    const vert = canV && (!canH || R.w > R.h * 1.15 || (R.w * 1.15 >= R.h && r() < .5));
    const len = vert ? R.w : R.h;
    let p = Math.round(min + r() * (len - 2 * min));
    if (vert && Math.abs(R.x + p - B.exitX) < IN.EXIT / 2 + IN.T + 8) {   // never a wall down onto the front door
      const alt = [R.x + min, R.x + len - min].map(c => c - R.x).filter(q => Math.abs(R.x + q - B.exitX) >= IN.EXIT / 2 + IN.T + 8);
      const lo = B.exitX - R.x - (IN.EXIT / 2 + IN.T + 8), hi = B.exitX - R.x + (IN.EXIT / 2 + IN.T + 8);
      const cand = [Math.round(lo), Math.round(hi)].filter(q => q >= min && q <= len - min).concat(alt);
      if (!cand.length) { rooms.push(R); return; }
      p = cand[Math.floor(r() * cand.length)];
    }
    if (vert) { const c = R.x + p; splits.push({ vert, c, a0: R.y, a1: R.y + R.h }); go({ x: R.x, y: R.y, w: p, h: R.h }, depth + 1); go({ x: c, y: R.y, w: R.w - p, h: R.h }, depth + 1); }
    else { const c = R.y + p; splits.push({ vert, c, a0: R.x, a1: R.x + R.w }); go({ x: R.x, y: R.y, w: R.w, h: p }, depth + 1); go({ x: R.x, y: c, w: R.w, h: R.h - p }, depth + 1); }
  })(R0, 0);
  // one door in each split, clear of the walls that meet it
  for (const S of splits) {
    const blocked = [];
    for (const S2 of splits) if (S2.vert !== S.vert && (Math.abs(S2.a0 - S.c) < .5 || Math.abs(S2.a1 - S.c) < .5) && S2.c > S.a0 && S2.c < S.a1) blocked.push(S2.c);
    const hw = IN.DOOR / 2 + IN.T, ok = [];
    for (let t = S.a0 + hw; t <= S.a1 - hw; t += 2) if (blocked.every(b => Math.abs(b - t) > hw + 1)) ok.push(t);
    const t = ok.length ? ok[Math.floor(r() * ok.length)] : (S.a0 + S.a1) / 2;
    S.door = t;
    if (S.vert) { B.wall(S.c, S.a0, S.c, S.a1, 'in', [[t - IN.DOOR / 2, t + IN.DOOR / 2]]); B.door(S.c, t, true); }
    else { B.wall(S.a0, S.c, S.a1, S.c, 'in', [[t - IN.DOOR / 2, t + IN.DOOR / 2]]); B.door(t, S.c, false); }
  }
  return rooms;
}
const roomAt = (rooms, x, y) => rooms.find(R => inside(R, x, y));

// ---- programs: one per kind of building ------------------------------------------------------------
function homeRooms(B, R0, kind) {
  const r = B.r, rooms = bsp(B, R0, 44, kind === 'apartment' ? 2600 : 2900);
  const entry = roomAt(rooms, B.exitX, B.D - 6) || rooms[0];
  const rest = rooms.filter(R => R !== entry).sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = new Map();
  if (!rest.length) kinds.set(entry, 'studio');
  else {
    kinds.set(entry, entry.w * entry.h < 1700 && rest.length >= 3 ? 'hall' : 'living');
    const want = kinds.get(entry) === 'hall' ? ['living', 'kitchen', 'bedroom', 'bath'] : ['kitchen', 'bedroom', 'bath'];
    const smallest = rest.length >= 3 ? rest[rest.length - 1] : null;
    if (smallest) kinds.set(smallest, 'bath');
    for (const R of rest) { if (kinds.has(R)) continue; const k = want.find(w => w !== 'bath' && ![...kinds.values()].includes(w)) || 'bedroom'; kinds.set(R, k); }
  }
  const floorOf = { living: pick(r, FLOORS.wood), hall: pick(r, FLOORS.wood), kitchen: pick(r, FLOORS.tile), bedroom: pick(r, FLOORS.carpet), bath: pick(r, FLOORS.bath), studio: pick(r, FLOORS.wood) };
  for (const R of rooms) { const k = kinds.get(R); B.rooms.push({ ...R, kind: k, floor: floorOf[k], pattern: k === 'kitchen' || k === 'bath' ? 'tile' : k === 'bedroom' ? 'carpet' : 'plank' }); }
  for (const R of B.rooms) furnishHome(B, R);
  // someone at home, sometimes
  if (r() < .55) { const R = pick(r, B.rooms); const I = innerOf(R); for (let k = 0; k < 8; k++) { const x = I.x + 8 + r() * (I.w - 16), y = I.y + 8 + r() * (I.h - 16); if (B.free({ x: x - 4, y: y - 4, w: 8, h: 8 }, 2)) { B.person(x, y, r() * 6.28, 'resident'); break; } } }
}
// pictures (a mirror, a whiteboard) on the walls the camera sees: a room's top and left walls
function decorate(B, R, n = 1, kind = 'picture') {
  const r = B.r;
  for (let i = 0; i < n; i++) {
    const w = kind === 'board' ? 30 : kind === 'mirror' ? 10 : 10 + Math.round(r() * 12), I = innerOf(R);
    for (let k = 0; k < 8; k++) {
      const s = r() < .5 ? 0 : 2, len = s === 0 ? I.w : I.h; if (len < w + 8) continue;
      const aS = 4 + r() * (len - w - 8), F = frame(R, s, aS), strip = F(-2, w + 2, 0, 9);
      if (B.items.some(it => it.z1 > 13 && overlap(it, strip)) || B.zones.some(z => overlap(z, strip))) continue;
      for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.art(r, w, kind)) B.add(...Object.values(F(a0, a1, d0, d1)), z0, z1, c, o);
      break;
    }
  }
}
function furnishHome(B, R) {
  const r = B.r, I = innerOf(R), k = R.kind;
  B.lights.push({ x: R.x + R.w / 2, y: R.y + R.h / 2, r: Math.max(R.w, R.h) * .7 });
  if (k === 'living' || k === 'studio') {
    if (I.w > 50 && I.h > 50) B.add(I.x + I.w * .25, I.y + I.h * .3, I.w * .5, I.h * .4, 0, .3, pick(r, ['#8a4a44', '#4a5f7a', '#7a6a4a', '#5a7a6a', '#a8946a']), { solid: false, flat: true });
    const s = place(B, R, 36, 16, FURN.sofa(r));
    if (s) { const opp = [1, 0, 3, 2][s.side]; place(B, R, 30, 8, FURN.tv(r), [opp]) || place(B, R, 30, 8, FURN.tv(r)); }
    place(B, R, 15, 15, FURN.armchair(r));
    place(B, R, 24, 6, FURN.shelf(r));
    place(B, R, 6, 6, FURN.plant());
    decorate(B, R, 2);
    if (k === 'studio') { place(B, R, 26, 34, FURN.bed(r)); place(B, R, 60, 13, FURN.counter(r, 48)); place(B, R, 14, 13, FURN.fridge()); }
  } else if (k === 'kitchen') {
    const n = Math.min(70, (I.w > I.h ? I.w : I.h) - 30);
    place(B, R, n, 13, FURN.counter(r, n), I.w > I.h ? [0, 2, 3] : [2, 3, 0]);
    place(B, R, 14, 12, FURN.stove());
    place(B, R, 14, 13, FURN.fridge());
    if (I.w > 54 && I.h > 54) placeFree(B, R, 24, 16, FURN.table(r), 18);
  } else if (k === 'bedroom') {
    const bw = I.w > 46 && I.h > 50 ? 26 : 17, bed = place(B, R, bw, 34, FURN.bed(r, bw));
    if (bed) { const F = bed.F; for (const a of [-8, bw * FS + 1.5]) { const box = F(a, a + 6, 0, 6); if (B.free(box)) commit(B, R, (a0, a1, d0, d1) => F(a + a0 * FS, a + a1 * FS, d0 * FS, d1 * FS), FURN.night(r)); } }
    place(B, R, 22, 11, FURN.wardrobe(r));
    place(B, R, 6, 6, FURN.plant());
    decorate(B, R, 1);
  } else if (k === 'bath') {
    place(B, R, 30, 14, FURN.tub());
    place(B, R, 8, 12, FURN.toilet());
    place(B, R, 11, 8, FURN.basin());
    decorate(B, R, 1, 'mirror');
  } else if (k === 'hall') {
    place(B, R, 6, 6, FURN.plant());
    place(B, R, 24, 6, FURN.shelf(r));
  }
}
function officeProgram(B, R0, civic, feature = null) {
  const r = B.r, L = B.L, D = B.D;
  const strip = D >= 120 ? Math.min(74, Math.round(D * .32)) : 0;
  const open = { x: 0, y: strip, w: L, h: D - strip };
  B.rooms.push({ ...open, kind: 'open', floor: pick(r, FLOORS.office), pattern: 'carpet' });
  if (strip) {   // a row of rooms along the back: offices, a meeting room, the toilets
    let x = 0; const parts = [];
    while (x < L - 40) { let w = Math.round(56 + r() * 40); if (L - x - w < 50) w = L - x; parts.push([x, w]); x += w; }
    B.wall(0, strip, L, strip, 'in', parts.map(([x0, w]) => { const t = x0 + w / 2 + (r() - .5) * (w - 30); B.door(t, strip, false); return [t - IN.DOOR / 2, t + IN.DOOR / 2]; }));
    parts.forEach(([x0, w], i) => {
      if (i) B.wall(x0, 0, x0, strip, 'in');
      const k = i === parts.length - 1 && parts.length > 2 ? 'bath' : i === 0 && w > 70 ? 'meeting' : 'office';
      const R = { x: x0, y: 0, w, h: strip, kind: k, floor: k === 'bath' ? pick(r, FLOORS.bath) : pick(r, FLOORS.carpet), pattern: k === 'bath' ? 'tile' : 'carpet' };
      B.rooms.push(R); B.lights.push({ x: x0 + w / 2, y: strip / 2, r: w * .7 });
      if (k === 'meeting') { placeFree(B, R, Math.min(44, w - 34), 18, FURN.table(r, Math.min(44, w - 34), 18), 14); place(B, R, 6, 6, FURN.plant()); decorate(B, R, 1, 'board'); }
      else if (k === 'bath') { place(B, R, 8, 12, FURN.toilet(), [0]); place(B, R, 11, 8, FURN.basin()); }
      else { const d = place(B, R, 26, 13, FURN.desk(r), [0, 2, 3]); place(B, R, 10, 9, FURN.filing()); place(B, R, 24, 6, FURN.shelf(r)); if (d && r() < .7) { const c = d.F(13 * FS, 13 * FS, 20.5 * FS, 20.5 * FS); B.person(c.x, c.y, d.a + Math.PI, 'worker', { sit: true }); } }
    });
  }
  // reception by the door, desks in rows across the open floor
  const rec = { x: Math.max(8, Math.min(L - 60, B.exitX - 24)), y: D - 56, w: 48, h: 12 };
  if (civic || L > 140) { B.add(rec.x, rec.y, rec.w, rec.h, 0, 16, civic ? '#8b6340' : '#d8d2c2'); B.add(rec.x, rec.y, rec.w, rec.h + .5, 16, 17.5, '#2f3236'); B.person(rec.x + rec.w / 2, rec.y - 6, Math.PI / 2, 'receptionist', { shirt: '#e8e4da' }); }
  const gx = 34, gy = 32, x0 = 18, y0 = strip + 22, y1 = D - (L > 140 ? 70 : 36);
  for (let y = y0; y + 30 < y1; y += gy) for (let x = x0; x + 28 < L - 14; x += gx) {
    const box = { x, y, w: 26 * FS, h: 26 * FS };
    if (!B.free(box, 4) || r() < .12) continue;
    for (const [a0, a1, d0, d1, z0, z1, c, o] of scaleParts(FURN.desk(r))) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
    if (r() < .6) B.person(x + 13 * FS, y + 20.5 * FS, -Math.PI / 2, 'worker', { sit: true });
  }
  const O = B.rooms[0];
  for (const f of [FURN.plant(), FURN.plant(), FURN.cooler(), FURN.printer(), FURN.filing(), FURN.plant()]) place(B, O, f[0][1] - f[0][0], f[0][3] - f[0][2], f, [0, 2, 3]);
  decorate(B, O, 3);
  for (let x = 40; x < L - 20; x += 90) B.lights.push({ x, y: strip + (D - strip) / 2, r: 80 });
  if (feature === 'relay') installUtilityCloset(B);
  else if (feature === 'exchange') installUtilityCloset(B, true);   // (v22.5) the telephone exchange's carrier room
}
function installUtilityCloset(B, carrier = false) {
  // Use one of the small, enclosed private rooms along the back of the office.
  // The room already has walls and a doorway, so converting it creates a real
  // walk-in service closet without inventing a second interior layout.
  const rooms = B.rooms
    .filter(R => (R.kind === 'office' || R.kind === 'meeting') && R.w >= 42 && R.h >= 30)
    .sort((a, b) => a.w * a.h - b.w * b.h || a.x - b.x);
  let R = rooms[0] || null;
  if (R) {
    B.items = B.items.filter(it => !overlap(it, R));
    B.people = B.people.filter(p => !inside(R, p.x, p.y));
    R.kind = 'utility';
    R.floor = '#737d80';
    R.pattern = 'concrete';
  } else {
    // Smaller office shells may have no private rooms. Carve a compact closet
    // into a back corner of the open floor and give it a proper doorway.
    const O = B.rooms.find(q => q.kind === 'open');
    if (!O || O.w < 42 || O.h < 42) return null;
    R = { x: O.x + 5, y: O.y + 5, w: 32, h: 34, kind: 'utility', floor: '#737d80', pattern: 'concrete' };
    B.items = B.items.filter(it => !overlap(it, R));
    B.people = B.people.filter(p => !inside(R, p.x, p.y));
    const mid = R.x + R.w / 2;
    B.wall(R.x, R.y, R.x + R.w, R.y, 'in');
    B.wall(R.x, R.y, R.x, R.y + R.h, 'in');
    B.wall(R.x + R.w, R.y, R.x + R.w, R.y + R.h, 'in');
    B.wall(R.x, R.y + R.h, R.x + R.w, R.y + R.h, 'in',
      [[mid - IN.DOOR / 2, mid + IN.DOOR / 2]]);
    B.door(mid, R.y + R.h, false);
    B.rooms.push(R);
  }

  const cabW = Math.min(22, R.w - 14), cabH = 11;
  if (cabW < 14 || R.h < 28) return null;
  const cabX = R.x + (R.w - cabW) / 2, cabY = R.y + 4;
  if (carrier) {
    // (v22.5) a carrier rack: a tall open frame of patch panels with green link lights, the cut cable coming in through
    // the floor beside it in a yellow duct, and the splice tray's shelf at waist height
    B.add(cabX, cabY, cabW, cabH, 0, 42, '#2b2f36');
    for (let z = 6; z < 38; z += 6) B.add(cabX + 1.5, cabY + cabH - .7, cabW - 3, .7, z, z + 3.6, '#171a1f', { solid: false });
    for (let z = 8; z < 38; z += 12) B.add(cabX + 3, cabY + cabH - .4, cabW - 6, .4, z, z + .8, '#2f8a4c', { solid: false, glow: '#46e27a' });
    B.add(cabX + 2, cabY + cabH - .3, cabW - 4, 3.5, 14, 15.2, '#8d969c', { solid: false });   // the splice tray's shelf
    B.add(cabX - 4, cabY + 1, 3, 3, 0, 42, '#d8b43a', { solid: false });                       // the duct the cut cable comes up
    const interaction = { x: cabX + cabW / 2, y: cabY + cabH + 8 };
    B.lights.push({ x: interaction.x, y: interaction.y, r: 58 });
    B.utilityCloset = { x: R.x, y: R.y, w: R.w, h: R.h, cabinet: { x: cabX, y: cabY, w: cabW, h: cabH, z0: 0, z1: 42 }, interaction, carrier: true };
    return B.utilityCloset;
  }
  B.add(cabX, cabY, cabW, cabH, 0, 34, '#29383e');
  B.add(cabX + 1.5, cabY + cabH - .8, cabW - 3, .8, 8, 30, '#101c21', { solid: false });
  B.add(cabX + 4, cabY + cabH - .45, cabW - 8, .5, 23, 27, '#b84c45', { solid: false, glow: '#f05a52' });
  B.add(cabX + 4, cabY + cabH - .4, cabW - 8, .5, 15, 18, '#567c83', { solid: false });
  B.add(cabX + 3, cabY + 2, cabW - 6, .6, 3, 5, '#899497', { solid: false });
  const interaction = { x: cabX + cabW / 2, y: cabY + cabH + 8 };
  B.lights.push({ x: interaction.x, y: interaction.y, r: 58 });
  B.utilityCloset = {
    x: R.x, y: R.y, w: R.w, h: R.h,
    cabinet: { x: cabX, y: cabY, w: cabW, h: cabH, z0: 0, z1: 34 },
    interaction
  };
  return B.utilityCloset;
}
function storeProgram(B, R0, kind) {
  const r = B.r, L = B.L, D = B.D;
  const stock = D >= 130 && kind !== 'showroom' ? 40 : 0;
  if (stock) {
    const t = r() < .5 ? 14 + IN.DOOR / 2 : L - 14 - IN.DOOR / 2;
    B.wall(0, stock, L, stock, 'in', [[t - IN.DOOR / 2, t + IN.DOOR / 2]]); B.door(t, stock, false);
    const S = { x: 0, y: 0, w: L, h: stock, kind: 'stock', floor: pick(r, FLOORS.concrete), pattern: 'concrete' }; B.rooms.push(S);
    for (let x = 8; x + 14 < L - 8; x += 16) if (r() < .55 && B.free({ x, y: 6, w: 12, h: 12 })) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.crate(r)) B.add(x + a0, 6 + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
    B.lights.push({ x: L / 2, y: stock / 2, r: 60 });
  }
  const floor = kind === 'showroom' ? '#e4e6e2' : kind === 'boutique' ? pick(r, FLOORS.wood) : pick(r, FLOORS.vinyl);
  const S = { x: 0, y: stock, w: L, h: D - stock, kind: 'sales', floor, pattern: kind === 'boutique' ? 'plank' : 'tile' }; B.rooms.push(S);
  // the counter, by the door, on its quieter side
  let left = B.exitX > L / 2; const cw = Math.min(56, L * .3), cy = D - 46;
  // (v21.25) with more than one doorway, the side clear of them all (the main one's other side first)
  if (B.exits.length > 1) { const clear = lf => { const x = lf ? 10 : L - 10 - cw; return !B.zones.some(z => overlap({ x: x - 4, y: cy - 14, w: cw + 8, h: 60 }, z)); }; if (!clear(left) && clear(!left)) left = !left; }
  const cx = left ? 10 : L - 10 - cw;
  if (kind !== 'showroom') {
    B.add(cx, cy, cw, 12, 0, 19, kind === 'boutique' ? '#e8e4da' : '#5f4c3a'); B.add(cx, cy, cw, 12.5, 19, 20.5, '#2f3236');
    B.add(cx + 6, cy + 3, 8, 6, 20.5, 25, '#2a2d30', { solid: false });
    B.person(cx + cw / 2, cy - 7, Math.PI / 2, 'clerk', { shirt: kind === 'mart' ? '#c94a3f' : kind === 'boutique' ? '#2f3a44' : '#2f6f8f' });
    B.till = { x: cx + cw / 2, y: cy + 22 };
    B.zones.push({ x: cx - 4, y: cy + 12, w: cw + 8, h: 22 });
  }
  let top = stock + 14; const bot = D - 40;
  if (kind === 'mart' || kind === 'store') {   // drinks fridges along the back
    for (let n = B.unit ? L - 16 : Math.min(L - 40, kind === 'mart' ? L - 40 : 120); n >= 36; n -= 12) {   // (a shop unit's narrow back wall: nearly all of it)
      const x = B.unit ? 8 : kind === 'mart' ? 20 : L - 20 - n, x2 = 20, ok = B.free({ x, y: stock + 3, w: n, h: 12 }) ? x : B.free({ x: x2, y: stock + 3, w: n, h: 12 }) ? x2 : null;
      if (ok === null) continue;
      for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.fridgeCase(r, n)) B.add(ok + a0, stock + 3 + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
      top = stock + 34; break;
    }
  }
  if (kind === 'showroom') {
    let i = 0;
    for (let x = 24; x + 30 < L - 20 && i < 4; x += 64, i++) { const y = stock + 30 + (i % 2) * 14; if (B.free({ x, y, w: 18, h: 42 }, 6)) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.car(r)) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
    const d = place(B, S, 26, 13, FURN.desk(r), [3, 2]); if (d) { const c = d.F(13 * FS, 13 * FS, 20.5 * FS, 20.5 * FS); B.person(c.x, c.y, d.a + Math.PI, 'clerk', { shirt: '#2f3a44', sit: true }); }
    place(B, S, 6, 6, FURN.plant()); place(B, S, 6, 6, FURN.plant());
  } else if (kind === 'boutique') {
    for (let y = top + 8; y + 14 < bot; y += 34) for (let x = B.unit ? 8 : 20; x + 30 < L - (B.unit ? 6 : 20); x += 44) { const f = r() < .5 ? FURN.clothes(r) : FURN.display(r), w = f[0][1] - f[0][0] || 30; if (B.free({ x, y, w: 30, h: 14 }, 6)) for (const [a0, a1, d0, d1, z0, z1, c, o] of f) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); void w; }
    place(B, S, 24, 6, FURN.shelf(r), [2, 3]); place(B, S, 6, 6, FURN.plant());
  } else {   // aisles of shelving running back toward the fridges
    const n0 = Math.max(30, bot - top);
    // (a unit: a run along each side wall, the aisle down the middle)
    for (const x of B.unit ? [8, L - 18] : Array.from({ length: Math.max(0, Math.ceil((L - 52) / 30)) }, (_, i) => 22 + i * 30)) for (let n = n0; n >= 24; n -= 8) { if (B.free({ x, y: top, w: 10, h: n }, 3)) { addRun(B, x, top, n); break; } }
    if (r() < .7) { for (let k = 0; k < 6; k++) { const x = 16 + r() * (L - 32), y = top + r() * (bot - top); if (B.free({ x: x - 4, y: y - 4, w: 8, h: 8 }, 2)) { B.person(x, y, r() * 6.28, 'customer'); break; } } }
  }
  for (let x = 40; x < L - 20; x += 80) B.lights.push({ x, y: stock + (D - stock) / 2, r: 80 });
}
function addRun(B, x, y, n) {   // a shelving run turned to stand along y (the recipe runs along x)
  for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.shelfUnit(B.r, n)) B.add(x + d0, y + a0, d1 - d0, a1 - a0, z0, z1, c, o || {});
}
function dinerProgram(B) {
  const r = B.r, L = B.L, D = B.D, deep = D >= 96, ks = deep ? Math.max(30, Math.min(40, Math.round(D * .3))) : 0;
  const t = r() < .5 ? 10 + IN.DOOR / 2 : L - 10 - IN.DOOR / 2;
  if (deep) {
    B.wall(0, ks, L, ks, 'in', [[t - IN.DOOR / 2, t + IN.DOOR / 2]]); B.door(t, ks, false);
    B.rooms.push({ x: 0, y: 0, w: L, h: ks, kind: 'kitchen', floor: '#c9c6bc', pattern: 'tile' });
    for (const [x, f] of [[10, FURN.grill()], [44, FURN.stove()], [62, FURN.fridge()]]) if (x + 30 < L) for (const [a0, a1, d0, d1, z0, z1, c, o] of f) B.add(x + a0, 3 + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
    B.person(L * .45, ks - 12, Math.PI / 2, 'cook', { shirt: '#f2efe6' });
  }
  B.rooms.push({ x: 0, y: ks, w: L, h: D - ks, kind: 'diner', floor: '#e9e6de', pattern: 'check' });
  // the counter with its stools, and the booths along the walls
  const c0 = deep ? Math.max(14, t < L / 2 ? 34 : 14) : 30, c1 = deep ? Math.min(L - 14, t < L / 2 ? L - 14 : L - 34) : L - 30, cy = deep ? ks + 18 : 14;
  if (!deep) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.grill()) B.add(c0 + 4 + a0, IN.T / 2 + d0, a1 - a0, Math.min(d1, 7) - d0, z0, z1, c, o || {});
  B.add(c0, cy, c1 - c0, 11, 0, 16, '#b8322a'); B.add(c0, cy, c1 - c0, 11.5, 16, 17.5, '#e8e4da');
  B.person((c0 + c1) / 2, cy - 7, Math.PI / 2, 'clerk', { shirt: '#e8e4da', pants: '#b8322a' });
  B.till = { x: (c0 + c1) / 2, y: cy + 22 };
  for (let x = c0 + 6; x + 5 < c1 - 4; x += 13) B.add(x, cy + 15, 5, 5, 0, 10, '#c0c4c6'), B.add(x - .5, cy + 14.5, 6, 6, 10, 12, '#b8322a');
  B.zones.push({ x: c0, y: cy + 11, w: c1 - c0, h: 22 });
  const S = B.rooms.find(R => R.kind === 'diner');
  for (const side of [2, 3]) for (let k = 0; k < 3; k++) { const p = place(B, S, 30, 26, FURN.booth(r), [side], 4); if (p && r() < .6) { const c = p.F(13 * FS, 13 * FS, 7.5 * FS, 7.5 * FS); B.person(c.x, c.y, p.a, 'customer', { sit: true }); } }
  for (let x = 6; x + 26 < L - 6; x += 32) { const y = D - IN.T / 2 - 30; if (Math.abs(x + 13 - B.exitX) < 30) continue; const box = { x, y, w: 26, h: 30 }; if (B.free(box, 1)) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.booth(r)) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
  decorate(B, S, 2);
  B.lights.push({ x: L / 2, y: ks / 2, r: 60 }, { x: L * .3, y: (ks + D) / 2, r: 70 }, { x: L * .7, y: (ks + D) / 2, r: 70 });
}
function bankProgram(B) {
  const r = B.r, L = B.L, D = B.D, ty = Math.round(D * .42);
  B.rooms.push({ x: 0, y: 0, w: L, h: ty, kind: 'back', floor: pick(r, FLOORS.carpet), pattern: 'carpet' });
  B.rooms.push({ x: 0, y: ty, w: L, h: D - ty, kind: 'hall', floor: '#d8d2c2', pattern: 'tile' });
  const c0 = IN.T / 2 + IN.DOOR + 6;   // the counter across the hall, the way behind it at its left end
  B.add(c0, ty - 6, L - c0 - IN.T / 2, 12, 0, 20, '#6a4a2e'); B.add(c0, ty - 6, L - c0 - IN.T / 2, 12.5, 20, 22, '#d8d2c2');
  B.zones.push({ x: 0, y: ty - 24, w: c0, h: 48 });
  for (let x = c0 + 22, i = 0; x < L - 30 && i < 4; x += 50, i++) { B.person(x, ty - 14, Math.PI / 2, 'teller', { shirt: '#e8e4da' }); B.add(x - 8, ty + 7, 2, 2, 0, 10, '#c9a23f', { solid: false }); }
  const V = { x: L - 70, y: 0, w: 70, h: Math.min(60, ty - 16) };
  if (V.h >= 40 && L > 160) { B.wall(V.x, 0, V.x, V.h, 'in'); B.wall(V.x, V.h, L, V.h, 'in', [[V.x + 20, V.x + 20 + IN.DOOR]]); B.door(V.x + 20 + IN.DOOR / 2, V.h, false); for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.vault()) B.add(V.x + 20 + a0, V.y + 4 + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
  for (let x = 40; x + 30 < V.x - 10; x += 60) { const y = 14; if (B.free({ x, y, w: 26 * FS, h: 26 * FS }, 4)) for (const [a0, a1, d0, d1, z0, z1, c, o] of scaleParts(FURN.desk(r))) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
  const H = B.rooms[1];
  for (let k = 0; k < 4; k++) place(B, H, 6, 6, FURN.plant());
  decorate(B, H, 2);
  for (let k = 0; k < 2; k++) { const x = 40 + r() * (L - 80), y = ty + 30 + r() * (D - ty - 70); if (B.free({ x: x - 4, y: y - 4, w: 8, h: 8 }, 3)) B.person(x, y, -Math.PI / 2, 'customer'); }
  for (let x = 40; x < L - 20; x += 80) B.lights.push({ x, y: (ty + D) / 2, r: 80 });
}
// (v22.16) the switching centre's server room, in the back corner with no doorway in it: racks along the back wall and in
// a second row, the cooling unit, and the console, with its aisle from the room's own door
const SRV = { W: 84, H: 64 };
function installServerRoom(B) {
  const near = right => B.exits.filter(e => (e.side === 'back' && (right ? e.at > B.L - SRV.W - 16 : e.at < SRV.W + 16)) || (e.side === (right ? 'right' : 'left') && e.at < SRV.H + 16)).length;
  const right = near(false) > near(true), X = (x, w = 0) => right ? B.L - x - w : x, door = X(70);
  const R = { x: X(0, SRV.W), y: 0, w: SRV.W, h: SRV.H, kind: 'utility', floor: '#5d676d', pattern: 'concrete' };
  B.rooms.push(R);
  B.wall(X(SRV.W), 0, X(SRV.W), SRV.H, 'in');
  B.wall(R.x, SRV.H, R.x + R.w, SRV.H, 'in', [[door - IN.DOOR / 2, door + IN.DOOR / 2]]); B.door(door, SRV.H, false);
  const rack = (x, y) => {
    const w = 11, d = 9, x0 = X(x, w); B.add(x0, y, w, d, 0, 44, '#23272e');
    for (let k = 0; k < 6; k++) { const z = 5 + k * 6.4; B.add(x0 + 1, y + d - .5, w - 2, .6, z, z + 4.6, '#12151a', { solid: false }); B.add(x0 + 2 + (k * 3 + x) % 6, y + d, 1.6, .3, z + 1.6, z + 2.8, k % 3 ? '#2f8a4c' : '#8a5a1e', { solid: false, glow: k % 3 ? '#46e27a' : '#ffb23e' }); }
  };
  for (let k = 0; k < 4; k++) rack(6 + k * 12, 4);
  for (let k = 0; k < 4; k++) rack(6 + k * 12, 32);
  const cw = 16, cx = X(63, cw); B.add(cx, 4, cw, 9, 0, 26, '#39424b'); B.add(cx + 2, 12.6, cw - 4, .6, 16, 24, '#0a1712', { solid: false, glow: '#39ff9c' }); B.add(cx + 1, 12.6, cw - 2, 3, 12, 13, '#8d969c', { solid: false });   // the console: a screen and its shelf
  B.add(X(5, 24), SRV.H - 13, 24, 9, 0, 30, '#c3cacf'); B.add(X(8, 18), SRV.H - 4.2, 18, .5, 6, 24, '#8f989e', { solid: false });   // the cooling unit
  const interaction = { x: cx + cw / 2, y: 22 };
  B.lights.push({ x: interaction.x, y: 30, r: 64 }); B.lights.push({ x: X(30), y: 22, r: 60 });
  B.zones.push({ x: R.x - 6, y: 0, w: R.w + 12, h: SRV.H + 24 });
  B.utilityCloset = { x: R.x, y: 0, w: R.w, h: R.h, cabinet: { x: cx, y: 4, w: cw, h: 9, z0: 0, z1: 26 }, interaction, server: true };
  return { right };
}
function workProgram(B, kind, feature = null) {
  const r = B.r, L = B.L, D = B.D;
  const floor = kind === 'barn' ? FLOORS.dirt[0] : kind === 'greenhouse' ? '#7a6a4e' : pick(r, FLOORS.concrete);
  const H = { x: 0, y: 0, w: L, h: D, kind: 'hall', floor, pattern: kind === 'barn' || kind === 'greenhouse' ? 'dirt' : 'concrete' }; B.rooms.push(H);
  // a little office in a front corner of a warehouse or factory
  if ((kind === 'warehouse' || kind === 'factory') && L > 160 && D > 120) {
    const right = B.exitX < L / 2, ow = 56, oh = 46, ox = right ? L - ow : 0, oy = D - oh;
    B.wall(right ? ox : ow, oy, right ? ox : ow, D, 'in', [[D - 30, D - 30 + IN.DOOR]]);
    B.wall(ox, oy, ox + ow, oy, 'in'); B.door(right ? ox : ow, D - 30 + IN.DOOR / 2, true);
    const O = { x: ox, y: oy, w: ow, h: oh, kind: 'office', floor: pick(r, FLOORS.office), pattern: 'carpet' }; B.rooms.push(O);
    const d = place(B, O, 26, 13, FURN.desk(r), [0, right ? 3 : 2]); place(B, O, 10, 9, FURN.filing());
    if (d) { const c = d.F(13 * FS, 13 * FS, 20.5 * FS, 20.5 * FS); B.person(c.x, c.y, d.a + Math.PI, 'worker', { sit: true, shirt: '#e8e4da' }); }
    B.zones.push({ x: ox - 4, y: oy - 4, w: ow + 8, h: oh + 8 });
  }
  if (kind === 'warehouse') {
    const S = feature === 'switch' ? installServerRoom(B) : null;
    for (let y = 16; y + 14 < D - 70; y += 44) { const cut = S && y < SRV.H + 24 ? SRV.W : 0, n = L - 60 - cut; if (n > 40) addRack(B, S && !S.right ? 30 + cut : 30, y, n); }
    for (let k = 0; k < 10; k++) { const x = 20 + r() * (L - 40), y = 20 + r() * (D - 60); if (B.free({ x, y, w: 12, h: 12 }, 4)) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.crate(r)) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
    for (let k = 0; k < 8; k++) { const x = 20 + r() * (L - 50), y = 40 + r() * (D - 100); if (B.free({ x, y: y - 10, w: 12, h: 30 }, 4)) { for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.forklift()) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); break; } }
    for (let k = 0; k < 8; k++) { const x = 30 + r() * (L - 60), y = 30 + r() * (D - 80); if (B.free({ x: x - 4, y: y - 4, w: 8, h: 8 }, 3)) { B.person(x, y, r() * 6.28, 'worker', { shirt: '#e0b230' }); break; } }
  } else if (kind === 'factory') {
    for (let y = 20; y + 24 < D - 70; y += 50) for (let x = 24; x + 34 < L - 20; x += 52) if (r() < .8 && B.free({ x, y, w: 30, h: 20 }, 6)) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.machine(r)) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
    const cy = D - 66; if (B.free({ x: 20, y: cy, w: L - 100, h: 10 }, 2)) for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.conveyor(r, L - 100)) B.add(20 + a0, cy + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
    for (let k = 0, n = 0; k < 14 && n < 3; k++) { const x = 30 + r() * (L - 60), y = 30 + r() * (D - 80); if (B.free({ x: x - 4, y: y - 4, w: 8, h: 8 }, 3)) { B.person(x, y, r() * 6.28, 'worker', { shirt: '#2f5a8a' }); n++; } }
  } else if (kind === 'barn') {
    for (const x of [0, L]) for (let y = 30; y + 30 < D - 50; y += 40) { const sx = x ? L - IN.T / 2 - 34 : IN.T / 2; B.add(sx, y, 34, 2, 0, 12, '#7a5236'); }
    for (let k = 0; k < 14; k++) { const x = 50 + r() * (L - 100), y = 20 + r() * (D - 70); if (B.free({ x, y, w: 16, h: 10 }, 2)) { B.add(x, y, 16, 10, 0, 10, '#d8b85a'); if (r() < .4 && B.free({ x, y, w: 16, h: 10 }, -1)) B.add(x, y, 16, 10, 10, 20, '#d0b050'); } }
    for (let k = 0; k < 8; k++) { const x = 50 + r() * (L - 100), y = 30 + r() * (D - 90); if (B.free({ x: x - 2, y: y - 2, w: 20, h: 34 }, 6)) { for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.tractor()) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); break; } }
  } else if (kind === 'greenhouse') {
    for (let y = 10; y + 12 < D - 26; y += 24) { const n = L - 50; addAlong(B, 25, y, FURN.planter(r, n)); }
  }
  for (let x = 50; x < L - 20; x += 100) for (let y = 50; y < D; y += 100) B.lights.push({ x, y, r: 90 });
}
function addRack(B, x, y, n) { if (B.free({ x, y, w: n, h: 14 }, 2)) addAlong(B, x, y, FURN.rack(B.r, n)); }
function addAlong(B, x, y, parts) { for (const [a0, a1, d0, d1, z0, z1, c, o] of parts) B.add(x + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); }
function smallProgram(B, kind) {
  const r = B.r, L = B.L, D = B.D;
  const floor = kind === 'cabin' ? pick(r, FLOORS.wood) : kind === 'motel' ? pick(r, FLOORS.carpet) : pick(r, FLOORS.concrete);
  const R = { x: 0, y: 0, w: L, h: D, kind, floor, pattern: kind === 'cabin' ? 'plank' : kind === 'motel' ? 'carpet' : 'concrete' }; B.rooms.push(R);
  B.lights.push({ x: L / 2, y: D / 2, r: Math.max(L, D) * .7 });
  if (kind === 'cabin') { place(B, R, 17, 34, FURN.bed(r, 17)); place(B, R, 14, 12, FURN.stove()); if (L > 60 && D > 60) placeFree(B, R, 20, 14, FURN.table(r, 20, 14), 14); place(B, R, 24, 6, FURN.shelf(r)); }
  else if (kind === 'motel') { place(B, R, 26, 34, FURN.bed(r), [0, 2, 3]); place(B, R, 30, 8, FURN.tv(r)); place(B, R, 15, 15, FURN.armchair(r)); place(B, R, 8, 8, FURN.night(r)); }
  else if (kind === 'garage') { for (const x of [6, L - 24, L / 2 - 9]) if (B.free({ x, y: 6, w: 18, h: 42 }, 1)) { addAlong(B, x, 6, FURN.car(r)); break; } place(B, R, 40, 14, FURN.bench(r), [2, 3]); place(B, R, 24, 10, FURN.shelfUnit(r, 24), [2, 3]); }
  else { place(B, R, 30, 14, FURN.bench(r, 30), [0]); place(B, R, 30, 3, FURN.tools(), [0, 2]); place(B, R, 12, 12, FURN.crate(r)); }
}
function churchProgram(B) {
  const r = B.r, L = B.L, D = B.D;
  B.rooms.push({ x: 0, y: 0, w: L, h: D, kind: 'nave', floor: '#b8b2a4', pattern: 'stone' });
  const aisle = Math.max(26, B.exitX - 13), aw = 26, ax = Math.min(L - 40, Math.max(14, B.exitX - aw / 2));
  B.add(ax, 30, aw, D - 34, 0, .3, '#8a2a2a', { solid: false, flat: true });
  for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.altar()) B.add(L / 2 - 20 + a0, 10 + d0, a1 - a0, d1 - d0, z0, z1, c, o || {});
  B.add(L / 2 + 26, 22, 8, 7, 0, 16, '#6a4a2e');
  for (let y = 46; y + 8 < D - 40; y += 18) {
    const segs = [[14, ax - 6], [ax + aw + 6, L - 14]];
    for (const [x0, x1] of segs) if (x1 - x0 > 20) { for (const [a0, a1, d0, d1, z0, z1, c, o] of FURN.pew(r, x1 - x0)) B.add(x0 + a0, y + d0, a1 - a0, d1 - d0, z0, z1, c, o || {}); if (r() < .25) B.person(x0 + 8 + r() * (x1 - x0 - 16), y - 3, -Math.PI / 2, 'worshipper', { sit: true }); }
  }
  for (let y = 40; y < D - 30; y += 60) for (const x of [6, L - 14]) B.add(x, y, 8, 8, 0, IN.H, '#d8d2c2');
  B.person(L / 2, 28, Math.PI / 2, 'priest', { shirt: '#1d1f22' });
  B.lights.push({ x: L / 2, y: 20, r: 70 }); for (let y = 80; y < D; y += 90) B.lights.push({ x: L / 2, y, r: 90 });
}

function settleExits(B, exits, doorExit, L, D) {
  const solids = B.walls.concat(B.items.filter(it => it.solid && it.z0 < 8)), I = { solids, grid: gridOf(solids), people: B.people };
  const S = 2, nx = Math.ceil(L / S) + 1, ny = Math.ceil(D / S) + 1, seen = new Uint8Array(nx * ny);
  const cell = (x, y) => Math.max(0, Math.min(ny - 1, Math.round(y / S))) * nx + Math.max(0, Math.min(nx - 1, Math.round(x / S)));
  const q = [cell(exits[0].spawn.x, exits[0].spawn.y)]; seen[q[0]] = 1;
  while (q.length) { const c = q.pop(), i = c % nx, j = (c / nx) | 0; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const k = b * nx + a; if (seen[k] || interiorBlocked(I, a * S, b * S)) continue; seen[k] = 1; q.push(k); } }
  const place = (e, at) => { const X = EXIT_SIDE[e.side]; e.at = at; e.x = X.vert ? (X.nx > 0 ? L : 0) : at; e.y = X.vert ? at : (X.ny > 0 ? D : 0); e.spawn = { x: e.x - X.nx * 10, y: e.y - X.ny * 10, a: Math.atan2(-X.ny, -X.nx) }; };
  const works = (e, at) => {
    const X = EXIT_SIDE[e.side], box = X.vert ? { x: X.nx > 0 ? L - 20 : 0, y: at - IN.EXIT / 2 - 1, w: 20, h: IN.EXIT + 2 } : { x: at - IN.EXIT / 2 - 1, y: X.ny > 0 ? D - 20 : 0, w: IN.EXIT + 2, h: 20 };
    if (B.walls.some(w => w.side === 'in' && overlap(w, box))) return false;
    if (exits.some(o => o !== e && o.side === e.side && Math.abs(o.at - at) < IN.EXIT + 8)) return false;
    const sx = X.vert ? (X.nx > 0 ? L - 10 : 10) : at, sy = X.vert ? at : (X.ny > 0 ? D - 10 : 10);
    return seen[cell(sx, sy)] === 1 && !interiorBlocked(I, sx, sy);
  };
  for (let k = 1; k < exits.length; k++) {
    const e = exits[k], len = EXIT_SIDE[e.side].vert ? D : L, lo = IN.EXIT / 2 + 12, hi = len - IN.EXIT / 2 - 12;
    let at = null;
    for (let d = 0; d <= len && at === null; d += 4) for (const c of d ? [e.at - d, e.at + d] : [e.at]) if (c >= lo && c <= hi && works(e, c)) { at = c; break; }
    if (at === null) { e.closed = true; continue; }
    if (at !== e.at) place(e, at);
  }
  // close the ones with nowhere to go, then cut the outside walls again for where the rest are
  for (let k = exits.length - 1; k >= 1; k--) if (exits[k].closed) { exits.splice(k, 1); for (let j = 0; j < doorExit.length; j++) doorExit[j] = doorExit[j] === k ? 0 : doorExit[j] > k ? doorExit[j] - 1 : doorExit[j]; }
  const outer = ['back', 'left', 'right', 'front'];
  B.walls = B.walls.filter(w => !outer.includes(w.side));
  const gaps = side => exits.filter(e => e.side === side).map(e => [e.at - IN.EXIT / 2, e.at + IN.EXIT / 2]);
  B.wall(0, 0, L, 0, 'back', gaps('back')); B.wall(0, 0, 0, D, 'left', gaps('left')); B.wall(L, 0, L, D, 'right', gaps('right')); B.wall(0, D, L, D, 'front', gaps('front'));
}

// ---- the whole interior --------------------------------------------------------------------------
// spec: { kind, L (front wall length), D (depth), seed, exit (0..1 along the front) }
export function genInterior(spec) {
  const K = INTERIOR_KINDS[spec.kind] || INTERIOR_KINDS.house, r = rngOf(spec.seed);
  const L = Math.round(Math.max(56, Math.min(K.maxL, spec.L))), D = Math.round(Math.max(48, Math.min(K.maxD, spec.D)));
  const B = builder(L, D, r);
  B.unit = !!spec.unit;   // (v21.25) a shop unit, 6 to 8 m wide: its shelves laid out for that
  B.exitX = Math.round(Math.max(IN.EXIT / 2 + 12, Math.min(L - IN.EXIT / 2 - 12, (spec.exit ?? .5) * L)));
  const pal = spec.kind === 'barn' ? WALLS.barn : spec.kind === 'church' ? WALLS.church : /house|apartment|cabin|motel/.test(spec.kind) ? WALLS.house : /office|bank|civic/.test(spec.kind) ? WALLS.office : /warehouse|factory|garage|shed|greenhouse/.test(spec.kind) ? WALLS.work : WALLS.shop;
  const wallCol = pick(r, pal);
  // the outside walls, the way out in the front one
  // (v21.25) a building of one business with several doors has a doorway for each, where it is
  // outside (spec.exits: { side, t along that wall }); doorways closer than one apart are one
  const exits = [], doorExit = [];
  for (const e of spec.exits || [{ side: 'front', t: spec.exit ?? .5 }]) {
    const len = e.side === 'front' || e.side === 'back' ? L : D;
    const at = e.side === 'front' && !exits.length ? B.exitX : Math.round(Math.max(IN.EXIT / 2 + 12, Math.min(len - IN.EXIT / 2 - 12, e.t * len)));
    let k = exits.findIndex(q => q.side === e.side && Math.abs(q.at - at) < IN.EXIT + 8);
    if (k < 0) { k = exits.length; exits.push({ side: e.side, at }); }
    doorExit.push(k);
  }
  if (!exits.some(e => e.side === 'front')) B.exitX = -1e3;   // (none in the front wall: nothing kept clear there)
  else B.exitX = exits.find(e => e.side === 'front').at;
  const gaps = side => exits.filter(e => e.side === side).map(e => [e.at - IN.EXIT / 2, e.at + IN.EXIT / 2]);
  B.wall(0, 0, L, 0, 'back', gaps('back')); B.wall(0, 0, 0, D, 'left', gaps('left')); B.wall(L, 0, L, D, 'right', gaps('right'));
  B.wall(0, D, L, D, 'front', gaps('front'));
  for (const e of exits) {
    const S = EXIT_SIDE[e.side];
    e.x = S.vert ? (S.nx > 0 ? L : 0) : e.at; e.y = S.vert ? e.at : (S.ny > 0 ? D : 0); e.nx = S.nx; e.ny = S.ny; e.w = IN.EXIT;
    e.spawn = { x: e.x - S.nx * 10, y: e.y - S.ny * 10, a: Math.atan2(-S.ny, -S.nx) };
    B.zones.push(S.vert ? { x: S.nx > 0 ? L - 34 : -2, y: e.at - IN.EXIT / 2 - 4, w: 36, h: IN.EXIT + 8 } : { x: e.at - IN.EXIT / 2 - 4, y: S.ny > 0 ? D - 34 : -2, w: IN.EXIT + 8, h: 36 });
  }
  B.exits = exits;
  const R0 = { x: 0, y: 0, w: L, h: D };
  switch (spec.kind) {
    case 'house': case 'apartment': homeRooms(B, R0, spec.kind); break;
    case 'office': officeProgram(B, R0, false, spec.feature || null); break;
    case 'civic': officeProgram(B, R0, true); break;
    case 'store': case 'mart': case 'boutique': case 'showroom': storeProgram(B, R0, spec.kind); break;
    case 'diner': dinerProgram(B); break;
    case 'bank': bankProgram(B); break;
    case 'warehouse': case 'factory': case 'barn': case 'greenhouse': workProgram(B, spec.kind, spec.feature || null); break;
    case 'church': churchProgram(B); break;
    default: smallProgram(B, spec.kind);
  }
  // (v21.25) a doorway asked for in spec.exits must lead somewhere: the program never saw where a side
  // or back one falls, so one that lands on an inside wall's end, or in a room you can't walk to from
  // the main door (a bank's vault), slides along its wall to the nearest place that works; one with
  // nowhere to go is closed, and its doors outside lead to the main doorway
  if (spec.exits && exits.length > 1) settleExits(B, exits, doorExit, L, D);
  // windows in the outside walls (not the front, which is cut away in the view, nor in a barn)
  if (spec.kind !== 'barn' && spec.kind !== 'warehouse') for (const w of B.walls) {
    if (w.side !== 'back' && w.side !== 'left') continue;
    const len = w.side === 'back' ? w.w : w.h;
    for (let a = 16; a + 14 < len - 10; a += 34) B.windows.push({ side: w.side, a0: (w.side === 'back' ? w.x : w.y) + a, a1: (w.side === 'back' ? w.x : w.y) + a + 14 });
  }
  // furniture was laid out tall (a person ~18): bring it to life size against the 1.75 m people (wall-hung things keep their heights)
  for (const it of B.items) if (!it.onWall) { it.z0 = +(it.z0 * FURN_K).toFixed(2); it.z1 = +(it.z1 * FURN_K).toFixed(2); }
  const solids = B.walls.concat(B.items.filter(it => it.solid && it.z0 < 8));
  return {
    kind: spec.kind, label: K.label, shop: !!K.shop, L, D, wallCol, rooms: B.rooms, walls: B.walls, items: B.items, people: B.people, lights: B.lights, windows: B.windows,
    doors: B.doorPts, exit: { x: exits[0].x, w: IN.EXIT }, exits, doorExit, spawn: exits[0].spawn, till: K.shop ? B.till : null, utilityCloset: B.utilityCloset || null, solids, grid: gridOf(solids)
  };
}
// a coarse grid over the solid rects, for quick collision tests
function gridOf(solids) {
  const G = new Map(), C = 32;
  solids.forEach((s, i) => { for (let gx = Math.floor(s.x / C); gx <= Math.floor((s.x + s.w) / C); gx++) for (let gy = Math.floor(s.y / C); gy <= Math.floor((s.y + s.h) / C); gy++) { const k = gx * 4096 + gy; let a = G.get(k); if (!a) G.set(k, a = []); a.push(i); } });
  return G;
}
// Is a person of radius rad standing at (x,y) clear of every wall and piece of furniture?
export function interiorBlocked(I, x, y, rad = IN.R) {
  const C = 32, seen = new Set();
  for (let gx = Math.floor((x - rad) / C); gx <= Math.floor((x + rad) / C); gx++) for (let gy = Math.floor((y - rad) / C); gy <= Math.floor((y + rad) / C); gy++) {
    const a = I.grid.get(gx * 4096 + gy); if (!a) continue;
    for (const i of a) { if (seen.has(i)) continue; seen.add(i); const s = I.solids[i]; const cx = Math.max(s.x, Math.min(x, s.x + s.w)), cy = Math.max(s.y, Math.min(y, s.y + s.h)); if ((cx - x) ** 2 + (cy - y) ** 2 < rad * rad) return true; }
  }
  // people are in the way too
  for (const p of I.people) if ((p.x - x) ** 2 + (p.y - y) ** 2 < (rad + 4) ** 2) return true;
  return false;
}
// by the door (E leaves) and at the till (E holds it up): the door wins right at it
// (v21.25: any of its doorways; exitAt gives which, -1 for none)
const EXIT_SIDE = { front: { nx: 0, ny: 1, vert: false }, back: { nx: 0, ny: -1, vert: false }, left: { nx: -1, ny: 0, vert: true }, right: { nx: 1, ny: 0, vert: true } };
export function exitAt(I, x, y) {
  for (let k = 0; k < I.exits.length; k++) { const e = I.exits[k], S = EXIT_SIDE[e.side];
    if (S.vert ? Math.abs(y - e.y) < 24 && Math.abs(x - e.x) < 16 : Math.abs(x - e.x) < 24 && Math.abs(y - e.y) < 16) return k; }
  return -1;
}
export const atExit = (I, x, y) => exitAt(I, x, y) >= 0;
export const atTill = (I, x, y) => !!I.till && Math.hypot(x - I.till.x, y - I.till.y) < 26 && !atExit(I, x, y);
// out of the door: past the front wall, within the doorway
export function exitOut(I, x, y, pad = 2) {
  for (let k = 0; k < I.exits.length; k++) { const e = I.exits[k], S = EXIT_SIDE[e.side];
    if ((x - e.x) * S.nx + (y - e.y) * S.ny > 2 && Math.abs((x - e.x) * S.ny - (y - e.y) * S.nx) < e.w / 2 + pad) return k; }
  return -1;
}
