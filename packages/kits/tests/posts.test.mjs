// (v25.0) Whoever walks starts a fight where you can walk to them: a guard in a walled-off corner made one that couldn't be won.
import test from 'node:test';
import assert from 'node:assert/strict';
import { N, CELL, HIGH, idx, cellCentre, cellAt } from '#kits/combat';
import { lineUp, settle, walkable } from '#kits/fights';

const board = () => { const grid = new Array(N * N).fill(0); for (let y = 0; y < N; y++) grid[idx(8, y)] = HIGH; return { ox: 0, oy: 0, z: 0, grid }; };   // a wall from edge to edge: seven squares' width behind it
const at = (G, x, y) => cellCentre(G, x, y);

test('a guard behind the wall is put on your side of it; a drone, which flies, stays', () => {
  const G = board(), me = { ...at(G, 20, 16), a: 0 }, open = walkable(G, me.x, me.y);
  assert.ok(open.has(idx(20, 16)) && !open.has(idx(4, 16)));
  const posts = [{ id: 'g1', kind: 'guard', ...at(G, 4, 16) }, { id: 'g2', kind: 'guard', ...at(G, 25, 10) }, { id: 'd1', kind: 'drone', ...at(G, 5, 5) }];
  const F = lineUp(G, me, { charge: 50, tools: ['arc'] }, posts), g1 = F.find(f => f.id === 'g1');
  assert.ok(open.has(idx(g1.cx, g1.cy)), 'g1 can be walked to'); assert.ok(Math.abs(g1.cx - 9) <= 1 && Math.abs(g1.cy - 16) <= 5, 'and is as near its post as may be');
  assert.deepEqual([F.find(f => f.id === 'g2').cx, F.find(f => f.id === 'g2').cy], [25, 10]); assert.deepEqual([F.find(f => f.id === 'd1').cx, F.find(f => f.id === 'd1').cy], [5, 5]);
});
test('posts that can be reached stay as they are, and two never share a square', () => {
  const G = board(), me = at(G, 20, 16), ok = [{ id: 'a', kind: 'guard', ...at(G, 12, 12) }]; assert.equal(settle(G, me.x, me.y, ok)[0], ok[0]);
  const two = settle(G, me.x, me.y, [{ id: 'a', kind: 'guard', ...at(G, 4, 16) }, { id: 'b', kind: 'guard', ...at(G, 4, 16) }]).map(q => { const c = cellAt(G, q.x, q.y); return idx(c.cx, c.cy); });
  assert.notEqual(two[0], two[1]); assert.ok(CELL > 0);
});
