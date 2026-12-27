// Port Meridian: a car as a rigid body (v25.15, docs/CAR-PHYSICS-DESIGN.md).
//
// With all four wheels flat on the ground a car is what it always was: a place, a heading and a speed (stepVehicle in
// physics.js). As soon as that isn't enough (a wheel in the air, a kerb struck sideways, a hard knock, a lorry leaning
// too far) it gets a body, v.rb, and this file moves it: weight, four sprung wheels, tyres that do just what
// stepVehicle's do, and a shell that hits the ground. Nothing here is a special move; a car rolls over because of what
// pushed it. Back on its wheels and calm, it loses the body again.
//
// v.x, v.y, v.z stay the middle of the car's floor and v.a, v.pitch, v.roll its attitude, so whatever reads a car needs
// to know nothing of this. v.vx, v.vy, v.vz are the speed of its weight's middle. v.over: it lies on its roof or side.
import { TYPES, AIR, clamp, angleWrap, playerGround } from './world.js';

export const G = 185;   // (STUNT_G)
// h: its height. cg: how high its weight sits, lower than in life. arm: how far below the weight the tyres' sideways push
// acts. In life that is all of cg, and with the grip these tyres have every car would fall over at the first fast corner;
// a van's, a tow truck's and a lorry's are set so that swerving flat out can put them over. cab: how much of the length the roof runs, and where.
export const SHAPE = {
  compact: { h: 14.5, cg: 5, arm: 1.6, cab: [-.36, .16] }, sport: { h: 12.5, cg: 4.2, arm: 1, cab: [-.3, .1] },
  pickup: { h: 17.5, cg: 6, arm: 2.4, cab: [-.1, .2] }, van: { h: 23, cg: 7.4, arm: 3.3, cab: [-.48, .34] },
  truck: { h: 33, cg: 10.5, arm: 7.6, cab: [-.49, .46] }, bus: { h: 31, cg: 9, arm: 6, cab: [-.49, .48] }, tow: { h: 23, cg: 8, arm: 4.9, cab: [.02, .34] }
};
const K = 190, C = 11, TRAVEL = 2.6, DROOP = G / K;   // the springs, over the mass: a car sits DROOP into them
const RUB = .5, STEP = 1 / 120;
export const KERB = { scrub: .1, trip: .32, from: 220, full: 360 };   // the share of its sideways speed a wheel loses at a kerb, bumping over and tripped; from what speed it trips, and wholly
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function axesOf(a, p, ro) {
  const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(ro), sr = Math.sin(ro), ux = -sp * ca, uy = -sp * sa;
  return { f: [ca * cp, sa * cp, sp], r: [-sa * cr + ux * sr, ca * cr + uy * sr, cp * sr], u: [ux * cr + sa * sr, uy * cr - ca * sr, cp * cr] };
}
// the attitude again from the axes. With the nose straight up or down the heading means nothing: it keeps the last one
function anglesOf(v, B) {
  const { f, r } = B, p = Math.asin(clamp(f[2], -1, 1)), flat = Math.hypot(f[0], f[1]);
  if (flat > .02) v.a = Math.atan2(f[1], f[0]);
  const ca = Math.cos(v.a), sa = Math.sin(v.a), sp = Math.sin(p);
  v.pitch = p; v.roll = Math.atan2(r[0] * -sp * ca + r[1] * -sp * sa + r[2] * Math.cos(p), r[0] * -sa + r[1] * ca); B.a = v.a;
}
function turnBy(B, wx, wy, wz) {   // the axes turned by a small rotation, and made square again
  const n = Math.hypot(wx, wy, wz); if (n < 1e-9) return;
  const k = [wx / n, wy / n, wz / n], c = Math.cos(n), s = Math.sin(n), rot = q => { const x = cross(k, q), d = dot(k, q) * (1 - c); return [q[0] * c + x[0] * s + k[0] * d, q[1] * c + x[1] * s + k[1] * d, q[2] * c + x[2] * s + k[2] * d]; };
  const f = rot(B.f); let r = rot(B.r); const l = Math.hypot(...f); B.f = [f[0] / l, f[1] / l, f[2] / l];
  const d = dot(B.f, r); r = [r[0] - B.f[0] * d, r[1] - B.f[1] * d, r[2] - B.f[2] * d]; const m = Math.hypot(...r); B.r = [r[0] / m, r[1] / m, r[2] / m]; B.u = cross(B.f, B.r);
}
function measures(type) {
  const s = TYPES[type], H = SHAPE[type], L = s.length, W = s.width;
  if (!H.I) {
    const hl = L / 2, hw = W / 2, bx = L * .36, by = W * .43, lo = 2 - H.cg, mid = H.h * .56 - H.cg, top = H.h - H.cg;
    H.I = [(W * W + H.h * H.h) / 12, (L * L + H.h * H.h) / 12, (L * L + W * W) / 12];   // about f, r and u, over the mass
    H.wheels = [[bx, by], [bx, -by], [-bx, by], [-bx, -by]];
    H.shell = [];   // from its weight's middle: bumpers, waist, roof
    for (const x of [hl * .97, -hl * .97]) for (const y of [hw * .92, -hw * .92]) H.shell.push([x, y, lo + 2], [x, y, mid]);
    for (const x of [H.cab[1] * L, H.cab[0] * L]) for (const y of [hw * .78, -hw * .78]) H.shell.push([x, y, top]);
    H.reach = Math.hypot(hl, hw, H.h - H.cg);
  }
  return H;
}
export const hasBody = v => !!v.rb;
export function startBody(v) {
  if (v.rb || AIR.has(v.type) || v.towed || !SHAPE[v.type]) return v.rb || null;
  const X = axesOf(v.a, v.pitch || 0, v.roll || 0);
  v.rb = { ...X, w: [0, 0, 0], a: v.a, calm: 0, rest: 0, over: 0, was: null, up: 0 };
  return v.rb;
}
export function endBody(v) { v.rb = null; v.over = false; }
// what a push of (dx, dy, dz) at a point (from the weight's middle) does to how it turns. All over the mass
function twist(B, I, p, d) {
  const t = cross(p, d), a = dot(t, B.f) / I[0], b = dot(t, B.r) / I[1], c = dot(t, B.u) / I[2];
  for (let k = 0; k < 3; k++) B.w[k] += B.f[k] * a + B.r[k] * b + B.u[k] * c;
}
// Struck from outside: its speed has already been changed by (dx, dy). at: the place it was struck; z: how high above its floor.
// lift: how much of the blow goes upwards, as a bonnet does under a sill. Turning it round is v.spin's, as without a body.
export function strike(v, dx, dy, at, z, lift = 0) {
  const B = startBody(v); if (!B) return;
  const H = measures(v.type), d = Math.hypot(dx, dy); B.rest = 0; B.calm = 0;
  const p = [at.x - v.x - B.u[0] * H.cg, at.y - v.y - B.u[1] * H.cg, z - H.cg], up = d * lift; v.vz = (v.vz || 0) + up;
  const w = B.w[2]; twist(B, H.I, p, [dx, dy, up]); B.w[2] = w;   // (its turn on the flat comes with v.spin)
}
// Does a car on its wheels need a body now? g: the ground at its nose, tail, right, left and middle.
export function unsettled(v, side, push, g) {
  const H = SHAPE[v.type]; if (!H) return false;
  if (Math.abs(side) > 95) return true;                                                          // sliding sideways: a kerb may slow or trip it
  if (Math.abs(push) * H.arm > .8 * G * TYPES[v.type].width * .43) return true;                    // leaning on its outer wheels
  return Math.abs(v.speed) > 45 && (Math.abs(g[0] + g[1] - 2 * g[4]) > 2.2 || Math.abs(g[2] + g[3] - 2 * g[4]) > 2.2);   // the wheels aren't on one plane
}

