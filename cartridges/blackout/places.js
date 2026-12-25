// The Blackout's places (v23.1; before that they were in world.js and interiors.js): what the story adds to the generated
// world. The municipal relay, the two telephone exchanges and the switching centre are buildings the town has anyway, each
// given a room; ANNEX is built in an empty piece of country. `PLACES`, at the end, is what the engine asks (world.js
// usePlaces). Whoever builds a world for the story sets it first: the page, the far worker, the tests (tests/story.mjs).
// Without it these are an office like any other, a plain warehouse, and fields.
import * as W from '#engine/world';
import { IN, overlap, inside } from '#engine/interiors';
import { site, siteRect, frontFrom } from '#engine/parcels';
import { N as FN, CELL, buildGrid } from '#kits/combat';

// ---------------------------------------------------------------- the rooms
function installUtilityCloset(B, carrier = false) {
  // Use one of the small, enclosed private rooms along the back of the office.
  // The room already has walls and a doorway, so converting it creates a real
  // walk-in service closet without inventing a second interior layout.
  const rooms = B.rooms
    .filter(R => (R.kind === 'office' || R.kind === 'meeting') && R.w >= 42 && R.h >= 30)
    .sort((a, b) => a.w * a.h - b.w * b.h || a.x - b.x);
  let R = rooms[0] || null;
  if (R) {
    B.items = B.items.filter(it => !overlap(it, R));
    B.people = B.people.filter(p => !inside(R, p.x, p.y));
    R.kind = 'utility';
    R.floor = '#737d80';
    R.pattern = 'concrete';
  } else {
    // Smaller office shells may have no private rooms. Carve a compact closet
    // into a back corner of the open floor and give it a proper doorway.
    const O = B.rooms.find(q => q.kind === 'open');
    if (!O || O.w < 42 || O.h < 42) return null;
    R = { x: O.x + 5, y: O.y + 5, w: 32, h: 34, kind: 'utility', floor: '#737d80', pattern: 'concrete' };
    B.items = B.items.filter(it => !overlap(it, R));
    B.people = B.people.filter(p => !inside(R, p.x, p.y));
    const mid = R.x + R.w / 2;
    B.wall(R.x, R.y, R.x + R.w, R.y, 'in');
    B.wall(R.x, R.y, R.x, R.y + R.h, 'in');
    B.wall(R.x + R.w, R.y, R.x + R.w, R.y + R.h, 'in');
    B.wall(R.x, R.y + R.h, R.x + R.w, R.y + R.h, 'in',
      [[mid - IN.DOOR / 2, mid + IN.DOOR / 2]]);
    B.door(mid, R.y + R.h, false);
    B.rooms.push(R);
  }

  const cabW = Math.min(22, R.w - 14), cabH = 11;
  if (cabW < 14 || R.h < 28) return null;
  const cabX = R.x + (R.w - cabW) / 2, cabY = R.y + 4;
  if (carrier) {
    // (v22.5) a carrier rack: a tall open frame of patch panels with green link lights, the cut cable coming in through
    // the floor beside it in a yellow duct, and the splice tray's shelf at waist height
    B.add(cabX, cabY, cabW, cabH, 0, 42, '#2b2f36');
    for (let z = 6; z < 38; z += 6) B.add(cabX + 1.5, cabY + cabH - .7, cabW - 3, .7, z, z + 3.6, '#171a1f', { solid: false });
    for (let z = 8; z < 38; z += 12) B.add(cabX + 3, cabY + cabH - .4, cabW - 6, .4, z, z + .8, '#2f8a4c', { solid: false, glow: '#46e27a' });
    B.add(cabX + 2, cabY + cabH - .3, cabW - 4, 3.5, 14, 15.2, '#8d969c', { solid: false });   // the splice tray's shelf
    B.add(cabX - 4, cabY + 1, 3, 3, 0, 42, '#d8b43a', { solid: false });                       // the duct the cut cable comes up
    const interaction = { x: cabX + cabW / 2, y: cabY + cabH + 8 };
    B.lights.push({ x: interaction.x, y: interaction.y, r: 58 });
    B.utilityCloset = { x: R.x, y: R.y, w: R.w, h: R.h, cabinet: { x: cabX, y: cabY, w: cabW, h: cabH, z0: 0, z1: 42 }, interaction, carrier: true };
    return B.utilityCloset;
  }
  B.add(cabX, cabY, cabW, cabH, 0, 34, '#29383e');
  B.add(cabX + 1.5, cabY + cabH - .8, cabW - 3, .8, 8, 30, '#101c21', { solid: false });
  B.add(cabX + 4, cabY + cabH - .45, cabW - 8, .5, 23, 27, '#b84c45', { solid: false, glow: '#f05a52' });
  B.add(cabX + 4, cabY + cabH - .4, cabW - 8, .5, 15, 18, '#567c83', { solid: false });
  B.add(cabX + 3, cabY + 2, cabW - 6, .6, 3, 5, '#899497', { solid: false });
  const interaction = { x: cabX + cabW / 2, y: cabY + cabH + 8 };
  B.lights.push({ x: interaction.x, y: interaction.y, r: 58 });
  B.utilityCloset = {
    x: R.x, y: R.y, w: R.w, h: R.h,
    cabinet: { x: cabX, y: cabY, w: cabW, h: cabH, z0: 0, z1: 34 },
    interaction
  };
  return B.utilityCloset;
}
// (v22.16) the switching centre's server room, in the back corner with no doorway in it: racks along the back wall and in
// a second row, the cooling unit, and the console, with its aisle from the room's own door
const SRV = { W: 84, H: 64 };
function installServerRoom(B) {
  const near = right => B.exits.filter(e => (e.side === 'back' && (right ? e.at > B.L - SRV.W - 16 : e.at < SRV.W + 16)) || (e.side === (right ? 'right' : 'left') && e.at < SRV.H + 16)).length;
  const right = near(false) > near(true), X = (x, w = 0) => right ? B.L - x - w : x, door = X(70);
  const R = { x: X(0, SRV.W), y: 0, w: SRV.W, h: SRV.H, kind: 'utility', floor: '#5d676d', pattern: 'concrete' };
  B.rooms.push(R);
  B.wall(X(SRV.W), 0, X(SRV.W), SRV.H, 'in');
  B.wall(R.x, SRV.H, R.x + R.w, SRV.H, 'in', [[door - IN.DOOR / 2, door + IN.DOOR / 2]]); B.door(door, SRV.H, false);
  const rack = (x, y) => {
    const w = 11, d = 9, x0 = X(x, w); B.add(x0, y, w, d, 0, 44, '#23272e');
    for (let k = 0; k < 6; k++) { const z = 5 + k * 6.4; B.add(x0 + 1, y + d - .5, w - 2, .6, z, z + 4.6, '#12151a', { solid: false }); B.add(x0 + 2 + (k * 3 + x) % 6, y + d, 1.6, .3, z + 1.6, z + 2.8, k % 3 ? '#2f8a4c' : '#8a5a1e', { solid: false, glow: k % 3 ? '#46e27a' : '#ffb23e' }); }
  };
  for (let k = 0; k < 4; k++) rack(6 + k * 12, 4);
  for (let k = 0; k < 4; k++) rack(6 + k * 12, 32);
  const cw = 16, cx = X(63, cw); B.add(cx, 4, cw, 9, 0, 26, '#39424b'); B.add(cx + 2, 12.6, cw - 4, .6, 16, 24, '#0a1712', { solid: false, glow: '#39ff9c' }); B.add(cx + 1, 12.6, cw - 2, 3, 12, 13, '#8d969c', { solid: false });   // the console: a screen and its shelf
  B.add(X(5, 24), SRV.H - 13, 24, 9, 0, 30, '#c3cacf'); B.add(X(8, 18), SRV.H - 4.2, 18, .5, 6, 24, '#8f989e', { solid: false });   // the cooling unit
  const interaction = { x: cx + cw / 2, y: 22 };
  B.lights.push({ x: interaction.x, y: 30, r: 64 }); B.lights.push({ x: X(30), y: 22, r: 60 });
  B.zones.push({ x: R.x - 6, y: 0, w: R.w + 12, h: SRV.H + 24 });
  B.utilityCloset = { x: R.x, y: 0, w: R.w, h: R.h, cabinet: { x: cx, y: 4, w: cw, h: 9, z0: 0, z1: 26 }, interaction, server: true };
  return { right, W: SRV.W, H: SRV.H };
}
// (v23.7) ANNEX's hall, 90 by 50 m: the cooling floor inside the door, then eight blocks of machines in two rows either side of
// the middle aisle, and at the end of it the one that runs the rest. Nothing is by chance, and nobody is there.
export const HALL = { L: 900, D: 500, heart: { x: 450, y: 58 }, loop: { x: 366, y: 346 }, blocks: [] };
for (const y of [60, 176]) for (const x of [44, 236, 510, 702]) HALL.blocks.push({ x, y, w: 154, h: 58 });
function installHall(B) {
  const T = z => z / .56, box = (x, y, w, h, z0, z1, c, o = {}) => B.add(x, y, w, h, T(z0), T(z1), c, o), deco = { solid: false };   // (heights in life size: genInterior scales them)
  B.rooms.push({ x: 0, y: 0, w: B.L, h: B.D, kind: 'hall', floor: '#565c61', pattern: 'concrete' });
  const line = (x, y, w, h) => B.items.push({ x, y, w, h, z0: 0, z1: 0, c: '#b8963a', solid: false, flat: true });
  line(386, 40, 3, 260); line(511 - 14, 40, 3, 260); line(30, 262, 356, 3); line(500, 262, 370, 3);
  // the blocks: two rows of cabinets, a line of light along each, the pipes that cool them overhead
  for (const [k, Q] of HALL.blocks.entries()) for (const [j, y] of [Q.y, Q.y + 44].entries()) {
    for (let i = 0; i < 7; i++) { box(Q.x + i * 22, y, 21.4, 14, 0, 22, i % 2 ? '#23272e' : '#282d35'); box(Q.x + i * 22 + 3, y + 14, 15, .5, 16.5, 17.6, '#8fa4d8', { ...deco, glow: (i * 3 + k + j) % 5 ? '#b9c8ff' : '#ffb23e', block: k }); }
    box(Q.x, y + 5, Q.w, 3, 25.5, 28, '#7c878e', deco);
  }
  // the one at the end: taller, a screen, and nothing to sit on
  const H = HALL.heart; box(H.x - 40, 8, 80, 22, 0, 27, '#1b1e24'); box(H.x - 22, 30, 44, .6, 11, 21, '#0a1712', { ...deco, glow: '#dfe8ff', block: 8 }); for (const s of [-1, 1]) box(H.x + s * 60 - 8, 10, 16, 16, 0, 24, '#2b3038');
  // the cooling floor: six pumps on their beds, four exchangers along the sides, and the headers over them
  for (const x of [70, 170, 270, 590, 690, 790]) { box(x, 372, 44, 24, 0, 4, '#8b8f8c'); box(x + 4, 376, 22, 16, 4, 14, '#3f6f8a'); box(x + 28, 379, 12, 10, 4, 12, '#6b7378'); box(x + 10, 392.2, 8, .5, 8, 10, '#0a1712', { ...deco, glow: '#46e27a' }); box(x + 12, 300, 5, 76, 24, 28, '#7c878e', deco); }
  for (const x of [50, 220, 560, 730]) { box(x, 316, 120, 22, 0, 16, '#9aa3a6'); for (let i = 0; i < 5; i++) box(x + 10 + i * 24, 315.2, 4, 23.6, 0, 17, '#7f888b', deco); }
  box(24, 296, 852, 7, 23, 29, '#69757c', deco);
  // (v23.8) the cooling's controller: a cabinet on its own by the middle aisle, a gauge and a screen on its front
  const Q = HALL.loop; box(Q.x - 12, Q.y - 26, 24, 14, 0, 24, '#39424b'); box(Q.x - 8, Q.y - 12, 10, .6, 13, 20, '#0a1712', { ...deco, glow: '#39ff9c' }); box(Q.x + 4, Q.y - 12, 5, .6, 14, 19, '#e8e4da', deco);
  for (const x of [120, 330, 570, 780]) for (const y of [90, 210, 350, 450]) B.lights.push({ x, y, r: 96 });
  B.lights.push({ x: H.x, y: 70, r: 90 }, { x: H.x, y: 440, r: 100 });
}
// (v23.8) the fight on the cooling floor, in the hall's own measures: 48 m of it from the door to the back wall
const TALL = 20;
const HALL_POSTS = {
  hall: { gate: { x: 450, y: 446 }, posts: [{ id: 'd1', kind: 'drone', x: 398, y: 318 }, { id: 'd2', kind: 'drone', x: 503, y: 318 }, { id: 't1', kind: 'tender', x: 398, y: 288 }] },
  racks: { gate: { x: 450, y: 322 }, posts: [{ id: 'd1', kind: 'drone', x: 413, y: 150 }, { id: 'd2', kind: 'drone', x: 488, y: 150 }, { id: 't1', kind: 'tender', x: 450, y: 132 }, { id: 'c1', kind: 'camera', x: 450, y: 80 }] }   // (v23.9) between you and the last machine
};
export function hallSite(I, key = 'hall') {
  const O = { x: HALL.L / 2 - 240, y: HALL.D - 480 }, hit = (s, x, y) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
  const solid = (x, y) => { if (y > HALL.D - 4) return 2; let v = 0; for (const s of I.solids) if (hit(s, x, y)) { if (s.side || s.z1 >= TALL) return 2; v = 1; } return v; };
  return { id: 'hall', ox: O.x, oy: O.y, z: 0, solid, door: { x: 450, y: 488 }, ...HALL_POSTS[key] };
}
// (v24.10) City Hall's records room: the largest of the rooms along its back. Shelves of boxes along the wall and in a row of
// their own, and Candela's terminal in the corner. Put in last, so the rest of the inside is as it was.
// (v24.11) The corporation's (`corp`) is the same kind of room in an office tower: steel and grey boxes, and nobody on the floor at night
function installRecords(B, corp = false) {
  const R = B.rooms.filter(R => (R.kind === 'office' || R.kind === 'meeting') && R.w >= 54 && R.h >= 48).sort((a, b) => b.w * b.h - a.w * a.h || a.x - b.x)[0]; if (!R) return;
  B.items = B.items.filter(it => !overlap(it, R)); B.people = B.people.filter(p => !inside(R, p.x, p.y)); Object.assign(R, { kind: 'utility', floor: corp ? '#5d646b' : '#7b7468', pattern: 'concrete' }); if (corp) B.people = [];
  const deco = { solid: false }, shelf = (x, y, w) => { B.add(x, y, w, 8, 0, 40, corp ? '#4a525a' : '#6f6a5e'); for (let i = 0; i * 7 + 6 < w - 1; i++) for (let k = 0; k < 4; k++) B.add(x + 1.5 + i * 7, y + 7.6, 5.6, .8, 3 + k * 9.4, 9 + k * 9.4, (corp ? ['#8f989f', '#7e878e', '#a3abb0'] : ['#b89a68', '#a88a5a', '#c2ab7e'])[(i * 2 + k) % 3], deco); };
  shelf(R.x + 34, R.y + 3, R.w - 38); shelf(R.x + 38, R.y + 25, R.w - 56);
  const x = R.x + 6, y = R.y + 4; B.add(x, y, 22, 10, 0, 13, corp ? '#3a4148' : '#8b6340'); B.add(x + 5, y + 2, 12, 5, 13, 24, corp ? '#23272e' : '#c9c3b2'); B.add(x + 6, y + 7, 10, .5, 15, 23, '#0a1712', { ...deco, glow: corp ? '#8fb4ff' : '#39ff9c' }); B.add(x + 5, y + 7.6, 12, 2.2, 13, 13.8, corp ? '#2b3038' : '#d8d2c2', deco);
  const interaction = { x: x + 11, y: y + 18 }; B.lights.push({ x: interaction.x, y: interaction.y, r: 58 }, { x: R.x + R.w * .7, y: R.y + R.h / 2, r: 54 });
  B.utilityCloset = { x: R.x, y: R.y, w: R.w, h: R.h, cabinet: { x, y, w: 22, h: 10, z0: 0, z1: 24 }, interaction, [corp ? 'archive' : 'records']: true };
}
// (v24.11) kept once found: the town is taken down while you are far from it. The rules ask for it and the tower as the game loads
let CITY=null;
export const cityHall = () => CITY ||= W.buildings.find(b => b.hall && b._u && b._u.spawn) || null;
export const VAN = { L: 58, W: 23, H: 27 };
const MACHINES = { own: { label: 'ANNEX', L: HALL.L, D: HALL.D, build: installHall } };
const CABINET = { last: B => { installUtilityCloset(B); } }, CARRIER = { last: B => { installUtilityCloset(B, true); } }, SERVERS = { first: installServerRoom }, RECORDS = { last: B => installRecords(B) }, ARCHIVE = { last: B => installRecords(B, true) };

