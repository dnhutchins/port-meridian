// Port Meridian — shared vehicle and on-foot physics.
// The browser runs this for instant local prediction; the server runs the very
// same code authoritatively. Input commands carry their own dt so a client can
// replay unacknowledged commands after a correction and land in the same place.
import {
  TYPES, WORLD_LIMIT, clamp, angleWrap, overBlocked, playerGround, groundZ, physGround,
  surfaceOffset, vehCircles, rampAt, roofTop, wallAt, solidAt, AIR, WINGS, AIR_SPEC, specOf, ALT_MAX, waterAt
} from './world.js';

export const STUNT_G = 185;          // gravity in world units/s² (arcade-floaty, ~1.9 g)
import { startBody, endBody, stepBody, settled, unsettled, strike, SHAPE } from './car-body.js';
import { WORLD_TO_METERS } from './index.js';
import { interiorBlocked } from './interiors.js';
export { WORLD_TO_METERS };
// roofs are solid for the plane. Its altitude is measured from the terrain; over a
// building the lowest it can go is the roof (so it can land, taxi and take off up there).
// (v22.4) the edge of the world: an aircraft within 300 m of it, heading out, is turned back inward (towards its
// heading mirrored off the edge) at up to 1.2 radians a second; the clamp at LIM still holds whatever it does
export const EDGE_TURN = 3000;
export function edgeTurn(v, dt) {
  const dx = LIM - Math.abs(v.x), dy = LIM - Math.abs(v.y); if (Math.min(dx, dy) > EDGE_TURN) return false;
  const ox = dx <= EDGE_TURN ? Math.sign(v.x) : 0, oy = dy <= EDGE_TURN ? Math.sign(v.y) : 0, hx = Math.cos(v.a), hy = Math.sin(v.a);
  if (hx * ox + hy * oy <= 0) return false;
  const d = angleWrap(Math.atan2(oy ? -hy : hy, ox ? -hx : hx) - v.a), st = Math.sign(d || 1) * Math.min(Math.abs(d), 1.2 * dt);
  const c = Math.cos(st), sn = Math.sin(st), vx = v.vx; v.a += st; v.vx = vx * c - v.vy * sn; v.vy = vx * sn + v.vy * c;
  return true;
}
export function planeFloor(x, y) { const t = roofTop(x, y); return t > -Infinity ? Math.max(0, t + 1.3 - groundZ(x, y)) : 0; }
export function planeHeight(v) { return (v.alt || 0) - planeFloor(v.x, v.y); }
// Where someone on foot is standing (absolute height of their feet), and where a vehicle's floor is.
export function footZ(P) { return P.z ?? groundZ(P.x, P.y); }
export function vehicleFloorZ(v) { return AIR.has(v.type) ? groundZ(v.x, v.y) + (v.alt || 0) : (v.z ?? groundZ(v.x, v.y)) - (v.rb ? (1 - v.rb.u[2]) * SHAPE[v.type].cg : 0); }   // (upside down, its floor is on top)
export const KMH_PER_WORLD_SPEED = WORLD_TO_METERS * 3.6;
export const CMD_MAX_DT = 1 / 20;    // longer frames are split into several commands

export const NEUTRAL_CMD = Object.freeze({ f: 0, s: 0, h: 0, run: false, hb: false, dn: false });

export function vehAxes(v) {
  const ca = Math.cos(v.a), sa = Math.sin(v.a), p = v.pitch || 0, ro = v.roll || 0;
  const cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(ro), sr = Math.sin(ro);
  const ux = -sp * ca, uy = -sp * sa, uz = cp;
  return { f: [ca * cp, sa * cp, sp], r: [-sa * cr + ux * sr, ca * cr + uy * sr, uz * sr], u: [ux * cr + sa * sr, uy * cr - ca * sr, uz * cr] };
}
export function vehBaseRaw(v) {
  return AIR.has(v.type) ? groundZ(v.x, v.y) + (v.alt || 0) : (v.z !== undefined ? v.z + (v.surf || 0) : groundZ(v.x, v.y));
}
export function initVehicleZ(v) {
  v.z = physGround(v.x, v.y); v.vz = 0; v.surf = surfaceOffset(v.x, v.y);
  v.pitch = v.pitch || 0; v.roll = v.roll || 0; v.air = false; v.airT = 0;
}
const LIM = WORLD_LIMIT - 1000;
// The stunt ramp a car just left (its id; -1 for none), for jump records.
function rampIndexAt(x, y) { const r = rampAt(x, y, 24); return r ? r.id : -1; }

