// Port Meridian: how burning cars and explosions look and sound (v25.15, docs/CAR-PHYSICS-DESIGN.md). The rules are the
// engine's (fire.js there): this reads v.fire, v.fuse, v.burnt and v.embers, and hears of an explosion through explode().
// Made by a function given the shared object `game`, like the other modules split from game.js.
import * as W from '#engine/world';
import { vehAxes, vehBaseRaw } from '#engine/physics';
import { SHAPE } from '#engine/car-body';
import { worldPolyOf } from './blaze-shapes.js';

const { TYPES, clamp } = W;
const FLAME = [[255, 240, 178], [255, 176, 66], [236, 96, 24], [120, 38, 16]], MOST = 900;
export const SOUND = 3430;   // how far a bang gets in a second
const mix = (a, b, t) => a + (b - a) * t;
export function flameColour(t) { const k = clamp(t, 0, .999) * (FLAME.length - 1), i = Math.floor(k), f = k - i, A = FLAME[i], B = FLAME[i + 1]; return [0, 1, 2].map(n => mix(A[n], B[n], f)); }

export function createBlaze(game) {
  const { sfx } = game, rnd = Math.random, bits = [], marks = [], flashes = [], late = [];
  let clock = 0;
  const add = o => { if (bits.length >= MOST) bits.shift(); bits.push({ age: 0, seed: rnd() * 6.28, turn: (rnd() - .5) * 2, g: 0, drag: 1.4, ...o }); };
  const flame = (x, y, z, vx, vy, vz, size, life) => add({ kind: 'flame', x, y, z, vx, vy, vz, size, life, grow: -.35 });
  const smoke = (x, y, z, vx, vy, vz, size, life, dark, alpha) => add({ kind: 'smoke', x, y, z, vx, vy, vz, size, life, grow: 2.6, dark, alpha, drag: .7 });
  const spark = (x, y, z, vx, vy, vz, life) => add({ kind: 'spark', x, y, z, vx, vy, vz, life, size: .35, g: -185, drag: .3 });
  // a place on a car, its own x along and y across, on whichever side of it is on top now
  function onTop(v, lx, ly) {
    const X = vehAxes(v), h = SHAPE[v.type].h, up = X.u[2], lz = up > .3 ? h * (Math.abs(lx) > TYPES[v.type].length * .24 ? .62 : .92) : up < -.3 ? 2.5 : h * .5, b = vehBaseRaw(v);
    return { x: v.x + X.f[0] * lx + X.r[0] * ly + X.u[0] * lz, y: v.y + X.f[1] * lx + X.r[1] * ly + X.u[1] * lz, z: b + X.f[2] * lx + X.r[2] * ly + X.u[2] * lz };
  }
  const near = (p, r) => { const c = game.camera; return Math.abs(p.x - c.x) < r && Math.abs(p.y - c.y) < r; };
  function burn(v, dt) {
    const s = TYPES[v.type], k = v.burnt ? clamp(v.embers / 25, 0, 1) * .55 : clamp(.35 + v.fire / (v.fuse || 4), 0, 1.35), big = Math.sqrt(s.length / 44);
    // it starts at the engine and spreads
    const spread = v.burnt ? .4 : clamp(v.fire / 3.5, .08, .42);
    v.flameT = (v.flameT || 0) + dt * 46 * k; v.smokeT = (v.smokeT || 0) + dt * 11 * (.5 + k);
    while (v.flameT > 1) {
      v.flameT--; const q = onTop(v, v.burnt ? (rnd() - .5) * s.length * .8 : s.length * (.33 - rnd() * spread * 1.6), (rnd() - .5) * s.width * .7);
      flame(q.x, q.y, q.z - 1, (v.vx || 0) * .7 + (rnd() - .5) * 8, (v.vy || 0) * .7 + (rnd() - .5) * 8, 22 + rnd() * 26, (3 + rnd() * 3.4) * big * (.55 + .5 * k), .32 + rnd() * .34);
      if (rnd() < .05) spark(q.x, q.y, q.z + 2, (rnd() - .5) * 40, (rnd() - .5) * 40, 50 + rnd() * 50, .5 + rnd() * .5);
    }
    while (v.smokeT > 1) { v.smokeT--; const q = onTop(v, s.length * (.3 - rnd() * spread * 1.4), (rnd() - .5) * s.width * .5); smoke(q.x, q.y, q.z + 6, (v.vx || 0) * .4 + (rnd() - .5) * 7, (v.vy || 0) * .4 + (rnd() - .5) * 7, 24 + rnd() * 14, 4 * big, 2.4 + rnd() * 1.6, 34, .34); }
  }
  function explode(m) {
    const c = game.camera, d = Math.hypot(m.x - c.x, m.y - c.y, (m.z || 0) - c.z), v = W.vehicleById.get(m.id), big = v ? Math.sqrt(TYPES[v.type].length / 44) : 1;
    late.push({ t: d / SOUND, vol: 1 / (1 + (d / 700) ** 1.5), far: clamp(d / 3500, 0, 1), pan: game.panFor(m.x, m.y) });
    if (d > 6000) return;
    const z = m.z + 6; flashes.push({ x: m.x, y: m.y, z: z + 14, t: 0, big }); if (flashes.length > 12) flashes.shift();
    if (Math.abs(W.groundZ(m.x, m.y) - m.z) < 12) { marks.push({ x: m.x, y: m.y, r: 26 * big + rnd() * 8, seed: rnd() * 6, t: 0 }); if (marks.length > 30) marks.shift(); }
    const N = d > 2600 ? .4 : 1;
    for (let i = 0; i < 34 * N; i++) { const a = rnd() * 6.283, e = rnd() * 1.5, s = 40 + rnd() * 125; add({ kind: 'flame', x: m.x + Math.cos(a) * 6, y: m.y + Math.sin(a) * 6, z: z + rnd() * 6, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(a) * Math.cos(e) * s, vz: Math.sin(e) * s + 26, size: (9 + rnd() * 11) * big, life: .45 + rnd() * .65, grow: .9, drag: 3.2, ball: true, heat: (rnd() - .35) * .55 }); }
    for (let i = 0; i < 22 * N; i++) { const a = rnd() * 6.283, s = rnd() * 50; smoke(m.x + Math.cos(a) * 8, m.y + Math.sin(a) * 8, z + rnd() * 22, Math.cos(a) * s, Math.sin(a) * s, 34 + rnd() * 48, (8 + rnd() * 8) * big, 3 + rnd() * 3.4, 22 + rnd() * 26, .5); }
    if (d > 2600) return;
    for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, e = .2 + rnd() * 1.2, s = 90 + rnd() * 210; spark(m.x, m.y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(a) * Math.cos(e) * s, Math.sin(e) * s, .7 + rnd() * 1.1); }
    for (let i = 0; i < 15; i++) { const a = rnd() * 6.283, e = .5 + rnd() * .9, s = 90 + rnd() * 130; add({ kind: 'part', x: m.x, y: m.y, z: z + 4, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(a) * Math.cos(e) * s, vz: Math.sin(e) * s, size: 1 + rnd() * 2.2, life: 7 + rnd() * 5, g: -185, drag: .25, spin: 4 + rnd() * 9, paint: v && i % 3 === 0 ? game.rgbaColor(v.color) : null, trail: i % 4 === 0 }); }
  }
  // sparks from a car sliding on its roof or side
  function scrape(v, dt) {
    const sp = Math.hypot(v.vx, v.vy); if (!v.rb || !(v.rb.up > 0) || sp < 50) return;
    v.sparkT = (v.sparkT || 0) + dt * Math.min(60, sp * .3); const s = TYPES[v.type];
    while (v.sparkT > 1) { v.sparkT--; const x = v.x + (rnd() - .5) * s.length * .7, y = v.y + (rnd() - .5) * s.width * .7; spark(x, y, W.playerGround(x, y, v.z).g + 2.8, v.vx * (.5 + rnd() * .5) + (rnd() - .5) * 60, v.vy * (.5 + rnd() * .5) + (rnd() - .5) * 60, 20 + rnd() * 60, .25 + rnd() * .4); }
  }
  function update(dt) {
    clock += dt; let loud = 0, pan = 0;
    for (const v of W.vehicles) {
      if (v.rb && near(v, 1400)) scrape(v, dt);
      if (v.fire === undefined && !(v.burnt && v.embers > 0)) continue;
      const d = Math.hypot(v.x - game.camera.x, v.y - game.camera.y), l = clamp(1 - d / 900, 0, 1) ** 2 * (v.burnt ? .4 : 1); if (l > loud) { loud = l; pan = game.panFor(v.x, v.y); }
      if (!v.hidden && d < 3200) burn(v, dt);
    }
    sfx.fire?.(loud, pan);
    for (let i = late.length - 1; i >= 0; i--) { const q = late[i]; q.t -= dt; if (q.t <= 0) { late.splice(i, 1); sfx.explosion?.(q.vol, q.far, q.pan); game.shake = Math.min(1, Math.max(game.shake, q.vol * 1.25)); } }
    for (let i = flashes.length - 1; i >= 0; i--) if ((flashes[i].t += dt) > .7) flashes.splice(i, 1);
    for (let i = marks.length - 1; i >= 0; i--) if ((marks[i].t += dt) > 240) marks.splice(i, 1);
    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i]; p.age += dt; if (p.age >= p.life) { bits.splice(i, 1); continue; }
      const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy *= k; p.vz = p.vz * k + p.g * dt; if (p.ball) p.vz += 30 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.g < 0 && p.vz < 0) { const G = W.playerGround(p.x, p.y, p.z), g = G.g + G.surf + .4; if (p.z < g) { p.z = g; p.vz *= -.32; p.vx *= .55; p.vy *= .55; if (p.kind === 'part' && Math.abs(p.vz) < 14) { p.vz = 0; p.still = true; } } }
      if (p.trail && !p.still && rnd() < dt * 26) smoke(p.x, p.y, p.z, 0, 0, 8, 1.6, 1 + rnd() * .6, 40, .3);
      if (p.trail && p.age < 3 && rnd() < dt * 20) flame(p.x, p.y, p.z, 0, 0, 14, 1.6, .3);
    }
  }
  const P = worldPolyOf(game);
  function ground() {   // scorch marks, with the ground's own things
    for (const m of marks) if (near(m, 2600) && game.inFrustum(m.x, m.y, 50)) for (const [k, a] of [[1, .34], [.76, .4], [.46, .5]]) P.scorch(m, m.r * k, a * clamp((240 - m.t) / 40, 0, 1));
  }
  function draw(c) {
    if (!bits.length && !flashes.length) return;
    const list = []; for (const p of bits) if (game.inFrustum(p.x, p.y, 40)) { p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2; if (p.d > 36) list.push(p); }
    list.sort((a, b) => b.d - a.d);
    for (const p of list) {
      const t = p.age / p.life, size = p.size * (p.kind === 'smoke' ? 1 + p.grow * t : 1 + p.grow * t);
      if (p.kind === 'flame') P.flame(c, p, size, flameColour(p.ball ? clamp(t * 1.05 + p.heat, 0, 1) : .1 + t * .95), (1 - t) ** .7 * (p.ball ? .8 : .62));
      else if (p.kind === 'smoke') P.smoke(c, p, size, p.dark, p.alpha * Math.min(1, t * 7) * (1 - t));
      else if (p.kind === 'spark') P.spark(p, 1 - t);
      else P.part(p, clamp((p.life - p.age) / 1.5, 0, 1));
    }
    for (const f of flashes) if (f.t < .22 && game.inFrustum(f.x, f.y, 90)) P.flash(c, f, (34 + f.t * 260) * f.big, (1 - f.t / .22) * .8);
  }
  function lights(out, night, d2, R) {
    for (const f of flashes) { const k = 26 * (1 - f.t / .7) ** 2 * night; if (d2(f.x, f.y) < (R + 500) ** 2) out.push({ x: f.x, y: f.y, z: f.z + 20, reach: 520, fall: 150, r: k, g: .72 * k, b: .4 * k }); }
    for (const v of W.vehicles) if ((v.fire !== undefined || (v.burnt && v.embers > 3)) && !v.hidden && d2(v.x, v.y) < (R + 300) ** 2) {
      const k = (v.burnt ? 1.6 : 3 + Math.min(4, v.fire)) * (.8 + .2 * Math.sin(clock * 17 + v.id) * Math.sin(clock * 11.3 + v.id * 3)) * night; out.push({ x: v.x, y: v.y, z: vehBaseRaw(v) + 24, reach: 300, fall: 60, r: k, g: .55 * k, b: .2 * k });
    }
  }
  return { update, draw, ground, lights, explode, clear() { bits.length = marks.length = flashes.length = late.length = 0; }, get count() { return bits.length; } };
}
