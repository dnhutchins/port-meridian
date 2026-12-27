// Photographs of cars rolling over, to judge the body physics by eye (docs/CAR-PHYSICS-DESIGN.md):
//   node dev-tools/roll-shots.mjs <port> <outDir> [cases] [types] [hour]
// Needs `node dev-tools/serve-src.mjs . <port>` running. You sit in the car, on the first runway. cases, a comma list: hit (struck in
// the side), kerb (sliding sideways onto the grass), ramp (half on a stunt ramp), roof (lying on it, from outside and from the seat),
// fire (on its roof with others parked beside it, seen from the side: the fire, the explosion and what is left), caught (you stay in it).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out, cases = 'hit,ramp,roof', types = 'compact,sport,van', hour = '11'] = process.argv.slice(2);
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/roll-shots.mjs <port> <outDir> [cases] [types] [hour]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.setDefaultTimeout(180000);
let errors = 0; page.on('pageerror', e => { errors++; console.log('PAGEERROR', e.message); });
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42&game=free-roam`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 180000 });
await page.evaluate(() => { window.requestAnimationFrame = () => 0; document.getElementById('startButton').click(); __pm.step(1 / 30); });
await page.addStyleTag({ content: '.ui>*:not(.overlay){display:none!important}' });
await page.waitForFunction(t => t.split(',').every(q => __pm.modelInfo.loaded.includes(q)), types, { timeout: 90000 }); await page.waitForTimeout(1500);
const tap = c => page.evaluate(code => { for (const k of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(k, { code, key: code, bubbles: true })); }, c);
const step = async (n, dt = 1 / 30) => { await page.evaluate(() => __pm.setScale(.1)); for (let i = 0; i < n; i++) await page.evaluate(dt => __pm.step(dt), dt); };
const keep = async f => { await page.evaluate(() => { __pm.setScale(1); __pm.step(1e-4); }); await page.waitForTimeout(40); await page.locator('canvas#game').screenshot({ path: `${out}/${f}.png` }); };
await page.evaluate(h => { const R = __pm.W.layoutAt(0, 0).RUNWAYS[0]; window.__at = { x: R.x + R.w / 2, y: R.y + R.h / 2 }; __pm.sim.clock = h * 60; Object.assign(__pm.me, { x: window.__at.x + 200, y: window.__at.y + 60 }); }, +hour); await step(30);
for (const type of types.split(',')) for (const c of cases.split(',')) {
  await page.evaluate(([type, c]) => {
    const W = __pm.W, me = __pm.me, r = W.RAMPS[0], p = c === 'ramp' ? { x: r.x - r.ca * 130 - r.sa * r.wid * .5, y: r.y - r.sa * 130 + r.ca * r.wid * .5, a: Math.atan2(r.sa, r.ca) } : { ...window.__at, a: 0 };
    for (const o of W.vehicles) if (Math.hypot(o.x - p.x, o.y - p.y) < 500) o.y += 9000;
    const v = window.__v = W.addVehicle(type, p.x, p.y, p.a); me.x = v.x - Math.sin(p.a) * 22; me.y = v.y + Math.cos(p.a) * 22; me.z = undefined;
  }, [type, c]);
  await step(3); await tap('KeyE'); await step(45);
  await page.evaluate(c => { const v = window.__v, s = c === 'roof' ? 60 : Math.min(260, __pm.W.TYPES[v.type].max), f = [Math.cos(v.a), Math.sin(v.a)]; v.speed = s; v.vx = f[0] * s; v.vy = f[1] * s;
    if (c === 'hit' || c === 'kerb') { const k = c === 'hit' ? 190 : 300; v.vx -= f[1] * k; v.vy += f[0] * k; if (c === 'hit') __pm.body.strike(v, -f[1] * k, f[0] * k, { x: v.x + f[1] * 9, y: v.y - f[0] * 9 }, 4.2, .24); }
    if (c === 'roof') { v.roll = 2.9; v.z += 22; __pm.body.startBody(v); } }, c);
  if (c === 'fire') {
    await page.evaluate(() => { const v = window.__v, W = __pm.W, s = W.TYPES[v.type]; v.speed = v.vx = v.vy = 0; v.roll = 2.9; v.z += 22; __pm.body.startBody(v); [[-34, 0], [38, 1]].forEach(([dy, k]) => { const o = W.addVehicle(k ? 'van' : 'compact', v.x + 6, v.y + dy, .05); o.z = undefined; }); });
    const cam = () => page.evaluate(() => { const v = window.__v; __pm.cam(v.x - 150, v.y - 95, __pm.W.groundZ(v.x, v.y) + 52, Math.atan2(95, 150), -.21); }); await step(20); await tap('KeyE'); await step(2);
    await page.evaluate(() => { const me = __pm.me; me.x += 60; me.y -= 210; }); await cam();
    const till = async f => { for (let i = 0; i < 300; i++) { if (await page.evaluate(f)) return true; await step(1); } return false; };
    await till(() => window.__v.fire > .8); await keep(`${type}-fire-1`); await till(() => window.__v.fire > 3.6); await keep(`${type}-fire-2`); await till(() => window.__v.burnt);
    for (const [i, n] of [[3, 2], [4, 3], [5, 6], [6, 14], [7, 40], [8, 60], [9, 90]]) { await step(n); await keep(`${type}-fire-${i}`); }
    await page.evaluate(() => { __pm.cam(); }); await step(5); console.log(type, 'fire', await page.evaluate(() => JSON.stringify(__pm.W.vehicles.filter(o => Math.hypot(o.x - window.__v.x, o.y - window.__v.y) < 400).map(o => [o.type, !!o.burnt, o.fire, +o.damage.toFixed(2)])))); continue;
  }
  if (c === 'caught') {
    await page.evaluate(() => { window.__v.damage = 1; }); for (let i = 0; i < 200 && !await page.evaluate(() => window.__v.burnt); i++) { if (i === 70) await keep(`${type}-caught-1`); await step(1); }
    for (const [i, n] of [[2, 6], [3, 34], [4, 38], [5, 60]]) { await step(n); await keep(`${type}-caught-${i}`); } console.log(type, c, await page.evaluate(() => JSON.stringify({ dead: __pm.me.dead, cash: __pm.me.cash, away: Math.round(Math.hypot(__pm.me.x - window.__v.x, __pm.me.y - window.__v.y)) }))); continue;
  }
  if (c === 'roof') { await step(90); await keep(`${type}-roof-1`); await tap('KeyV'); await step(3); await keep(`${type}-roof-2`); await tap('KeyV'); await step(3); await tap('KeyE'); await step(20); await keep(`${type}-roof-3`); }
  else for (let i = 1; i <= 8; i++) { await step(c === 'ramp' && i === 1 ? 14 : 8); await keep(`${type}-${c}-${i}`); }
  console.log(type, c, await page.evaluate(() => { const v = window.__v; return JSON.stringify({ over: !!v.over, up: v.rb && +v.rb.u[2].toFixed(2), damage: +v.damage.toFixed(2) }); }));
  if (c !== 'roof') { await page.evaluate(() => { const v = window.__v; v.vx = v.vy = v.speed = 0; }); await step(5); await tap('KeyE'); } await step(10);
}
await browser.close(); process.exit(errors ? 1 : 0);