// Pitch/roll from four ground samples under the wheels (springy suspension feel).
// A parked car that hasn't moved has settled within a couple of seconds; after that its ground
// samples would only repeat themselves, so they're skipped until it moves (hundreds of parked
// cars in a metro sampled the ground under four wheels every tick).
const SETTLED = new WeakMap(), SETTLE_TICKS = 75;
// tiltDt: the step for pitch and roll (0: leave them this tick; the sim tilts far-off traffic every
// fourth tick, with four ticks' worth of smoothing). Height always follows the ground.
export function updateAttitude(v, dt, driven, tiltDt = dt) {
  if (AIR.has(v.type) || v.towed || v.rb) return null;
  if (v.z === undefined) initVehicleZ(v);
  if (!driven) {
    let st = SETTLED.get(v);
    if (!st) SETTLED.set(v, st = { x: NaN, y: NaN, a: NaN, z: NaN, n: 0 });
    if (st.x === v.x && st.y === v.y && st.a === v.a && st.z === v.z && !v.air && !v.speed) { if (++st.n > SETTLE_TICKS) return null; }
    else { st.x = v.x; st.y = v.y; st.a = v.a; st.n = 0; }   // parked: rest on whatever is under it (a roof it was left on, or the ground)
    const G = v.z === undefined ? { g: physGround(v.x, v.y), surf: surfaceOffset(v.x, v.y) } : playerGround(v.x, v.y, v.z);
    v.z = G.g; v.surf += (G.surf - v.surf) * (1 - Math.exp(-dt * 14));
    st.z = v.z;
  }
  if (v.air || !tiltDt) return null;
  const k = 1 - Math.exp(-tiltDt * 9);
  const s = TYPES[v.type], lf = s.length * .36, lw = s.width * .45, ca = Math.cos(v.a), sa = Math.sin(v.a);
  const gs = driven ? (x, y) => { const G = playerGround(x, y, v.z); return G.g + G.surf; } : groundZ;
  const zF = gs(v.x + ca * lf, v.y + sa * lf), zB = gs(v.x - ca * lf, v.y - sa * lf), zR = gs(v.x - sa * lw, v.y + ca * lw), zL = gs(v.x + sa * lw, v.y - ca * lw);
  v.pitch += (clamp(Math.atan2(zF - zB, 2 * lf), -.6, .6) - v.pitch) * k;
  v.roll += (clamp(Math.atan2(zR - zL, 2 * lw), -.5, .5) - v.roll) * k;
  return [zF, zB, zR, zL, v.z + v.surf];
}

// A car on its wheels rides the surface. Where the ground falls away faster than gravity can follow (ramp lips, crests,
// roof edges) it leaves it, and from there on it is a body (car-body.js).
function verticalPhysics(v, dt) {
  const G = playerGround(v.x, v.y, v.z);
  v.onRoof = !!G.roof; v.surf += (G.surf - v.surf) * (1 - Math.exp(-dt * 14));
  const zb = v.z + v.vz * dt - .5 * STUNT_G * dt * dt;
  if (zb > G.g + .6 && Math.abs(v.speed) > 60 && startBody(v)) return;
  v.vz = clamp((G.g - v.z) / dt, -400, 400); v.z = G.g;
}
// A tick of a car that is a body: the driver's half (cmd) is what the engine, the brakes and the wheel ask of it
const COASTING = {  tyre: 6, turn: 0, most: 700, walls: (v, dt) => moveAgainstWalls(v, dt) };
function bodyTick(v, dt, how, hooks) {
  const was = v.air, vz = v.vz || 0, knock = stepBody(v, dt, how), G = playerGround(v.x, v.y, v.z);
  if (v.air) {
    if (!was) { v.airT = 0; v.airX = v.x; v.airY = v.y; v.airMax = 0; v.airRamp = rampIndexAt(v.x - v.vx * dt * 2, v.y - v.vy * dt * 2); }
    v.airT += dt; v.airMax = Math.max(v.airMax, v.z - G.g);
  } else if (was && v.airT > .12) {
    const impact = Math.max(0, -vz);
    if (impact > 175) applyCrash(v, impact * .45, hooks);
    hooks?.land?.(v, { airT: v.airT, impact, ramp: v.airRamp ?? -1, dist: Math.hypot(v.x - v.airX, v.y - v.airY), height: v.airMax, x: v.x, y: v.y, z: G.g + G.surf, over: v.rb.u[2] < .5 });
  }
  if (knock > 60 && !(v.bumpCooldown > 0)) { if (knock > 130) applyCrash(v, knock * .8, hooks); else { crashDamage(v, knock * .6); hooks?.scrape?.(v, knock * .6); } v.bumpCooldown = .25; }
  if (settled(v)) { endBody(v); v.air = false; const Q = playerGround(v.x, v.y, v.z); v.z = Q.g; }
}
// A car nobody drives (parked, abandoned, knocked out of the traffic)
export function stepLoose(v, dt) {
  if (v.rb) { v.bumpCooldown = (v.bumpCooldown || 0) - dt; v.speed *= Math.exp(-dt * 2.6); bodyTick(v, dt, COASTING, null); return; }
  moveAgainstWalls(v, dt);
}
// Two kinds of damage. Every knock dents the body (v.body, 0..1: paint, panels; looks only). Only a
// hard hit reaches the engine (v.damage, which slows the car and at 1 wrecks it): a sideswipe or a
// soft bounce off a kerb or another car costs nothing under the bonnet, a hard one about a fifth of
// what it used to, and the hardest more than that.
export const CRASH_HARD = 150;
export function crashDamage(v, power) {
  v.body = Math.min(1, (v.body || 0) + power / 2400);
  if (power > CRASH_HARD) v.damage += power / 5500 * (1 + (power - CRASH_HARD) / 400);
}
export function applyCrash(v, power, hooks) {
  crashDamage(v, power);
  hooks?.crash?.(v, power);
}

