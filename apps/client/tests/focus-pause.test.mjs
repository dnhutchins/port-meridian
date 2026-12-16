import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.17: losing focus (the developer console, another window) no longer pauses; ESC does
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

test('focus (v21.17): out of focus the game keeps running; ESC pauses', () => {
  const blur = game.match(/addEventListener\('blur', \(\) => \{[^\n]*\}\);/);
  assert.ok(blur, 'a blur handler');
  assert.doesNotMatch(blur[0], /setPaused/, 'blur does not pause');
  assert.match(blur[0], /keys = Object\.create\(null\)/, 'blur lets go of held keys');
  const lock = game.slice(game.indexOf("document.addEventListener('pointerlockchange'"), game.indexOf('function setPaused(p) {'));
  assert.match(lock, /setTimeout\(\(\) => \{ if \(document\.hasFocus\(\) && performance\.now\(\) - lastBlur > 400 && !pointerLocked/, 'losing the lock pauses only with the window still focused (ESC)');
  assert.match(game, /if \(code === 'Escape'\) \{ if \(performance\.now\(\) - lastUnlock < 450\) return; setPaused\(!paused\); return; \}/, 'ESC unlocked toggles the pause');
});
