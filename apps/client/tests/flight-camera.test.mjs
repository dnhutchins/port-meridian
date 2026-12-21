import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v20.3: an aircraft's alt is its height over the land below it (the physics changes it as the land
// rises and falls, to keep its true height steady). Anything that follows a plane must use its true
// height, or it bobs with every hill and building the plane crosses.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('flight camera: carried by the true height of a fast vehicle, not its alt over the ground', () => {
  const upd = game.slice(game.indexOf('function updateCamera(dt){'), game.indexOf('const pose=desiredCameraPose();', game.indexOf('function updateCamera(dt){')));
  assert.match(upd, /vz=v\?vehBaseRaw\(v\):0/);
  assert.doesNotMatch(upd, /\(v\.z\?\?0\)\+\(v\.alt/);
});
