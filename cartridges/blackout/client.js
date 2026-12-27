// The Blackout, the client's half (v23.2, docs/CARTRIDGE-DESIGN.md): how the story looks, what it says and what it takes from
// the keys. The other half, its rules, is index.js beside it. game.js asks for what create() returns at each
// joint and knows nothing of what is behind it; every part is optional.
import { BLACKOUT } from './index.js';
import * as places from './places.js';
import { SPEAKERS } from './dialogue.js';
import { siteOf } from './lessons.js';
import * as W from '#engine/world';
import { BLACKOUT_SAVES } from './saves.js';
import { createBlackoutHud } from './hud.js';
import { createConversation } from '#kits/conversation';
import { createPanelsOnPage } from '#kits/panel-host';
import { PANELS } from './panels/index.js';
import { createFightSites } from './fight-sites.js';
import { createFightView } from '#kits/fight-view';
import { createUnderlayView, UNDER_FOG } from './underlay-view.js';
import { touchButtons } from '#kits/combat-ui';
import { mount } from '#kits/mount';
import { CHIP, BOLT, CSS } from './page.js';
import { LOOK } from './look.js';
const { groundZ } = W;

// (v21.33) how each scene's person looks (`figure`: people.json's cast, dev-tools/cast.mjs; `body` and `face` stand in until it is in; `ri` seeds the outfit)
const LOOKS = {
  harold: { ri: 9171, figure: 'cast-harold', body: 'person-c', face: 1, shirt: '#ff7a1a', pants: '#232a36', skin: '#c9946c', hair: '#b8bcc6' },
  farad: { ri: 9244, figure: 'cast-farad', body: 'person-a', face: 1, shirt: '#3f9e5a', pants: '#2a2f38', skin: '#8d5a3b', hair: '#1c1612', longHair: true },
  ohm: { ri: 9310, figure: 'cast-ohm', body: 'person-c', face: 1, shirt: '#3d5fa8', pants: '#3a3226', skin: '#d6a47e', hair: '#5a4632', longHair: false },
  henry: { ri: 9377, figure: 'cast-henry', body: 'person-b', face: 1, shirt: '#b5502e', pants: '#2b2b2b', skin: '#a8714f', hair: '#2a2018', longHair: false },   // (v22.3: Henry had Harold's look)
  joule: { ri: 9452, figure: 'cast-joule', body: 'person-a', face: 1, shirt: '#d8a21c', pants: '#2e3340', skin: '#e0b48e', hair: '#7a2e1c', longHair: true },
  baud: { ri: 9533, figure: 'cast-baud', body: 'person-b', face: 1, shirt: '#6b4a9e', pants: '#3b3630', skin: '#b7835e', hair: '#d9d6cf', longHair: false },   // (v22.5) the exchange's old hand
  hartley: { ri: 9702, figure: 'cast-hartley', body: 'person-d', face: 1, shirt: '#8c2f48', pants: '#20242c', skin: '#c08a68', hair: '#c7c2ba', longHair: true },   // (v22.18) went under once
  pascal: { ri: 9788, figure: 'cast-pascal', body: 'person-c', face: 1, shirt: '#6d7a3c', pants: '#34302a', skin: '#9c6b4a', hair: '#8a8580', longHair: false },   // (v23.7) thirty years on pumps and boilers
  candela: { ri: 9863, figure: 'cast-candela', body: 'person-d', face: 1, shirt: '#c9b48a', pants: '#3a3430', skin: '#a87a58', hair: '#e2ddd2', longHair: true },   // (v24.10) the city's records
  gilbert: { ri: 9907, figure: 'cast-gilbert', body: 'person-b', face: 1, shirt: '#8f7a52', pants: '#2f3136', skin: '#b98662', hair: '#f0ece4', longHair: false },   // (v24.12) the first Electron
  shannon: { ri: 9611, figure: 'cast-shannon', body: 'person-a', face: 1, shirt: '#2f8f7e', pants: '#1f2430', skin: '#6e4a33', hair: '#141110', longHair: true }   // (v22.8) the city's laid-off network engineer
};

