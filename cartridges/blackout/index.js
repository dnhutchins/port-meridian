// The Blackout: the story's half of the simulation (v23.0; before that it was inside sim.js). It is the cartridge the
// engine loads (docs/CARTRIDGE-DESIGN.md): the campaign and its power grid, the consoles, the conversations, the fights,
// the lease and the Underlay. The engine asks it at its hooks (the object at the end); it uses the engine through `engine`.
//
// `createSim` here is the engine's with this cartridge in it and the story's calls on it: the game and the tests use that one.
import * as W from '#engine/world';
import * as Pl from './places.js';
import { createSim as createEngine, CLOCK_RATE } from '#engine/sim';
import { stepPlayer, NEUTRAL_CMD, FOOT_RUN } from '#engine/physics';
import { serviceState, setFeeder } from './grid.js';
import { createCampaign, completeMission, campaignSummary, CONSOLE_REACH, MISSIONS, LEASE_DAYS, grantLease, tickLease, expireLease, hasFlag, setFlag, setCallsign, fillText, chapterOf } from './campaign.js';
import { DIALOGUES } from './dialogue.js';
import { lessonSites, cableDistance, raidSolid, callsignOptions, nextCity, titleCase, siteOf, farSites, annexPlace, cabinPlace } from './lessons.js';
import { goUnder, stepUnder, tickUnder, underAt, matSite, TRACE } from './underlay.js';   // (v22.18)
import { CONSOLES, rackLesson, lostText } from './consoles.js';   // (v22.12) every panel's place and check
import { N as FN, buildGrid, cellCentre, cellAt, idx as fIdx, CHARGE_MAX, KINDS as FKINDS } from '#kits/combat';
import { createFights, groundAt, lineUp, spotted } from '#kits/fights';
import { createTalk } from '#kits/talk';
import { createPanelRules } from '#kits/panel-rules';

const { TYPES, vehicles } = W;
// what a player is told when a service has no power, by the feeder it hangs on
const NO_POWER = {
  transit: 'TRANSIT OFFLINE · The rail network has no power. The transit feeder is still dead.',
  workshop: 'WORKSHOP OFFLINE · No power. Restore the civic feeder first.',
  fuel: 'The pumps are dead. The commercial feeder has no power.'
};

