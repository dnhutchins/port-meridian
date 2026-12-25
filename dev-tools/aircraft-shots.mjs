// Photographs of the four aircraft, to judge them by eye (docs/AIRCRAFT-DESIGN.md):
//   node dev-tools/aircraft-shots.mjs <port> <outDir> [types] [views]
// Needs `node dev-tools/serve-src.mjs . <port>` running. Each is stood alone on the first runway. types and views: comma
// lists; views: front, side, rear, top, low, close, night, fly, mid, far, builtin.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out, types = 'plane,jet,shadow,heli,interceptor', views = 'front,side,rear,top,low,close,night,fly,mid,far'] = process.argv.slice(2);
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/aircraft-shots.mjs <port> <outDir> [types] [views]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let errors = 0; page.on('pageerror', e => { errors++; console.log('PAGEERROR', e.message); });
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await page.evaluate(() => document.getElementById('startButton').click()); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '.ui>*{display:none!important}' });
const settle = async (n = 5) => { for (let i = 0; i < n; i++) { await page.evaluate(() => __pm.step(1 / 60)); await page.waitForTimeout(40); } };
const at = await page.evaluate(() => { const R = __pm.W.layoutAt(0, 0).RUNWAYS[0]; Object.assign(__pm.me, { x: R.x + R.w / 2 + 700, y: R.y + R.h / 2 + 260 }); __pm.sim.clock = 13 * 60; return { x: R.x + R.w / 2, y: R.y + R.h / 2 }; });
await settle(30);
console.log('models:', (await page.evaluate(() => __pm.modelInfo)).loaded.join(', '));
const V = { front: [.6, 1.25, .28], side: [1.57, 1.3, .12], rear: [2.5, 1.25, .3], top: [.9, 1.0, 1.0], low: [.35, 1.0, .05], close: [.95, .55, .2], night: [.6, 1.25, .28], fly: [2.3, 1.3, -.12], mid: [.6, 0, .25], far: [.6, 0, .25], builtin: [.6, 1.25, .28] };
for (const t of types.split(',')) {
  const type = t === 'shadow' ? 'jet' : t;
  const len = await page.evaluate(({ type, t, at }) => { const W = __pm.W; if (window.__v) window.__v.hidden = true; for (const o of W.vehicles) if (Math.hypot(o.x - at.x, o.y - at.y) < 500) o.hidden = true; const v = window.__v = W.addVehicle(type, at.x, at.y, .3, t === 'shadow' ? W.JET_DARK : null); return W.TYPES[type].length; }, { type, t, at });
  for (const name of views.split(',')) {
    const [ang, k, up] = V[name], d = name === 'mid' ? 260 : name === 'far' ? 760 : len * k;
    await page.evaluate(({ name, ang, d, up }) => {
      const v = window.__v, fly = name === 'fly'; __pm.sim.clock = (name === 'night' ? 22 : 13) * 60; __pm.models = name !== 'builtin';
      Object.assign(v, fly ? { alt: 420, roll: .25, pitch: .08, speed: 500, throttle: 1, thr: .8, occupied: true } : { alt: 0, roll: 0, pitch: 0, speed: 0, throttle: 0, thr: 0, vx: 0, vy: 0 });
      const a = v.a + ang, x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d; __pm.cam(x, y, undefined, 0, 0); __pm.step(.0001);
      const g = __pm.camera.z - 40, h = Math.max(8, d * up), mid = 17; __pm.cam(x, y, g + (fly ? 420 : 0) + (fly ? d * up : h), Math.atan2(v.y - y, v.x - x), Math.atan2(mid - (fly ? d * up : h), d));
    }, { name, ang, d, up });
    await settle(name === 'night' ? 8 : 4);
    if (name === 'fly') await page.evaluate(() => Object.assign(window.__v, { alt: 420, roll: .25, pitch: .08, speed: 500 }));
    await page.evaluate(() => __pm.step(.0001)); await page.locator('canvas#game').screenshot({ path: `${out}/${t}-${name}.png` });
  }
  console.log(t, 'shot', JSON.stringify(await page.evaluate(() => ({ drawn: __pm.modelInfo.drawn, notes: __pm.modelInfo.notes }))));
}
await browser.close(); process.exit(errors ? 1 : 0);