// ---- walls (v23.6) ----------------------------------------------------------------------------
// A vehicle against buildings is a row of circles along its body (vehCircles), so its paint meets the wall. Parking decks,
// stations and a vehicle in the air keep the one circle round its middle that their gates and lanes were measured for.
function bodyBlocked(v, s, x, y, a, touching = null) {
  const c = solidAt(x, y, s.length * .42, s.width * .45, v.z, 2, v.type === 'bus' || v.type === 'truck');
  if (c && (v.air || c.deck || c.st)) return true;
  let hit = false;
  if (!v.air) for (const q of vehCircles({ type: v.type, x, y, a })) {
    if (solidAt(q.x, q.y, q.r / .78, 0, v.z, 2, false, true) || overBlocked(q.x, q.y, q.r, v.z)) { hit = true; if (!touching) break; touching.push(q); }
  }
  return hit || playerGround(x, y, v.z).g - v.z > 7;   // side or back of a ramp
}
// Which way the wall faces: the free side of a ring of places round the body (null: free or solid all round)
const RING = 32;
function wallNormal(v, s, x, y, a) {
  for (const h of [1.5, 4, 9]) {
    let nx = 0, ny = 0;
    for (let i = 0; i < RING; i++) { const c = Math.cos(i / RING * 2 * Math.PI), q = Math.sin(i / RING * 2 * Math.PI); if (bodyBlocked(v, s, x + c * h, y + q * h, a)) { nx -= c; ny -= q; } }
    const l = Math.hypot(nx, ny); if (l > .5) return { x: nx / l, y: ny / l };
  }
  return null;
}
const addSpin = (v, w) => { v.spin = clamp((v.spin || 0) + w, -3, 3); };
const spinInertia = s => (s.length * s.length + s.width * s.width) / 12;   // (over the mass)
// The wall pushes back at the place that touches it: the speed into it comes back (softer the harder the hit: the bodywork
// folds), the speed along it is kept but for the scraping, and a push off the middle turns the vehicle. Returns the speed into the wall.
function pushBack(v, s, n, at) {
  const vn = v.vx * n.x + v.vy * n.y; if (vn >= 0) return 0;
  const fx = Math.cos(v.a), fy = Math.sin(v.a), soft = k => clamp(k / .15, -1, 1);
  let px, py;
  if (at.length) { px = at.reduce((t, q) => t + q.x - v.x, 0) / at.length; py = at.reduce((t, q) => t + q.y - v.y, 0) / at.length; }
  else { const f = -soft(fx * n.x + fy * n.y) * s.length / 2, r = -soft(-fy * n.x + fx * n.y) * s.width / 2; px = fx * f - fy * r; py = fy * f + fx * r; }
  const l = px * n.y - py * n.x, k2 = spinInertia(s), into = -vn, e = into < 15 ? 0 : .12 + .28 * Math.exp(-into / 110);
  const J = Math.max(0, into - (v.spin || 0) * l) * (1 + e) / (1 + l * l / k2), out = Math.max(vn + J, into * e * .5);
  const tx = -n.y, ty = n.x, vt = v.vx * tx + v.vy * ty, along = vt - Math.sign(vt) * Math.min(Math.abs(vt), .25 * (out - vn));
  v.vx = n.x * out + tx * along; v.vy = n.y * out + ty * along; v.speed = v.vx * fx + v.vy * fy;
  addSpin(v, l * J / k2);
  return into;
}
// Moves a car or lorry by its velocity and turns it by its spin, against walls. a0: its heading before this step's steering.
// Returns the hardest speed into a wall (0: touched nothing).
export function moveAgainstWalls(v, dt, a0 = v.a) {
  const s = TYPES[v.type]; let worst = 0, left = dt;
  if (v.z === undefined) initVehicleZ(v);
  if (v.spin) { v.a = angleWrap(v.a + v.spin * dt); v.spin *= Math.exp(-dt * 7); if (Math.abs(v.spin) < .01) v.spin = 0; }
  let free = (x, y, a) => !bodyBlocked(v, s, x, y, a);
  if (!free(v.x, v.y, v.a)) {   // turned into the wall beside it: pushed off it, or if there is no room, not turned
    const at = []; bodyBlocked(v, s, v.x, v.y, v.a, at);
    const n = wallNormal(v, s, v.x, v.y, v.a); let k = 0;
    if (n) { worst = pushBack(v, s, n, at); while (k < 8 && !free(v.x + n.x * k, v.y + n.y * k, v.a)) k += .5; }
    if (n && k < 8) { v.x += n.x * k; v.y += n.y * k; }
    else if (free(v.x, v.y, a0)) { v.a = a0; v.spin = 0; }
    else {   // its nose or tail is deep in one (it was put there, or saved there before v23.6): it can drive out, held only at its middle; and that too, if it must
      const mid = (x, y) => !solidAt(x, y, s.length * .42, s.width * .45, v.z, 2, v.type === 'bus' || v.type === 'truck') && playerGround(x, y, v.z).g - v.z <= 7;
      free = mid(v.x, v.y) ? mid : () => true;
    }
  }
  for (let i = 0; i < 4 && left > 1e-5; i++) {
    const dx = v.vx * left, dy = v.vy * left;
    if (free(v.x + dx, v.y + dy, v.a)) { v.x += dx; v.y += dy; break; }
    let lo = 0, hi = 1; for (let j = 0; j < 7; j++) { const m = (lo + hi) / 2; if (free(v.x + dx * m, v.y + dy * m, v.a)) lo = m; else hi = m; }
    const at = [], hx = v.x + dx * hi, hy = v.y + dy * hi; bodyBlocked(v, s, hx, hy, v.a, at);
    for (const q of at) { q.x -= dx * (hi - lo); q.y -= dy * (hi - lo); }
    v.x += dx * lo; v.y += dy * lo; left *= 1 - lo;
    const sp = Math.hypot(dx, dy) || 1, n = wallNormal(v, s, hx, hy, v.a) || { x: -dx / sp, y: -dy / sp };
    worst = Math.max(worst, pushBack(v, s, n, at));
    for (const k of [.25, .05]) if (free(v.x + n.x * k, v.y + n.y * k, v.a)) { v.x += n.x * k; v.y += n.y * k; break; }   // a hair off it, or it hangs on a corner it is sliding round
  }
  v.x = clamp(v.x, -LIM, LIM); v.y = clamp(v.y, -LIM, LIM);
  return worst;
}

