import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './resolve.mjs';
import { LOOK, lookOf, tonesOf, dressPage } from '../src/look.js';
import { glowColour } from '../src/far-data.js';
const { CARTRIDGES } = await import('../../../cartridges/index.js');

// v24.0 (docs/LOOKS-AND-ROBBERS-DESIGN.md): the city's colours and the page's styles belong to the cartridge
const root = new URL('../../../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const NEON = /#19f3ff|#ff2bd6|25, ?243, ?255|255, ?43, ?214/i;
const game = read('apps/client/src/game.js'), gl = read('apps/client/src/gl-renderer.js');

test('the engine and the kits have no neon in them; the Blackout brings it', async () => {
  for (const f of ['apps/client/index.html', 'apps/client/src/style.css', 'apps/client/src/game.js', 'apps/client/src/look.js', 'apps/client/src/gl-renderer.js', 'apps/client/src/far-data.js', 'apps/client/src/hud.js', 'apps/client/src/touch-hud.js',
    'packages/kits/src/conversation-page.js', 'packages/kits/src/fight-page.js', 'packages/kits/src/fight-view.js', 'packages/kits/src/panel-page.js']) assert.doesNotMatch(read(f), NEON, f);
  const looks = Object.fromEntries(await Promise.all(CARTRIDGES.map(async c => [c.id, (await c.load()).look])));
  assert.equal(looks['free-roam'], undefined, "free roam wears the engine's own"); const B = lookOf(looks.blackout);
  assert.deepEqual([B.sky.night, B.sky.hazeNight, B.sky.dusk, B.glow], [[10, 6, 34], [66, 20, 84], [255, 84, 150], [176, 64, 210]]); assert.equal(B.windows.mixed, .6); assert.match(B.page.css, /--cyan:#19f3ff;--cyan-rgb:25,243,255/);
  assert.equal(B.sky.day, LOOK.sky.day, 'what it leaves out is the engine\'s'); assert.equal(LOOK.windows.mixed, .4, 'and the engine\'s is not touched');
});
test('every accent the styles ask for is there in the plain look and in the neon one', async () => {
  const css = ['apps/client/src/style.css', 'packages/kits/src/conversation-page.js', 'packages/kits/src/fight-page.js', 'packages/kits/src/panel-page.js'].map(read).join('\n');
  const used = new Set([...css.matchAll(/var\(--([\w-]+)/g)].map(m => m[1]).filter(k => /^(cyan|mag|vio|gold|mono)/.test(k))); assert.ok(used.has('cyan-rgb') && used.has('mag-rgb') && used.has('mono'));
  const defs = t => new Set([...t.slice(t.indexOf(':root{'), t.indexOf('}', t.indexOf(':root{'))).matchAll(/--([\w-]+):/g)].map(m => m[1]));
  const plain = defs(read('apps/client/src/style.css')), neon = defs((await CARTRIDGES[0].load()).look.page.css);
  for (const k of used) { assert.ok(plain.has(k), `style.css has no --${k}`); assert.ok(neon.has(k), `the neon has no --${k}`); }
});
test('a mistake in a look is said, not drawn', () => {
  assert.throws(() => lookOf({ skies: {} }), /no "skies"/); assert.throws(() => lookOf({ sky: { nite: [0, 0, 0] } }), /no "sky\.nite"/);
  assert.throws(() => lookOf({ lamps: [LOOK.lamps[0]] }), /lamps has 1, not 3/); assert.throws(() => lookOf({ windows: { tones: [] } }), /windows\.tones has 0, not 9/);
  assert.deepEqual(lookOf(), LOOK); assert.deepEqual(lookOf({ sky: { night: [1, 2, 3] } }).sky, { ...LOOK.sky, night: [1, 2, 3] });
});
test('one table: the shader, the lamps on the street and the horizon take the same tones', () => {
  assert.equal(tonesOf(LOOK).length, 12); assert.deepEqual(tonesOf(LOOK).slice(9), LOOK.lamps.map(l => l.light));
  assert.match(gl, /const vec3 TONES\[12\]=vec3\[12\]\(@TONES\);/); assert.match(gl, /<@MIXED\)/); assert.match(gl, /fs = fs\.replace\(\/@\[A-Z\]\+\/g, k => worn\[k\]\)/);
  const sp = gl.slice(gl.indexOf('function sceneProgram(')); assert.ok(sp.indexOf('fs === FS') < sp.indexOf('fs = fs.replace'), 'the colours go in after the shader is recognised, or round things lose their smooth shading');
  assert.match(game, /LAMP_LIGHT=LOOK\.lamps\.map/); assert.match(game, /look:\{windows:LOOK\.windows,lamps:LOOK\.lamps\}/); assert.match(read('apps/client/src/far-worker.js'), /look = m\.look/);
  const town = [{ id: 1, kind: 'tower', levels: 20, x: 0, y: 0, w: 80, h: 80, base: 0, top: 300, litRatio: .5 }], red = lookOf({ windows: { tones: Array(9).fill([1, .2, .2]) } });
  const g = glowColour(town, red); assert.ok(g[0] > 3 * g[1], 'a town with red windows glows red'); assert.notDeepEqual(g, glowColour(town, LOOK));
});
test('the page is dressed once: its title, the browser bar\'s colour, the styles, and only then is it shown', () => {
  const made = [], meta = {}, cls = new Set(['undressed']);
  const doc = { title: '', querySelector: () => ({ setAttribute: (k, v) => { meta[k] = v; } }), createElement: () => ({}), head: { appendChild: s => made.push(s) }, body: { classList: { remove: c => cls.delete(c) } } };
  dressPage(LOOK, doc); assert.equal(doc.title, 'Port Meridian'); assert.equal(made.length, 0); assert.equal(cls.size, 0);
  dressPage(lookOf({ page: { title: 'X', themeColor: '#123456', css: 'b{}' } }), doc); assert.deepEqual([doc.title, meta.content, made[0].id, made[0].textContent], ['X', '#123456', 'look', 'b{}']);
  assert.match(read('apps/client/index.html'), /<body class="undressed">/); assert.match(read('apps/client/src/main.js'), /classList\.remove\('undressed'\)/, 'a failure to load is still shown');
});
