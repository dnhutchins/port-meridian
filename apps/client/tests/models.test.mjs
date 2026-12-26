// Loaded vehicle models (v21.8): the files in public/models match their generator, and the reader
// (src/gltf.js) reads them into the game's frame and refuses what it cannot read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseGlb, readModel, MODEL_STRIDE } from '../src/gltf.js';
import { buildModel, MODEL_TYPES, AIR_TYPES, MODEL_NAMES, typeOf, nameOf, insideOf, MID_FROM, FAR_FROM, CABIN_FAR } from '../../../dev-tools/make-models.mjs';
import { PROFILES, BODIES, HEADLAMPS, bodyIndex, doorSpan, cabinSpots } from '../src/vehicle-shapes.js';
import { specOf, bodyNumber } from '../../../packages/engine/src/world.js';

const dir = new URL('../public/models/', import.meta.url);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test('the model files are what the generator writes, and the index lists them', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  const index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
  assert.deepEqual(Object.keys(index.vehicles).sort(), [...MODEL_TYPES, ...AIR_TYPES].sort());   // (the aircraft: aircraft.test.mjs)
  const fresh = (file, name, level) => assert.ok(fs.readFileSync(new URL(file, dir)).equals(buildModel(name, level)), `${file} is out of date: run node dev-tools/make-models.mjs`);
  for (const type of MODEL_TYPES) {
    const E = index.vehicles[type]; assert.equal(E.length, specOf({ type }).length / 10);
    assert.deepEqual(E.bodies.map(b => b.body), BODIES[type].slice(1).map(b => b.id), type + ': its other bodies (v24.8)');
    BODIES[type].forEach((b, i) => {
      const name = nameOf(type, b), e = i ? E.bodies[i - 1] : E, own = insideOf(name); assert.equal(!!e.open, !!b.open);
      assert.equal(e.file, name + '.glb'); fresh(e.file, name, 'close');
      assert.deepEqual(e.far, { file: `${name}-far.glb`, from: FAR_FROM }); fresh(e.far.file, name, 'far');        // (v21.9) the far model
      assert.deepEqual(e.mid, { file: `${name}-mid.glb`, from: MID_FROM }); fresh(e.mid.file, name, 'mid');          // (v24.3) between the two
      assert.deepEqual(e.inside, { file: `${own}-cabin.glb`, from: 0, far: `${own}-cabin-far.glb`, farFrom: CABIN_FAR });   // (v24.7) and what is inside: its own, or the one it shares
      if (own === name) for (const l of ['cabin', 'cabin-far']) fresh(`${name}-${l}.glb`, name, l);
    });
  }
  const credits = fs.readFileSync(new URL('CREDITS.md', dir), 'utf8');
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.glb')) assert.ok(credits.includes('`' + f + '`'), f + ' is not in CREDITS.md');
});

