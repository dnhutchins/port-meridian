import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.20: __pm.meshRewire() and __pm.meshReload() redo each building mesh's VAO, or its buffers, on the GPU
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('meshRewire and meshReload (v21.20): wired to the console, new VAO before the old goes, same-size reloads only', () => {
  assert.match(game, /meshRewire: \(\) => bldMeshRedo\('rewire'\), meshReload: \(\) => bldMeshRedo\('reload'\)/);
  assert.match(gl, /meshCreate, meshRead, meshRewire, meshReload, meshFree,/);
  assert.match(gl, /const old = M\.vao, vao = gl\.createVertexArray\(\)[\s\S]{0,400}M\.vao = vao; gl\.deleteVertexArray\(old\);/, 'the new VAO is made before the old one is deleted');
  assert.match(gl, /function meshRewire[\s\S]{0,300}for \(const \[loc, n, type, norm, off\] of meshAttribs\(M\.obj\)\)/, 'the same attribute table as meshCreate');
  assert.match(gl, /gl\.bindBuffer\(gl\.COPY_WRITE_BUFFER, M\.ibo\); gl\.bufferData\(gl\.COPY_WRITE_BUFFER, m\.idx/, 'the index buffer reloaded without touching a VAO');
  assert.match(game, /P\.verts\.byteLength\+P\.idx\.byteLength!==B\.mesh\.bytes\|\|P\.opaque!==B\.mesh\.opaque\|\|P\.trans!==B\.mesh\.trans\)\{out\.skipped\+\+;continue;\}/, 'a different-sized pack is skipped');
  assert.match(game, /GLR\.meshReload\(B\.mesh,P\);B\.mesh\.sum=\[bytesSum\(P\.verts\),bytesSum\(P\.idx\)\]/, 'the checksum follows the reload');
});
