// Port Meridian — shared vehicle and on-foot physics.
// The browser runs this for instant local prediction; the server runs the very
// same code authoritatively. Input commands carry their own dt so a client can
// replay unacknowledged commands after a correction and land in the same place.
import {
  TYPES, WORLD_LIMIT, clamp, angleWrap, hitBuilding, playerGround, groundZ, physGround,
  surfaceOffset, vehCircles, rampAt, roofAt, solidAt
} from './world.js';

export const STUNT_G = 185;          // gravity in world units/s² (arcade-floaty, ~1.9 g)
export const PLANE_CEILING = 2500;   // 250 m: clear of the tallest towers (~170 m)
import { WORLD_TO_METERS } from './index.js';
export { WORLD_TO_METERS };
// roofs are solid for the plane. Its altitude is measured from the terrain; over a
// building the lowest it can go is the roof (so it can land, taxi and take off up there).
export function planeFloor(x, y) { const b = roofAt(x, y); return b ? Math.max(0, b.top + 1.3 - groundZ(x, y)) : 0; }
export function planeHeight(v) { return (v.alt || 0) - planeFloor(v.x, v.y); }
// Where someone on foot is standing (absolute height of their feet), and where a vehicle's floor is.
export function footZ(P) { return P.z ?? groundZ(P.x, P.y); }
export function vehicleFloorZ(v) { return v.type === 'plane' ? groundZ(v.x, v.y) + (v.alt || 0) : (v.z ?? groundZ(v.x, v.y)); }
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
  return v.type === 'plane' ? groundZ(v.x, v.y) + (v.alt || 0) : (v.z !== undefined ? v.z + (v.surf || 0) : groundZ(v.x, v.y));
}
export function initVehicleZ(v) {
  v.z = physGround(v.x, v.y); v.vz = 0; v.surf = surfaceOffset(v.x, v.y);
  v.pitch = v.pitch || 0; v.roll = v.roll || 0; v.air = false; v.airT = 0;
}
const LIM = WORLD_LIMIT - 1000;
// The stunt ramp a car just left (its id; -1 for none), for jump records.
function rampIndexAt(x, y) { const r = rampAt(x, y, 24); return r ? r.id : -1; }

// Pitch/roll from four ground samples under the wheels (springy suspension feel).
export function updateAttitude(v, dt, driven) {
  if (v.type === 'plane' || v.towed) return;
  if (v.z === undefined) initVehicleZ(v);
  if (!driven) {   // parked: rest on whatever is under it (a roof it was left on, or the ground)
    const G = v.z === undefined ? { g: physGround(v.x, v.y), surf: surfaceOffset(v.x, v.y) } : playerGround(v.x, v.y, v.z);
    v.z = G.g; v.surf += (G.surf - v.surf) * (1 - Math.exp(-dt * 14));
  }
  if (v.air) return;
  const k = 1 - Math.exp(-dt * 9);
  const s = TYPES[v.type], lf = s.length * .36, lw = s.width * .45, ca = Math.cos(v.a), sa = Math.sin(v.a);
  const gs = driven ? (x, y) => { const G = playerGround(x, y, v.z); return G.g + G.surf; } : groundZ;
  const zF = gs(v.x + ca * lf, v.y + sa * lf), zB = gs(v.x - ca * lf, v.y - sa * lf), zR = gs(v.x - sa * lw, v.y + ca * lw), zL = gs(v.x + sa * lw, v.y - ca * lw);
  v.pitch += (clamp(Math.atan2(zF - zB, 2 * lf), -.6, .6) - v.pitch) * k;
  v.roll += (clamp(Math.atan2(zR - zL, 2 * lw), -.5, .5) - v.roll) * k;
}

