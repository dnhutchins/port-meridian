// A police force (v24.1), the page's half of police.js: the row of stars, how near they are to losing you or holding you,
// the ring on the radar where they are looking, and the sirens. The cars' lights and markings are the engine's own (a
// vehicle's `bar` and `mark`). Wire its parts into what create(game) returns: update, radar, fx, line.
import * as W from '#engine/world';
import { mount } from './mount.js';

const HTML = '<div class="stars" id="policeStars" aria-live="polite"><span class="row"></span><span class="sub"></span><i class="bar"><b></b></i></div>';
const CSS = `
.stars{position:absolute;left:50%;top:78px;transform:translateX(-50%);display:none;flex-direction:column;align-items:center;gap:3px;padding:7px 14px 8px;border-radius:12px;background:rgba(9,15,24,.72);border:1px solid rgba(255,255,255,.12);pointer-events:none;text-align:center;white-space:nowrap}
.stars.show{display:flex}
.stars .row{font-size:19px;line-height:1;letter-spacing:3px;padding-left:3px;color:rgba(255,255,255,.2)}
.stars .row b{font-weight:400;color:#ffcf4a;text-shadow:0 0 8px rgba(255,190,60,.6)}
.stars.seen .row b{animation:policestar .5s steps(2) infinite}
@keyframes policestar{50%{color:#ff7a5a}}
.stars .sub{font:800 9px Inter,system-ui,sans-serif;letter-spacing:.13em;color:#9fb2c4}
.stars.seen .sub{color:#ffb3a8}
.stars .bar{width:120px;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}
.stars .bar b{display:block;height:100%;width:0;background:#8fd0a0}
.stars.held .bar b{background:#ff5a50}
body.mobile .stars{top:calc(52px + var(--st,0px));padding:5px 10px 6px}
body.mobile .stars .row{font-size:15px}
`;
// words: what is said of each state. { seen, hidden(seconds), door, held }
const WORDS = { seen: 'THEY SEE YOU', hidden: s => `OUT OF SIGHT · ${s} S`, door: 'THEY’RE AT THE DOOR', held: 'BOXED IN', air: 'THE HELICOPTER HAS YOU' };

export function createPoliceView(game, words = {}) {
  mount('police', { html: HTML, css: CSS });
  const say = { ...WORDS, ...words }, box = document.getElementById('policeStars'), row = box.querySelector('.row'), sub = box.querySelector('.sub'), fill = box.querySelector('.bar b');
  let shown = '', wail = 0;
  const now = () => game.status.police || null;
  function update(dt) {
    const S = now(), key = S ? `${S.level}|${S.seen}|${!!S.air && S.air.on}|${S.door}|${S.left}|${Math.round(S.hide * 60)}|${Math.round(S.hold * 60)}` : '';
    if (key !== shown) {
      shown = key; box.className = S ? `stars show${S.seen ? ' seen' : ''}${S.hold > 0 ? ' held' : ''}` : 'stars';
      if (S) {
        const stars = '★'.repeat(S.level); row.innerHTML = `<b>${stars}</b>${'★'.repeat(5 - S.level)}`;
        sub.textContent = S.hold > 0 ? say.held : S.seen ? (S.air && S.air.on ? say.air : say.seen) : S.door ? say.door : say.hidden(S.left);
        fill.style.width = `${Math.round((S.hold > 0 ? S.hold : S.seen || S.door ? 0 : S.hide) * 100)}%`;
      }
    }
    // the nearest siren
    wail -= dt; if (wail > 0) return; wail = .44;
    const q = game.viewVeh() || game.me; let near = null, bd = 900;
    for (const v of W.vehicles) if (v.bar === 'on' && !v.hidden && !W.AIR.has(v.type)) { const d = Math.hypot(v.x - q.x, v.y - q.y); if (d < bd) { bd = d; near = v; } }
    if (near && !game.paused) game.sfx.siren(game.panFor(near.x, near.y), Math.max(.15, 1 - bd / 900));
  }
  // on the radar, in the world's own measures: where they are looking
  function radar(c) {
    const S = now(); if (!S) return;
    if (S.air) { c.fillStyle = S.air.on ? 'rgba(255,245,200,.4)' : 'rgba(255,245,200,.2)'; c.beginPath(); c.arc(S.air.x, S.air.y, 110, 0, Math.PI * 2); c.fill(); }   // its searchlight
    if (S.seen || !S.last) return;
    c.strokeStyle = 'rgba(255,80,70,.75)'; c.fillStyle = 'rgba(255,80,70,.12)'; c.lineWidth = 16; c.setLineDash([70, 50]);
    c.beginPath(); c.arc(S.last.x, S.last.y, 900, 0, Math.PI * 2); c.fill(); c.stroke(); c.setLineDash([]);
  }
  // stars won and lost, a roadblock, the helicopter. true: it was one of ours
  function fx(m) {
    if (m.k === 'roadblock') { game.bigText('ROADBLOCK AHEAD', 'red', 1.6); game.sfx.siren(game.panFor(m.x, m.y), .8); return true; }
    if (m.k === 'heli') { game.bigText('POLICE HELICOPTER', 'red', 1.8); return true; }
    if (m.k !== 'stars') return false;
    if (m.up) { game.bigText((m.what || 'Wanted').toUpperCase(), 'red', 1.5); game.sfx.siren(0, .7); }
    else if (!m.level && !m.quiet) game.toast('You lost them.');
    return true;
  }
  const line = () => { const S = now(); return S && `<b>WANTED</b>&nbsp;&nbsp; ${S.hold > 0 ? 'Get moving, or it’s an arrest' : S.seen ? (S.air && S.air.on ? 'Outrun its light, or get under a roof or a bridge' : 'Get out of their sight') : S.door ? 'They’re waiting outside. Is there another way out?' : 'Stay out of sight until they give up'}`; };
  return { update, radar, fx, line };
}
