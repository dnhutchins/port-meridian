// The browser smoke test (v22.11, docs/MAINTENANCE-PLAN.md "A browser test in CI"): the BUILT client, served from
// apps/client/dist, booted in headless Chrome and played a little. Unlike the client tests (which read game.js as
// text) this fails when the game doesn't start.
// (v23.3) And last, the other cartridge: free roam starts from its link, walks, and has nothing of the story.
//   npm run build && npm run smoke
// CI runs it with Playwright's own Chromium (`npx playwright install --with-deps chromium`); set CHROME to use another
// (here: CHROME=/usr/bin/google-chrome). No GPU needed: SwiftShader draws a small window at a tenth of its size.
// It checks: the page boots with no page error; PLAY starts; walking moves you; a mission (the relay, dark-city)
// completes through the sim and shows in the journal; leaving and opening / offers CONTINUE on that mission; and
// every lesson panel opens and draws. Exits 1 on any failure.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { relayPuzzleSolution } from '../../../cartridges/blackout/relay-puzzle.js';
import { MISSIONS } from '../../../cartridges/blackout/campaign.js';
const { chromium } = await import('playwright');

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('No build: run `npm run build` first.'); process.exit(2); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.map': 'application/json' };
// a plain static server over dist (what nginx does in the image): unknown paths fall back to index.html
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(DIST, p);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = p.startsWith('/assets/') || p.startsWith('/models/') ? null : path.join(DIST, 'index.html');
  if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-smoke-'));
const launch = () => chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROME || undefined, viewport: { width: 480, height: 270 },
  args: process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
let fails = 0, pageErrors = 0;
const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' · ' + extra : '')); };
async function open(ctx, hash = '') {
  const page = ctx.pages()[0] || await ctx.newPage();
  if (process.env.PM_REACH) await page.addInitScript(v => { try { localStorage.setItem('pm.view.v25', JSON.stringify(v)); } catch { /* about:blank */ } }, process.env.PM_REACH);   // (v25.14) normal or far: the view distance
  page.on('pageerror', e => { pageErrors++; console.log('PAGEERROR ' + e.message); });
  await page.goto(URL0 + hash);
  await page.waitForFunction(() => window.__pm && window.__pm.sim && document.getElementById('startButton'), null, { timeout: 180000 });
  await page.evaluate(() => __pm.setScale(.1));
  return page;
}
// (v24.10) without a GPU Chrome owes the page frames it hasn't drawn yet, and leaving waits for them: as long as opening may take
async function leave(page) { const t = Date.now(); await page.goto('about:blank', { timeout: 180000 }); const s = Math.round((Date.now() - t) / 1000); if (s > 10) console.log(`     (leaving the page took ${s} s)`); }
const ev = (page, f, a) => page.evaluate(f, a);
const steps = (page, n) => ev(page, n => { for (let i = 0; i < n; i++) __pm.step(1 / 30); }, n);
const click = (page, id) => ev(page, id => document.getElementById(id).click(), id);   // inside the page: Playwright's own click times out on a slow machine