// One input command for a player driving a vehicle.
// weather: wet roads (0..1) cost traction and braking. Set every tick from the shared
// weather (weatherAt) by the server sim and by client prediction alike.
let WET = 0;
export function setWetness(w) { WET = clamp(+w || 0, 0, 1); }
export function getWetness() { return WET; }
const traction = (v, cmd) => (v.type === 'bus' || v.type === 'truck' ? 4.1 : cmd.hb ? 2.2 : 6.2) * (1 - .32 * WET);   // how fast the tyres stop it going sideways
// What the pedals make of a car's speed on the ground
function pedals(v, s, forward, cond, maxSp, cmd, dt, hooks) {
  if (v.damage >= 1) { v.throttle = 0; if (forward !== 0) hooks?.dead?.(v); }
  if (v.throttle > .015) v.speed = clamp(v.speed + s.acc * v.throttle * dt * (.6 + .4 * cond), -70, maxSp);
  else if (v.throttle < -.015) v.speed = clamp(v.speed + s.acc * 1.22 * (1 - .2 * WET) * v.throttle * dt, -95, maxSp);
  else v.speed *= Math.exp(-dt * .42);
  if (v.speed > maxSp) v.speed += (maxSp - v.speed) * (1 - Math.exp(-dt * 2));
  if (cmd.run) v.speed *= Math.exp(-dt * 2.8 * (1 - .2 * WET));
  if (cmd.hb) v.speed *= Math.exp(-dt * 7 * (1 - .25 * WET));
  // fording: anything deeper than the wheels drags a driven car down to a crawl (no swimming)
  if (!v.ai) { const w = waterAt(v.x, v.y); if (w && w.kind !== 'playa') { const depth = w.z - (v.z ?? groundZ(v.x, v.y)); if (depth > 4) { v.speed *= Math.exp(-dt * Math.min(2.6, depth * .11)); v.wading = depth; } else v.wading = 0; } else v.wading = 0; }
}
export function stepVehicle(v, cmd, dt, hooks) {
  const s = specOf(v);
  const ease = (value, target, response) => value + (target - value) * (1 - Math.exp(-dt * response));
  if (v.z === undefined) initVehicleZ(v);
  let side = 0, push = 0;
  const a0 = v.a, forward = clamp(+cmd.f || 0, -1, 1), steerInput = clamp(+cmd.s || 0, -1, 1);
  const cond = clamp(1 - v.damage, 0, 1), maxSp = s.max * (.45 + .55 * cond);
  v.throttle = ease(v.throttle, forward, forward === 0 ? 14 : 5.5);
  v.steer = ease(v.steer, steerInput, 8.5);
  v.handbrake = !!cmd.hb;
  if (v.rb) {   // (v25.15)
    const on = clamp(1 - Math.abs(v.rb.w[2]) / 6, 0, 1), sf = .16 + Math.min(1, Math.abs(v.speed) / 220) * .78, turn = v.steer * s.turn * sf * (v.speed < 0 ? -1 : 1), loose = clamp(Math.abs(v.rb.w[2] - turn) - .4, 0, 1);
    bodyTick(v, dt, {
      drive: v.air || v.over ? null : () => { pedals(v, s, forward, cond, maxSp, cmd, dt, hooks); v.speed -= STUNT_G * Math.sin(v.pitch) * dt * .6; },
      tyre: traction(v, cmd) * (1 - .75 * loose), turn, air: [forward, steerInput * on], awake: forward !== 0, walls: moveAgainstWalls
    }, hooks);
    if (!v.air && !v.over) { hooks?.props?.(v); hooks?.fences?.(v); }
    v.bumpCooldown -= dt; return;
  }
  const air = AIR.has(v.type), A = air ? AIR_SPEC[v.type] : null, g0 = air ? groundZ(v.x, v.y) : 0;
  const flying = air && (v.alt || 0) - planeFloor(v.x, v.y) > 2;
  if (air && WINGS.has(v.type)) {
    // W/S move the throttle lever, and it stays where you leave it: throttle up, then cruise
    if (forward > 0) v.thr = Math.min(1, (v.thr || 0) + A.lever * dt);
    else if (forward < 0) v.thr = Math.max(0, (v.thr || 0) - A.lever * dt);
    v.throttle = v.thr || 0;
    let target = (v.thr || 0) * s.max, acc = s.acc;
    if (A.low && (v.alt || 0) - planeFloor(v.x, v.y) < A.low.h) {   // (v20.4) near the ground: no faster than its low limit, but it keeps what it has
      acc = A.low.acc; target = Math.min(target, Math.max(A.low.max, Math.min(v.speed, target)));
    }
    if (!flying && !(v.thr > 0) && forward < 0) v.speed = Math.max(-45, v.speed - 220 * dt);   // wheel brakes, then a slow reverse taxi
    else if (v.speed < target) v.speed = Math.min(target, v.speed + acc * dt);
    else v.speed = Math.max(target, v.speed - A.drag * (flying ? 1 : 2.5) * dt);
    if (cmd.run) v.speed *= Math.exp(-dt * 1.6);
    const steerFactor = .2 + Math.min(1, Math.abs(v.speed) / 210) * .8;
    v.a = angleWrap(v.a + v.steer * s.turn * steerFactor * dt * (v.speed < 0 ? -1 : 1));
    const floor = planeFloor(v.x, v.y), top = Math.max(A.ceiling, floor + 300);
    if (v.alt < floor) v.alt = floor;
    const lift = v.speed > A.lift;
    if (cmd.hb && lift && v.alt < top) v.alt = Math.min(v.alt + A.climb * dt, top);
    if (cmd.dn) v.alt = Math.max(floor, v.alt - A.dive * dt);
    // level flight holds its height; below stall speed it sinks, faster the slower it goes
    if (v.alt > floor && v.speed < A.stall) v.alt = Math.max(floor, v.alt - (22 + 60 * (1 - Math.max(0, v.speed) / A.stall)) * dt);
    const h = v.alt - floor, climb = cmd.hb && lift ? .16 : (cmd.dn && h > 0 ? -.13 : 0);
    v.pitch = ease(v.pitch || 0, h > 2 ? climb : 0, 3);
    // bank into the turn: steering toward the right-hand wing (+steer turns that way) drops that wing
    v.roll = ease(v.roll || 0, h > 4 ? -v.steer * .42 * Math.min(1, Math.abs(v.speed) / 250) : 0, 3);
  } else if (air) {
    // helicopter: lift off with SPACE, W/S fly forward and back, A/D turn on the spot, X descends;
    // it hovers where you leave it. On the ground it doesn't roll about.
    const floor = planeFloor(v.x, v.y), top = Math.max(A.ceiling, floor + 300);
    if (v.alt < floor) v.alt = floor;
    if (cmd.hb && v.alt < top) v.alt = Math.min(v.alt + A.climb * dt, top);
    if (cmd.dn) v.alt = Math.max(floor, v.alt - A.dive * dt);
    const h = v.alt - floor, up = h > 2 || cmd.hb;
    v.throttle = up ? 1 : 0;
    const target = up ? (forward >= 0 ? forward * s.max : forward * s.max * .4) : 0;
    v.speed = ease(v.speed, target, forward ? 1.1 : .7);
    v.a = angleWrap(v.a + v.steer * s.turn * (up ? 1 : 0) * dt);
    v.pitch = ease(v.pitch || 0, h > 2 ? -.2 * v.speed / s.max : 0, 2.5);
    v.roll = ease(v.roll || 0, h > 2 ? -v.steer * .22 * (.3 + .7 * Math.min(1, Math.abs(v.speed) / 200)) : 0, 3);
  } else {
    pedals(v, s, forward, cond, maxSp, cmd, dt, hooks);
    v.speed -= STUNT_G * Math.sin(v.pitch || 0) * dt * .6;           // hills slow you down / speed you up
    const steerFactor = .16 + Math.min(1, Math.abs(v.speed) / 220) * .78;
    v.a = angleWrap(v.a + v.steer * s.turn * steerFactor * dt * (v.speed < 0 ? -1 : 1));
  }
  if (!v.air) {
    const grip = air ? (v.type === 'heli' ? 3 : 7.5) : traction(v, cmd), blend = 1 - Math.exp(-dt * grip * (1 - .75 * clamp(Math.abs(v.spin || 0), 0, 1)));   // (v23.6: knocked round, the tyres slide)
    v.vx += (Math.cos(v.a) * v.speed - v.vx) * blend; v.vy += (Math.sin(v.a) * v.speed - v.vy) * blend;
    if (!air) { side = v.vy * Math.cos(v.a) - v.vx * Math.sin(v.a); push = side * grip; }
  }
  if (air) edgeTurn(v, dt);   // (v22.4)
  if (air) {
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt, blocked = !!wallAt(nx, ny, Math.max(A.r + 2, 25) * .78, groundZ(nx, ny) + v.alt);   // a wall only below the roofline
    if (blocked) {
      const impact = Math.hypot(v.vx, v.vy);
      v.speed *= -.16; v.vx *= .08; v.vy *= .08;
      if (impact > 90) applyCrash(v, impact * .75, hooks);
      else if (v.bumpCooldown <= 0) { hooks?.blocked?.(v); v.bumpCooldown = .8; }
    } else { v.y = clamp(ny, -LIM, LIM); v.x = clamp(nx, -LIM, LIM); }
  } else {
    // (v23.6) what counts is the speed into the wall, not along it: a crash, a scrape, or just in the way
    const n0 = { x: v.vx, y: v.vy }, into = moveAgainstWalls(v, dt, a0);
    if (into > 90) {
      applyCrash(v, into * .75, hooks); v.bumpCooldown = .3;
      if (into > 130) { const dx = v.vx - n0.x, dy = v.vy - n0.y, d = Math.hypot(dx, dy) || 1, w = s.width / 2; strike(v, dx, dy, { x: v.x - dx / d * w, y: v.y - dy / d * w }, 4.6, 0); }   // (v25.15)
    }
    else if (into > 0 && v.bumpCooldown <= 0) {
      if (into > 20) { crashDamage(v, into * .75); hooks?.scrape?.(v, into * .75); v.bumpCooldown = .3; }
      else if (Math.hypot(v.vx, v.vy) < 20 && forward !== 0) { hooks?.blocked?.(v); v.bumpCooldown = .8; }
    }
  }
  if (air) {
    // in the air it keeps its height above sea level, so hills rise to meet it; fly into one
    // fast and it hurts
    const f = planeFloor(v.x, v.y);
    if (flying) v.alt += g0 - groundZ(v.x, v.y);
    if (v.alt < f) { if (flying && f - v.alt > 4 && Math.hypot(v.vx, v.vy) > 140) { applyCrash(v, Math.hypot(v.vx, v.vy) * .6, hooks); v.speed *= .35; v.vx *= .35; v.vy *= .35; } v.alt = f; }
    v.alt = Math.min(v.alt, ALT_MAX); v.onRoof = f > 0 && v.alt - f < 2;
  }
  if (!v.air && hooks?.props) hooks.props(v);                      // street furniture
  if (!v.air && hooks?.fences) hooks.fences(v);                    // garden fences, hedges, walls
  if (!air && !v.rb) { verticalPhysics(v, dt); const g = updateAttitude(v, dt, true); if (g && unsettled(v, side, push, g)) startBody(v); }
  v.bumpCooldown -= dt;
}

