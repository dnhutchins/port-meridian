// (v25.16) The pauses on long drives: what is worked out ahead comes a small piece at a time, and far things are not kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';

test('look-ahead: no single step works out a railway line with all its lakes', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let steps = 0, lakes = 0, lines = 0, was = [W.__lakes.size, W.__railLines.size];
  for (const [x, y] of [[-14000, 1500], [70000, -40000]]) for (const step of W.__lookAhead({ x: x - 16000, y: y - 16000, w: 32000, h: 32000 }, true)) {
    void step; const now = [W.__lakes.size, W.__railLines.size]; steps++; lakes = Math.max(lakes, now[0] - was[0]); lines = Math.max(lines, now[1] - was[1]); was = now;
  }
  assert.ok(steps > 150, `in many steps (${steps})`); assert.ok(lakes <= 5, `at most a corner's lakes in a step (${lakes})`); assert.ok(lines <= 2, `a line and the one it crosses at most (${lines})`);
});
test('look-ahead: a highway\'s points are made when asked for, the same ones, inside its box', () => {
  const H = W.__highway(7, -5, 0), P = H.pts; assert.ok(Object.getOwnPropertyDescriptor(H, 'pts').get, 'made on demand'); assert.equal(H.pts === P, true, 'once');
  assert.ok(P.length > 100 && P.every(p => p.x >= H.box.x && p.x <= H.box.x + H.box.w && p.y >= H.box.y && p.y <= H.box.y + H.box.h));
});
test('land: the same height whatever was asked before, and no crash for a place that is no number', () => {
  const at = [[0, 0], [31000, -8000], [30999, -8000], [-52000, 41000]], a = at.map(([x, y]) => W.terrainHeight(x, y));
  assert.ok(Number.isNaN(W.terrainHeight(NaN, 0)));
  W.buildWorld('harbor-falcon-42', { render: false }); assert.deepEqual(at.slice().reverse().map(([x, y]) => W.terrainHeight(x, y)).reverse(), a);
});
