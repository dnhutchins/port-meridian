import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { stepVehicle, KMH_PER_WORLD_SPEED } from '../src/physics.js';

// v19.6: the black business jets are Meridian Shadows, ~620 km/h; the white Swifts stay at ~414.
W.buildWorld('harbor-falcon-42', { render: false });
const topSpeed = color => {
  const v = { type: 'jet', color, x: 0, y: -200000, a: 0, speed: 900, vx: 0, vy: 0, z: undefined, alt: 2000, damage: 0, throttle: 0, steer: 0, thr: 1 };
  for (let i = 0; i < 30 * 60; i++) stepVehicle(v, { f: 1 }, 1 / 30);
  return v.speed * KMH_PER_WORLD_SPEED;
};

test('jets: the black ones go about 620 km/h, the white ones as before', () => {
  const dark = topSpeed(W.JET_DARK), white = topSpeed('#eef0f0');
  assert.ok(dark > 600 && dark < 640, `black: ${dark.toFixed(0)} km/h`);
  assert.ok(white > 400 && white < 425, `white: ${white.toFixed(0)} km/h`);
  assert.equal(W.specOf({ type: 'jet', color: W.JET_DARK }).label, 'Meridian Shadow');
  assert.equal(W.specOf({ type: 'jet', color: '#eef0f0' }).label, 'Meridian Swift');
});
