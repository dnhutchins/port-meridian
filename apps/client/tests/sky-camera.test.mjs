import test from 'node:test';
import assert from 'node:assert/strict';
import './fake-page.mjs';
const { skyStep, skyPose, skyBlend, SKY_UP, SKY_DOWN, SKY_H } = await import('../src/scene-camera.js');
const { DIALOGUES } = await import('../../../packages/shared/src/dialogue.js');

// v22.15: the camera lifts over the city for the power-on, and is back before the next line
const me = { x: 1000, y: -500 }, city = [...Array.from({ length: 12 }, (_, i) => [4000 + i * 150, -500 + i * 20, 900]), [1000, 900, 60]], each = L => fn => L.forEach(([x, y, t]) => fn(x, y, t));

test('sky camera: up and down in the beats the dialogue gives it', () => {
  const N = DIALOGUES['harold-intro'].nodes; assert.ok(N.n8a.wait >= SKY_UP && N.n8c.wait >= SKY_DOWN); assert.equal(N[N.n8b.next].view, undefined);
  let k = 0; for (let t = 0; t < N.n8a.wait; t += 1 / 60) k = skyStep(k, true, 1 / 60); assert.equal(k, 1); for (let t = 0; t < N.n8c.wait; t += 1 / 60) k = skyStep(k, false, 1 / 60); assert.equal(k, 0);
});
test('sky camera: looks toward most of the city from behind you, over what stands near', () => {
  const q = skyPose(me, 10, 0, each(city)); assert.ok(Math.abs(q.yaw) < .3, String(q.yaw)); assert.ok(q.x < me.x - 1200 && q.z >= 10 + SKY_H); assert.ok(q.pitch < -.3);
  const t = skyPose(me, 10, 0, each([...city, [q.x + 100, q.y, 2000]])); assert.ok(t.z >= 2100 && t.z <= 2610);
  assert.ok(Number.isFinite(skyPose(me, 0, 1, each([])).x), 'an empty town too');
});
test('sky camera: starts and ends where the talk is, rises before it backs off, and never jumps', () => {
  const low = { x: 0, y: 0, z: 40, yaw: 3, pitch: -.2 }, high = { x: -900, y: 0, z: 900, yaw: -3, pitch: -.4 };
  for (const [k, p] of [[0, low], [1, high]]) for (const f of ['x', 'y', 'z', 'yaw', 'pitch']) assert.ok(Math.abs(skyBlend(low, high, k)[f] - p[f]) < 1e-9, f);
  const m = skyBlend(low, high, .3); assert.ok((m.z - 40) / 860 > 2 * -m.x / 900); assert.ok(Math.abs(m.yaw) > 2.9, 'the short way round');
  let was = low; for (let k = 0; k <= 1.0001; k += 1 / 168) { const q = skyBlend(low, high, Math.min(1, k)); assert.ok(Math.hypot(q.x - was.x, q.z - was.z) < 30); was = q; }
});
// v22.17: at some frame rates the climb landed a hair short of the top, where the curve gave NaN; the horizon kept it, and
// every frame after that failed to draw
test('sky camera: a number at every frame rate, and the horizon gets over a bad frame', async () => {
  const low = { x: 0, y: 0, z: 40, yaw: 3, pitch: -.2 }, high = { x: -900, y: 0, z: 900, yaw: -3, pitch: -.4 }, fine = k => Object.values(skyBlend(low, high, k)).every(Number.isFinite);
  for (let i = 1; i < 20000; i++) assert.ok(fine(1 - i * 1e-9) && fine(1 - i * 5e-17), String(i));
  for (const hz of [30, 60, 75, 90, 120, 144, 165, 240]) for (let s = 0; s < 40; s++) for (const on of [true, false]) { let k = on ? 0 : 1, last = 1000 + s * 37.123; const t0 = last; for (let i = 1; on ? k < 1 : k > 0; i++) { const t = Math.round((t0 + i * 1000 / hz) * 1000) / 1000; k = skyStep(k, on, (t - last) / 1000); last = t; assert.ok(fine(k), `${hz} Hz, k ${k}`); } }
  const { readFileSync } = await import('node:fs'); assert.match(readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), /skyEdgeZ===null\|\|!\(Math\.abs\(z-skyEdgeZ\)<=2000\)\?z:/);
});
