import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v19.5: the map (N / Tab / click the radar) and GPS routes.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('map: zooms from the city and its neighbours down to a block', () => {
  const m = game.match(/const BM_MIN = ([\d.]+), BM_MAX = ([\d.]+);/); assert.ok(m);
  const across = s => 1280 / s / 10;   // metres across a 1280-pixel-wide map
  assert.ok(across(+m[1]) > 12000, `zoomed out: ${Math.round(across(+m[1]) / 1000)} km across`);
  assert.ok(across(+m[2]) < 300, `zoomed in: ${Math.round(across(+m[2]))} m across`);
});

test('map: opened with N or Tab or the radar; places to pick; a GPS route on map, radar and road', () => {
  assert.match(game, /case 'KeyN': case 'Tab': openBigMap\(\); break;/);
  assert.match(game, /mini\.addEventListener\('click'/);
  for (const id of ['bigMap', 'bigMapCanvas', 'bmList', 'bmSel', 'bmCats', 'gpsBar']) assert.ok(html.includes(`id="${id}"`), id);
  for (const k of ['garage', 'gas', 'dealer', 'diner', 'station', 'airport', 'race', 'jump']) assert.ok(new RegExp(`\\b${k}: \\{ label:`).test(game), k);
  assert.match(game, /W\.findRoute\(a\.ri, a\.s, b\.ri, b\.s\)/, 'routed over the road network');
  assert.match(game, /if \(gps\) return \{ x: gps\.x, y: gps\.y/, 'the destination is the objective (HUD arrow, beam)');
  assert.match(game, /drawGpsRibbon\(c\)/, 'and laid on the road ahead');
});
