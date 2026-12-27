import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.27: the sun's shadow map (gl-renderer.js shadowPass, game.js shadowSetup). The shadow pass uses the picture's
// own vertex shaders with SHADOW, which keeps everything they decide and swaps only the projection; the flat
// shadows give way to the map inside it.
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const shader = name => { const i = gl.indexOf(`const ${name} = \``); return gl.slice(i, gl.indexOf('}`;', i) + 3); };

test('sun shadows: every vertex shader that casts ends with the sun\'s projection, after everything it decides', () => {
  for (const [name, p] of [['VS', 'aPos'], ['MESH_VS', 'p'], ['MODEL_VS', 'p'], ['TREE_VS', 'q']]) {
    const src = shader(name);
    assert.ok(src.includes('vec4 shClip(vec3 p){ return vec4((p.xy+uShA.xy*p.z-uShB.xy)*uShA.z, 1.0-2.0*(p.z-uShB.z)*uShB.w, 1.0); }'), name);
    assert.match(src, new RegExp(`#ifdef SHADOW\\n  gl_Position=shClip\\(${p}\\);[^\\n]*\\n#endif\\n\\}\`;$`), `${name}: the last thing in main`);
  }
  // the building meshes keep MESH_OBJ's hide tests: a hidden corner still returns early, and OBJ_CUT drops its triangle
  const mesh = shader('MESH_VS'), hideAt = mesh.indexOf('if(hide||ob<=0.0){'), shAt = mesh.lastIndexOf('gl_Position=shClip(p)');
  assert.ok(hideAt > 0 && hideAt < shAt);
  assert.match(gl, /obj: sceneProgram\(MESH_VS, SHADOW_FS, \['MESH_OBJ', 'OBJ_CUT', 'SHADOW'\]\)/);
  assert.match(shader('SHADOW_FS'), /#ifdef OBJ_CUT\n {2}if\(vHid>0\.0\) discard;\n#endif/);
});

test('sun shadows: the look-up finds the place the pass drew to (the same slide, depth = clip depth / 2 + 1/2)', () => {
  const fs = shader('FS');
  assert.ok(fs.includes('vec2 g=(p.xy+uShA.xy*p.z-uShB.xy)*uShA.z;'));
  assert.ok(fs.includes('float z=1.0-(p.z-uShB.z)*uShB.w'));
  // the formulas, numerically: a point and its shadow on the ground below the sun's ray land on the same texel
  const d = [.6, -.3], half = 750, G = [123, -45], lo = -800, inv = 1 / 4400;
  const clip = p => [(p[0] + d[0] * p[2] - G[0]) / half, (p[1] + d[1] * p[2] - G[1]) / half, 1 - 2 * (p[2] - lo) * inv];
  const top = [200, 100, 300], ground = [top[0] + d[0] * 300, top[1] + d[1] * 300, 0], a = clip(top), b = clip(ground);
  assert.ok(Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12, 'same place in the map');
  assert.ok(a[2] < b[2], 'the higher point is nearer the sun');
  assert.ok(Math.abs((1 - (ground[2] - lo) * inv) - (b[2] * .5 + .5)) < 1e-12, 'look-up depth = written depth');
});

test('sun shadows: as dark as the flat shadows, on what faces the sun, and the flat shadows give way to the map', () => {
  const fs = shader('FS');
  assert.ok(fs.includes('shs=uShK.x*(1.0-sunVis(vP,Nf))*clamp(lp/max(uSun.z,0.2),0.0,1.0)'), 'only where the sun reached');
  assert.ok(fs.includes('c=mix(c,vec3(14.0,22.0,34.0)/255.0,shs);'), 'the flat shadows\' colour');
  assert.match(game, /const color=`rgba\(14,22,34,\$\{strength\.toFixed\(3\)\}\)`;/, 'which is this one');
  assert.ok(/strength=smooth01\(\(s\[2\]-\.05\)\/\.14\)\*\.36\*\(env\.shadowK\?\?1\)/.test(game) && game.includes('k:.36*shadowDir.k,'), 'and strength');
  assert.match(fs, /#ifndef NOLOCAL\n {2}if\(uShOn>0 && lf>0\.0\)/, 'not on the far programs');
  assert.ok(fs.includes('if(mat==255){ float sa=a*(1.0-fog)*(1.0-shCov(vP));'), 'flat shadow decals fade out inside the map');
  assert.ok(fs.includes('if(vEx.w<-0.5) a*=1.0-shCov(vP);') && shader('TREE_VS').includes('if(want==3) vEx.w=-1.0;'), 'and the trees\' flat shadows');
  assert.ok(!/vEx\.w=-|vEx=vec4\([^;]*-1\.0/.test(shader('VS') + shader('MESH_VS') + shader('MODEL_VS') + shader('INST_VS')), 'nothing else marks itself a tree shadow');
  // buildings cast whole, glass and all (they are hollow behind it); a car's glass and the frame's see-through polygons don't
  const pass = gl.slice(gl.indexOf('function shadowPass'), gl.indexOf('function end('));
  assert.ok(pass.includes('n = M.opaque + M.trans') && pass.includes('mqueue.length') && !pass.includes('mtrans') && pass.includes('draw(lists[1][0])'));
});

test('sun shadows: only outdoors by day, the map placed ahead and kept until it has to move', () => {
  const setup = game.slice(game.indexOf('function shadowSetup'), game.indexOf('function shadowReaches'));
  assert.match(setup, /if\(!sunShadowsOn\|\|!GLR\|\|!GLR\.shadowsOK\|\|shadowDir\.k<\.03\)return;/, 'none at night or under cloud');
  const render = game.slice(game.indexOf('function render(dt)'), game.indexOf('function resize()'));
  assert.ok(render.includes('setupFrameLighting(); shadowSetup(c);'));
  const inside = game.slice(game.indexOf('function renderInterior'), game.indexOf('function render(dt)'));
  assert.ok(!inside.includes('shadowSetup'), 'no shadow map inside');
  assert.match(game, /const SH_HALF=750\*VIEW,SH_N=2048\*VIEW,/, '150 m, 2048 texels (times VIEW: the same texels, a larger square)');
  // the map's centre is snapped to texels in the ground plane, so the shadows don't crawl as the camera moves
  assert.ok(setup.includes('gx:Math.round((ax+shadowDir.x*az)/SH_TX)*SH_TX'));
  assert.match(game, /if\(!C\.view\)\{\n {6}\/\/ out of view, but its shadow may fall in it\n {6}if\(shR\)/, 'buildings behind the camera still cast');
  // a building mesh loaded or dropped where it can shadow the map redraws the kept part at once (not only on a timer)
  assert.ok(game.includes('if(SHW&&shH!==SHK.meshes){SHK.meshes=shH;SHW.redraw=true;}'));
  assert.match(game, /get sunShadows\(\) \{ return sunShadowsOn; \}, set sunShadows\(v\)/);
});
