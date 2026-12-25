// The record of the story (v23.0, docs/CARTRIDGE-DESIGN.md section 6): node dev-tools/story-record.mjs <projectRoot> [seed] [1|2] [--log file]
// Plays the whole campaign through the sim's own calls (every mission, wrong answers first, fights lost, fled and won,
// a lease that runs out, a drive, a tow, a garage, trains) and hashes everything that comes out: each message,
// each save, each tick's status, the player, every vehicle and pedestrian, and how many random numbers were drawn.
// Two builds that play the same print the same lines; the first line that differs names the mission where they part.
// --log writes every recorded line to a file, so `cmp` or `diff` finds the exact tick.
// The story is two halves of about a minute: 1 is chapter 1, 2 is the rest (from a save made by completing
// chapter 1's missions). Run them side by side.
import { openSync, writeSync, closeSync } from 'node:fs';
import { resolve } from 'node:path';
import { where, storySim } from './where.mjs';
import { playStory } from './story-play.mjs';
const args = process.argv.slice(2), li = args.indexOf('--log'), logFile = li >= 0 ? args.splice(li, 2)[1] : null;
const root = resolve(args[0] || '.'), SEED = args[1] || 'harbor-falcon-42', HALF = args[2] === '2' ? 2 : 1, at = f => import(`${root}/${where(root, f)}`);
const W = await at('world'), Pl = await at('places'), { createSim } = await import(`${root}/${storySim(root)}`), { MISSIONS, createCampaign, completeMission } = await at('campaign');
const maybe = async f => { try { return await at(f); } catch { return null; } };   // a file an older version may not have
const L = await at('lessons'), S = await at('systems'), U = await at('underlay'), C = await at('combat'), R = await at('relay-puzzle'), K = await maybe('control'), Q = await maybe('records'), T = await maybe('teach');   // (K: from v23.7; Q: from v24.10; T: from v24.12)
const DT = 1 / 30, ID = 'local';

// ---- the record
const log = logFile ? openSync(logFile, 'w') : 0;
let h = 0x811c9dc5, h2 = 7, lines = 0, ticks = 0, draws = 0;
function rec(tag, v) {
  const s = tag + ' ' + (typeof v === 'string' ? v : JSON.stringify(v));
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193) >>> 0; h2 = (Math.imul(h2, 31) + c) >>> 0; }
  lines++; if (log) writeSync(log, `${ticks} ${s}\n`);
}
const mark = name => console.log(`${name.padEnd(18)} t${String(ticks).padStart(6)} lines ${String(lines).padStart(6)} draws ${String(draws).padStart(7)} ${h.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`);

W.usePlaces?.(Pl.PLACES);
W.buildWorld(SEED, { render: false });
const base = W.rngFactory(4711), random = () => { draws++; return base(); };
let sim = null, P = null, q = 0; const last = {}, T0 = performance.now();
function open(saved) {
  sim?.dispose();
  sim = createSim({ emit: (to, m) => { last[m.t] = m; rec('M', [to, m]); }, random, campaign: saved, onCampaign: s => rec('S', s), stream: true, streamBudget: Infinity });
  P = sim.addPlayer({ id: ID, profile: { cash: 5000 } }); q = 0; return { sim, P };
}
const r3 = v => Math.round(v * 1000);
function snap() {
  rec('T', sim.statusFor(ID)); let a = 0, b = 0;
  for (const v of W.vehicles) { a = (a * 31 + r3(v.x) + r3(v.y) * 7 + r3(v.a) * 13 + r3(v.speed || 0)) % 1e12; } for (const p of W.peds) b = (b * 31 + r3(p.x) + r3(p.y) * 7) % 1e12;
  rec('P', [r3(P.x), r3(P.y), r3(P.a), P.ix === undefined ? 0 : r3(P.ix), P.tp, P.cash, !!P.inside, P.under ? [r3(P.under.x), r3(P.under.y), r3(P.under.trace)] : 0, r3(sim.clock), r3(sim.elapsed), W.vehicles.length, a, W.peds.length, b, draws]);
}
playStory({
  mods: { W, Pl, MISSIONS, createCampaign, completeMission, L, S, U, C, R, K, Q, T }, open, snap, last, mark,
  tick(cmd) { if (cmd) sim.queueCmds(ID, [{ q: ++q, dt: DT, ...cmd }]); sim.tick(DT); ticks++; },
  call(name, a) { const v = sim[name](ID, ...a); rec('C', [name, a, v === undefined ? null : v]); snap(); return v; },
  stop(why) { console.log(why); process.exit(1); }
}, SEED, HALF);
if (log) closeSync(log);
mark('ALL'); console.log(`# ${SEED} ${HALF}: ${Math.round((performance.now() - T0) / 1000)} s`);
