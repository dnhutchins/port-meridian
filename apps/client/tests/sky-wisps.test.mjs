import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.16: the faint clear-sky wisps were five ellipses drawn on the screen after the scene (drawClouds): their place
// across the screen came from a clock, not from where you looked, so they stayed put as you turned (and showed over
// tall buildings). Now they are directions in the sky, drawn with the sky behind the scene.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const sky = game.slice(game.indexOf('function drawSky(c){'), game.indexOf('function drawSky(c){') + 2500);
const wisps = game.slice(game.indexOf('function drawWisps(c) {'), game.indexOf('// sky: overcast cloud deck'));

test('sky wisps (v21.16): placed by direction, drawn with the sky', () => {
  assert.doesNotMatch(game, /function drawClouds\(|drawClouds\(\)/, 'no screen-pinned clouds');
  assert.match(sky, /drawWisps\(c\); drawOvercast\(c\);/, 'in the sky pass, behind the scene');
  assert.match(wisps, /angleWrap\(a - c\.yaw\)/, 'culled by where you look');
  assert.match(wisps, /projDir\(Math\.cos\(a\) \* ce, Math\.sin\(a\) \* ce, Math\.sin\(p\.el\), c\)/, 'projected from its direction');
  assert.doesNotMatch(wisps, /elapsed \* 4|% \(cw/, 'not moved across the screen by a clock');
});