try {
  // 1. boot, PLAY
  let ctx = await launch(), page = await open(ctx, '#seed=smoke-test-city');
  ok('the page boots with no page error', pageErrors === 0);
  await click(page, 'startButton'); await steps(page, 10);
  ok('PLAY starts the game', await ev(page, () => document.getElementById('startOverlay').classList.contains('hidden') && !!__pm.status.campaign));

  // 2. walking moves you
  await ev(page, () => __pm.setLook(__pm.me.a + Math.PI)); await steps(page, 2);   // you start facing your car: turn away from it
  const p0 = await ev(page, () => ({ x: __pm.me.x, y: __pm.me.y }));
  await page.keyboard.down('KeyW'); await steps(page, 90); await page.keyboard.up('KeyW');
  const p1 = await ev(page, () => ({ x: __pm.me.x, y: __pm.me.y }));
  ok('walking moves the player', Math.hypot(p1.x - p0.x, p1.y - p0.y) > 10, `${Math.hypot(p1.x - p0.x, p1.y - p0.y).toFixed(1)} units`);

  // 3. the first mission through the sim: into the marked office, to the relay cabinet, the circuit closed
  const T = await ev(page, () => { const C = __pm.status.campaign; return { mission: C.mission, seed: __pm.W.worldSeed(), id: C.target.buildingId, x: C.target.x, y: C.target.y }; });
  ok('the story starts at DARK CITY', T.mission === 'dark-city', T.mission);
  await ev(page, T => { const b = __pm.W.buildingById(T.id, T.x, T.y), d = __pm.W.doorPost(b), P = __pm.me; P.x = d.x; P.y = d.y; P.a = d.a + Math.PI; P.vx = P.vy = 0; }, T);
  await steps(page, 3); await page.keyboard.press('KeyE'); await steps(page, 4);
  const inside = await ev(page, id => !!(__pm.me.inside && __pm.me.inside.id === id), T.id);
  ok('in through the office door', inside);
  await ev(page, () => { const c = __pm.me.inside.I.utilityCloset.interaction, P = __pm.me; P.ix = c.x; P.iy = c.y + 6; P.ia = -Math.PI / 2; }); await steps(page, 6);
  await page.keyboard.press('KeyE'); await steps(page, 3);
  ok('E at the cabinet opens the relay panel', await ev(page, () => __pm.consoleUI && __pm.consoleUI.id === 'relay'));
  await ev(page, rot => __pm.sendAction({ t: 'console', id: 'relay', rot }), relayPuzzleSolution(T.seed, T.id)); await steps(page, 6);
  const after = await ev(page, () => ({ done: __pm.sim.campaign.done.slice(), mission: __pm.sim.campaign.mission }));
  ok('the circuit closes: DARK CITY done', after.done.includes('dark-city'), JSON.stringify(after));
  if (await ev(page, () => !!__pm.consoleUI)) { await click(page, 'consoleClose'); await steps(page, 2); }   // (a solved panel closes itself)
  await page.keyboard.press('KeyJ'); await steps(page, 2);
  const journal = await ev(page, () => document.getElementById('actMenuBody').textContent);
  ok('the journal shows the next mission', journal.includes(MISSIONS[after.mission].title), MISSIONS[after.mission].title);
  await page.keyboard.press('Escape'); await steps(page, 2);

  // 4. every lesson panel opens and draws (opened the sim's way, for the current campaign's seed)
  for (const id of ['continuity', 'resistance', 'load', 'induction', 'short', 'splice', 'budget', 'far-splice', 'address', 'route', 'service', 'handshake', 'key', 'root', 'interlock', 'feedback', 'rundown', 'relay']) {
    if (id === 'relay') await ev(page, () => { __pm.sim.campaign.done.splice(__pm.sim.campaign.done.indexOf('dark-city'), 1); });   // the relay offers itself only before it is fixed
    await ev(page, id => __pm.sim.openConsole('local', id), id); await steps(page, 3);
    const r = await ev(page, () => {
      const C = __pm.consoleUI, cv = document.getElementById('consoleCanvas'), g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, cv.height).data;
      let lit = 0; for (let i = 0; i < d.length; i += 4 * 7) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
      return { id: C && C.id, shown: !document.getElementById('consoleOverlay').classList.contains('hidden'), lit, head: document.querySelector('#consoleOverlay .consolehead b').textContent };
    });
    ok(`panel ${id} opens and draws`, r.id === id && r.shown && r.lit > 200, `${r.head} · ${r.lit} lit samples`);
    await click(page, 'consoleClose'); await steps(page, 1);
  }
  await ev(page, () => { if (!__pm.sim.campaign.done.includes('dark-city')) __pm.sim.campaign.done.unshift('dark-city'); __pm.sim.saveCampaign(); });

  // 5. leave, open / : CONTINUE on that mission
  await leave(page); await ctx.close();   // leaving fires pagehide (closing the context alone doesn't)
  ctx = await launch(); page = await open(ctx, '');
  const title = await ev(page, () => ({ seed: __pm.W.worldSeed(), main: document.getElementById('startButton').innerText.replace(/\s+/g, ' ') }));
  ok('opening / again offers CONTINUE on that mission', title.seed === T.seed && /^CONTINUE/.test(title.main) && title.main.includes(MISSIONS[after.mission].title), JSON.stringify(title));
  await click(page, 'startButton'); await steps(page, 5);
  ok('CONTINUE plays on from there', await ev(page, () => __pm.sim.campaign.mission) === after.mission);

  // 6. (v23.3) the other cartridge, from its link: no story in it, and it doesn't touch the story's save
  await leave(page); page = await open(ctx, '#seed=smoke-test-city&game=free-roam');
  await click(page, 'startButton'); await steps(page, 10);
  const free = await ev(page, () => ({ story: !!__pm.status.campaign || !!document.getElementById('gridChip') || !!document.getElementById('dialog'), games: [...document.querySelectorAll('.gamepick')].map(b => b.textContent), on: document.querySelector('.gamepick.on').textContent, cash: __pm.me.cash, saved: !!localStorage.getItem('pm.campaign.v21.smoke-test-city') }));
  ok('free roam starts, with no story in it', !free.story && /FREE ROAM/i.test(free.on) && free.games.length > 1 && free.cash > 0 && free.saved, JSON.stringify(free));
  await ev(page, () => __pm.setLook(__pm.me.a + Math.PI)); await steps(page, 2); const f0 = await ev(page, () => ({ x: __pm.me.x, y: __pm.me.y }));
  await page.keyboard.down('KeyW'); await steps(page, 60); await page.keyboard.up('KeyW'); const f1 = await ev(page, () => ({ x: __pm.me.x, y: __pm.me.y }));
  ok('and you can walk in it', Math.hypot(f1.x - f0.x, f1.y - f0.y) > 10);
  // 7. (v24.1) Cops & Robbers: it starts, stars show when something is reported, and a police car is drawn without a fault
  await leave(page); page = await open(ctx, '#seed=smoke-test-city&game=cops-n-robbers');
  await click(page, 'startButton'); await steps(page, 10);
  ok('Cops & Robbers starts, with no stars', await ev(page, () => /COPS/.test(document.getElementById('objective').textContent) && !document.querySelector('.stars.show') && __pm.status.cash > 0));
  await ev(page, () => { const P = __pm.sim.players.values().next().value; __pm.sim.police.report(P, 130, 'Smoke', { alarm: true }); });
  let law = 0; for (let i = 0; i < 12 && !law; i++) { await steps(page, 15); law = await ev(page, () => __pm.W.vehicles.filter(v => v.bar === 'on').length); }
  ok('a crime brings stars and police', law > 0 && await ev(page, () => document.querySelectorAll('.stars.show').length === 1 && __pm.status.police.level === 3), String(law));
  await ev(page, () => { const P = __pm.sim.players.values().next().value; __pm.sim.police.report(P, 200, 'Smoke', { alarm: true }); }); await steps(page, 15);
  ok('five stars bring the helicopter, and its searchlight is drawn', await ev(page, () => { const v = __pm.sim.police.air.v; if (!v) return false; const P = __pm.sim.players.values().next().value; Object.assign(v.spot, { x: P.x + 60, y: P.y }); __pm.step(1 / 30); return __pm.W.vehicles.includes(v) && __pm.status.police.level === 5; }));
  // 8. (v24.6) a job from the journal: a race, from its flag
  await ev(page, () => { const P = __pm.sim.players.values().next().value, W = __pm.W, R = W.RACES[0], v = W.vehicles.find(q => q.dormant && q.type === 'compact' && !q.sale); __pm.sim.police.forget(P); P.vehicle = v; v.driver = P.id; v.occupied = true; Object.assign(v, { x: R.x, y: R.y, a: R.a, z: undefined, speed: 0, vx: 0, vy: 0 }); P.x = v.x; P.y = v.y; }); await steps(page, 6);
  await page.keyboard.press('KeyJ'); await steps(page, 2); await ev(page, () => [...document.querySelectorAll('#actMenuBody .menuitem')].find(e => e.dataset.k === 'R').click()); await steps(page, 100);
  ok('a race starts from the journal at its flag', await ev(page, () => __pm.status.job?.kind === 'race' && __pm.status.job.phase === 'run' && document.getElementById('actMenu').classList.contains('hidden') && document.getElementById('objective').textContent.includes('1/')), await ev(page, () => document.getElementById('objective').textContent));
  ok('no page errors anywhere', pageErrors === 0, String(pageErrors));
  await ctx.close();
} catch (e) {
  fails++; console.log('FAIL the run stopped: ' + (e && e.stack || e));
} finally {
  server.close(); fs.rmSync(PROFILE, { recursive: true, force: true });
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