// ---------------------------------------------------------------- the buildings
// (v21.0) The Blackout's municipal relay: one downtown office near the spawn, picked by the seed,
// whose back rooms hold a network cabinet. It is a fixed fact of the world, not an option of the
// call, so the client, the server and a test all see the same interior whoever asks first.
let RELAY=undefined;
export function relaySite(){
  if(RELAY!==undefined)return RELAY;
  // only the spawn settlement's own buildings: it is always loaded, so the pick can't depend on
  // what else has streamed in around it
  const pool=W.buildings.filter(b=>b._u&&b._u.spawn&&W.interiorKindOf(b)==='office'&&!b.store&&!b.mall&&!b.bank&&!b.hall&&!b.shop&&!b.gasShop).sort((p,q)=>p.id-q.id);
  const down=pool.filter(b=>W.areaKind(b.x+b.w/2,b.y+b.h/2)==='downtown'),rest=pool.filter(b=>!down.includes(b));
  const k=down.length?Math.floor(W.hash3(W.seedNumber(),77,21)*down.length):0;
  RELAY=null;
  for(const b of [...down.slice(k),...down.slice(0,k),...rest])if(W.insideOf(b,CABINET).utilityCloset){RELAY=b;break;}
  return RELAY;
}
// (v22.5) chapter 2: the town's telephone exchange, another office of the spawn town (never the relay's), picked
// the same way; its back room holds the carrier rack where the fiber to the next city was cut
let EXCHANGE=undefined;
export function exchangeSite(){
  if(EXCHANGE!==undefined)return EXCHANGE;
  const relay=relaySite();
  const pool=W.buildings.filter(b=>b!==relay&&b._u&&b._u.spawn&&W.interiorKindOf(b)==='office'&&!b.store&&!b.mall&&!b.bank&&!b.hall&&!b.shop&&!b.gasShop).sort((p,q)=>p.id-q.id);
  const down=pool.filter(b=>W.areaKind(b.x+b.w/2,b.y+b.h/2)==='downtown'),rest=pool.filter(b=>!down.includes(b));
  const k=down.length?Math.floor(W.hash3(W.seedNumber(),91,53)*down.length):0;
  EXCHANGE=null;
  for(const b of [...down.slice(k),...down.slice(0,k),...rest])if(W.insideOf(b,CARRIER).utilityCloset){EXCHANGE=b;break;}
  return EXCHANGE;
}
// (v22.7) lesson 2.3: the next city's telephone exchange. Its settlement is not always built; until it is (by
// streaming, or with build) this gives null. Once found, its unit is pinned like the spawn town's. The pick depends
// only on the settlement's own buildings, which are the same whenever it is built.
let FAREX=null;
export function farExchangeSite(key,build=false){
  if(FAREX&&FAREX.key===key)return FAREX.b;
  if(!W.settlementReady(key)){if(!build)return null;}
  const u=W.pinSettlement(key);if(!u)return null;
  const pool=W.buildings.filter(b=>b._u&&b._u.key===key&&W.interiorKindOf(b)==='office'&&!b.store&&!b.mall&&!b.bank&&!b.hall&&!b.shop&&!b.gasShop).sort((p,q)=>p.id-q.id);
  const down=pool.filter(b=>W.areaKind(b.x+b.w/2,b.y+b.h/2)==='downtown'),rest=pool.filter(b=>!down.includes(b));
  const k=down.length?Math.floor(W.hash3(W.seedNumber()^u.num,93,59)*down.length):0;
  let b=null;for(const q of [...down.slice(k),...down.slice(0,k),...rest])if(W.insideOf(q,CARRIER).utilityCloset){b=q;break;}
  FAREX={key,b};if(b)W.forgetInside(b);return b;
}
// (v24.11) lesson 6.2: the corporation's tower, one of the twelve largest offices downtown, picked by the seed: a floor wide
// enough for a fight among its desks, and a records room at the back
let TOWER=null;   // (never remembered as none: the town may only be out of reach)
export function towerSite(){
  if(TOWER)return TOWER;
  const relay=relaySite(),exchange=exchangeSite(),pool=W.buildings.filter(b=>b!==relay&&b!==exchange&&b._u&&b._u.spawn&&W.interiorKindOf(b)==='office'&&!b.store&&!b.mall&&!b.bank&&!b.hall&&!b.shop&&!b.gasShop&&W.areaKind(b.x+b.w/2,b.y+b.h/2)==='downtown')
    .sort((p,q)=>q.w*q.h-p.w*p.h||p.id-q.id),big=pool.slice(0,12),k=Math.floor(W.hash3(W.seedNumber(),61,29)*big.length);
  for(const b of [...big.slice(k),...big.slice(0,k),...pool.slice(12)]){const I=W.insideOf(b,ARCHIVE);if(I.utilityCloset&&I.L>=300&&I.D>=240)return TOWER=b;}
  return null;
}
// its floor as a fight's ground: the desks are half cover, the walls full, and the door is the way out. The guards stand among
// the desks, the camera by the records room's door
const FLOORS=new WeakMap();
export function towerFloor(I){
  if(FLOORS.has(I))return FLOORS.get(I);
  const ox=Math.round(I.L/2-FN*CELL/2),oy=I.D-FN*CELL,hit=(s,x,y)=>x>=s.x&&x<=s.x+s.w&&y>=s.y&&y<=s.y+s.h;
  const solid=(x,y)=>{if(x<2||y<2||x>I.L-2||y>I.D-4)return 2;let v=0;for(const s of I.solids)if(hit(s,x,y)){if(s.side||s.z1>=TALL)return 2;v=1;}return v;};
  const grid=buildGrid(ox,oy,solid),C=I.utilityCloset,back=C.y+C.h,taken=new Set();
  const post=(id,kind,x,y)=>{let best=null,bd=Infinity;for(let cy=0;cy<FN;cy++)for(let cx=0;cx<FN;cx++){const k=cy*FN+cx,X=ox+(cx+.5)*CELL,Y=oy+(cy+.5)*CELL,d=Math.hypot(X-x,Y-y);if(grid[k]===0&&Y>back+6&&!taken.has(k)&&d<bd){bd=d;best={k,X,Y};}}taken.add(best.k);return{id,kind,x:best.X,y:best.Y};};
  const E=I.exits.find(e=>e.side==='front')||I.exits[0],deep=I.D-back,mid=C.x+C.w/2;
  const F={id:'tower',ox,oy,z:0,solid,grid,door:{x:E.x,y:E.y-10},gate:{x:E.x,y:E.y-22},posts:[post('g1','guard',I.L*.3,back+deep*.34),post('g2','guard',I.L*.7,back+deep*.34),post('c1','camera',mid<I.L/2?C.x+C.w-8:C.x+8,back+16)]};
  FLOORS.set(I,F);return F;
}
// (v24.11) by id: a town taken down and built again has new objects for the same buildings
export const same=(a,b)=>!!a&&!!b&&a.id===b.id;
export const isExchange=b=>same(exchangeSite(),b)||same(FAREX?.b,b);
// (v22.16) the corporation's switching centre: lessons.js picks the warehouse and says so here (it reads this file, not
// the other way), so its inside gets the server room whoever builds it first
let switchPick=null;
export function setSwitchPick(fn){switchPick=fn;}
const isSwitch=b=>!!(switchPick&&b._u&&b._u.spawn&&switchPick()===b.id);

