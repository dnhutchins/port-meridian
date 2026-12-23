// Every console panel played in the page, and everything it showed, said and sent written down (v22.12): to check that
// a change to the panels' code changes nothing. For each panel: solved by keys, solved by taps, and 250 seeded random
// keys and taps, each answer refused; then a refusal and a verdict. After every input it records a hash of the canvas,
// the line under it, the sounds and the answers.
//   node dev-tools/serve-src.mjs . 5199 &
//   node dev-tools/panel-shots.mjs <outDir> [port=5199]     then compare two runs' panels.json (diff)
// PNGs of the opening, half-done, refused and solved states are saved beside it.
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
const shared = new URL('../packages/shared/src/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  const m = /^@port-meridian\\/shared\\/(.+)$/.exec(s); return next(m ? ${JSON.stringify(shared)} + m[1] + '.js' : s, c); }`));
const { keysFor, tapsFor } = await import('../apps/client/tests/panel-play.mjs');
const { chromium } = await import('playwright');
const out = process.argv[2], port = +(process.argv[3] || 5199);
if (!out) { console.error('usage: panel-shots.mjs <outDir> [port]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
page.on('pageerror', e => { console.log('PAGEERROR ' + e.message); process.exit(1); });
await page.route('**/src/game.js', async r => {   // the verdict and the sounds, reached from outside whatever the code's shape
  const res = await r.fetch(), body = await res.text();
  await r.fulfill({ response: res, body: body.replace('window.__pm = {', 'window.__pm = { __sfx: sfx, __result: m => typeof cart === "object" ? cart.message(m) : (typeof consoleResult === "function" ? consoleResult : panels.result)(m),') });
});
await page.goto(`http://127.0.0.1:${port}/#seed=panel-shots-1`);
await page.waitForFunction(() => window.__pm && __pm.sim, null, { timeout: 60000 });
await page.evaluate(() => {
  __pm.setScale(.1); document.getElementById('startButton').click(); for (let i = 0; i < 5; i++) __pm.step(1 / 30);
  window.requestAnimationFrame = () => 0; performance.now = () => 5e6; window.setTimeout = () => 0;   // nothing moves by itself from here
  const L = window.__log = { sfx: [], sent: [] };
  for (const k of Object.keys(__pm.__sfx)) if (typeof __pm.__sfx[k] === 'function') { __pm.__sfx[k] = (...a) => { L.sfx.push([k, ...a]); }; }
  __pm.sim.consoleSolve = (id, which, rot) => { L.sent.push([which, rot]); };
  if (__pm.sim.act) { const act = __pm.sim.act; __pm.sim.act = (id, m) => m.t === 'console' ? (L.sent.push([m.id, m.rot]), true) : act(id, m); }   // (v23.2: the client's way there)
  window.__snap = () => {
    const cv = document.getElementById('consoleCanvas'), d = new Uint32Array(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.buffer);
    let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
    const f = document.getElementById('consoleFeed'), o = document.getElementById('consoleOverlay'), s = { px: (h >>> 0).toString(16), feed: f.textContent, live: f.classList.contains('live'), open: !o.classList.contains('hidden'), sfx: L.sfx.splice(0), sent: L.sent.splice(0) };
    return s;
  };
  window.__input = v => {
    if (Array.isArray(v)) { const cv = document.getElementById('consoleCanvas'), r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + v[0] / 448 * r.width, clientY: r.top + v[1] / 448 * r.height })); }
    else { const key = { Space: ' ' }[v] || (/^Key/.test(v) ? v.slice(3).toLowerCase() : /^Digit/.test(v) ? v.slice(5) : v); for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: v, key, bubbles: true })); }
  };
});
const ev = (f, a) => page.evaluate(f, a);
const png = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await ev(() => document.getElementById('consoleCanvas').toDataURL())).split(',')[1], 'base64'));
const openPanel = async id => {
  await ev(() => document.getElementById('consoleClose').click());
  await ev(id => { const C = __pm.sim.campaign; if (id === 'relay') C.done = C.done.filter(x => x !== 'dark-city'); __pm.sim.openConsole('local', id); }, id);
  return ev(() => ({ P: __pm.consoleUI.puzzle, head: document.querySelector('#consoleOverlay .consolehead b').textContent, sub: document.getElementById('consoleSub').textContent, seed: __pm.W.worldSeed(), key: (__pm.places || __pm.W).relaySite().id }));
};
const all = {}, CODES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'Backspace', 'Digit1', 'Digit2', 'Digit3', 'Tab'];
const NOT_OK = { t: 'console-result', ok: false, text: 'REFUSED · a test\'s own words.' };
for (const id of ['relay', 'continuity', 'resistance', 'load', 'induction', 'short', 'splice', 'budget', 'far-splice', 'address', 'route', 'service', 'handshake', 'key', 'root']) {
  for (const way of ['keys', 'taps']) {
    const o = await openPanel(id), log = all[`${id}/${way}`] = [{ head: o.head, sub: o.sub, ...(await ev(() => __snap())) }];
    if (way === 'keys') await png(`${id}-1-open`);
    let list = (way === 'keys' ? keysFor : tapsFor)(id, o.P, o.seed, o.key);
    if ((id === 'address' || id === 'route' || id === 'service' || id === 'key' || id === 'root') && way === 'keys') list = list.map(k => k === 'Space' ? 'Enter' : k);   // (a keyboard's Space types)
    const half = (list.length >> 1) + 1, run = L => ev(L => L.map(v => { __input(v); return { in: v, ...__snap() }; }), L);
    log.push(...await run(list.slice(0, half))); if (way === 'keys') await png(`${id}-2-half`);
    log.push(...await run(list.slice(half)));
    log.push({ sent: log.flatMap(l => l.sent).length });
    log.push(await ev(m => { __pm.__result(m); return __snap(); }, NOT_OK)); if (way === 'keys') await png(`${id}-3-refused`);
    log.push(await ev(m => { __pm.__result(m); return __snap(); }, { t: 'console-result', ok: true })); if (way === 'keys') await png(`${id}-4-solved`);
    if (id === 'short') log.push(await ev(m => { __pm.__result(m); return __snap(); }, { t: 'console-result', ok: true, trip: 'civic' }));
  }
  let st = 12345; const r = n => { st = Math.imul(st, 1103515245) + 12345 & 0x7fffffff; return (st >> 8) % n; };
  await openPanel(id);
  const vs = Array.from({ length: 250 }, () => r(2) ? CODES[r(CODES.length)] : [r(448), r(448)]);
  const log = all[`${id}/random`] = await ev(([id, vs, no]) => vs.flatMap(v => {
    __input(v); const s = __snap(), o = [{ in: v, ...s }];
    if (s.sent.length) { __pm.__result(no); o.push(__snap()); }
    if (!s.open) { __pm.sim.openConsole('local', id); o.push('reopened'); }
    return o;
  }), [id, vs, NOT_OK]);
  console.log(id, 'keys sent', all[`${id}/keys`].flatMap(l => Array.isArray(l.sent) ? l.sent : []).length, '· taps sent', all[`${id}/taps`].flatMap(l => Array.isArray(l.sent) ? l.sent : []).length, '· random sent', log.flatMap(l => l.sent || []).length);
}
fs.writeFileSync(path.join(out, 'panels.json'), JSON.stringify(all, null, 1));
await browser.close();
