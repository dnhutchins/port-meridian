import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_LAYOUT_SCALE, GENERATOR_VERSION, WORLD_TO_METERS, GAME_VERSION, PROTOCOL_VERSION } from '../../../packages/shared/src/index.js';
import * as W from '../../../packages/shared/src/world.js';

test('v12: the endless-world generator, with towns on a 3 km lattice', () => {
  assert.equal(GENERATOR_VERSION, 12); assert.equal(GAME_VERSION, '12.0.1'); assert.equal(PROTOCOL_VERSION, 10);
  assert.equal(CITY_LAYOUT_SCALE, 2.2, 'city blocks keep the v8 scale');
  assert.equal(W.SET_CELL * WORLD_TO_METERS, 3000, 'a settlement every ~3 km');
  assert.ok(W.WORLD_LIMIT * WORLD_TO_METERS >= 300000, 'the world runs for hundreds of kilometres each way');
});

test('the physical unit scale is unchanged', () => {
  assert.equal(WORLD_TO_METERS, 0.1);
});
