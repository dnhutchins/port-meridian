// Story walk-through in headless Chrome: node dev-tools/story.mjs <port> <outDir>   (port first, like the other scripts)
// Needs `node dev-tools/serve-src.mjs . <port>` running. Exits 1 on a page error. Shoots title, blackout street, Harold's talk, the light wave, lit city.
// Advances with sim.tick (no rendering) and reads sim.statusFor: __pm.status only updates inside step().
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port, out] = process.argv.slice(2);
if (!/^\d+$/.test(port || '') || !out) { console.error('usage: node dev-tools/story.mjs <port> <outDir>'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let errors = 0;
page.on('pageerror', e => { errors++; console.log('PAGEERROR', e.message); });
page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await shot('0-title');
await page.click('#startButton'); await page.waitForTimeout(1500);
console.log(await page.evaluate(() => {
  const pm = __pm, c = pm.sim.campaign, p = pm.W.doorPost((pm.places || pm.W).relaySite());
  pm.step(1 / 30); pm.sim.clock = 22 * 60; pm.weather('clear');
  pm.W.ensureAround([{ x: p.x, y: p.y }], 4000);
  c.mission = 'meet-harold'; if (!c.done.includes('dark-city')) c.done.push('dark-city');
  for (const f in c.grid.feeders) c.grid.feeders[f] = f === 'civic' ? 'emergency' : 'dead';
  Object.assign(pm.me, { x: p.x, y: p.y, vx: 0, vy: 0 });
  for (let i = 0; i < 5; i++) pm.step(1 / 30);
  return { renderer: pm.renderer, at: [p.x | 0, p.y | 0], grid: pm.status?.campaign?.grid?.label };
}));
await shot('1-blackout');
// The follow camera ends up over the office awning here: 'talk' frames Harold and the player, 'wave' is the overhead view.
const cam = kind => page.evaluate(kind => {
  const pm = __pm, P = pm.me, h = pm.sim.statusFor('local').actors?.[0];
  if (kind === 'wave') pm.cam(P.x, P.y - 900, 450, Math.PI / 2, -.38);
  else if (h) { const mx = (h.x + P.x) / 2, my = (h.y + P.y) / 2;
    const d = pm.W.doorPost((pm.places || pm.W).relaySite()), yaw = d.a + Math.PI; pm.cam(mx + Math.cos(d.a) * 70, my + Math.sin(d.a) * 70, undefined, yaw, -.3); }
  for (let i = 0; i < 3; i++) pm.step(1 / 60);
}, kind);
const advance = (secs, until) => page.evaluate(([secs, until]) => {
  const pm = __pm; let st;
  for (let i = 0; i < secs * 30; i++) { pm.sim.tick(1 / 30); st = pm.sim.statusFor('local'); if (until === 'scene' && st.scene) break; if (until === 'wave' && st.campaign.wave) break; }
  for (let i = 0; i < 3; i++) pm.step(1 / 30);
  st = pm.sim.statusFor('local');
  return { scene: st.scene?.id, choices: st.scene?.choices?.length, wave: st.campaign.wave?.age, grid: st.campaign.grid.label, lease: st.campaign.lease?.left };
}, [secs, until]);
await cam('wave'); await shot('1b-blackout-overhead');
console.log(await advance(20, 'scene')); await cam('talk'); await shot('2-harold'); await cam('wave');
let s;
for (let k = 0; k < 40; k++) {           // first choice / continue until the switch is thrown
  await page.evaluate(() => __pm.sim.sceneChoose('local', 0));
  s = await advance(1.5, 'wave'); if (s.wave !== undefined) break;
}
console.log(s); await shot('3-wave');
console.log(await advance(3)); await shot('4-wave-later');
for (let k = 0; k < 20; k++) { await page.evaluate(() => __pm.sim.sceneChoose('local', 0)); s = await advance(2); if (!s.scene && s.wave === undefined) break; }
console.log(s); await shot('5-powered');
await browser.close();
if (errors) process.exitCode = 1;