// ---------------------------------------------------------------- ANNEX
// (v22.20, generator 40; its hall can be gone into since generator 41) ANNEX: one place in each world, 3.5 to 7.5 km from Port Meridian, in a countryside chunk with no road,
// town, water, rail or turbine near it. The chunks of that ring are taken flattest first (the bare land, before any road), and
// the first that is clear is it, so the ground is left as it is. Worked out from the seed alone; the chunk builds it (placeAnnex).
let ANNEX=undefined;
export const ANNEX_F=2200,ANNEX_D=1600;   // its fence: along the front, and deep
export function annexSite(){return ANNEX!==undefined?ANNEX:W.runGen(annexGen());}
function* annexGen(){   // (its slow part, the rail plan of each place it looks at, in steps: a chunk of the ring asks while you play)
  if(ANNEX!==undefined)return ANNEX;
  const seed=W.worldSeed();
  const C=[],R=ANNEX_F/2+100;
  for(let i=-20;i<20;i++)for(let j=-20;j<20;j++){
    const x=(i+.5)*W.CHUNK,y=(j+.5)*W.CHUNK,d=Math.hypot(x,y);if(d<35000||d>75000)continue;
    let lo=Infinity,hi=-Infinity;for(let u=-R;u<=R;u+=R/3)for(let v=-R;v<=R;v+=R/3){const z=W.rawTerrain(x+u,y+v);if(z<lo)lo=z;if(z>hi)hi=z;}
    C.push({x,y,i,j,relief:hi-lo});
  }
  C.sort((a,b)=>a.relief-b.relief||a.i-b.i||a.j-b.j);
  for(const c of C){
    const B={x:c.x-R,y:c.y-R,w:2*R,h:2*R},near=pts=>pts.some(p=>W.inRect(p.x,p.y,B,1000));
    if(W.settlementsNear(B,1500).length)continue;
    yield;yield* W.waterPrefetch(B);if(seed!==W.worldSeed())return null;
    if(W.windFarmsNear(B,600).length)continue;
    let wet=false;for(let u=-R;u<=R&&!wet;u+=R/2)for(let v=-R;v<=R&&!wet;v+=R/2)wet=!!W.waterAt(c.x+u,c.y+v,200);
    if(wet||W.highwaysNear(B,1000).some(H=>near(H.pts))||W.railLinesNear(B,600).some(L=>near(L.pts)))continue;
    const front=frontFrom(c.x,c.y),S=site(siteRect(c.x,c.y,front,ANNEX_F,ANNEX_D),front),g=S.pt(ANNEX_F/2,-60),d=S.pt(ANNEX_F/2,500);   // it faces the city
    const face=(u,v,du,dv)=>{const p=S.pt(u,v),q=S.pt(u+du,v+dv);return{x:p.x,y:p.y,a:Math.atan2(q.y-p.y,q.x-p.x)};},side=face(1250,-164,0,-1);
    const van={...side,meet:{...side,step:20},at:face(1250,-150,1,0)},panel=face(1000,1112,0,1);   // (v23.7) Pascal's van before the fence, and the door's panel behind the hall
    return ANNEX={van,panel,x:c.x,y:c.y,i:c.i,j:c.j,front,box:siteRect(c.x,c.y,front,ANNEX_F,ANNEX_D),gate:{x:g.x,y:g.y},door:{x:d.x,y:d.y},relief:c.relief};
  }
  return ANNEX=null;
}
// ANNEX in its chunk: a long hall without windows, cooling stacks behind it, tanks and switchgear at its sides, a fence round it
// all. Nobody parks there and nobody has put up a sign. Its own stream of numbers, so the rest of the chunk draws as before.
function* placeAnnex(B,T){
  if(Math.hypot(B.x+W.CHUNK/2,B.y+W.CHUNK/2)>75000||Math.hypot(B.x+W.CHUNK/2,B.y+W.CHUNK/2)<35000)return;
  const A=yield* annexGen();if(!A||A.i*W.CHUNK!==B.x||A.j*W.CHUNK!==B.y)return;
  const S=site(A.box,A.front),api=T.api(0xa22e),put=(u,v,w,h,o)=>{const b=api.building(S.rect(u,v,w,h),{front:A.front,shop:false,noProps:true,levels:1,annex:true,sealed:true,...o});b.litRatio=0;return b;};
  api.lot(A.box,'depot',{fence:'chain',gate:S.side.front,access:true,annex:true});
  put(500,500,1200,600,{model:'annex',kind:'warehouse',H:190,color:'#6d757c',annexHall:true,sealed:false});
  for(let i=0;i<4;i++)put(590+i*280,1230,180,180,{model:'stack',H:330,color:'#8d9296',smoke:true});
  for(let i=0;i<2;i++)for(let k=0;k<3;k++)put(110+i*170,520+k*190,140,140,{model:'tank',H:96,color:'#aab0b2'});
  for(let i=0;i<2;i++)for(let k=0;k<8;k++)put(1840+i*140,520+k*74,96,42,{model:'container',H:44,color:'#59646b',cols:['#59646b'],alongU:true});
  for(const[u,v,dx,dv]of[[120,60,0,1],[700,60,0,1],[1500,60,0,1],[2080,60,0,1],[560,440,0,-1],[780,440,0,-1],[1000,440,0,-1],[1200,440,0,-1],[1420,440,0,-1],[1640,440,0,-1],[60,800,1,0],[2140,800,-1,0],[450,1150,0,1],[800,1165,0,1],[1100,1165,0,1],[1400,1165,0,1],[1750,1150,0,1],[60,300,1,0],[2140,300,-1,0],[60,1300,1,0],[2140,1300,-1,0],[300,1540,0,-1],[1100,1540,0,-1],[1900,1540,0,-1],[1196,-128,0,-1],[968,1108,0,1]]){   // (the last two, v23.7: where Pascal parks, and at the door's panel)
    const p=S.pt(u,v),q=S.pt(u+dx,v+dv);T.lamp(p.x,p.y,q.x-p.x,q.y-p.y);}
}