// One input command on foot. Movement is relative to the camera heading cmd.h.
// On foot: 3 m/s walk, 6.2 m/s run (10 world units = 1 m).
export const FOOT_WALK = 62, FOOT_RUN = 115,   // (v17.5: walking is a brisk jog, 6.2 m/s; running a sprint, 11.5 m/s)
  CHUTE_SINK = 45, CHUTE_STEER = 75;
// Animation phase per second for a given ground speed: stride lengthens as you speed up,
// so a run is long bounding steps rather than a fast shuffle. One phase cycle = two steps.
export const strideRate = sp => sp * 2 * Math.PI / (14 + 24 * Math.max(0, Math.min(1, (sp - 18) / 44)) + 16 * Math.max(0, Math.min(1, (sp - 62) / 53)));   // (a sprint lengthens the stride)
// (v22.14) a heading turned toward `to`: quickly at first, then settling, never faster than `max` radians a second
export function turnToward(a, to, dt, max = 9) {
  const d = angleWrap(to - a); return angleWrap(a + clamp(d * (1 - Math.exp(-dt * 11)), -max * dt, max * dt));
}
// cmd.turn (v22.14, the third-person view): the body turns toward where you walk and goes where it faces, and standing
// still it keeps its heading. Without it (first person) it faces the view and steps sideways.
export function stepFoot(P, cmd, dt, hooks) {
  const forward = clamp(+cmd.f || 0, -1, 1), strafe = clamp(+cmd.s || 0, -1, 1), heading = Number.isFinite(cmd.h) ? cmd.h : P.a;
  if (!cmd.turn || !Number.isFinite(P.a)) P.a = angleWrap(heading);
  let mx = Math.cos(heading) * forward - Math.sin(heading) * strafe, my = Math.sin(heading) * forward + Math.cos(heading) * strafe;
  let mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
  if (cmd.turn && mag > .02) {
    const to = Math.atan2(my, mx); P.a = turnToward(P.a, to, dt, P.chute ? 2.5 : 9);
    if (!P.chute) { const go = mag * clamp(.25 + .75 * Math.cos(angleWrap(to - P.a)), 0, 1); mx = Math.cos(P.a) * go; my = Math.sin(P.a) * go; }   // round first, then off
  } else if (cmd.face) P.a = turnToward(P.a, heading, dt, 5);   // (v22.15) turned to face someone (the sim's own: queueCmds never passes it)
  const chute = !!P.chute, maxSpeed = chute ? CHUTE_STEER : cmd.run ? FOOT_RUN : FOOT_WALK, moving = mag > 0, blend = 1 - Math.exp(-dt * (chute ? .9 : moving ? 9.5 : 12.5));
  P.vx += (mx * maxSpeed - P.vx) * blend; P.vy += (my * maxSpeed - P.vy) * blend;
  // people have a height (P.z, feet). A roof is a floor once you're up on it; below its
  // roofline a building is a wall; walk off an edge and you drop. P.z undefined = on the ground.
  const nx = P.x + P.vx * dt, ny = P.y + P.vy * dt, z0 = footZ(P);
  const under = (x, y) => { const G = playerGround(x, y, z0); return G.g + G.surf; };
  const wall = (x, y) => !!solidAt(x, y, 10, 9, z0, 6) || overBlocked(x, y, 5, z0);
  if (!wall(nx, P.y) && under(nx, P.y) - z0 < 7) P.x = clamp(nx, -LIM, LIM); else P.vx = 0;
  if (!wall(P.x, ny) && under(P.x, ny) - z0 < 7) P.y = clamp(ny, -LIM, LIM); else P.vy = 0;
  { const C = playerGround(P.x, P.y, z0).conv;   // an escalator carries you along
    if (C) { const cx = P.x + C.x * dt, cy = P.y + C.y * dt; if (!wall(cx, cy) && Math.abs(under(cx, cy) - z0) < 7) { P.x = cx; P.y = cy; } } }
  const g = under(P.x, P.y);
  if (z0 > g + .5) {
    // under a parachute the fall settles to about 4.5 m/s and WASD steers the drift
    const v0 = P.vz || 0;
    P.vz = !chute ? v0 - STUNT_G * dt : v0 < -CHUTE_SINK ? -CHUTE_SINK + (v0 + CHUTE_SINK) * Math.exp(-dt * 2.5) : Math.max(v0 - STUNT_G * dt, -CHUTE_SINK);
    P.z = z0 + P.vz * dt; if (P.z <= g) { P.z = g; P.vz = 0; P.chute = false; }
  }
  else { P.z = g; P.vz = 0; P.chute = false; }
  if (hooks?.footProps) hooks.footProps(P);
}

