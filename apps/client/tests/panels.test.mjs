import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// v22.12: every console panel, played through its host with no page (docs/PANELS-DESIGN.md). Each is solved by keys
// alone (only what the pad sends) and by taps alone; the answer it sends is judged by the sim's own table.
const shared = new URL('../../../packages/shared/src/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  const m = /^@port-meridian\\/shared\\/(.+)$/.exec(s); return next(m ? ${JSON.stringify(shared)} + m[1] + '.js' : s, c); }`));
const { createPanels } = await import('../src/panels/host.js');
const { PANELS } = await import('../src/panels/index.js');
const { keysFor, tapsFor } = await import('./panel-play.mjs');
const { CONSOLES, rackLesson, lostText } = await import('../../../packages/shared/src/consoles.js');
const { MISSIONS } = await import('../../../packages/shared/src/campaign.js');
const W = await import('../../../packages/shared/src/world.js');
W.buildWorld('panels-test', { render: false });
const SEEDS = ['panels-test', 'harbor-falcon-42', 'smoke-test-city', 'a', 'b', 'c', 'd', 'e'], KEY = 7, IDS = Object.keys(PANELS);

// a page with no page: elements that remember, a canvas that counts what is drawn on it
function rig({ pad = false } = {}) {
  const el = () => { const c = new Set(['hidden']); return { textContent: '', setAttribute() {}, classList: { add: k => c.add(k), remove: k => c.delete(k), toggle: (k, v) => v ? c.add(k) : c.delete(k), contains: k => c.has(k) } }; };
  const drawn = { n: 0, text: [] }, g = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'fillText' ? t => { drawn.n++; drawn.text.push(t); } : () => { drawn.n++; }, set: (o, k, v) => { o[k] = v; return true; } });
  const E = { overlay: el(), title: el(), hint: el(), line: el(), canvas: { width: 448, height: 448, getContext: () => g } }, sent = [], sounds = [];
  const H = createPanels({ list: PANELS, ...E, sfx: new Proxy({}, { get: (_, k) => (...a) => sounds.push([k, ...a]) }), send: m => sent.push(m), pad: () => pad, opened() {} });
  return { H, E, sent, sounds, drawn };
}
const judge = (id, seed, a) => CONSOLES[id].check(seed, a, KEY);

test('every mission console has a panel and a row in the sim\'s table, and nothing is left over', () => {
  const used = new Set(Object.values(MISSIONS).map(m => m.console).filter(Boolean));
  assert.deepEqual([...used].sort(), IDS.slice().sort()); assert.deepEqual(Object.keys(CONSOLES).sort(), IDS.slice().sort());
  for (const id of IDS) { assert.ok(PANELS[id].title && PANELS[id].hint, id); assert.equal(PANELS[id].id, id); assert.match(CONSOLES[id].near, /^(relay|cabinet|rack|far-rack|server|under)$/); }
  assert.deepEqual(IDS.filter(rackLesson).sort(), ['address', 'budget', 'route', 'splice']); assert.match(lostText('far-splice'), /carrier rack/); assert.match(lostText('short'), /cabinet/); assert.match(lostText('service'), /server/); assert.match(lostText('nope'), /cabinet/);
});

for (const id of IDS) for (const way of ['keys', 'taps']) test(`${id}: solved by ${way} alone`, () => {
  for (const seed of SEEDS) {
    const { H, E, sent, drawn } = rig({ pad: way === 'keys' });
    H.open({ id, seed, key: id === 'relay' ? KEY : id }); assert.equal(H.C.id, id); assert.ok(!E.overlay.classList.contains('hidden')); assert.ok(drawn.n > 10, 'it draws');
    for (const v of (way === 'keys' ? keysFor : tapsFor)(id, H.C.puzzle, seed, KEY)) if (way === 'keys') H.key(v); else H.tap(...v);
    assert.equal(sent.length, 1, `${seed}: one answer`); assert.equal(sent[0].id, id); assert.equal(E.line.textContent, 'VERIFYING…');
    const r = judge(id, seed, sent[0].rot); assert.equal(r.ok, true, `${seed}: ${r.why}`);
    for (const k of ['ArrowRight', 'Space']) H.key(k); assert.equal(sent.length, 1, 'nothing more while it is being checked');
    H.result({ ok: true }); assert.equal(H.C.done, true); assert.ok(E.line.classList.contains('live')); assert.notEqual(E.line.textContent, 'VERIFYING…'); H.close(); assert.equal(H.C, null);
  }
});

test('a wrong answer is refused in the panel\'s own words, and the panel goes on', () => {
  const wrong = { relay: [], continuity: [99], resistance: [0, 0, 0, 0, 0, 0], load: [2, 2, 2, 2, 2, 2], induction: [0, 0, 0, 0], short: [99], splice: [], budget: [9, 9], 'far-splice': [], address: 'x', route: [0, 0, 0, 0], service: [0, 0, 0, 0], handshake: [0, 0, 0, 0], key: [0, 99], root: [0, 0, 0] };
  for (const id of IDS) {
    for (const a of [wrong[id], undefined, null, 'x', [], [NaN]]) { const r = judge(id, 'a', a); assert.equal(r.ok, false, id); assert.equal(typeof r.why, 'string', id); }
    const { H, E } = rig(); H.open({ id, seed: 'a', key: KEY }); H.result({ ok: false, text: judge(id, 'a', wrong[id]).why });
    assert.equal(E.line.textContent, judge(id, 'a', wrong[id]).why); assert.equal(H.C.done, false); H.key('ArrowDown'); assert.ok(H.C); H.key('Escape'); assert.equal(H.C, null);
  }
});

test('the host: one panel at a time, E closes it, only the terminal takes typing', () => {
  const { H, E, sent } = rig(); H.open({ id: 'nope', seed: 'a' }); assert.equal(H.C, null); H.result({ ok: true }); H.key('Space'); H.tap(1, 1);
  H.open({ id: 'short', seed: 'a' }); const C = H.C; H.open({ id: 'load', seed: 'a' }); assert.equal(H.C, C); assert.equal(H.typing, false); H.key('KeyE'); assert.ok(E.overlay.classList.contains('hidden'));
  H.open({ id: 'address', seed: 'a' }); assert.equal(H.typing, true); const type = (...ks) => { for (const key of ks) H.type({ key }); };
  type('s', 'h', 'e'); assert.equal(H.C.term.line, 'she', 'an E is a letter here'); type('Backspace', 'Tab'); assert.equal(H.C.term.line, 'show '); type('Enter', 'Enter'); assert.equal(H.C.term.line, '');
  type(...'commit', 'Enter'); assert.equal(sent.length, 0, 'an unfinished plan isn\'t sent'); type(...'exit', 'Enter'); assert.equal(H.C, null, 'exit closes it');
});