// Ballistic integration: grounded cars ride the surface and take off when the
// ground falls away faster than gravity can follow (ramp lips, crests, roof edges).
function verticalPhysics(v, cmd, dt, hooks) {
  const G = playerGround(v.x, v.y, v.z);
  v.onRoof = !!G.roof; v.surf += (G.surf - v.surf) * (1 - Math.exp(-dt * 14));
  if (!v.air) {
    const zb = v.z + v.vz * dt - .5 * STUNT_G * dt * dt;
    if (zb > G.g + .6 && Math.abs(v.speed) > 60) {
      v.air = true; v.z = zb; v.vz -= STUNT_G * dt; v.airT = 0; v.airX = v.x; v.airY = v.y; v.airMax = 0;
      v.airRamp = rampIndexAt(v.x - v.vx * dt * 2, v.y - v.vy * dt * 2);
    } else { v.vz = clamp((G.g - v.z) / dt, -400, 400); v.z = G.g; }
    return;
  }
  v.vz -= STUNT_G * dt; v.z += v.vz * dt; v.airT += dt; v.airMax = Math.max(v.airMax, v.z - G.g);
  if (G.ceil !== undefined && v.z + 15 > G.ceil) { v.z = G.ceil - 15; if (v.vz > 0) v.vz = 0; }   // inside a parking deck: the floor above
  const hs = Math.hypot(v.vx, v.vy) || 1, air = clamp(cmd.f, -1, 1) * .2;
  v.pitch += (clamp(Math.atan2(v.vz, hs) * .85 + air, -.75, .75) - v.pitch) * (1 - Math.exp(-dt * 2.2));
  v.roll *= Math.exp(-dt * 1.5);
  if (v.z <= G.g) {
    const impact = -v.vz;
    v.air = false; v.z = G.g; v.vz = 0;
    if (impact > 175) applyCrash(v, impact * .45, hooks);
    const info = {
      airT: v.airT, impact, ramp: v.airRamp ?? -1,
      dist: Math.hypot(v.x - v.airX, v.y - v.airY), height: v.airMax, x: v.x, y: v.y, z: G.g + G.surf
    };
    hooks?.land?.(v, info);
  }
}
export function applyCrash(v, power, hooks) {
  v.damage += power / 1100;
  hooks?.crash?.(v, power);
}

