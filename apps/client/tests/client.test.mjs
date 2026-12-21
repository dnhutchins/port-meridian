import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { uvShift } from '../src/mesh.js';

const source = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
function fn(name) {
  const m = new RegExp(`function ${name}\\(`).exec(source); assert.ok(m, `Expected ${name}() to exist`);
  const next = source.slice(m.index + 10).search(/\nfunction |\n(const|let) [A-Za-z_]+ ?=/);
  return source.slice(m.index, next < 0 ? undefined : m.index + 10 + next);
}

test('mouse look on foot moves the local camera yaw, never the body heading', () => {
  const body = fn('applyLook');
  assert.match(body, /footLookYaw\s*=\s*angleWrap\(footLookYaw\s*\+\s*mx\s*\*\s*\.0024\)/);
  assert.doesNotMatch(body, /me\.a\s*=/);
});
test('commands carry the camera heading on foot and are produced from the shared physics step', () => {
  assert.match(fn('readInput'), /h:\s*currentVehicle\s*\?\s*currentVehicle\.a\s*:\s*footLookYaw/);
  assert.match(fn('stepOnline'), /stepPlayer\(me,\s*c,\s*c\.dt,\s*predHooks\)/);
  assert.match(fn('stepOnline'), /net\.queueCmd\(c\)/);
});
test('reconciliation restores the server state, drops acknowledged commands and replays the rest', () => {
  const r = fn('reconcileSelf');
  assert.match(r, /pendingCmds\[0\]\.q\s*<=\s*s\.ack/);
  assert.match(r, /restoreVehicleState\(v,\s*S\.vehicle\)/);
  assert.match(r, /for \(const c of pendingCmds\) \{ curQ = c\.q; stepPlayer\(me,\s*c,\s*c\.dt,\s*silentHooks\); \}/);
  assert.doesNotMatch(r.replace(/else if \(prev\)[^\n]*\n/, ''), /footLookYaw\s*=/, 'look is only re-derived when leaving a vehicle');
});
test('commands are pumped on a timer, not the render loop (slow devices never starve the server)', () => {
  const net = readFileSync(new URL('../src/net.js', import.meta.url), 'utf8');
  assert.match(net, /setInterval\(pump,\s*1000 \/ 30\)/);
  assert.match(fn('makeCmds'), /Math\.min\(rem,\s*CMD_MAX_DT\)/);
});
test('third-person camera boom and first-person toggle are preserved', () => {
  assert.match(source, /cameraMode = 'third'/);
  const pose = fn('desiredCameraPose');
  assert.match(pose, /desiredX=focus\.x-fx\*distance/); assert.match(pose, /cameraBuildingAt\(x,y,rayZ\)/);
  assert.match(fn('setCameraMode'), /cameraMode==='third'\?'first':'third'/);
  assert.match(source, /case 'KeyV': setCameraMode\(\)/);
  assert.match(fn('drawObjects'), /cameraMode === 'first' && v === currentVehicle/);
});
test('GPU renderer is the only renderer', () => {
  assert.match(fn('worldPolyT'), /GLR\.tri\(/);
  assert.doesNotMatch(source, /rasterTriangle|renderer=software/);
  assert.match(fn('setupRenderer'), /createGLBackend/);
  assert.match(fn('render'), /GLR\.setLayer\(1\)/);
});
test('a polygon that crosses the near plane is trimmed before its depth bias is worked out', () => {
  // the bias is per vertex: left behind the camera, a vertex loses it and road markings underfoot sink into the road
  const i = source.indexOf('const PJ_A=[]'), code = source.slice(i, source.indexOf('// Static geometry recorder', i));
  const view = new Function('activeCamera', 'frameFocal', 'frameCenter', 'cw', 'ch', 'fPC', 'fPS', 'PROJECTION_NEAR', 'TEX_BIAS', 'uvShift', `${code};return (p,tex)=>{const n=viewPoly(p,tex,1,1,0,0);return pjQ.slice(0,n).map(o=>({...o}));};`)(
    { x: 1000, y: 2000, z: 17, cos: 1, sin: 0 }, 780, 290, 1280, 720, 1, 0, 10, 0, uvShift);
  const strip = (x0, x1) => [[x0, -1], [x1, -1], [x1, 1], [x0, 1]].map(([x, y]) => ({ x: 1000 + x, y: 2000 + y, z: 0 }));
  assert.equal(view(strip(50, 90), {}).length, 4, 'in front: passed through whole');
  assert.equal(view(strip(-90, -50), {}).length, 0, 'behind: dropped');
  const cut = view(strip(-40, 90), {});
  assert.ok(cut.length >= 3 && cut.every(p => p.x >= 10 - 1e-9), 'crossing: no vertex nearer than the near plane');
  assert.ok(cut.every(p => 290 + 17 * 780 / p.x <= 2 * 720 + 1e-6), 'and none further than a screen past the edge');
  assert.ok(Math.max(...cut.map(p => p.x)) === 90 && cut.every(p => Math.abs(p.tu - 1000 - p.x) < 1e-6 && Math.abs(p.tv - 2000 - p.y) < 1e-6), 'the rest stays put, texture and all');
});
test('renderer hardening: the GPU projects and clips, and buffers are persistent', () => {
  const game = source;
  const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(gl, /gl_Position=vec4\(cx, cy, cz, d\)/, 'the vertex shader projects (camera-relative world vertices in)');
  assert.match(game, /function viewPoly\(/, 'polygons are only culled on the CPU, not projected');
  assert.doesNotMatch(game, /function camPoly|function screenPoly|function clipGuard/, 'no CPU projection or clipping');
  assert.match(gl, /gl\.bufferSubData\(gl\.ARRAY_BUFFER, 0, L\.u8, 0, bytes\)/, 'vertex lists are written into persistent buffers');
  assert.doesNotMatch(gl, /bufferData\(gl\.ARRAY_BUFFER, L\.u8\.subarray/, 'no per-draw buffer re-creation');
  const drawFn = gl.slice(gl.indexOf('function draw(L)'), gl.indexOf('function draw(L)') + 900);
  assert.doesNotMatch(drawFn, /gl\.bufferData\(/, 'a buffer in use is never resized in place');
  assert.match(drawFn, /retired\.push/, 'outgrown buffers are swapped for fresh ones and retired');
});

test('weather, helicopter, shadows and density are wired into the client', () => {
  const game = source;
  const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(game, /from '@port-meridian\/shared\/weather'/, 'weather comes from the shared timeline');
  assert.match(game, /if \(mode !== 'offline' \|\| wxForce\) setWetness\(wx\.wet\)/, 'online prediction uses the same road grip as the server');
  assert.match(game, /env = applyWeather\(environment\(\)\)/);
  assert.match(gl, /uniform vec2 uWet;/); assert.match(gl, /gl\.uniform2f\(U\.uWet, env\.wet \|\| 0, env\.rain \|\| 0\)/, 'wet-road shading');
  assert.match(game, /function updateHeliViews\(\)/, 'the rotor sound follows the nearest turning helicopter');
  assert.doesNotMatch(game, /onHeliMsg|heliNet|drawSearchlight/, 'the police helicopter is gone (v21)');
  assert.match(game, /drawSunShadows\(c\);/, 'sun shadows for moving things');
  assert.match(game, /W\.buildWorld\(seed \|\| randomSeedName\(\), \{ fill: density \}\)/, 'city density reaches the generator');
  assert.match(game, /buildClientWorld\(w\.seed, w\.density \|\| 'full'\)/, 'online, the server decides the density');
  for (const id of ['weatherTag', 'weatherToggle', 'densityToggle']) assert.match(html, new RegExp(`id="${id}"`));
});

test('finishing pass: smoothed edges, shape from depth, distance softening that spares near edges and lights, a LOOK setting', () => {
  const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // the post shader reads distance back from depth: it must invert the vertex shader's projection
  const N = 4, F = 70000;
  for (const d of [10, 400, 4000, 30000, 69000]) {
    const zn = (F + N) / (F - N) - 2 * F * N / ((F - N) * d), z = (zn + 1) / 2, back = 2 * F * N / ((F + N) - (z * 2 - 1) * (F - N));
    assert.ok(Math.abs(back - d) / d < 1e-9, `distance ${d} comes back as ${back}`);
  }
  assert.match(gl, /const float N=4\.0, F=70000\.0, ZA=/, 'the vertex shader projects with the near and far planes'); assert.match(gl, /const float N=4\.0, F=70000\.0;/, 'the finishing pass linearises depth with the same planes');
  assert.match(gl, /antialias: false/, 'MSAA lives in the offscreen target, not the canvas');
  assert.match(gl, /renderbufferStorageMultisample\(gl\.RENDERBUFFER, samples, fmt, w, h\)/);
  assert.match(gl, /for \(const samples of \[Math\.min\(4, max\), 0\]\)/, 'falls back to no MSAA, then to drawing straight to the canvas');
  assert.match(gl, /gl\.bindFramebuffer\(gl\.FRAMEBUFFER, usePost \? \(RT\.ms \|\| RT\.rs\) : null\)/);
  assert.match(gl, /float w=farK\(lin\(uv\+off\)\)\*exp/, 'far pixels mix only with far samples: no near edge smears into the skyline');
  assert.match(gl, /vec4 acc=c\*2\.5; float ws=2\.5;/, 'a touch: the pixel keeps most of its weight');
  assert.match(gl, /c=mix\(b,c,smoothstep\(0\.015,0\.08,luma\(c\.rgb\)-luma\(b\.rgb\)\)\)/, 'lamps and lit windows stay sharp');
  assert.match(gl, /if\(lMax-lMin<max\(0\.035,lMax\*0\.11\)\) return M;/, 'FXAA leaves flat areas alone');
  assert.match(source, /blur:postPref==='on'\?1\.1\*\(1-\.5\*smooth01\(\(env\.night-\.2\)\/\.5\)\):0,near:4000,far:30000/, 'about a pixel from 400 m to 3 km, half at night');
  assert.match(source, /shim:postPref==='on'\?\.35\*smooth01\(\(env\.sunDir\[2\]-\.12\)\/\.35\)\*\(1-wx\.fog\)\*\(1-wx\.rain\)\*\(1-wx\.storm\):0/, 'heat shimmer only in sun and clear air');
  // shape from depth: ambient occlusion and edge shading in their own pass, blurred where depth agrees
  assert.match(gl, /if\(uMode==1\)\{ o=vec4\(shape\(vT\)\*0\.5,0\.0,0\.0,1\.0\); return; \}/);
  assert.match(gl, /float w=exp\(-abs\(lin\(t\)-d0\)\/\(d0\*0\.015\+0\.5\)\);/, 'the blur never crosses a silhouette');
  assert.match(gl, /gl\.activeTexture\(gl\.TEXTURE4\); gl\.bindTexture\(gl\.TEXTURE_2D, null\);[^\n]*\n\s*gl\.bindFramebuffer\(gl\.FRAMEBUFFER, RT\.shf\)/, 'the shape target is unbound before it is drawn into (no feedback loop)');
  const bayer = new Set(); for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) bayer.add(((x ^ y) & 1) * 8 + (y & 1) * 4 + ((x ^ y) & 2) + ((y >> 1) & 1));
  assert.equal(bayer.size, 16, 'the 4×4 turn pattern covers all sixteen turns, so the 4×4 blur cancels it');
  assert.match(source, /ao:postPref==='on'\?\.8\*\(1-\.4\*smooth01\(\(env\.night-\.2\)\/\.5\)\):0,aoR:55,edge:postPref==='on'\?\.5:0,shapeFar:2500/);
  assert.match(html, /LOOK <b id="postName">/); assert.match(source, /store\.get\('pm\.post\.v16', 'on'\)/);
  assert.match(source, /const POST_ORDER = \['on', 'aa', 'off'\]/);
});

test('near buildings have chamfered corners, and the ledges wrap round them', () => {
  const f = fn('facadeSection');
  assert.match(f, /const k=near\?clamp\(Math\.min\(w,h\)\*\.03,2,5\.5\):0;/);
  assert.match(f, /\[0,-1,x\+k,y,x\+w-k,y,b\.g00,b\.g10\]/, 'walls stop k short of the corners');
  // the corner pieces' courses meet the walls' courses (1.1 out, ends extended .456) on their outer lines
  const o = 1.1, e = o * (Math.SQRT2 - 1);
  assert.ok(Math.abs(e - .456) < .001);
  assert.match(f, /PA=zz=>\(\{x:A\.x\+sx\*1\.1,y:A\.y\+sy\*\.456,z:zz\}\),PB=zz=>\(\{x:B\.x\+sx\*\.456,y:B\.y\+sy\*1\.1,z:zz\}\)/);
  assert.match(f, /ee=k\?\.46:1\.1/);
});
