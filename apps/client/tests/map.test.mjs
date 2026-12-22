import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v19.5: the map (N / Tab / click the radar) and GPS routes.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
// (v22.12: the map itself, big-map.js, is driven in ui-modules.test.mjs)
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('map: opened with N or Tab ; the route is the objective and lies on the road', () => {
  assert.match(game, /case 'KeyN': case 'Tab': openBigMap\(\); break;/);
  for (const id of ['bigMap', 'bigMapCanvas', 'bmList', 'bmSel', 'bmCats', 'gpsBar']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(game, /if \(bigMap\.gps\) return \{ x: bigMap\.gps\.x, y: bigMap\.gps\.y/, 'the destination is the objective (HUD arrow, beam)');
  assert.match(game, /drawGpsRibbon\(c\)/, 'and laid on the road ahead');
});
