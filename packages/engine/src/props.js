// Port Meridian — knockable street furniture, shared by the server and the browser.
// Props are generated from the seed (world.js). A knock is a small record
// {id, t0, …impulse}; the pose at any later time is a pure function of that
// record and the clock, so the server sends each knock once and every client
// animates the same tumble without per-tick traffic.
import { propsNear, TYPES, hitBuilding, clamp, fencedLotsNear, fenceSegs, AIR, terrainHeight } from './world.js';

const G = 185;
// r: radius · hl: half-length for long props (along p.a) · knock: impact speed that topples it
// keep: speed the car keeps · solid: blocks below knock speed · fall: pivots at its base
// fling: share of impact velocity · lift: upward fraction · tau: slide time · lie: resting tilt
export const PROP_SPEC = {
  lamp:    { r: 1.8, knock: 26, keep: .8,  solid: true, fall: true, heat: 3 },
  signal:  { r: 2.0, knock: 34, keep: .74, solid: true, fall: true, heat: 4 },
  meter:   { r: 1.0, knock: 10, keep: .95, solid: true, fall: true, heat: 1 },
  hydrant: { r: 1.9, knock: 22, keep: .86, solid: true, pop: true, fling: 1.1, lift: .55, tau: .6, lie: 1.5, heat: 2 },
  shelter: { r: 4.5, hl: 12, knock: 40, keep: .7, solid: true, smash: true, heat: 4, off: 1.5 },
  bench:   { r: 2.2, hl: 6.5, knock: 14, keep: .9, solid: true, fling: .75, lift: .25, tau: .38, lie: 1.57, heat: 1 },
  bin:     { r: 2.3, knock: 0, keep: .97, fling: 1.25, lift: .4, tau: .55, lie: 1.57, spill: 'trash' },
  bags:    { r: 3.0, knock: 0, keep: .985, fling: 1.1, lift: .35, tau: .45, lie: 0, spill: 'bags' },
  newsbox: { r: 1.8, knock: 0, keep: .96, fling: 1.05, lift: .35, tau: .5, lie: 1.57, spill: 'paper' },
  cone:    { r: 1.4, knock: 0, keep: .995, fling: 1.5, lift: .6, tau: .65, lie: 1.57 },
  barrel:  { r: 2.2, knock: 0, keep: .95, fling: 1.05, lift: .3, tau: .9, lie: 1.57 },
  crate:   { r: 3.0, knock: 0, keep: .93, fling: .9, lift: .35, tau: .45, lie: 0, spill: 'splinters' },
  barrier: { r: 1.3, hl: 5, knock: 0, keep: .97, fling: 1.2, lift: .45, tau: .5, lie: 1.57 },
  // junk
  tires:    { r: 2.7, knock: 0, keep: .96, fling: 1.15, lift: .45, tau: .8, lie: 1.57 },
  appliance:{ r: 2.6, knock: 10, keep: .9, solid: true, fling: .8, lift: .3, tau: .45, lie: 1.57, heat: 1 },
  pallet:   { r: 3.2, knock: 0, keep: .97, fling: 1.2, lift: .5, tau: .5, lie: 0, spill: 'splinters' },
  cart:     { r: 2.4, knock: 0, keep: .99, fling: 1.4, lift: .25, tau: 1.3, lie: 0 },
  // gardens, playgrounds, courts
  tramp:     { r: 17, knock: 0, keep: .9, fling: .55, lift: .7, tau: .8, lie: 0 },
  patioset:  { r: 8, knock: 0, keep: .95, fling: .9, lift: .45, tau: .45, lie: 0 },
  kennel:    { r: 5.5, knock: 0, keep: .95, fling: 1, lift: .4, tau: .5, lie: 1.57, spill: 'splinters' },
  playhouse: { r: 9, knock: 0, keep: .9, fling: .7, lift: .3, tau: .5, lie: 1.57, spill: 'splinters' },
  bbq:       { r: 3.2, knock: 0, keep: .97, fling: 1.2, lift: .5, tau: .5, lie: 1.57 },
  springer:  { r: 3, knock: 0, keep: .97, fling: 1.2, lift: .5, tau: .5, lie: 1.57 },
  swingset:  { r: 2, hl: 16, knock: 14, keep: .85, solid: true, fall: true },
  slide:     { r: 7, knock: 12, keep: .85, solid: true, fall: true },
  climber:   { r: 14, knock: 18, keep: .75, solid: true, fall: true },
  roundabout:{ r: 12, knock: 36, keep: .7, solid: true, fling: .35, lift: .25, tau: .6, lie: 0 },
  hoop:      { r: 2, knock: 22, keep: .8, solid: true, fall: true, heat: 1 },
  goal:      { r: 1.5, hl: 37, knock: 20, keep: .85, solid: true, fall: true }
};
export const PROP_RESPAWN = 150;      // seconds a knocked prop stays down (if nobody is near)
const FOOT_PUNT = 13;                 // on-foot speed that punts light props

