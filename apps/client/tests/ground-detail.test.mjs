import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMaterials } from '../src/textures.js';

// v21.13: near the camera the ground's pixel shader draws a detail layer over each ground material at four
// times its frequency, faded out by 25 m. The detail layers must be fine grain only, with a mean of 1, so
// they sharpen the ground at your feet without changing its colour, brightness or larger pattern.
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('ground detail layers: mean 1 in every channel, and no pattern larger than a few centimetres', () => {
  const T = buildMaterials();
  for (const name of ['dAsphalt', 'dStone', 'dGrass']) {
    const m = T[name]; assert.ok(m, `${name} exists`);
    const { size: S, color } = m.gl;
    for (let ch = 0; ch < 3; ch++) {
      let s = 0; for (let i = ch; i < color.length; i += 4) s += color[i];
      const mean = s / (S * S) / 127.5;
      // (the shader multiplies by it as it is: within 8-bit rounding of 1)
      assert.ok(Math.abs(mean - 1) < .01, `${name} channel ${ch}: mean multiplier ${mean.toFixed(3)} is near 1`);
    }
    // blocks of 32 by 32 texels (19 cm at four times the frequency) all look alike: grain, not features
    const B = 32, means = [];
    for (let by = 0; by < S; by += B) for (let bx = 0; bx < S; bx += B) {
      let s = 0; for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) s += color[(y * S + x) * 4 + 1];
      means.push(s / (B * B));
    }
    const avg = means.reduce((a, b) => a + b, 0) / means.length, sd = Math.sqrt(means.reduce((a, b) => a + (b - avg) ** 2, 0) / means.length);
    assert.ok(sd / avg < .035, `${name}: block means vary by ${(100 * sd / avg).toFixed(1)}% (fine grain only)`);
    assert.equal(m.cutout, false); assert.equal(m.emit, false);
  }
});

test('ground detail: every ground layer has its detail layer; the shader fades it by 25 m and keeps brightness', () => {
  for (const [l, d] of [['asphalt', 'dAsphalt'], ['concrete', 'dStone'], ['slabs', 'dStone'], ['tiles', 'dStone'], ['rock', 'dStone'], ['grass', 'dGrass'], ['gravel', 'dStone']])
    assert.ok(game.includes(`[T.${l}, T.${d}]`), `${l} is drawn with ${d} near the camera`);
  assert.match(gl, /uniform int uDetL\[32\];/);
  assert.match(gl, /int dl=uDetL\[li\]; gk=dl>=0\?uGDet\*\(1\.0-smoothstep\(70\.0,250\.0,vD\)\):0\.0;/, 'full at the camera, gone by 25 m, only where a layer has detail');
  assert.match(gl, /if\(gk>0\.002\)\{/, 'far ground pixels skip the detail reads');
  assert.match(gl, /t\.rgb\*=mix\(vec3\(1\.0\),texture\(uTex,uvD\)\.rgb\*2\.0,0\.55\*gk\);/, 'the detail colour, mean 1, multiplies the layer');
  assert.match(gl, /vec2 nxy=\(m\.rg\*2\.0-1\.0\+dnx\)\*uDetail;/, 'its bump joins the layer\'s');
  // until the ground layers are set, no layer has detail (a zero would map everything to layer 0)
  assert.match(gl, /if \(U\.uDetL\) gl\.uniform1iv\(U\.uDetL, new Int32Array\(32\)\.fill\(-1\)\);/);
  // the switch, and the detail setting at zero turning it off
  assert.match(gl, /gl\.uniform1f\(U\.uGDet, groundDetail && detail > 0 \? 1 : 0\);/);
  assert.match(game, /get groundDetail\(\) \{ return GLR\.groundDetail; \}, set groundDetail\(v\) \{ GLR\.groundDetail = v; \}/);
});