test('the reader puts a model in the vehicle frame: forward along x, wheels on the ground, parts by name', () => {
  for (const name of MODEL_NAMES) { const type = typeOf(name);
    const m = readModel(ab(fs.readFileSync(new URL(name + '.glb', dir)))), P = PROFILES[type], sp = specOf({ type });
    assert.equal(m.verts.byteLength % MODEL_STRIDE, 0); assert.equal(m.idx.length, m.triangles * 3); assert.deepEqual(m.notes, []);
    const [x0, y0, z0, x1, y1, z1] = m.box;
    assert.ok(Math.abs((x1 - x0) - sp.length) < 2.5, `${name}: length ${x1 - x0} against ${sp.length}`);       // (bumpers stand a little proud)
    assert.ok(Math.abs(y0 + y1) < .01 && (y1 - y0) >= sp.width - .01 && (y1 - y0) < sp.width + 8, `${name}: width`);   // (mirrors: a truck's stand out about 0.35 m a side)
    assert.ok(Math.abs(z0) < .01, `${name}: the wheels touch the ground`);
    const wheels = m.parts.filter(p => p.name.startsWith('wheel'));
    assert.equal(wheels.length, P.axles.length * 2);
    for (const w of wheels) { assert.ok(Math.abs(w.origin[2] - P.wheel) < .01); assert.ok(P.axles.some(a => Math.abs(a * sp.length - w.origin[0]) < .01)); }
    const kinds = new Set(m.parts.flatMap(p => p.prims.map(q => q.kind)));
    for (const k of ['paint', 'glass', 'lamp_head', 'lamp_tail', 'hub', 'plain']) assert.ok(kinds.has(k), `${name} has no ${k}`);
    const top = m.idx.reduce((a, b) => Math.max(a, b), 0); assert.ok(top < m.verts.byteLength / MODEL_STRIDE);
    // normals are unit length (stored as signed bytes)
    const n = new Int8Array(m.verts); for (let v = 0; v < 50; v++) { const o = v * MODEL_STRIDE + 12, l = Math.hypot(n[o], n[o + 1], n[o + 2]) / 127; assert.ok(l > .97 && l < 1.03); }
  }
});

test('the far model is the same vehicle at under a quarter of the triangles: same size, same wheels, no door', () => {
  for (const name of MODEL_NAMES) { const type = typeOf(name);
    const full = readModel(ab(fs.readFileSync(new URL(name + '.glb', dir)))), far = readModel(ab(fs.readFileSync(new URL(name + '-far.glb', dir))));
    assert.deepEqual(far.notes, []);
    assert.ok(far.triangles < 2000 && far.triangles < full.triangles / 4, `${name}: ${far.triangles} triangles against ${full.triangles}`);
    for (let k = 0; k < 6; k++) assert.ok(Math.abs(far.box[k] - full.box[k]) < (k === 0 || k === 3 ? 1.2 : .8), `${name}: box ${far.box} against ${full.box}`);   // (the full model's tail pipes and mirrors stand a little proud)
    const wheels = m => m.parts.filter(p => p.name.startsWith('wheel')).map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort();
    assert.deepEqual(wheels(far), wheels(full), name + ': the wheels roll and steer about the same centres');
    assert.equal(far.parts.find(p => p.name === 'door_driver'), undefined, name + ': the door opens only close up, on the full model');
    const kinds = m => new Set(m.parts.flatMap(p => p.prims.map(q => q.kind)));
    for (const k of ['paint', 'glass', 'lamp_head', 'lamp_tail', 'hub']) if (kinds(full).has(k)) assert.ok(kinds(far).has(k), `${name}: far model lacks ${k}`);
  }
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /useFar=farModels&&!close&&FM&&FM\.gpu/);   // never while the cabin is drawn inside: the see-through glass needs the full body
  assert.match(src, /up\(M\);for\(const k of\['mid','far','inside','insideFar'\]\)if\(M\[k\]\)up\(M\[k\]\)/);   // back on the GPU after a graphics reset
});

test('(v24.3) the middle model stands in for the full one with its door open and its cabin drawn; the levels keep to their triangles', () => {
  const load = f => readModel(ab(fs.readFileSync(new URL(f, dir))));
  for (const name of MODEL_NAMES) { const type = typeOf(name);
    const full = load(name + '.glb'), mid = load(name + '-mid.glb');
    assert.deepEqual(mid.notes, []);
    assert.ok(full.triangles <= 30000, `${name}: ${full.triangles} triangles`); assert.ok(mid.triangles <= 10500 && mid.triangles < full.triangles / 2, `${name}-mid: ${mid.triangles}`);
    for (let k = 0; k < 6; k++) assert.ok(Math.abs(mid.box[k] - full.box[k]) < .3, `${name}: box ${mid.box} against ${full.box}`);
    const places = m => m.parts.map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort();
    assert.deepEqual(places(mid), places(full), name + ': the same parts, turning about the same places');
    const kinds = m => m.parts.map(p => [p.name, [...new Set(p.prims.map(q => q.kind))].sort()]).sort();
    assert.deepEqual(kinds(mid), kinds(full), name + ': each part has the same kinds of surface');
  }
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /useMid=midModels&&!useFar&&v!==currentVehicle&&MM&&MM\.gpu/);   // the one you drive keeps the full model: the camera follows at 14.8 m
});

