// Port Meridian — conversations (v21.2; split from game.js in v23.2). The sim owns the script; this draws whichever node it is
// on (status.scene), types it out and sends back the choice. Also the people in the scene (status.actors), and the camera that
// frames you and them and lifts over the city. It holds no words and no names: a cartridge gives it who may speak and how they look.
//   speakers: { id: { name, tag, glyph }, sys }   looks: { id: { ri, shirt, … }, other }   (`ri` seeds the outfit; `figure` names one of people.json's cast; `body` and `face`, a street body)
import * as W from '#engine/world';
import { strideRate } from '#engine/physics';
import { skyStep, skyPose, skyBlend } from './scene-camera.js';
import { mount } from './mount.js';
import { PAGE } from './conversation-page.js';
const { groundZ } = W;

export function createConversation(game, { speakers, looks }) {
mount('conversation', PAGE);
const { $, sfx, sendAction, padPrompts, inFrustum, drawPerson, camera, cameraBuildingAt } = game;
let dlg = null, dlgSel = 0;   // { node, chars }; the choice a pad is on
let scenePed = null, sceneMode = null;
// (v21.32) Harold running up or talking: you stand still and the scene camera frames the two of you
// (v22.3) the others in a scene (the Society on City Hall's steps), from game.status.actors after the first
const crowdPeds = new Map();
function updateCrowd(dt) {
  const list = (game.status.actors || []).slice(1), seen = new Set();
  for (const A of list) {
    seen.add(A.id); let p = crowdPeds.get(A.id);
    if (!p) { p = { who: A.id, x: A.x, y: A.y, a: A.a, phase: 0, speed: 0, panic: 0, down: 0, ...(looks[A.id] || looks.other) }; crowdPeds.set(A.id, p); }
    p.x = A.x; p.y = A.y; let da = A.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += da * Math.min(1, dt * 6);
  }
  for (const k of [...crowdPeds.keys()]) if (!seen.has(k)) crowdPeds.delete(k);
}
function sceneOn() { return !!scenePed && (sceneMode === 'run' || sceneMode === 'talk') && !game.currentVehicle; }
function dialogShow(node) {
  const sp = speakers[node.who] || speakers.sys, el = $('dialog');
  dlg = { node, chars: 0, tick: 0 }; dlgSel = 0; game.keys = Object.create(null); game.dragging = false;
  if (document.pointerLockElement) document.exitPointerLock?.();
  el.dataset.who = node.who; $('dlgGlyph').textContent = sp.glyph || '·'; $('dlgName').textContent = sp.name; $('dlgTag').textContent = sp.tag;
  el.classList.remove('hidden');
  $('dlgText').classList.toggle('action', node.who === 'sys');
  $('dlgText').textContent = '';
  const box = $('dlgChoices'); box.innerHTML = '';
  (node.choices || []).forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'dlgchoice'; b.type = 'button'; b.innerHTML = `<kbd>${i + 1}</kbd><span></span>`; b.lastChild.textContent = t;
    b.addEventListener('click', () => dialogPick(i)); box.appendChild(b);
  });
  dialogHighlight();
  box.style.display = 'none';
  $('dlgFoot').classList.toggle('hide', !!node.wait || !!node.choices);
  el.classList.toggle('hidden', !!node.wait);   // a beat that plays out (the lights going on): the box gets out of the way
  $('dlgFoot').innerHTML = `<kbd>${padPrompts() ? 'A' : 'E'}</kbd> ${node.end ? 'CLOSE' : 'CONTINUE'}`;
}
// (v21.34) with a pad, the choice the D-pad is on is lit and A picks it
function dialogHighlight() { [...$('dlgChoices').children].forEach((b, i) => b.classList.toggle('sel', padPrompts() && i === dlgSel)); }
function dialogClose() { dlg = null; $('dialog').classList.add('hidden'); game.keys = Object.create(null); }
function dialogPick(i) { if (!dlg) return; const n = dlg.node; if (n.wait || (n.choices && !n.choices[i])) return; if (dlg.chars < n.text.length) return; sendAction({ t: 'scene', i }); sfx.blip(); }
function dialogKey(code) {
  if (!dlg) return; const n = dlg.node;
  if (code === 'KeyE' || code === 'Space' || code === 'Enter') {
    if (dlg.chars < n.text.length) { dlg.chars = n.text.length; return; }
    if (!n.choices && !n.wait) dialogPick(0);
  } else if (/^Digit[1-9]$/.test(code) && n.choices) dialogPick(+code.slice(5) - 1);
}
function updateScene(dt) {
  const S = game.status.scene;
  if (S && (!dlg || dlg.node.id !== S.id)) dialogShow(S); else if (!S && dlg) dialogClose();
  if (dlg) {
    const n = dlg.node, len = n.text.length, was = dlg.chars;
    if (was < len) { dlg.chars = Math.min(len, was + dt * 62); const k = Math.floor(dlg.chars); if (k !== Math.floor(was)) { $('dlgText').textContent = n.text.slice(0, k); if (k % 3 === 0 && n.who !== 'sys') sfx.blip(); } }
    else if (n.choices && $('dlgChoices').style.display === 'none') $('dlgChoices').style.display = 'flex';
  }
  // the person in the scene (Harold, or since v21.33 an Electron at their door), from the sim's actor list
  const A = (game.status.actors || [])[0];
  if (A) {
    if (scenePed && scenePed.who !== A.id) scenePed = null;
    if (!scenePed) scenePed = { who: A.id, x: A.x, y: A.y, a: A.a, phase: 0, speed: 0, panic: 0, down: 0, ...(looks[A.id] || looks.other) };
    const dx = A.x - scenePed.x, dy = A.y - scenePed.y, d = Math.hypot(dx, dy);
    if (d > 400) { scenePed.x = A.x; scenePed.y = A.y; } else { const k = Math.min(1, dt * 12); scenePed.x += dx * k; scenePed.y += dy * k; }
    let da = A.a - scenePed.a; da = Math.atan2(Math.sin(da), Math.cos(da)); scenePed.a += da * Math.min(1, dt * 10);
    scenePed.speed = A.sp || 0; scenePed.phase += dt * strideRate(scenePed.speed); sceneMode = A.m || null;
  } else { scenePed = null; sceneMode = null; }
  updateCrowd(dt);
}
function drawScenePeople() {
  const c = game.activeCamera, dist2 = (x, y) => (x - c.x) ** 2 + (y - c.y) ** 2;
  for (const q of scenePed ? [scenePed, ...crowdPeds.values()] : []) { const d2 = dist2(q.x, q.y); if (inFrustum(q.x, q.y, 20) && d2 < 3000 * 3000) drawPerson(q, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
}
// the pad while one is open
function dialogPad(steps, edges) {
  const n = dlg.node, k = n.choices ? n.choices.length : 0;
  for (const d of steps) if (k && (d === 'UP' || d === 'DOWN')) { dlgSel = (dlgSel + (d === 'DOWN' ? 1 : k - 1)) % k; dialogHighlight(); }
  if (edges.has('A') || edges.has('Y')) { if (k && dlg.chars >= n.text.length) dialogPick(dlgSel); else dialogKey('KeyE'); }
}
// (v21.32) the scene camera: pulled out past you on the side away from Harold and turned 35 degrees to whichever side is
// clear of buildings, looking just past you toward him, so he is seen running up; closer once you are talking
function sceneCamPose(){
  const H=scenePed,gz=game.me.z??groundZ(game.me.x,game.me.y),dx=H.x-game.me.x,dy=H.y-game.me.y,d=Math.hypot(dx,dy)||1,hx=dx/d,hy=dy/d,talk=sceneMode==='talk';
  const dist=talk?100:170,ht=talk?32:58,lead=Math.min(d*.4,talk?20:60),focus={x:game.me.x+hx*lead,y:game.me.y+hy*lead,z:gz+(talk?12:10)};
  let best=null;
  for(const side of[1,-1,2,-2]){const t=Math.atan2(-hy,-hx)+side*.61,x=game.me.x+Math.cos(t)*dist,y=game.me.y+Math.sin(t)*dist,z=Math.max(gz+ht,groundZ(x,y)+12);
    if(!cameraBuildingAt(x,y,z)){best={x,y,z};break;}if(!best)best={x,y,z};}
  return{...best,focus,follow:2.2,yaw:Math.atan2(focus.y-best.y,focus.x-best.x),pitch:Math.atan2(focus.z-best.z,Math.hypot(focus.x-best.x,focus.y-best.y)),roll:0};
}
// (v22.15) over the city while the power comes back (scene-camera.js): k is how far up it is, low where it left the talk
const sky={k:0,low:null,high:null};
function flight(dt,pose,free=true){
  const on=!!game.sceneCam&&free&&sceneOn(),up=on&&game.status.scene?.view==='sky',was=sky.k;
  sky.k=on?skyStep(sky.k,up,dt):0;
  if(sky.hud!==up){sky.hud=up;document.body.classList.toggle('skyview',up);}
  if(!sky.k)return false;
  const aim=(p,f)=>({x:p.x,y:p.y,z:p.z,yaw:Math.atan2(f.y-p.y,f.x-p.x),pitch:Math.atan2(f.z-p.z,Math.max(1,Math.hypot(f.x-p.x,f.y-p.y)))});
  if(!was){sky.low=aim(camera,game.sceneCam.focus);sky.high=skyPose(game.me,groundZ(game.me.x,game.me.y),sky.low.yaw,fn=>{for(const b of W.buildings)fn(b.x+b.w/2,b.y+b.h/2,b.top||0);});}
  const q=skyBlend(up?sky.low:aim(pose,pose.focus),sky.high,sky.k),c=Math.cos(q.pitch)*1000;
  camera.x=q.x;camera.y=q.y;camera.z=Math.max(q.z,groundZ(q.x,q.y)+10);
  game.sceneCam.focus={x:camera.x+Math.cos(q.yaw)*c,y:camera.y+Math.sin(q.yaw)*c,z:camera.z+Math.sin(q.pitch)*1000};
  return true;
}
return {
  get dlg() { return dlg; }, get scenePed() { return scenePed; },
  sceneOn, updateScene, drawScenePeople, dialogKey, dialogPad, sceneCamPose, flight,
  prompts() { if (dlg) { const f = $('dlgFoot'); if (f.firstChild) f.firstChild.textContent = padPrompts() ? 'A' : 'E'; dialogHighlight(); } }
};
}
