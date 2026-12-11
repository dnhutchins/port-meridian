// Port Meridian — binary snapshot format shared by the server and the browser.
// The world has no edges, so every snapshot carries an origin near its
// player; nearby things are sent relative to it (0.25 units = 2.5 cm, ±819 m),
// other players absolutely (32-bit). Headings are 1/32767 of π.
// Static data (vehicle type, paint, wheels) travels once in JSON spawn/restyle
// messages; snapshots only carry what changes every tick.
import { VEHICLE_STATE_FIELDS } from './physics.js';
import { AIR } from './world.js';

export const SNAPSHOT_KIND = 1;
export const VEH_REC = 18;   // bytes per vehicle record
export const PED_REC = 8;    // bytes per pedestrian record
export const PLY_REC = 18;   // bytes per player record (includes feet height)
export const NO_ID = 0xffff;

export const VF = { OCCUPIED: 1, AIR: 2, SERVICE: 4, TOWED: 8, PURSUIT: 16, DERBY: 32, HANDBRAKE: 64, OWNED: 128 };
export const PF = { PANIC: 1, HIDDEN: 2, FARE: 4, DOWN: 8 };
export const PLF = { RIDING: 1, ACT: 2, CHUTE: 4, INSIDE: 8, HERE: 16 };   // player flags (v20.0: INSIDE a building; HERE, in the same one as you: x,y are its floor's)

const qrel = v => Math.max(-32767, Math.min(32767, Math.round(v * 4)));
const qabs = v => Math.max(-2147483647, Math.min(2147483647, Math.round(v * 4)));
const qang = a => Math.max(-32767, Math.min(32767, Math.round(Math.atan2(Math.sin(a), Math.cos(a)) / Math.PI * 32767)));
const i16 = v => Math.max(-32767, Math.min(32767, Math.round(v)));
const i8 = v => Math.max(-127, Math.min(127, Math.round(v)));

// Encode one vehicle into `view` at `o`. Aircraft carry altitude instead of z.
export function writeVehicle(view, o, v, ox = 0, oy = 0) {
  view.setUint16(o, v.id & 0xffff, true);
  view.setInt16(o + 2, qrel(v.x - ox), true);
  view.setInt16(o + 4, qrel(v.y - oy), true);
  view.setInt16(o + 6, qang(v.a), true);
  view.setInt16(o + 8, i16((AIR.has(v.type) ? (v.alt || 0) : (v.z ?? 0)) * 8), true);
  view.setInt16(o + 10, i16(v.speed || 0), true);   // (v20.2: whole units/s, up to 11,800 km/h: the Interceptor)
  view.setInt8(o + 12, i8((v.pitch || 0) * 100));
  view.setInt8(o + 13, i8((v.roll || 0) * 100));
  view.setUint8(o + 14, Math.max(0, Math.min(255, Math.round((v.damage || 0) * 100))));
  view.setUint8(o + 15, (v.occupied || v.driver ? VF.OCCUPIED : 0) | (v.air ? VF.AIR : 0) | (v.service ? VF.SERVICE : 0) | (v.towed ? VF.TOWED : 0) |
    (v.pursuit ? VF.PURSUIT : 0) | (v.derby ? VF.DERBY : 0) | (v.handbrake ? VF.HANDBRAKE : 0) | (v.owner ? VF.OWNED : 0));
  view.setUint8(o + 16, (v.reset || 0) & 255);
  view.setUint8(o + 17, Math.max(0, Math.min(255, Math.round((v.body || 0) * 255))));
}
export function writePed(view, o, p, id, ox = 0, oy = 0) {
  view.setUint16(o, id, true);
  view.setInt16(o + 2, qrel(p.x - ox), true);
  view.setInt16(o + 4, qrel(p.y - oy), true);
  view.setInt8(o + 6, i8(Math.atan2(Math.sin(p.a), Math.cos(p.a)) * 40));
  view.setUint8(o + 7, (p.panic > 0 ? PF.PANIC : 0) | (p.hidden ? PF.HIDDEN : 0) | (p.fare ? PF.FARE : 0) | (p.down > 0 ? PF.DOWN : 0));
}
export function writePlayer(view, o, P, viewer = null) {
  const v = P.vehicle, here = !!(P.inside && viewer && viewer.inside && viewer.inside.id === P.inside.id);
  view.setUint16(o, P.id & 0xffff, true);
  view.setInt32(o + 2, qabs(here ? P.ix : P.x), true);
  view.setInt32(o + 6, qabs(here ? P.iy : P.y), true);
  view.setInt16(o + 10, qang(here ? P.ia : P.a), true);
  view.setUint16(o + 12, v ? v.id & 0xffff : NO_ID, true);
  view.setUint8(o + 14, (P.riding ? PLF.RIDING : 0) | (P.act ? PLF.ACT : 0) | (P.chute ? PLF.CHUTE : 0) | (P.inside ? PLF.INSIDE : 0) | (here ? PLF.HERE : 0));
  view.setUint8(o + 15, Math.min(255, Math.round(Math.hypot(P.vx || 0, P.vy || 0) / 2)));
  view.setInt16(o + 16, P.vehicle || P.z === undefined ? NO_Z : Math.max(-32767, Math.min(32767, Math.round(P.z * 2))), true);   // half-unit steps, ±1.6 km
}
const NO_Z = -32768;