function createStory(engine, saved, onSave) {
  const { players, emit, toast, chime, broadcast, notice, hop, hooksFor, processPlayer } = engine;
  // (v21.0) the grid and the mission, one object, saved by whoever hosts this sim
  const campaign = createCampaign(W.worldSeed(), saved);
  if (hasFlag(campaign, 'edge-won')) Pl.annexSite();   // (v22.20) finding it can take most of a second: while the game loads, or on going under (below), not when its place is read
  Pl.cabinSite(); siteOf('tower'); Pl.cityHall();   // (v24.11) while the town is there: it is taken down when you are far from it
  const grid = campaign.grid;
  const saveCampaign = () => onSave?.(JSON.parse(JSON.stringify(campaign)));
  let crowd = null;   // (v22.3) the others in a scene (the ceremony): [{ id, x, y, a }]
  let actor = null, wave = null, leaseSaveT = 0, callT = 0, comeT = 0;   // (v21.2) the conversation, the body in it (Harold; v21.33 an Electron), the light wave; (v21.33) the wait for a commlink call

  // (v23.3) the kits: rules without content, given what is the Blackout's
  const talk = createTalk(engine, {
    dialogues: DIALOGUES, fill: lessonFill, entered(n) { if (n.effect === 'power-on') powerOn(); }, ended: sceneEnded,
    picked(c) { if (c.set) setFlag(campaign, c.set); if (c.callsign !== undefined) setCallsign(campaign, callsignOptions(W.worldSeed())[c.callsign]); saveCampaign(); }   // (v22.3) the callsigns
  });
  const fights = createFights(engine, {
    seed: W.worldSeed, over: endFight, body: P => P.under || (P.inside ? P.indoors ||= { room: true } : P),   // (v23.8) or on a floor inside
    put(P, at, mat) { if (P.under) Object.assign(P.under, { ...at, on: mat }); else if (P.inside) { P.ix = at.x; P.iy = at.y; P.ia = at.a; P.ivx = P.ivy = 0; } else { P.x = at.x; P.y = at.y; P.a = at.a; P.z = undefined; } },
    why: (P, t) => P.under ? t.replace('a baton', 'CUT').replace('the Pulse', 'FLOOD').replace(/the coil|The coil/g, 'the DECOY').replace(/^the/, 'The') : t   // (v22.19) the deck's programs
  });
  const panels = createPanelRules(engine, {
    rows: CONSOLES, seed: W.worldSeed, lost: lostText, keyOf: id => id === 'relay' ? relayBuilding().id : id, done: (P, id, R) => !!R.mission && campaign.done.includes(R.mission),
    stands(P, id, R, answer) {
      const at = P.under && underAt(P.under), machine = R.near !== 'under' || (at && at.host !== undefined && at.host === R.at(W.worldSeed(), answer));   // (v22.18) at the machine the answer is for
      return machine && (R.near === 'cabinet' ? lessonConsoleNear(P) === id : consoleNear(P) === R.near) && !!(R.mission || MISSIONS[campaign.mission]?.console === id);
    },
    refused(P) { if (P.under && (P.under.trace += TRACE.wrong) >= 100) surface(P, true); },   // (v22.18) a wrong answer is heard
    passed(P, id, R, r, reply) {
      const text = completeMission(campaign, R.mission || campaign.mission);
      if (r.trip) { AFTER_TRIP[r.trip](P, r, reply); return true; }
      if (text) { saveCampaign(); toast(P, text); chime(P); }
      if (P.under) for (const L of P.under.U.links) if (L.b !== 'annex') L.open = true;   // (v22.18) the way through
      return reply({ ok: true });
    }
  });

  // ---- consoles: a terminal in a building that opens a challenge on the player's screen. The client
  // draws the challenge; the answer comes back here, and only this checks it.
  const relayBuilding = () => Pl.relaySite();
  const relayTarget = () => { const b = relayBuilding(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; };
  function relayCabinet() {
    const b = relayBuilding(), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  // (v22.5) the telephone exchange's carrier rack, where chapter 2's near end is spliced
  function exchangeRack() {
    const b = Pl.exchangeSite(), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  function consoleNear(P) {
    if (!P.inside) return null;
    if (P.under) { const s = underAt(P.under); return s && s.host !== undefined ? 'under' : null; }   // (v22.18)
    const c = relayCabinet();
    if (c && P.inside.id === c.b.id && Math.hypot(P.ix - c.x, P.iy - c.y) <= CONSOLE_REACH) return 'relay';
    const x = exchangeRack();
    if (x && P.inside.id === x.b.id && Math.hypot(P.ix - x.x, P.iy - x.y) <= CONSOLE_REACH) return 'rack';
    const F = farRack();   // (v22.7) the next city's exchange
    return F && P.inside.id === F.b.id && Math.hypot(P.ix - F.x, P.iy - F.y) <= CONSOLE_REACH ? 'far-rack' : serverNear(P) ? 'server' : atRecords(P) ? 'records' : atRecords(P, 'archive') ? 'archive' : inHall(P) && Math.hypot(P.ix - Pl.HALL.loop.x, P.iy - Pl.HALL.loop.y) <= CONSOLE_REACH ? 'hall' : atHeart(P) ? 'heart' : null;
  }
  // (v22.16) the switching centre's console
  const inSwitch = P => !!P.inside && P.inside.id === lessonSites().switch?.buildingId;
  function serverNear(P) { const q = inSwitch(P) && P.inside.I.utilityCloset?.interaction; return !!q && Math.hypot(P.ix - q.x, P.iy - q.y) <= CONSOLE_REACH; }
  // (v24.10) City Hall's records room
  function atRecords(P, kind = 'records') { const C = P.inside?.I?.utilityCloset; return !!C?.[kind] && Math.hypot(P.ix - C.interaction.x, P.iy - C.interaction.y) <= CONSOLE_REACH; }
  function farRack() {
    const N = nextCity(), b = N.key && Pl.farExchangeSite(N.key), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  function openConsole(P, which = 'relay') {
    if (which === 'rack') {   // (v22.5) the carrier rack: the splice tray, (v22.6) the optics; only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (campaign.equipment.includes('deck')) return under(P);   // (v22.18)
      if (!M || !rackLesson(M.console)) return toast(P, M && M.console === 'far-splice' ? `CARRIER RACK · The near end is done. The far end is in ${titleCase(nextCity().name)}.` : campaign.done.includes('route') ? 'CARRIER RACK · The second carrier is traced: from a warehouse in Port Meridian to a name with no address.' : campaign.done.includes('address') ? 'CARRIER RACK · The Society\'s network is addressed. The second carrier blinks away on the pair beside it.' : campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the lit pair, and only one of them is yours.' : campaign.done.includes('budget') ? 'CARRIER RACK · The optic is in and light is going out. Nothing comes back yet.' : campaign.done.includes('splice') ? 'CARRIER RACK · The near end is spliced. Six strands lit to the cut.' : 'CARRIER RACK · Patch panels and a splice tray. Nothing for you here yet.');
      return panels.open(P, M.console);
    }
    if (which === 'far-rack') {   // (v22.7) the far exchange's rack: the far end, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'far-splice') return toast(P, campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the meter, and only one of them is yours.' : 'CARRIER RACK · The cut cable from Port Meridian comes in here.');
      return panels.open(P, 'far-splice');
    }
    if (which === 'server') {   // (v22.16) the switching centre's server, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'service') return toast(P, campaign.done.includes('service') ? 'SERVER · Your rule is in the list. The copy is still running, and nobody has noticed.' : 'SERVER · Locked. Rows of green lights, and one amber.');
      return panels.open(P, 'service');
    }
    if (which === 'records') {   // (v24.10) only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'query') return toast(P, campaign.done.includes('query') ? 'RECORDS · One row, as you left it. Candela has printed it twice.' : 'RECORDS · Boxes to the ceiling, every one of them labelled. The terminal wants a name.');
      return panels.open(P, 'query');
    }
    if (which === 'archive') {   // (v24.11) the corporation's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'seal') return toast(P, campaign.done.includes('seal') ? 'ARCHIVE · The order as it was signed, and every seal on it whole.' : 'ARCHIVE · Orders, by docket number. It wants to know which, and so far you couldn\'t say.');
      return panels.open(P, 'seal');
    }
    if (which === 'heart') return panels.open(P, 'rundown');   // (v23.9; only while it is the mission's: `use`)
    if (which === 'hall') {   // (v23.8) the cooling's controller
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'feedback') return toast(P, campaign.done.includes('feedback') ? 'CONTROLLER · The needle is on the mark. The valve moves a hair, and moves back.' : 'CONTROLLER · A needle that swings past its mark, and back past it, and never stops there.');
      return panels.open(P, 'feedback');
    }
    if (which !== 'relay') return panels.open(P, which);
    if (campaign.done.includes('dark-city')) return toast(P, 'The relay is stable. The emergency circuit is carrying its limited load.');
    panels.open(P, 'relay', relayBuilding().id);
  }
  // (v22.18) the Underlay: you go under at the carrier rack, the world stands still, and you come back up beside it
  const through = () => hasFlag(campaign, 'handshaken');
  const past = () => hasFlag(campaign, 'edge-won');   // (v22.20) the gate is open, and so is the last route
  function under(P) {
    if (past()) Pl.annexSite();
    P.under = goUnder(W.worldSeed(), { through: through(), past: past() }); P.cmds.length = 0; P.vx = P.vy = P.ivx = P.ivy = 0;
    emit(P.id, { t: 'fx', k: 'under' });
    if (!hasFlag(campaign, 'been-under')) { setFlag(campaign, 'been-under'); saveCampaign(); talk.begin('hartley-under', P, { radio: true }); }
    else toast(P, 'THE UNDERLAY · The way up is where you came down.');
  }
  function surface(P, thrown) {
    P.under = null; P.cmds.length = 0; emit(P.id, { t: 'fx', k: 'surface', thrown: !!thrown });
    if (thrown) chime(P, false);
    toast(P, thrown ? 'TRACED · They had all of you for a moment, and threw it out. You are back at the rack.' : 'You come up beside the rack. The clock on it hasn\'t moved.');
  }
  function underInteract(P) {
    const B = P.under, s = underAt(B);
    if (breachNear(P)) return startFight(P, 'player');   // (v22.19)
    if (s === 'up') return surface(P);
    if (!s) return toast(P, 'Nothing here but strands. The way up is where you came down.');
    if (s.host === undefined) return toast(P, s.name === 'THE GATE' && siteWon('edge') ? 'THE GATE · It stands open. The last route starts behind it, and you can hear something running at the other end.' : s.text);
    const con = MISSIONS[campaign.mission]?.console, near = CONSOLES[con]?.near === 'under' ? con : null;
    if (near === 'key' && s.host !== CONSOLES.key.at(W.worldSeed())) return toast(P, `${s.name} · No login file here. It is on the machine you connected to.`);
    if (s.name === 'ANNEX' && near !== 'root') return toast(P, hasFlag(campaign, 'annex-dark') ? 'ANNEX · Nothing answers. The last line it left: STATE, FINISHED.' : hasFlag(campaign, 'rooted') ? 'ANNEX · Its records are open to you. The newest line is from this hour: STATE, NOT FINISHED.' : 'ANNEX · It hums, and it doesn\'t stop.');   // (v22.20)
    if (near === 'root' && s.name !== 'ANNEX') return toast(P, `${s.name} · The machine that runs the jobs is at the end of the last route.`);
    if (!near) return toast(P, through() ? `${s.name} · The line you opened through the old range is still up.` : `${s.name} · It hums.`);
    B.busy = true; B.vx = B.vy = 0; panels.open(P, near, s.host);
  }
  // (v22.3) the civic breaker went too: City Hall goes dark, the fence with it, and the guards know you're here
  const AFTER_TRIP = {
    civic(P, r, reply) {
      setFlag(campaign, 'civic-tripped'); setFeeder(campaign.grid, 'civic', 'dead'); saveCampaign();
      reply({ ok: true, trip: 'civic' }); chime(P, false); startFight(P, 'foe', r.why);
    }
  };
  // (v22.3) the operator's fence is live from Harold's call until the short: walk into it and it throws you back out
  let zapT = 0;
  function updateFenceZap(dt) {
    if ((zapT -= dt) > 0) return;
    const m = campaign.mission; if (m !== 'short' && m !== 'short-fence') return;
    const R = lessonSites().civic; if (!R) return;
    for (const P of players.values()) {
      if (P.vehicle || P.inside || P.riding || P.rail || P.dead) continue;
      if (P.x < R.x + 4 || P.x > R.x + R.w - 4 || P.y < R.y + 4 || P.y > R.y + R.h - 4) continue;
      // inside: back out the nearest side (City Hall's side is its wall)
      const dl = P.x - R.x, dr = R.x + R.w - P.x, db = R.y + R.h - P.y, k = Math.min(dl, dr, db);
      if (k === db) P.y = R.y + R.h + 26; else if (k === dl) P.x = R.x - 26; else P.x = R.x + R.w + 26;
      P.vx = P.vy = 0; hop(P); zapT = 1.5;
      campaign.kit.charge = Math.max(0, campaign.kit.charge - 10);
      emit(P.id, { t: 'fx', k: 'zap' }); toast(P, 'THE FENCE IS LIVE · It throws you back. Short it at its cabinet first.');
    }
  }
  // ---------------------------------------------------------------- the scene (v21.2)
  // Leaving the relay office with the circuit closed starts the current mission's scene: Harold runs
  // up and talks. The sim walks the dialogue graph; the client draws the node it is sent.
  const LEASE_SECONDS = LEASE_DAYS * 1440 / CLOCK_RATE;
  const WAVE_SPEED = 500, WAVE_TIME = 14;   // the front leaves the relay door and speeds up: R = speed·age·(1 + age/6), about 2.3 km by the end
  const clearLine = (x0, y0, x1, y1) => {   // no building or water between two points (a coarse walk)
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 40);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; let hit = W.waterAt(x, y, 10);
      if (!hit) W.buildingsNear(x, y, 60, b => { if (x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8) hit = true; });
      if (hit) return false;
    }
    return true;
  };
  // (v21.32) the blackout's night doesn't end by itself: the clock stands until the Society's power-on
  function clockHeld() { return !hasFlag(campaign, 'powered'); }
  // (v21.32) while Harold runs up and talks, traffic near the conversation pulls up and waits
  const SCENE_HALT_R = 600;
  // (v22.7) the operator's closed street: traffic stops at its barriers (and what is inside stays, as cover) until the win
  function streetClosed(v) { const R = fightSite() || (campaign.mission === 'route-done' && siteOf('switchyard')); return !!R && !!R.street && v.x > R.x - 70 && v.x < R.x + R.w + 70 && v.y > R.y - 70 && v.y < R.y + R.h + 70; }
  function sceneHalts(v) { if (!actor || (actor.mode !== 'run' && actor.mode !== 'talk')) return false; const P = talk.scene && players.get(talk.scene.pid), c = P || actor; return Math.abs(v.x - c.x) < SCENE_HALT_R && Math.abs(v.y - c.y) < SCENE_HALT_R; }
  // (v21.33) the lesson addresses, for {farad} and {ohm} in briefs and lines
  function lessonFill() {
    const S = lessonSites(), a = q => q ? q.address : 'the address Harold gave you', cs = callsignOptions(W.worldSeed());
    const A = campaign.plot.found ? annexPlace() : null;   // (v22.20)
    const G = chapterOf(campaign.mission) === 6 ? cabinPlace() : null;   // (v24.12)
    return { cabinkm: G ? G.km : '?', cabindir: G ? G.dir : 'out', cabinland: G ? G.land : 'the country', annexkm: A ? A.km.toFixed(1) : '?', annexdir: A ? A.dir.toLowerCase() : 'out', annexland: A ? A.land : 'the country', farad: a(S.farad), ohm: a(S.ohm), henry: a(S.henry), plant: a(S.plant), civic: a(S.civic), joule: a(S.joule), exchange: a(S.exchange), switch: a(S.switch), farexchange: a(farSites() && farSites().farex), nextcity: titleCase(nextCity().name) || 'the next city', cablekm: (nextCity().km || 0).toFixed(1), callsign: campaign.callsign || 'Electron', tower: a(chapterOf(campaign.mission) === 6 ? siteOf('tower') : null), cs0: cs[0], cs1: cs[1], cs2: cs[2] };
  }
  // the current objective's world position: the relay office's door, an Electron's door, the substation's gate, a cabinet
  function missionTarget(P) {
    const M = MISSIONS[campaign.mission]; if (!M) return null;
    if (M.fight === 'tower' || M.console === 'seal') { const q = siteOf('tower'); return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v24.11)
    const indoors = M.console === 'feedback' || M.console === 'rundown' || !!FIGHT_SITES[M.fight]?.room; if ((M.markAt === 'annexdoor' || indoors) && inHall(P)) return null;   // (v23.7) you are through it
    if (indoors) { const q = siteOf('annexdoor'); return q ? { x: Math.round(q.x), y: Math.round(q.y) } : null; }   // (v23.8)
    if (M.markAt) { const q = siteOf(M.markAt); return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.13) a place to look at
    if (M.console === 'relay') return relayTarget();
    if (M.console === 'far-splice') { const F = farSites(); return F ? { x: F.farex.x, y: F.farex.y, buildingId: F.farex.buildingId } : null; }   // (v22.7)
    if (M.console === 'service') { const q = lessonSites().switch; return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.16)
    if (M.console === 'query') { const b = Pl.cityHall(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; }   // (v24.10)
    if (rackLesson(M.console) || CONSOLES[M.console]?.near === 'under') { const b = Pl.exchangeSite(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; }   // (v22.5)
    const S = lessonSites(), at = q => q ? { x: Math.round(q.x), y: Math.round(q.y) } : null;
    if (M.meet) return at(M.meetAt ? siteOf(M.meetAt) && siteOf(M.meetAt).meet : S[M.meet]);   // (v22.2) meetAt: somewhere else than their door
    if (M.console === 'continuity') return hasFlag(campaign, 'fence') ? null : at(S.substation && S.substation.gate);   // past the fence, the cable is the guide
    if (M.console === 'resistance') return at(S.cabinets.commerce);
    if (M.console === 'short') return at(S.civic && S.civic.panel);   // (v22.3)
    if (M.console === 'interlock') return at(siteOf('annexpanel'));   // (v23.7)
    if (M.comesTo) return at(siteOf(M.comesTo)?.meet);
    if (M.console === 'teach' || M.fight === 'cabin') return at(siteOf('cabin')?.panel);   // (v24.12)
    if (M.fight && FIGHT_SITES[M.fight]?.under) return at(siteOf('exchange'));   // (v22.19)
    if (M.fight) { const R = siteOf(M.fight); return R ? at(siteWon(M.fight) ? R.panel : R.gate) : M.fight === 'farx' ? at(siteOf('fargate')) : null; }   // (v22.2: any fight's site; v22.7: the town's gate until the far city is built)
    return null;
  }
  // an Electron waits a step out from their door while you are within 150 m; on foot within 9 m, the scene starts
  const MEET_SHOW = 1500, MEET_TALK = 90;
  function meetElectron(M, free) {
    const S = lessonSites(), spot = M.meetAt ? siteOf(M.meetAt) && siteOf(M.meetAt).meet : S[M.meet]; if (!spot) return;
    const st = spot.step ?? 22, sx = spot.x + Math.cos(spot.a) * st, sy = spot.y + Math.sin(spot.a) * st;
    let near = null, nd = Infinity;
    for (const P of players.values()) { if (P.inside) continue; const d = Math.hypot(P.x - sx, P.y - sy); if (d < nd) { nd = d; near = P; } }
    if (!actor && near && nd < MEET_SHOW) {
      actor = { id: M.meet, x: sx, y: sy, a: spot.a, sp: 0, mode: 'wait', home: { x: spot.x, y: spot.y }, pid: near.id };
      // (v22.3) the others stand in a row either side of them, a step back
      const px = -Math.sin(spot.a), py = Math.cos(spot.a), n = (M.crowd || []).length;
      crowd = n ? M.crowd.map((id, i) => { const k = (i < n / 2 ? i - n / 2 : i - n / 2 + 1) * 26; return { id, x: spot.x + Math.cos(spot.a) * 14 + px * k, y: spot.y + Math.sin(spot.a) * 14 + py * k, a: spot.a }; }) : null;
    }
    if (!actor || actor.id !== M.meet) return;
    if (actor.mode === 'wait') {
      if (!near || nd > MEET_SHOW * 1.3) { actor = null; return; }
      actor.pid = near.id;
      if (nd < MEET_TALK && free(near)) { actor.mode = 'talk'; talk.begin(M.scene, near); }
    }
  }
  // (v21.33) where the lesson cabinets are and whether you stand at one (on foot, outdoors)
  const CAB_REACH = 30, FENCE_REACH = 200;
  function lessonConsoleNear(P) {
    const M = MISSIONS[campaign.mission]; if (!M || P.inside || P.vehicle || P.riding) return null;
    const S = lessonSites(), c = M.console === 'continuity' ? S.cabinets.residential : M.console === 'resistance' ? S.cabinets.commerce : M.console === 'short' ? S.civic && S.civic.panel : M.console === 'interlock' ? siteOf('annexpanel') : M.console === 'teach' ? siteOf('cabin')?.panel : M.fight && S[M.fight] && siteWon(M.fight) ? S[M.fight].panel : null;
    return c && Math.hypot(P.x - c.x, P.y - c.y) <= CAB_REACH ? M.console : null;
  }
  function checkFence(P) {
    const M = MISSIONS[campaign.mission]; if (!M || M.console !== 'continuity' || hasFlag(campaign, 'fence')) return;
    const g = lessonSites().substation?.gate;
    if (g && !P.inside && Math.hypot(P.x - g.x, P.y - g.y) < FENCE_REACH) { setFlag(campaign, 'fence'); saveCampaign(); toast(P, 'SUBSTATION · The residential feeder goes underground here. Follow the orange cable markers; the commlink hums louder over the cable.'); }
  }
  // (v22.20) ANNEX, once its place is known: on foot before its fence for the first time, Hartley calls
  const onFoot = P => !P.vehicle && !P.inside && !P.riding && !P.rail && !P.under;
  const atAnnexDoor = P => { const d = Math.hypot(P.x, P.y); if (!onFoot(P) || d < 30000 || d > 80000) return false; const A = Pl.annexSite(); return !!A && Math.hypot(P.x - A.door.x, P.y - A.door.y) < 40; };
  // (v23.7) its door: shut until the interlock is satisfied, and then a door like any other; the hall behind it; Pascal's van
  const annexOpen = () => hasFlag(campaign, 'annex-open'), inHall = P => !!P.inside && !!P.inside.b?.annexHall;
  const vanHere = () => campaign.done.includes('meet-pascal'), atVan = P => { if (!vanHere() || !onFoot(P)) return false; const A = Pl.annexSite(); return !!A && Math.hypot(P.x - A.van.at.x, P.y - A.van.at.y) < 50; };
  const atHeart = P => inHall(P) && Math.hypot(P.ix - Pl.HALL.heart.x, P.iy - Pl.HALL.heart.y) < 26;
  // where the van would take you: from it, to the exchange in the city; from anywhere well away from it, to the field. null: not now
  function liftTo(P) {
    if (!vanHere() || !onFoot(P) || P.dead || P.chute || talk.scene || fights.on) return null;
    if (atVan(P)) return 'city';
    const A = Pl.annexSite(); return A && Math.hypot(P.x - A.x, P.y - A.y) > 4000 ? 'field' : null;
  }
  function lift(P) {
    const to = liftTo(P); if (!to) return false;
    const q = to === 'city' ? W.doorPost(Pl.exchangeSite()) : siteOf('annexvan');
    P.x = q.x + (to === 'city' ? 0 : Math.cos(q.a) * 14); P.y = q.y + (to === 'city' ? 0 : Math.sin(q.a) * 14); P.a = q.a; P.vx = P.vy = 0; hop(P); chime(P);
    toast(P, to === 'city' ? 'PASCAL\'S VAN · Down off the fields and into town. Pascal sets you down at the exchange.' : 'PASCAL\'S VAN · Out past the last street lamp and over the fields. You can hear it before you see it.');
    return true;
  }
  function vanSolid(P) {   // the van stands in the way of someone on foot
    if (!vanHere() && MISSIONS[campaign.mission]?.meetAt !== 'annexvan') return;
    if (!onFoot(P) || Math.hypot(P.x, P.y) < 30000) return;
    const V = Pl.annexSite()?.van.at; if (!V || Math.abs(P.x - V.x) > 60 || Math.abs(P.y - V.y) > 60) return;
    const c = Math.cos(V.a), s = Math.sin(V.a), { L, W: wide } = Pl.VAN, u = (P.x - V.x) * c + (P.y - V.y) * s, v = -(P.x - V.x) * s + (P.y - V.y) * c, hu = L / 2 + 4, hv = wide / 2 + 4;
    if (Math.abs(u) >= hu || Math.abs(v) >= hv) return;
    const eu = hu - Math.abs(u), ev = hv - Math.abs(v), nu = eu < ev ? Math.sign(u || 1) * hu : u, nv = eu < ev ? v : Math.sign(v || 1) * hv;
    P.x = V.x + nu * c - nv * s; P.y = V.y + nu * s + nv * c;
  }
  // (v24.12) the small machine on its street, from the last scene on; and Gilbert's things, which you can't walk through
  const streetKept = () => campaign.done.includes('same-porch');
  const atStreet = P => { if (!streetKept() || !onFoot(P)) return false; const q = siteOf('street'); return !!q && Math.hypot(P.x - q.x, P.y - q.y) < 30; };
  function seeStreet(P) {
    if (campaign.mission === 'one-street') { const text = completeMission(campaign, 'one-street'); saveCampaign(); chime(P); toast(P, text); }
    else toast(P, 'PURPOSE: LEARN TO KEEP THEM LIT, AND ASK. STATE: LISTENING. Ohm looks up, and nods, and looks back at it.');
    return true;
  }
  function yardSolid(P) {
    if (!onFoot(P) || fights.on || chapterOf(campaign.mission) !== 6) return;
    const C = Pl.cabinSite(); if (!C || Math.abs(P.x - C.x) > 300 || Math.abs(P.y - C.y) > 300) return;
    const Y = siteOf('cabin'), out = r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, hu = r.w / 2 + 3, hv = r.h / 2 + 3, u = P.x - cx, v = P.y - cy; if (Math.abs(u) >= hu || Math.abs(v) >= hv) return; if (hu - Math.abs(u) < hv - Math.abs(v)) P.x = cx + Math.sign(u || 1) * hu; else P.y = cy + Math.sign(v || 1) * hv; };
    for (const p of Y.parts) if (p.kind !== 'van' || campaign.mission === 'stand-by') out(p);
    if (!campaign.done.includes('same-porch')) out({ x: Y.machine.x - 5, y: Y.machine.y - 5, w: 10, h: 10 });
  }
  function checkHall(P) {   // the call that comes once you are inside
    if (!talk.scene && inHall(P)) talk.begin(MISSIONS[campaign.mission].scene, P, { radio: true });
  }
  function checkAnnex(P) {
    if (talk.scene || !onFoot(P) || hasFlag(campaign, 'annex-seen')) return;
    const A = annexPlace(); if (!A || Math.hypot(P.x - A.x, P.y - A.y) > 500) return;
    setFlag(campaign, 'annex-seen'); saveCampaign(); talk.begin('hartley-call-there', P, { radio: true });
  }
  // ---------------------------------------------------------------- fights (v22.0, combat.js)
  // The regional substation (lesson 3): its guards stand at their posts until one sees you (they move first) or you
  // breach the gate with E (you do). Then the world freezes: only the fight's turns run, paced so the client can show
  // each move and shot. Won: the yard stays quiet and the hut's panel opens. Lost: you wake at Henry's door. Fled
  // (from the grid's edge): the guards go back to their posts. Online play doesn't start fights (multiplayer is parked).
  // (v22.2) the places a fight can be, by the mission's `fight`: lesson 3's yard and lesson 4's plant
  const FIGHT_SITES = {
    raid: { wake: 'henry', who: 'Henry', won: 'THE YARD IS QUIET · The guards are stunned and the drones are down. Get to the control hut\'s panel.' },
    plant: { wake: 'farad', who: 'Farad', won: 'THE PLANT IS QUIET · The guards are stunned, the drones and the jammer are down. Get to the transformer bay\'s panel.' },
    civic: { wake: 'joule', who: 'Joule', won: 'THE PLAZA IS QUIET.' },   // (v22.3: the win is the mission; its toast says the rest)
    farx: { wake: 'fargate', who: 'Baud', where: 'beside Baud at the edge of town', won: 'THE STREET IS QUIET.' },   // (v22.7)
    switchyard: { wake: 'switchmeet', who: 'Shannon', where: 'beside Shannon, down the street', won: 'THE FORECOURT IS QUIET.' },   // (v22.16)
    edge: { under: 'edge', won: 'THE GATE IS QUIET.' },   // (v22.19) in the Underlay, before the corporation's gate
    hall: { room: true, wake: 'annexvan', who: 'Pascal', where: 'beside Pascal\'s van', won: 'THE FLOOR IS QUIET.' },   // (v23.8) in ANNEX's hall
    racks: { room: true, wake: 'annexvan', who: 'Pascal', where: 'beside Pascal\'s van', won: 'THE AISLE IS CLEAR.' },   // (v23.9)
    tower: { room: true, tower: true, wake: 'steps', who: 'Candela', where: 'on City Hall\'s steps, beside Candela', won: 'THE FLOOR IS QUIET.' },   // (v24.11) the corporation's floor, among its desks
    // (v24.12) Gilbert's yard: a defence. `defend`: it begins when you say so, by the machine, and the machine must stand; `rally`: the charge you get back between the waves
    cabin: { defend: true, rally: 40, wake: 'cabinwake', who: 'Gilbert', where: 'on Gilbert\'s step', won: 'THE FIELD IS QUIET.' },
    warden: { under: 'annex', won: 'THE WARDEN IS DOWN.' }   // (v22.20) and at the end of the last route
  };
  const TOPPED = { Candela: 'Candela has', Gilbert: 'Gilbert has', Henry: 'He\'s', Farad: 'She\'s', Joule: 'Joule has', Baud: 'Baud has', Pascal: 'Pascal has', Shannon: 'Shannon has' };
  let raidCool = false, raidDown = null, chargeT = 0;   // raidDown: { key, list }
  const siteWon = key => hasFlag(campaign, key + '-won');
  const fightKey = () => { const M = MISSIONS[campaign.mission]; return M && M.fight && FIGHT_SITES[M.fight] ? M.fight : null; };
  const fightSite = () => { const k = fightKey(); return k && !siteWon(k) && !FIGHT_SITES[k].under && !FIGHT_SITES[k].room ? siteOf(k) : null; };
  const hallFight = P => { const k = fightKey(); return k && FIGHT_SITES[k].room && !siteWon(k) && (FIGHT_SITES[k].tower ? inTower(P) : inHall(P)) ? FIGHT_SITES[k].tower ? Pl.towerFloor(P.inside.I) : Pl.hallSite(P.inside.I, k) : null; };
  const inTower = P => !!P.inside?.I?.utilityCloset?.archive;   // (v24.11)   // (v23.8)
  const underFight = P => { const k = fightKey(); return P.under && k && FIGHT_SITES[k].under && !siteWon(k) ? matSite(P.under.U, FIGHT_SITES[k].under) : null; };   // (v22.19)
  let raidGrid = null;   // the yard's static grid (posts and parts only), for spotting before a fight starts
  const fightGrid = (R, cars) => groundAt(R.cx, R.cy, (x, y) => raidSolid(R, x, y), cars);
  function startFight(P, first, why = null) {
    if (P.under) return startUnder(P, first);
    if (P.inside) return startHall(P, first);
    const R = fightSite(); if (!R || fights.on) return;
    const ground = fightGrid(R, true);
    if (FIGHT_SITES[fightKey()].defend) return startDefence(P, R, ground);
    fights.begin(P, { key: fightKey(), ground, first, fighters: lineUp(ground, P, { charge: campaign.kit.charge, tools: campaign.kit.tools.slice() }, R.posts) });
    toast(P, why || (first === 'player' ? 'BREACH · You go in first. Everything else holds still.' : 'SPOTTED · The guards have seen you. Everything else holds still.'));
  }
  // (v24.12) a defence: the machine stands on your side, and the second wave's squares are found now
  function startDefence(P, R, ground) {
    const you = { charge: campaign.kit.charge, tools: campaign.kit.tools.slice() }, friends = [{ id: 'm1', kind: 'keep', x: R.machine.x, y: R.machine.y }], line = L => lineUp(ground, P, you, L, { friends });
    fights.begin(P, { key: 'cabin', ground, first: 'player', fighters: line(R.posts), waves: R.waves.map(L => line(L).filter(f => f.side === 'foe')), rally: FIGHT_SITES.cabin.rally });
    toast(P, 'THEY ARE COMING · Don\'t let them reach the machine. Everything else holds still.');
  }
  // (v22.19) a fight in the Underlay: the corporation's mat is the grid, everything off it a drop. You fight with the deck's
  // programs (the same rules as your tools, all four of them, full), and what they have traced of you is off your health.
  const UNDER_TOOLS = ['arc', 'baton', 'pulse', 'coil'];
  function startUnder(P, first) {
    const R = underFight(P); if (!R || fights.on) return;
    const B = P.under, G = { ox: R.ox, oy: R.oy, z: R.z, grid: buildGrid(R.ox, R.oy, R.solid) };
    const exits = []; for (let y = 0; y < FN; y++) for (let x = 0; x < FN; x++) { const c = cellCentre(G, x, y); if (G.grid[fIdx(x, y)] === 0 && Math.hypot(c.x - R.gate.x, c.y - R.gate.y) < 26) exits.push(fIdx(x, y)); }
    const you = { charge: CHARGE_MAX, tools: UNDER_TOOLS.slice(), hp: Math.max(1, Math.round(FKINDS.player.hp * (1 - B.trace / 100))) };
    fights.begin(P, { key: fightKey(), name: R.id, ground: G, first, exits, tag: R.id, fighters: lineUp(G, B, you, R.posts, { exact: true }) });
    toast(P, first === 'player' ? 'YOU GO IN FIRST · Everything else holds still.' : 'THEY SEE YOU · Everything else holds still.');
  }
  // (v23.8) a fight on the floor of ANNEX's hall: its machines and pumps are the cover, and the door is the way out
  let hallGrid = null, hallDown = [], downAt = null;   // downAt: the fight they fell in
  const hallGround = R => R.grid ? R : (hallGrid ||= { ox: R.ox, oy: R.oy, z: 0, grid: buildGrid(R.ox, R.oy, R.solid) });   // (the same in every world)
  function startHall(P, first) {
    const R = hallFight(P); if (!R || fights.on) return;
    const G = hallGround(R), exits = []; for (let y = 0; y < FN; y++) for (let x = 0; x < FN; x++) { const c = cellCentre(G, x, y); if (G.grid[fIdx(x, y)] === 0 && Math.hypot(c.x - R.door.x, c.y - R.door.y) < 26) exits.push(fIdx(x, y)); }
    fights.begin(P, { key: fightKey(), ground: G, first, exits, fighters: lineUp(G, { x: P.ix, y: P.iy, a: P.ia || 0 }, { charge: campaign.kit.charge, tools: campaign.kit.tools.slice() }, R.posts) });
    toast(P, first === 'player' ? 'YOU GO IN FIRST · Everything else holds still.' : 'THEY HAVE SEEN YOU · Everything else holds still.');
  }
  function updateHall() {
    for (const P of players.values()) { const R = !fights.on && !talk.scene && hallFight(P); if (R && spotted(hallGround(R), R.posts, P.ix, P.iy, POST_SIGHT)) return startHall(P, 'foe'); }
  }
  function endUnder(P, F, me, key) {
    const B = P.under, res = F.result; broadcast({ t: 'fx', k: 'fight-end', result: res });
    if (res === 'lost') return surface(P, true);
    B.trace = Math.min(75, 100 * (1 - me.hp / me.max)); B.calm = 0;   // what they got of you, falling again
    if (res === 'won') { setFlag(campaign, key + '-won'); for (const L of B.U.links) if (L.b === 'annex' && past()) L.open = true; const text = completeMission(campaign, campaign.mission); saveCampaign(); chime(P); return toast(P, text || FIGHT_SITES[key].won); }
    const R = matSite(B.U, FIGHT_SITES[key].under); B.x = R.back.x; B.y = R.back.y; stepUnder(P, { f: 0, s: 0 }, 0);
    toast(P, 'You slip back onto the bundle. They stay where they are. Come back when you\'re ready.');
  }
  function endFight(P, { F, me, key }) {
    if (P.under) return endUnder(P, F, me, key);   // (v22.19)
    const X = FIGHT_SITES[key], R = X?.room || siteOf(key);
    campaign.kit.charge = Math.max(0, Math.min(CHARGE_MAX, me ? me.charge : campaign.kit.charge));
    const res = F.result;
    if (!R || !X) return;
    if (res === 'won') {
      setFlag(campaign, key + '-won');
      if (X.room) downAt = key, hallDown = F.fighters.filter(f => f.side === 'foe').map(f => { const c = cellCentre(F, f.cx, f.cy); return { id: f.id, kind: f.kind, x: c.x, y: c.y }; }); else raidDown = { key, list: F.fighters.filter(f => f.side === 'foe').map(f => { const c = cellCentre(F, f.cx, f.cy); return { id: f.id, kind: f.kind, x: Math.round(c.x), y: Math.round(c.y) }; }) };
      const M = MISSIONS[campaign.mission], text = M && M.fight === key && !M.console ? completeMission(campaign, campaign.mission) : null;   // (v22.3) a fight that is the whole job
      saveCampaign(); chime(P);
      toast(P, text || X.won);
    } else if (res === 'lost') {
      const H = siteOf(X.wake), loss = Math.min(P.cash, Math.max(0, Math.round(P.cash * .1)));
      P.cash -= loss; P.dirty = true; campaign.kit.charge = CHARGE_MAX; saveCampaign();
      P.inside = null; if (H) { P.x = H.x + Math.cos(H.a) * 26; P.y = H.y + Math.sin(H.a) * 26; P.a = H.a; } hop(P);
      chime(P, false);
      if (X.defend && me && !me.down) toast(P, 'THE MACHINE WENT DOWN · They had a hand on it when Gilbert came out with a kettle and a great deal to say. It is running again, and they will be back. Gilbert has topped up your charge. Try again.');
      else toast(P, `KNOCKED OUT · You wake up ${X.where || `at ${X.who}'s door`} with a headache${loss ? ` and $${loss} lighter` : ''}. ${TOPPED[X.who] || 'They\'ve'} topped up your charge. Try again.`);
    } else if (X.room) {
      saveCampaign(); engine.leaveBuilding(P); toast(P, 'You are out of the door, and nothing comes after you. They stay where they are. Come back when you\'re ready.');
    } else {
      raidCool = true; saveCampaign();
      toast(P, X.defend ? 'You slip away into the field, and they stop at the wall. Gilbert has the door shut and the machine behind it. Come back when you\'re ready.' : 'You slip away. The guards go back to their posts. Come back when you\'re ready.');
    }
    if (res !== 'lost') hop(P);
    broadcast({ t: 'fx', k: 'fight-end', result: res });
  }
  // spotting: a guard or drone at its post that can see you within 7 squares (not yet alert, they watch about 10 m:
  // you can reach the gate unseen), on foot within 50 m of the yard
  const POST_SIGHT = 7;
  function updateRaid(dt) {
    const R = fightSite(); if (!R || FIGHT_SITES[fightKey()].defend) return;
    for (const P of players.values()) {
      if (P.inside || P.rail || P.riding || P.dead || (R.street && P.vehicle)) continue;   // (v22.7) the closed street: on foot only
      const d = Math.hypot(P.x - R.cx, P.y - R.cy);
      if (raidCool) { if (d > 600) raidCool = false; continue; }
      if (d > 500) continue;
      if (!raidGrid || raidGrid.seed !== W.worldSeed() || raidGrid.key !== fightKey()) raidGrid = { seed: W.worldSeed(), key: fightKey(), ...fightGrid(R, false) };
      // unalerted, they watch the yard: walk in without breaching and they see you; outside the fence or in the gate, never
      if (P.x < R.x + 6 || P.x > R.x + R.w - 6 || P.y < R.y + 6 || P.y > R.y + R.h - 6 || Math.hypot(P.x - R.door.x, P.y - R.door.y) < 20) continue;
      if (spotted(raidGrid, R.posts, P.x, P.y, POST_SIGHT)) { startFight(P, 'foe'); return; }
    }
  }
  // at the gate on foot, E breaches it: the fight starts with you
  function breachNear(P) {
    if (P.under) { const R = underFight(P); return !!R && !fights.on && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) < 50; }   // (v22.19) at the end of the red bundle
    if (P.inside) { const R = hallFight(P); return !!R && !fights.on && !talk.scene && Math.hypot(P.ix - R.gate.x, P.iy - R.gate.y) < 36; }   // (v23.8) a few steps in from the door
    const R = fightSite(); if (!R || P.vehicle || P.inside || P.riding || fights.on) return false;
    if (R.machine) return !P.dead && !talk.scene && Math.hypot(P.x - R.machine.x, P.y - R.machine.y) < 34;   // (v24.12)
    return Math.hypot(P.x - R.door.x, P.y - R.door.y) < 120;
  }
  // charge refills at a lit street lamp (any feeder live): 25 a second within 3 m of its post
  function updateCharge(dt) {
    if ((chargeT -= dt) > 0) return; chargeT = .5;
    if (!campaign.kit.tools.length || campaign.kit.charge >= CHARGE_MAX || !Object.values(grid.feeders).includes('live')) return;
    for (const P of players.values()) {
      if (P.vehicle || P.inside || P.riding) continue;
      for (const L of W.lamps) if (Math.abs(L.x - P.x) < 30 && Math.abs(L.y - P.y) < 30 && Math.hypot(L.x - P.x, L.y - P.y) < 30) {
        const was = campaign.kit.charge; campaign.kit.charge = Math.min(CHARGE_MAX, was + 12.5);
        if (campaign.kit.charge >= CHARGE_MAX && was < CHARGE_MAX) { toast(P, 'CHARGE FULL · 100'); saveCampaign(); }
        break;
      }
    }
  }
  // (v22.15) in a scene, on foot: first out to the spot (Harold's: clear of the building), then turned to face them
  function leads(P) { return !!talk.scene && !talk.scene.radio && talk.scene.pid === P.id && !!actor && (actor.mode === 'run' || actor.mode === 'talk') && !P.vehicle && !P.inside && !P.riding && !P.dead && !P.rail; }
  function leadPlayer(P, dt) {
    let S = talk.scene.spot; const d = S ? Math.hypot(S.x - P.x, S.y - P.y) : 0;
    if (S && (d < 4 || (talk.scene.walkT = (talk.scene.walkT || 0) + dt) > 4)) S = talk.scene.spot = null;
    stepPlayer(P, S ? { ...NEUTRAL_CMD, turn: true, f: Math.max(.35, Math.min(1, d / 14)), h: Math.atan2(S.y - P.y, S.x - P.x) }
      : { ...NEUTRAL_CMD, turn: true, face: Math.hypot(P.vx, P.vy) < 10, h: Math.atan2(actor.y - P.y, actor.x - P.x) }, dt, hooksFor(P));
  }
  // out from the wall you stand by: to the kerb and a few steps along the pavement (it is 2 to 3 m wide), never into the road
  function sceneSpot(P) {
    const room = (x, y) => { const z = W.terrainHeight(x, y); for (let r = 8; r < 48; r += 5) for (let k = 0; k < 12; k++) if (W.solidAt(x + Math.cos(k * Math.PI / 6) * r, y + Math.sin(k * Math.PI / 6) * r, 4, 4, z, 2)) return r; return 48; };
    const inRoad = (x, y) => { const s = W.nearestRoadSample(x, y, 200); return !!s && Math.hypot(s.x - x, s.y - y) < W.halfAt(W.roadPaths[s.ri], s.s) + 2; };
    let best = null, bs = room(P.x, P.y); if (bs >= 38) return null;   // out in the open already
    // (v22.17) in front of a tower's porch the kerb is a step away: then along the pavement, past the glass
    for (const offs of [[0, .3, -.3, .6, -.6, .9, -.9, 1.1, -1.1, 1.25, -1.25], [1.4, -1.4, 1.5, -1.5, Math.PI / 2, -Math.PI / 2]]) { if (best) break; for (const off of offs) for (let d = 12; d <= 60; d += 4) {
      const a = (P.a || 0) + off, x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
      let ok = true; for (let t = 8; ok && t <= d; t += 8) { const qx = P.x + Math.cos(a) * t, qy = P.y + Math.sin(a) * t; if (W.solidAt(qx, qy, 4, 4, W.terrainHeight(qx, qy), 2)) ok = false; }
      if (!ok || inRoad(x, y) || !clearLine(P.x, P.y, x, y)) continue;
      const s = room(x, y) - Math.abs(d - 40) * .25; if (s > bs) { bs = s; best = { x, y }; }
    } }
    return best;
  }
  function startScene(P) {
    const M = MISSIONS[campaign.mission], D = M && DIALOGUES[M.scene]; if (!D) return;
    // where Harold comes from: the first direction with a clear run to the player, starting from the street
    const spot = sceneSpot(P), O = spot || P;
    let from = null;
    for (const dist of [800, 500, 280]) {
      for (let k = 0; k < 8 && !from; k++) {
        const ang = (P.a || 0) + Math.PI / 2 + k * Math.PI / 4 * (k % 2 ? -1 : 1), x = O.x + Math.cos(ang) * dist, y = O.y + Math.sin(ang) * dist;
        const c = ang + Math.PI + .61;   // (v24.12) at the cabin, from where the scene's camera (conversation.js: opposite him, a little to one side) has the house out of its way
        if (clearLine(O.x, O.y, x, y) && (!M.comesTo || clearLine(O.x, O.y, O.x + Math.cos(c) * 170, O.y + Math.sin(c) * 170))) from = { x, y, ang };
      }
      if (from) break;
    }
    if (!from) from = { x: O.x + 200, y: O.y, ang: 0 };
    actor = { id: 'harold', x: from.x, y: from.y, a: Math.atan2(P.y - from.y, P.x - from.x), sp: FOOT_RUN, mode: 'run', home: { x: from.x, y: from.y } };
    talk.open(M.scene, P, { spot });
  }
  function powerOn() {
    const R = relayTarget();
    if (!grantLease(campaign, LEASE_SECONDS)) return;
    wave = { x: R ? R.x : 0, y: R ? R.y : 0, age: 0 };
    saveCampaign(); emit(talk.scene.pid, { t: 'fx', k: 'surge' });
  }
  function sceneEnded(id) {
    if (id === 'same-porch') actor = null;   // (v24.12) he stays: the page draws them both there from now on
    if (actor && actor.mode !== 'wait') actor.mode = 'leave';   // (v23.7: a call can end while someone waits for you)
    const M = MISSIONS[campaign.mission];
    if (M && M.scene === id) {
      const text = completeMission(campaign, campaign.mission);
      saveCampaign(); if (text) notice(fillText(text, lessonFill()));
    }
  }
  function updateScene(dt) {
    if (wave) { wave.age += dt; if (wave.age > WAVE_TIME) wave = null; }
    // the lease: counted in the sim's own seconds, so the T key's hour skips don't spend it
    const ev = tickLease(campaign, dt);
    if (ev === 'expired') { expireLease(campaign); saveCampaign(); notice('THE LEASE HAS RUN OUT · The Society\'s backup trickle is all that is left. The lights are going down.'); }
    else if (ev === 'warn-day') { saveCampaign(); notice('BORROWED POWER · One game day left on the lease.'); }
    else if (ev === 'warn-hours') { saveCampaign(); notice('BORROWED POWER · Six hours left. The corporation is closing in.'); }
    else if (campaign.lease && (leaseSaveT -= dt) <= 0) { leaseSaveT = 15; saveCampaign(); }
    const M = MISSIONS[campaign.mission];
    const free = P => !P.inside && !P.vehicle && !P.riding && !P.dead && !P.rail;
    if (!talk.scene && !actor && M && M.scene && !M.meet && !M.call && !M.enter) {   // on the street, on foot, with the circuit closed: Harold comes
      const at = M.comesTo && siteOf(M.comesTo);   // (v24.12) only there, and when you have put the panel away
      for (const P of players.values()) if (free(P) && (!M.comesTo || (at && (comeT += dt) > 3.5 && Math.hypot(P.x - at.meet.x, P.y - at.meet.y) < 260))) { comeT = 0; startScene(P); break; }
    }
    if (!talk.scene && M && M.call) {   // (v21.33) a commlink call, a little while after the last job: on foot, or stopped
      if ((callT += dt) >= M.call) for (const P of players.values()) if (!P.dead && !P.rail && (!P.inside || inHall(P) || inTower(P)) && (!P.vehicle || Math.abs(P.vehicle.speed) < 10)) { callT = 0; talk.begin(M.scene, P, { radio: true }); break; }
    } else callT = 0;
    if (!talk.scene && M && M.meet && !campaign.done.includes(campaign.mission)) meetElectron(M, free);
    if (!actor) crowd = null;
    else if (crowd) { const Q = players.get(actor.pid); if (Q) for (const c of crowd) c.a = Math.atan2(Q.y - c.y, Q.x - c.x); }
    if (M && M.console === 'continuity') for (const P of players.values()) checkFence(P);
    if (campaign.mission === 'out-there' || campaign.mission === 'meet-pascal') for (const P of players.values()) checkAnnex(P);   // (v22.20)
    if (M && M.enter) for (const P of players.values()) checkHall(P);   // (v23.7)
    if (talk.scene && talk.scene.radio) {   // nobody walks up; a 'wait' node still plays out
      if (!players.get(talk.scene.pid)) talk.drop(); else talk.hold(dt);
    }
    if (!actor) return;
    const P = talk.scene ? players.get(talk.scene.pid) : null;
    if (talk.scene && !P) { talk.drop(); actor.mode = 'leave'; }
    if (P && leads(P)) leadPlayer(P, dt);
    if (actor.mode === 'run' && P) {
      const dx = P.x - actor.x, dy = P.y - actor.y, d = Math.hypot(dx, dy);
      if (d < 70) { actor.mode = 'talk'; actor.sp = 0; const D = DIALOGUES[talk.scene.id]; talk.enter((hasFlag(campaign, 'powered') && D.resume) || D.start); }
      else { const s = Math.min(d, FOOT_RUN * dt); actor.x += dx / d * s; actor.y += dy / d * s; actor.a = Math.atan2(dy, dx); actor.sp = FOOT_RUN; }
    } else if (actor.mode === 'talk' && P) {
      actor.a = Math.atan2(P.y - actor.y, P.x - actor.x);
      talk.hold(dt);
    } else if (actor.mode === 'wait') {
      // (v21.33) an Electron at the door: turns to face you as you come
      const Q = players.get(actor.pid); if (Q) actor.a = Math.atan2(Q.y - actor.y, Q.x - actor.x);
    } else if (actor.mode === 'leave') {
      const dx = actor.home.x - actor.x, dy = actor.home.y - actor.y, d = Math.hypot(dx, dy);
      if (d < 30) actor = null; else { const s = FOOT_RUN * dt; actor.x += dx / d * s; actor.y += dy / d * s; actor.a = Math.atan2(dy, dx); actor.sp = FOOT_RUN; }
    }
  }

  // ---------------------------------------------------------------- the engine's hooks
  // commands: under, they walk the strands; (v22.15) in a scene the sim walks and turns you, whatever keys arrive
  function commands(P) {
    if (P.under) { const held = talk.scene && talk.scene.pid === P.id; for (const c of P.cmds) { if (!held) stepUnder(P, c, c.dt); P.ack = c.q; } return true; }
    if (!leads(P)) return false;
    for (const c of P.cmds) P.ack = c.q;
    return true;
  }
  function interact(P) {
    if (fights.on) return true;
    if (P.under) { underInteract(P); return true; }
    if (breachNear(P)) { startFight(P, 'player'); return true; }
    if (atVan(P)) return lift(P);   // (v23.7)
    if (atStreet(P)) return seeStreet(P);   // (v24.12)
    if (atAnnexDoor(P) && !annexOpen()) { toast(P, 'A steel door with no handle on this side, and no bell. Something behind it hums, and it doesn\'t stop.'); return true; }   // (v22.20)
    return false;
  }
  function use(P) {
    if (atHeart(P) && MISSIONS[campaign.mission]?.console !== 'rundown') { toast(P, hasFlag(campaign, 'annex-dark') ? 'The screen is dark, and the case is cold. PURPOSE: LEARN TO KEEP THEM LIT. You can still see where the letters were.' : 'A screen with no keys. PURPOSE: nothing. STATE: NOT FINISHED. The hour under it changes while you read.'); return true; }   // (v23.7)
    const c = P.inside ? consoleNear(P) : lessonConsoleNear(P); if (!c) return false; openConsole(P, c); return true;
  }
  const doorText = (P, b, I) => Pl.same(b, relayBuilding()) ? `${I.label} · The municipal relay is somewhere in the back rooms.` : Pl.same(b, Pl.cityHall()) && campaign.done.includes('records') ? 'CITY HALL · The records room is one of the rooms along the back.' : Pl.isExchange(b) ? 'TELEPHONE EXCHANGE · The carrier rack is in the back room.' : inTower(P) && campaign.done.includes('first-electron') ? 'THE CORPORATION · Desks, and the lights turned low. The records room is one of the rooms along the back.' : inSwitch(P) ? 'SWITCHING CENTRE · The server room is in the back corner.' : b.annexHall ? 'ANNEX · It is warm in here, and very loud, and nobody is at any of it.' : null;
  const noSkip = P => P.under ? 'There is no clock down here.' : clockHeld() ? 'The night holds. Nothing moves the clock until the power comes back.' : null;
  function holdsWorld(dt) {
    if (fights.on) { fights.tick(dt); return true; }   // (v22.0) a fight freezes the world: only its turns run
    for (const P of players.values()) if (P.under) {   // (v22.18) nor does it while you are under
      processPlayer(P); if (!P.under || (talk.scene && talk.scene.pid === P.id)) return true;
      if (tickUnder(P.under, dt)) surface(P, true);
      else if (P.under.on !== 'exchange') { const R = underFight(P); if (R && P.under.on === R.id && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) > 34) startFight(P, 'foe'); }   // (v22.19) onto their mat
      return true;
    }
    return false;
  }
  function tick(dt) { for (const P of players.values()) { vanSolid(P); yardSolid(P); } updateScene(dt); updateRaid(dt); updateHall(); updateCharge(dt); updateFenceZap(dt); }
  function status(P, st) {
    const id = P.id;
    st.campaign = campaignSummary(campaign, missionTarget(P), lessonFill());
    if (campaign.plot.found) { const A = annexPlace(); if (A) st.campaign.annex = { x: A.x, y: A.y }; }   // (v22.20) for the map; the rest of the plot stays here
    if (atAnnexDoor(P)) { if (!annexOpen()) st.steelDoor = 'shut'; else if (W.doorAtPoint(P.x, P.y, 16, P.z)?.b.annexHall) st.steelDoor = 'open'; }
    if (atHeart(P)) st.heart = MISSIONS[campaign.mission]?.console === 'rundown' ? 'open' : true; else if (inHall(P) && consoleNear(P) === 'hall') st.loop = MISSIONS[campaign.mission]?.console === 'feedback' ? 'open' : 'look';   // (v23.8)
    if (inHall(P) || inTower(P)) { const R = hallFight(P), list = R ? R.posts : inTower(P) === (downAt === 'tower') ? hallDown : []; if (list.length && !fights.on) st.hall = { up: !!R, list: list.map(q => ({ id: q.id, kind: q.kind, x: q.x, y: q.y })) }; }
    if (atStreet(P)) st.street = campaign.mission === 'one-street' ? 'new' : 'kept';   // (v24.12)
    if (vanHere()) st.lift = { to: liftTo(P), at: atVan(P) };   // (v23.7)
    { const M = MISSIONS[campaign.mission]; if (M && M.console === 'continuity' && hasFlag(campaign, 'fence')) st.campaign.cable = Math.round(Math.min(9999, cableDistance(P.x, P.y))); }
    if (wave) st.campaign.wave = { x: wave.x, y: wave.y, age: +wave.age.toFixed(2), speed: WAVE_SPEED, time: WAVE_TIME };
    if (actor) st.actors = [{ id: actor.id, x: Math.round(actor.x), y: Math.round(actor.y), a: +actor.a.toFixed(3), sp: Math.round(actor.sp), m: actor.mode }, ...(crowd || []).map(c => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), a: +c.a.toFixed(3), sp: 0, m: 'crowd' }))];
    if (P.under) { const B = P.under, s = underAt(B); st.under = { trace: Math.round(B.trace), seen: B.seen, on: B.U.mats.find(m => m.id === B.on)?.name || 'A BUNDLE', at: s === 'up' ? 'up' : s ? s.name : null, open: !!s && s.host !== undefined && (con => con === 'handshake' || ((con === 'key' || con === 'root') && s.host === CONSOLES[con].at(W.worldSeed())))(MISSIONS[campaign.mission]?.console), guards: (underFight(P) || {}).id || null }; }   // (v22.18)
    { const S = talk.view(P); if (S) st.scene = S; }
    { const V = fights.view(P); if (V) st.combat = V; }   // (v22.0)
    { const k = fightKey(); if (k) { st.campaign.raid = siteWon(k) ? 'won' : 'guarded'; st.campaign.fightAt = k; if (raidDown && raidDown.key === k) st.raidDown = raidDown.list; if (breachNear(P)) st.breach = true; } }   // (v22.2: `raid` is the current site's state)
  }

  return {
    service: id => ({ state: serviceState(grid, id), why: NO_POWER[id] || '' }),
    commands, interact, use, doorText, noSkip, clockHeld, holdsWorld, tick, status,
    trafficStops: v => sceneHalts(v) || streetClosed(v), away: P => !!P.under,
    spares: P => !!(P.under || talk.scene || fights.on),   // (v25.15) no blast in the middle of a scene or a fight
    // (v23.2) what the client's half sends
    action(P, m) {
      if (m.t === 'console') panels.answer(P.id, m.id, m.rot); else if (m.t === 'scene') talk.choose(P.id, m.i | 0); else if (m.t === 'combat') fights.act(P.id, m.a); else if (m.t === 'lift') lift(P); else return false;
      return true;
    },
    save: saveCampaign,
    // the story's own calls, by a player's id where one acts
    calls: {
      consoleSolve: panels.answer, sceneChoose: talk.choose, combatAct: fights.act, saveCampaign,   // (v22.10) the client saves when the page is hidden or closed, too
      openConsole: (id, which) => { const P = players.get(id); if (P) openConsole(P, which); },   // (v22.11) the browser smoke test opens each panel
      startFight: (id, first = 'player') => { const P = players.get(id); if (P) startFight(P, first); },
      get campaign() { return campaign; }, get fight() { return fights.now; }
    }
  };
}

export const BLACKOUT = { id: 'blackout', name: 'The Blackout', api: 1, world: Pl.PLACES, createSim: createStory };

// opts: the engine's, with `campaign` (a saved one, or null) and `onCampaign` (called with each save)
export const createSim = (opts = {}) => createEngine({ ...opts, cartridge: BLACKOUT, saved: opts.campaign, onSave: opts.onCampaign });
