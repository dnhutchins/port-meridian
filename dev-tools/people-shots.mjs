// Shots of the people's models (v21.28), to judge them by eye:
//   node dev-tools/people-shots.mjs <port> <outDir> [sheet,...]
// Needs `node dev-tools/serve-src.mjs . <port>` running (PM_GPU=1 to use a GPU). People are stood in front of the
// camera near the start (__pm.stagePeople) at 1 pm in clear weather; each sheet is shot with the models and, as
// "<sheet>-old", with the built-in drawing. Sheets: outfits (each upper and lower garment and hair), turn (both
// bodies and the player from four sides), poses (walking, running, the player sprinting, seated, knocked down),
// face (close up), night, rain (hoods and umbrellas), player (close, v25.8), crowd (close, v25.9), cast (the story's named people), far (36 m on: the far file, and the full one).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out, only] = process.argv.slice(2);
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/people-shots.mjs <port> <outDir> [sheet,...]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await page.click('#startButton'); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '.ui>*{display:none!important}' });
await page.evaluate(() => { __pm.sim.clock = 13 * 60; __pm.weather('clear'); __pm.step(1 / 30); });
await page.waitForFunction(() => __pm.people.files.length >= 3, null, { timeout: 60000 }).catch(() => console.log('people files not loaded'));
console.log('people:', JSON.stringify(await page.evaluate(() => __pm.people)));
const SK = ['#c99a76', '#8d5f3f', '#e7c28a', '#6b4430', '#d9a982'], HA = ['#29231f', '#5a3a22', '#b8bcc6', '#a8742f', '#121112'];
const SH = ['#e8e4da', '#8fb3d0', '#b23b3b', '#e0c060', '#4f7f5a', '#6c7fa8', '#c47a3a', '#3a3f47', '#9a5a8a'];
const who = (i, o = {}) => ({ ri: 500 + i * 37, a: 0, phase: 0, speed: 0, panic: 0, down: 0, scale: 1, build: 1, shirt: SH[i % SH.length], pants: ['#27333d', '#3a3a3f', '#4a4036', '#2e4062'][i % 4], skin: SK[i % SK.length], hair: HA[i % HA.length], shoe: '#24282b', sleeve: i % 2 === 0, longHair: false, ...o });
// a row of people n m apart, `ahead` m in front of the camera, facing it; the camera at eye height
// a row of people `gap` m apart, `ahead` m in front of the camera, facing it (ang: turned from that); the camera at
// eye height over the middle of a long road near the start, looking along it
const stage = (list, { ahead = 7, gap = 1.1, h = 1.5, pitch = -.06, side = 0, ang = Math.PI } = {}) => page.evaluate(({ list, ahead, gap, h, pitch, side, ang }) => {
  const W = __pm.W, rs = W.unitOf('S:0:0').roads.filter(r => r.len > 900 && !r.ring).sort((a, b) => a.index - b.index), r = rs[Math.floor(rs.length * .45)];
  const q = W.sampleRoad(r, r.len * .3), A = Math.atan2(q.ty, q.tx), ca = Math.cos(A), sa = Math.sin(A);
  __pm.cam(q.x, q.y, undefined, A, 0); __pm.step(1e-4); const gz = __pm.camera.z - 40, n = list.length;
  __pm.stagePeople = list.map((p, i) => { const f = ahead * 10 + (p.dx || 0), l = (i - (n - 1) / 2) * gap * 10 + side * 10 + (p.dy || 0);
    return { ...p, x: q.x + ca * f - sa * l, y: q.y + sa * f + ca * l, a: p.a + A + ang, z: p.sit ? gz - 3.9 : p.z }; });
  __pm.cam(q.x, q.y, gz + h * 10, A, pitch);
}, { list, ahead, gap, h, pitch, side, ang });
const shoot = async name => {
  for (const [old, tag] of [[false, ''], [true, '-old']]) {
    await page.evaluate(o => { __pm.peopleModels = !o; for (let i = 0; i < 3; i++) __pm.step(1e-4); }, old);
    await page.locator('canvas#game').screenshot({ path: `${out}/${name}${tag}.png` });
  }
  await page.evaluate(() => { __pm.peopleModels = true; });
};
const sheets = {
  async outfits() {
    const F = [{ up: 'top' }, { up: 'top', low: 'skirt', hair: 'hair_long' }, { up: 'top', low: 'dress', hair: 'hair_tied' }, { up: 'hoodie', hair: 'hair_short' }, { up: 'coat', hair: 'hair_crop' }, { up: 'coat', low: 'skirt', hair: 'hair_long' }, { up: 'top', hair: 'hair_short' }, { up: 'hoodie', hair: 'hair_tied' }];
    await stage(F.map((f, i) => who(i, { fit: { body: i % 2 ? 'person-a' : 'person-b', low: null, ...f } })), { ahead: 7, gap: 1.0 });
    await shoot('outfits');
  },
  async turn() {
    for (const [k, a] of [['front', 0], ['side', Math.PI / 2], ['back', Math.PI], ['quarter', Math.PI / 4]]) {
      await stage([who(1, { fit: { body: 'person-a', up: 'top', low: 'skirt', hair: 'hair_long' } }), who(2, { fit: { body: 'person-b', up: 'coat', low: null, hair: 'hair_short' } }), who(3, { fit: { body: 'person-a', up: 'hoodie', low: null, hair: 'hair_tied' } }), who(4, { hero: true, player: true, shirt: '#397d88' })], { ahead: 5, gap: 1.0, ang: Math.PI + a });
      await shoot('turn-' + k);
    }
  },
  // (v25.8) the player close to: four sides, walking, running, seated, and the face from the front and the side
  async player() {
    const me = o => who(4, { hero: true, player: true, shirt: '#397d88', skin: '#d9a982', hair: '#29231f', ...o });
    await stage([0, -.8, Math.PI / 2, Math.PI].map(a => me({ a })), { ahead: 3.4, gap: 1.05, h: 1.05, pitch: -.02 }); await shoot('player');
    await stage([{ a: -Math.PI / 2, speed: 26, phase: .9 }, { a: -.9, speed: 26, phase: 2.4 }, { a: -Math.PI / 2, speed: 110, phase: 1.1 }, { a: -1, sit: 1, shin: .25, reach: .8 }].map(me), { ahead: 4.2, gap: 1.3, h: 1.05, pitch: -.02 }); await shoot('player-moves');
    await stage([0, -.8, -Math.PI / 2].map(a => me({ a })), { ahead: 1.25, gap: .52, h: 1.6, pitch: -.02 }); await shoot('player-face');
  },
  // (v25.9) passers-by close to: twelve as the street has them (what each wears is its seed's), all eight faces, children
  async crowd() {
    const LOOK = [[0, 4], [40, 44], [80, 84]].flatMap(([a]) => [0, 1, 2, 3].map(i => a + i));
    for (const [n, k] of [['crowd-1', 0], ['crowd-2', 6]]) { await stage(LOOK.slice(k, k + 6).map((i, j) => who(i, { longHair: undefined, sleeve: undefined, a: [-.5, .4, 0, -.9, .7, 2.6][j], speed: j % 2 ? 11 : 0, phase: 1.57 + j % 2 * .7 })), { ahead: 4.6, gap: .95, h: 1.15, pitch: -.03 }); await shoot(n); }
    for (const [n, a] of [['faces-1', 0], ['faces-2', -.7]]) { await stage(['a', 'b', 'c', 'd'].flatMap((b, i) => [1, 2].map(f => who(i * 2 + f, { a, fit: { body: 'person-' + b, face: f, up: ['top', 'hoodie', 'coat', 'top'][(i + f) % 4], low: null, hair: b === 'a' || b === 'd' ? ['hair_long', 'hair_tied'][f - 1] : ['hair_short', 'hair_crop'][f - 1] } }))), { ahead: 2.6, gap: .6, h: 1.58, pitch: -.02 }); await shoot(n); }
    await stage([0, 1, 2, 3].map(i => who(i, { scale: .6 + i * .03, a: i - 1.5, longHair: i % 2 === 0 })).concat(who(9)), { ahead: 3.6, gap: .8, h: 1.1, pitch: -.05 }); await shoot('children');
  },
  // (v25.9) the story's named people, as cartridges/blackout/client.js dresses them
  async cast() {
    const src = fs.readFileSync(new URL('../cartridges/blackout/client.js', import.meta.url), 'utf8'), L = [...src.matchAll(/^ {2}(\w+): (\{ ri: [^}]*\})/gm)].map(m => new Function('return ' + m[2])());
    const O = [1, 2, 3, 4, 5].map(i => ({ ri: 40 + i, figure: i % 2 ? 'officer-a' : 'officer-b', face: 1 + (i >> 1) % 2, shirt: i > 3 ? '#1e2a3a' : '#1f2b44', pants: i > 3 ? '#171c24' : '#1a2233', skin: ['#c9946c', '#6b4430', '#e0b48e'][i % 3], hair: '#2a2018' }));
    const go = async (n, l, o, a = -.12) => { await stage(l.map((q, i) => ({ phase: 1.57, speed: 0, panic: 0, down: 0, scale: 1, build: 1, shoe: '#24282b', a: (l.length / 2 - .5 - i) * a, ...q })), o); await shoot(n); await new Promise(r => setTimeout(r, 900)); await shoot(n); };   // (their files are fetched when first drawn)
    const near = { ahead: 4.2, gap: .9, h: 1.25, pitch: -.03 };
    await go('cast-1', L.slice(0, 6), near); await go('cast-2', L.slice(6), near); await go('cast-police', O, near);
    await go('cast-back', L.slice(0, 6), near, 3.14); await go('cast-mid', L, { ahead: 12, gap: .95, h: 1.4, pitch: -.03 }); await go('cast-far', L, { ahead: 40, gap: 1.3, h: 1.6, pitch: -.02 });
  },
  async poses() {
    const L = [who(1, { speed: 11, phase: .9 }), who(2, { speed: 11, phase: 2.4, fit: { low: 'skirt' } }), who(3, { speed: 40, phase: 1.2 }), who(4, { panic: 2, phase: .5, fit: { up: 'coat' } }), who(5, { hero: true, player: true, speed: 110, phase: 1.1 }), who(6, { hero: true, sit: 1, shin: .25, reach: .8 }), who(7, { down: 1, dx: -6 })];
    await stage(L, { ahead: 7, gap: 1.2, ang: Math.PI / 2 });
    await shoot('poses');
  },
  async face() {
    await stage([who(1, { fit: { body: 'person-a', hair: 'hair_long' } }), who(2, { fit: { body: 'person-b', hair: 'hair_crop' } }), who(4, { hero: true, player: true })], { ahead: 1.6, gap: .5, h: 1.62, pitch: -.02 });
    await shoot('face');
  },
  async night() {
    await page.evaluate(() => { __pm.sim.clock = 22 * 60; });
    await stage([0, 1, 2, 3, 4].map(i => who(i, { fit: { up: ['top', 'coat', 'hoodie', 'top', 'coat'][i] } })), { ahead: 6, gap: 1.1 });
    await shoot('night');
    await page.evaluate(() => { __pm.sim.clock = 13 * 60; });
  },
  async rain() {
    await page.evaluate(() => { __pm.weather('rain'); for (let i = 0; i < 5; i++) __pm.step(1 / 30); });
    // ri chosen so the umbrella rule (hash3(ri, 7, 3) < .42) holds for some
    await stage([0, 1, 2, 3, 4, 5].map(i => who(i, { speed: i % 2 ? 11 : 0, phase: i, fit: { up: i % 3 === 0 ? 'hoodie' : 'top' } })), { ahead: 9, gap: 1.6, h: 1.8 });
    await shoot('rain');
    await page.evaluate(() => { __pm.weather('clear'); });
  },
  async far() {
    const L = [0, 1, 2, 3, 4, 5, 6, 7].map(i => who(i, { speed: i % 2 ? 11 : 0, phase: i, fit: { up: ['top', 'coat', 'hoodie', 'top'][i % 4], low: [null, 'skirt', null, 'dress'][i % 4] } }));
    await stage(L, { ahead: 45, gap: 1.4, h: 1.7, pitch: -.03 });
    await shoot('far');
  },
};
for (const [k, f] of Object.entries(sheets)) if (!only || only.split(',').includes(k)) { await f(); console.log('shot', k); }
await browser.close();
