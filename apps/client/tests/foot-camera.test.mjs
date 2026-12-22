import test from 'node:test';
import assert from 'node:assert/strict';
import './fake-page.mjs';
const { followYaw, turnPose, LOOK_HOLD, FOLLOW_RATE } = await import('../src/foot-camera.js');
const { heroPose } = await import('../src/people.js');

// v22.14: the camera on foot follows gently, and never against your hand
const go = (yaw, move, secs, { idle = 9, sp = 62, hz = 60 } = {}) => { for (let t = 0; t < secs; t += 1 / hz) { const a = typeof move === 'function' ? move(yaw) : move; yaw = followYaw(yaw, Math.cos(a) * sp, Math.sin(a) * sp, idle, 1 / hz); idle += 1 / hz; } return yaw; };

test('camera: it comes round behind you when you walk off to the side', () => {
  const y = go(0, Math.PI / 2, 6); assert.ok(y > 1.2 && y < Math.PI / 2 + .01, String(y)); assert.ok(go(0, -Math.PI / 2, 1) < -.4);
  assert.ok(Math.abs(go(0, Math.PI / 2, 1, { hz: 30 }) - go(0, Math.PI / 2, 1, { hz: 144 })) < .02, 'the same at any frame rate');
  assert.ok(Math.abs(go(0, y => y + Math.PI / 2, 1)) <= FOLLOW_RATE + .02, 'gently');
});
test('camera: straight on or straight back it holds, and standing still it holds', () => {
  assert.ok(Math.abs(go(0, y => y, 5)) < 1e-9); assert.ok(Math.abs(go(0, y => y + Math.PI, 5)) < 1e-6, 'S never flips the view'); assert.equal(go(.7, 2, 5, { sp: 0 }), .7);
});
test('camera: a look by hand is left alone, then the following eases in', () => {
  assert.equal(go(0, Math.PI / 2, LOOK_HOLD - .1, { idle: 0 }), 0); const soon = go(0, Math.PI / 2, .2, { idle: LOOK_HOLD }), later = go(0, Math.PI / 2, .2); assert.ok(soon > 0 && soon < later / 2);
});
test('the figure leans into a turn, steps round when it turns on the spot, and settles', () => {
  const A = {}; turnPose(A, 0, 62, 1 / 60); let a = 0, pace = 0; for (let i = 0; i < 12; i++) pace = turnPose(A, a += .08, 62, 1 / 60); assert.ok(A.bank > .3 && A.bank < 1.5); assert.equal(pace, 62);
  for (let i = 0; i < 60; i++) turnPose(A, a, 62, 1 / 60); assert.ok(Math.abs(A.bank) < .01);
  const B = {}; turnPose(B, 0, 0, 1 / 60); assert.ok(turnPose(B, .1, 0, 1 / 60) > 20, 'the legs step'); assert.equal(turnPose(B, .1, 0, 1 / 60), 0); assert.ok(Math.abs(B.bank) < .01, 'no lean standing');
  const p = { x: 0, y: 0, a: 0, speed: 62, phase: 1 }, head = q => heroPose(q, 0).L(0, 0, 18); assert.ok(head({ ...p, bank: 1 }).y > head(p).y + .5, 'to the right for a right turn'); assert.equal(heroPose({ ...p, bank: 1 }, 0).L(0, 0, 0).y, 0, 'from the feet');
});
