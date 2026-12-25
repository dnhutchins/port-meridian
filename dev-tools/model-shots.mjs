// Turntable shots of the loaded vehicle models, to judge them by eye:
//   node dev-tools/model-shots.mjs <port> <outDir> [names, as van,compact-hatch; without them every body of every type]
// Needs `node dev-tools/serve-src.mjs . <port>` running. For each vehicle type with a model it finds the nearest
// one in the starting city and shoots it from four sides by day, once at night, and once with the models off
// (the built-in drawing, for comparison), and from 45 m with the far model and with the full one
// (far, far-full: the two should look alike). A type with none near the start is shot on a parked car that stands
// in for it. Prints the drawing time for objects with the models on and off.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out, only] = process.argv.slice(2);
const { BODIES } = await import('../apps/client/src/vehicle-shapes.js');
// (v24.8) a body number that gives a model's name: the middle of its share
const shapeOf = name => { const [type, id] = name.split('-'), B = BODIES[type], i = Math.max(0, B.findIndex(b => b.id === id)), sum = n => B.slice(0, n).reduce((a, b) => a + b.share, 0); return Math.floor((sum(i) + B[i].share / 2) / sum(B.length) * 256); };
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/model-shots.mjs <port> <outDir>'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let errors = 0; page.on('pageerror', e => { errors++; console.log('PAGEERROR', e.message); });
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await page.click('#startButton'); await page.waitForTimeout(1500);
await page.waitForFunction(n => __pm.modelInfo.loaded.length >= n, Object.values(BODIES).flat().length + 4, { timeout: 60000 });   // (the other bodies come after the first ones; and the four aircraft, which have aircraft-shots.mjs)
await page.addStyleTag({ content: '.ui>*:not(.overlay){display:none!important}.overlay{display:none!important}' });
const settle = async (n = 6) => { for (let i = 0; i < n; i++) { await page.evaluate(() => __pm.step(1 / 30)); await page.waitForTimeout(60); } };
await page.evaluate(() => { __pm.sim.clock = 13 * 60; }); await settle(20);
const info = await page.evaluate(() => __pm.modelInfo);
console.log('models loaded:', info.loaded.join(', ') || 'none', info.notes.length ? '· notes: ' + info.notes.join('; ') : '');
const look = (v, ang, dist, h, pitch) => page.evaluate(({ v, ang, dist, h, pitch }) => {
  const a = v.a + ang, x = v.x + Math.cos(a) * dist, y = v.y + Math.sin(a) * dist;
  __pm.cam(x, y, undefined, 0, 0); __pm.step(0.0001); const gz = __pm.camera.z - 40;
  __pm.cam(x, y, gz + h, Math.atan2(v.y - y, v.x - x), pitch);
}, { v, ang, dist, h, pitch });
for (const name of info.loaded.filter(n => BODIES[n.split('-')[0]] && (!only || only.split(',').includes(n)))) {
  const type = name.split('-')[0];
  // the nearest of the type; with none near the start, a parked car stands in (its type changed in this page only,
  // and changed back before the timing)
  const v = await page.evaluate(([type, shape]) => {
    for (const v of __pm.W.vehicles) if (v.wasShape) delete v.shape, delete v.wasShape;
    const me = __pm.me, near = l => l.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0], d = c => c && Math.hypot(c.x - me.x, c.y - me.y);
    let c = near(__pm.W.vehicles.filter(v => v.type === type)), stand = false;
    if (!(d(c) < 1800)) { c = near(__pm.W.vehicles.filter(v => v.dormant && !v.occupied && !v.wasType && ['compact', 'sport', 'pickup', 'van'].includes(v.type) && d(v) > 300)); if (c) { c.wasType = c.type; c.type = type; stand = true; } }
    if (c) { c.shape = shape; c.wasShape = true; }
    return c && d(c) < 1800 ? { x: c.x, y: c.y, a: c.a, len: __pm.W.TYPES[type].length, stand } : null;
  }, [type, shapeOf(name)]);
  if (!v) { console.log(name, ': none near the start, skipped'); continue; }
  if (v.stand) console.log(name, ': none near the start; a parked car stands in');
  const model = name, d = v.len * 1.1 + 16, shot = async name => { await page.evaluate(() => __pm.step(0.0001)); await page.locator('canvas#game').screenshot({ path: `${out}/${model}-${name}.png` }); };
  let i = 0; for (const ang of [.7, 2.4, -2.4, -.7]) { await look(v, ang, d, 13 + v.len * .1, -.16); await settle(4); await shot("day" + i++); }
  await page.evaluate(() => { __pm.models = false; }); await settle(3); await shot('builtin');
  await page.evaluate(() => { __pm.models = true; __pm.sim.clock = 21.5 * 60; }); await look(v, .7, d, 13 + v.len * .1, -.16); await settle(8); await shot("night");
  await page.evaluate(() => { __pm.sim.clock = 13 * 60; }); await settle(6);
  for (const [name, on] of [['far', true], ['far-full', false]]) {   // (v21.9) the far model takes over at 40 m
    await page.evaluate(on => { __pm.farModels = on; }, on); await look(v, .7, 450, 30, -.06); await settle(3); await shot(name);
  }
  await page.evaluate(() => { __pm.farModels = true; });
  console.log(name, 'shot');
}
await page.evaluate(() => { for (const v of __pm.W.vehicles) if (v.wasType) { v.type = v.wasType; delete v.wasType; } });   // the stand-ins back
// drawing time for objects, models on and off, at the start (a car park full of vehicles)
await page.evaluate(() => __pm.cam());
const time = async on => { await page.evaluate(on => { __pm.models = on; }, on); await settle(8); return page.evaluate(() => { const r = __pm.perf.slice(-6); return { objects: r.reduce((a, q) => a + q.objects, 0) / r.length, draws: __pm.modelInfo.drawn, tris: __pm.tris }; }); };
const a = await time(true), b = await time(false);
await page.evaluate(() => { __pm.farModels = false; }); const f = await time(true); await page.evaluate(() => { __pm.farModels = true; });
console.log(`objects per frame: models on ${a.objects.toFixed(2)} ms (${a.draws} model draws, ${a.tris | 0} triangles) · off ${b.objects.toFixed(2)} ms (${b.tris | 0} triangles)`);
console.log(`  without far models: ${f.objects.toFixed(2)} ms (${f.tris | 0} triangles)`);
// a graphics reset: the models must come back
await page.evaluate(() => { __pm.models = true; __pm.loseContext(); }); await page.waitForTimeout(1500); await settle(10);
const back = await page.evaluate(() => ({ lost: __pm.gfxLost, loaded: __pm.modelInfo.loaded.length, drawn: __pm.modelInfo.drawn }));
console.log(`after a graphics reset: ${back.loaded} models loaded, ${back.drawn} draws` + (back.lost || !back.drawn ? '  — NOT RECOVERED' : ''));
if (back.lost || back.loaded !== info.loaded.length || !back.drawn) errors++;
await browser.close(); process.exit(errors ? 1 : 0);