// One input command for a player driving a vehicle.
// weather: wet roads (0..1) cost traction and braking. Set every tick from the shared
// weather (weatherAt) by the server sim and by client prediction alike.
let WET = 0;
export function setWetness(w) { WET = clamp(+w || 0, 0, 1); }
export function getWetness() { return WET; }
export function stepVehicle(v, cmd, dt, hooks) {
  const s = TYPES[v.type];
  const ease = (value, target, response) => value + (target - value) * (1 - Math.exp(-dt * response));
  if (v.z === undefined) initVehicleZ(v);
  const forward = clamp(+cmd.f || 0, -1, 1), steerInput = clamp(+cmd.s || 0, -1, 1);
  const cond = clamp(1 - v.damage, 0, 1), maxSp = s.max * (.45 + .55 * cond);
  v.throttle = ease(v.throttle, forward, forward === 0 ? 14 : 5.5);
  v.steer = ease(v.steer, steerInput, 8.5);
  v.handbrake = !!cmd.hb;
  if (v.type === 'plane') {
    if (v.throttle > .015) v.speed = clamp(v.speed + s.acc * v.throttle * dt, -45, s.max);
    else if (v.throttle < -.015) v.speed = clamp(v.speed + 260 * v.throttle * dt, -45, s.max);
    else v.speed *= Math.exp(-dt * .13);
    if (cmd.run) v.speed *= Math.exp(-dt * 1.6);
    const steerFactor = .2 + Math.min(1, Math.abs(v.speed) / 210) * .8;
    v.a = angleWrap(v.a + v.steer * s.turn * steerFactor * dt * (v.speed < 0 ? -1 : 1));
    const floor = planeFloor(v.x, v.y), top = Math.max(PLANE_CEILING, floor + 300);
    if (v.alt < floor) v.alt = floor;
    if (cmd.hb && v.speed > 110) v.alt = clamp(v.alt + 72 * dt, floor, top);
    if (cmd.dn) v.alt = clamp(v.alt - 78 * dt, floor, top);
    else if (v.alt > floor && !cmd.hb) v.alt = clamp(v.alt - 7 * dt, floor, top);
    if (v.alt > floor && v.speed < 90) v.alt = Math.max(floor, v.alt - 30 * dt);
    const h = v.alt - floor, climb = cmd.hb && v.speed > 110 ? .16 : (cmd.dn && h > 0 ? -.13 : 0);
    v.pitch = ease(v.pitch || 0, h > 2 ? climb : 0, 3);
    // bank into the turn: steering toward the right-hand wing (+steer turns that way) drops that wing
    v.roll = ease(v.roll || 0, h > 4 ? -v.steer * .42 * Math.min(1, Math.abs(v.speed) / 250) : 0, 3);
  } else if (!v.air) {
    if (v.damage >= 1) { v.throttle = 0; if (forward !== 0) hooks?.dead?.(v); }
    if (v.throttle > .015) v.speed = clamp(v.speed + s.acc * v.throttle * dt * (.6 + .4 * cond), -70, maxSp);
    else if (v.throttle < -.015) v.speed = clamp(v.speed + s.acc * 1.22 * (1 - .2 * WET) * v.throttle * dt, -95, maxSp);
    else v.speed *= Math.exp(-dt * .42);
    if (v.speed > maxSp) v.speed = ease(v.speed, maxSp, 2);
    if (cmd.run) v.speed *= Math.exp(-dt * 2.8 * (1 - .2 * WET));
    if (cmd.hb) v.speed *= Math.exp(-dt * 7 * (1 - .25 * WET));
    v.speed -= STUNT_G * Math.sin(v.pitch || 0) * dt * .6;           // hills slow you down / speed you up
    const steerFactor = .16 + Math.min(1, Math.abs(v.speed) / 220) * .78;
    v.a = angleWrap(v.a + v.steer * s.turn * steerFactor * dt * (v.speed < 0 ? -1 : 1));
  } else v.speed *= Math.exp(-dt * .05);                             // airborne: momentum only
  if (!v.air) {
    const traction = (v.type === 'plane' ? 7.5 : (v.type === 'bus' || v.type === 'truck' ? 4.1 : (cmd.hb ? 2.2 : 6.2))) * (v.type === 'plane' ? 1 : 1 - .32 * WET), blend = 1 - Math.exp(-dt * traction);
    v.vx += (Math.cos(v.a) * v.speed - v.vx) * blend; v.vy += (Math.sin(v.a) * v.speed - v.vy) * blend;
  }
  const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
  let blocked = false;
  if (v.type === 'plane') { const b = hitBuilding(nx, ny, 32, 25); blocked = !!b && groundZ(nx, ny) + v.alt < b.top - 2; }   // a wall only below the roofline
  else {
    // below a roofline a building is a wall; a parking deck has its own walls and a gate (too low for buses and trucks)
    blocked = !!solidAt(nx, ny, s.length * .42, s.width * .45, v.z, 2, v.type === 'bus' || v.type === 'truck');
    if (!blocked && playerGround(nx, ny, v.z).g - v.z > 7) blocked = true; // side or back of a ramp
  }
  if (blocked) {
    const impact = Math.hypot(v.vx, v.vy);
    v.speed *= -.16; v.vx *= .08; v.vy *= .08;
    if (impact > 90) applyCrash(v, impact * .75, hooks);
    else if (v.bumpCooldown <= 0) { hooks?.blocked?.(v); v.bumpCooldown = .8; }
  } else {
    v.y = clamp(ny, -LIM, LIM); v.x = clamp(nx, -LIM, LIM);
  }
  if (v.type === 'plane') { const f = planeFloor(v.x, v.y); if (v.alt < f) v.alt = f; v.onRoof = f > 0 && v.alt - f < 2; }
  if (!v.air && hooks?.props) hooks.props(v);                      // street furniture
  if (!v.air && hooks?.fences) hooks.fences(v);                    // garden fences, hedges, walls
  if (v.type !== 'plane') { verticalPhysics(v, cmd, dt, hooks); updateAttitude(v, dt, true); }
  v.bumpCooldown -= dt;
}

