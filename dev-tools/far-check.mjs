// The far towns (or the distant trees, or the near buildings) drawn both ways in the same frame: as GPU instances and one by one.
//   node dev-tools/far-check.mjs <outDir> [port=5199] [toggle=farInst|treeInst|bldMeshes]
//   then: python3 dev-tools/shots-diff.py <outDir>/old <outDir>/new
// High and low, day, dusk and night, the blackout, looking down on a town, a town fading in, and after
// the graphics context is lost. Exits 1 on a page error or if the renderer doesn't come back.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [out, port = 5199, toggle = 'farInst'] = process.argv.slice(2); for (const d of ['old', 'new']) fs.mkdirSync(`${out}/${d}`, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => { process.exitCode = 1; console.log('PAGEERROR', e.message); });
await p.goto(`http://localhost:${port}/?renderer=gpu#seed=harbor-falcon-42`);
await p.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await p.click('#startButton'); await p.waitForTimeout(1500);
await p.addStyleTag({ content: '.ui>*{display:none!important}' });
await p.evaluate(() => { const pm = __pm; pm.step(1 / 30); pm.scaleLock = true; pm.setScale(1); pm.weather('clear'); });
// build what's in view (ground chunks, far records from the worker), at a tiny render scale
async function settle() {
  for (let k = 0; k < 400; k++) {
    const r = await p.evaluate(() => { const pm = __pm; pm.setScale(.1); for (let i = 0; i < 20; i++) pm.step(1e-6); return { g: pm.ground.pending, f: pm.farInfo.pending, t: pm.treeGPU ? pm.treeGPU.pending : 0, b: pm.bldGPU ? pm.bldGPU.pending : 0 }; });
    if (!r.g && !r.f && !r.t && !r.b) break; await p.waitForTimeout(100);
  }
  // records that have just arrived fade on over 1.4 s of page time
  await p.waitForTimeout(1600);
  return p.evaluate(() => { const pm = __pm; pm.setScale(1); for (let i = 0; i < 4; i++) pm.step(1e-6); return { far: pm.farInfo, gpu: pm.farGPU, trees: pm.treeGPU, bld: pm.bldGPU }; });
}
async function both(name) {
  const g = await settle();
  for (const [dir, on] of [['new', true], ['old', false]]) { await p.evaluate(([t, on]) => { __pm[t] = on; for (let i = 0; i < 6; i++) __pm.step(1e-6); }, [toggle, on]); await p.screenshot({ path: `${out}/${dir}/${name}.png` }); }
  await p.evaluate(t => { __pm[t] = true; }, toggle); console.log(name, JSON.stringify(g));
}
const go = (hour, c, power = true) => p.evaluate(([hour, c, power]) => {
  const pm = __pm, G = pm.sim.campaign.grid; for (const f in G.feeders) G.feeders[f] = power ? 'live' : 'dead';
  pm.sim.clock = hour * 60; Object.assign(pm.me, { x: c[0], y: c[1], vx: 0, vy: 0 });   // (the world streams round the player: put them under the camera)
  pm.W.ensureAround([{ x: c[0], y: c[1] }], 9000); pm.cam(c[0], c[1], pm.W.terrainHeight(c[0], c[1]) + c[2], c[3], c[4]); for (let i = 0; i < 6; i++) pm.step(1 / 30);
}, [hour, c, power]);
await go(14, [-30000, 3000, 1800, 0, -.12]); await both('low-day');
await go(14, [-30000, 3000, 1800, Math.PI, -.12]); await both('low-day-back');
await go(13, [-20000, -30000, 6000, 1.2, -.25]); await both('high-day');
await go(19.2, [-20000, -30000, 6000, 1.2, -.25]); await both('high-dusk');
await go(22.5, [-20000, -30000, 6000, 1.2, -.25]); await both('high-night');
await go(22.5, [-20000, -30000, 6000, 1.2, -.25], false); await both('high-blackout');
await go(13, [9000, 9000, 3500, -2.4, -.5]); await both('over-town');
await go(13, [0, 0, 600, 0.6, -.08]); await both('downtown-up');
await go(10, [40000, -15000, 2500, 2.6, -.15]); await both('far-out');
await go(15, [-30000, 3000, 160, .8, -.04]); await both('country-low');
// street level, where the buildings' near detail shows (the camera-shots spots)
const st = await p.evaluate(() => { const W = __pm.W; Object.assign(__pm.me, { x: 0, y: 0, vx: 0, vy: 0 }); W.ensureAround([{ x: 0, y: 0 }], 9000); const rs = W.unitOf('S:0:0').roads.filter(r => r.len > 900 && !r.ring).sort((a, b) => a.index - b.index);
  return [1, 4, 6].map(k => { const r = rs[Math.floor((k + .5) / 8 * rs.length)], q = W.sampleRoad(r, r.len * .45); return [q.x, q.y, Math.atan2(q.ty, q.tx) + .15]; }); });
await go(13, [st[0][0], st[0][1], 17, st[0][2], -.12]); await both('street-day');
await go(23, [st[1][0], st[1][1], 17, st[1][2], -.12]); await both('street-night');
await go(19.2, [st[0][0], st[0][1], 25, st[0][2], -.9]); await both('street-down-dusk');
await go(22, [st[2][0], st[2][1], 45, st[2][2], -.35]); await both('chase-night');
await go(18.6, [-12000, 1500, 260, 2.2, -.06]); await both('metro-edge-dusk');
await go(13, [-30000, 3000, 1800, 0, -.12]);
await p.evaluate(() => __pm.loseContext()); await p.waitForTimeout(1500);
if (await p.evaluate(() => __pm.gfxLost)) { console.log('RENDERER DID NOT COME BACK'); process.exitCode = 1; }
await both('after-reset');
await b.close();
