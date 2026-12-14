// Loaded vehicle models (v21.8): the files in public/models match their generator, and the reader
// (src/gltf.js) reads them into the game's frame and refuses what it cannot read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseGlb, readModel, MODEL_STRIDE } from '../src/gltf.js';
import { buildModel, MODEL_TYPES, FAR_FROM } from '../../../dev-tools/make-models.mjs';
import { PROFILES, doorSpan } from '../src/vehicle-shapes.js';
import { specOf } from '../../../packages/shared/src/world.js';

const dir = new URL('../public/models/', import.meta.url);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test('the model files are what the generator writes, and the index lists them', () => {
  const index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
  assert.deepEqual(Object.keys(index.vehicles).sort(), [...MODEL_TYPES].sort());
  for (const type of MODEL_TYPES) {
    const file = fs.readFileSync(new URL(index.vehicles[type].file, dir));
    assert.ok(file.equals(buildModel(type)), `${type}.glb is out of date: run node dev-tools/make-models.mjs`);
    assert.equal(index.vehicles[type].length, specOf({ type }).length / 10);
    const far = index.vehicles[type].far;   // (v21.9) the far model
    assert.deepEqual(far, { file: `${type}-far.glb`, from: FAR_FROM });
    assert.ok(fs.readFileSync(new URL(far.file, dir)).equals(buildModel(type, true)), `${far.file} is out of date: run node dev-tools/make-models.mjs`);
  }
  const credits = fs.readFileSync(new URL('CREDITS.md', dir), 'utf8');
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.glb')) assert.ok(credits.includes('`' + f + '`'), f + ' is not in CREDITS.md');
});

test('the reader puts a model in the vehicle frame: forward along x, wheels on the ground, parts by name', () => {
  for (const type of MODEL_TYPES) {
    const m = readModel(ab(fs.readFileSync(new URL(type + '.glb', dir)))), P = PROFILES[type], sp = specOf({ type });
    assert.equal(m.verts.byteLength % MODEL_STRIDE, 0); assert.equal(m.idx.length, m.triangles * 3); assert.deepEqual(m.notes, []);
    const [x0, y0, z0, x1, y1, z1] = m.box;
    assert.ok(Math.abs((x1 - x0) - sp.length) < 2.5, `${type}: length ${x1 - x0} against ${sp.length}`);       // (bumpers stand a little proud)
    assert.ok(Math.abs(y0 + y1) < .01 && (y1 - y0) >= sp.width - .01 && (y1 - y0) < sp.width + 6, `${type}: width`);   // (mirrors)
    assert.ok(Math.abs(z0) < .01, `${type}: the wheels touch the ground`);
    const wheels = m.parts.filter(p => p.name.startsWith('wheel'));
    assert.equal(wheels.length, P.axles.length * 2);
    for (const w of wheels) { assert.ok(Math.abs(w.origin[2] - P.wheel) < .01); assert.ok(P.axles.some(a => Math.abs(a * sp.length - w.origin[0]) < .01)); }
    const kinds = new Set(m.parts.flatMap(p => p.prims.map(q => q.kind)));
    for (const k of ['paint', 'glass', 'lamp_head', 'lamp_tail', 'hub', 'plain']) assert.ok(kinds.has(k), `${type} has no ${k}`);
    const top = Math.max(...m.idx); assert.ok(top < m.verts.byteLength / MODEL_STRIDE);
    // normals are unit length (stored as signed bytes)
    const n = new Int8Array(m.verts); for (let v = 0; v < 50; v++) { const o = v * MODEL_STRIDE + 12, l = Math.hypot(n[o], n[o + 1], n[o + 2]) / 127; assert.ok(l > .97 && l < 1.03); }
  }
});

test('the far model is the same vehicle at a sixth of the triangles: same size, same wheels, no door', () => {
  for (const type of MODEL_TYPES) {
    const full = readModel(ab(fs.readFileSync(new URL(type + '.glb', dir)))), far = readModel(ab(fs.readFileSync(new URL(type + '-far.glb', dir))));
    assert.deepEqual(far.notes, []);
    assert.ok(far.triangles < 2000 && far.triangles < full.triangles / 4, `${type}: ${far.triangles} triangles against ${full.triangles}`);
    for (let k = 0; k < 6; k++) assert.ok(Math.abs(far.box[k] - full.box[k]) < (k === 0 || k === 3 ? 1.2 : .8), `${type}: box ${far.box} against ${full.box}`);   // (the full model's tail pipes and mirrors stand a little proud)
    const wheels = m => m.parts.filter(p => p.name.startsWith('wheel')).map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort();
    assert.deepEqual(wheels(far), wheels(full), type + ': the wheels roll and steer about the same centres');
    assert.equal(far.parts.find(p => p.name === 'door_driver'), undefined, type + ': the door opens only close up, on the full model');
    const kinds = m => new Set(m.parts.flatMap(p => p.prims.map(q => q.kind)));
    for (const k of ['paint', 'glass', 'lamp_head', 'lamp_tail', 'hub']) if (kinds(full).has(k)) assert.ok(kinds(far).has(k), `${type}: far model lacks ${k}`);
  }
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /useFar=farModels&&!close&&FM&&FM\.gpu/);   // never while the cabin is drawn inside: the see-through glass needs the full body
  assert.match(src, /if\(M\.far\)M\.far\.gpu=GLR\.modelCreate\(M\.far\.data\)/);   // back on the GPU after a graphics reset
});