// One input command on foot. Movement is relative to the camera heading cmd.h.
// On foot: 3 m/s walk, 6.2 m/s run (10 world units = 1 m).
export const FOOT_WALK = 30, FOOT_RUN = 62;
// Animation phase per second for a given ground speed: stride lengthens as you speed up,
// so a run is long bounding steps rather than a fast shuffle. One phase cycle = two steps.
export const strideRate = sp => sp * 2 * Math.PI / (14 + 24 * Math.max(0, Math.min(1, (sp - 18) / 44)));
export function stepFoot(P, cmd, dt, hooks) {
  const forward = clamp(+cmd.f || 0, -1, 1), strafe = clamp(+cmd.s || 0, -1, 1), heading = Number.isFinite(cmd.h) ? cmd.h : P.a;
  P.a = angleWrap(heading);
  let mx = Math.cos(heading) * forward - Math.sin(heading) * strafe, my = Math.sin(heading) * forward + Math.cos(heading) * strafe;
  const mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
  const maxSpeed = cmd.run ? FOOT_RUN : FOOT_WALK, moving = mag > 0, blend = 1 - Math.exp(-dt * (moving ? 9.5 : 12.5));
  P.vx += (mx * maxSpeed - P.vx) * blend; P.vy += (my * maxSpeed - P.vy) * blend;
  // people have a height (P.z, feet). A roof is a floor once you're up on it; below its
  // roofline a building is a wall; walk off an edge and you drop. P.z undefined = on the ground.
  const nx = P.x + P.vx * dt, ny = P.y + P.vy * dt, z0 = footZ(P);
  const under = (x, y) => { const G = playerGround(x, y, z0); return G.g + G.surf; };
  const wall = (x, y) => !!solidAt(x, y, 10, 9, z0, 6);
  if (!wall(nx, P.y) && under(nx, P.y) - z0 < 7) P.x = clamp(nx, -LIM, LIM); else P.vx = 0;
  if (!wall(P.x, ny) && under(P.x, ny) - z0 < 7) P.y = clamp(ny, -LIM, LIM); else P.vy = 0;
  const g = under(P.x, P.y);
  if (z0 > g + .5) { P.vz = (P.vz || 0) - STUNT_G * dt; P.z = z0 + P.vz * dt; if (P.z <= g) { P.z = g; P.vz = 0; } }
  else { P.z = g; P.vz = 0; }
  if (hooks?.footProps) hooks.footProps(P);
}

// Advance a player record by one command. P.vehicle is the driven vehicle (or null).
export function stepPlayer(P, cmd, dt, hooks) {
  if (P.riding || P.frozen) { P.vx = P.vy = 0; return; }
  const v = P.vehicle;
  if (v) {
    stepVehicle(v, cmd, dt, hooks);
    P.x = v.x; P.y = v.y; P.a = v.a; P.vx = v.vx; P.vy = v.vy;
  } else stepFoot(P, cmd, dt, hooks);
}

// Separate two vehicles (circle sets). oneSided=true moves only `a` (client prediction).
export function collidePair(a, o, oneSided = false) {
  let best = null;
  for (const ca of vehCircles(a)) for (const cb of vehCircles(o)) {
    const dx = cb.x - ca.x, dy = cb.y - ca.y, d = Math.hypot(dx, dy), ov = ca.r + cb.r - d;
    if (ov > 0 && (!best || ov > best.ov)) best = { ov, nx: d > 1e-3 ? dx / d : 1, ny: d > 1e-3 ? dy / d : 0 };
  }
  if (!best) return 0;
  const mA = TYPES[a.type].mass, mB = TYPES[o.type].mass, { nx, ny, ov } = best;
  if (oneSided) { a.x -= nx * ov; a.y -= ny * ov; }
  else { a.x -= nx * ov * mB / (mA + mB); a.y -= ny * ov * mB / (mA + mB); o.x += nx * ov * mA / (mA + mB); o.y += ny * ov * mA / (mA + mB); }
  const rel = (a.vx - o.vx) * nx + (a.vy - o.vy) * ny;
  if (rel <= 0) return 0;
  const j = rel * 1.35 / (1 / mA + 1 / mB);
  a.vx -= j / mA * nx; a.vy -= j / mA * ny;
  if (!oneSided) { o.vx += j / mB * nx; o.vy += j / mB * ny; o.speed = o.vx * Math.cos(o.a) + o.vy * Math.sin(o.a); }
  a.speed = a.vx * Math.cos(a.a) + a.vy * Math.sin(a.a);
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
export const VEHICLE_STATE_FIELDS = ['x', 'y', 'a', 'vx', 'vy', 'speed', 'steer', 'throttle', 'z', 'vz', 'surf', 'pitch', 'roll', 'alt', 'damage', 'airT', 'airX', 'airY', 'airMax', 'bumpCooldown'];
export function captureVehicleState(v) {
  const o = {}; for (const k of VEHICLE_STATE_FIELDS) o[k] = v[k] ?? 0;
  o.air = !!v.air; o.onRoof = !!v.onRoof; o.airRamp = v.airRamp ?? -1; return o;
}
export function restoreVehicleState(v, o) {
  for (const k of VEHICLE_STATE_FIELDS) if (o[k] !== undefined) v[k] = o[k];
  v.air = !!o.air; v.onRoof = !!o.onRoof; v.airRamp = o.airRamp ?? -1;
}
