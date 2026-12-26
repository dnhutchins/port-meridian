// Generates the vehicle model files (binary glTF 2.0) from the same profiles the built-in drawing uses:
//   node dev-tools/make-models.mjs            writes apps/client/public/models/*.glb and index.json
// Each vehicle is written three times: <type>.glb; <type>-mid.glb, for those beyond MID_FROM metres; and <type>-far.glb,
// beyond FAR_FROM metres (index.json: mid, far); and its inside twice. (v24.8) A type's other bodies (BODIES, vehicle-shapes.js)
// are <type>-<body>.glb and so on. `node dev-tools/make-models.mjs van,compact-hatch` writes only those. See docs/VEHICLES-DESIGN.md. The builders are coupe.mjs, everyday.mjs and
// heavy.mjs, on fittings.mjs and shell.mjs; this file has the materials, the parts and the file writer.
// The models are made by code so they can be regenerated and improved here; the game only ever reads the
// files (apps/client/src/gltf.js), so a hand-made .glb with the same node and material names drops in.
//
// Conventions the game reads (see apps/client/src/gltf.js and docs/RENDERER-DESIGN.md, step 4):
//   nodes      "body" · "wheel_<axle>_<l|r>" (its origin is the wheel's centre; it spins about its local X)
//   materials  "paint" (takes the vehicle's colour) · "hub" (takes its wheel style) · "glass" · "lamp_head" ·
//              "lamp_tail" · "sign" · "chrome" · "beacon_l" and "beacon_r" (the tow truck's light bar) · anything
//              else is drawn in its own colour. A material with `tex` names one of the game's materials
//              (textures.js): its polygons carry texture coordinates in tiles, and the file says the name in
//              the material's extras (pmTexture). The far models leave both out.
// Built in the game's vehicle frame (x forward, y right, z up, 1 unit = 0.1 m) and written in glTF's
// (metres, Y up, front +Z).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILES, BODIES, doorSpan, cabinSpots } from '../apps/client/src/vehicle-shapes.js';
import { specOf } from '../packages/engine/src/world.js';
import { KINDS } from '../apps/client/src/gltf.js';
import { coupe } from './coupe.mjs';
import * as everyday from './everyday.mjs';
import * as heavy from './heavy.mjs';
import * as aircraft from './aircraft.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/client/public/models');
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// name → sRGB colour, alpha, metallic, roughness, emissive
const MATERIALS = {
  paint: { c: [1, 1, 1], m: .35, r: .35 }, hub: { c: [1, 1, 1], m: .8, r: .35 },
  glass: { c: [22 / 255, 32 / 255, 38 / 255], a: .82, m: 0, r: .08 },
  trim: { c: hex('#1e2224'), m: 0, r: .8 }, bumper: { c: hex('#2a2f31'), m: 0, r: .7 }, tyre: { c: [26 / 255, 30 / 255, 32 / 255], m: 0, r: .95 },
  chrome: { c: hex('#c9d0d3'), m: 1, r: .2 }, plate: { c: [232 / 255, 228 / 255, 208 / 255], m: 0, r: .6 },
  lamp_head: { c: hex('#e9e1bb'), m: 0, r: .2, e: hex('#fff4d0') }, lamp_tail: { c: hex('#a8150f'), m: 0, r: .3, e: hex('#ff5040') },
  sign: { c: hex('#c98b2a'), m: 0, r: .5, e: hex('#ffb347') },
  cargo: { c: hex('#a9b4b2'), m: .2, r: .6, tex: 'metal' }, cargo_top: { c: hex('#bcc5c2'), m: .2, r: .6, tex: 'metal' }, chassis: { c: hex('#22282a'), m: 0, r: .9 },
  shutter: { c: hex('#b4bdbb'), m: .2, r: .6, tex: 'metal' }, deck: { c: hex('#7d8386'), m: .6, r: .45, tex: 'plate' },
  boom: { c: hex('#c9a23a'), m: 0, r: .55 }, rail: { c: hex('#9aa3a6'), m: .7, r: .4 },
  liner: { c: hex('#26292b'), m: 0, r: .9, tex: 'liner' }, mirror: { c: hex('#9fb3bd'), m: 1, r: .05 },   // (v21.11) the pickup's bed; mirror glass (shiny, not see-through)
  beacon_l: { c: hex('#7a5410'), m: 0, r: .3 }, beacon_r: { c: hex('#7a5410'), m: 0, r: .3 },
  carbon: { c: hex('#15181a'), m: 0, r: .4 }, lens_dark: { c: hex('#0b0d0f'), m: 0, r: .1 }, reflector: { c: hex('#dfe5e8'), m: 1, r: .1 },   // (v24.3) the coupe's
  lamp_amber: { c: hex('#ffa22e'), m: 0, r: .2 }, lamp_house: { c: hex('#aab4b8'), m: 1, r: .2 }, lamp_clear: { c: hex('#c9cfd0'), m: 0, r: .2 },   // (v24.4) indicators, the bright back of a headlamp, a reversing lamp
  seat: { c: hex('#31506b'), m: 0, r: .8 },   // (v24.5) the bus's
  panel: { c: hex('#dfe4e4'), m: 0, r: .4 }, wood: { c: hex('#8b6d48'), m: 0, r: .9 }, drum: { c: hex('#2f5f86'), m: 0, r: .5 },   // (v24.8) the refrigerated box; the stake bed and its load
  // (v24.7) the cabins'; cloth takes the vehicle's own upholstery colour
  cloth: { c: [1, 1, 1], m: 0, r: .95 }, dash: { c: hex('#3c4043'), m: 0, r: .85 }, dash_face: { c: hex('#54585b'), m: 0, r: .8 }, cabin_trim: { c: hex('#63676a'), m: 0, r: .85 }, cabin_steel: { c: hex('#8d9496'), m: 0, r: .6 }, headliner: { c: hex('#c4c1b8'), m: 0, r: 1 }, carpet: { c: hex('#404346'), m: 0, r: 1 }, belt: { c: hex('#17191a'), m: 0, r: .9 },
  gauge: { c: hex('#e6ecd8'), m: 0, r: .5, e: hex('#b8ffb0') }, gauge_red: { c: hex('#ff6a2a'), m: 0, r: .5, e: hex('#ff6a2a') },
  rotor: { c: hex('#80868a'), m: 1, r: .4 }, rim_dark: { c: hex('#23272a'), m: 1, r: .4 },
  // (v24.9) the aircraft's: a second colour from the game (accent), white paint, seats, the panel, the Interceptor's canopy, and
  // the lamps the game switches: navigation, strobe, beacon, landing, and the warp drive's glow
  accent: { c: [1, 1, 1], m: .35, r: .35 }, white: { c: hex('#e8ecef'), m: .2, r: .4 }, seat_grey: { c: hex('#5a5f66'), m: 0, r: .9 }, lining: { c: hex('#4b4f52'), m: 0, r: 1 }, dash_air: { c: hex('#33383c'), m: 0, r: .8 }, canopy: { c: hex('#8a6a34'), m: 1, r: .08 },
  lamp_red: { c: hex('#a84a3e'), m: 0, r: .2, e: hex('#ff4a3a') }, lamp_green: { c: hex('#4a8a5a'), m: 0, r: .2, e: hex('#4aff7a') }, lamp_strobe: { c: hex('#d8dde0'), m: 0, r: .2 }, lamp_beacon: { c: hex('#8a2a22'), m: 0, r: .2 }, lamp_landing: { c: hex('#dfe3e4'), m: 0, r: .1 },
  // (v25.3) the cockpits': the horizon's ball, dark screens and what is written on them, the glass the Interceptor's figures stand on, the airstair's
  // steps; 'none' is cut away
  canopy_r: { c: hex('#8a6a34'), m: 1, r: .08 }, ball_sky: { c: hex('#4b8fd0'), m: 0, r: .5 }, ball_ground: { c: hex('#7d5230'), m: 0, r: .6 }, screen: { c: hex('#0a1013'), m: .1, r: .2 }, glow_green: { c: hex('#7dff9a'), m: 0, r: .5 }, glow_cyan: { c: hex('#6fe0f2'), m: 0, r: .5 }, glow_amber: { c: hex('#ffbe55'), m: 0, r: .5 }, hud_glass: { c: hex('#bfe8d8'), m: 0, r: .1, a: .12 }, deck_air: { c: hex('#565c60'), m: 0, r: .9 }, none: { c: [0, 0, 0], m: 0, r: 1 },
  lamp_glow: { c: hex('#38e8ff'), m: 0, r: .3 }, lamp_drive: { c: hex('#38e8ff'), m: 0, r: .3 },
  well: { c: hex('#101315'), m: 0, r: 1 },
  shade: { c: [1, 1, 1], m: .35, r: .5 }   // paint, darker: the arches and shut lines take the vehicle's colour times this part's own
};
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// A node: triangles per material, positions relative to the node's origin.
class Part {
  constructor(name, origin = [0, 0, 0]) { this.name = name; this.origin = origin; this.prims = new Map(); }
  prim(mat) { if (!MATERIALS[mat]) throw new Error('no material ' + mat); let p = this.prims.get(mat); if (!p) this.prims.set(mat, p = { pos: [], nrm: [], col: [], uv: [] }); return p; }
  // a convex polygon as a fan; n is one normal or one per corner; k darkens its colour (vertex colour); uv: per
  // corner texture coordinates in tiles (a textured material needs them; v21.10)
  poly(mat, pts, n, k = 1, uv = null) {
    const p = this.prim(mat), each = Array.isArray(n[0]);
    if (MATERIALS[mat].tex && !uv) throw new Error(mat + ' is textured: its polygons need texture coordinates');
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      const q = pts[j], m = norm(each ? n[j] : n);
      p.pos.push(q[0] - this.origin[0], q[1] - this.origin[1], q[2] - this.origin[2]); p.nrm.push(m[0], m[1], m[2]); p.col.push(k, k, k);
      p.uv.push(uv ? uv[j][0] : 0, uv ? uv[j][1] : 0);
    }
  }
  // a beam of rectangular section from a to b (a boom, a cable), w across, h in the plane of a, b and up
  beam(mat, a, b, w, h) {
    const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = norm([-d[1], d[0], 0].some(v => Math.abs(v) > 1e-6) ? [-d[1], d[0], 0] : [0, 1, 0]), up = norm([d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]]);
    const c = (p, s, t) => [p[0] + side[0] * s * w / 2 + up[0] * t * h / 2, p[1] + side[1] * s * w / 2 + up[1] * t * h / 2, p[2] + side[2] * s * w / 2 + up[2] * t * h / 2];
    for (const [s0, t0, s1, t1, n] of [[-1, -1, 1, -1, up.map(v => -v)], [1, -1, 1, 1, side], [1, 1, -1, 1, up], [-1, 1, -1, -1, side.map(v => -v)]]) this.poly(mat, [c(a, s0, t0), c(b, s0, t0), c(b, s1, t1), c(a, s1, t1)], n);
    this.poly(mat, [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)], d); this.poly(mat, [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], d.map(v => -v));
  }
  box(mat, cx, cy, len, wid, z0, z1, topMat = mat) {
    const x0 = cx - len / 2, x1 = cx + len / 2, y0 = cy - wid / 2, y1 = cy + wid / 2;
    this.poly(mat, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]); this.poly(mat, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
    this.poly(mat, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    this.poly(topMat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  }
}

// Every vehicle has its own builder, of one description for all three levels: coupe.mjs (v24.3), everyday.mjs (v24.4: the
// compact, the pickup, the van) and heavy.mjs (v24.5: the bus, the box truck, the tow truck).
const BUILD = { sport: coupe, compact: everyday.compact, pickup: everyday.pickup, van: everyday.van, bus: heavy.bus, truck: heavy.truck, tow: heavy.tow };
function vehicle(name, level = 'close') {
  if (AIR[name]) return AIR[name]({ Part, norm, ...(level === 'cockpit' ? { level: 'close', inside: true } : { level }) });
  const type = typeOf(name), body = name === type ? BODIES[type][0].id : name.slice(type.length + 1), sp = specOf({ type }), P = PROFILES[type], L = sp.length, cab0 = Math.min(...P.pts.filter((p, i) => i < P.pts.length - 1 && Math.max(p[1], P.pts[i + 1][1]) > P.belt + .01).map(p => p[0] * L));
  return BUILD[type]({ Part, norm, body, profile: P, L, W: sp.width, door: doorSpan(type, P, L, cab0), ...(level.startsWith('cabin') ? { level: 'mid', inside: { fine: level === 'cabin', spots: cabinSpots(type, P, L, sp.width) } } : { level }) });
}

const AIR = { plane: aircraft.plane, jet: aircraft.jet, heli: aircraft.heli, interceptor: aircraft.interceptor };

// ---- binary glTF ----
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
// how the game draws a material (gltf.js): what is drawn alike is written side by side, so it can go in one draw
const kindOf = m => KINDS[m] || (MATERIALS[m].a !== undefined ? 'glass' : MATERIALS[m].m > .9 ? 'metal' : MATERIALS[m].tex ? 'z-' + MATERIALS[m].tex : 'plain');
// far: the far model's file, written without texture coordinates or material names (at 40 m a rib is under a pixel).
// (v24.3) Positions are written as 16-bit and normals as 8-bit numbers (KHR_mesh_quantization), half the size of
// floats: a part's largest reach over 32,767 is under 0.4 mm on a bus, and the game keeps normals in 8 bits anyway.
function glb(parts, name, level = 'close') {
  const far = level === 'far';
  const bufs = [], views = [], accessors = [], meshes = [], nodes = [{ name, children: [] }], mats = [], matIndex = new Map();
  let off = 0;
  const view = (data, target, stride) => { const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(stride ? { byteStride: stride } : {}), target }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const matOf = m => {
    if (matIndex.has(m)) return matIndex.get(m);
    const d = MATERIALS[m], o = { name: m, pbrMetallicRoughness: { baseColorFactor: [lin(d.c[0]), lin(d.c[1]), lin(d.c[2]), d.a ?? 1], metallicFactor: d.m, roughnessFactor: d.r } };
    if (d.a !== undefined) o.alphaMode = 'BLEND'; if (d.e) o.emissiveFactor = d.e.map(lin);
    if (d.tex && !far) o.extras = { pmTexture: d.tex };   // one of the game's own materials (apps/client/src/gltf.js)
    mats.push(o); matIndex.set(m, mats.length - 1); return mats.length - 1;
  };
  for (const part of parts) {
    const prims = [], o = part.origin;
    let reach = 0; for (const p of part.prims.values()) for (const v of p.pos) reach = Math.max(reach, Math.abs(v) * .1);
    for (const [m, p] of [...part.prims].map((e, i) => [e, kindOf(e[0]), i]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2])).map(e => e[0])) {
      // game frame (x forward, y right, z up; 0.1 m) → glTF (metres, Y up, front +Z): X = -y, Y = z, Z = x.
      // Corners that share a place, a normal and a colour become one vertex.
      const nt = p.pos.length / 3, seen = new Map(), P3 = [], N3 = [], C4 = [], T2 = [], raw = new Uint32Array(nt), tex = !!MATERIALS[m].tex && !far;
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nt; i++) {
        const q = [-p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.pos[i * 3]].map(v => Math.round(v * .1 / reach * 32767) + 0), m = [-p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], p.nrm[i * 3]].map(v => Math.round(v * 127) + 0);
        const c = [0, 1, 2].map(k => Math.round(lin(p.col[i * 3 + k]) * 255)), uv = tex ? [p.uv[i * 2], p.uv[i * 2 + 1]].map(Math.fround) : null, key = q.join() + '|' + m.join() + '|' + c.join() + (uv ? '|' + uv.join() : '');
        let v = seen.get(key);
        if (v === undefined) { v = P3.length / 3; seen.set(key, v); P3.push(...q); N3.push(...m); C4.push(...c, 255); if (uv) T2.push(...uv); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
        raw[i] = v;
      }
      const nv = P3.length / 3, pos = new Int16Array(P3), nrm = new Int8Array(N3), col = new Uint8Array(C4), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
      for (let t = 0; t < nt; t += 3) {   // wind each triangle counter-clockwise about its normal, as glTF asks
        const A = raw[t] * 3, Bq = raw[t + 1] * 3, C = raw[t + 2] * 3;
        const e1 = [pos[Bq] - pos[A], pos[Bq + 1] - pos[A + 1], pos[Bq + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]], g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const flip = g[0] * nrm[A] + g[1] * nrm[A + 1] + g[2] * nrm[A + 2] < 0;
        idx[t] = raw[t]; idx[t + 1] = raw[flip ? t + 2 : t + 1]; idx[t + 2] = raw[flip ? t + 1 : t + 2];
      }
      // (three 16-bit or 8-bit numbers are padded to four: glTF asks for corners on four-byte steps)
      const pad4 = a => { const b = new a.constructor(a.length / 3 * 4); for (let i = 0, j = 0; i < a.length; i += 3, j += 4) { b[j] = a[i]; b[j + 1] = a[i + 1]; b[j + 2] = a[i + 2]; } return b; };
      const acc = (data, type, extra = {}) => { const small = data instanceof Int16Array || data instanceof Int8Array; accessors.push({ bufferView: view(small ? pad4(data) : data, data === idx ? 34963 : 34962, small ? 4 * data.BYTES_PER_ELEMENT : 0), componentType: data instanceof Float32Array ? 5126 : data instanceof Int16Array ? 5122 : data instanceof Int8Array ? 5120 : data instanceof Uint32Array ? 5125 : data instanceof Uint8Array ? 5121 : 5123, count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type], type, ...extra }); return accessors.length - 1; };
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3', { min: mn, max: mx, normalized: true }), NORMAL: acc(nrm, 'VEC3', { normalized: true }), COLOR_0: acc(col, 'VEC4', { normalized: true }), ...(tex ? { TEXCOORD_0: acc(new Float32Array(T2), 'VEC2') } : {}) }, indices: acc(idx, 'SCALAR'), material: matOf(m), mode: 4 });
    }
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1, translation: [-o[1] * .1, o[2] * .1, o[0] * .1], scale: [reach, reach, reach], ...(part.axis ? { extras: { pmAxis: part.axis } } : {}) }); nodes[0].children.push(nodes.length - 1);
  }
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: '2.0', generator: 'Port Meridian make-models.mjs' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials: mats, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}

