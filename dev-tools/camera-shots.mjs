// 56 fixed-camera shots for comparing two builds: node dev-tools/camera-shots.mjs <outDir> [port=5199]
// Street level (eye, looking down, chase) at 8 places by day and night, then the air, weather and a room.
// Same seed, seeded Math.random, locked render scale, HUD hidden, cars near the camera moved away: two
// runs of one build match to within about 0.05% of pixels (but x-fog, which can differ by 0.15% from itself: take it again). Serve each build with serve-src.mjs (old ones from a
// `git worktree`), shoot both, then: python3 dev-tools/shots-diff.py <outA> <outB>
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [out, port = 5199] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => { process.exitCode = 1; console.log(port, 'PAGEERROR', e.message); });
await p.addInitScript(() => { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
if (process.env.PM_REACH) await p.addInitScript(v => localStorage.setItem('pm.view.v25', JSON.stringify(v)), process.env.PM_REACH);   // (v25.12) normal or far: the view distance
await p.goto(`http://localhost:${port}/#seed=harbor-falcon-42${process.env.GAME ? '&game=' + process.env.GAME : ''}`);   // GAME=free-roam: another game, with its look
await p.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await p.click('#startButton'); await p.waitForTimeout(1500);
await p.addStyleTag({ content: '.ui>*{display:none!important}' });
// (v21.28) wait for the people's files where the build has them; PM_SET='{"peopleModels":false}' sets __pm switches first
await p.waitForFunction(() => !__pm.people || __pm.people.files.length >= 3, null, { timeout: 60000 }).catch(() => console.log(port, 'people files not loaded'));
if (process.env.PM_SET) await p.evaluate(s => Object.assign(__pm, JSON.parse(s)), process.env.PM_SET);
const cams = await p.evaluate(() => {
  const pm = __pm, W = pm.W; pm.step(1 / 30); pm.scaleLock = true; pm.setScale(1); pm.weather('clear');
  // Let the ground meshes (v21.4), buildings and trees (v21.6), litter and weather settle, at a tiny render scale so it doesn't take forever.
  // Every build gets at least the same 90 frames, or what appears a little at a time would differ between them.
  pm.settle = () => { pm.setScale(.1); for (let i = 0; i < 3000 && (i < 90 || (pm.ground && pm.ground.pending) || (pm.bldGPU && pm.bldGPU.pending) || (pm.treeGPU && pm.treeGPU.pending) || (pm.propGPU && pm.propGPU.pending) || pm.litterTodo); i++) pm.step(1e-6); pm.setScale(1); pm.step(1e-6); pm.step(1e-6); };
  W.ensureAround([{ x: 0, y: 0 }], 9000);
  if (pm.sim.campaign) for (const f in pm.sim.campaign.grid.feeders) pm.sim.campaign.grid.feeders[f] = 'live';
  const rs = W.unitOf('S:0:0').roads.filter(r => r.len > 900 && !r.ring).sort((a, b) => a.index - b.index), o = [];
  for (let k = 0; k < 8; k++) { const r = rs[Math.floor((k + .5) / 8 * rs.length)], q = W.sampleRoad(r, r.len * .45), a = Math.atan2(q.ty, q.tx), g = W.terrainHeight(q.x, q.y);
    for (const [n, h, pitch] of [['eye', 17, -.12], ['down', 25, -.9], ['chase', 45, -.35]]) o.push({ n: `${k}-${n}`, c: [q.x, q.y, g + h, a + .15, pitch] }); }
  return o;
});
for (const hour of [13, 23]) for (const { n, c } of cams) {
  const t = await p.evaluate(async ([c, hour]) => { const pm = __pm; pm.sim.clock = hour * 60; pm.cam(...c); for (const v of pm.vehicles) if (Math.hypot(v.x - c[0], v.y - c[1]) < 250) v.x += 5000; for (let i = 0; i < 4; i++) pm.step(i < 1 ? 1 / 30 : 1e-4); pm.settle(); return pm.tris; }, [c, hour]);
  await p.screenshot({ path: `${out}/${hour}-${n}.png` });
}
// from the air, weather, then a room
const more = [['air-day', 13, 'clear', [-12000, 2500, 3800, 3.14159, -.1]], ['air-night', 23, 'clear', [9000, -6000, 2500, 2.55, -.13]], ['roof-night', 22, 'clear', [-474, 2132, 450, 1.5708, -.38]], ['rain', 16, 'rain', [-474, 2900, null, .5, -.1]], ['fog', 13, 'fog', [-474, 2900, null, 2, -.1]], ['steep', 13, 'clear', [-474, 3032, 600, .7, -1.45]], ['up', 13, 'clear', [-474, 3032, null, .7, .7]]];
for (const [n, hour, wx, c] of more) {
  await p.evaluate(async ([hour, wx, c]) => { const pm = __pm; pm.weather(wx); pm.sim.clock = hour * 60; pm.W.ensureAround([{ x: c[0], y: c[1] }], 9000); pm.cam(c[0], c[1], c[2] ?? undefined, c[3], c[4]); for (let i = 0; i < 4; i++) pm.step(1 / 30); for (let k = 0; k < 400 && pm.farInfo.pending > 0; k++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 2000)); pm.step(1e-4); pm.step(1e-4); pm.settle(); }, [hour, wx, c]);
  await p.screenshot({ path: `${out}/x-${n}.png` });
}
if (!process.env.GAME) {   // the room is the story's
console.log(port, 'inside:', await p.evaluate(() => { const pm = __pm, d = pm.W.doorPost((pm.places || pm.W).relaySite()); pm.cam(); pm.weather('clear'); Object.assign(pm.me, { x: d.x, y: d.y, vx: 0, vy: 0, z: undefined }); pm.sim.tick(1 / 30); pm.sim.interact('local'); for (let i = 0; i < 60; i++) pm.sim.tick(1 / 30); for (let i = 0; i < 30; i++) pm.step(1 / 30); return !!pm.me.inside; }));
await p.screenshot({ path: `${out}/x-inside.png` });
}
await b.close(); console.log(port, 'done');
