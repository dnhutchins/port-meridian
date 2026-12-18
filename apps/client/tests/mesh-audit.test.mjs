import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.21: __pm.meshAudit() replays the building shader's hiding per corner; objDebug 256 drops triangles with a hidden corner
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('meshAudit (v21.21): on __pm, from the last opaque pass, the shader tests replayed', () => {
  assert.match(game, /window\.__pm = \{ meshCheck: bldMeshCheck, meshAudit: bldMeshAudit,/);
  assert.match(gl, /if \(pass === 'opaque'\) objLast = \{ q: oqueue\.slice\(\), cam: \[f\.x, f\.y, f\.z\], H \};/);
  assert.match(gl, /get objLast\(\) \{ return objLast; \}/);
  const audit = game.slice(game.indexOf('function bldMeshAudit'), game.indexOf('function bldMeshCheck'));
  // each of the shader's hide tests has its replay
  for (const what of ["why.push('distance')", "why.push('lit')", "why.push('camera by')", "why.push('one-sided')", "why.push('faded')"]) assert.ok(audit.includes(what), what);
  assert.ok(audit.includes('t&128?(t&1?dc>=DEEP_R:(dc<DEEP_R||dc>=1500)):((t&1)&&dc>=1500)||((t&2)&&dc<1500)'), 'the distance test as in MESH_OBJ');
  assert.ok(gl.includes('bool hide=((t&128)!=0?((dbg&1)!=0?(t&1)==0:(t&1)!=0?dc>=DEEP_R:(dc<DEEP_R||dc>=1500.0)):((t&1)!=0&&dc>=1500.0)||((t&2)!=0&&dc<1500.0))||((t&4)!=0&&uObj.x>0.5)||((t&8)!=0&&uObj.x<0.5);'), 'the shader test the audit replays (change both together)');
});

test('OBJ_CUT (v21.21, the default since v21.22): a triangle with a hidden corner is dropped; objDebug 256 goes back', () => {
  assert.match(gl, /obj: \[\['MESH_OBJ', 'MESH_NEAR', 'OBJ_CUT'\], \['MESH_OBJ', 'OBJ_CUT'\], \['MESH_OBJ', 'MESH_NEAR'\], \['MESH_OBJ'\]\]/, 'the dropping programs first');
  assert.match(gl, /#ifdef OBJ_CUT\n {4}vHid=\(hide\|\|ob<=0\.0\)\?1\.0:0\.0;\n#endif/);
  assert.match(gl, /void main\(\)\{\n#ifdef OBJ_CUT\n {2}if\(vHid>0\.0\) discard;\n#endif/);
  // the picture's and (v21.27) the shadow pass's: the same triangles go in both
  // (v21.29) and the true-depth pass of the lots' ground (a props mesh)
  assert.equal((gl.match(/discard;\n#endif/g) || []).length, 3, 'the drop only in the OBJ_CUT builds');
});