export const MODEL_TYPES = ['compact', 'sport', 'pickup', 'van', 'bus', 'truck', 'tow'];
// (v24.8) every model's name: a type's first body goes by the type's own; and the one whose inside each has
export const typeOf = name => name.split('-')[0];
export const nameOf = (type, body) => body.id === BODIES[type][0].id ? type : `${type}-${body.id}`;
export const MODEL_NAMES = MODEL_TYPES.flatMap(t => BODIES[t].map(b => nameOf(t, b)));
export const insideOf = name => { const type = typeOf(name), b = BODIES[type].find(b => nameOf(type, b) === name); return b.inside ? nameOf(type, BODIES[type].find(o => o.id === b.inside)) : name; };
export const AIR_TYPES = ['plane', 'jet', 'heli', 'interceptor'];   // (v24.9)
export const AIR_FROM = { mid: 20, far: 70, inside: 30 };   // metres: an aircraft is two to four times a car's size, and there are few
export const FAR_FROM = 40;   // metres: where the far model takes over (a car is then about 150 px long at 1600×900)
// (v24.3; v24.5: every type) where the middle model takes over: in reach of the camera a vehicle has up to 30,000
// triangles, which a car park full of them can't all have. Beyond this a lamp's bowl is a few pixels.
export const MID_FROM = 12;
export const CABIN_FAR = 14;   // (v24.7) metres: beyond this the plain cabin stands in for the furnished one
export function buildModel(type, level = 'close') { return glb(vehicle(type, level), type, level); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv[2]?.split(','), index = { version: 2, about: 'Vehicle models by type. Generated by dev-tools/make-models.mjs; see CREDITS.md.', vehicles: {} };
  const tri = parts => parts.reduce((a, p) => a + [...p.prims.values()].reduce((b, q) => b + q.pos.length / 9, 0), 0);
  const writer = name => level => { const file = level === 'close' ? `${name}.glb` : `${name}-${level}.glb`; if (only && !only.includes(name)) return file; const parts = vehicle(name, level), data = glb(parts, name, level); fs.writeFileSync(path.join(OUT, file), data); console.log(`${file.padEnd(26)} ${(data.length / 1024).toFixed(0).padStart(4)} KB  ${tri(parts)} triangles  ${parts.length} nodes`); return file; };
  const files = name => {
    const write = writer(name), own = insideOf(name) === name;
    return { file: write('close'), mid: { file: write('mid'), from: MID_FROM }, inside: { file: own ? write('cabin') : `${insideOf(name)}-cabin.glb`, from: 0, far: own ? write('cabin-far') : `${insideOf(name)}-cabin-far.glb`, farFrom: CABIN_FAR }, far: { file: write('far'), from: FAR_FROM } };
  };
  for (const type of MODEL_TYPES) {
    // cabin: how the built-in cabin (drawn inside the model up close) is fitted: its width as a share of the
    // vehicle's, how far its ends are drawn in, and whether its rear bench is drawn, so it stays inside a body that narrows
    const { file, ...rest } = files(type);
    index.vehicles[type] = { file, length: specOf({ type }).length / 10, cabin: type === 'bus' ? { width: .93, inset: 1.5 } : { width: .84, inset: 2.5, rear: false }, ...rest,
      bodies: BODIES[type].slice(1).map(b => ({ body: b.id, ...(b.open ? { open: true } : {}), ...files(nameOf(type, b)) })) };
  }
  for (const type of AIR_TYPES) {   // (v24.9) no other bodies; (v25.3) inside: the cockpit, drawn this close
    const write = writer(type);
    index.vehicles[type] = { file: write('close'), length: specOf({ type }).length / 10, mid: { file: write('mid'), from: AIR_FROM.mid }, far: { file: write('far'), from: AIR_FROM.far }, inside: { file: write('cockpit'), from: 0, reach: AIR_FROM.inside } };
  }
  if (!only) fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
}
