// The screens over the world, toured and shot (v22.12): the HUD, the big map, the GPS, the journal, the lesson and fight
// sites by day and night, two fights, and a phone's layout. To check that moving their code changes nothing: serve each
// build with serve-src.mjs, run this on both, then
//   python3 dev-tools/shots-diff.py <outA> <outB>     (the pictures)
//   diff <outA>/dom.json <outB>/dom.json              (the page's markup at every stop)
//   node dev-tools/ui-shots.mjs <outDir> [port=5199]  (PM_GPU=1 with a GPU; three pages side by side)
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import('playwright');
const [out, port = 5199] = process.argv.slice(2); if (!out) { console.error('usage: ui-shots.mjs <outDir> [port]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const dom = {};
async function open(name, opts) {
  const p = await b.newPage(opts); let n = 0;
  p.on('pageerror', e => { console.log(name, 'PAGEERROR', e.message); process.exit(1); });
  await p.addInitScript(() => { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
  await p.goto(`http://127.0.0.1:${port}/#seed=harbor-falcon-42`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.__pm && __pm.sim && (!__pm.people || __pm.people.files.length >= 3), null, { timeout: 60000 });
  await p.evaluate(() => {
    const pm = __pm; document.getElementById('startButton').click(); pm.step(1 / 30); window.requestAnimationFrame = () => 0;
    pm.scaleLock = true; pm.weather('clear'); pm.far = false; let clock = performance.now(); performance.now = () => clock;
    window.__run = n => { for (let i = 0; i < n; i++) { clock += 1000 / 30; pm.step(1 / 30); } };
    window.__settle = () => { pm.setScale(.1); for (let i = 0; i < 240 && (i < 20 || pm.ground.pending || pm.bldGPU.pending || pm.treeGPU.pending || pm.propGPU.pending); i++) pm.step(1e-4); pm.setScale(.5); };
    window.__key = code => { for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true })); };
    const st = document.createElement('style'); st.textContent = '*{transition:none!important;animation:none!important}'; document.head.appendChild(st);
  });
  const ev = (f, a) => p.evaluate(f, a);
  const shot = async what => { const k = `${name}-${String(++n).padStart(2, '0')}-${what}`; await p.screenshot({ path: path.join(out, k + '.png') }); dom[k] = await ev(() => ({ body: document.body.className, ui: document.body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '') })); };
  const keys = async (...ks) => { for (const k of ks) await ev(k => { __key(k); __run(2); }, k); };
  // stand at a site with the story at `mission`
  const at = (key, mission, hour, spot) => ev(([key, mission, hour, spot]) => {
    const pm = __pm, S = pm.lessons, R = key === 'substation' ? S.substation : S[key], C = pm.sim.campaign, me = pm.me, q = spot === 'door' ? R.door : { x: R.cx - 260, y: R.cy - 260 };
    if (mission) { C.mission = mission; for (const d of ['dark-city', 'induction-done']) if (!C.done.includes(d)) C.done.push(d); if (!C.flags.includes('powered')) C.flags.push('powered'); C.kit = { tools: ['arc', 'baton', 'pulse', 'coil'], charge: 100 }; }
    pm.sim.clock = hour * 60; Object.assign(me, { x: q.x, y: q.y, vx: 0, vy: 0, z: undefined, vehicle: null, inside: null });
    for (const v of pm.vehicles) if (Math.hypot(v.x - R.cx, v.y - R.cy) < 600) v.x += 5000;
    pm.setLook(Math.atan2(R.cy - q.y, R.cx - q.x)); __run(3); pm.setLook(Math.atan2(R.cy - me.y, R.cx - me.x)); __run(6);
    if (spot === 'air') pm.cam(R.cx - 170, R.cy - 170, pm.W.groundZ(R.cx, R.cy) + 150, Math.PI / 4, -.55); else pm.cam();
    __settle(); __run(1);
  }, [key, mission, hour, spot]);
  const fight = async (key, mission, tour) => {
    await at(key, mission, 23, 'door');
    if (!(await ev(() => { __pm.sim.interact('local'); __run(3); return !!__pm.cb; }))) { console.log(name, key, 'NO FIGHT'); process.exitCode = 1; return; }
    await ev(() => { __run(45); __settle(); __run(1); }); await shot(key + '-fight'); await tour();
    await ev(() => { __run(200); __settle(); __run(1); }); await shot(key + '-later');
  };
  return { p, ev, shot, keys, at, fight };
}
async function desktop() {
  const { ev, shot, keys, p } = await open('desk', { viewport: { width: 800, height: 450 } });
  await ev(() => { __settle(); __run(1); }); await shot('hud');
  await keys('KeyJ'); await shot('journal'); await keys('Digit2'); await shot('quick'); await keys('Escape', 'Digit1'); await shot('garage'); await keys('Escape', 'Escape');
  await keys('KeyN'); await ev(() => __run(3)); await shot('map');
  await p.mouse.move(400, 225); await p.mouse.wheel(0, -900); await ev(() => __run(3)); await p.mouse.click(360, 210); await ev(() => __run(3)); await shot('map-near'); await keys('KeyN');
  await keys('KeyQ'); await ev(() => { __run(30); __settle(); __run(1); }); await shot('pin');
  await keys('KeyE'); await ev(() => { __run(60); __settle(); __run(1); }); await shot('car'); await keys('KeyE'); await ev(() => __run(40));
}
async function sites() {
  const { ev, shot, at, keys, fight } = await open('sites', { viewport: { width: 800, height: 450 } });
  for (const [k, m] of [['substation', null], ['raid', 'load-raid'], ['plant', 'induction-raid'], ['civic', 'short-fence']]) { await at(k, m, 13, 'air'); await shot(k + '-day'); await ev(() => { __pm.sim.clock = 23 * 60; __run(4); }); await shot(k + '-night'); }
  await fight('raid', 'load-raid', async () => {
    await keys('ArrowUp', 'ArrowUp', 'ArrowRight', 'Digit2', 'KeyQ'); await ev(() => __run(20)); await shot('raid-cursor');
    await keys('KeyE', 'Enter'); await ev(() => __run(12)); await shot('raid-act');
  });
}
async function phone() {
  const { ev, shot, keys, fight, p } = await open('phone', { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true });
  await ev(() => { __settle(); __run(1); }); await shot('hud');
  await p.touchscreen.tap(400, 100); await ev(() => __run(2)); await ev(() => document.querySelector('#dActs [data-k="map"]') && document.querySelector('#dActs [data-k="map"]').click()); await ev(() => __run(3)); await shot('map');
  await p.touchscreen.tap(300, 180); await ev(() => __run(2)); await shot('map-tap'); await keys('Escape');
  await ev(() => { const h = document.getElementById('drawerHandle'), t = k => h.dispatchEvent(Object.assign(new Event(k, { bubbles: true, cancelable: true }), { changedTouches: [{ identifier: 1, clientX: 5, clientY: 100 }], touches: [] })); t('touchstart'); t('touchend'); __run(2); }); await shot('drawer');
  await ev(() => { document.getElementById('drawerVeil').click(); __run(2); });
  await fight('plant', 'induction-raid', async () => { await ev(() => { const B = document.querySelectorAll('#tbtns [data-cbact]'); __pm.cb.act(B[0].dataset.cbact); __run(3); }); await shot('plant-buttons'); await keys('Digit4', 'ArrowUp', 'Enter'); await shot('plant-coil'); });
}
await Promise.all([desktop(), sites(), phone()]);
fs.writeFileSync(path.join(out, 'dom.json'), JSON.stringify(Object.fromEntries(Object.entries(dom).sort()), null, 1)); await b.close(); console.log(Object.keys(dom).length, 'stops');
