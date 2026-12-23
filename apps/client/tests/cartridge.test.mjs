import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// v23.2 (docs/CARTRIDGE-DESIGN.md): the engine's client reaches the story only through cartridge.js
const src = new URL('../src/', import.meta.url), read = f => readFileSync(new URL(f, src), 'utf8');
const imports = f => [...read(f).matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(m => m[1]);
const STORY = /blackout|campaign|dialogue|lessons|consoles|systems|relayPuzzle|combat|underlay|\/grid|conversation|fight-|panels\/|terminal/;
function reach(start) {
  const seen = new Set(), todo = [start];
  while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); if (f === 'cartridge.js' || f === 'cartridge-places.js') continue; for (const i of imports(f)) { assert.doesNotMatch(i, STORY, `${f} imports ${i}`); if (i.startsWith('./') && existsSync(new URL(i, src))) todo.push(i.slice(2)); } }
  return seen;
}
test('nothing the page loads imports the story but cartridge.js; nor does the far worker', () => {
  const seen = reach('game.js'); for (const f of ['hud.js', 'journal.js', 'big-map.js', 'touch-hud.js', 'saves.js', 'cartridge.js']) assert.ok(seen.has(f), f); reach('far-worker.js');
});
test('and none of it speaks of the story', () => {
  const words = f => read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const f of ['game.js', 'hud.js', 'journal.js', 'big-map.js', 'touch-hud.js', 'saves.js', 'far-worker.js']) { const m = words(f).match(/.{0,40}(campaign|harold|annex|underlay|utilityCloset|society of watt|\.mission\b|chapter|electron\b|status\.(scene|actors|combat|breach|under)\b).{0,40}/i); assert.equal(m && m[0], null, f); }
});
test("the page and the far worker are given the same cartridge's places", () => {
  assert.match(read('cartridge.js'), /blackout-client\.js/); assert.match(read('cartridge-places.js'), /shared\/blackout-places'/); assert.match(read('blackout-client.js'), /sim: BLACKOUT/);
});