// the title screen's words, by the element they go in
const TITLE = {
  introKicker: 'ZONE 01 // GRID OFFLINE',
  introText: 'The power is out across Port Meridian, and nobody will say why. Find the municipal relay, bring the city back one circuit at a time, and follow the current to wherever it is going. An endless procedurally generated world of cities, towns and airfields. The same seed always builds the same city: share it and anyone gets yours.',
  introFeatures: `
        <div class="feature"><b>⚡ THE BLACKOUT</b>Restore power district by district; each feeder you bring up wakes more of the city.</div>
        <div class="feature"><b>🏢 WAY INSIDE</b>Walk into almost any building: offices, shops, homes, plants.</div>
        <div class="feature"><b>🚗 ANY WHEELS</b>Cars, trucks, trains, planes and a helicopter; tow, repair and paint.</div>
        <div class="feature"><b>🎓 SOCIETY OF WATT</b>A lineman called Harold needs one more Electron. The lease on the lights is short.</div>
      `
};

// (v23.3) what the fight's kit is told: who the opponents are, how they look, and what things are called, up here and in the Underlay
const TOOLS = { arc: 'ARC CASTER', baton: 'BATON', pulse: 'PULSE', coil: 'COIL', arcs: 'the arc caster', coils: 'coil' }, PROGRAMS = { arc: 'SPIKE', baton: 'CUT', pulse: 'FLOOD', coil: 'DECOY', arcs: 'SPIKE', coils: 'decoy' };
const fightWords = (game, sites, under) => ({
  foe(f, q, g, aim, V) {
    if (f.kind === 'keep') sites.drawMachine({ x: q.x, y: q.y, a: siteOf('cabin').machine.a }, g, f.down);   // (v24.12)
    else if (V.under) under.foe(f.kind, q, g, f.down, aim);
    else if (f.kind === 'tender') sites.drawTender(q.x, q.y, g, q.a, f.down);
    else if (sites.FLYERS.has(f.kind)) sites.drawFlyer(f.kind, q.x, q.y, f.down ? g + 1 : g + 18 + Math.sin(game.nowS() * 2 + f.cx) * 1.2, q.a, f.down);
    else sites.drawGuard(f.id, q.x, q.y, q.a, f.down, sites.GUARD_LOOK[f.id === 'g1' ? 0 : 1], aim, V.room ? g : null);
  },
  high: kind => sites.FLYERS.has(kind) || kind === 'watcher',
  down: kind => ({ watcher: 'BLIND', filter: 'OPEN', warden: 'DOWN', tender: 'STOPPED', keep: 'IT\'S DOWN' })[kind] || (sites.FLYERS.has(kind) ? 'SHORTED' : 'STUNNED'),
  tools: V => V && V.under ? PROGRAMS : TOOLS,
  ends: V => V.under ? { won: 'THE WAY IS CLEAR', lost: 'TRACED' } : V.room ? { won: 'THE FLOOR IS QUIET', lost: 'KNOCKED OUT' } : V.of ? { won: 'IT STILL STANDS', lost: 'THEY GOT THROUGH' } : { won: 'YARD CLEARED', lost: 'KNOCKED OUT' }
});

