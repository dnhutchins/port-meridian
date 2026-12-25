// The record of the page (v23.2, docs/CARTRIDGE-DESIGN.md): the whole story played in the real client by its own keys, and
// everything the page shows written down: the HUD's words, conversations, the journal and the map at every mission, the
// camera, the sounds, and a picture of each new situation. Two builds that show the same write the same file.
//   node dev-tools/serve-src.mjs <root> 5342 &
//   PM_GPU=1 node dev-tools/page-record.mjs <outDir> 5342 [seed] [1|2]
//   cmp a/page-1.txt b/page-1.txt;  python3 dev-tools/shots-diff.py a b
// 1 is chapter 1 and 2 the rest, as in story-record.mjs; run them side by side (one to three minutes each).
import fs from 'node:fs';
import { where } from './where.mjs';
const ROOT = new URL('..', import.meta.url).pathname;
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const [out, port = '5342', SEED = 'harbor-falcon-42', half = '1'] = process.argv.slice(2);
if (!out) { console.error('usage: page-record.mjs <outDir> [port] [seed] [1|2]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: process.env.PM_GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
let bad = 0; page.on('pageerror', e => { bad++; console.log('PAGEERROR ' + e.message); });
await page.route('**/src/game.js', async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace('window.__pm = {', 'window.__pm = { __sfx: sfx,') }); });
await page.route('**/__play.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(new URL('./story-play.mjs', import.meta.url), 'utf8') }));
await page.addInitScript(() => {   // nothing in the page may depend on the real time or on chance
  let s = 4711; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.__reseed = () => { s = 4711; };
  window.__now = 1e6; performance.now = () => window.__now; Date.now = () => 1.7e12 + window.__now; window.requestAnimationFrame = () => 0;   // the title doesn't run by itself
});
const url = `http://127.0.0.1:${port}/#seed=${SEED}`;
await page.exposeFunction('__where', name => '/' + where(ROOT, name));   // (this tree's: a tree from before v23.3 has its own copy of this script)
await page.goto(url); await page.waitForFunction(() => window.__pm && __pm.sim && __pm.peopleModels !== undefined, null, { timeout: 90000, polling: 200 });
const title = () => page.evaluate(() => 'TITLE ' + document.getElementById('startOverlay').innerText.replace(/\s+/g, ' '));
const lines = [await title()];
if (half === '2') {   // from a save made by completing chapter 1's missions
  await page.evaluate(async SEED => {
    const { createCampaign, completeMission } = await import(await __where('campaign')), c = createCampaign(SEED); while (c.mission !== 'exchange') completeMission(c, c.mission);
    c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'raid-won', 'plant-won', 'civic-won'); localStorage.setItem('pm.campaign.v21.' + SEED, JSON.stringify(c)); window.__keep = JSON.stringify(c);
  }, SEED);
  await page.goto('about:blank'); await page.goto(url); await page.waitForFunction(() => window.__pm && __pm.sim, null, { timeout: 90000, polling: 200 }); lines.push(await title());
}
await page.waitForTimeout(2500);   // the models
const r = await page.evaluate(async ([SEED, HALF]) => {
  const at = async f => import(await __where(f)), W = await at('world'), Pl = await at('places'), { MISSIONS, createCampaign, completeMission } = await at('campaign');
  const mods = { W, Pl, MISSIONS, createCampaign, completeMission, L: await at('lessons'), S: await at('systems'), U: await at('underlay'), C: await at('combat'), R: await at('relay-puzzle'), K: await at('control').catch(() => null), Q: await at('records').catch(() => null) }, { playStory } = await import('/__play.js');
  const pm = __pm, $ = id => document.getElementById(id), out = [], shots = [], last = {}, DT = 1 / 30, ID = 'local'; let n = 0, frames = 0;
  const timers = []; let tid = 0; window.setTimeout = (f, ms = 0) => { timers.push({ id: ++tid, f, at: __now + ms }); return tid; }; window.clearTimeout = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
  const pass = () => { __now += DT * 1000; for (let i = 0; i < timers.length;) if (timers[i].at <= __now) timers.splice(i, 1)[0].f(); else i++; };
  $('startButton').click(); pm.setScale(1); pm.step(DT); __reseed();
  const heard = []; for (const k of Object.keys(pm.__sfx)) if (typeof pm.__sfx[k] === 'function' && !['traffic', 'engine', 'weather', 'squeal', 'init', 'resume', 'rotor', 'warpNear'].includes(k)) { const f = pm.__sfx[k]; pm.__sfx[k] = (...a) => { heard.push(k); return f(...a); }; }
  const key = code => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code, key: { Space: ' ', Escape: 'Escape' }[code] || code.replace(/^Key|^Digit/, '').toLowerCase(), bubbles: true })); };
  const TEXT = ['objective', 'vehName', 'vehSub', 'townName', 'districtName', 'gridLabel', 'gridLease', 'clock', 'cash', 'toast', 'bigText', 'speedReadout', 'dlgName', 'dlgTag', 'dlgGlyph', 'dlgText', 'dlgFoot', 'dlgChoices', 'cbRound', 'cbOrder', 'cbTools', 'cbHint', 'cbHpT', 'cbChargeT', 'cbAp', 'gpsName', 'consoleSub', 'consoleFeed'];
  const SEEN = {}, put = (k, v) => { if (SEEN[k] !== v) { SEEN[k] = v; out.push(`${n} ${k} ${v}`); } }, r1 = v => Math.round(v * 10);
  const situations = new Set();
  function look(force) {
    pm.step(DT); pass(); frames++; n++; const st = pm.status, C = st.campaign;
    for (const id of TEXT) put(id, $(id).innerHTML);
    put('class', [document.body.className, ...['gridChip', 'gridLease', 'dialog', 'consoleOverlay', 'combatHUD', 'toast', 'bigText', 'dlgText', 'actMenu', 'bigMap'].map(i => i + ':' + $(i).className), $('gridChip').dataset.level, $('mPower').dataset.level, $('dialog').dataset.who].join('|'));
    const c = pm.camera; put('camera', [c.x, c.y, c.z].map(r1).join()); put('light', [Math.round(pm.gridK * 1000), pm.waveU ? pm.waveU.map(r1).join() : '-', pm.scenePed ? [pm.scenePed.who, r1(pm.scenePed.x), r1(pm.scenePed.y), Math.round(pm.scenePed.a * 100)].join() : '-'].join(' '));
    if (heard.length) out.push(`${n} heard ${heard.splice(0).join(' ')}`);
    const kind = [C.mission, st.scene ? 'talk' : st.combat ? 'fight' : st.under ? 'under' : pm.me.inside ? 'in' + pm.me.inside.id : document.body.classList.contains('skyview') ? 'sky' : C.wave ? 'wave' : st.breach ? 'gate' : 'out'].join('-');
    if (force || !situations.has(kind)) { situations.add(kind); for (let i = 0; i < 2; i++) { pm.step(DT); pass(); n++; } shots.push([`${HALF}-${String(shots.length).padStart(3, '0')}-${kind}`, $('game').toDataURL('image/png').split(',')[1]]); }
  }
  function pages() {   // the journal and the map as they stand
    if (pm.consoleUI) key('Escape'); if (pm.status.scene || pm.status.combat) return;
    key('KeyJ'); look(); out.push(`${n} journal ${$('actMenuBody').innerHTML}`); key('Escape');
    key('KeyN'); look(); out.push(`${n} map ${$('bmCats').innerHTML} ${$('bmList').innerHTML}`); key('KeyN'); look();
  }
  const mark = name => { out.push(`${n} == ${name}`); if (name !== 'STOPPED') pages(); };
  let q = 1e6, wait = 0; const emit = m => { last[m.t] = m; }; void emit;
  let why = null, took = 0; const hit = pm.sim.interact; pm.sim.interact = id => { took++; return hit(id); };
  try {
    playStory({
      mods, last, mark, snap() {}, open: () => ({ sim: pm.sim, P: pm.me }),
      tick(cmd) { if (cmd) pm.sim.queueCmds(ID, [{ q: ++q, dt: DT, ...cmd }]); if (++wait % 15 === 0) look(); else { pm.sim.tick(DT); pass(); n++; } },
      call(name, a) {
        let v; if (name === 'interact') look(); const st = pm.sim.statusFor(ID);
        if (name === 'interact') { if (pm.consoleUI) key('Escape'); if (st.station || document.body.querySelector('#actMenu:not(.hidden)')) v = pm.sim.interact(ID); else { const k = took; key('KeyE'); if (took === k) { out.push(`${n} E went to ${pm.menuOpen || ''} ${pm.paused ? 'the pause' : ''} ${document.activeElement?.id || ''} ${pm.status.scene ? 'a conversation' : ''} ${pm.status.combat ? 'a fight' : ''} alt ${pm.me.alt}`); v = pm.sim.interact(ID); } } }
        else if (name === 'sceneChoose' && st.scene) { look(); key('KeyE'); look(); key(st.scene.choices ? 'Digit' + (a[0] + 1) : 'Space'); }
        else { if (name === 'combatAct' && a[0].k === 'end') { key('ArrowLeft'); key('Digit2'); look(); key('Digit1'); } v = pm.sim[name](ID, ...a); }
        look(); return v;
      },
      stop(t) { throw new Error(t); }
    }, SEED, HALF);
  } catch (e) { why = e.message + '\n' + e.stack; }
  return { out, shots, why, frames, n };
}, [SEED, +half]);
lines.push(...r.out); fs.writeFileSync(`${out}/page-${half}.txt`, lines.join('\n') + '\n');
for (const [name, b64] of r.shots) fs.writeFileSync(`${out}/${name}.png`, Buffer.from(b64, 'base64'));
console.log(`${SEED} ${half}: ${lines.length} lines, ${r.frames} frames of ${r.n} ticks, ${r.shots.length} pictures${r.why ? '\nSTOPPED ' + r.why : ''}`);
await browser.close(); process.exit(bad || r.why ? 1 : 0);
