import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.15: the start menu's seed box. Enter in it starts the game; the box kept the focus and, as it keeps keys from the
// game (so typing a seed doesn't drive), every key after that was typed into it: no control, and leaving it (Esc)
// rebuilt the city on the seed with the keys added ("foggy-falcon-44ewswaawsd"). Checked in a browser with
// dev-tools-style steps on the GPU host; here, that the two guards stay in place.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const start = game.slice(game.indexOf('function startGame() {'), game.indexOf('function toggleFullscreen()'));

test('seed box (v21.15): starting lets go of the menu, and the box never rebuilds the city in play', () => {
  assert.match(start, /if \(document\.activeElement && \$\('startOverlay'\)\.contains\(document\.activeElement\)\) document\.activeElement\.blur\(\);/, 'startGame blurs a focused menu field');
  assert.ok(start.indexOf('activeElement.blur()') < start.indexOf('gameStarted = true'), 'before the game starts');
  assert.match(game, /\$\('seedInput'\)\.addEventListener\('keydown', e => \{ e\.stopPropagation\(\); if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); startGame\(\); \} \}\);/);
  assert.match(game, /\$\('seedInput'\)\.addEventListener\('change', \(\) => \{ const s = \$\('seedInput'\)\.value\.trim\(\); if \(!gameStarted && mode === 'offline'/, 'a change only counts on the menu');
});
