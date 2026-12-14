// The weather cycle, lightning and wet roads.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { stepPlayer, setWetness, getWetness } from '../src/physics.js';
import { createPlayerState } from '../src/sim.js';
import { hashSeed } from '../src/index.js';
import { weatherAt, fixedWeather, lightningAt, flashLevel, WEATHER_KINDS } from '../src/weather.js';
import { spawnCar, townSim } from './helpers.mjs';

test('weather: a deterministic, seeded cycle every client agrees on, starting clear', () => {
  const sn = hashSeed('harbor-falcon-42');
  assert.equal(weatherAt(sn, 0).kind, 'clear', 'a city always opens on a clear spell');
  const kinds = new Set(); let prev = null, maxJump = 0;
  for (let t = 0; t < 36000; t += 5) {
    const w = weatherAt(sn, t); kinds.add(w.kind);
    for (const f of ['cloud', 'rain', 'fog', 'wind', 'storm', 'wet']) assert.ok(w[f] >= 0 && w[f] <= 1, `${f} in range`);
    if (prev) maxJump = Math.max(maxJump, Math.abs(w.rain - prev.rain), Math.abs(w.fog - prev.fog));
    prev = w;
  }
  for (const k of Object.keys(WEATHER_KINDS)) assert.ok(kinds.has(k), `ten hours include ${k}`);
  assert.ok(maxJump < .35, `spells blend rather than snap (${maxJump.toFixed(2)} per 5 s)`);
  assert.deepEqual(weatherAt(sn, 4321.5), weatherAt(sn, 4321.5));
  let differ = 0; for (let t = 0; t < 36000; t += 60) if (weatherAt(sn, t).kind !== weatherAt(hashSeed('another-city'), t).kind) differ++;
  assert.ok(differ > 100, 'another seed has its own weather');
  // roads stay wet for a while after the rain stops
  let dryLag = null;
  for (let t = 100; t < 36000 && dryLag === null; t += 2) { const a = weatherAt(sn, t); if (a.rain < .02 && a.wet > .3) dryLag = t; }
  assert.ok(dryLag !== null, 'wet roads outlast the rain');
  assert.equal(fixedWeather('storm').wet, 1); assert.equal(fixedWeather('nope').kind, 'clear');
});

test('weather: lightning strikes are deterministic and only in storms', () => {
  const sn = 777;
  assert.equal(lightningAt(sn, 100, 0), null);
  let n = 0;
  for (let t = 0; t < 600; t += .5) { const L = lightningAt(sn, t, 1); if (L && L.age < .5) n++; if (L) { assert.ok(L.age >= 0 && L.dist >= 0 && L.dist < 1); assert.deepEqual(L, lightningAt(sn, t, 1)); } }
  assert.ok(n > 20, `regular strikes in a full storm (${n})`);
  assert.equal(flashLevel(.03), 1); assert.ok(flashLevel(2) < .01);
});

test('weather: wet roads cost grip — longer stops; the sim sets wetness from its weather', () => {
  const stop = wet => {
    W.buildWorld('harbor-falcon-42', { render: false });
    const car = spawnCar();
    const P = createPlayerState({ id: 1 }); P.vehicle = car; setWetness(wet);
    for (let i = 0; i < 45; i++) stepPlayer(P, { f: 1, s: 0, h: 0, run: false, hb: false, dn: false }, 1 / 30, {});
    const x0 = car.x, y0 = car.y, v0 = Math.abs(car.speed);
    for (let i = 0; i < 300 && Math.abs(car.speed) > 2; i++) stepPlayer(P, { f: 0, s: 0, h: 0, run: true, hb: false, dn: false }, 1 / 30, {});
    return { d: Math.hypot(car.x - x0, car.y - y0), v0 };
  };
  const dry = stop(0), wet = stop(1); setWetness(0);
  assert.ok(Math.abs(dry.v0 - wet.v0) < 1, 'same speed before braking');
  assert.ok(wet.d > dry.d * 1.12, `wet braking distance ${wet.d.toFixed(0)} vs dry ${dry.d.toFixed(0)}`);
  const { sim, run } = townSim(3);
  sim.setWeather('storm'); run({}, 2);
  assert.equal(sim.weather.kind, 'storm'); assert.equal(getWetness(), 1);
  sim.setWeather(null); run({}, 2);
  assert.equal(sim.weather.kind, weatherAt(W.seedNumber(), sim.elapsed).kind, 'back on the seeded cycle');
  assert.equal(getWetness(), sim.weather.wet);
});
