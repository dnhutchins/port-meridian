import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import './resolve.mjs';
const { chooseGame, linkHash, gameOf, seedOf } = await import('../src/choose-game.js');
const { CARTRIDGES } = await import('../../../cartridges/index.js'), { PLACES_OF } = await import('../../../cartridges/places.js'), { CARTRIDGE_API } = await import('#engine');

// v23.3 (docs/CARTRIDGE-DESIGN.md): what may import what, the list of cartridges, and which one is played
const root = new URL('../../../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const files = d => readdirSync(new URL(d, root)).flatMap(n => { const f = d + n; return statSync(new URL(f, root)).isDirectory() ? (n === 'tests' ? [] : files(f + '/')) : /\.js$/.test(n) ? [f] : []; });
const imports = f => [...read(f).matchAll(/(?:from\s*|import\s*\(?\s*)'([^']+)'/g)].map(m => m[1]);
const CLIENT = files('apps/client/src/'), ENGINE = files('packages/engine/src/'), KITS = files('packages/kits/src/');

test('the engine imports no kit and no cartridge; a kit imports no cartridge; only two files know the list', () => {
  assert.ok(CLIENT.length > 20 && ENGINE.length > 8 && KITS.length > 7);
  const door = ['apps/client/src/main.js', 'apps/client/src/far-worker.js'];
  for (const f of [...CLIENT, ...ENGINE]) for (const i of imports(f)) { assert.doesNotMatch(i, /kits/, `${f} imports ${i}`); if (!door.includes(f)) assert.doesNotMatch(i, /cartridges/, `${f} imports ${i}`); }
  for (const f of KITS) for (const i of imports(f)) assert.doesNotMatch(i, /cartridges|apps\/client/, `${f} imports ${i}`);
  for (const f of files('cartridges/')) for (const i of imports(f)) assert.doesNotMatch(i, /apps\/client/, `${f} imports ${i}`);
  assert.deepEqual(imports(door[0]).filter(i => /cartridge/.test(i)), ['#cartridges']); assert.deepEqual(imports(door[1]).filter(i => /cartridge/.test(i)), ['../../../cartridges/places.js']);
});
test('and neither speaks of the story', () => {
  const words = f => read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const STORY = /.{0,40}(blackout|campaign|harold|annex|underlay|utilityCloset\.carrier|society of watt|\.mission\b|chapter|electron\b).{0,40}/i;
  for (const f of [...CLIENT, ...ENGINE, ...KITS]) { const m = words(f).replace(f.endsWith('/missions.js') ? /\.mission\b/g : '', '').match(STORY); assert.equal(m && m[0], null, f); }
  assert.doesNotMatch(read('apps/client/index.html').replace(/<!--[\s\S]*?-->/g, ''), STORY);
});
test('every folder of cartridges/ is on the list, says the same of itself, and gives page and worker the same places', async () => {
  const dirs = readdirSync(new URL('cartridges/', root)).filter(n => statSync(new URL('cartridges/' + n, root)).isDirectory()).sort();
  assert.deepEqual(CARTRIDGES.map(c => c.id).sort(), dirs); assert.ok(CARTRIDGES[0].id === 'blackout');
  for (const C of CARTRIDGES) {
    assert.ok(C.name && C.about); assert.equal(C.api, CARTRIDGE_API); const m = await C.load();
    assert.equal(m.id, C.id); assert.equal(m.api, C.api); assert.equal(typeof m.create, 'function');
    assert.equal(m.sim?.world, await PLACES_OF[C.id]?.(), `${C.id}: the horizon and the ground would differ`);
    for (const id of Object.keys(m.title)) assert.match(read('apps/client/index.html'), new RegExp(`id="${id}"`));
  }
});
test('which game: the link, then the one last played, then the default', () => {
  const L = [{ id: 'a', api: 1 }, { id: 'b', api: 1 }, { id: 'old', api: 0 }], pick = o => chooseGame(L, o).game.id;
  assert.equal(pick({}), 'a'); assert.equal(pick({ hash: '#seed=x&game=b' }), 'b'); assert.equal(pick({ hash: '#game=b' }), 'b'); assert.equal(pick({ last: { seed: 'x', game: 'b' } }), 'b');
  assert.equal(pick({ hash: '#seed=x', last: { game: 'b' } }), 'a', "a link to a city is the same for everyone"); assert.equal(pick({ def: 'b' }), 'b'); assert.equal(pick({ hash: '#seed=x', def: 'b' }), 'b');
  for (const bad of ['nope', 'old', '%E0%A4%A']) assert.equal(pick({ hash: '#game=' + bad }), 'a'); assert.equal(pick({ last: { seed: 'x', t: 1 } }), 'a', 'a record from before v23.3'); assert.equal(pick({ def: 'nope' }), 'a');
  assert.equal(chooseGame(L, { def: 'b', hash: '#game=a' }).normal.id, 'b');
});
test('links: the default game is not named, so old links and new ones to the story are the same', () => {
  assert.equal(linkHash('my city', 'a', 'a'), '#seed=my%20city'); const h = linkHash('my city', 'b', 'a'); assert.equal(h, '#seed=my%20city&game=b'); assert.deepEqual([seedOf(h), gameOf(h)], ['my city', 'b']);
});
test('the start: nothing waits at the top of a module, and a failure is said', () => {
  const m = read('apps/client/src/main.js'); assert.doesNotMatch(m.replace(/\/\/.*$/gm, ''), /\bawait\b/); assert.match(m, /could not be loaded/); assert.match(read('apps/client/vite.config.js'), /worker: \{ format: 'es' \}/); assert.ok(existsSync(new URL('Dockerfile.client', root)));
  assert.match(read('Dockerfile.client'), /COPY cartridges\/ \/app\/cartridges\//);
});

test('a cartridge\'s own building models are drawn by the cartridge, near and far (v23.9: since v23.2 ANNEX\'s hall was a plain box)', () => {
  const src = read('apps/client/src/game.js'), body = src.slice(src.indexOf('function drawModel('));
  assert.match(body.slice(0, body.indexOf('\nfunction ', 10)), /cart\.models\?\.\[m\]\)\{drawIndustry\(/); assert.match(src, /quiet=.*cart\.models\?\.\[b\.model\]/); assert.match(src, /cart\.smokes\?\.\(s\)===false/);
});
