import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { COURIER } from './index.js';

// The example of docs/MAKING-A-CARTRIDGE.md, played as a player would (v23.3). It is run with the other tests, so it can't go stale.
const play = (saved = null) => {
  W.usePlaces(COURIER.world); W.buildWorld('harbor-falcon-42', { render: false }); const out = [], saves = [];
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(5), cartridge: COURIER, saved, onSave: s => saves.push(s) }), P = sim.addPlayer({ id: 1, profile: { cash: 100 } });
  return { sim, P, saves, st: () => sim.statusFor(1), said: () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ') };
};
test('the parcel: talk, drive, in at the door, paid; and the game is saved', () => {
  const { sim, P, st, saves, said } = play(), at = st().job.at; assert.equal(st().job.id, 'meet'); assert.equal(st().actors[0].id, 'dispatcher');
  Object.assign(P, { x: at.x + 20, y: at.y, z: undefined }); assert.ok(st().job.near); sim.interact(1); assert.equal(st().scene.who, 'dispatcher'); assert.match(sim.act(1, { t: 'scene', i: 0 }) && st().scene.text, /the office at \d+/);
  assert.equal(st().scene.choices.length, 2); sim.act(1, { t: 'scene', i: 1 }); assert.match(st().scene.text, /Paper/); sim.act(1, { t: 'scene', i: 0 }); assert.equal(st().scene, undefined); assert.equal(st().job.id, 'drop'); assert.match(said(), /PARCEL/);
  const d = st().job.at; Object.assign(P, { x: d.x, y: d.y, z: undefined }); sim.interact(1); assert.ok(P.inside); sim.tick(1 / 30);
  assert.equal(st().job.id, 'rest'); assert.equal(P.cash, 350); assert.match(said(), /DELIVERED/); assert.equal(saves.length, 2);
  const again = play(saves[1]); assert.equal(again.st().job.id, 'rest', 'and it carries on'); assert.equal(play({ ...saves[1], seed: 'other' }).st().job.id, 'meet');
});
test('the guide says what the code does', () => {
  const doc = readFileSync(new URL('../MAKING-A-CARTRIDGE.md', import.meta.url), 'utf8'), src = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  const asked = new Set([...src('packages/engine/src/sim.js').matchAll(/\bcart\.(\w+)/g)].map(m => m[1])); for (const f of ['game', 'hud', 'journal', 'big-map', 'touch-hud']) for (const m of src(`apps/client/src/${f}.js`).matchAll(/\bcart\.(\w+)/g)) asked.add(m[1]);
  assert.ok(asked.size > 35); for (const k of asked) assert.match(doc, new RegExp('`' + k + '\\b'), `the guide doesn't list ${k}`);
});
