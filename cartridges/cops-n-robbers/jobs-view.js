// Cops & Robbers, the jobs on the page (v24.6): the journal's rows, the line at the top, where to go, the chequered flags in
// the street and on the map, a race's route and the derby's yard on the radar, and the best times. The rules are jobs.js.
import * as W from '#engine/world';
import { PAY, FLAG, clock } from './jobs.js';

const WHITE = '#f4f4ee', DARK = '#15181b', M = .1;   // (a world unit is 0.1 m)
const BEAMS = { white: ['rgba(240,240,240,.24)', 'rgba(255,255,255,.35)', 'rgba(240,240,240,.28)'], gold: ['rgba(245,197,107,.26)', 'rgba(255,220,140,.35)', 'rgba(245,197,107,.30)'], red: ['rgba(255,90,80,.22)', 'rgba(255,120,110,.32)', 'rgba(255,90,80,.26)'] };
const NAMES = { courier: 'COURIER', food: 'HOT FOOD', taxi: 'TAXI', race: 'RACE', getaway: 'GETAWAY', derby: 'DERBY' };
const J = '<span class="kbonly">J</span><span class="padonly">▲</span><span class="touchonly">JOURNAL</span>';

export function createJobsView(game) {
  const { esc } = game, job = () => game.status.job || null, you = () => game.viewVeh() || game.me, away = q => Math.hypot(q.x - you().x, q.y - you().y);
  const metres = d => d * M >= 1000 ? `${(d * M / 1000).toFixed(1)} km` : `${Math.round(d * M / 10) * 10} m`, left = (t, low = 15) => `<span class="${t < low ? 'warn' : ''}">${game.mmss(t)}</span>`;
  const flag = () => { let best = null, bd = Infinity; for (const R of W.RACES) { const d = away(R); if (d < bd) { bd = d; best = R; } } return best && { R: best, d: bd }; };
  const bestOf = R => game.status.records?.best[`race:${R.id}`];
  const send = kind => () => game.sendAction({ t: 'job', kind });
  const yard = S => ({ x: S.yard.x + S.yard.w / 2, y: S.yard.y + S.yard.h / 2 });

  function line() {
    const S = job();
    if (!S) { const f = flag(); if (!f || f.d > FLAG || !game.currentVehicle) return null; const b = bestOf(f.R); return `<b>⚑ ${esc(f.R.name)}</b>&nbsp;&nbsp; ${metres(f.R.length)}${b ? ` · your best ${clock(b.t)}` : ''} · ${J} → RACE to start`; }
    const head = `<b>${NAMES[S.kind]}</b>&nbsp;&nbsp; `;
    if (S.away) return `${head}<span class="warn">Back to the car: ${S.away} s</span>`;
    if (S.kind === 'race') return S.phase === 'ready' ? `<b>⚑ ${esc(S.race.name)}</b>&nbsp;&nbsp; Ready` : `<b>⚑ ${esc(S.race.name)}</b>&nbsp;&nbsp; ${S.cp + 1}/${S.race.checkpoints.length} · ${clock(S.time)}`;
    if (S.kind === 'getaway') return `${head}Lose the police · ${left(S.t, 30)}`;
    if (S.kind === 'derby') return S.phase === 'go' ? `${head}Drive into the scrap yard · ${metres(away(yard(S)))} · ${left(S.t, 30)}` : S.out > 0 ? `${head}<span class="warn">Back into the yard!</span>` : `${head}${S.up} still running against you · ${left(S.t)}`;
    if (S.phase === 'wait') return head + (S.kind === 'taxi' ? 'On duty. Cruise a busy street' : game.currentVehicle ? 'Waiting for the next parcel' : 'Get back in a car for the next parcel');
    if (S.phase === 'pickup') return `${head}Pull up beside them · ${metres(away(S))} · ${left(S.t)}`;
    return `${head}${esc(S.name)} · ${metres(away(S))} · ${left(S.t)} · $${S.pay}`;
  }
  // with the police about, their line is first; what is left of the job's time goes after it
  const short = () => { const S = job(); return S && S.phase !== 'wait' && S.kind !== 'race' ? ` · ${NAMES[S.kind]} ${left(S.t)}` : ''; };
  function objective() {
    const S = job(); if (!S) return null;
    if (S.kind === 'race') { const C = S.race.checkpoints, last = S.cp >= C.length - 1, q = C[Math.min(S.cp, C.length - 1)]; return { x: q.x, y: q.y, beam: last ? BEAMS.gold : BEAMS.white, color: WHITE, label: last ? 'FINISH' : `${S.cp + 1}/${C.length}` }; }
    if (S.kind === 'derby') return S.phase === 'go' ? { ...yard(S), beam: BEAMS.red, color: '#ff7a6b', label: 'DERBY' } : null;
    if (S.x === undefined) return null;
    return S.phase === 'pickup' ? { x: S.x, y: S.y, color: '#6be38f', label: 'FARE' } : { x: S.x, y: S.y, beam: BEAMS.gold, color: '#f5c56b', label: S.name };
  }
  function records() {
    const R = game.status.records; if (!R) return [];
    const T = Object.entries(R.takings), sum = T.reduce((a, [, t]) => a + t.cash, 0), races = Object.entries(R.best).filter(([k]) => k !== 'getaway'), out = [];
    if (R.best.getaway) out.push(`Getaway ${clock(R.best.getaway.t)}`); for (const [, b] of races) out.push(`${esc(b.name)} ${clock(b.t)}`);
    return [{ key: '★', label: sum ? `EARNED $${sum}` : 'NOTHING EARNED YET', sub: [T.length && `Done: ${T.map(([k, t]) => `${NAMES[k].toLowerCase()} ${t.n}`).join(' · ')}`, out.length && `Best: ${out.join(' · ')}`].filter(Boolean).join('<br>') || 'Best times and takings are kept here', run: null }];
  }
  function journal() {
    const S = job(); if (S) return [{ key: 'L', label: S.kind === 'taxi' || S.kind === 'courier' ? 'GO OFF DUTY' : 'LEAVE THIS JOB', sub: NAMES[S.kind], run: send('leave'), close: true }, ...records()];
    const f = flag(), row = (key, label, sub, kind) => ({ key, label, sub, run: send(kind), close: true });
    return [
      row('C', 'COURIER', 'Parcels across town, one after another', 'courier'), row('T', 'TAXI', 'Pick up fares, beat the meter', 'taxi'),
      row('R', 'RACE', f ? `${esc(f.R.name)} · ${f.d > FLAG ? `${metres(f.d)} away: drive to its flag` : `against the clock · $${PAY.race}`}` : 'No race near here', 'race'),
      row('G', 'GETAWAY', `Three stars and a crew in the back. Lose them for $${PAY.getaway}`, 'getaway'), row('D', 'DERBY', `Last car running in the scrap yard · $${PAY.derby}`, 'derby'), ...records()
    ];
  }
  function radar(c) {
    const S = job(), q = you();
    if (S?.kind === 'race') { c.strokeStyle = 'rgba(244,244,238,.6)'; c.lineWidth = 22; c.setLineDash([60, 50]); c.beginPath(); S.race.path.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke(); c.setLineDash([]); }
    if (S?.kind === 'derby') { c.strokeStyle = '#ff7a6b'; c.lineWidth = 26; c.strokeRect(S.yard.x, S.yard.y, S.yard.w, S.yard.h); }
    for (const R of W.RACES) if (Math.abs(R.x - q.x) < 1300 && Math.abs(R.y - q.y) < 1300) for (let i = 0; i < 16; i++) { c.fillStyle = (i + (i >> 2)) & 1 ? DARK : WHITE; c.fillRect(R.x - 60 + (i & 3) * 30, R.y - 60 + (i >> 2) * 30, 30, 30); }
  }
  // a chequered flag on a pole beside the start line, broad side to the road's traffic
  function draw(c) {
    for (const R of W.RACES) {
      if (Math.hypot(R.x - c.x, R.y - c.y) > 4000 || !game.inFrustum(R.x, R.y, 120)) continue;
      const r = W.roadPaths[R.ri], off = (r ? r.width / 2 : 40) + 12, ux = Math.cos(R.a), uy = Math.sin(R.a), x = R.x - uy * off, y = R.y + ux * off, base = W.groundZ(x, y), wave = Math.sin(game.elapsed * 3 + R.x) * 1.5;
      game.worldBox({ x, y }, 0, 1.4, 1.4, base, base + 46, '#d9dde0');
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const u0 = .7 + i * 3.4, u1 = u0 + 3.4, z0 = base + 45 - j * 3.4, z1 = z0 - 3.4, w0 = wave * i / 6, w1 = wave * (i + 1) / 6, at = (u, z, w) => ({ x: x - uy * u + ux * w, y: y + ux * u + uy * w, z });
        game.fp([at(u0, z0, w0), at(u1, z0, w1), at(u1, z1, w1), at(u0, z1, w0)], (i + j) & 1 ? DARK : WHITE, 1, .3);
      }
    }
  }
  function fx(m) {
    if (m.k === 'go') game.bigText('GO', 'go', 1);
    else if (m.k === 'check') { game.bigText(`${m.n}/${m.of}${m.diff === null ? '' : ` · ${m.diff <= 0 ? '−' : '+'}${Math.abs(m.diff).toFixed(1)} S`}`, 'cp', 1.2); game.sfx.chime(true); }
    else if (m.k === 'finish') game.bigText(m.record ? `${clock(m.time)} · YOUR BEST` : clock(m.time), 'gold', 2.6);
    else if (m.k === 'clear') game.bigText('CLEAN AWAY', 'gold', 2.4);
    else if (m.k === 'won') game.bigText('LAST ONE RUNNING', 'gold', 2.4);
    else return false;
    return true;
  }
  return { line, short, objective, journal, radar, draw, fx, marks: () => W.RACES.map(R => ({ kind: 'race', name: R.name, x: R.x, y: R.y })), markKinds: { race: { label: 'RACES', icon: '⚑', col: WHITE } } };
}
