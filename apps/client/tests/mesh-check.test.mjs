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
  assert.match(gl, /meshCreate, meshRead, (meshRewire, meshReload, )?meshFree,/);
  // the VAO's wiring is checked against the same table meshCreate sets it from
  assert.match(gl, /ELEMENT_ARRAY_BUFFER_BINDING\) !== M\.ibo/);
  assert.match(gl, /for \(const \[loc, n, type, norm, off\] of meshAttribs\(obj\)\) \{ gl\.enableVertexAttribArray\(loc\); gl\.vertexAttribPointer\(loc, n, type, norm, S, off\); \}/);
  assert.match(gl, /for \(const \[loc, n, type, norm, off\] of meshAttribs\(M\.obj\)\)/);
  assert.match(game, /badVao:0,nonFinite:0/);
  // (v21.18) the uploaded bytes' checksum, kept with the mesh, tells a GPU copy gone wrong from a different recording
  assert.match(game, /J\.mesh=GLR\.meshCreate\(P,true\);J\.mesh\.sum=\[bytesSum\(P\.verts\),bytesSum\(P\.idx\)\];/);
  assert.match(game, /'the GPU copy changed after upload'/);
  assert.match(game, /'recorded differently when it was built \(the GPU holds what was uploaded\)'/);
});