test('the driver\'s door is its own part, hinged where the game opens it; the bus has none', () => {
  for (const type of MODEL_TYPES) {
    const m = readModel(ab(fs.readFileSync(new URL(type + '.glb', dir)))), P = PROFILES[type], sp = specOf({ type }), door = m.parts.find(p => p.name === 'door_driver');
    if (type === 'bus') { assert.equal(door, undefined); continue; }
    const cab0 = Math.min(...P.pts.filter((p, i) => i < P.pts.length - 1 && Math.max(p[1], P.pts[i + 1][1]) > P.belt + .01).map(p => p[0] * sp.length)), [d0, d1] = doorSpan(type, P, sp.length, cab0);
    assert.ok(door, type + ' has no door part'); assert.ok(Math.abs(door.origin[0] - d1) < .01, 'hinged at its front edge'); assert.ok(door.origin[1] < 0, 'on the left');
    assert.ok(door.prims.some(q => q.kind === 'paint') && door.prims.some(q => q.kind === 'glass'));
    // every door vertex lies between the door's edges (a little slack for the shut lines)
    const f = new Float32Array(m.verts); for (const pr of door.prims) for (let t = pr.first; t < pr.first + pr.count; t++) { const x = f[m.idx[t] * 5] + door.origin[0]; assert.ok(x > d0 - .01 && x < d1 + .01, `${type}: door vertex at ${x}`); }
  }
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /const\[d0,d1\]=doorSpan\(type,P,L,cx0\);/);                 // the built-in cabin and the models share the door's place
  assert.match(src, /part\.name\.startsWith\(front\)\?sax:wax\):part\.name==='door_driver'\?dax:ax/);   // front wheels steer, the door swings
});

test('a scale makes the model that much bigger', () => {
  const b = ab(fs.readFileSync(new URL('sport.glb', dir))), a = readModel(b), c = readModel(b, { scale: 2 });
  assert.ok(Math.abs((c.box[3] - c.box[0]) - 2 * (a.box[3] - a.box[0])) < .01);
  assert.ok(Math.abs(c.parts.find(p => p.name === 'wheel_0_l').origin[0] - 2 * a.parts.find(p => p.name === 'wheel_0_l').origin[0]) < .01);
});

test('files it cannot read are refused with a reason', () => {
  const good = fs.readFileSync(new URL('sport.glb', dir));
  assert.throws(() => readModel(ab(good.subarray(0, 400))), /cut short/);
  assert.throws(() => readModel(ab(Buffer.from('not a model file at all, just text'))), /not a binary glTF/);
  const v1 = Buffer.from(good); v1.writeUInt32LE(1, 4); assert.throws(() => readModel(ab(v1)), /version 1/);
  // the same file, but saying it needs an extension
  const { json } = parseGlb(ab(good)), dv = new DataView(ab(good)), jl = dv.getUint32(12, true), bin = good.subarray(20 + jl);
  json.extensionsRequired = ['KHR_draco_mesh_compression'];
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + bin.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  assert.throws(() => readModel(ab(Buffer.concat([head, js, bin]))), /requires KHR_draco_mesh_compression/);
});

test('the game draws a loaded model when near, and keeps the built-in drawing as the fallback', () => {
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), gl = fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(src, /if\(!near\)\{drawVehicleSimple\(v,F,L,W,night\);return;\}\n  const MD=modelsOn\?MODELS\[v\.type\]:null;/);
  assert.match(src, /set models\(v\) \{ modelsOn = !!v; \}/);
  assert.match(src, /modelsGPU\(\);/);   // back on the GPU after a graphics reset
  assert.match(gl, /sceneProgram\(MODEL_VS, FS, \['MODEL'\]\)/);
  assert.match(gl, /#ifdef MODEL\n  \/\/ a loaded model brings its own normals/);
});