const SELF_FIXED = 1 + 2 + 2 + 4 * 7, SELF_INSIDE = 8 + 4 * 5;   // inside: the building's id, then where you are on its floor
const SELF_VEH = VEHICLE_STATE_FIELDS.length * 4 + 1 + 8;
const REL_X = new Set(['x', 'airX']), REL_Y = new Set(['y', 'airY']);   // sent relative to the origin
export function selfBytes(P) { return SELF_FIXED + (P.vehicle ? SELF_VEH : 0) + (P.inside ? SELF_INSIDE : 0); }
const rel = (k, val, ox, oy) => REL_X.has(k) ? val - ox : REL_Y.has(k) ? val - oy : val;
export function writeSelf(view, o, P, ox = 0, oy = 0) {
  const v = P.vehicle;
  view.setUint8(o, (v ? 1 : 0) | (P.riding ? 2 : 0) | (P.frozen ? 4 : 0) | (P.chute ? 8 : 0) | (P.inside ? 16 : 0)); o += 1;
  view.setUint16(o, P.tp & 0xffff, true); o += 2;
  view.setUint16(o, v ? v.id & 0xffff : NO_ID, true); o += 2;
  for (const k of ['x', 'y', 'a', 'vx', 'vy']) { view.setFloat32(o, rel(k, P[k] || 0, ox, oy), true); o += 4; }
  view.setFloat32(o, P.z ?? NaN, true); view.setFloat32(o + 4, P.vz || 0, true); o += 8;   // feet height (NaN: on the ground)
  if (v) {
    for (const k of VEHICLE_STATE_FIELDS) { view.setFloat32(o, rel(k, v[k] ?? 0, ox, oy), true); o += 4; }
    view.setUint8(o, (v.air ? 1 : 0) | (v.onRoof ? 2 : 0)); view.setFloat64(o + 1, v.airRamp ?? -1, true); o += 9;
  }
  if (P.inside) { view.setFloat64(o, P.inside.id, true); o += 8; for (const k of ['ix', 'iy', 'ia', 'ivx', 'ivy']) { view.setFloat32(o, P[k] || 0, true); o += 4; } }
  return o;
}
// A snapshot's origin: the player, rounded so it changes rarely and compresses well.
export function snapshotOrigin(P) { const q = P.vehicle || P; return [Math.round(q.x / 256) * 256, Math.round(q.y / 256) * 256]; }

// Header: kind u8 · tick u32 · ack u32 · time f32 · clock f32 · origin i32 × 2 = 25 bytes.
export const HEADER = 25;
export function writeHeader(view, tick, ack, time, clock, ox = 0, oy = 0) {
  view.setUint8(0, SNAPSHOT_KIND); view.setUint32(1, tick >>> 0, true); view.setUint32(5, ack >>> 0, true);
  view.setFloat32(9, time, true); view.setFloat32(13, clock, true); view.setInt32(17, ox | 0, true); view.setInt32(21, oy | 0, true);
}