// Inside a building (v20.0): you walk its own floor (P.ix, P.iy, facing P.ia) a little slower than
// in the street; your place in the world (P.x, P.y) stays just inside its door.
export function stepInside(P, cmd, dt) {
  const I = P.inside.I; if (!I) return;
  const forward = clamp(+cmd.f || 0, -1, 1), strafe = clamp(+cmd.s || 0, -1, 1), heading = Number.isFinite(cmd.h) ? cmd.h : -3 * Math.PI / 4;
  let mx = Math.cos(heading) * forward - Math.sin(heading) * strafe, my = Math.sin(heading) * forward + Math.cos(heading) * strafe;
  let mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
  // heading for the front wall near the way out: drawn into the doorway, not into the wall beside it
  // (v21.25: whichever doorway, in whichever wall)
  let near = null, nOff = 40;   // the nearest doorway along its wall, of those you're heading for
  for (const e of I.exits) {
    const toward = mx * e.nx + my * e.ny, off = (P.ix - e.x) * e.ny - (P.iy - e.y) * e.nx, gap = (e.x - P.ix) * e.nx + (e.y - P.iy) * e.ny;
    if (toward > .3 && gap < 40 && Math.abs(off) < nOff) { near = { e, toward, off }; nOff = Math.abs(off); }
  }
  if (near) {
    const { e, toward, off } = near, side = clamp(-off / 8, -1, 1) * .9, fwd = Math.max(toward, .7);   // along the wall toward the doorway's middle, and on through it
    mx = e.nx * fwd + e.ny * side; my = e.ny * fwd - e.nx * side; mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
  }
  const maxSpeed = cmd.run ? FOOT_RUN * .7 : FOOT_WALK * .75, blend = 1 - Math.exp(-dt * (mag > 0 ? 11 : 14));
  P.ivx = (P.ivx || 0) + (mx * maxSpeed - (P.ivx || 0)) * blend; P.ivy = (P.ivy || 0) + (my * maxSpeed - (P.ivy || 0)) * blend;
  const nx = clamp(P.ix + P.ivx * dt, -20, I.L + 20), ny = clamp(P.iy + P.ivy * dt, -20, I.D + 20);
  if (!interiorBlocked(I, nx, P.iy)) P.ix = nx; else P.ivx = 0;
  if (!interiorBlocked(I, P.ix, ny)) P.iy = ny; else P.ivy = 0;
  if (Math.hypot(P.ivx, P.ivy) > 6) P.ia = Number.isFinite(P.ia) ? turnToward(P.ia, Math.atan2(P.ivy, P.ivx), dt) : Math.atan2(P.ivy, P.ivx);
  P.vx = P.vy = 0;
}

