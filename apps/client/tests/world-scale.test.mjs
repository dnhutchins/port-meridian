import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_LAYOUT_SCALE, GENERATOR_VERSION, WORLD_BOUNDS, WORLD_TO_METERS } from '../../../packages/shared/src/index.js';

test('v8 city expands both horizontal dimensions by 2.2x (4.84x area)', () => {
  assert.equal(GENERATOR_VERSION, 10);
  assert.equal(WORLD_BOUNDS.width, 14080);
  assert.equal(WORLD_BOUNDS.height, 11440);
  assert.equal(CITY_LAYOUT_SCALE, 2.2);
  assert.equal(WORLD_BOUNDS.width / 6400, CITY_LAYOUT_SCALE);
  assert.equal(WORLD_BOUNDS.height / 5200, CITY_LAYOUT_SCALE);
  assert.equal((WORLD_BOUNDS.width * WORLD_BOUNDS.height) / (6400 * 5200), 4.84);
});

test('expanding the map does not change the physical unit scale', () => {
  assert.equal(WORLD_TO_METERS, 0.1);
});
