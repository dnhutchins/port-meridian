import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.19: __pm.objDebug switches parts of the building-mesh shader, for bisecting what some GPUs draw wrongly
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('objDebug (v21.19): every switch is wired, and 0 leaves the shader as it was', () => {
  assert.match(gl, /uniform vec4 uObj; uniform vec4 uHide; uniform float uDbg;/);
  assert.match(gl, /const UNIFORMS = \['uDbg',/);
  assert.match(gl, /gl\.uniform1f\(P\.U\.uDbg, objDbg\)/, 'set with each building-mesh program');
  assert.match(gl, /MP\.obj\[\(objDbg & 64 \? 1 : objDbg & 128 \? 0 : oqueue\[i \+ 1\] \? 0 : 1\) \+ \(objDbg & 256 \? 2 : 0\)\]/, '64 far program, 128 near, 256 the dropping variants (v21.21)');
  for (const [bit, what] of [[1, '(dbg&1)!=0?(t&1)==0'], [2, '(dbg&2)==0&&(length(cc-uHide.xy)'], [4, 'int fc=(dbg&4)!=0?0:'], [8, 'ob=(dbg&8)!=0?255.0:'], [16, 'vCol=(dbg&16)!=0?vec4(0.0,2.0,0.0,1.0):vec4(0.0)']])
    assert.ok(gl.includes(what), `bit ${bit}`);
  assert.match(game, /get objDebug\(\) \{ return GLR \? GLR\.objDebug : 0; \}, set objDebug\(v\) \{ if \(GLR\) GLR\.objDebug = v; \}/);
});
