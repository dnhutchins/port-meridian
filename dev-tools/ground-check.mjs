// The ground drawn both ways in the same frame: as GPU meshes and polygon by polygon (__pm.meshes).
//   node dev-tools/ground-check.mjs <outDir> [port=5199]     then: python3 dev-tools/shots-diff.py <outDir>/old <outDir>/new
// Dawn, dusk, blackout, the light wave, driving, flying, far out, on a hill, an interstate, textures off,
// and after the graphics context is lost. Exits 1 on a page error or if the renderer doesn't come back.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [out, port = 5199] = process.argv.slice(2); for (const d of ['old', 'new']) fs.mkdirSync(`${out}/${d}`, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => { process.exitCode = 1; console.log('PAGEERROR', e.message); });
await p.goto(`http://localhost:${port}/?renderer=gpu#seed=harbor-falcon-42`);
await p.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await p.click('#startButton'); await p.waitForTimeout(1500);
await p.addStyleTag({ content: '.ui>*{display:none!important}' });
await p.evaluate(() => { const pm = __pm; pm.step(1 / 30); pm.scaleLock = true; pm.setScale(1); pm.weather('clear'); });
// (v21.6) also the building and tree meshes, then past a new town's fade-on (1.4 s of real time: on a real GPU
// the frames here take next to none, and the two shots would catch it at different points)
const settle = () => p.evaluate(async () => { const pm = __pm; pm.meshes = true; pm.setScale(.1); pm.step(1e-6);
  for (let i = 0; i < 3000 && (pm.ground.pending || (pm.bldGPU && pm.bldGPU.pending) || (pm.treeGPU && pm.treeGPU.pending)); i++) pm.step(1e-6);
  await new Promise(r => setTimeout(r, 1600)); pm.setScale(1); pm.step(1e-6); return pm.ground; });
async function both(name) {
  const g = await settle();
  for (const [dir, on] of [['new', true], ['old', false]]) { await p.evaluate(on => { __pm.meshes = on; for (let i = 0; i < 12; i++) __pm.step(1e-6); }, on); await p.screenshot({ path: `${out}/${dir}/${name}.png` }); }
  await p.evaluate(() => { __pm.meshes = true; }); console.log(name, JSON.stringify(g));
}
const go = (hour, c, power = true) => p.evaluate(([hour, c, power]) => {
  const pm = __pm, G = pm.sim.campaign.grid; for (const f in G.feeders) G.feeders[f] = power ? 'live' : 'dead';
  pm.sim.clock = hour * 60; pm.W.ensureAround([{ x: c[0], y: c[1] }], 9000); pm.cam(c[0], c[1], pm.W.terrainHeight(c[0], c[1]) + c[2], c[3], c[4]); for (let i = 0; i < 6; i++) pm.step(1 / 30);
}, [hour, c, power]);
const road = await p.evaluate(() => { const W = __pm.W, r = W.unitOf('S:0:0').roads.filter(r => r.len > 2500 && !r.ring)[0], q = W.sampleRoad(r, r.len * .3); return [q.x, q.y, Math.atan2(q.ty, q.tx)]; });
const [x, y, a] = road;
await go(6.4, [x, y, 45, a, -.3]); await both('dawn');
await go(19.2, [x, y, 45, a, -.3]); await both('dusk');
await go(13, [x, y, 900, a, -.6]); await both('above');
await go(13, [x, y, 3000, a, -1.2]); await both('high');
await go(23, [x, y, 45, a, -.3], false); await both('blackout');
await go(13, [x, y, 17, a, -.12]);
for (let k = 0; k < 4; k++) { await p.evaluate(([x, y, a, k]) => { const pm = __pm; for (let i = 0; i < 12; i++) { const s = (k * 12 + i) * 13; pm.cam(x + Math.cos(a) * s, y + Math.sin(a) * s, pm.W.terrainHeight(x + Math.cos(a) * s, y + Math.sin(a) * s) + 17, a, -.12); pm.step(1 / 30); } }, [x, y, a, k]); await both(`drive-${k}`); }
await p.keyboard.press('g'); await go(13, [x, y, 45, a, -.3]); await both('textures-off'); await p.keyboard.press('g');
// an interstate, a steep place and somewhere 300 km out
const places = await p.evaluate(() => { const W = __pm.W, o = {}; let best = 0;
  for (const c of [[40000, 0], [0, 40000], [-40000, 20000], [30000, -30000]]) { W.ensureAround([{ x: c[0], y: c[1] }], 9000); for (const pc of W.roadPieces) { if (pc.joint) continue; const s = Math.abs(W.terrainHeight(pc.a.x, pc.a.y) - W.terrainHeight(pc.b.x, pc.b.y)) / Math.hypot(pc.a.x - pc.b.x, pc.a.y - pc.b.y), at = [pc.mx, pc.my, Math.atan2(pc.b.y - pc.a.y, pc.b.x - pc.a.x)]; if (pc.road.ist && !o.interstate) o.interstate = at; if (s > best && s < 9) { best = s; o.hill = at; } } }
  W.ensureAround([{ x: 3e6, y: -2e6 }], 9000); const q = W.roadPieces.find(q => !q.joint && Math.hypot(q.mx - 3e6, q.my + 2e6) < 12000); if (q) o['far-out'] = [q.mx, q.my, Math.atan2(q.b.y - q.a.y, q.b.x - q.a.x)]; return o; });
for (const [n, q] of Object.entries(places)) { await go(13, [q[0], q[1], 45, q[2], -.3]); await both(n); }
// the light wave half way across the city
await go(23, [x, y, 700, a, -.35], false);
if (await p.evaluate(([x, y, a]) => { const pm = __pm, f = pm.sim.statusFor;   // (the sim only starts one from the story: put a still one in the status)
  pm.sim.statusFor = (...q) => { const s = f(...q); if (s.campaign) s.campaign.wave = { x: x + Math.cos(a) * 1500, y: y + Math.sin(a) * 1500, age: 1, speed: 700, time: 60 }; return s; };
  for (let i = 0; i < 30; i++) pm.step(1 / 30); const on = !!pm.waveU; pm.unwave = () => { pm.sim.statusFor = f; }; return on; }, [x, y, a])) await both('wave'); else { console.log('the light wave did not show'); process.exitCode = 1; }
await p.evaluate(() => __pm.unwave());
// a graphics reset
await go(13, [x, y, 45, a, -.3]); await settle(); await p.screenshot({ path: `${out}/old/reset.png` });
await p.evaluate(() => __pm.loseContext()); await p.waitForTimeout(200);
const during = await p.evaluate(() => { __pm.step(1e-6); return __pm.gfxLost; });
await p.waitForFunction(() => !__pm.gfxLost, null, { timeout: 60000 }); await p.evaluate(() => { __pm.setScale(1); }); console.log('reset: lost', during, JSON.stringify(await settle())); if (!during) process.exitCode = 1;
await p.screenshot({ path: `${out}/new/reset.png` });
await b.close();
