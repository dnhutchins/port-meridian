import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { stepFoot, stepInside, turnToward, FOOT_WALK } from '#engine/physics';

// v22.14: in third person the body turns toward where it walks (cmd.turn); in first it faces the view and steps sideways
W.buildWorld('harbor-falcon-42', { render: false });
const at = a => ({ x: W.SPAWN.x, y: W.SPAWN.y, a, vx: 0, vy: 0 }), wrap = W.angleWrap;
const DT = 1 / 60, run = (P, cmd, n, each) => { for (let i = 0; i < n; i++) { stepFoot(P, { f: 0, s: 0, h: 0, ...cmd }, DT); each?.(P, i); } return P; };

test('turning: D walks to the right facing right, never sideways', () => {
  let slid = 0; const P = run(at(0), { s: 1, turn: true }, 40, P => { const sp = Math.hypot(P.vx, P.vy); if (sp > 8) slid = Math.max(slid, Math.abs(wrap(Math.atan2(P.vy, P.vx) - P.a))); });
  assert.ok(Math.abs(wrap(P.a - Math.PI / 2)) < .03, `faces right: ${P.a}`); assert.ok(P.vy > FOOT_WALK * .8 && Math.abs(P.vx) < 6); assert.ok(slid < .6, `the feet go where the body faces: ${slid.toFixed(2)} rad at worst`);
});
test('turning: it is seen (a tenth to half a second), whatever the frame rate, and S turns right round', () => {
  for (const hz of [30, 60, 144]) for (const [cmd, to] of [[{ s: -1 }, -Math.PI / 2], [{ f: -1 }, Math.PI]]) {
    const P = at(0); let t = 0; while (Math.abs(wrap(P.a - to)) > .15 && t < 2) { stepFoot(P, { f: 0, s: 0, h: 0, turn: true, ...cmd }, 1 / hz); t += 1 / hz; }
    assert.ok(t > .1 && t < .55, `${hz} Hz: ${t.toFixed(2)} s`);
  }
});
test('turning: standing still the body keeps its heading while the view goes round', () => {
  const P = run(at(1), { h: -2, turn: true }, 60); assert.equal(P.a, 1);
});
test('first person: the body faces the view and A and D step sideways, as before', () => {
  const P = run(at(1), { h: 0, s: 1 }, 40); assert.equal(P.a, 0); assert.ok(P.vy > FOOT_WALK * .8);
});
test('a half-pushed stick walks slowly; inside, the figure turns too', () => {
  const P = run(at(0), { f: .5, turn: true }, 60); assert.ok(Math.abs(Math.hypot(P.vx, P.vy) - FOOT_WALK / 2) < 3);
  const b = W.buildings.find(q => W.interiorKindOf(q) === 'office' && W.doorsOf(q).length === 1), I = W.interiorFor(b), e = I.exits[0], Q = { inside: { I }, ix: e.x - e.nx * 30, iy: e.y - e.ny * 30, ia: 0 };
  Q.ia = wrap(Math.atan2(-e.ny, -e.nx) + Math.PI); const a0 = Q.ia; stepInside(Q, { f: 1, s: 0, h: Math.atan2(-e.ny, -e.nx) }, 1 / 30); stepInside(Q, { f: 1, s: 0, h: Math.atan2(-e.ny, -e.nx) }, 1 / 30);
  assert.ok(Math.abs(wrap(Q.ia - a0)) < .7, 'not at once'); assert.ok(Math.abs(turnToward(0, 1, .01)) <= .0901);
});
