import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCrash, CRASH_HARD } from '../src/physics.js';

// v19.3: soft knocks dent the body only; hard hits hurt the engine, about a fifth as much as before.
// Wall impacts give power = speed into the wall × .75 (units/s; 100 units/s = 36 km/h).
const car = () => ({ damage: 0, body: 0 });
const wall = kmh => kmh / 3.6 * 10 * .75;

test('damage: sideswipes and soft bounces only dent the body', () => {
  const v = car();
  for (let i = 0; i < 20; i++) applyCrash(v, wall(45));
  assert.equal(v.damage, 0, 'twenty knocks at 45 km/h, engine untouched');
  assert.ok(v.body > .5 && v.body <= 1, `but the body shows it (${v.body.toFixed(2)})`);
  assert.ok(wall(70) < CRASH_HARD, 'a 70 km/h knock is still soft');
});

test('damage: hard hits wreck it, after about five times as many as before', () => {
  for (const kmh of [85, 110]) {
    const v = car(); let n = 0; while (v.damage < 1 && n < 500) { applyCrash(v, wall(kmh)); n++; }
    const before = Math.ceil(1 / (wall(kmh) / 1100));
    assert.ok(n >= before * 3.5 && n <= before * 6, `${kmh} km/h: wrecked after ${n} hits (was ${before})`);
  }
  const v = car(); let n = 0; while (v.damage < 1) { applyCrash(v, wall(200)); n++; }
  assert.ok(n <= 10, `a few flat-out crashes still finish it (${n})`);
});