test('(v24.3) primitives that are drawn alike are joined into one draw, and nothing is lost or drawn twice', () => {
  for (const name of MODEL_NAMES) { const type = typeOf(name);
    const m = readModel(ab(fs.readFileSync(new URL(name + '.glb', dir))));
    let prims = 0, draws = 0;
    for (const p of m.parts) {
      prims += p.prims.length; draws += p.draws.length;
      let at = p.draws[0].first; for (const d of p.draws) { assert.equal(d.first, at); at += d.count; }   // one after another, no gaps
      assert.equal(at, p.prims.at(-1).first + p.prims.at(-1).count);
      for (const q of p.prims) { const d = p.draws.find(d => q.first >= d.first && q.first < d.first + d.count); assert.deepEqual([d.kind, d.alpha, d.texture], [q.kind, q.alpha, q.texture], `${name}: ${q.material}`); if (q.kind === 'beacon') assert.equal(d.material, q.material); }
    }
    assert.ok(draws < prims, `${name}: ${draws} draws for ${prims} primitives`);
  }
  assert.match(fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), /for\(const pr of part\.draws\)/);
});

test('(v24.3) the files hold whole numbers, and the web server zips them', () => {
  for (const f of fs.readdirSync(dir)) if (MODEL_TYPES.some(t => f === t + '.glb' || f.startsWith(t + '-'))) {
    const { json } = parseGlb(ab(fs.readFileSync(new URL(f, dir))));
    assert.deepEqual(json.extensionsRequired, ['KHR_mesh_quantization']);
    for (const me of json.meshes) for (const pr of me.primitives) { assert.equal(json.accessors[pr.attributes.POSITION].componentType, 5122); assert.equal(json.accessors[pr.attributes.NORMAL].componentType, 5120); }
    for (const v of json.bufferViews) assert.ok(v.byteOffset % 4 === 0 && (v.byteStride || 4) % 4 === 0, f + ': corners on four-byte steps');
  }
  const nginx = fs.readFileSync(new URL('../../../deploy/nginx.conf', import.meta.url), 'utf8');
  assert.match(nginx, /location ~ \^\/models\/\.\+\\\.glb\$ \{[^}]*\} default_type model\/gltf-binary;\n\s+gzip_types model\/gltf-binary;/);
});

test('the driver\'s door is its own part, hinged where the game opens it; the bus has none', () => {
  for (const name of MODEL_NAMES) { const type = typeOf(name);
    const m = readModel(ab(fs.readFileSync(new URL(name + '.glb', dir)))), P = PROFILES[type], sp = specOf({ type }), door = m.parts.find(p => p.name === 'door_driver');
    if (type === 'bus') { assert.equal(door, undefined); continue; }
    const cab0 = Math.min(...P.pts.filter((p, i) => i < P.pts.length - 1 && Math.max(p[1], P.pts[i + 1][1]) > P.belt + .01).map(p => p[0] * sp.length)), [d0, d1] = doorSpan(type, P, sp.length, cab0);
    assert.ok(door, name + ' has no door part'); assert.ok(Math.abs(door.origin[0] - d1) < .01, 'hinged at its front edge'); assert.ok(door.origin[1] < 0, 'on the left');
    assert.ok(door.prims.some(q => q.kind === 'paint') && (BODIES[type].some(b => b.open && nameOf(type, b) === name) || door.prims.some(q => q.kind === 'glass')));   // (a roadster's window is down)
    // every door vertex lies between the door's edges (a little slack for the shut lines)
    const f = new Float32Array(m.verts); for (const pr of door.prims) for (let t = pr.first; t < pr.first + pr.count; t++) { const x = f[m.idx[t] * MODEL_STRIDE / 4] + door.origin[0]; assert.ok(x > d0 - .01 && x < d1 + .01, `${name}: door vertex at ${x}`); }
  }
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /cabinSpots\(type,P,sp\.length,sp\.width\)/);                 // the built-in cabin and the models share the door's place
  assert.match(src, /part\.name\.startsWith\(front\)\?sax:wax\):part\.name==='door_driver'\?dax:ax/);   // front wheels steer, the door swings
});