export function decodeSnapshot(buffer) {
  const view = new DataView(buffer);
  if (view.getUint8(0) !== SNAPSHOT_KIND) return null;
  let o = 0;
  const ox = view.getInt32(17, true), oy = view.getInt32(21, true);
  const snap = { tick: view.getUint32(1, true), ack: view.getUint32(5, true), time: view.getFloat32(9, true), clock: view.getFloat32(13, true), ox, oy };
  o = HEADER;
  const sf = view.getUint8(o); o += 1;
  const self = { inVehicle: !!(sf & 1), riding: !!(sf & 2), frozen: !!(sf & 4), chute: !!(sf & 8), tp: view.getUint16(o, true), inside: null };
  o += 2;
  const vid = view.getUint16(o, true); o += 2; self.vehicleId = vid === NO_ID ? null : vid;
  const unrel = (k, val) => REL_X.has(k) ? val + ox : REL_Y.has(k) ? val + oy : val;
  for (const k of ['x', 'y', 'a', 'vx', 'vy']) { self[k] = unrel(k, view.getFloat32(o, true)); o += 4; }
  { const z = view.getFloat32(o, true); self.z = Number.isNaN(z) ? undefined : z; self.vz = view.getFloat32(o + 4, true); o += 8; }
  if (self.inVehicle) {
    const vs = {}; for (const k of VEHICLE_STATE_FIELDS) { vs[k] = unrel(k, view.getFloat32(o, true)); o += 4; }
    const f = view.getUint8(o); vs.air = !!(f & 1); vs.onRoof = !!(f & 2); vs.airRamp = view.getFloat64(o + 1, true); o += 9;
    self.vehicle = vs;
  }
  if (sf & 16) { const id = view.getFloat64(o, true); o += 8; const q = { id }; for (const k of ['ix', 'iy', 'ia', 'ivx', 'ivy']) { q[k] = view.getFloat32(o, true); o += 4; } self.inside = q; }
  snap.self = self;
  const np = view.getUint8(o); o += 1;
  snap.players = [];
  for (let i = 0; i < np; i++, o += PLY_REC) {
    const vid2 = view.getUint16(o + 12, true);
    snap.players.push({ id: view.getUint16(o, true), x: view.getInt32(o + 2, true) / 4, y: view.getInt32(o + 6, true) / 4, a: view.getInt16(o + 10, true) / 32767 * Math.PI, vehicleId: vid2 === NO_ID ? null : vid2, riding: !!(view.getUint8(o + 14) & 1), active: !!(view.getUint8(o + 14) & 2), chute: !!(view.getUint8(o + 14) & 4), inside: !!(view.getUint8(o + 14) & 8), here: !!(view.getUint8(o + 14) & 16), speed: view.getUint8(o + 15) * 2, z: view.getInt16(o + 16, true) === NO_Z ? undefined : view.getInt16(o + 16, true) / 2 });
  }
  const nv = view.getUint16(o, true); o += 2;
  snap.vehicles = [];
  for (let i = 0; i < nv; i++, o += VEH_REC) {
    snap.vehicles.push({
      id: view.getUint16(o, true), x: ox + view.getInt16(o + 2, true) / 4, y: oy + view.getInt16(o + 4, true) / 4, a: view.getInt16(o + 6, true) / 32767 * Math.PI,
      z: view.getInt16(o + 8, true) / 8, speed: view.getInt16(o + 10, true), pitch: view.getInt8(o + 12) / 100, roll: view.getInt8(o + 13) / 100,
      damage: view.getUint8(o + 14) / 100, flags: view.getUint8(o + 15), reset: view.getUint8(o + 16), body: view.getUint8(o + 17) / 255
    });
  }
  const nped = view.getUint16(o, true); o += 2;
  snap.peds = [];
  for (let i = 0; i < nped; i++, o += PED_REC) {
    snap.peds.push({ id: view.getUint16(o, true), x: ox + view.getInt16(o + 2, true) / 4, y: oy + view.getInt16(o + 4, true) / 4, a: view.getInt8(o + 6) / 40, flags: view.getUint8(o + 7) });
  }
  snap.bytes = buffer.byteLength;
  return snap;
}
