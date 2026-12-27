// Writes the people's model files (binary glTF 2.0 with a skin) (v21.28; new figures v25.8, v25.9):
//   node dev-tools/make-people.mjs            all of public/models/person-*, player*, cast-* and officer-*.glb, and people.json (four at a time)
//   node dev-tools/make-people.mjs person-a   that body's files alone
// The figures are player.mjs (the player), passersby.mjs (the street) and cast.mjs (people with a figure of their own), on figure.mjs. docs/PEOPLE-DESIGN.md.
//
// Conventions the game reads (apps/client/src/gltf.js readPerson, game.js drawPersonModel):
//   skin       one skin; its joints are named as people.js BONES. Vertices are in the rig's rest pose (people.js
//              restJoints: standing, facing +x, the arms held out), which the game poses bone by bone.
//   nodes      a person is drawn from several: "base" (hands), "head_1" or "head_2", a hair or "hood_up", "shoes", "legs"
//              (trousers) or "legs_bare", and "top" with "sleeve_short" or "sleeve_long" · "dress" with one of those sleeves ·
//              "hoodie" · "coat"; "skirt" under a top; "umbrella" in the rain. The player's file has "base", "legs", "top" and
//              "hair_crop". One of the cast's (cast.mjs) has only what they wear: all of it is drawn, with one of its heads.
//   materials  "slot_<name>" (people.js SLOTS): the vertex colour is multiplied by the person's colour for that slot (skin,
//              hair, top, bottom, legs, shoe, coat, accent); "slot_own" keeps the vertex colour (eyes, buttons, soles).
//              A colour's alpha is 255 less the finish (player.mjs FINISH).
// Built in the game's frame (x forward, y to the side, z up, 1 unit = 0.1 m), written in glTF's (metres, Y up, front +Z).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BONES, BONE, SLOTS, FIGS, restJoints } from '../apps/client/src/people.js';
import { playerParts } from './player.mjs';
import { passerParts, PASSERS } from './passersby.mjs';
import { CAST, FIGURES } from './cast.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, '../apps/client/public/models');
export const MID_FROM = 8, FAR_FROM = 36;   // metres: where the middle and the far file take over
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// A node: triangles per slot, each corner with its normal, colour (a multiplier) and up to four bone weights.
class Part {
  constructor(name) { this.name = name; this.prims = new Map(); }
  prim(slot) { if (!SLOTS.includes(slot)) throw new Error('no slot ' + slot); let p = this.prims.get(slot); if (!p) this.prims.set(slot, p = { pos: [], nrm: [], col: [], jw: [], fin: [] }); return p; }
  tri(slot, P, N, C, Wt) {
    const p = this.prim(slot);
    for (let j = 0; j < 3; j++) {
      p.pos.push(...P[j]); p.nrm.push(...norm(N[j])); p.col.push(...C[j]);
      const w = [...Wt[j]].sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0) || 1;
      for (let k = 0; k < 4; k++) p.jw.push(w[k] ? w[k][0] : 0, w[k] ? w[k][1] / s : 0);
    }
  }
  quad(slot, a, b, c, d) { this.tri(slot, [a.p, b.p, c.p], [a.n, b.n, c.n], [a.c, b.c, c.c], [a.w, b.w, c.w]); this.tri(slot, [a.p, c.p, d.p], [a.n, c.n, d.n], [a.c, c.c, d.c], [a.w, c.w, d.w]); }
  triV(slot, a, b, c) { this.tri(slot, [a.p, b.p, c.p], [a.n, b.n, c.n], [a.c, b.c, c.c], [a.w, b.w, c.w]); }
  get triangles() { let n = 0; for (const p of this.prims.values()) n += p.pos.length / 9; return n; }
}
// the umbrella, held up over the right shoulder (as the built-in drawing holds it; it moves with the chest)
function umbrella(level) {
  const P = new Part('umbrella'), L = (x, y, z) => [x * .86, y * .7, z * .86], b = .35, wt = [[BONE.chest, 1]], grey = k => [k, k, k];
  const a = L(1.6, 2.6, 12.6 + b), c = L(.7, 1.1, 27 + b), d = norm(c.map((v, i) => v - a[i])), s = norm(cross(d, [0, 1, 0])), u = cross(d, s), m = 5;
  for (let i = 0; i < m; i++) { const at = (o, t) => { const e = t / m * Math.PI * 2, n = s.map((v, q) => v * Math.cos(e) + u[q] * Math.sin(e)); return { p: o.map((v, q) => v + n[q] * .1), n, c: [.15, .15, .17], w: wt }; }; P.quad('own', at(a, i), at(a, i + 1), at(c, i + 1), at(c, i)); }
  const ap = L(.7, 1.1, 27.4 + b), R = 7.2, n = level ? 6 : 8, rim = t => L(.7 + Math.cos(t) * R, 1.1 + Math.sin(t) * R, 23.6 + b), mid = t => { const q = L(.7 + Math.cos(t) * R * .55, 1.1 + Math.sin(t) * R * .55, 26.35 + b); return q; };
  for (let i = 0; i < n; i++) {
    const e = i / n * Math.PI * 2, f = (i + 1) / n * Math.PI * 2, k = i % 2 ? 1 : .82, C = [L(.7, 1.1, 18), 0][0], out = p => norm(p.map((v, q) => v - C[q]));
    for (const [sg, sh] of [[1, 1], [-1, .6]]) { const v = p => ({ p, n: out(p).map(q => q * sg), c: grey(k * sh), w: wt }); P.triV('accent', v(ap), v(mid(e)), v(mid(f))); P.quad('accent', v(mid(e)), v(rim(e)), v(rim(f)), v(mid(f))); }
  }
  return P;
}

