// Solo frame-time harness (16.2) for a client served by serve-src.mjs:
//   TAG=name node dev-tools/perf.mjs [port=5199] [out.json] [scenario,scenario...]
// Runs frames (__pm.step 1/30, one per task so streaming and the far worker interleave as in play)
// along scripted paths through the Port Meridian metro, without preloading; records a CDP CPU
// profile per scenario (/tmp/prof-<TAG>-<scenario>.cpuprofile) and prints the worst frames with what
// ran in them, and self/inclusive time per function. Then: python3 dev-tools/frames.py <TAG> [<TAG2>]
// for per-frame CPU without GL calls (p50/p95/worst), the number to compare between builds.
// Headless Chrome renders with SwiftShader: GPU waits (drawImage/bufferSubData) are huge and not
// representative; compare CPU without them. Keep presentation on (default) when comparing builds:
// skipping it lets the emulated GPU compete with JS for the cores. Without a GPU the window is 480 by 270 since v22.11
// (PM_VIEW=1600x900 gives the old size, to compare with runs from before).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').catch(() => import('/opt/npm-tools/node_modules/playwright/index.mjs'));
import fs from 'node:fs';
const [port = 5199, outFile = '/tmp/perf.json', only] = process.argv.slice(2);
const SC = [
  // name, frames, path: start [x,y], heading, speed (units/frame), cam: 'player' | [z, pitch], hour
  { name: 'stand_downtown', frames: 200, from: [0, 0], a: 0, v: 0, cam: 'player', hour: 13 },
  { name: 'drive_metro', frames: 400, from: [-12000, 1500], a: 0, v: 9, cam: 'player', hour: 13 },
  { name: 'fly_low', frames: 400, from: [-30000, 3000], a: 0, v: 28, cam: [1800, -0.12], hour: 14 },
  { name: 'fly_high_night', frames: 400, from: [-20000, -30000], a: 1.2, v: 40, cam: [6000, -0.25], hour: 22.5 },
].filter(s => !only || only.split(',').includes(s.name));
// PM_GPU=1: a real GPU (see the launch below). Its work runs after step() returns, so PM_SYNC (on with PM_GPU)
// reads a pixel back each frame to time the frame finished; PM_SCALE: render scale (default .2, for SwiftShader).
const SCALE = +(process.env.PM_SCALE || .2), SYNC = process.env.PM_SYNC ? process.env.PM_SYNC === '1' : !!process.env.PM_GPU;
for (const s of SC) Object.assign(s, { scale: SCALE, sync: SYNC });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...(process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-webgl'] });
// (v22.11) without a GPU, a small window: at 1600 by 900 a two-core machine timed out even clicking PLAY. PM_VIEW=WxH overrides.
const [VW, VH] = (process.env.PM_VIEW || (process.env.PM_GPU ? '1600x900' : '480x270')).split('x').map(Number);
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
if (process.env.PM_REACH) await page.addInitScript(v => localStorage.setItem('pm.view.v25', JSON.stringify(v)), process.env.PM_REACH);   // (v25.12) normal or far: the view distance
await page.goto(`http://localhost:${port}/#seed=harbor-falcon-42`);
await page.waitForFunction(() => window.__pm && document.getElementById('startButton'), null, { timeout: 120000 });
await page.evaluate(() => document.getElementById('startButton').click());   // (v22.11) inside the page: Playwright's click timed out on two cores
console.log('renderer:', await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; }), 'scale', SCALE, SYNC ? 'sync' : 'no sync');
await page.waitForTimeout(1500);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
const out = {};
for (const s of SC) {
  // settle at the start: build what's around so each run measures moving, not the first load
  await page.evaluate(async s => {
    const pm = window.__pm, P = pm.me; pm.weather('clear'); pm.sim.clock = s.hour * 60;
    P.x = s.from[0]; P.y = s.from[1];
    if (s.cam !== 'player') pm.cam(s.from[0], s.from[1], s.cam[0], s.a, s.cam[1]); else pm.cam();
    pm.skipPresent = !!s.skip;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    pm.setScale(s.scale); for (let i = 0; i < 150; i++) { pm.step(1 / 30); await wait(0); }
    for (let k = 0; k < 300 && pm.farInfo && pm.farInfo.pending > 0; k++) await wait(100);
    // (v21.29) and the props meshes around the start, as the ground and buildings around it are built by then
    for (let i = 0; i < 1500 && pm.propGPU && pm.propGPU.pending > 0; i++) { pm.step(1 / 30); if (i % 10 === 0) await wait(0); }
    for (let i = 0; i < 20; i++) pm.step(1 / 30);
  }, s);
  await cdp.send('Profiler.start');
  const r = await page.evaluate(async s => {
    const pm = window.__pm, P = pm.me, sx = document.getElementById('game').getContext('2d'), times = [], gc0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    let x = s.from[0], y = s.from[1], a = s.a;
    for (let i = 0; i < s.frames; i++) {
      a += Math.sin(i / 70) * .004; x += Math.cos(a) * s.v; y += Math.sin(a) * s.v;
      P.x = x; P.y = y; P.a = a;
      if (s.cam !== 'player') pm.cam(x, y, s.cam[0], a, s.cam[1]);
      pm.setScale(s.scale); const t = performance.now(); pm.step(1 / 30); if (s.sync) sx.getImageData(0, 0, 1, 1); times.push(performance.now() - t);
      await new Promise(r => setTimeout(r, 0));   // let the far worker post; one frame per task
    }
    const so = [...times].sort((p, q) => p - q), q = f => so[Math.min(so.length - 1, Math.floor(so.length * f))];
    const pf = (pm.perf || []).slice(-s.frames), worst = [...pf].sort((p, q) => q.all - p.all).slice(0, 8).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 10) / 10])));
    const avgP = k => pf.length ? +(pf.reduce((t, r) => t + (r[k] || 0), 0) / pf.length).toFixed(2) : 0;
    return { parts: { stream: avgP('stream'), sim: avgP('sim'), ground: avgP('ground'), far: avgP('far'), objects: avgP('objects'), finish: avgP('finish') }, worst, p50: q(.5), p95: q(.95), max: so[so.length - 1], mean: times.reduce((p, q) => p + q, 0) / times.length, over33: times.filter(t => t > 33).length, tris: pm.tris, far: { ...pm.farInfo }, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0, times };
  }, s);
  const { profile } = await cdp.send('Profiler.stop');
  fs.writeFileSync(`/tmp/prof-${process.env.TAG||'x'}-${s.name}.cpuprofile`, JSON.stringify(profile));
  // self and inclusive time per function
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const dts = profile.timeDeltas, self = new Map(), incl = new Map(); let total = 0;
  const key = n => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url || '').split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  for (let i = 0; i < profile.samples.length; i++) {
    const dt = (dts[i + 1] ?? dts[i]) / 1000; let n = byId.get(profile.samples[i]); total += dt;
    if (n.callFrame.functionName === '(idle)' || n.callFrame.functionName === '(program)') continue;
    self.set(key(n), (self.get(key(n)) || 0) + dt);
    const seen = new Set();
    for (let id = n.id; id !== undefined; id = parent.get(id)) { const k = key(byId.get(id)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + dt); } }
  }
  // the worst single frames: samples between idle gaps, with what ran in them
  { const segs = []; let cur = null, tt = 0;
    for (let i = 0; i < profile.samples.length; i++) {
      const dt = (dts[i + 1] ?? dts[i]) / 1000, n = byId.get(profile.samples[i]), fn = n.callFrame.functionName; tt += dt;
      if (fn === '(idle)') { if (cur && cur.t > 0) segs.push(cur); cur = null; continue; }
      if (!cur) cur = { t: 0, f: new Map(), at: tt };
      cur.t += dt; const seen = new Set();
      for (let id = n.id; id !== undefined; id = parent.get(id)) { const k = byId.get(id).callFrame.functionName || '(anon)'; if (!seen.has(k)) { seen.add(k); cur.f.set(k, (cur.f.get(k) || 0) + dt); } }
    }
    if (cur) segs.push(cur);
    const skip = new Set(['(root)', '(anon)', 'step', 'frame', 'render', 'evaluate', '(program)']);
    for (const g of segs.sort((a, b) => b.t - a.t).slice(0, 6)) console.log(`  spike ${g.t.toFixed(0)} ms: ` + [...g.f].filter(([k]) => !skip.has(k)).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  }
  const top = (m, k) => [...m].sort((p, q) => q[1] - p[1]).slice(0, k).map(([f, t]) => `${(t / s.frames).toFixed(2).padStart(6)} ms/f  ${f}`);
  const { times, worst, parts, ...rest } = r;
  out[s.name] = { ...rest, parts, worst, times };
  console.log(`\n== ${s.name}: mean ${r.mean.toFixed(1)} p50 ${r.p50.toFixed(1)} p95 ${r.p95.toFixed(1)} max ${r.max.toFixed(0)} ms; >33ms ${r.over33}/${s.frames}; tris ${r.tris}; heap ${r.heapMB} MB; far ${JSON.stringify(r.far)}`);
  console.log('parts', JSON.stringify(r.parts)); for (const w of r.worst) console.log('  worst', JSON.stringify(w));
  console.log('-- self'); console.log(top(self, 22).join('\n'));
  console.log('-- inclusive'); console.log(top(incl, 30).join('\n'));
}
fs.writeFileSync(outFile, JSON.stringify(out));
await browser.close();
