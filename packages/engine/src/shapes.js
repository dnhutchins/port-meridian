// What a building's plot is filled with (v25.6, docs/CITY-DESIGN.md): one or more wings, each a box, together
// an L, a U, a ring round a courtyard, a tower on a base, a stepped top, a house with a cross wing. Pure: from the
// building itself and numbers drawn from its place (h), so it is the same whenever and in whatever order it is made.
//
// A wing: { x, y, w, h, z0, top } and, where they apply, cut (how much is cut off its corners, [x0y0, x1y0, x1y1, x0y1]),
// ridgeX (a gable roof of its own, its ridge along x) with into (which side runs into the main roof: an index into SIDES).
// Wings standing on the ground start at the building's base; one that starts higher stands on another, or spans a passage.
// The plot (b.x, b.y, b.w, b.h) and b.top go on being the box round them all, and the front wall stays on the plot's
// edge, whole, but for a forecourt or a house's recess: then `door` says how far in and along the door is.
export const PASSAGE = { w: 64, h: 58 };   // the way through to a closed courtyard: two storeys high
const MIN = 58;                            // no wing narrower than this

// f: { si: the front (0 -y, 1 +y, 2 -x, 3 +x), keep: walls that must stay whole (shopfronts), pitched, use: what it is
// inside, floor: a storey's height, open(side): nothing stands against that wall }
export function planShape(b, f, h) {
  const { si, floor } = f, L = si < 2 ? b.w : b.h, D = si < 2 ? b.h : b.w, base = b.base, H = b.top - base, n = Math.floor(H / floor + .05);
  const lo = si < 2 ? 2 : 0, hi = lo + 1, back = si ^ 1, keep = i => !!f.keep[i];
  // the frame of the front: a along it, o in from it
  const rect = (a0, a1, o0, o1) => { const lx = a1 - a0, lo2 = o1 - o0; return si === 0 ? { x: b.x + a0, y: b.y + o0, w: lx, h: lo2 } : si === 1 ? { x: b.x + a0, y: b.y + b.h - o1, w: lx, h: lo2 } : si === 2 ? { x: b.x + o0, y: b.y + a0, w: lo2, h: lx } : { x: b.x + b.w - o1, y: b.y + a0, w: lo2, h: lx }; };
  const wing = (a0, a1, o0, o1, top = b.top, z0 = base, more) => ({ ...rect(a0, a1, o0, o1), z0, top, ...more });
  const less = k => base + Math.max(floor, (n - k) * floor);   // the height k storeys down
  const at = (k, p, q) => p + h(k) * (q - p);

  if (f.pitched) return gables();
  if (b.kind === 'tower') return tower();
  if (Math.min(L, D) < 118) return null;
  if (b.kind === 'warehouse') return shed();
  return block();

  function tower() {
    const m = Math.min(L, D), r = h(1), fl = k => base + Math.round(k) * floor;
    if (r < .3) {   // a slimmer tower on a base
      const p = fl(at(2, 2.6, 5.4)), i = m * at(3, .1, .2), j = m * at(4, .08, .2), s = m * .07, mid = fl(n * at(5, .6, .8)), W = [wing(0, L, 0, D, p)];
      if (n > 15 && h(6) < .5) W.push(wing(i, L - i, j, D - j, mid, p), wing(i + s, L - i - s, j + s, D - j - s, b.top, mid)); else W.push(wing(i, L - i, j, D - j, b.top, p, h(7) < .3 ? { cut: Array(4).fill(m * .13) } : {}));
      return { kind: 'base', wings: W };
    }
    if (r < .58) {   // stepped, like a wedding cake
      const z1 = fl(n * at(2, .36, .5)), z2 = fl(n * at(3, .64, .78)), i = m * at(4, .06, .1), j = i + m * at(5, .06, .1);
      return { kind: 'steps', wings: [wing(0, L, 0, D, z1), wing(i, L - i, i, D - i, z2, z1), wing(j, L - j, j, D - j, b.top, z2)] };
    }
    if (r < .73) {   // two shafts of different heights
      const a = L * at(2, .42, .58), t = fl(n * at(3, .62, .84)), i = D * at(4, 0, .12), low = h(5) < .5, p = fl(at(6, 2, 4));
      return { kind: 'pair', wings: [wing(0, L, 0, D, p), low ? wing(0, a, i, D - i, t, p) : wing(0, a, 0, D, b.top, p), low ? wing(a, L, 0, D, b.top, p) : wing(a, L, i, D - i, t, p)] };
    }
    if (r < .88) return { kind: 'cut', wings: [wing(0, L, 0, D, b.top, base, { cut: Array(4).fill(m * at(2, .13, .2)) })] };   // its four corners cut off
    const z = fl(Math.round(n * .68)), i = m * .13;   // one step at two thirds
    return { kind: 'step', wings: [wing(0, L, 0, D, z), wing(i, L - i, i, D - i, b.top, z)] };
  }
  function block() {
    const r = h(1), W = [], big = Math.min(L, D);
    let kind = null, door;
    const free = !keep(back), notch = [lo, hi].map(s => free && !keep(s));   // a back corner that may go
    if (r < .2 && n >= 3 && big >= 235 && free) {   // a ring round a courtyard, with a way through to it
      const t = Math.max(MIN, big * at(2, .24, .29)), m = PASSAGE.w / 2, sides = [back, lo, hi].filter(s => !keep(s) && f.open(s));
      if (L - 2 * t > 108 && D - 2 * t > 108 && sides.length) {   // (room for the passage and a pier each side of it)
        const s = sides[Math.floor(h(3) * sides.length)], zp = base + PASSAGE.h, k = h(4) < .5 && n >= 4 ? 1 : 0, bt = less(k);
        kind = 'court'; W.push(wing(0, L, 0, t));
        const run = (a0, a1, o0, o1, thru, top, alongA) => { if (!thru) { W.push(wing(a0, a1, o0, o1, top)); return; }
          const c = alongA ? (a0 + a1) / 2 : (o0 + o1) / 2;
          if (alongA) W.push(wing(a0, c - m, o0, o1, top), wing(c - m, c + m, o0, o1, top, zp, { over: true }), wing(c + m, a1, o0, o1, top));
          else W.push(wing(a0, a1, o0, c - m, top), wing(a0, a1, c - m, c + m, top, zp, { over: true }), wing(a0, a1, c + m, o1, top)); };
        run(0, t, t, D - t, s === lo, b.top, false); run(L - t, L, t, D - t, s === hi, b.top, false); run(0, L, D - t, D, s === back, bt, true);
      }
    }
    if (!kind && r < .34 && f.use === 'apartment' && !f.keep.some(Boolean) && n >= 2 && L >= 178 && D >= 130) {   // round a forecourt, the door at the back of it
      const g = Math.max(60, L * at(2, .3, .4)), o = Math.min(D - MIN, D * at(3, .28, .42)), a = (L - g) / 2;
      kind = 'forecourt'; W.push(wing(0, a, 0, o), wing(L - a, L, 0, o), wing(0, L, o, D)); door = { in: o, along: 0, width: g };
    }
    if (!kind && r < .48 && free && L >= 190) {   // a U, open at the back
      const g = L * at(2, .28, .42), a = (L - g) * at(3, .4, .6), o = D * at(4, .42, .58), k = n >= 4 && h(5) < .4 ? 1 : 0;
      if (Math.min(a, L - g - a, o) >= MIN) { kind = 'U'; W.push(wing(0, L, 0, o), wing(0, a, o, D, less(k)), wing(a + g, L, o, D, h(6) < .5 ? b.top : less(k))); }
    }
    if (!kind && r < .72 && (notch[0] || notch[1])) {   // an L
      const right = notch[0] && notch[1] ? h(2) < .5 : notch[1], a = L * at(3, .42, .6), o = D * at(4, .4, .58), t = n >= 3 && h(5) < .5 ? less(1 + (n >= 6 && h(6) < .5 ? 1 : 0)) : b.top;
      if (Math.min(L - a, a, o, D - o) >= 48) { kind = 'L'; W.push(wing(0, L, 0, o), right ? wing(0, a, o, D, t) : wing(L - a, L, o, D, t)); }
    }
    if (!kind && r < .84 && n >= 3) {   // one end lower than the rest
      const a = L * at(2, .3, .46), t = less(1 + Math.floor(h(3) * Math.min(3, n - 2)));
      if (a >= MIN) { kind = 'low'; W.push(...(h(4) < .5 ? [wing(0, a, 0, D, t), wing(a, L, 0, D)] : [wing(0, L - a, 0, D), wing(L - a, L, 0, D, t)])); }
    }
    if (!W.length) W.push(wing(0, L, 0, D));
    // the top storeys set back from the street, on the taller ones without another shape
    if (!kind && n >= 4 && h(8) < .6) {
      const z = less(1 + (n >= 7 ? Math.floor(h(9) * 3) : 0)), i = Math.min(42, big * .16), s = h(10) < .5 ? i : 0;
      kind = 'setback'; W.length = 0; W.push(wing(0, L, 0, D, z), wing(s, L - s, i, D - (h(11) < .5 ? i : 0), b.top, z));
    }
    // a street corner cut off, where shops turn it
    if (f.keep[si] && !b.fill && big >= 150 && h(12) < .6) {
      const s = keep(lo) && (!keep(hi) || h(13) < .5) ? lo : keep(hi) ? hi : -1;
      if (s >= 0) {
        const c = 26 + h(14) * 12, cx = si < 2 ? (s === 3 ? 1 : 0) : (si === 3 ? 1 : 0), cy = si < 2 ? (si === 1 ? 1 : 0) : (s === 1 ? 1 : 0), q = cy ? (cx ? 2 : 3) : cx ? 1 : 0;
        const X = cx ? b.x + b.w : b.x, Y = cy ? b.y + b.h : b.y;
        for (const w of W) if (Math.abs((cx ? w.x + w.w : w.x) - X) < .01 && Math.abs((cy ? w.y + w.h : w.y) - Y) < .01 && Math.min(w.w, w.h) > c * 1.6) { w.cut = [0, 0, 0, 0]; w.cut[q] = c; kind = kind || 'corner'; }
      }
    }
    return kind ? { kind, wings: W, ...(door ? { door } : {}) } : null;
  }
  function shed() {   // a hall with a lower part along one end or the back
    if (Math.min(L, D) < 130 || H < 60) return null;
    const r = h(1), t = base + Math.max(44, H * at(2, .5, .68)), notch = [lo, hi].filter(s => !keep(s) && !keep(back));
    if (r < .3) { const o = D * at(3, .64, .76); return { kind: 'aisle', wings: [wing(0, L, 0, o), wing(0, L, o, D, t)] }; }
    if (r < .55 && !f.docks) { const a = Math.max(MIN, L * at(3, .2, .32)); return { kind: 'office', wings: h(4) < .5 ? [wing(0, a, 0, D, t), wing(a, L, 0, D)] : [wing(0, L - a, 0, D), wing(L - a, L, 0, D, t)] }; }
    if (r < .8 && notch.length && !f.docks) { const right = notch.length > 1 ? h(4) < .5 : notch[0] === hi, a = L * at(3, .5, .66), o = D * at(5, .45, .6); return { kind: 'L', wings: [wing(0, L, 0, o), right ? wing(0, a, o, D, h(6) < .5 ? t : b.top) : wing(L - a, L, o, D, h(6) < .5 ? t : b.top)] }; }
    return null;
  }
  function gables() {   // a house: its roof along the front, and a wing with a gable of its own
    if (b.terrace || b.ridgeX !== undefined && b.ridgeX !== (si < 2) || Math.min(L, D) < 84 || h(1) > .72) return null;
    const alongX = si < 2, a = Math.max(38, L * at(2, .4, .52)), left = h(3) < .5, a0 = left ? 0 : L - a, a1 = left ? a : L, low = n >= 2 && h(4) < .4 ? base + floor : b.top;
    const main = (o0, o1) => wing(0, L, o0, o1, b.top, base, { ridgeX: alongX });
    if (h(5) < .5 && !f.fixed) {   // the wing toward the street, the door in the recess beside it
      const o = Math.min(D * at(6, .22, .32), D - 52), mid = left ? (a + L) / 2 : (L - a) / 2;
      if (o >= 16 && L - a >= 44) return { kind: 'front wing', wings: [main(o, D), wing(a0, a1, 0, o, low, base, { ridgeX: !alongX, into: back })], door: { in: o, along: mid - L / 2, width: L - a } };
    }
    const o = D * at(6, .56, .68); return { kind: 'back wing', wings: [main(0, o), wing(a0, a1, o, D, low, base, { ridgeX: !alongX, into: si })] };
  }
}

// how far (x,y) is outside a wing's plan (0 or less: inside it)
export function wingDist(w, x, y) {
  const dx = Math.max(w.x - x, x - w.x - w.w), dy = Math.max(w.y - y, y - w.y - w.h);
  let d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
  if (w.cut) { const r = x > w.x + w.w / 2, u = y > w.y + w.h / 2, c = w.cut[u ? (r ? 2 : 3) : r ? 1 : 0]; if (c) d = Math.max(d, (c + dx + dy) * Math.SQRT1_2); }
  return d;
}