// ---- a file ---------------------------------------------------------------------------------------
export const PERSON_FILES = [...PASSERS, 'player'], CAST_FILES = FIGURES, ALL_FILES = [...PERSON_FILES, ...CAST_FILES], RIG = { ...Object.fromEntries(FIGURES.map(f => [f, CAST[f].base])), 'person-a': 'woman', 'person-b': 'man', 'person-c': 'man', 'person-d': 'woman', player: 'hero' };
export const levelsOf = file => file === 'player' ? ['', '-far'] : ['', '-mid', '-far'];
// level: '' close, '-mid', '-far'
export function personParts(file, level = '') {
  const by = new Map(), list = file === 'player' ? playerParts(level ? 1 : 0) : passerParts(file, { '': 0, '-mid': 1, '-far': 2 }[level]);
  for (const [part, slot, { V, T }] of list) {
    if (!by.has(part)) by.set(part, new Part(part)); const P = by.get(part), p = P.prim(slot);
    for (let t = 0; t < T.length; t += 3) { P.tri(slot, ...['p', 'n', 'c', 'w'].map(k => [0, 1, 2].map(q => V[T[t + q]][k]))); for (let q = 0; q < 3; q++) p.fin.push(V[T[t + q]].f); }
  }
  if (PASSERS.includes(file)) by.set('umbrella', umbrella(level === '-far' ? 1 : 0));
  return [...by.values()];
}
// what the files were made from: the generator's sources and the rest skeletons. people.json keeps it, so that a test can tell
// in a moment that they are out of date.
export const madeFrom = () => { const h = createHash('sha256'); for (const f of ['figure.mjs', 'player.mjs', 'passersby.mjs', 'cast.mjs', 'make-people.mjs', 'shell.mjs']) h.update(fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r/g, '')); h.update(JSON.stringify(Object.keys(FIGS).map(r => restJoints(r)))); return h.digest('hex').slice(0, 16); };