// Advance a player record by one command. P.vehicle is the driven vehicle (or null).
export function stepPlayer(P, cmd, dt, hooks) {
  if (P.riding || P.frozen) { P.vx = P.vy = 0; return; }
  if (P.inside) { stepInside(P, cmd, dt); return; }
  const v = P.vehicle;
  if (v) {
    stepVehicle(v, cmd, dt, hooks);
    P.x = v.x; P.y = v.y; P.a = v.a; P.vx = v.vx; P.vy = v.vy;
  } else stepFoot(P, cmd, dt, hooks);
}

// Separate two vehicles (circle sets). oneSided=true moves only `a` (client prediction).
const LIFT = .23;   // how much of a blow in the side goes upwards
export function collidePair(a, o, oneSided = false) {
  let best = null;
  for (const ca of vehCircles(a)) for (const cb of vehCircles(o)) {
    const dx = cb.x - ca.x, dy = cb.y - ca.y, d = Math.hypot(dx, dy), ov = ca.r + cb.r - d;
    if (ov > 0 && (!best || ov > best.ov)) best = { ov, ca, cb, nx: d > 1e-3 ? dx / d : 1, ny: d > 1e-3 ? dy / d : 0 };
  }
  if (!best) return 0;
  const mA = TYPES[a.type].mass, mB = TYPES[o.type].mass, { nx, ny, ov } = best;
  if (oneSided) { a.x -= nx * ov; a.y -= ny * ov; }
  else { a.x -= nx * ov * mB / (mA + mB); a.y -= ny * ov * mB / (mA + mB); o.x += nx * ov * mA / (mA + mB); o.y += ny * ov * mA / (mA + mB); }
  const rel = (a.vx - o.vx) * nx + (a.vy - o.vy) * ny;
  if (rel <= 0) return 0;
  const j = rel * 1.35 / (1 / mA + 1 / mB), ux = a.vx - o.vx, uy = a.vy - o.vy, ul = Math.hypot(ux, uy) || 1, rx = ux / ul, ry = uy / ul;
  a.vx -= j / mA * nx; a.vy -= j / mA * ny;
  if (!oneSided) { o.vx += j / mB * nx; o.vy += j / mB * ny; o.speed = o.vx * Math.cos(o.a) + o.vy * Math.sin(o.a); }
  a.speed = a.vx * Math.cos(a.a) + a.vy * Math.sin(a.a);
  // (v23.6) a push off the middle turns them
  const turn = (v, c, sgn) => { const s = TYPES[v.type]; if (!AIR.has(v.type)) addSpin(v, sgn * .6 * ((c.x - v.x) * ny - (c.y - v.y) * nx) * j / s.mass / spinInertia(s)); };
  turn(a, best.ca, -1); if (!oneSided) turn(o, best.cb, 1);
  // (v25.15) hard enough, it does more than push and turn them. One struck in the side is lifted on that side, as a bonnet or a bumper does it
  // (by the way they were going, not the way their circles touched)
  const beside = v => Math.abs(-Math.sin(v.a) * rx + Math.cos(v.a) * ry), lift = (v, by) => LIFT * beside(v) * (1 - beside(by));
  const roll = (v, m, sgn, by) => { const dv = j / m; if (SHAPE[v.type] && (v.rb || dv > 160 || (dv > 55 && beside(v) > .4))) { const w = TYPES[v.type].width / 2; strike(v, sgn * dv * nx, sgn * dv * ny, { x: v.x - sgn * rx * w, y: v.y - sgn * ry * w }, 4.2, lift(v, by)); } };
  if (!oneSided) { roll(a, mA, -1, o); roll(o, mB, 1, a); }
  return rel;
}
// Keep a walker out of vehicle bodies.
export function pushFootOutOfVehicles(P, list) {
  for (const o of list) {
    if (Math.abs(o.x - P.x) > 90 || Math.abs(o.y - P.y) > 90 || Math.abs(vehicleFloorZ(o) - footZ(P)) > 25) continue;
    for (const c of vehCircles(o)) { const dx = P.x - c.x, dy = P.y - c.y, d = Math.hypot(dx, dy), m = c.r + 7; if (d < m && d > .001) { P.x = c.x + dx / d * m; P.y = c.y + dy / d * m; } }
  }
}

// Fields that define a driven vehicle's physical state (sent to its driver for reconciliation).
export const VEHICLE_STATE_FIELDS = ['x', 'y', 'a', 'vx', 'vy', 'speed', 'steer', 'throttle', 'thr', 'z', 'vz', 'surf', 'pitch', 'roll', 'alt', 'damage', 'body', 'airT', 'airX', 'airY', 'airMax', 'bumpCooldown', 'spin'];
export function captureVehicleState(v) {
  const o = {}; for (const k of VEHICLE_STATE_FIELDS) o[k] = v[k] ?? 0;
  o.air = !!v.air; o.onRoof = !!v.onRoof; o.airRamp = v.airRamp ?? -1; return o;
}
export function restoreVehicleState(v, o) {
  for (const k of VEHICLE_STATE_FIELDS) if (o[k] !== undefined) v[k] = o[k];
  v.air = !!o.air; v.onRoof = !!o.onRoof; v.airRamp = o.airRamp ?? -1;
}