test('(v24.8) the bodies of a type are one vehicle to the game: the same door, wheels and headlamps', () => {
  for (const type of MODEL_TYPES) {
    const lamps = m => { const f = new Float32Array(m.verts), box = [Infinity, -Infinity, Infinity, -Infinity]; for (const p of m.parts) for (const q of p.prims) if (q.kind === 'lamp_head') for (let t = q.first; t < q.first + q.count; t++) { const o = m.idx[t] * MODEL_STRIDE / 4, y = Math.abs(f[o + 1] + p.origin[1]), z = f[o + 2] + p.origin[2]; box[0] = Math.min(box[0], y); box[1] = Math.max(box[1], y); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], z); } return box; };
    const places = m => m.parts.filter(p => p.name !== 'body').map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort(), [first, ...rest] = BODIES[type].map(b => readModel(ab(fs.readFileSync(new URL(nameOf(type, b) + '.glb', dir)))));
    for (const m of rest) { assert.deepEqual(places(m), places(first), type); const [a0, a1, b0, b1] = lamps(m), [side, up] = HEADLAMPS[type]; assert.ok(side >= a0 && side <= a1 && up >= b0 - .1 && up <= b1 + .1, `${type}: ${HEADLAMPS[type]} is on the lamp`); }
  }
});

