// What the far layer needs to know about a town: its buildings as plain blocks, where its street
// lamps hang and where its streets run. Built from a loaded unit, either in the page (a town you
// have been to) or in the far worker (a town on the horizon, generated in the background with the
// same generator, so its skyline is the real one). Pure data: structured-clone safe.
// world.js's hash3, copied (this file also runs in node's tests, without the package alias; far.test.mjs checks they agree)
export function hash3(a,b,c){let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+Math.imul(c|0,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
import { tonesOf } from './look.js';
const LAMP_HEAD = 63.6;   // drawLamp: head at ground + 4 + 59.6, 12.5 out from the post

// look: { windows, lamps } of the look being worn (look.js), for the town's glow
export function farTownData(W, u, look) {
  const buildings = u.buildings.filter(b => b.kind !== 'pier').map(b => ({   // (viaduct piers: drawRail draws them far)
    id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, base: b.base, top: b.top, color: b.color, cols: b.cols || null,
    kind: b.kind, levels: b.levels, H: b.H, house: !!b.house, model: b.model || null, deck: !!b.deck, part: !!b.part,
    litRatio: b.litRatio ?? .3, fou: b.fou || 0, fov: b.fov || 0, ridgeX: b.ridgeX, wings: b.wings || null, smoke: b.smoke === false ? 0 : 1
  }));
  const lamps = new Float32Array(u.lamps.length * 4);
  u.lamps.forEach((l, i) => {
    const x = l.x + l.dx * 12.5, y = l.y + l.dy * 12.5;
    lamps.set([x, y, W.terrainHeight(l.x, l.y) + LAMP_HEAD, l.lot ? 1 : 0], i * 4);
  });
  // town streets as polylines thinned to ~150-unit steps; highways are drawn from the skeleton
  const roads = [];
  for (const r of u.roads) {
    if (r.kind === 'highway' || r.kind === 'country' || !r.pts || r.pts.length < 2) continue;
    const P = r.pts, out = [P[0]];
    let acc = 0;
    for (let i = 1; i < P.length; i++) {
      acc += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
      if (acc >= 150 || i === P.length - 1) { out.push(P[i]); acc = 0; }
    }
    const pts = new Float32Array(out.length * 3);
    out.forEach((p, i) => pts.set([p.x, p.y, W.terrainHeight(p.x, p.y)], i * 3));
    roads.push({ w: r.width, pts });
  }
  // the airport (flat pad, runway, taxiway, helipads): drawn from here at every distance
  // (one runway or two, each with its taxiway; the tier decides how much of the lighting it has)
  const A = u.layout && u.layout.airport;
  const rect = q => ({ x: q.x, y: q.y, w: q.w, h: q.h });
  const airport = A && A.w > 0 && A.runways && A.runways.length ? { ...rect(A), flip: !!A.flip, tier: A.tier || 'regional', lot: A.lot ? rect(A.lot) : null, pads: (A.pads || []).map(rect),
    runways: A.runways.map(rect), taxiways: (A.taxiways || []).map(rect), masts: (A.masts || []).map(p => ({ x: p.x, y: p.y })) } : null;
  return { key: u.key, buildings, lamps, roads, airport, glow: glowColour(buildings, look) };
}

// ---- city lights --------------------------------------------------------------------------
// Every building has its own tone of light (the shader's TONES palette): incandescent, warm or
// soft white, neutral, cool white, daylight LED, office fluorescent, bluish. Each area of a town
// (1.6 km squares) leans warm or cool, offices and sheds lean cool, homes warm; flats and houses
// are "mixed" (each window its own), offices one tone throughout. Near and far use the same byte.
// (Here since v21.26: the page and the far worker both use it.)
const TONE_WARM = [1, 2, 2, 3, 3, 4], TONE_COOL = [4, 5, 5, 6, 7, 8];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function lightToneOf(b) {
  if (b._tone !== undefined) return b._tone;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, area = hash3(Math.floor(cx / 1600), Math.floor(cy / 1600), 613);
  const lean = b.kind === 'tower' ? .15 : b.kind === 'warehouse' || b.kind === 'garage' ? .35 : b.house ? -.35 : 0;
  const set = hash3(b.id, 10, 71) < clamp(area * .9 - .1 + lean, .06, .94) ? TONE_COOL : TONE_WARM, t = set[Math.floor(hash3(b.id, 11, 71) * set.length)];
  return b._tone = (t << 3) | (b.house || (b.kind === 'block' && hash3(b.id, 12, 71) < .55) ? 128 : 0);
}
// (v21.26) A town's glow at night: the average light of its large buildings (towers, and blocks of six
// floors or more; in a town with none, every building), each by its lit window area. A "mixed"
// building lights a share of its windows (windows.mixed) in tones 1 to 8 at random (winCol in the shader),
// the rest in its own. The average is paler than any one tone; its colour is lifted (GLOW_SAT) and it is scaled
// to the old glow's brightness so the haze reads as coloured. Returns [r, g, b] 0..255, or null.
export const GLOW_SAT = 2.2, GLOW_PEAK = 210;
export function glowColour(buildings, look) {
  const tones = tonesOf(look), m = look.windows.mixed, any = [0, 1, 2].map(k => tones.slice(1, 9).reduce((s, t) => s + t[k], 0) / 8);
  const big = b => b.kind === 'tower' || (b.levels || 0) >= 6, list = buildings.filter(big), use = list.length ? list : buildings;
  let r = 0, g = 0, bl = 0, wt = 0;
  for (const b of use) {
    if (b.kind === 'pier' || b.deck) continue;
    const tb = lightToneOf(b), T = tones[Math.min((tb >> 3) & 15, 11)], mixed = (tb & 128) !== 0;
    const w = Math.max(1, b.top - b.base) * 2 * (b.w + b.h) * (b.litRatio ?? .3);
    const c = mixed ? T.map((v, k) => (1 - m) * v + m * any[k]) : T;
    r += c[0] * w; g += c[1] * w; bl += c[2] * w; wt += w;
  }
  if (!wt) return null;
  const avg = [r / wt, g / wt, bl / wt], mean = (avg[0] + avg[1] + avg[2]) / 3, lift = avg.map(v => Math.max(0, mean + (v - mean) * GLOW_SAT)), top = Math.max(...lift) || 1;
  return lift.map(v => Math.round(v / top * GLOW_PEAK));
}