// One tick. v.speed is how fast its wheels turn, as without a body: drive() is what the engine and brakes make of that; tyre: how fast they bring
// the car to it, and stop it going sideways (a second); turn: how fast its wheels want to turn it; most: the most they can hold it sideways; air: [nose, side], what
// the driver does in the air; awake: a foot on a pedal, so it may not sleep. walls(v, dt): moves it by its speed, against walls. Returns the hardest knock its shell took.
export function stepBody(v, dt, { drive, tyre, turn, most = Infinity, air = null, awake = false, walls }) {
  const B = v.rb, H = measures(v.type), I = H.I, n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n;
  if (v.a !== B.a) turnBy(B, 0, 0, angleWrap(v.a - B.a));   // turned from outside
  if (v.spin) { B.w[2] += v.spin; v.spin = 0; B.rest = 0; }
  let cx = v.x + B.u[0] * H.cg, cy = v.y + B.u[1] * H.cg, cz = v.z + (v.surf || 0) + B.u[2] * H.cg;
  const V = [v.vx, v.vy, v.vz || 0], x0 = cx, y0 = cy, floor = cz - H.cg;
  if (awake && !v.over) B.rest = 0;
  if (B.rest > .6 && Math.hypot(...V) < 1.5) { v.vx = v.vy = v.vz = v.speed = 0; return 0; }   // asleep
  // the ground under a place, asked once a tick and carried along on its slope
  const look = (x, y, z) => { const q = playerGround(x, y, z); return { x, y, z: q.g + q.surf, q }; };
  const mid = look(cx, cy, Math.min(floor, cz - 2) - (v.surf || 0)), base = mid.z, wheels = [];
  for (let i = 0; i < 4; i++) {
    const [a, b] = H.wheels[i], x = cx + B.f[0] * a + B.r[0] * b - B.u[0] * H.cg, y = cy + B.f[1] * a + B.r[1] * b - B.u[1] * H.cg;
    const q = look(x, y, floor - (v.surf || 0)); if (q.z - base > 9 || q.q.g - mid.q.g > 9) q.z = base;   // (a wall, a step: its shell's business)
    wheels.push(q);
  }
  // the plane those four lie in
  const sf = [B.f[0], B.f[1]], lf = Math.hypot(...sf) || 1; sf[0] /= lf; sf[1] /= lf;
  const up = B.u[2] > .5, gf = up ? clamp((wheels[0].z + wheels[1].z - wheels[2].z - wheels[3].z) / (4 * H.wheels[0][0] * lf), -.7, .7) : 0;
  const gr = up ? clamp((wheels[0].z - wheels[1].z + wheels[2].z - wheels[3].z) / (4 * H.wheels[0][1]), -.7, .7) : 0, gx = sf[0] * gf - sf[1] * gr, gy = sf[1] * gf + sf[0] * gr;
  const nl = Math.hypot(gx, gy, 1), N = [-gx / nl, -gy / nl, 1 / nl];
  // a kerb struck by wheels that are sliding sideways: each takes some of that speed off the car, and in a hard, fast slide it
  // is held low down while the car goes on, which is what tips it (v25.18: below KERB.from it only bumps over)
  const slide = V[0] * B.r[0] + V[1] * B.r[1], fast = Math.abs(slide);
  if (up && B.was && fast > 105) for (const i of slide > 0 ? [0, 2] : [1, 3]) {
    const w = wheels[i], o = B.was[i], rise = w.z - o.z - gx * (w.x - o.x) - gy * (w.y - o.y);
    if (rise > 1 && rise < 9) {
      const hard = clamp((fast - KERB.from) / (KERB.full - KERB.from), 0, 1), k = -slide * (KERB.scrub + (KERB.trip - KERB.scrub) * hard), t = -slide * KERB.trip * hard;
      V[0] += B.r[0] * k; V[1] += B.r[1] * k; if (t) twist(B, I, [w.x - cx, w.y - cy, w.z - cz], [B.r[0] * t, B.r[1] * t, 0]);
    }
  }
  B.was = up ? wheels : null;
  let knock = 0, held = 0, touching = false, on = 0;
  if (drive) drive();
  const low = B.u[2] < .93 || cz - base < H.cg * .7 || Math.abs(B.f[2] - gf) > .14;
  const shell = low || B.up > 0 ? H.shell.map(p => { const x = cx + B.f[0] * p[0] + B.r[0] * p[1] + B.u[0] * p[2], y = cy + B.f[1] * p[0] + B.r[1] * p[1] + B.u[1] * p[2], z = cz + B.f[2] * p[0] + B.r[2] * p[1] + B.u[2] * p[2]; if (z > base + 22) return null; const q = look(x, y, Math.max(z - 3, floor) - 3); if (q.z - base > 16) q.z = base; return q; }) : null;
  let dx = 0, dy = 0;
  for (let step = 0; step < n; step++) {
    V[2] -= G * h;
    // springs
    let load = 0; on = 0;
    if (B.u[2] > .25) for (let i = 0; i < 4; i++) {
      const [a, b] = H.wheels[i], p = [0, 1, 2].map(k => B.f[k] * a + B.r[k] * b - B.u[k] * (H.cg + DROOP)), w = wheels[i], gz = w.z + gx * (cx + dx + p[0] - w.x) + gy * (cy + dy + p[1] - w.y), deep = gz - (cz + p[2]);
      if (deep <= 0) continue;
      const s = cross(B.w, p), vn = (V[0] + s[0]) * N[0] + (V[1] + s[1]) * N[1] + (V[2] + s[2]) * N[2], squash = Math.min(deep, TRAVEL);
      let F = (K * squash - C * vn) / 4; if (deep > TRAVEL) F += (900 * (deep - TRAVEL) - 14 * Math.min(0, vn)) / 4;
      if (F <= 0) continue; F = Math.min(F, 60 * G) * h; on++; load += Math.min(2, F / h / (G / 4));   // (a car on its two outer wheels still has all its grip)
      const d = [N[0] * F, N[1] * F, N[2] * F]; V[0] += d[0]; V[1] += d[1]; V[2] += d[2]; twist(B, I, p, d);
    }
    const grip = Math.min(1, load / 4); held += grip / n;
    if (grip > 0) {   // tyres
      const side = [-sf[1], sf[0]], vs = V[0] * side[0] + V[1] * side[1], ds = clamp(-vs * (1 - Math.exp(-h * tyre)), -most * h, most * h) * grip, da = clamp((v.speed - V[0] * sf[0] - V[1] * sf[1]) * (1 - Math.exp(-h * tyre)), -most * h, most * h) * grip;
      const d = [side[0] * ds + sf[0] * da, side[1] * ds + sf[1] * da, 0]; V[0] += d[0]; V[1] += d[1];
      twist(B, I, [-B.u[0] * H.arm, -B.u[1] * H.arm, -B.u[2] * H.arm], [side[0] * ds, side[1] * ds, 0]); twist(B, I, [0, 0, -.5], [sf[0] * da, sf[1] * da, 0]);
      const wu = dot(B.w, B.u), dw = (turn - wu) * (1 - Math.exp(-h * 25 / (1 + 3 * Math.max(0, Math.abs(turn - wu) - .5)))) * grip; for (let k = 0; k < 3; k++) B.w[k] += B.u[k] * dw;
    } else if (!touching) {
      // the wind: a car the right way up and flying forwards is turned a little into its path, nose and all
      const sp = Math.hypot(V[0], V[1], V[2]), wp = dot(B.w, B.r), wr = dot(B.w, B.f), k0 = B.u[2] > .3 ? clamp(sp / 250, 0, 1) : 0;
      let np = 0, nr = 0; if (k0 > .2 && dot(V, B.f) > sp * .6) { np = (3.2 * dot(V, B.u) / sp * -1 - 1.6 * wp) * k0; nr = (-1.2 * wr) * k0; }
      if (air) { np -= air[0] < 0 ? -air[0] * 1.8 : 0; nr -= air[1] * 1.8; }   // and the driver leans it: S lifts the nose, A and D roll it
      for (let k = 0; k < 3; k++) B.w[k] += (B.r[k] * np + B.f[k] * nr) * h;
    }
    // the shell against the ground
    if (shell) for (let turnN = 0; turnN < 2; turnN++) for (let i = 0; i < H.shell.length; i++) {
      const q = shell[i], P = H.shell[i]; if (!q) continue;
      const p = [0, 1, 2].map(k => B.f[k] * P[0] + B.r[k] * P[1] + B.u[k] * P[2]), deep = q.z + gx * (cx + dx + p[0] - q.x) + gy * (cy + dy + p[1] - q.y) - (cz + p[2]); if (deep <= 0) continue;
      touching = true;
      const s = cross(B.w, p), at = [V[0] + s[0], V[1] + s[1], V[2] + s[2]], vn = dot(at, N), sq = d => { const t = cross(p, d); return 1 + dot(t, B.f) ** 2 / I[0] + dot(t, B.r) ** 2 / I[1] + dot(t, B.u) ** 2 / I[2]; };
      if (vn < 0 || deep > .25) {
        const e = vn < -45 ? .22 : 0, J = Math.max(0, (-vn * (1 + e) + Math.min(14, Math.max(0, deep - .2) * 7)) / sq(N)); if (-vn > knock) knock = -vn;
        const tv = [at[0] - N[0] * vn, at[1] - N[1] * vn, at[2] - N[2] * vn], tl = Math.hypot(...tv), d = [N[0] * J, N[1] * J, N[2] * J];
        if (tl > .01) { const t = tv.map(k => k / tl), F = Math.min(RUB * J, tl / sq(t)); for (let k = 0; k < 3; k++) d[k] -= t[k] * F; }
        V[0] += d[0]; V[1] += d[1]; V[2] += d[2]; twist(B, I, p, d);
      }
    }
    // the ceiling of a car park or a tunnel
    if (mid.q.ceil !== undefined && cz + 9 > mid.q.ceil && V[2] > 0) V[2] = 0;
    const wl = Math.hypot(...B.w); if (wl > 11) for (let k = 0; k < 3; k++) B.w[k] *= 11 / wl;
    const f = Math.exp(-h * (touching ? .5 : .12)); for (let k = 0; k < 3; k++) B.w[k] *= f;
    turnBy(B, B.w[0] * h, B.w[1] * h, B.w[2] * h); cz += V[2] * h; dx += V[0] * h; dy += V[1] * h;
  }
  B.up = Math.max(0, touching ? .3 : B.up - dt);
  // along the ground, against walls
  anglesOf(v, B);   // (the wall meets its floor while it stands, and its middle once it lies)
  const lean = H.cg * clamp((B.u[2] - .2) / .4, 0, 1), lx = B.u[0] * lean, ly = B.u[1] * lean; v.x = x0 - lx; v.y = y0 - ly; v.vx = dx / dt; v.vy = dy / dt; const ex = V[0] - v.vx, ey = V[1] - v.vy, real = v.vx * sf[0] + v.vy * sf[1]; v.speed += (real - v.speed) * (1 - Math.min(1, held));
  v.z = Math.max(cz - H.cg, base - 1) - (v.surf || 0); v.air = !on && !touching; const bx = v.vx, by = v.vy, ang = v.a; v.vz = V[2];
  const into = walls ? walls(v, dt) : (v.x += dx, v.y += dy, 0);
  if (into > 0) {   // (it has set v.speed too; the blow at the height of a bumper or, upside down, of whatever is down there)
    const kx = v.vx - bx, ky = v.vy - by, k = Math.hypot(kx, ky) || 1; twist(B, I, [-kx / k * TYPES[v.type].width / 2, -ky / k * TYPES[v.type].width / 2, 4.6 - Math.min(H.cg, 5.4)], [kx, ky, 0]); B.rest = 0;
    if (v.spin) { B.w[2] += v.spin; v.spin = 0; }
    if (v.a !== ang) turnBy(B, 0, 0, angleWrap(v.a - ang));
  } else { v.vx += ex; v.vy += ey; }
  v.x += lx; v.y += ly;
  // never under the ground
  const G1 = look(v.x, v.y, v.z), least = G1.z + 1.5; if (cz < least) { cz = least; if (v.vz < 0) v.vz = 0; }
  v.surf = (v.surf || 0) + (G1.q.surf - (v.surf || 0)) * (1 - Math.exp(-dt * 14)); v.onRoof = !!G1.q.roof;
  anglesOf(v, B); v.x -= B.u[0] * H.cg; v.y -= B.u[1] * H.cg; v.z = cz - B.u[2] * H.cg - v.surf;
  // what it has come to
  const slow = Math.hypot(v.vx, v.vy, v.vz), spin = Math.hypot(...B.w);
  B.over = B.u[2] < .5 && touching && slow < 14 && spin < .8 ? B.over + dt : 0; if (B.over > .35) v.over = true; else if (B.u[2] > .7) v.over = false;
  B.rest = slow < 2.5 && spin < .12 && (touching || on === 4) ? B.rest + dt : 0;
  const flat = on === 4 && !touching && Math.abs(B.f[2] - gf) < .05 && Math.abs(B.r[2] - gr) < .05 && Math.hypot(B.w[0], B.w[1]) < .35 && Math.abs(v.vz - (v.vx * gx + v.vy * gy)) < 9 && Math.abs(v.z - G1.q.g) < 1;
  B.calm = flat ? B.calm + dt : 0;
  return knock;
}
export const settled = v => !!v.rb && v.rb.calm > .3;
