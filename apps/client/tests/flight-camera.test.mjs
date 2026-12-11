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

test('flight camera: an aircraft drawn off its place by a correction keeps its true height', () => {
  const f = game.slice(game.indexOf('function applyPredOffset(sign) {'), game.indexOf('let stepMode'));
  assert.match(f, /isAir\(v\.type\) && v\.alt/);
  assert.match(f, /groundZ\(v\.x, v\.y\) - groundZ\(v\.x \+ ox, v\.y \+ oy\)/);
});

test('flight camera: other players’ planes are eased toward their true height', () => {
  const f = game.slice(game.indexOf('function updateRemoteVehicles(dt) {'), game.indexOf('for (let i = peds.length - 1', game.indexOf('function updateRemoteVehicles(dt) {')));
  assert.match(f, /const tz = groundZ\(n\.x, n\.y\) \+ n\.z/);
  assert.match(f, /v\.alt = Math\.max\(0, v\.absZ - g\)/);
});