test('(v24.8) which body: from the vehicle\'s own number, always the same, each about as often as its share; 0 is the first', () => {
  for (const type of MODEL_TYPES) {
    const B = BODIES[type], total = B.reduce((a, b) => a + b.share, 0), n = B.map(() => 0); assert.equal(bodyIndex(type, 0), 0); assert.equal(bodyIndex(type, undefined), 0, 'a car saved before there were any');
    for (let pk = 0; pk < 6000; pk++) { const i = bodyIndex(type, bodyNumber({ id: 3, pk })); assert.equal(i, bodyIndex(type, bodyNumber({ id: 900, pk })), 'a parked car goes by its place, whatever its id'); n[i]++; }
    B.forEach((b, i) => assert.ok(Math.abs(n[i] / 6000 - b.share / total) < .04, `${type} ${b.id}: ${n[i]} of 6000 for ${b.share} in ${total}`));
    // neighbours in a car park differ
    let runs = 0; for (let pk = 1; pk < 400; pk++) if (bodyIndex(type, bodyNumber({ pk })) !== bodyIndex(type, bodyNumber({ pk: pk - 1 }))) runs++; assert.ok(runs > 120, `${type}: ${runs} changes in 400`);
  }
  assert.equal(bodyNumber({ id: 7, shape: 41 }), 41, 'one it was given'); assert.equal(bodyIndex('heli', 9), 0);
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /if\(!M\|\|!B\|\|!bodiesOn\|\|v\.mark\|\|v\.bar\)return M\|\|null;/);   // police cars have the first: their light bar and their word are placed for it
  assert.match(src, /return E&&E\.gpu\?E:M;/); assert.match(src, /then\(\(\)=>\{MODELS\[name\]=M;/);   // until another body is in whole, the first stands in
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
  assert.match(src, /if\(!near\)\{drawVehicleSimple\(v,F,L,W,night\);return;\}\n {2}const MD=modelOf\(v\);/);
  assert.match(src, /set models\(v\) \{ modelsOn = !!v; \}/);
  assert.match(src, /modelsGPU\(\);/);   // back on the GPU after a graphics reset
  assert.match(gl, /sceneProgram\(MODEL_VS, FS, \['MODEL'\]\)/);
  assert.match(gl, /#ifdef MODEL\n {2}\/\/ a loaded model brings its own normals/);
});

// ---- (v21.10) textures on models: the game's own materials, named in the file
const rewrite = (buf, edit) => {   // the same file with its JSON changed
  const { json } = parseGlb(ab(buf)), jl = buf.readUInt32LE(12), bin = buf.subarray(20 + jl);
  edit(json);
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + bin.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  return ab(Buffer.concat([head, js, bin]));
};
const half = h => (h & 0x8000 ? -1 : 1) * (((h >> 10) & 31) === 0 ? (h & 1023) / 1024 * 2 ** -14 : (1 + (h & 1023) / 1024) * 2 ** (((h >> 10) & 31) - 15));

test('the truck\'s box and the tow truck\'s deck name the game\'s materials; their coordinates are read in tiles', () => {
  const lib = new Set([...fs.readFileSync(new URL('../src/textures.js', import.meta.url), 'utf8').matchAll(/T\.(\w+) = material\(/g)].map(m => m[1]));
  assert.ok(lib.has('metal') && lib.has('plate') && lib.has('liner'), 'the diamond plate and the bed liner are in the library');
  const want = { truck: { cargo: 'metal', cargo_top: 'metal', shutter: 'metal' }, tow: { deck: 'plate' }, pickup: { liner: 'liner' } };
  for (const type of MODEL_TYPES) {
    const m = readModel(ab(fs.readFileSync(new URL(type + '.glb', dir)))), got = {}, u = new Uint16Array(m.verts);
    for (const p of m.parts) for (const q of p.prims) if (q.texture) {
      got[q.material] = q.texture; assert.ok(lib.has(q.texture), `${type}: ${q.texture} is not one of the game's materials`);
      let lo = Infinity, hi = -Infinity;   // coordinates in tiles: a face spans a few, not thousands
      for (let t = q.first; t < q.first + q.count; t++) for (const k of [10, 11]) { const v = half(u[m.idx[t] * MODEL_STRIDE / 2 + k]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      assert.ok(lo > -5 && hi < 5 && hi - lo > .3, `${type} ${q.material}: coordinates ${lo}..${hi}`);
    }
    assert.deepEqual(got, want[type] || {}, type + ': textured materials');
    const far = readModel(ab(fs.readFileSync(new URL(type + '-far.glb', dir))));   // the far model leaves textures out
    assert.ok(far.parts.every(p => p.prims.every(q => !q.texture)), type + '-far has no textures');
    assert.ok(!parseGlb(ab(fs.readFileSync(new URL(type + '-far.glb', dir)))).json.meshes.some(me => me.primitives.some(pr => pr.attributes.TEXCOORD_0 !== undefined)));
  }
  // the roll-up door's slats run across it: its first coordinate changes with height
  const m = readModel(ab(fs.readFileSync(new URL('truck.glb', dir)))), u = new Uint16Array(m.verts), f = new Float32Array(m.verts), door = m.parts.flatMap(p => p.prims).find(q => q.material === 'shutter');
  const vs = [...new Set(Array.from(m.idx.subarray(door.first, door.first + door.count)))], at = v => ({ z: f[v * MODEL_STRIDE / 4 + 2], u: half(u[v * MODEL_STRIDE / 2 + 10]) });
  const lo = vs.map(at).sort((a, b) => a.z - b.z)[0], hi = vs.map(at).sort((a, b) => b.z - a.z)[0];
  assert.ok(Math.abs((lo.u - hi.u) - (hi.z - lo.z) / 16) < .01, 'sixteen slats to 1.6 m');
});

test('a texture the reader cannot use is noted and drawn untextured; mismatched attributes are refused', () => {
  const buf = fs.readFileSync(new URL('truck.glb', dir));
  const noUV = readModel(rewrite(buf, j => { for (const me of j.meshes) for (const pr of me.primitives) delete pr.attributes.TEXCOORD_0; }));
  assert.ok(noUV.parts.every(p => p.prims.every(q => !q.texture)));
  assert.ok(noUV.notes.some(n => /names metal but has no TEXCOORD_0/.test(n)), noUV.notes.join('; '));
  const pics = readModel(rewrite(buf, j => { j.textures = [{ source: 0 }]; j.images = [{ uri: 'x.png' }]; }));
  assert.ok(pics.notes.some(n => /pictures in the file are not read/.test(n)));
  assert.throws(() => readModel(rewrite(buf, j => { const pr = j.meshes.flatMap(me => me.primitives).find(pr => pr.attributes.TEXCOORD_0 !== undefined); j.accessors[pr.attributes.TEXCOORD_0].count -= 1; })), /TEXCOORD_0 has a different count/);
  // the game looks each name up in its own library and notes one it does not have
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), gl = fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(src, /pr\.tex=pr\.texture\?T\[pr\.texture\]\|\|null:null;if\(pr\.texture&&!pr\.tex\)MODEL_NOTES\.push/);
  assert.equal((src.match(/modelTextures\(name,readModel\(/g) || []).length, 1, 'every file is read in one place');
  assert.match(src, /GLR\.model\(M\.gpu,pr\.first,pr\.count,at,pax,R,G,B,emit,MODEL_MAT\[pr\.kind\]\|\|0,alpha,pr\.tex,clear\?1:0\);/);
  // the renderer: coordinates as half floats after the colour, the layer and mode in the primitive's uniforms
  assert.match(gl, /gl\.vertexAttribPointer\(2, 2, gl\.HALF_FLOAT, false, MODEL_STRIDE, 20\)/);
  assert.match(gl, /vUV=aUV; vCol=vec4\(aCol\.rgb\*uTint\.rgb\*0\.5,uTint\.a\); vEx=vec4\(uMP\.z\/255\.0,uMP\.w\/255\.0,uMP\.x,0\.0\);/);
  assert.match(gl, /gl\.uniform4f\(P\.U\.uMP, Q\[i \+ 18\], Q\[i \+ 19\], Q\[i \+ 21\], Q\[i \+ 22\]\)/);
  // untextured models keep a program where the texture mode is a constant 0, so the driver drops the texture branch
  // (one program for both cost 15 ms a frame at the starting car park on an Intel HD 4600)
  assert.match(gl, /MDP = sceneProgram\(MODEL_VS, FS, \['MODEL'\]\); MDT = sceneProgram\(MODEL_VS, FS, \['MODEL', 'MODEL_TEX'\]\);/);
  assert.match(gl, /#else\n {2}vP=p; vUV=vec2\(0\.0\); vCol=vec4\(aCol\.rgb\*uTint\.rgb\*0\.5,uTint\.a\); vEx=vec4\(0\.0,0\.0,uMP\.x,0\.0\);/);
  assert.match(gl, /for \(const P of \[MDP, MDT\]\) \{ const tex = P === MDT;[^]*?if \(\(Q\[i \+ 22\] > 0\) !== tex\) continue;/);
});

test('the box truck turns its dual rear tyres as one, and the tow truck\'s light bar flashes from the game', () => {
  const t = readModel(ab(fs.readFileSync(new URL('truck.glb', dir)))), f = new Float32Array(t.verts);
  assert.deepEqual(t.parts.filter(p => p.name.startsWith('wheel')).map(p => p.name), ['wheel_0_l', 'wheel_0_r', 'wheel_1_l', 'wheel_1_r', 'wheel_2_l', 'wheel_2_r']);
  for (const name of ['wheel_0_l', 'wheel_1_r']) {   // two tyres side by side on one node: their tyres reach twice as wide as the front one's (v24.5: the tyres alone, a front hub stands proud)
    const span = p => { let lo = Infinity, hi = -Infinity; for (const q of p.prims) if (q.material === 'tyre') for (let k = q.first; k < q.first + q.count; k++) { const y = f[t.idx[k] * MODEL_STRIDE / 4 + 1]; lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo; };
    assert.ok(span(t.parts.find(p => p.name === name)) > 1.9 * span(t.parts.find(p => p.name === 'wheel_2_l')), name + ' is a dual');
  }
  const tow = readModel(ab(fs.readFileSync(new URL('tow.glb', dir)))), lens = tow.parts.flatMap(p => p.prims).filter(q => q.kind === 'beacon').map(q => q.material).sort();
  assert.deepEqual(lens, ['beacon_l', 'beacon_r']);
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /else if\(pr\.kind==='beacon'\)\{[^]*?const on=v\.service&&\(pr\.material\.endsWith\('_r'\)===\(Math\.sin\(elapsed\*11\)>0\)\);/);   // as the built-in light bar
});

// ---- (v21.11) the pickup's open bed, and mirrors on every vehicle
test('the pickup\'s bed is open: a liner floor at 0.75 m, walls, humps over the wheels, near and far', () => {
  const P = PROFILES.pickup, L = specOf({ type: 'pickup' }).length, [b0, b1] = [P.pts[P.bed[0]][0] * L, P.pts[P.bed[0] + 1][0] * L];
  for (const far of [false, true]) {
    const m = readModel(ab(fs.readFileSync(new URL(far ? 'pickup-far.glb' : 'pickup.glb', dir)))), f = new Float32Array(m.verts), F = MODEL_STRIDE / 4;
    let over = 0, floor = 0, hump = 0;
    for (const p of m.parts) for (const q of p.prims) for (let t = q.first; t < q.first + q.count; t += 3) {
      const c = [0, 1, 2].map(j => [0, 1, 2].reduce((a, k) => a + f[m.idx[t + k] * F + j] + p.origin[j], 0) / 3);
      if (c[0] < b0 + 2 || c[0] > b1 - 2 || Math.abs(c[1]) > 6) continue;   // the middle of the bed
      if (c[2] > 9.7) over++;                                                // nothing covers it
      else if (q.material === 'liner' && Math.abs(c[2] - 7.5) < .01) floor++;
      else if (q.material === 'liner') hump++;
    }
    assert.equal(over, 0, (far ? 'far: ' : '') + 'the bed is open');
    assert.ok(floor >= 4, 'a floor at 0.75 m in liner');
    assert.ok(far ? hump === 0 : hump > 0, far ? 'no humps far' : 'humps over the rear wheels');
  }
});

test('every vehicle has mirrors, their glass facing back', () => {
  for (const type of MODEL_TYPES) {
    const m = readModel(ab(fs.readFileSync(new URL(type + '.glb', dir)))), n = new Int8Array(m.verts), f = new Float32Array(m.verts);
    const g = m.parts.flatMap(p => p.prims).filter(q => q.material === 'mirror');
    assert.ok(g.length === 1 || g.length === 2, type); for (const q of g) assert.equal(q.kind, 'metal', 'shiny, and never see-through as glass is');
    // (the coupe's left one is on the door, and swings with it)
    const ys = new Set(); for (const p of m.parts) for (const q of p.prims) if (q.material === 'mirror') for (let t = q.first; t < q.first + q.count; t++) { const v = m.idx[t]; assert.ok(n[v * MODEL_STRIDE + 12] < -100, 'faces back'); ys.add(Math.sign(f[v * MODEL_STRIDE / 4 + 1] + p.origin[1])); }
    assert.deepEqual([...ys].sort(), [-1, 1], type + ': both sides');
  }
});
