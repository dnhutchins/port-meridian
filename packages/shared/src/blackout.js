// The Blackout: the story's half of the simulation (v23.0; before that it was inside sim.js). It is the cartridge the
// engine loads (docs/CARTRIDGE-DESIGN.md): the campaign and its power grid, the consoles, the conversations, the fights,
// the lease and the Underlay. The engine asks it at its hooks (the object at the end); it uses the engine through `engine`.
//
// `createSim` here is the engine's with this cartridge in it and the story's calls on it: the game and the tests use that one.
import * as W from './world.js';
import * as Pl from './blackout-places.js';
import { createSim as createEngine, CLOCK_RATE } from './sim.js';
import { stepPlayer, NEUTRAL_CMD, FOOT_RUN } from './physics.js';
import { serviceState, setFeeder } from './grid.js';
import { createCampaign, completeMission, campaignSummary, CONSOLE_REACH, MISSIONS, LEASE_DAYS, grantLease, tickLease, expireLease, hasFlag, setFlag, setCallsign, fillText } from './campaign.js';
import { DIALOGUES, dialogueNode, nodeView } from './dialogue.js';
import { lessonSites, cableDistance, raidSolid, callsignOptions, nextCity, titleCase, siteOf, farSites, annexPlace } from './lessons.js';
import { goUnder, stepUnder, tickUnder, underAt, matSite, TRACE } from './underlay.js';   // (v22.18)
import { CONSOLES, rackLesson, lostText } from './consoles.js';   // (v22.12) every panel's place and check
import { N as FN, CELL as FCELL, HIGH as FHIGH, LOW as FLOW, buildGrid, createFight, current as fightCurrent, playerOf as fightPlayer, act as fightAct, foePlan, canSee as fightSees, cellCentre, cellAt, idx as fIdx, fightView, options as fightOptions, CHARGE_MAX, KINDS as FKINDS } from './combat.js';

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
  const grid = campaign.grid;
  const saveCampaign = () => onSave?.(JSON.parse(JSON.stringify(campaign)));
  let crowd = null;   // (v22.3) the others in a scene (the ceremony): [{ id, x, y, a }]
  let scene = null, actor = null, wave = null, leaseSaveT = 0, callT = 0;   // (v21.2) the conversation, the body in it (Harold; v21.33 an Electron), the light wave; (v21.33) the wait for a commlink call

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
    return F && P.inside.id === F.b.id && Math.hypot(P.ix - F.x, P.iy - F.y) <= CONSOLE_REACH ? 'far-rack' : serverNear(P) ? 'server' : null;
  }
  // (v22.16) the switching centre's console
  const inSwitch = P => !!P.inside && P.inside.id === lessonSites().switch?.buildingId;
  function serverNear(P) { const q = inSwitch(P) && P.inside.I.utilityCloset?.interaction; return !!q && Math.hypot(P.ix - q.x, P.iy - q.y) <= CONSOLE_REACH; }
  function farRack() {
    const N = nextCity(), b = N.key && Pl.farExchangeSite(N.key), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  function openConsole(P, which = 'relay') {
    if (which === 'rack') {   // (v22.5) the carrier rack: the splice tray, (v22.6) the optics; only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (campaign.equipment.includes('deck')) return under(P);   // (v22.18)
      if (!M || !rackLesson(M.console)) return toast(P, M && M.console === 'far-splice' ? `CARRIER RACK · The near end is done. The far end is in ${titleCase(nextCity().name)}.` : campaign.done.includes('route') ? 'CARRIER RACK · The second carrier is traced: from a warehouse in Port Meridian to a name with no address.' : campaign.done.includes('address') ? 'CARRIER RACK · The Society\'s network is addressed. The second carrier blinks away on the pair beside it.' : campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the lit pair, and only one of them is yours.' : campaign.done.includes('budget') ? 'CARRIER RACK · The optic is in and light is going out. Nothing comes back yet.' : campaign.done.includes('splice') ? 'CARRIER RACK · The near end is spliced. Six strands lit to the cut.' : 'CARRIER RACK · Patch panels and a splice tray. Nothing for you here yet.');
      return emit(P.id, { t: 'console', id: M.console, seed: W.worldSeed(), key: M.console });
    }
    if (which === 'far-rack') {   // (v22.7) the far exchange's rack: the far end, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'far-splice') return toast(P, campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the meter, and only one of them is yours.' : 'CARRIER RACK · The cut cable from Port Meridian comes in here.');
      return emit(P.id, { t: 'console', id: 'far-splice', seed: W.worldSeed(), key: 'far-splice' });
    }
    if (which === 'server') {   // (v22.16) the switching centre's server, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'service') return toast(P, campaign.done.includes('service') ? 'SERVER · Your rule is in the list. The copy is still running, and nobody has noticed.' : 'SERVER · Locked. Rows of green lights, and one amber.');
      return emit(P.id, { t: 'console', id: 'service', seed: W.worldSeed(), key: 'service' });
    }
    if (which !== 'relay') return emit(P.id, { t: 'console', id: which, seed: W.worldSeed(), key: which });
    if (campaign.done.includes('dark-city')) return toast(P, 'The relay is stable. The emergency circuit is carrying its limited load.');
    emit(P.id, { t: 'console', id: 'relay', seed: W.worldSeed(), key: relayBuilding().id });
  }
  // (v22.18) the Underlay: you go under at the carrier rack, the world stands still, and you come back up beside it
  const through = () => hasFlag(campaign, 'handshaken');
  const past = () => hasFlag(campaign, 'edge-won');   // (v22.20) the gate is open, and so is the last route
  function under(P) {
    if (past()) Pl.annexSite();
    P.under = goUnder(W.worldSeed(), { through: through(), past: past() }); P.cmds.length = 0; P.vx = P.vy = P.ivx = P.ivy = 0;
    emit(P.id, { t: 'fx', k: 'under' });
    if (!hasFlag(campaign, 'been-under')) { setFlag(campaign, 'been-under'); saveCampaign(); scene = { id: 'hartley-under', pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES['hartley-under'].start); }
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
    if (s.name === 'ANNEX' && near !== 'root') return toast(P, hasFlag(campaign, 'rooted') ? 'ANNEX · Its records are open to you. The newest line is from this hour: STATE, NOT FINISHED.' : 'ANNEX · It hums, and it doesn\'t stop.');   // (v22.20)
    if (near === 'root' && s.name !== 'ANNEX') return toast(P, `${s.name} · The machine that runs the jobs is at the end of the last route.`);
    if (!near) return toast(P, through() ? `${s.name} · The line you opened through the old range is still up.` : `${s.name} · It hums.`);
    B.busy = true; B.vx = B.vy = 0; emit(P.id, { t: 'console', id: near, seed: W.worldSeed(), key: s.host });
  }
  // the one place an answer is judged: the consoles' own checks are the table in consoles.js (v22.12)
  function consoleSolve(id, which, rot) {
    const P = players.get(id); if (!P) return false;
    const R = Object.hasOwn(CONSOLES, which) ? CONSOLES[which] : null, reply = m => { emit(P.id, { t: 'console-result', ...m }); return m.ok; };
    const at = P.under && underAt(P.under), stands = !R || R.near !== 'under' || (at && at.host !== undefined && at.host === R.at(W.worldSeed(), rot));   // (v22.18) at the machine the answer is for
    const here = R && stands && (R.near === 'cabinet' ? lessonConsoleNear(P) === which : consoleNear(P) === R.near);
    if (!here || !(R.mission || MISSIONS[campaign.mission]?.console === which)) return reply({ ok: false, text: lostText(which) });
    if (R.mission && campaign.done.includes(R.mission)) return reply({ ok: true });
    const r = R.check(W.worldSeed(), rot, which === 'relay' ? relayBuilding().id : which);
    if (!r.ok) {
      if (P.under && (P.under.trace += TRACE.wrong) >= 100) { reply({ ok: false, text: r.why }); surface(P, true); return false; }   // (v22.18) a wrong answer is heard
      return reply({ ok: false, text: r.why });
    }
    const text = completeMission(campaign, R.mission || campaign.mission);
    if (r.trip) { AFTER_TRIP[r.trip](P, r, reply); return true; }
    if (text) { saveCampaign(); toast(P, text); chime(P); }
    if (P.under) for (const L of P.under.U.links) if (L.b !== 'annex') L.open = true;   // (v22.18) the way through
    return reply({ ok: true });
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
  function sceneHalts(v) { if (!actor || (actor.mode !== 'run' && actor.mode !== 'talk')) return false; const P = scene && players.get(scene.pid), c = P || actor; return Math.abs(v.x - c.x) < SCENE_HALT_R && Math.abs(v.y - c.y) < SCENE_HALT_R; }
  // (v21.33) the lesson addresses, for {farad} and {ohm} in briefs and lines
  function lessonFill() {
    const S = lessonSites(), a = q => q ? q.address : 'the address Harold gave you', cs = callsignOptions(W.worldSeed());
    const A = campaign.plot.found ? annexPlace() : null;   // (v22.20)
    return { annexkm: A ? A.km.toFixed(1) : '?', annexdir: A ? A.dir.toLowerCase() : 'out', annexland: A ? A.land : 'the country', farad: a(S.farad), ohm: a(S.ohm), henry: a(S.henry), plant: a(S.plant), civic: a(S.civic), joule: a(S.joule), exchange: a(S.exchange), switch: a(S.switch), farexchange: a(farSites() && farSites().farex), nextcity: titleCase(nextCity().name) || 'the next city', cablekm: (nextCity().km || 0).toFixed(1), callsign: campaign.callsign || 'Electron', cs0: cs[0], cs1: cs[1], cs2: cs[2] };
  }
  // the current objective's world position: the relay office's door, an Electron's door, the substation's gate, a cabinet
  function missionTarget(P) {
    const M = MISSIONS[campaign.mission]; if (!M) return null;
    if (M.markAt) { const q = siteOf(M.markAt); return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.13) a place to look at
    if (M.console === 'relay') return relayTarget();
    if (M.console === 'far-splice') { const F = farSites(); return F ? { x: F.farex.x, y: F.farex.y, buildingId: F.farex.buildingId } : null; }   // (v22.7)
    if (M.console === 'service') { const q = lessonSites().switch; return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.16)
    if (rackLesson(M.console) || CONSOLES[M.console]?.near === 'under') { const b = Pl.exchangeSite(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; }   // (v22.5)
    const S = lessonSites(), at = q => q ? { x: Math.round(q.x), y: Math.round(q.y) } : null;
    if (M.meet) return at(M.meetAt ? siteOf(M.meetAt) && siteOf(M.meetAt).meet : S[M.meet]);   // (v22.2) meetAt: somewhere else than their door
    if (M.console === 'continuity') return hasFlag(campaign, 'fence') ? null : at(S.substation && S.substation.gate);   // past the fence, the cable is the guide
    if (M.console === 'resistance') return at(S.cabinets.commerce);
    if (M.console === 'short') return at(S.civic && S.civic.panel);   // (v22.3)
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
      if (nd < MEET_TALK && free(near)) { actor.mode = 'talk'; scene = { id: M.scene, pid: near.id, node: null, t: 0 }; enterNode(DIALOGUES[M.scene].start); }
    }
  }
  // (v21.33) where the lesson cabinets are and whether you stand at one (on foot, outdoors)
  const CAB_REACH = 30, FENCE_REACH = 200;
  function lessonConsoleNear(P) {
    const M = MISSIONS[campaign.mission]; if (!M || P.inside || P.vehicle || P.riding) return null;
    const S = lessonSites(), c = M.console === 'continuity' ? S.cabinets.residential : M.console === 'resistance' ? S.cabinets.commerce : M.console === 'short' ? S.civic && S.civic.panel : M.fight && S[M.fight] && siteWon(M.fight) ? S[M.fight].panel : null;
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
  function checkAnnex(P) {
    if (scene || !onFoot(P) || hasFlag(campaign, 'annex-seen')) return;
    const A = annexPlace(); if (!A || Math.hypot(P.x - A.x, P.y - A.y) > 500) return;
    setFlag(campaign, 'annex-seen'); saveCampaign(); scene = { id: 'hartley-call-there', pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES['hartley-call-there'].start);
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
    warden: { under: 'annex', won: 'THE WARDEN IS DOWN.' }   // (v22.20) and at the end of the last route
  };
  const TOPPED = { Henry: 'He\'s', Farad: 'She\'s', Joule: 'Joule has', Baud: 'Baud has', Shannon: 'Shannon has' };
  let fight = null, fightWait = 0, fightTries = 0, raidCool = false, raidDown = null, chargeT = 0;   // raidDown: { key, list }
  const FIGHT_PACE = { move: .25, step: .11, shot: .85, pulse: 1.1, over: .45, wait: .25, round: .7, turn: .35, down: .5, end: 1.2 };
  const siteWon = key => hasFlag(campaign, key + '-won');
  const fightKey = () => { const M = MISSIONS[campaign.mission]; return M && M.fight && FIGHT_SITES[M.fight] ? M.fight : null; };
  const fightSite = () => { const k = fightKey(); return k && !siteWon(k) && !FIGHT_SITES[k].under ? siteOf(k) : null; };
  const underFight = P => { const k = fightKey(); return P.under && k && FIGHT_SITES[k].under && !siteWon(k) ? matSite(P.under.U, FIGHT_SITES[k].under) : null; };   // (v22.19)
  let raidGrid = null;   // the yard's static grid (posts and parts only), for spotting before a fight starts
  function fightGrid(R, withCars) {
    const ox = Math.round(R.cx - FN * FCELL / 2), oy = Math.round(R.cy - FN * FCELL / 2), z = W.terrainHeight(R.cx, R.cy);
    const cars = withCars ? vehicles.filter(v => !W.AIR.has(v.type) && Math.abs(v.x - R.cx) < 400 && Math.abs(v.y - R.cy) < 400) : [];
    const solid = (x, y) => {
      let c = raidSolid(R, x, y); if (c === FHIGH) return c;
      if (W.solidAt(x, y, 4, 4, z, 2)) return FHIGH;
      if (W.waterAt(x, y, 2)) return FHIGH;
      for (const v of cars) { const s = TYPES[v.type], dx = x - v.x, dy = y - v.y, ca = Math.cos(v.a), sa = Math.sin(v.a); if (Math.abs(dx * ca + dy * sa) < s.length / 2 && Math.abs(-dx * sa + dy * ca) < s.width / 2) { c = Math.max(c, FLOW); break; } }
      return c;
    };
    return { ox, oy, z, grid: buildGrid(ox, oy, solid) };
  }
  // the nearest square a fighter can stand on to (cx, cy), not in `taken`
  function freeSquare(G, cx, cy, taken, fly) {
    for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= FN || y >= FN) continue;
      const v = G.grid[fIdx(x, y)]; if (v === FHIGH || (v && !fly) || taken.has(fIdx(x, y))) continue;
      return [x, y];
    }
    return [Math.max(0, Math.min(FN - 1, cx)), Math.max(0, Math.min(FN - 1, cy))];
  }
  function startFight(P, first, why = null) {
    if (P.under) return startUnder(P, first);
    const R = fightSite(); if (!R || fight) return;
    const G = fightGrid(R, true), taken = new Set(), at = (x, y) => cellAt(G, x, y);
    const pc = at(P.x, P.y), [px, py] = freeSquare(G, Math.max(0, Math.min(FN - 1, pc.cx)), Math.max(0, Math.min(FN - 1, pc.cy)), taken, false); taken.add(fIdx(px, py));
    const fighters = [{ id: 'P', side: 'player', kind: 'player', cx: px, cy: py, charge: campaign.kit.charge, tools: campaign.kit.tools.slice(), face: P.a }];
    for (const q of R.posts) { const c = at(q.x, q.y), [x, y] = freeSquare(G, c.cx, c.cy, taken, !!FKINDS[q.kind].fly); taken.add(fIdx(x, y)); fighters.push({ id: q.id, side: 'foe', kind: q.kind, cx: x, cy: y, face: Math.atan2(py - y, px - x) }); }
    fightTries++;
    const key = fightKey();
    const F = createFight({ seed: `${W.worldSeed()}|${key}|${fightTries}`, ox: G.ox, oy: G.oy, z: G.z, grid: G.grid, fighters, first });
    fight = { F, pid: P.id, kind: key }; fightWait = FIGHT_PACE.round + .6;
    if (P.vehicle) { P.vehicle = null; hop(P); }
    P.vx = P.vy = 0; P.cmds.length = 0; placeFighter(P);
    emit(P.id, { t: 'fx', k: 'fight', first });
    toast(P, why || (first === 'player' ? 'BREACH · You go in first. Everything else holds still.' : 'SPOTTED · The guards have seen you. Everything else holds still.'));
  }
  // (v22.19) a fight in the Underlay: the corporation's mat is the grid, everything off it a drop. You fight with the deck's
  // programs (the same rules as your tools, all four of them, full), and what they have traced of you is off your health.
  const UNDER_TOOLS = ['arc', 'baton', 'pulse', 'coil'];
  function startUnder(P, first) {
    const R = underFight(P); if (!R || fight) return;
    const B = P.under, G = { ox: R.ox, oy: R.oy, grid: buildGrid(R.ox, R.oy, R.solid) }, taken = new Set(), at = (x, y) => cellAt(G, x, y), max = FKINDS.player.hp;
    const pc = at(B.x, B.y), [px, py] = freeSquare(G, pc.cx, pc.cy, taken, false); taken.add(fIdx(px, py));
    const fighters = [{ id: 'P', side: 'player', kind: 'player', cx: px, cy: py, charge: CHARGE_MAX, tools: UNDER_TOOLS.slice(), face: B.a, hp: Math.max(1, Math.round(max * (1 - B.trace / 100))) }];
    for (const q of R.posts) { const c = at(q.x, q.y); taken.add(fIdx(c.cx, c.cy)); fighters.push({ id: q.id, side: 'foe', kind: q.kind, cx: c.cx, cy: c.cy, face: Math.atan2(py - c.cy, px - c.cx) }); }
    const exits = []; for (let y = 0; y < FN; y++) for (let x = 0; x < FN; x++) { const c = cellCentre(G, x, y); if (G.grid[fIdx(x, y)] === 0 && Math.hypot(c.x - R.gate.x, c.y - R.gate.y) < 26) exits.push(fIdx(x, y)); }
    fightTries++;
    fight = { F: createFight({ seed: `${W.worldSeed()}|${R.id}|${fightTries}`, ox: G.ox, oy: G.oy, z: R.z, grid: G.grid, fighters, first, exits }), pid: P.id, kind: fightKey(), mat: R.id }; fightWait = FIGHT_PACE.round + .6;
    B.vx = B.vy = 0; P.cmds.length = 0; placeFighter(P); emit(P.id, { t: 'fx', k: 'fight', first });
    toast(P, first === 'player' ? 'YOU GO IN FIRST · Everything else holds still.' : 'THEY SEE YOU · Everything else holds still.');
  }
  function endUnder(P, F, me, key) {
    const B = P.under, res = F.result; fight = null; fightWait = 0; broadcast({ t: 'fx', k: 'fight-end', result: res });
    if (res === 'lost') return surface(P, true);
    B.trace = Math.min(75, 100 * (1 - me.hp / me.max)); B.calm = 0;   // what they got of you, falling again
    if (res === 'won') { setFlag(campaign, key + '-won'); for (const L of B.U.links) if (L.b === 'annex' && past()) L.open = true; const text = completeMission(campaign, campaign.mission); saveCampaign(); chime(P); return toast(P, text || FIGHT_SITES[key].won); }
    const R = matSite(B.U, FIGHT_SITES[key].under); B.x = R.back.x; B.y = R.back.y; stepUnder(P, { f: 0, s: 0 }, 0);
    toast(P, 'You slip back onto the bundle. They stay where they are. Come back when you\'re ready.');
  }
  function placeFighter(P) {
    const f = fightPlayer(fight.F); if (!f) return;
    const c = cellCentre(fight.F, f.cx, f.cy);
    if (P.under) { Object.assign(P.under, { x: c.x, y: c.y, z: fight.F.z, a: f.face, on: fight.mat }); return; }
    P.x = c.x; P.y = c.y; P.a = f.face; P.z = undefined;
  }
  // how long the client needs to show what just happened, before the next fighter acts
  function paceOf(events) {
    let t = 0;
    for (const e of events) t += e.k === 'move' ? FIGHT_PACE.move + FIGHT_PACE.step * e.path.length : FIGHT_PACE[e.k] || 0;
    return Math.min(t, 4);
  }
  function fightStep(F, id, a) {
    const s0 = F.seq, r = fightAct(F, id, a);
    if (r.ok) fightWait = paceOf(F.log.filter(e => e.s > s0));
    return r;
  }
  function combatAct(id, a) {
    const P = players.get(id); if (!P || !fight || fight.pid !== id) return false;
    const F = fight.F, f = fightCurrent(F);
    if (fightWait > 0 || !f || f.side !== 'player') return false;
    const r = fightStep(F, 'P', a || {});
    if (!r.ok) { toast(P, P.under ? r.why.replace('a baton', 'CUT').replace('the Pulse', 'FLOOD').replace(/the coil|The coil/g, 'the DECOY').replace(/^the/, 'The') : r.why); return false; }
    placeFighter(P); return true;
  }
  function updateFight(dt) {
    const P = players.get(fight.pid); if (!P) { fight = null; return; }
    P.cmds.length = 0; P.vx = P.vy = 0;
    if ((fightWait -= dt) > 0) return;
    const F = fight.F;
    if (F.result) return endFight(P);
    const f = fightCurrent(F);
    if (f && f.side === 'foe') { const a = foePlan(F); if (!fightStep(F, f.id, a).ok) fightStep(F, f.id, { k: 'end' }); placeFighter(P); }
  }
  function endFight(P) {
    if (P.under) return endUnder(P, fight.F, fightPlayer(fight.F), fight.kind);   // (v22.19)
    const F = fight.F, me = fightPlayer(F), key = fight.kind, R = siteOf(key), X = FIGHT_SITES[key];
    campaign.kit.charge = Math.max(0, Math.min(CHARGE_MAX, me ? me.charge : campaign.kit.charge));
    const res = F.result; fight = null; fightWait = 0;
    if (!R || !X) return;
    if (res === 'won') {
      setFlag(campaign, key + '-won');
      raidDown = { key, list: F.fighters.filter(f => f.side === 'foe').map(f => { const c = cellCentre(F, f.cx, f.cy); return { id: f.id, kind: f.kind, x: Math.round(c.x), y: Math.round(c.y) }; }) };
      const M = MISSIONS[campaign.mission], text = M && M.fight === key && !M.console ? completeMission(campaign, campaign.mission) : null;   // (v22.3) a fight that is the whole job
      saveCampaign(); chime(P);
      toast(P, text || X.won);
    } else if (res === 'lost') {
      const H = siteOf(X.wake), loss = Math.min(P.cash, Math.max(0, Math.round(P.cash * .1)));
      P.cash -= loss; P.dirty = true; campaign.kit.charge = CHARGE_MAX; saveCampaign();
      if (H) { P.x = H.x + Math.cos(H.a) * 26; P.y = H.y + Math.sin(H.a) * 26; P.a = H.a; } hop(P);
      chime(P, false);
      toast(P, `KNOCKED OUT · You wake up ${X.where || `at ${X.who}'s door`} with a headache${loss ? ` and $${loss} lighter` : ''}. ${TOPPED[X.who] || 'They\'ve'} topped up your charge. Try again.`);
    } else {
      raidCool = true; saveCampaign();
      toast(P, 'You slip away. The guards go back to their posts. Come back when you\'re ready.');
    }
    if (res !== 'lost') hop(P);
    broadcast({ t: 'fx', k: 'fight-end', result: res });
  }
  // spotting: a guard or drone at its post that can see you within 7 squares (not yet alert, they watch about 10 m:
  // you can reach the gate unseen), on foot within 50 m of the yard
  const POST_SIGHT = 7;
  function updateRaid(dt) {
    const R = fightSite(); if (!R) return;
    for (const P of players.values()) {
      if (P.inside || P.rail || P.riding || P.dead || (R.street && P.vehicle)) continue;   // (v22.7) the closed street: on foot only
      const d = Math.hypot(P.x - R.cx, P.y - R.cy);
      if (raidCool) { if (d > 600) raidCool = false; continue; }
      if (d > 500) continue;
      if (!raidGrid || raidGrid.seed !== W.worldSeed() || raidGrid.key !== fightKey()) raidGrid = { seed: W.worldSeed(), key: fightKey(), ...fightGrid(R, false) };
      // unalerted, they watch the yard: walk in without breaching and they see you; outside the fence or in the gate, never
      if (P.x < R.x + 6 || P.x > R.x + R.w - 6 || P.y < R.y + 6 || P.y > R.y + R.h - 6 || Math.hypot(P.x - R.door.x, P.y - R.door.y) < 20) continue;
      const G = raidGrid, c = cellAt(G, P.x, P.y); if (c.cx < 0 || c.cy < 0 || c.cx >= FN || c.cy >= FN) continue;
      const F0 = { grid: G.grid };
      for (const q of R.posts) { const p = cellAt(G, q.x, q.y); if (fightSees(F0, { kind: q.kind, cx: p.cx, cy: p.cy }, c.cx, c.cy, POST_SIGHT)) { startFight(P, 'foe'); return; } }
    }
  }
  // at the gate on foot, E breaches it: the fight starts with you
  function breachNear(P) {
    if (P.under) { const R = underFight(P); return !!R && !fight && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) < 50; }   // (v22.19) at the end of the red bundle
    const R = fightSite(); if (!R || P.vehicle || P.inside || P.riding || fight) return false;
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
  function leads(P) { return !!scene && !scene.radio && scene.pid === P.id && !!actor && (actor.mode === 'run' || actor.mode === 'talk') && !P.vehicle && !P.inside && !P.riding && !P.dead && !P.rail; }
  function leadPlayer(P, dt) {
    let S = scene.spot; const d = S ? Math.hypot(S.x - P.x, S.y - P.y) : 0;
    if (S && (d < 4 || (scene.walkT = (scene.walkT || 0) + dt) > 4)) S = scene.spot = null;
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
        if (clearLine(O.x, O.y, x, y)) from = { x, y, ang };
      }
      if (from) break;
    }
    if (!from) from = { x: O.x + 200, y: O.y, ang: 0 };
    actor = { id: 'harold', x: from.x, y: from.y, a: Math.atan2(P.y - from.y, P.x - from.x), sp: FOOT_RUN, mode: 'run', home: { x: from.x, y: from.y } };
    scene = { id: M.scene, pid: P.id, node: null, t: 0, spot };
  }
  function enterNode(nodeId) {
    const n = dialogueNode(scene.id, nodeId); if (!n) return endScene();
    scene.node = nodeId; scene.t = 0;
    if (n.effect === 'power-on') powerOn();
    emit(scene.pid, { t: 'scene', node: nodeView(scene.id, nodeId, lessonFill()) });
  }
  function powerOn() {
    const R = relayTarget();
    if (!grantLease(campaign, LEASE_SECONDS)) return;
    wave = { x: R ? R.x : 0, y: R ? R.y : 0, age: 0 };
    saveCampaign(); emit(scene.pid, { t: 'fx', k: 'surge' });
  }
  function endScene() {
    const id = scene && scene.id; scene = null;
    if (actor) actor.mode = 'leave';
    const M = MISSIONS[campaign.mission];
    if (M && M.scene === id) {
      const text = completeMission(campaign, campaign.mission);
      saveCampaign(); if (text) notice(fillText(text, lessonFill()));
    }
    broadcast({ t: 'scene', end: true });
  }
  function sceneChoose(id, i) {
    if (!scene || scene.pid !== id || !scene.node) return false;
    const n = dialogueNode(scene.id, scene.node); if (!n || n.wait) return false;
    let next = n.next;
    if (n.choices) {
      const c = n.choices[i | 0]; if (!c) return false;
      if (c.set) setFlag(campaign, c.set);
      if (c.callsign !== undefined) setCallsign(campaign, callsignOptions(W.worldSeed())[c.callsign]);   // (v22.3)
      next = c.next; saveCampaign();
    }
    if (next) enterNode(next); else endScene();
    return true;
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
    if (!scene && !actor && M && M.scene && !M.meet && !M.call) {   // on the street, on foot, with the circuit closed: Harold comes
      for (const P of players.values()) if (free(P)) { startScene(P); break; }
    }
    if (!scene && M && M.call) {   // (v21.33) a commlink call, a little while after the last job: on foot, or stopped
      if ((callT += dt) >= M.call) for (const P of players.values()) if (!P.dead && !P.rail && !P.inside && (!P.vehicle || Math.abs(P.vehicle.speed) < 10)) { callT = 0; scene = { id: M.scene, pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES[M.scene].start); break; }
    } else callT = 0;
    if (!scene && M && M.meet && !campaign.done.includes(campaign.mission)) meetElectron(M, free);
    if (!actor) crowd = null;
    else if (crowd) { const Q = players.get(actor.pid); if (Q) for (const c of crowd) c.a = Math.atan2(Q.y - c.y, Q.x - c.x); }
    if (M && M.console === 'continuity') for (const P of players.values()) checkFence(P);
    if (campaign.mission === 'out-there') for (const P of players.values()) checkAnnex(P);   // (v22.20)
    if (scene && scene.radio) {   // nobody walks up; a 'wait' node still plays out
      const n = dialogueNode(scene.id, scene.node);
      if (!players.get(scene.pid)) scene = null;
      else if (n && n.wait) { scene.t += dt; if (scene.t >= n.wait) { if (n.next) enterNode(n.next); else endScene(); } }
    }
    if (!actor) return;
    const P = scene ? players.get(scene.pid) : null;
    if (scene && !P) { scene = null; actor.mode = 'leave'; }
    if (P && leads(P)) leadPlayer(P, dt);
    if (actor.mode === 'run' && P) {
      const dx = P.x - actor.x, dy = P.y - actor.y, d = Math.hypot(dx, dy);
      if (d < 70) { actor.mode = 'talk'; actor.sp = 0; const D = DIALOGUES[scene.id]; enterNode(hasFlag(campaign, 'powered') ? D.resume : D.start); }
      else { const s = Math.min(d, FOOT_RUN * dt); actor.x += dx / d * s; actor.y += dy / d * s; actor.a = Math.atan2(dy, dx); actor.sp = FOOT_RUN; }
    } else if (actor.mode === 'talk' && P) {
      actor.a = Math.atan2(P.y - actor.y, P.x - actor.x);
      const n = scene && dialogueNode(scene.id, scene.node);
      if (n && n.wait) { scene.t += dt; if (scene.t >= n.wait) { if (n.next) enterNode(n.next); else endScene(); } }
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
    if (P.under) { const held = scene && scene.pid === P.id; for (const c of P.cmds) { if (!held) stepUnder(P, c, c.dt); P.ack = c.q; } return true; }
    if (!leads(P)) return false;
    for (const c of P.cmds) P.ack = c.q;
    return true;
  }
  function interact(P) {
    if (fight) return true;
    if (P.under) { underInteract(P); return true; }
    if (breachNear(P)) { startFight(P, 'player'); return true; }
    if (atAnnexDoor(P)) { toast(P, 'A steel door with no handle on this side, and no bell. Something behind it hums, and it doesn\'t stop.'); return true; }   // (v22.20)
    return false;
  }
  function use(P) { const c = P.inside ? consoleNear(P) : lessonConsoleNear(P); if (!c) return false; openConsole(P, c); return true; }
  const doorText = (P, b, I) => b === relayBuilding() ? `${I.label} · The municipal relay is somewhere in the back rooms.` : Pl.isExchange(b) ? 'TELEPHONE EXCHANGE · The carrier rack is in the back room.' : inSwitch(P) ? 'SWITCHING CENTRE · The server room is in the back corner.' : null;
  const noSkip = P => P.under ? 'There is no clock down here.' : clockHeld() ? 'The night holds. Nothing moves the clock until the power comes back.' : null;
  function holdsWorld(dt) {
    if (fight) { updateFight(dt); return true; }   // (v22.0) a fight freezes the world: only its turns run
    for (const P of players.values()) if (P.under) {   // (v22.18) nor does it while you are under
      processPlayer(P); if (!P.under || (scene && scene.pid === P.id)) return true;
      if (tickUnder(P.under, dt)) surface(P, true);
      else if (P.under.on !== 'exchange') { const R = underFight(P); if (R && P.under.on === R.id && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) > 34) startFight(P, 'foe'); }   // (v22.19) onto their mat
      return true;
    }
    return false;
  }
  function tick(dt) { updateScene(dt); updateRaid(dt); updateCharge(dt); updateFenceZap(dt); }
  function status(P, st) {
    const id = P.id;
    st.campaign = campaignSummary(campaign, missionTarget(P), lessonFill());
    if (campaign.plot.found) { const A = annexPlace(); if (A) st.campaign.annex = { x: A.x, y: A.y }; }   // (v22.20) for the map; the rest of the plot stays here
    if (atAnnexDoor(P)) st.steelDoor = true;
    { const M = MISSIONS[campaign.mission]; if (M && M.console === 'continuity' && hasFlag(campaign, 'fence')) st.campaign.cable = Math.round(Math.min(9999, cableDistance(P.x, P.y))); }
    if (wave) st.campaign.wave = { x: wave.x, y: wave.y, age: +wave.age.toFixed(2), speed: WAVE_SPEED, time: WAVE_TIME };
    if (actor) st.actors = [{ id: actor.id, x: Math.round(actor.x), y: Math.round(actor.y), a: +actor.a.toFixed(3), sp: Math.round(actor.sp), m: actor.mode }, ...(crowd || []).map(c => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), a: +c.a.toFixed(3), sp: 0, m: 'crowd' }))];
    if (P.under) { const B = P.under, s = underAt(B); st.under = { trace: Math.round(B.trace), seen: B.seen, on: B.U.mats.find(m => m.id === B.on)?.name || 'A BUNDLE', at: s === 'up' ? 'up' : s ? s.name : null, open: !!s && s.host !== undefined && (con => con === 'handshake' || ((con === 'key' || con === 'root') && s.host === CONSOLES[con].at(W.worldSeed())))(MISSIONS[campaign.mission]?.console), guards: (underFight(P) || {}).id || null }; }   // (v22.18)
    if (scene && scene.node && scene.pid === id) st.scene = nodeView(scene.id, scene.node, lessonFill());
    if (fight && fight.pid === id) {   // (v22.0) the fight as the player may know it, and whether it is waiting on them
      const F = fight.F, f = fightCurrent(F), me = fightPlayer(F);
      st.combat = { ...fightView(F), under: !!P.under, grid: F.grid.join(''), busy: fightWait > 0, mine: !!f && f.side === 'player' && fightWait <= 0, opts: f && f.side === 'player' ? fightOptions(F, me) : null };
    }
    { const k = fightKey(); if (k) { st.campaign.raid = siteWon(k) ? 'won' : 'guarded'; st.campaign.fightAt = k; if (raidDown && raidDown.key === k) st.raidDown = raidDown.list; if (breachNear(P)) st.breach = true; } }   // (v22.2: `raid` is the current site's state)
  }

  return {
    service: id => ({ state: serviceState(grid, id), why: NO_POWER[id] || '' }),
    commands, interact, use, doorText, noSkip, clockHeld, holdsWorld, tick, status,
    trafficStops: v => sceneHalts(v) || streetClosed(v), away: P => !!P.under,
    // (v23.2) what the client's half sends
    action(P, m) {
      if (m.t === 'console') consoleSolve(P.id, m.id, m.rot); else if (m.t === 'scene') sceneChoose(P.id, m.i | 0); else if (m.t === 'combat') combatAct(P.id, m.a); else return false;
      return true;
    },
    save: saveCampaign,
    // the story's own calls, by a player's id where one acts
    calls: {
      consoleSolve, sceneChoose, combatAct, saveCampaign,   // (v22.10) the client saves when the page is hidden or closed, too
      openConsole: (id, which) => { const P = players.get(id); if (P) openConsole(P, which); },   // (v22.11) the browser smoke test opens each panel
      startFight: (id, first = 'player') => { const P = players.get(id); if (P) startFight(P, first); },
      get campaign() { return campaign; }, get fight() { return fight; }
    }
  };
}

export const BLACKOUT = { id: 'blackout', name: 'The Blackout', api: 1, world: Pl.PLACES, createSim: createStory };

// opts: the engine's, with `campaign` (a saved one, or null) and `onCampaign` (called with each save)
export const createSim = (opts = {}) => createEngine({ ...opts, cartridge: BLACKOUT, saved: opts.campaign, onSave: opts.onCampaign });