// Centre of a prop's collision shape (shelters sit back from the kerb).
function centre(p, S) { const o = S.off || 0; return o ? { x: p.x + (p.nx || 0) * o, y: p.y + (p.ny || 0) * o } : p; }

// Visit every upright prop overlapping a vehicle. cb(p, S, contact) with the
// contact in the vehicle frame: lx/ly and the overlap along each axis.
// (v25.4) on another level: a lamp in the street under the deck you are on, or on the green over your tunnel
const elsewhere = (q, p) => q.z !== undefined && Math.abs(q.z - terrainHeight(p.x, p.y)) > 30;
export function vehiclePropContacts(v, isDown, cb) {
  if (AIR.has(v.type) || v.alt > 8) return;
  const s = TYPES[v.type], ca = Math.cos(v.a), sa = Math.sin(v.a), hl = s.length / 2, hw = s.width / 2;
  propsNear(v.x, v.y, hl + 16, p => {
    if (isDown(p.id) || elsewhere(v, p)) return;
    const S = PROP_SPEC[p.k], c = centre(p, S), samples = S.hl ? 5 : 1;
    let best = null;
    for (let i = 0; i < samples; i++) {
      const u = samples > 1 ? (i / (samples - 1) - .5) * 2 * S.hl : 0, x = c.x + Math.cos(p.a) * u, y = c.y + Math.sin(p.a) * u;
      const dx = x - v.x, dy = y - v.y, lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const px = hl + S.r - Math.abs(lx), py = hw + S.r - Math.abs(ly);
      if (px > 0 && py > 0 && (!best || Math.min(px, py) > Math.min(best.px, best.py))) best = { lx, ly, px, py };
    }
    if (best) cb(p, S, best);
  });
}

// Shared response of a vehicle to a prop. Returns true when the prop was knocked.
export function vehicleHitProp(v, p, S, c, knock) {
  const sp = Math.hypot(v.vx, v.vy);
  if (sp >= S.knock || !S.solid) {
    knock(p, v.vx, v.vy, sp);
    const k = S.keep; v.speed *= k; v.vx *= k; v.vy *= k;
    return true;
  }
  // too slow to topple it: it's a post in the way
  const ca = Math.cos(v.a), sa = Math.sin(v.a);
  if (c.px < c.py) { const g = Math.sign(c.lx) || 1; v.x -= ca * g * c.px; v.y -= sa * g * c.px; if (v.speed * g > 0) v.speed *= -.12; const f = v.vx * ca + v.vy * sa; if (f * g > 0) { v.vx -= ca * f * 1.1; v.vy -= sa * f * 1.1; } }
  else { const g = Math.sign(c.ly) || 1; v.x += sa * g * c.py; v.y -= ca * g * c.py; const l = -v.vx * sa + v.vy * ca; if (l * g > 0) { v.vx += sa * l; v.vy -= ca * l; } }
  return false;
}

