// Photographs of the aircraft's cockpits, doors and control surfaces, to judge them by eye (docs/AIRCRAFT-DESIGN.md, release 2):
//   node dev-tools/cockpit-shots.mjs <port> <outDir> [types] [views] [hour]
// Needs `node dev-tools/serve-src.mjs . <port>` running. You are put aboard each on the first runway. types: comma list;
// views, a comma list too: seat, down, side, back (from the seat, on the ground), climb, dive (from the seat, turning in the air),
// rear (from behind in the air, with everything deflected), in (getting in, halfway), door (getting out, the door open).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out, types = 'plane,jet,heli,interceptor', views = 'seat,down,side,climb,dive,rear,in,door', hour = '11'] = process.argv.slice(2);
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/cockpit-shots.mjs <port> <outDir> [types] [views] [hour]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
let errors = 0; page.on('pageerror', e => { errors++; console.log('PAGEERROR', e.message); });
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42&game=free-roam`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 180000 });
// the script draws every frame itself, small but for the one that is kept
await page.evaluate(() => { window.requestAnimationFrame = () => 0; document.getElementById('startButton').click(); __pm.step(1 / 30); });
await page.addStyleTag({ content: '.ui>*:not(.overlay){display:none!important}' });
await page.waitForFunction(() => ['plane', 'jet', 'heli', 'interceptor'].every(t => __pm.modelInfo.loaded.includes(t)), null, { timeout: 60000 }); await page.waitForTimeout(1500);
const press = (code, down) => page.evaluate(([code, down]) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true })), [code, down]);
const tap = async c => { await press(c, true); await press(c, false); };
const step = async (n, dt = 1 / 30) => { await page.evaluate(() => __pm.setScale(.1)); for (let i = 0; i < n; i++) { await page.evaluate(dt => __pm.step(dt), dt); if (i % 3 === 0) await page.waitForTimeout(4); } };
const keep = async f => { await page.evaluate(() => { __pm.setScale(1); __pm.step(1e-4); __pm.step(1e-4); }); await page.waitForTimeout(60); await page.locator('canvas#game').screenshot({ path: `${out}/${f}.png` }); };
const put = (alt, k) => page.evaluate(([alt, k]) => { const v = window.__v, s = __pm.W.TYPES[v.type].max * k; Object.assign(v, { alt, speed: s, thr: k ? .7 : 0, throttle: 0, vx: s * Math.cos(v.a), vy: s * Math.sin(v.a), ...(k ? {} : { pitch: 0, roll: 0 }) }); }, [alt, k]);
const from = (ang, d, h) => page.evaluate(([ang, d, h]) => { const v = window.__v, e = v.a + ang, x = v.x + Math.cos(e) * d, y = v.y + Math.sin(e) * d, z = __pm.W.groundZ(v.x, v.y) + (v.alt || 0); __pm.cam(x, y, z + h, Math.atan2(v.y - y, v.x - x), Math.atan2(14 - h, d)); }, [ang, d, h]);
const free = () => page.evaluate(() => { __pm.cam(); });
await page.evaluate(h => { const R = __pm.W.layoutAt(0, 0).RUNWAYS[0]; window.__at = { x: R.x + R.w / 2, y: R.y + R.h / 2 }; __pm.setScale(.1); __pm.sim.clock = h * 60; Object.assign(__pm.me, { x: window.__at.x + 200, y: window.__at.y + 60 }); }, +hour); await step(40);
const LOOK = { seat: [0, 0], down: [0, -.45], side: [-1.3, -.15], back: [2.6, -.3] };
for (const type of types.split(',')) {
  await page.evaluate(type => { const W = __pm.W, at = window.__at; for (const o of W.vehicles) if (Math.hypot(o.x - at.x, o.y - at.y) < 900) o.y += 9000; const v = window.__v = W.addVehicle(type, at.x, at.y, 0), me = __pm.me; me.x = v.x + 4; me.y = v.y - W.TYPES[type].width / 2 * (type === 'plane' ? .2 : type === 'jet' ? .4 : 1) - 10; }, type);
  let first = false; const view = async want => { if (first !== want) { await tap('KeyV'); first = want; await step(3); } };
  await step(4); await tap('KeyE'); await step(80);
  for (const name of views.split(',')) {
    if (LOOK[name]) { await view(true); await page.evaluate(([y, p]) => __pm.look(y, p), LOOK[name]); await keep(`${type}-${name}`); await page.evaluate(() => __pm.look(0, 0)); }
    else if (name === 'climb' || name === 'dive' || name === 'rear') {
      const keys = name === 'dive' ? ['KeyA', 'ShiftLeft'] : ['KeyD', 'Space']; await view(name !== 'rear'); await put(900, .55); for (const k of keys) await press(k, true); await step(20);
      if (name === 'rear') await from(2.6, 130, 45); await keep(`${type}-${name}`); if (name === 'rear') await free(); for (const k of keys) await press(k, false); await step(15); await put(0, 0); await step(4);
    } else if (name === 'in' || name === 'door') {
      await view(false); await put(0, 0); await step(4); await tap('KeyE'); if (name === 'in') { await step(80); await tap('KeyE'); }
      await step(name === 'in' ? 60 : 50, 1 / 60); await from(-1.1, 95, 40); await keep(`${type}-${name}`); await free(); await step(80); if (name === 'door') { await tap('KeyE'); await step(80); }
    } else throw new Error(`no view called ${name}`);
  }
  await view(false); await put(0, 0); await step(3); await tap('KeyE'); await step(70);
  console.log(type, 'shot', JSON.stringify(await page.evaluate(() => __pm.modelInfo.notes)));
}
await browser.close(); process.exit(errors ? 1 : 0);