// ---------------------------------------------------------------- Gilbert's cabin
// (v24.12, generator 45) one in each world, 1.5 to 3.3 km from Port Meridian: a small house by itself in a countryside chunk with
// no road, town, water, rail or turbine by it, found as ANNEX is (whose ring begins outside this one). The yard in front of
// it is where lesson 6.3's fight is (lessons.js cabinYard).
let CABIN=undefined;
const CABIN_R=330,CABIN_NEAR=15000,CABIN_FAR=33000;export const YARD=480;
export function cabinSite(){return CABIN!==undefined?CABIN:W.runGen(cabinGen());}
function* cabinGen(){
  if(CABIN!==undefined)return CABIN;
  const seed=W.worldSeed(),C=[],R=CABIN_R;
  for(let i=-9;i<9;i++)for(let j=-9;j<9;j++){
    const x=(i+.5)*W.CHUNK,y=(j+.5)*W.CHUNK,d=Math.hypot(x,y);if(d<CABIN_NEAR||d>CABIN_FAR)continue;
    let lo=Infinity,hi=-Infinity;for(let u=-R;u<=R;u+=R/3)for(let v=-R;v<=R;v+=R/3){const z=W.rawTerrain(x+u,y+v);if(z<lo)lo=z;if(z>hi)hi=z;}
    C.push({x,y,i,j,relief:hi-lo});
  }
  C.sort((a,b)=>a.relief-b.relief||a.i-b.i||a.j-b.j);
  for(const c of C){
    const B={x:c.x-R,y:c.y-R,w:2*R,h:2*R},near=pts=>pts.some(p=>W.inRect(p.x,p.y,B,400));
    if(W.settlementsNear(B,1200).length||W.highwaysNear(B,500).some(H=>near(H.pts)))continue;
    yield;yield* W.waterPrefetch(B);if(seed!==W.worldSeed())return null;
    if(W.windFarmsNear(B,400).length||W.railLinesNear(B,400).some(L=>near(L.pts)))continue;
    let wet=false;for(let u=-R;u<=R&&!wet;u+=R/2)for(let v=-R;v<=R&&!wet;v+=R/2)wet=!!W.waterAt(c.x+u,c.y+v,120);if(wet)continue;
    const front=frontFrom(c.x,c.y);return CABIN={x:c.x,y:c.y,i:c.i,j:c.j,front,box:siteRect(c.x,c.y,front,YARD,YARD),relief:c.relief};   // it faces the city
  }
  return CABIN=null;
}
function* placeCabin(B,T){
  const d=Math.hypot(B.x+W.CHUNK/2,B.y+W.CHUNK/2);if(d<CABIN_NEAR||d>CABIN_FAR)return;
  const A=yield* cabinGen();if(!A||A.i*W.CHUNK!==B.x||A.j*W.CHUNK!==B.y)return;
  const S=site(A.box,A.front),api=T.api(0x6c1b);
  api.lot(A.box,'garden',{cabin:true});
  api.building(S.rect(180,300,120,84),{house:true,levels:1,color:'#8a6f52',front:A.front,shop:false,noProps:true,ridgeX:S.alongX,cabin:true});
  api.building(S.rect(376,330,40,32),{model:'shed',part:true,levels:1,H:26,color:'#6c5a48',front:A.front});
  for(const[u,v]of[[60,420],[120,450],[330,452],[440,440],[452,300],[28,300]]){const p=S.pt(u,v);api.tree(p.x,p.y,13);}
  const p=S.pt(170,292),q=S.pt(170,291);T.lamp(p.x,p.y,q.x-p.x,q.y-p.y);
}
function* placeOwn(B,T){yield* placeAnnex(B,T);yield* placeCabin(B,T);}

// ---------------------------------------------------------------- what the engine asks
export const PLACES = {
  reset() { RELAY = undefined; EXCHANGE = undefined; TOWER = CITY = null; FAREX = null; ANNEX = undefined; CABIN = undefined; },
  chunk: placeOwn,
  room: (b, kind) => kind === 'office' ? same(relaySite(), b) ? CABINET : isExchange(b) ? CARRIER : b._u?.spawn && same(towerSite(), b) ? ARCHIVE : null : kind === 'warehouse' && b.annexHall ? MACHINES : isSwitch(b) ? SERVERS : kind === 'civic' && b._u?.spawn ? RECORDS : null
};