// On foot: walk/run into light props to punt them; heavy props are posts to walk around.
export function footPropContacts(P, isDown, knock) {
  propsNear(P.x, P.y, 24, p => {
    if (isDown(p.id) || elsewhere(P, p)) return;
    const S = PROP_SPEC[p.k], c = centre(p, S);
    let x = c.x, y = c.y;
    if (S.hl) { const ca = Math.cos(p.a), sa = Math.sin(p.a), u = clamp((P.x - c.x) * ca + (P.y - c.y) * sa, -S.hl, S.hl); x += ca * u; y += sa * u; }
    const dx = P.x - x, dy = P.y - y, d = Math.hypot(dx, dy), m = S.r + 4.5;
    if (d >= m) return;
    const sp = Math.hypot(P.vx, P.vy);
    if (!S.solid && sp > FOOT_PUNT && (P.vx * -dx + P.vy * -dy) > 0) { knock(p, P.vx * 2.4, P.vy * 2.4, sp * 2.4, true); return; }
    if (d > .001) { P.x = x + dx / d * m; P.y = y + dy / d * m; }
  });
}

// Build the knock record (authoritative on the server; predicted on the client).
// Fling distance is clipped so things don't fly through walls.
export function makeKnock(p, ivx, ivy, sp, t, r1 = .5, kicked = false) {
  const S = PROP_SPEC[p.k], dir = Math.atan2(ivy, ivx);
  const k = { id: p.id, t0: +t.toFixed(3), dir: +dir.toFixed(3) };
  if (S.fall) { k.w = +clamp(sp / 45, .55, 3.2).toFixed(2); return k; }
  if (S.smash) { k.smash = 1; return k; }
  let vx = ivx * S.fling, vy = ivy * S.fling;
  const h = Math.hypot(vx, vy); if (h > 420) { vx *= 420 / h; vy *= 420 / h; }
  let f = 1;
  for (let i = 1; i <= 10; i++) {
    const q = i / 10, x = p.x + vx * S.tau * q, y = p.y + vy * S.tau * q;
    if (hitBuilding(x, y, 3, 3)) { f = (i - 1) / 10; break; }
  }
  k.vx = +(vx * f).toFixed(1); k.vy = +(vy * f).toFixed(1);
  k.vz = +clamp(sp * S.lift + (kicked ? 30 : 0), 12, 170).toFixed(1);
  k.spin = +((r1 - .5) * clamp(sp / 18, 2, 14)).toFixed(2);
  return k;
}

// Pose of a knocked prop `t` seconds into the clock: x, y, z (lift above ground),
// yaw (facing), tilt (0 upright … π/2 lying) toward tdir.
export function propPose(p, k, t) {
  const S = PROP_SPEC[p.k], dt = Math.max(0, t - k.t0);
  if (S.smash) return { x: p.x, y: p.y, z: 0, yaw: p.a, tilt: 0, tdir: p.a, smashed: true, age: dt };
  if (S.fall) {
    const lieA = 1.5;
    let th = Math.min(lieA, k.w * dt + 2.6 * dt * dt);
    const tHit = (-k.w + Math.sqrt(k.w * k.w + 4 * 2.6 * lieA)) / (2 * 2.6);
    if (dt > tHit) { const b = dt - tHit; th = lieA - .14 * Math.abs(Math.sin(b * 11)) * Math.exp(-b * 6); }
    const slide = Math.min(4, dt * 10);
    return { x: p.x + Math.cos(k.dir) * slide, y: p.y + Math.sin(k.dir) * slide, z: 0, yaw: p.a, tilt: th, tdir: k.dir, age: dt };
  }
  const e = 1 - Math.exp(-dt / S.tau), x = p.x + k.vx * S.tau * e, y = p.y + k.vy * S.tau * e;
  let vz = k.vz, tt = dt, z = 0;
  for (let b = 0; b < 4; b++) { const T = 2 * vz / G; if (tt < T) { z = vz * tt - .5 * G * tt * tt; break; } tt -= T; vz *= .33; if (vz < 8) break; }
  const yaw = p.a + k.spin * .7 * (1 - Math.exp(-dt / .7));
  const settle = Math.min(1, dt / .45), roll = S.lie ? S.lie * (settle * settle * (3 - 2 * settle)) : 0;
  return { x, y, z, yaw, tilt: roll, tdir: k.dir + (k.spin > 0 ? .5 : -.5), age: dt, airborne: z > .5 };
}
export { propOf as propById } from './world.js';