// ---- binary glTF with a skin ----
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
function glb(parts, name, rig) {
  const bufs = [], views = [], accessors = [], meshes = [], mats = [], matIndex = new Map();
  let off = 0;
  const view = (data, target) => { const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const ctype = d => d instanceof Float32Array ? 5126 : d instanceof Uint32Array ? 5125 : d instanceof Uint8Array ? 5121 : 5123;
  const acc = (data, type, extra = {}, target = 34962) => { accessors.push({ bufferView: view(data, target), componentType: ctype(data), count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type, ...extra }); return accessors.length - 1; };
  const matOf = s => { const m = 'slot_' + s; if (matIndex.has(m)) return matIndex.get(m); mats.push({ name: m, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: .8 } }); matIndex.set(m, mats.length - 1); return mats.length - 1; };
  // the skeleton: one node per bone at its rest place (a flat list under "skeleton"); inverse bind = minus that place
  const J = restJoints(rig), nodes = [{ name, children: [] }, { name: 'skeleton', children: [] }];
  const jointNodes = BONES.map((b, i) => { const A = J[i][0]; nodes.push({ name: b, translation: [-A.y * .1, A.z * .1, A.x * .1].map(Math.fround) }); nodes[1].children.push(nodes.length - 1); return nodes.length - 1; });
  nodes[0].children.push(1);
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((b, i) => { const t = nodes[jointNodes[i]].translation; ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -t[0], -t[1], -t[2], 1], i * 16); });
  const skin = { name: rig, joints: jointNodes, skeleton: 1, inverseBindMatrices: acc(ibm, 'MAT4', {}, 0) };
  for (const part of parts) {
    const prims = [];
    for (const [slot, p] of part.prims) {
      const nt = p.pos.length / 3, seen = new Map(), P3 = [], N3 = [], C4 = [], J4 = [], W4 = [], raw = new Uint32Array(nt), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nt; i++) {
        const q = [-p.pos[i * 3 + 1] * .1, p.pos[i * 3 + 2] * .1, p.pos[i * 3] * .1].map(Math.fround), nn = [-p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], p.nrm[i * 3]].map(Math.fround);
        const c = [0, 1, 2].map(k => Math.round(lin(clamp(p.col[i * 3 + k], 0, 1)) * 255));
        const jw = p.jw.slice(i * 8, i * 8 + 8), j4 = [jw[0], jw[2], jw[4], jw[6]], w = [jw[1], jw[3], jw[5], jw[7]].map(v => Math.round(v * 255));
        const fix = 255 - w.reduce((a, v) => a + v, 0); w[0] += fix;   // the weights add up to exactly one
        const key = q.join() + '|' + nn.join() + '|' + c.join() + '|' + (p.fin[i] || 0) + '|' + j4.join() + '|' + w.join();
        let v = seen.get(key);
        if (v === undefined) { v = P3.length / 3; seen.set(key, v); P3.push(...q); N3.push(...nn); C4.push(...c, 255 - (p.fin[i] || 0)); J4.push(...j4); W4.push(...w); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
        raw[i] = v;
      }
      const nv = P3.length / 3, pos = new Float32Array(P3), nrm = new Float32Array(N3.map((v, i) => v)), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
      for (let i = 0; i < nv; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
      for (let t = 0; t < nt; t += 3) {   // wind each triangle counter-clockwise about its normal, as glTF asks
        const A = raw[t] * 3, Bq = raw[t + 1] * 3, C = raw[t + 2] * 3;
        const e1 = [pos[Bq] - pos[A], pos[Bq + 1] - pos[A + 1], pos[Bq + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]], g = cross(e1, e2);
        const nsum = [0, 1, 2].map(k => nrm[A + k] + nrm[Bq + k] + nrm[C + k]), flip = g[0] * nsum[0] + g[1] * nsum[1] + g[2] * nsum[2] < 0;
        idx[t] = raw[t]; idx[t + 1] = raw[flip ? t + 2 : t + 1]; idx[t + 2] = raw[flip ? t + 1 : t + 2];
      }
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3', { min: mn, max: mx }), NORMAL: acc(nrm, 'VEC3'), COLOR_0: acc(new Uint8Array(C4), 'VEC4', { normalized: true }), JOINTS_0: acc(new Uint8Array(J4), 'VEC4'), WEIGHTS_0: acc(new Uint8Array(W4), 'VEC4', { normalized: true }) }, indices: acc(idx, 'SCALAR', {}, 34963), material: matOf(slot), mode: 4 });
    }
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1, skin: 0 }); nodes[0].children.push(nodes.length - 1);
  }
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: '2.0', generator: 'Port Meridian make-people.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, skins: [skin], materials: mats, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}
// every body into a folder, a process each, four at a time
export async function makeAll(dir) {
  const left = [...ALL_FILES], run = f => new Promise((done, bad) => spawn(process.execPath, [fileURLToPath(import.meta.url), f, dir], { stdio: 'inherit' }).on('exit', c => c ? bad(new Error(f + ' was not made')) : done()));
  await Promise.all([0, 1, 2, 3].map(async () => { while (left.length) await run(left.shift()); }));
}
export function buildPerson(file, level = '') { return glb(personParts(file, level), file, RIG[file]); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const one = process.argv[2];
  if (one) {
    if (!ALL_FILES.includes(one)) { console.error('no body ' + one); process.exit(2); }
    const dir = process.argv[3] || OUT; fs.mkdirSync(dir, { recursive: true });
    for (const level of levelsOf(one)) { const parts = personParts(one, level), data = glb(parts, one, RIG[one]); fs.writeFileSync(path.join(dir, one + level + '.glb'), data); console.log(`${(one + level + '.glb').padEnd(18)} ${(data.length / 1024).toFixed(0).padStart(4)} KB  ` + parts.map(p => `${p.name} ${p.triangles}`).join(', ')); }
  } else {
    await makeAll(OUT);
    const index = { version: 3, about: 'People\'s models. Generated by dev-tools/make-people.mjs; see CREDITS.md and docs/PEOPLE-DESIGN.md.', made: madeFrom(), people: {}, cast: {} };
    for (const f of ALL_FILES) index[CAST[f] ? 'cast' : 'people'][f] = { file: f + '.glb', rig: RIG[f], ...(f === 'player' ? {} : { mid: { file: f + '-mid.glb', from: MID_FROM } }), far: { file: f + '-far.glb', from: FAR_FROM } };
    fs.writeFileSync(path.join(OUT, 'people.json'), JSON.stringify(index, null, 2) + '\n');
  }
}
