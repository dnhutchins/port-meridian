// Screenshot runner for a client served by serve-src.mjs (or serve-dist.sh):
//   node dev-tools/shots.mjs <shots.json> <outDir> [port=5199]
// shots.json: [{name, cam:[x,y,z,yaw,pitch], hour, weather, steps, waitFar, js, js2}]
//   x,y world units; z absolute (null = 40 above ground); hour 0-24; waitFar waits for the far
//   worker to deliver every town in view; js/js2 run in the page before/after stepping.
// Needs Playwright and Chrome: PLAYWRIGHT (module path) and CHROME (binary) override the defaults.
// Hides the HUD. Headless Chrome uses SwiftShader, so frames are slow: use __pm.step, not real time.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [specFile, outDir, port = 5199] = process.argv.slice(2);
const shots = JSON.parse(fs.readFileSync(specFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', m => { const t = m.text(); if (/error|warn|far|gl\]/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', e => logs.push('PAGEERROR ' + e.message));
await page.goto(`http://localhost:${port}/?renderer=${process.env.RENDERER || 'gpu'}#seed=${process.env.SEED || 'harbor-falcon-42'}`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await page.click('#startButton');
await page.waitForTimeout(1500);
await page.addStyleTag({ content: '.ui>*:not(.overlay){display:none!important}.overlay{display:none!important}' });
await page.evaluate(() => { window.__pm.step(1 / 30); });
for (const s of shots) {
  const t0 = Date.now();
  const info = await page.evaluate(async (s) => {
    const pm = window.__pm;
    if (s.weather) pm.weather(s.weather);
    if (s.hour !== undefined) pm.sim.clock = s.hour * 60;
    const [x, y, z, yaw, pitch] = s.cam;
    pm.cam(x, y, z === null ? undefined : z, yaw, pitch);
    if (s.ensure) pm.W.ensureAround([{ x: s.ensure[0], y: s.ensure[1] }], s.ensure[2] || 10500);
    if (s.js) await (0, eval)(s.js);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < (s.steps ?? 3); i++) { pm.step(i ? 1 / 30 : 0.0001); if (s.stepWait) await wait(s.stepWait); }
    if (s.waitFar && pm.farInfo) { for (let k = 0; k < 600 && pm.farInfo.pending > 0; k++) { await wait(100); } pm.step(1 / 30); pm.step(1 / 30); }
    if (s.js2) await (0, eval)(s.js2);
    pm.step(s.lastDt ?? 0.0001);
    return { tris: pm.tris, far: pm.farInfo ? { ...pm.farInfo } : null };
  }, s);
  await page.locator('canvas#game').screenshot({ path: `${outDir}/${s.name}.png` });
  console.log(s.name, JSON.stringify(info), (Date.now() - t0) + 'ms');
}
if (logs.length) console.log(logs.slice(0, 40).join('\n'));
await browser.close();