// ---------------------------------------------------------------- fences
// A car goes through a fence segment, which falls flat away from it (hedges get flattened).
// keep: speed the car keeps · brk: impact speed needed (slower and it's a wall in the way)
// dmg: damage at 60 u/s · heat: wanted heat for knocking it down
export const FENCE_SPEC = {
  wood: { keep: .9, spill: 'splinters' }, picket: { keep: .94, spill: 'splinters' }, rail: { keep: .92, spill: 'splinters' },
  chain: { keep: .88 }, hoarding: { keep: .88, spill: 'splinters' }, hedge: { keep: .8, spill: 'leaves' },
  iron: { keep: .8, brk: 60, heat: 1 }, wall: { keep: .55, brk: 90, dmg: .08, heat: 1, spill: 'bricks' }   // brk 60 ≈ 22 km/h, 90 ≈ 32 km/h
};
export const FENCE_RESPAWN = 180;     // seconds a broken fence stays down (if nobody is near)

// Visit each standing fence segment a vehicle's box overlaps: cb(seg, lot, contact) with
// the contact's signed distance along the segment normal (cn) and its overlap (pen).
export function vehicleFenceContacts(v, isBroken, cb) {
  if (AIR.has(v.type) || v.alt > 8 || (v.z !== undefined && v.z > 20 && v.onRoof)) return;
  const s = TYPES[v.type], ca = Math.cos(v.a), sa = Math.sin(v.a), hl = s.length / 2, hw = s.width / 2;
  fencedLotsNear(v.x, v.y, hl + 6, L => {
    for (const g of fenceSegs(L)) {
      const tx = (g.x1 - g.x0) / g.len, ty = (g.y1 - g.y0) / g.len, dx = v.x - g.x0, dy = v.y - g.y0;
      const cn = dx * g.nx + dy * g.ny, ct = dx * tx + dy * ty;
      const en = hl * Math.abs(ca * g.nx + sa * g.ny) + hw * Math.abs(-sa * g.nx + ca * g.ny);
      const et = hl * Math.abs(ca * tx + sa * ty) + hw * Math.abs(-sa * tx + ca * ty);
      if (Math.abs(cn) >= en + 1.2 || ct + et <= 0 || ct - et >= g.len || isBroken(g.key)) continue;
      cb(g, L, { cn, pen: en + 1.2 - Math.abs(cn) });
    }
  });
}
// The car's side of it: through (returns true, after breakIt) or stopped by it.
export function vehicleHitFence(v, g, L, c, breakIt) {
  const F = FENCE_SPEC[L.fence] || FENCE_SPEC.wood, sp = Math.hypot(v.vx, v.vy), into = -(v.vx * g.nx + v.vy * g.ny) * Math.sign(c.cn || 1);
  if (!F.brk || sp >= F.brk) {
    breakIt(g, L, v.vx, v.vy, sp);
    const k = F.keep; v.speed *= k; v.vx *= k; v.vy *= k;
    if (F.dmg) { const d = F.dmg * clamp(sp / 60, .3, 2); v.body = Math.min(1, (v.body || 0) + d * 1.5); if (sp > 220) v.damage = Math.min(1.6, (v.damage || 0) + d / 5); }   // (through a fence: dents; only fast enough to hurt the engine a little)
    return true;
  }
  // too slow: push the car back out and take away its speed into the wall
  const sg = Math.sign(c.cn) || 1; v.x += g.nx * sg * c.pen; v.y += g.ny * sg * c.pen;
  if (into > 0) { v.vx += g.nx * sg * into; v.vy += g.ny * sg * into; v.speed *= .3; }
  return false;
}
export function makeFenceBreak(g, vx, vy, sp, t) {
  // it falls the way the car was going, across the fence line
  const side = Math.sign(vx * g.nx + vy * g.ny) || 1;
  return { key: g.key, t0: +t.toFixed(3), fall: side, w: +clamp(sp / 40, .8, 3.5).toFixed(2) };
}
// How far over a broken segment is at time t (0 standing … 1 flat), with a small bounce.
export function fenceFall(k, t) {
  const dt = Math.max(0, t - k.t0), T = .9 / k.w;
  if (dt >= T) { const b = dt - T; return 1 - .06 * Math.abs(Math.sin(b * 12)) * Math.exp(-b * 7); }
  const f = dt / T; return f * f;
}