function create(engine) {
  document.querySelector('.brand').insertAdjacentHTML('beforeend', CHIP); engine.$('mClock').insertAdjacentHTML('afterend', BOLT); mount('blackout', { css: CSS });
  // what the story's own modules share, on top of the engine's
  const game = Object.create(engine, Object.getOwnPropertyDescriptors({
    get cb() { return fights.cb; }, get cableStrength() { return sites.cableStrength; }, get lessonCabinetNear() { return sites.lessonCabinetNear; }
  }));
  const { $, sfx, sendAction, worldBox, shade, bSide, sidePanel, T, project } = game;
  const talk = createConversation(game, { speakers: SPEAKERS, looks: { ...LOOKS, other: LOOKS.harold } }), panels = createPanelsOnPage(game, PANELS);
  const sites = createFightSites(game), under = createUnderlayView(game), fights = createFightView(game, fightWords(game, sites, under)), hud = createBlackoutHud(game);
  const { cb } = fights;
  const panelOpen = () => !!panels.C || !!talk.dlg, busy = () => panelOpen() || cb.on;

  // (v22.20) ANNEX's hall: ribbed steel and no windows, a line of light along its top that is on by day too, one door
  // (v23.9) ANNEX let down: its smoke, the line of light round its roof, and the lights along the racks, block by block if you are there
  const annexDark = () => !!game.status.campaign?.done.includes('rundown');
  let sawLit = false, downAt = null;
  function hallLights(I) {
    if (!I || I.label !== 'ANNEX') return;
    const dark = annexDark(); if (!dark) { sawLit = true; downAt = null; } else if (sawLit) { sawLit = false; downAt = game.nowS(); }
    const n = !dark ? 0 : downAt === null ? (game.status.campaign.done.includes('last-words') ? 9 : 8) : Math.min(game.status.campaign.done.includes('last-words') ? 9 : 8, Math.floor((game.nowS() - downAt) / .55)); if (I.blocksOut === n) return;
    if (n > (I.blocksOut || 0) && downAt !== null) game.sfx.thud(90);
    I.blocksOut = n; for (const it of I.items) if (it.block !== undefined) { it.lit ||= it.glow; it.glow = it.block < n ? null : it.lit; if (it.block < n) it.c = '#20242b'; else it.c = '#8fa4d8'; }
  }
  function drawAnnex(b, C, c, night) {
    const { w, h, base, top } = b;
    game.matLevel=4;worldBox(C,0,w,h,base-2,top,b.color,shade(b.color,.7),T.metal,64/40);game.matLevel=0;
    worldBox(C,0,w+4,h+4,top-6,top+4,shade(b.color,.6));worldBox(C,0,w+3,h+3,base-2,base+7,'#3a3f44');
    const near2=Math.hypot(C.x-c.x,C.y-c.y)<2600;
    for(const s of[0,1,2,3]){const sd=bSide(b,s);if(!sd.facing(c))continue;
      game.emitLevel=annexDark()?0:night?235:150;sidePanel(sd,24,sd.len-24,top-15,top-12,annexDark()?'#4a5058':'#dfe8ff',1.2);game.emitLevel=0;
      if(near2)for(let u=60;u<sd.len-20;u+=60)sidePanel(sd,u-2.4,u+2.4,base+7,top-18,shade(b.color,.82),1.1);
      if(s!==b.front)continue;const u=sd.len/2;
      sidePanel(sd,u-13,u+13,base-2,base+33,'#2b2f33',2);sidePanel(sd,u-10,u+10,base,base+29,'#8b949b',2.6);sidePanel(sd,u-.4,u+.4,base,base+29,'#3a3f44',3);
      game.emitLevel=night?255:170;sidePanel(sd,u-10,u+10,base+30.4,base+32,'#eef3ff',2.8);game.emitLevel=0;
    }
  }

  return {
    // ---- your body and the keys
    elsewhere: () => game.me && game.me.under,   // (v22.18) going under
    panelOpen, busy,                             // a panel or a conversation; those, or a fight: the mouse is let go
    holds: () => busy() || talk.sceneOn(),       // you don't walk
    faces: () => talk.sceneOn(),                 // the sim turns you, and the view follows
    key(code) { if (talk.dlg) talk.dialogKey(code); else if (panels.C) panels.key(code); else return false; return true; },
    typing(e) { if (!panels.typing || game.paused) return false; e.preventDefault(); panels.type(e); return true; },
    keyDown: e => cb.on && !game.paused && !game.menuOpen && !panels.C && fights.combatKey(e.code),
    padPanel(steps, edges) {
      if (talk.dlg) { talk.dialogPad(steps, edges); return; }
      for (const d of steps) panels.key('Arrow' + d[0] + d.slice(1).toLowerCase());
      if (edges.has('A')) panels.key('Space'); else if (edges.has('B')) panels.key('Escape');
    },
    padPlay: fights.combatPad,
    prompts: talk.prompts,
    buttons() {   // (v22.0) a fight's, on a phone: the tools you carry, the actions, the view
      if (!cb.on) return null;
      const P = fights.cbMe(), V = cb.view, B = touchButtons(V && V.opts, P && P.tools).filter(b => !(V && V.room && /^turn-/.test(b.act)));
      return { key: 'cb|' + B.map(b => b.act).join() + '|' + cb.tool + '|' + (V && V.mine), html: B.map(b => `<button class="tbtn cb${b.tool === cb.tool ? ' live' : ''}" data-cbact="${b.act}">${b.label}</button>`).join('') };
    },
    press: fights.combatDo,
    // ---- from the sim
    message(m) { if (m.t === 'console') panels.open(m); else if (m.t === 'console-result') panels.result(m); },   // (the conversation is drawn from status.scene)
    fx(m) {
      if (m.k === 'under') { sfx.whoosh(); sfx.surge(); }
      else if (m.k === 'surface') { if (m.thrown) { panels.close(); sfx.smash(.5); } else sfx.whoosh(); }   // (v22.18)
      else if (m.k === 'zap') { sfx.smash(.5); game.shake = Math.max(game.shake, .35); }   // (v22.3) the live fence
    },
    lights: true,   // the city's lights are the story's (hud.update)
    update(dt) { hud.update(dt, () => { talk.updateScene(dt); hud.updateWave(); hud.updateCableHum(dt); fights.updateCombat(dt); }); },
    // ---- words
    first: hud.first, line: hud.line, here: hud.here, place: hud.place, closed: hud.closed, journal: hud.journal,
    objective: hud.objective, marks: hud.marks, markKinds: hud.markKinds,
    // ---- the picture
    smokes: q => { const A = annexDark() && game.status.campaign.annex; return !A || Math.abs(q.x - A.x) > 1500 || Math.abs(q.y - A.y) > 1500; },   // (v23.9)
    models: { annex: { draw: drawAnnex, range: 1e9 } },
    draw(c, night) { talk.drawScenePeople(); sites.drawLessonSites(c, night); if (cb.on) fights.drawCombat(c, night); },
    camera: () => cb.on && cb.view ? { ...fights.combatCamPose(), follow: 6 } : talk.sceneOn() ? talk.sceneCamPose() : null,   // (v22.0) a fight: raised and tilted over the grid
    flight: (dt, pose) => talk.flight(dt, pose, !cb.on),
    board(c) { if (!cb.on || !cb.view) return null; const V = cb.view; return { cut: V.z + 30 - c.z, top: V.z + 60 - c.z, gx: V.ox - c.x, gy: V.oy - c.y, cell: fights.CB_CELL, n: V.n }; },
    labels() { if (cb.on) fights.drawCombatLabels(); return cb.on; },
    // (v23.8) on the floor of ANNEX's hall: its machines, and a fight there
    inside: {
      draw(c, night) { hallLights(game.me.inside?.I); if (cb.on) fights.drawCombat(c, night); else if (game.status.hall) sites.drawHallPosts(game.status.hall); },
      view() {
        const V = cb.on && cb.view; if (!V || !V.room) return null;
        const p = fights.combatCamPose().focus, f = fights.cbMe(), q = f && fights.cbPos(f);
        return { x: p.x, y: p.y, zoom: .74, cut: game.me.inside?.I?.utilityCloset?.archive ? 20 : 6, me: q && { x: q.x, y: q.y, a: q.a, speed: q.moving ? 60 : 0 } };
      }
    },
    // (v22.18) the Underlay (underlay-view.js), and a fight in it
    space: {
      fog: UNDER_FOG, noMap: 'No map reaches down here.',
      camera: dt => cb.on && cb.view ? fights.combatCamPose() : under.camera(dt),
      draw(c, dt) { under.draw(c, dt); if (cb.on) fights.drawCombat(c, 0); },
      labels() { if (cb.on) fights.drawCombatLabels(); else under.labels(); }
    },
    // ---- for window.__pm
    debug: {
      get lessons() { return sites.lessonSitesReady(); }, get places() { return places; }, get consoleUI() { return panels.C; }, get scenePed() { return talk.scenePed; },
      get cb() { return cb.on ? { cursor: { ...cb.cursor }, side: cb.side, tool: cb.tool, mine: !!(cb.view && cb.view.mine), act: a => fights.combatDo(a), screen: (cx, cy) => { const q0 = fights.cbCentre(cx, cy), q = project(q0.x, q0.y, cb.view.room ? cb.view.z : groundZ(q0.x, q0.y), game.activeCamera); return q && { x: q.x, y: q.y }; } } : null; }
    }
  };
}

export default { id: BLACKOUT.id, name: BLACKOUT.name, api: 1, sim: BLACKOUT, look: LOOK, saves: BLACKOUT_SAVES, title: TITLE, create };
