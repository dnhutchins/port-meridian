import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.16: __pm.meshCheck() compares every finished building mesh on the GPU (read back) with a fresh pack
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');

test('mesh check (v21.16): on __pm, reading the GPU copy back', () => {
  assert.match(game, /window\.__pm = \{ meshCheck: bldMeshCheck,/);
  assert.match(game, /function bldMeshCheck\(\)\{[\s\S]{0,400}recordBuildingMesh\(M,b,objs,which==='near'\)[\s\S]{0,200}GLR\.meshRead\(B\.mesh\)/);
  assert.match(gl, /function meshRead\(M\) \{[\s\S]{0,400}getBufferSubData\(gl\.ARRAY_BUFFER[\s\S]{0,200}getBufferSubData\(gl\.COPY_READ_BUFFER/);
  assert.match(gl, /meshCreate, meshRead, meshFree,/);
});
