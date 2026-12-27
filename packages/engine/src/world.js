// Port Meridian — shared, deterministic world generator and world queries.
// Runs unchanged in the browser (rendering + client prediction), in the Node
// room workers (authoritative simulation) and in the offline local host.
//
// The world has no edges. A seeded lattice of settlements
// (cities, towns, villages, airfields) is joined by highways and country roads
// through open countryside. Everything is generated in independent units —
// one per settlement, one per highway, one per 400 m countryside chunk — each a
// pure function of the seed and the unit's coordinates, so the server and every
// browser build the same place no matter which order they load things in.
// Units stream in around players and are forgotten again when nobody is near.
import { CITY_LAYOUT_SCALE, hashSeed, normalizeCitySeed } from './index.js';
import { PARCELS, site, siteRect, frontFrom, farmExtras } from './parcels.js';
import { planShape, wingDist, PASSAGE } from './shapes.js';
import { genInterior, INTERIOR_KINDS, atExit, atTill, exitAt, exitOut } from './interiors.js';

export const WORLD_LIMIT = 3e8;                       // ±30,000 km in each direction (v22.4; it was 300 km)
export const EDGE_WARN = 500000;                      // (v22.4) the HUD warns from 50 km inside the edge
// (v22.4) how far (x, y) is inside the edge, in units: the edge is a square, so the nearer side counts
export const edgeDistance = (x, y) => WORLD_LIMIT - Math.max(Math.abs(x), Math.abs(y));
const CITY_SCALE = CITY_LAYOUT_SCALE;
export const SET_CELL = 30000;                        // one settlement per 3 km lattice cell
const CHUNK = 4000;                            // countryside chunks are 400 m square
export function rngFactory(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
const rnd=Math.random;                     // runtime behaviour
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const smooth01=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const angleWrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function hash3(a,b,c){let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+Math.imul(c|0,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
export function inRect(x,y,r,pad=0){return x>=r.x-pad&&x<=r.x+r.w+pad&&y>=r.y-pad&&y<=r.y+r.h+pad;}
export const hkey=(cx,cy)=>cx*134217728+cy;   // (v22.4: unique within ±67 million cells; it was ±2 million, too few for 30,000 km)
const rectsOverlap=(a,b,pad=0)=>a.x<b.x+b.w+pad&&a.x+a.w>b.x-pad&&a.y<b.y+b.h+pad&&a.y+a.h>b.y-pad;
const rectDist=(r,x,y)=>Math.hypot(Math.max(r.x-x,0,x-(r.x+r.w)),Math.max(r.y-y,0,y-(r.y+r.h)));
const FAR_RECT=()=>({x:-1e9,y:-1e9,w:0,h:0});

// ---- runtime entities (owned by the sim / the client, never by a unit) -------
export const vehicles=[],peds=[],vehicleById=new Map();
let nextVehicleId=1,vehIdAlloc=null;
export function setVehicleIdAllocator(fn){vehIdAlloc=fn;}
export const SPAWN={x:0,y:0,a:0,pk:-1};

// Colour parsing / shading (cached — the rasterizer asks for the same colours thousands of times a frame)
const colorCache=new Map(),shadeCache=new Map();
function rgbaColor(value){
  let out=colorCache.get(value);if(out)return out;
  out=[255,255,255,1];let m;
  if((m=/^#([0-9a-f]{3,8})$/i.exec(value))){
    let h=m[1];if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');
    if(h.length===6||h.length===8)out=[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),h.length===8?parseInt(h.slice(6,8),16)/255:1];
  }else if((m=/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value))){
    const alpha=m[4]===undefined?1:(m[4].endsWith('%')?parseFloat(m[4])/100:parseFloat(m[4]));
    out=[+m[1],+m[2],+m[3],clamp(alpha,0,1)];
  }
  colorCache.set(value,out);return out;
}
function shade(color,amount){
  const key=color+'|'+amount;let s=shadeCache.get(key);if(s)return s;
  const c=rgbaColor(color),f=v=>clamp(Math.round(v*amount),0,255);
  s=`rgba(${f(c[0])},${f(c[1])},${f(c[2])},${c[3]})`;shadeCache.set(key,s);return s;
}

// ===========================================================================
// GENERATION CONTEXT
// Every generator below reads and writes these module-level collections. While a
// unit is being generated they point at that unit's own fresh collections (so a
// unit never sees, or depends on, whatever else happens to be loaded); the rest
// of the time they point at the loaded world, which the renderer and the sim use.
// ===========================================================================
let OGRID,TGRID,XGRID,buildings,trees,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,RACES,LOTS,PROPS,SIGNALS,parks,RUNWAYS,LANES;
let roadHash,bgrid,PGRID,AGRID,RGRID,LGRID,surfCache;
let airport,civic,yard,dtBox,roadXs,roadYs,DISTRICTS,totalRoadLen,roadGraph,PARKED_FILL,FILL_N,rand,UNIT,PARKED;
function newCtx(u){
  return {OGRID:new Map(),TGRID:new Map(),XGRID:new Map(),buildings:[],trees:[],lamps:[],roadPaths:[],roadPieces:[],MECHANICS:[],RAMPS:[],RACES:[],LOTS:[],PROPS:[],SIGNALS:[],parks:[],RUNWAYS:[],LANES:[],
    roadHash:new Map(),bgrid:new Map(),PGRID:new Map(),AGRID:new Map(),RGRID:new Map(),LGRID:new Map(),surfCache:new Map(),
    airport:{...FAR_RECT(),name:'',pads:[],lot:null,lotEnd:null,lotGate:null},civic:FAR_RECT(),yard:FAR_RECT(),dtBox:FAR_RECT(),roadXs:[],roadYs:[],DISTRICTS:[],
    totalRoadLen:0,roadGraph:null,PARKED_FILL:0,FILL_N:{},rand:rngFactory(20261130),UNIT:u,PARKED:[]};
}
function getCtx(){return{OGRID,TGRID,XGRID,buildings,trees,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,RACES,LOTS,PROPS,SIGNALS,parks,RUNWAYS,LANES,roadHash,bgrid,PGRID,AGRID,RGRID,LGRID,surfCache,airport,civic,yard,dtBox,roadXs,roadYs,DISTRICTS,totalRoadLen,roadGraph,PARKED_FILL,FILL_N,rand,UNIT,PARKED};}
function setCtx(C){({OGRID,TGRID,XGRID,buildings,trees,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,RACES,LOTS,PROPS,SIGNALS,parks,RUNWAYS,LANES,roadHash,bgrid,PGRID,AGRID,RGRID,LGRID,surfCache,airport,civic,yard,dtBox,roadXs,roadYs,DISTRICTS,totalRoadLen,roadGraph,PARKED_FILL,FILL_N,rand,UNIT,PARKED}=C);}
const GLOBAL=newCtx(null);setCtx(GLOBAL);
const GEN=()=>UNIT!==null;   // generating a unit right now?

let WORLD_SEED='',SEED_NUM=0,RENDER=true;
// 32-bit seeds for a unit: mixes the city seed, the unit's 38-bit number and a salt.
function seedOf(a,b=0,c=0){let h=Math.imul(SEED_NUM^0x6d2b79f5,0x85ebca6b)|0;for(const v of[a>>>0,Math.floor(a/4294967296),b>>>0,c>>>0]){h=Math.imul(h^v,0x27d4eb2d);h^=h>>>15;}return h>>>0;}
// unit numbers: type 0 settlement (i,j) · 1 highway east (i,j) · 2 highway south (i,j) · 3 chunk (cx,cy)
const unitNum=(type,a,b)=>type*68719476736+(a+131072)*262144+(b+131072);
const ID_SPAN=65536;   // local ids per unit (buildings, props, parked cars …): a metro cell needs more than a city's 8192
// (v22.4) the base of a unit's ids, so every id stays an exact integer (under 2^53). A town's (type 0) is its number,
// as ever; any other unit's number times ID_SPAN passed 2^53, so they are packed after the towns, each type in its own
// range: countryside chunks (type 3) to ±76,000 cells, the rest to ±21,000 (the 30,000 km world needs ±75,000 and ±10,000)
const T36=68719476736, ID_R=t=>t===3?76000:21000, ID_OFF=[0];
for(let t=1;t<=9;t++)ID_OFF[t]=(ID_OFF[t-1]||0)+(t>1?(2*ID_R(t-1)+1)**2:0);
export function idBase(num){
  if(num<T36)return num;
  const t=Math.floor(num/T36),r=num-t*T36,a=Math.floor(r/262144)-131072,b=r%262144-131072,R=ID_R(t);
  if(Math.abs(a)>R||Math.abs(b)>R)throw new Error(`unit ${t}:${a}:${b} is outside the id range`);
  return T36+ID_OFF[t]+(a+R)*(2*R+1)+(b+R);
}

const SEED_ADJ=['amber','brisk','copper','dusky','emerald','foggy','golden','hazy','indigo','jade','keen','lunar','misty','neon','olive','rusty','salty','tidal','velvet','windy','quiet','bright','silver','crimson'];
const SEED_NOUN=['harbor','falcon','ferry','lantern','marina','orchid','pier','quarry','raven','signal','tower','umbra','viaduct','wharf','yonder','zephyr','beacon','canal','delta','ember','summit','alley','bridge','comet'];
const pick=(arr,r=rand)=>arr[Math.floor(r()*arr.length)];
const randomSeedName=()=>`${pick(SEED_ADJ,rnd)}-${pick(SEED_NOUN,rnd)}-${10+Math.floor(rnd()*90)}`;

// ---- place names -------------------------------------------------------------
const NAME_A=['Harbor','Cedar','Mill','Ridge','Copper','Lantern','Willow','Fox','Salt','Iron','Kings','Elm','Brook','Ferry','Granite','Maple','Raven','Signal','Pier','Orchard','Union','Larch','Hollow','Beacon','Chapel','Tanner','Glass','Juniper','Ash','Quarry'];
const NAME_B=['Heights','Side','Point','Hill','Vale','Crossing','Gate','Row','End','Flats','Quarter','Village','Junction','Green','Terrace','Market'];
const NAME_DIR=['North','South','East','West','Old','New','Upper','Lower'];
function genName(rng,used,suffixes=NAME_B){
  for(let i=0;i<60;i++){const n=((rng()<.25?pick(NAME_DIR,rng)+' ':'')+pick(NAME_A,rng)+' '+pick(suffixes,rng)).toUpperCase();if(!used.has(n)){used.add(n);return n;}}
  return 'DISTRICT '+used.size;
}
const TOWN_SUFFIX={city:['CITY','FALLS','BAY','SPRINGS','HEIGHTS','PORT','HAVEN'],town:['TOWN','FORD','BURY','MILLS','FIELD','WELLS','BRIDGE'],village:['HOLLOW','GREEN','END','CORNER','STEAD'],airfield:['FIELD','AIRPARK']};
// countryside names fit the land: [plains, rolling, hills, high hills]
const REGION_SUFFIX=[['FIELDS','FLATS','MEADOWS','FARMS','PRAIRIE','PLAINS'],['DOWNS','VALLEY','WOODS','BOTTOMS','MEADOWS','VALE'],['HILLS','RIDGE','MOOR','KNOBS','HEIGHTS','HOLLOWS'],['MOUNTAINS','PEAKS','RIDGE','BLUFFS','HIGHLANDS','CRAGS']];

// ===========================================================================
// TERRAIN: biomes from flat plains to steep hill country, each settlement
// flattened toward its own level (and its airport pad levelled), and the
// highways and country roads graded through it on cuttings and embankments.
// ===========================================================================
function vnz(x,y,s){const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const a=hash3(ix,iy,s),b=hash3(ix+1,iy,s),c=hash3(ix,iy+1,s),d=hash3(ix+1,iy+1,s);return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy;}
// Biome value 0..1 over ~5 km regions: <.25 plains, .25-.5 rolling, .5-.75 hills, >.75 high hills.
export const BIOMES=[{name:'plains',max:.25},{name:'rolling',max:.5},{name:'hills',max:.75},{name:'high hills',max:1}];
function biomeAt(x,y){
  const s=SEED_NUM|0,v=vnz(x/52000,y/52000,s^0x61)*.75+vnz(x/19000,y/19000,s^0x62)*.25;
  let b=clamp((v-.53)*1.75+.5,0,1);
  const d=Math.hypot(x,y);if(d<26000)b+=(.62-b)*(1-smooth01(d/26000))*.8;   // Port Meridian sits in rolling hills
  return b;
}
export function biomeName(x,y){const b=biomeAt(x,y);return BIOMES.find(q=>b<=q.max).name;}
// hilliness: how much relief the biome carries (plains 0.2, rolling ~1, hills ~2.3, high hills up to 3.8)
const hilliness=b=>b<.25?.2+.5*smooth01(b/.25):b<.5?.7+.8*smooth01((b-.25)/.25):b<.75?1.5+1.3*smooth01((b-.5)/.25):2.8+1*smooth01((b-.75)/.25);
function rawTerrain(x,y){
  const s=SEED_NUM|0,b=biomeAt(x,y),H=hilliness(b),hill=Math.max(0,H-.6),ridge=Math.max(0,H-1.4);
  let z=72+H*55+(vnz(x/11000,y/11000,s^0x11)-.5)*300*Math.min(1.6,.5+H*.5)
    +(vnz(x/4200,y/4200,s^0x22)-.5)*150*H+(vnz(x/1500,y/1500,s^0x33)-.5)*(34+75*hill)+(vnz(x/620,y/620,s^0x36)-.5)*14*hill;
  if(ridge>0){const r=1-Math.abs(vnz(x/1900,y/1900,s^0x44)*2-1);z+=(r*r-.35)*130*ridge+(vnz(x/700,y/700,s^0x55)-.5)*22*ridge;}   // ridges and knolls
  return z<30?30-(30-z)*.35:z;   // valley floors flatten out softly instead of hitting a floor
}
// ===========================================================================
// WATER: moisture regions from desert to wetland, lakes filling the land's own hollows and rivers
// running downhill out of them. Pure functions of the seed and cached; towns stay dry (lakes and
// rivers keep out of their boxes), highways cross rivers on their own grade (an embankment).
// ===========================================================================
export const MOISTURE=[{name:'desert',max:.22},{name:'dry',max:.42},{name:'temperate',max:.7},{name:'wetland',max:1}];
function moistureAt(x,y){
  const s=SEED_NUM|0,v=vnz(x/41000,y/41000,s^0x71)*.7+vnz(x/13000,y/13000,s^0x72)*.3;
  let m=clamp((v-.5)*1.9+.5,0,1);
  const d=Math.hypot(x,y);if(d<30000)m+=(.56-m)*(1-smooth01(d/30000))*.85;   // Port Meridian: temperate country
  return m;
}
export function moistureName(x,y){const m=moistureAt(x,y);return MOISTURE.find(q=>m<=q.max).name;}
// Lakes: one candidate near each corner of the town lattice (the open country between four
// towns) and, in wet country, four ponds around it. Each takes the lowest ground in its search
// area and fills it to the spill height of the widest ring around it that still holds water, so
// the shore follows the land. In a desert the same hollow is a dry salt flat (a playa).
const LAKES=new Map(),LAKE_RINGS=[[600,850,1200,1650,2200,2900,3600,4400,5200],[350,500,700,950,1300,1700,2200,2700]];
function nearRoadLine(hws,x,y,pad){for(const H of hws){if(!inRect(x,y,H.box,pad))continue;const P=H.pts;for(let i=0;i<P.length;i+=3)if(Math.abs(P[i].x-x)<pad+70&&Math.abs(P[i].y-y)<pad+70&&Math.hypot(P[i].x-x,P[i].y-y)<pad+70)return true;}return false;}
function lakeAt(ci,cj,k){
  const key=ci+','+cj+','+k;if(LAKES.has(key))return LAKES.get(key);
  let lake=null;
  const r=rngFactory(seedOf(unitNum(6,ci,cj),0x1a4e+k));r();r();
  const cx0=(ci+.5)*SET_CELL,cy0=(cj+.5)*SET_CELL,a=(k-1)*Math.PI/2+.785+(r()-.5)*.8;
  const C=k===0?{x:cx0+(r()-.5)*4000,y:cy0+(r()-.5)*4000}:{x:cx0+Math.cos(a)*6500,y:cy0+Math.sin(a)*6500};
  const m=moistureAt(C.x,C.y),odds=k===0?(m<.22?.6:m<.42?.35:m<.7?.62:.92):(m<.22?.3:m<.42?.15:m<.7?.4:.8);
  if(r()<odds){
    const Rs=k?2600:5000,step=k?325:400,box={x:C.x-Rs-9000,y:C.y-Rs-9000,w:2*Rs+18000,h:2*Rs+18000};
    const sets=settlementsNear(box,0),hws=[...trunksNear(box,0),...interstatesNear({x:C.x-Rs-1600,y:C.y-Rs-1600,w:2*Rs+3200,h:2*Rs+3200},0)];
    const dry=(x,y,pad)=>sets.some(S=>rectDist(S.box,x,y)<pad)||nearRoadLine(hws,x,y,pad);
    let P=null,zP=Infinity;
    for(let gx=-Rs;gx<=Rs;gx+=step)for(let gy=-Rs;gy<=Rs;gy+=step){
      if(gx*gx+gy*gy>Rs*Rs)continue;const x=C.x+gx,y=C.y+gy;
      if(dry(x,y,1400))continue;const z=landHeight(x,y);if(z<zP){zP=z;P={x,y};}
    }
    if(P){
      let best=null;
      for(const R of LAKE_RINGS[k?1:0]){
        let spill=Infinity,out=null,blocked=false;
        for(let i=0;i<48;i++){const t=i/48*Math.PI*2,x=P.x+Math.cos(t)*R,y=P.y+Math.sin(t)*R;if(dry(x,y,600)){blocked=true;break;}const z=landHeight(x,y);if(z<spill){spill=z;out={x,y};}}
        if(blocked)break;
        if(spill-zP>=3.5)best={R,L:spill-1.6,out};
      }
      // the same hollow found from another candidate of this corner is that lake already
      const dup=best&&[...Array(k).keys()].some(j=>{const o=lakeAt(ci,cj,j);return o&&Math.hypot(o.x-P.x,o.y-P.y)<o.R+best.R;});
      if(best&&!dup)lake={key:'L:'+key,x:P.x,y:P.y,R:best.R,L:best.L,z0:zP,out:best.out,dry:m<.22,m,ci,cj,k};
    }
  }
  if(LAKES.size>20000)LAKES.clear();
  LAKES.set(key,lake);return lake;
}
const lakeCorner=v=>Math.floor(v/SET_CELL-.5);
// Water ahead of need. lakeAt and riverOf are pure, cached functions of the seed, so they can be
// worked out before anything asks, a candidate at a time inside the streaming budget, rather than
// all at once inside whichever generation step (or frame) first touches the terrain nearby: the
// rivers the terrain in B can meet (from lakes within 2.2 km of it), and first the lakes those
// rivers look for (1.8 km further).
function* waterPrefetch(B,wide=false){
  const A={x:B.x-40300,y:B.y-40300,w:B.w+80600,h:B.h+80600};
  for(let ci=lakeCorner(A.x)-1;ci<=lakeCorner(A.x+A.w)+1;ci++)for(let cj=lakeCorner(A.y)-1;cj<=lakeCorner(A.y+A.h)+1;cj++)for(let k=0;k<5;k++)
    if(!LAKES.has(ci+','+cj+','+k)){lakeAt(ci,cj,k);yield;}
  for(const L of lakesNear({x:B.x-22300,y:B.y-22300,w:B.w+44600,h:B.h+44600}))if(!L.dry&&!RIVERS.has(L.key)){riverOf(L);yield;}
  // then the country lanes and wind farms of the squares B's generation will read (lanes look for
  // the lakes); ahead of the player (wide) also the grading of those roads and the highways'
  yield* railPrefetch(B);
  const e=wide?2:1;
  for(let i=Math.floor(B.x/SET_CELL)-e;i<=Math.floor((B.x+B.w)/SET_CELL)+e;i++)for(let j=Math.floor(B.y/SET_CELL)-e;j<=Math.floor((B.y+B.h)/SET_CELL)+e;j++){
    yield* laneAhead(i,j);
    if(!WINDS.has(hkey(i,j))){const N=windNeeds(i,j);if(N){for(let a=Math.floor(N.x/SET_CELL)-1;a<=Math.floor((N.x+N.w)/SET_CELL)+1;a++)for(let b=Math.floor(N.y/SET_CELL)-1;b<=Math.floor((N.y+N.h)/SET_CELL)+1;b++)yield* laneAhead(a,b);yield* railPrefetch(N);}windFarm(i,j);yield;}
    if(!wide)continue;
    for(const k of[0,1]){const L=LANE_SK.get(hkey(i,j)*2+k);if(L&&!L.prof){roadGrade(L);yield;}}
    for(const d of[0,1]){const H=highway(i,j,d);if(!H.prof){roadGrade(H);yield;}}
  }
}
// (v25.16) the lanes of a square, with the lakes they look for first, one at a time. A lane asked for its lakes all at once, and a
// wind farm for whole railway lines: up to two thirds of a second in one frame.
function* laneAhead(i,j){
  if(LANE_SK.has(hkey(i,j)*2)&&LANE_SK.has(hkey(i,j)*2+1))return;
  const x=i*SET_CELL-6200,y=j*SET_CELL-6200,s=SET_CELL+12400;   // (the box lane() looks in, and its margin)
  for(let ci=lakeCorner(x)-1;ci<=lakeCorner(x+s)+1;ci++)for(let cj=lakeCorner(y)-1;cj<=lakeCorner(y+s)+1;cj++)for(let k=0;k<5;k++)
    if(!LAKES.has(ci+','+cj+','+k)){lakeAt(ci,cj,k);yield;}
  for(const k of[0,1])if(!LANE_SK.has(hkey(i,j)*2+k)){lane(i,j,k);yield;}
}
export function lakesNear(box,pad=0){
  const out=[];
  for(let ci=lakeCorner(box.x)-1;ci<=lakeCorner(box.x+box.w)+1;ci++)for(let cj=lakeCorner(box.y)-1;cj<=lakeCorner(box.y+box.h)+1;cj++)for(let k=0;k<5;k++){
    const L=lakeAt(ci,cj,k);if(L&&rectsOverlap({x:L.x-L.R,y:L.y-L.R,w:2*L.R,h:2*L.R},box,pad))out.push(L);
  }
  return out;
}
// Rivers: out of a lake's spill point, downhill by steepest descent (with a little inertia so they
// meander rather than zigzag) until they reach another lake, a town, flat ground or 14 km. The
// water level never rises downstream; the width grows with the distance run. Dry country has few.
const RIVERS=new Map(),RIVER_STEP=140;
// a path from p heading for target T (or, without one, simply downhill); null if it can't
function riverPath(L,T,sets){
  let p={x:L.out.x,y:L.out.y},dx=L.out.x-L.x,dy=L.out.y-L.y;{const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;}
  const pts=[{x:p.x,y:p.y}],zs=[landHeight(p.x,p.y)];let z=zs[0];
  for(let i=0;i<(T?150:100);i++){
    let best=null;
    for(let a=-3;a<=3;a++){
      const t=a*.3,ux=dx*Math.cos(t)-dy*Math.sin(t),uy=dx*Math.sin(t)+dy*Math.cos(t),q={x:p.x+ux*RIVER_STEP,y:p.y+uy*RIVER_STEP},zq=landHeight(q.x,q.y);
      const sc=zq+Math.abs(a)*.6+(T?Math.hypot(T.x-q.x,T.y-q.y)*.03:0);
      if(!best||sc<best.sc)best={q,zq,sc,ux,uy};
    }
    if(!T&&best.zq>z+1.5)return{pts,zs,end:'pond'};   // a hollow with no way out: it sinks into it
    if(sets.some(S=>rectDist(S.box,best.q.x,best.q.y)<500))return T?null:{pts,zs,end:'town'};
    p=best.q;dx=dx*.5+best.ux*.5;dy=dy*.5+best.uy*.5;{const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;}
    z=Math.min(z,best.zq);pts.push({x:p.x,y:p.y});zs.push(best.zq);
    if(T&&Math.hypot(T.x-p.x,T.y-p.y)<T.R*.8)return{pts,zs,end:'lake'};
  }
  return T?null:{pts,zs,end:'far'};
}
// Rivers: out of a lake's spill point to a lower lake within 16 km (the nearest that can be
// reached without cutting a gorge), the water falling evenly from one level to the other; failing
// that, downhill (with a little inertia, so they meander) until a hollow, a town or 14 km. The
// width grows with the distance run; one that sinks away thins out. Dry country has few rivers.
function riverOf(L){
  if(!L||L.dry)return null;if(RIVERS.has(L.key))return RIVERS.get(L.key);
  let river=null;
  const r=rngFactory(seedOf(unitNum(7,L.ci,L.cj),0x51e7+L.k));r();
  if(r()<(L.m<.42?.35:L.m<.7?.75:.92)){
    const box={x:L.x-18000,y:L.y-18000,w:36000,h:36000},sets=settlementsNear(box,0);
    const lower=lakesNear(box,0).filter(q=>q!==L&&!q.dry&&q.L<L.L-2&&Math.hypot(q.x-L.x,q.y-L.y)<16000).sort((a,b)=>Math.hypot(a.x-L.x,a.y-L.y)-Math.hypot(b.x-L.x,b.y-L.y));
    let path=null,wl=null;
    for(const T of lower.slice(0,3)){
      const P=riverPath(L,T,sets);if(!P)continue;
      const n=P.pts.length,lv=P.zs.map((_,i)=>L.L+(T.L-L.L)*i/(n-1));
      if(P.zs.some((z,i)=>z-lv[i]>22))continue;   // it would need a gorge
      path=P;wl=lv;break;
    }
    if(!path){path=riverPath(L,null,sets);wl=[];for(let i=0;i<path.pts.length;i++)wl.push(Math.min(i?wl[i-1]:L.L,path.zs[i]-1.2));}
    const pts=path.pts,n=pts.length;
    if(n>=8){
      const w=[],fac=.8+.5*L.m;
      for(let i=0;i<n;i++){let ww=clamp(46+i*RIVER_STEP*.006,46,150)*fac;if(path.end!=='lake')ww*=clamp((n-1-i)/6,.25,1);w.push(ww);}
      const xs=pts.map(q=>q.x),ys=pts.map(q=>q.y),bx=Math.min(...xs),by=Math.min(...ys);
      river={key:'R:'+L.key,pts,wl,w,end:path.end,box:{x:bx-200,y:by-200,w:Math.max(...xs)-bx+400,h:Math.max(...ys)-by+400}};
    }
  }
  if(RIVERS.size>20000)RIVERS.clear();
  RIVERS.set(L.key,river);return river;
}
export function riversNear(box,pad=0){
  const out=[];for(const L of lakesNear({x:box.x-22000,y:box.y-22000,w:box.w+44000,h:box.h+44000})){const R=riverOf(L);if(R&&rectsOverlap(R.box,box,pad))out.push(R);}
  return out;
}
// Rivers by 2 km cell, for the terrain and the water queries.
const RIVER_CELLS=new Map();
function riversAt(x,y){
  const k=hkey(Math.floor(x/2000),Math.floor(y/2000));let l=RIVER_CELLS.get(k);
  if(!l){const cx=Math.floor(x/2000)*2000,cy=Math.floor(y/2000)*2000;l=riversNear({x:cx,y:cy,w:2000,h:2000},300);if(RIVER_CELLS.size>40000)RIVER_CELLS.clear();RIVER_CELLS.set(k,l);}
  return l;
}
// where on river R the point is closest: {d, wl, w}
function riverDist(R,x,y){
  let best=null;const P=R.pts;
  for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1];if(Math.abs(a.x-x)>400||Math.abs(a.y-y)>400)continue;
    const ux=b.x-a.x,uy=b.y-a.y,L2=ux*ux+uy*uy||1,t=clamp(((x-a.x)*ux+(y-a.y)*uy)/L2,0,1),d=Math.hypot(a.x+ux*t-x,a.y+uy*t-y);
    if(!best||d<best.d)best={d,wl:R.wl[i]+(R.wl[i+1]-R.wl[i])*t,w:R.w[i]+(R.w[i+1]-R.w[i])*t};
  }
  return best;
}
// the channel a river has cut: a bed below its water, banks blending out to the land
function carveWater(x,y,z){
  for(const R of riversAt(x,y)){
    if(!inRect(x,y,R.box,0))continue;
    const q=riverDist(R,x,y);if(!q)continue;
    const half=q.w/2,bank=q.w*.7+40;if(q.d>=half+bank)continue;
    const depth=3+q.w*.05,bed=q.d<half?q.wl-depth*(1-(q.d/half)**2)-.6:q.wl-.6;
    const t=q.d<half?0:smooth01((q.d-half)/bank);
    z=Math.min(z,bed+(z-bed)*t);
  }
  return z;
}
// Is there water here (or within pad of here)? → {z, kind:'lake'|'river'|'playa'} or null
export function waterAt(x,y,pad=0){
  for(const L of lakesNear({x,y,w:0,h:0},pad))if(Math.hypot(L.x-x,L.y-y)<L.R+pad&&landHeight(x,y)<L.L+(pad?2:0))return{z:L.L,kind:L.dry?'playa':'lake',lake:L};
  for(const R of riversAt(x,y)){if(!inRect(x,y,R.box,pad))continue;const q=riverDist(R,x,y);if(q&&q.d<q.w/2+pad)return{z:q.wl,kind:'river',river:R};}
  return null;
}
// ---- Town footprints ----
// A town fills its box only toward the middle: each outer side wavers inward (long straight
// stretches here and there, some sides straight all along) and the corners are rounded, so from
// the air the built-up area looks grown rather than cut out. Sides a metro cell shares with its
// neighbours stay whole, and no side cuts into the core. townInset(S,x,y): distance inside that
// edge, negative outside it (world units). The plateau a town sits on, where its parcels and side
// streets go, and the client's metro ground tint all follow it.
const TOWN_FP=new Map();
function n1(t,s){const i=Math.floor(t),f=t-i,u=f*f*(3-2*f);return hash3(i,s,0x5eed)*(1-u)+hash3(i+1,s,0x5eed)*u;}
function townShape(S){
  let F=TOWN_FP.get(S.key);if(F)return F;
  const B=S.box,C=S.core||B,M=S.metro,h=k=>hash3(S.i*7919+k,S.j*104729-k,0x70e5);
  const shared=(dx,dy)=>!!M&&M.cells.some(q=>q[0]===S.i+dx&&q[1]===S.j+dy);
  const side=(k,dx,dy,depth,room)=>{
    if(shared(dx,dy))return null;
    const amp=h(k)<.12?0:Math.min((.06+.12*h(k+10))*depth,Math.max(0,room-300)),fq=(1.2+2*h(k+20))/(dx?B.h:B.w),ph=h(k+30)*97,sd=Math.floor(h(k+40)*1e6);
    return t=>{if(!amp)return 0;const n=n1(t*fq+ph,sd)*.65+n1(t*fq*2.3+ph*1.7,sd+1)*.35;const v=clamp((n-.36)/.5,0,1);return amp*v*v*(3-2*v);};
  };
  // room: how far a side may come in. A town keeps its core; a metro cell's core is nearly all of
  // it, so there the outer sides may come in up to 30% of the cell, short of its airport sites.
  const room=M?(k,depth)=>{let r=.3*depth;for(const P of S.pads)r=Math.min(r,k==='L'?P.x-B.x:k==='R'?B.x+B.w-P.x-P.w:k==='T'?P.y-B.y:B.y+B.h-P.y-P.h);return Math.max(0,r);}
    :(k)=>k==='L'?C.x-B.x:k==='R'?B.x+B.w-C.x-C.w:k==='T'?C.y-B.y:B.y+B.h-C.y-C.h;
  F={L:side(1,-1,0,B.w,room('L',B.w)),R:side(2,1,0,B.w,room('R',B.w)),T:side(3,0,-1,B.h,room('T',B.h)),B:side(4,0,1,B.h,room('B',B.h))};
  const rc=k=>(.12+.3*h(k))*Math.min(B.w,B.h)*.5;
  F.rLT=F.L&&F.T?rc(5):0;F.rRT=F.R&&F.T?rc(6):0;F.rLB=F.L&&F.B?rc(7):0;F.rRB=F.R&&F.B?rc(8):0;
  if(TOWN_FP.size>4000)TOWN_FP.clear();
  TOWN_FP.set(S.key,F);return F;
}
export function townInset(S,x,y){
  const F=townShape(S),B=S.box;
  const dl=F.L?x-B.x-F.L(y):Infinity,dr=F.R?B.x+B.w-x-F.R(y):Infinity,dt=F.T?y-B.y-F.T(x):Infinity,db=F.B?B.y+B.h-y-F.B(x):Infinity;
  let d=Math.min(dl,dr,dt,db);
  const corner=(a,b,r)=>{if(r>0&&a<r&&b<r){const q=r-Math.hypot(r-a,r-b);if(q<d)d=q;}};
  corner(dl,dt,F.rLT);corner(dr,dt,F.rRT);corner(dl,db,F.rLB);corner(dr,db,F.rRB);
  return d;
}
// A parcel at the edge of the built-up area: past the footprint never; in the last EDGE_FEATHER
// inside it, more and more often the closer to the edge (in clumps), so houses thin out raggedly.
const EDGE_FEATHER=400;
function outsideTownEdge(x,y,w,h){
  const S=UNIT.S;if(!S||!S.box)return false;
  const cx=x+w/2,cy=y+h/2,d=townInset(S,cx,cy)-Math.max(w,h)*.5;
  if(d>=EDGE_FEATHER)return false;if(d<=0)return true;
  const k=d/EDGE_FEATHER,keep=.25+.75*k*k*(3-2*k);
  return hash3(Math.floor(cx/260),Math.floor(cy/260),0xfea7)>=keep;
}
const FLAT_FADE=2600,PAD_FADE=1400;
// Land before the roads are graded in: raw terrain, eased toward each settlement's own level.
// (v25.16) Asked thousands of times a frame, nearly always about the same lattice square: the nine towns round it are kept from
// one question to the next, and a town or pad further off than its fade along one axis is passed over before any square root.
// Each key and distance was a small object, and the browser's clean-ups of them were the pauses on long drives.
let LH_I=NaN,LH_J=NaN,LH_S=[];
const rectBeyond=(r,x,y,d)=>r.x-x>=d||x-(r.x+r.w)>=d||r.y-y>=d||y-(r.y+r.h)>=d;
function landHeight(x,y){
  let z=rawTerrain(x,y);
  const i0=Math.round(x/SET_CELL),j0=Math.round(y/SET_CELL);
  if(i0!==LH_I||j0!==LH_J){const l=[];for(let i=i0-1;i<=i0+1;i++)for(let j=j0-1;j<=j0+1;j++)l.push(settlement(i,j));LH_I=i0;LH_J=j0;LH_S=l;}
  for(const S of LH_S){   // (none for a place that is no number, as at start-up)
    // the centre keeps S.relief of the hills, the outskirts (suburbs, airport room) S.outer: most of
    // it on gentle land, about half in hill country so the ring roads stay drivable
    let e=rectBeyond(S.box,x,y,FLAT_FADE)?Infinity:rectDist(S.box,x,y);
    if(e<FLAT_FADE){
      // the plateau follows the town's footprint, and never reaches further than FLAT_FADE past its
      // box: a metro cell has no edge on its seams, so the footprint alone ran on into its
      // neighbour at full strength and stopped dead there, a 1-2 m step in the land (v17.7)
      e=Math.max(0,-townInset(S,x,y),e);
      if(e<FLAT_FADE){
      const d=rectDist(S.core,x,y),rel=d<=0?S.relief:S.relief+(S.outer-S.relief)*smooth01(d/FLAT_FADE),w=1-smooth01(e/FLAT_FADE);
      z+=(S.base+(z-S.base)*rel-z)*w;
    }}
    // the airport (whichever of its candidate sites it takes) needs a level field
    for(const P of S.pads){if(rectBeyond(P,x,y,PAD_FADE))continue;const e=rectDist(P,x,y);if(e<PAD_FADE){const w=1-smooth01(e/PAD_FADE);z+=(S.base+(z-S.base)*.04-z)*w;}}
  }
  return z;
}
// Highways and country roads: a smoothed height profile along each, and the land graded to it
// across a flat bed (the road plus shoulders) with cut or fill slopes about 1:3 either side.
const HW_FLAT=110,HW_FMAX=520,HW_CELL=500,HCELL=2500,hwCells=new Map();
function roadGrade(H){
  if(H.prof)return H;
  const pts=H.pts,n=pts.length,z=new Float64Array(n);
  for(let k=0;k<n;k++)z[k]=landHeight(pts[k].x,pts[k].y);
  const ends=H.lane?[gradeAt(H.ends[0],pts[0].x,pts[0].y),gradeAt(H.ends[1],pts[n-1].x,pts[n-1].y)]:[z[0],z[n-1]];   // a lane's ends sit level with the highways it joins
  for(const W of[22,14,8]){   // three box passes ≈ a gaussian over ±1 km
    const c=new Float64Array(n+1);for(let k=0;k<n;k++)c[k+1]=c[k]+z[k];
    for(let k=0;k<n;k++){const a=Math.max(0,k-W),b=Math.min(n-1,k+W);z[k]=(c[b+1]-c[a])/(b-a+1);}
  }
  // pin both ends to the towns' streets over the first and last 900 units
  let cum=0;for(let k=1;k<n;k++)cum+=Math.hypot(pts[k].x-pts[k-1].x,pts[k].y-pts[k-1].y);
  const pin=H.lane?2200:900;   // a lane eases off a highway's embankment over 220 m
  let s=0;for(let k=0;k<n;k++){if(k)s+=Math.hypot(pts[k].x-pts[k-1].x,pts[k].y-pts[k-1].y);const wa=1-smooth01(s/pin),wb=1-smooth01((cum-s)/pin);z[k]+=(ends[0]-z[k])*wa+(ends[1]-z[k])*wb;}
  // each cell keeps the range of point indices that could be nearest within reach of it
  // (one range: a road passes a cell once), packed as lo*65536+hi
  const grid=new Map(),R=H.width/2+HW_FLAT+HW_FMAX+HW_CELL;
  for(let k=0;k<n;k++){const p=pts[k];for(let i=Math.floor((p.x-R)/HW_CELL);i<=Math.floor((p.x+R)/HW_CELL);i++)for(let j=Math.floor((p.y-R)/HW_CELL);j<=Math.floor((p.y+R)/HW_CELL);j++){const key=hkey(i,j),v=grid.get(key);grid.set(key,v===undefined?k*65536+k:Math.floor(v/65536)*65536+k);}}
  H.prof=z;H.grid=grid;H.half=H.width/2;return H;
}
function gradedNear(x,y){
  const key=hkey(Math.floor(x/HCELL),Math.floor(y/HCELL));let l=hwCells.get(key);
  if(!l){const cx=Math.floor(x/HCELL)*HCELL,cy=Math.floor(y/HCELL)*HCELL;l=highwaysNear({x:cx,y:cy,w:HCELL,h:HCELL},900);if(hwCells.size>3000)hwCells.clear();hwCells.set(key,l);}
  return l;
}
function baseTerrainHeight(x,y){
  let z=carveWater(x,y,landHeight(x,y));   // river channels first: a highway grades over them (an embankment)
  for(const L of railGradedNear(x,y)){const r=railBedAt(L,x,y,z);if(r!==null)z=r;}   // the express lines' cuttings and embankments (the roads' beds are graded after, and win)
  for(const H0 of gradedNear(x,y)){
    const H=roadGrade(H0),v=H.grid.get(hkey(Math.floor(x/HW_CELL),Math.floor(y/HW_CELL)));if(v===undefined)continue;
    const pts=H.pts,lo=Math.floor(v/65536),hi=v-lo*65536;let best=Infinity,bk=-1;
    for(let k=lo;k<=hi;k++){const dx=pts[k].x-x,dy=pts[k].y-y,d=dx*dx+dy*dy;if(d<best){best=d;bk=k;}}
    // nearest point on the two segments either side of the nearest vertex
    let dl=Math.sqrt(best),pz=H.prof[bk];
    for(const k of[bk-1,bk]){if(k<0||k+1>=pts.length)continue;const a=pts[k],b=pts[k+1],ux=b.x-a.x,uy=b.y-a.y,L2=ux*ux+uy*uy||1,t=clamp(((x-a.x)*ux+(y-a.y)*uy)/L2,0,1),d=Math.hypot(a.x+ux*t-x,a.y+uy*t-y);if(d<dl){dl=d;pz=H.prof[k]+(H.prof[k+1]-H.prof[k])*t;}}
    const flat=H.half+HW_FLAT,F=clamp(Math.abs(z-pz)*3,90,HW_FMAX);
    if(dl>=flat+F)continue;
    const w=dl<=flat?1:1-smooth01((dl-flat)/F);z+=(pz-z)*w;
  }
  return clamp(z,-60,1400);
}
const terrainHeightCache=new Map();
function terrainHeight(x,y){
  const ix=Math.round(x*10),iy=Math.round(y*10),key=ix*67108864+iy;
  const cached=terrainHeightCache.get(key);if(cached!==undefined)return cached;
  const h=baseTerrainHeight(x,y);
  if(terrainHeightCache.size>300000)terrainHeightCache.clear();
  terrainHeightCache.set(key,h);return h;
}

// ===========================================================================
// SKELETON: settlements on a jittered lattice and the roads between them.
// Pure functions of the seed and lattice coordinates, cached.
// ===========================================================================
// METROS: now and then (and always around Port Meridian) two or three neighbouring cells have
// grown together into one metro area: one basin of city with a big downtown in the core cell,
// smaller downtowns in the others, an arterial grid running right across it and suburbs filling
// the space between. The lattice is cut into 4×4 blocks; a block holds at most one metro (so
// they never touch), shaped as a pair, a line of three or an L of three.
const METRO_B=4,METRO_P=.18,METROS=new Map();
const METRO_SHAPES=[[[0,0],[1,0]],[[0,0],[0,1]],[[-1,0],[0,0],[1,0]],[[0,-1],[0,0],[0,1]],[[0,0],[1,0],[0,1]],[[0,0],[-1,0],[0,1]],[[0,0],[1,0],[0,-1]],[[0,0],[-1,0],[0,-1]]];
function metroAt(bi,bj){
  const k=hkey(bi,bj);if(METROS.has(k))return METROS.get(k);
  const r=rngFactory(seedOf(unitNum(5,bi,bj),0x3e7a0));r();r();
  const spawn=bi===0&&bj===0;let M=null;
  if(spawn||r()<METRO_P){   // Port Meridian: the core with East and South Meridian
    const shape=spawn?METRO_SHAPES[4]:METRO_SHAPES[Math.floor(r()*METRO_SHAPES.length)];
    const ci=spawn?0:bi*METRO_B+Math.floor(r()*2),cj=spawn?0:bj*METRO_B+Math.floor(r()*2);   // offsets of ±1 stay in the block
    M={key:'M:'+bi+':'+bj,ci,cj,cells:shape.map(([a,b])=>[ci+a,cj+b])};
  }
  if(METROS.size>4000)METROS.clear();
  METROS.set(k,M);return M;
}
function metroOf(i,j){const M=metroAt(Math.floor((i+1)/METRO_B),Math.floor((j+1)/METRO_B));return M&&M.cells.some(c=>c[0]===i&&c[1]===j)?M:null;}
const inMetro=(M,i,j)=>!!M&&M.cells.some(c=>c[0]===i&&c[1]===j);
// AIRPORTS: three sizes, by region. A region is one of the metros' 4×4 blocks of the lattice
// (12 km across). A metro's core has the international airport: two staggered parallel runways,
// each with its own taxiway, a long terminal with piers out across the apron, cargo sheds and a
// tall tower. A region without a metro has one city with a regional airport and its jet runway.
// Every other city, and every airfield, has a small field: a short strip with a part taxiway,
// a club house and a row of hangars. Each airport is laid out from its own roll: runway length
// (and stagger), which end the buildings start from, the order, number and sizes of the
// buildings, a tower or none, the helipads, what's parked where. Coordinates are local as for
// apR: x along the runway, y from the runway side toward the town.
const REGION_HUB=new Map();
// the same draw settlement() makes for its kind, without building the settlement
function cityRoll(i,j){const r=rngFactory(seedOf(unitNum(0,i,j),11));for(let k=0;k<7;k++)r();return r()<.3;}
function regionHub(bi,bj){
  const k=hkey(bi,bj);if(REGION_HUB.has(k))return REGION_HUB.get(k);
  let best=null,bh=-1;
  if(!metroAt(bi,bj))for(let i=bi*METRO_B-1;i<bi*METRO_B+3;i++)for(let j=bj*METRO_B-1;j<bj*METRO_B+3;j++){
    if(!cityRoll(i,j))continue;const h=hash3(i,j,0x4ab1);if(h>bh){bh=h;best=[i,j];}}
  if(REGION_HUB.size>4000)REGION_HUB.clear();
  REGION_HUB.set(k,best);return best;
}
function airportTier(S){
  if(S.metro)return S.metro.role==='core'?'intl':null;
  if(S.kind==='airfield')return'field';
  if(S.kind!=='city')return null;
  const h=regionHub(Math.floor((S.i+1)/METRO_B),Math.floor((S.j+1)/METRO_B));
  return h&&h[0]===S.i&&h[1]===S.j?'regional':'field';
}
const AP_HANGAR=['#8f9a99','#9a948a','#a3a9a4','#8b8f86','#b0aa9a','#7f8c90'],AP_HOUSE=['#c9c2ad','#b8bfb6','#d2c7b1','#a9b4b8','#c4b49a'];
function airportPlan(S){
  const tier=airportTier(S);if(!tier)return null;
  const r=rngFactory(seedOf(S.num,0xa1e7)),R=(a,b)=>a+r()*(b-a),I=(a,b)=>a+Math.floor(r()*(b-a+1)),rd=Math.round;
  const P={tier,W:0,H:0,runways:[],taxiways:[],bld:[],pads:[],spots:[],ramps:[],masts:[],lot:null};
  // a row of buildings, fronts on the line y0, from one end of [x0,x1] or the other; returns the
  // x extent it took
  const row=(items,y0,x0,x1,fromEnd,gap=[60,160])=>{
    let x=x0;const placed=[];
    for(const b of items){const g=b.gap??R(gap[0],gap[1]);x+=g;placed.push({...b,x,y:y0+(b.dy||0)});x+=b.w;}
    if(fromEnd)for(const b of placed)b.x=x1-(b.x-x0)-b.w;
    for(const b of placed){delete b.gap;delete b.dy;P.bld.push(b);}
    return fromEnd?[x1-(x-x0),x1]:[x0,x];
  };
  const hangar=(w,h,H)=>({kind:'warehouse',w:rd(w),h:rd(h),H:rd(H),levels:1,roof:.5,color:pick(AP_HANGAR,r)});
  const masts=(y,xs)=>{for(const x of xs)P.masts.push({dx:rd(x),dy:y});};
  // aircraft along the apron: [type,count] pairs spread from x0 toward x1, noses toward the taxiway
  const apron=(list,y,x0,x1)=>{
    let x=x0;const dir=x1>x0?1:-1;
    for(const[type,n]of list)for(let k=0;k<n;k++){const half=type==='jet'?100:75;x+=dir*(half+R(10,60));if((x1-x)*dir<half)return;P.spots.push({type,dx:rd(x),dy:y,a:'out'});x+=dir*half;}
  };
  if(tier==='field'){
    // a short strip: 340–480 m (an airfield's own 440–560 m), 20–24 m wide; a taxiway along part of it
    const big=S.kind==='airfield',L=rd(big?R(4400,5600):R(3400,4800)),rw=big?240:200;
    P.W=L+600;P.runways.push({x:300,y:300,w:L,h:rw});
    const ty=300+rw+220,tl=rd(L*R(.45,.85)),west=r()<.5,tx=west?420:300+L-120-tl;
    P.taxiways.push({x:tx,y:ty,w:tl,h:110});
    const y0=ty+110+340,items=[];
    const house={kind:'block',w:rd(R(300,520)),h:rd(R(200,280)),levels:I(1,2),roof:.5,color:pick(AP_HOUSE,r)};
    const tower=r()<(big?.7:.4)?{kind:'tower',w:70,h:70,levels:I(3,5),roof:.5,color:'#c0c7bd',dy:40,gap:40}:null;
    const hangars=[];for(let k=I(1,big?4:3);k>0;k--)hangars.push(hangar(R(240,420),R(220,320),R(70,100)));
    if(r()<.35)hangars.push({...hangar(R(700,1000),160,55)});   // a row of T-hangars
    const mid=r()<.4&&hangars.length>1,front=mid?hangars.splice(0,Math.ceil(hangars.length/2)):[];
    items.push(...front,house);if(tower)items.push(tower);items.push(...hangars);
    const[a,b]=row(items,y0,west?380:300,P.W-300,!west);
    if(r()<(big?.8:.45)){const px=west?b+160:a-160-180;if(px>200&&px+180<P.W-200)P.pads.push({x:rd(px),y:y0+40,w:180,h:180});}
    masts(y0-40,[a+R(80,200),(a+b)/2,b-R(80,200)].slice(0,I(1,3)));
    apron([['plane',I(1,3)],['jet',r()<(big?.35:.12)?1:0]],y0-170,west?a+40:b-40,west?P.W-200:200);
    const deep=Math.max(...P.bld.map(q=>q.y+q.h),...P.pads.map(q=>q.y+q.h),y0+180);
    P.lot={dy:deep+90,w:rd(R(420,640)),h:200};P.H=P.lot.dy+P.lot.h+20;
  }else if(tier==='regional'){
    // a 600–680 m jet runway with a full-length taxiway; terminal and tower, hangars, perhaps a
    // cargo shed and a fire station, helipads past the row; two stunt ramps where there's room
    const L=rd(R(6000,6800));P.W=L+600;
    P.runways.push({x:300,y:350,w:L,h:300});P.taxiways.push({x:700,y:900,w:L-800,h:150});
    const y0=1480,west=r()<.5;
    const term=[{kind:'block',w:rd(R(900,1400)),h:rd(R(360,440)),levels:I(2,3),roof:.5,color:pick(['#b4b9b2','#c3c1b6','#a9b6bb','#bdb5a4'],r),front:0}];
    const twr={kind:'tower',w:100,h:100,levels:I(6,8),roof:.5,color:'#c0c7bd',dy:rd(R(0,120)),gap:rd(R(80,200))};
    if(r()<.5)term.push(twr);else term.unshift(twr);
    const hangars=[];for(let k=I(2,4);k>0;k--)hangars.push(hangar(R(460,680),R(380,460),R(100,135)));
    if(r()<.5)hangars.push(hangar(R(700,900),R(300,360),90));
    if(r()<.4)hangars.splice(I(0,hangars.length),0,{kind:'block',w:260,h:200,levels:1,roof:.5,color:'#b5473c'});   // the fire station
    const at=r(),items=at<.4?[...term,...hangars]:at<.75?[...hangars.slice(0,1),...term,...hangars.slice(1)]:[...hangars,...term];
    const[a,b]=row(items,y0,400,P.W-300,!west);
    const room=west?[b,P.W-300]:[300,a];
    let free=room[1]-room[0];
    if(free>700){P.pads.push({x:rd(west?room[0]+250:room[1]-430),y:1180,w:180,h:180});if(free>1000)P.pads.push({x:rd(west?room[0]+550:room[1]-730),y:1180,w:180,h:180});}
    if(free>2200){const c=west?room[0]+1500:room[1]-1500;P.ramps.push({dx:rd(c-650),dy:1650,a:0},{dx:rd(c+650),dy:1550,a:Math.PI});}
    for(let x=a+120;x<b;x+=rd(R(1100,1500)))P.masts.push({dx:rd(x),dy:1440});
    apron([['plane',I(1,2)],['jet',I(1,3)]],1250,west?a+60:b-60,west?b:a);
    P.lot={dy:1990,w:800,h:290};P.H=2300;
  }else{
    // international: two 840–920 m runways, staggered, the far one and the near one each with a
    // taxiway on its town side; a terminal hall with two to four piers out across the apron
    // (airliner stands down both sides of each), a tall tower, cargo and maintenance sheds at the
    // far end of the hall, a GA apron for the small stuff, helipads and a big car park
    const L=rd(R(8400,9200)),st=rd(R(500,1000)),eA=r()<.5;P.W=L+st+600;
    const xA=eA?300+st:300,xB=eA?300:300+st;
    P.runways.push({x:xA,y:300,w:L,h:340},{x:xB,y:1300,w:L,h:340});
    P.taxiways.push({x:xA+400,y:880,w:L-800,h:160},{x:xB+400,y:1880,w:L-800,h:170});
    const y0=3050,hw=rd(R(3600,4800)),hh=rd(R(560,700)),west=r()<.5;
    const hx=rd(west?R(700,1400):P.W-R(700,1400)-hw);
    // the hall: a taller centre block between two lower wings, all on one frontage
    const hc=pick(['#9fb3bd','#a9b9c0','#b9c1c4','#93a7b2'],r),cw=rd(hw*R(.28,.4)),cx=rd(hx+(hw-cw)/2+hw*R(-.12,.12));
    P.bld.push({kind:'block',x:hx,y:y0,w:cx-hx,h:rd(hh*R(.75,.9)),levels:I(2,3),roof:.5,color:hc,front:0},
      {kind:'block',x:cx,y:y0,w:cw,h:hh,levels:I(4,5),roof:.5,color:shade(hc,1.06),front:0},
      {kind:'block',x:cx+cw,y:y0,w:hx+hw-cx-cw,h:rd(hh*R(.75,.9)),levels:I(2,3),roof:.5,color:hc,front:0});
    const np=I(2,4),pl=rd(R(600,760));
    for(let k=0;k<np;k++){
      const px=rd(hx+(k+.5)*hw/np-120);P.bld.push({kind:'block',x:px,y:y0-pl,w:240,h:pl,levels:1,roof:.5,color:'#b8c2c6',pier:true});
      for(const side of[-1,1])for(let s=0;s<3;s++){const sy=y0-pl+110+s*220;if(sy>y0-90)break;
        if(r()<.75)P.spots.push({type:'jet',dx:side<0?px-95:px+240+95,dy:sy,a:side<0?'e':'w'});}
    }
    // tower: beside the hall on the near side of the apron, or out in front at one end
    const tx=west?hx+hw+rd(R(200,420)):hx-rd(R(200,420))-130;P.bld.push({kind:'tower',x:tx,y:y0+rd(R(-200,60)),w:130,h:130,levels:I(11,14),roof:.5,color:'#c7cdc6'});
    // cargo and maintenance at the other end, a GA apron in front of them
    const sheds=[];for(let k=I(2,3);k>0;k--)sheds.push(hangar(R(700,950),R(480,600),R(140,170)));
    if(r()<.7)sheds.push(hangar(R(850,1000),R(620,720),R(180,210)));
    const ca=west?tx+130+260:300,cb=west?P.W-300:tx-260;
    const[a,b]=row(sheds,y0-80,ca,cb,!west,[120,220]);
    apron([['plane',I(2,4)],['jet',I(1,3)]],y0-420,west?a+80:b-80,west?b:a);
    P.pads.push({x:rd(west?tx-40:tx-40),y:y0+380,w:180,h:180});if(r()<.7)P.pads.push({x:rd(west?tx+180:tx-260),y:y0+380,w:180,h:180});
    for(let k=0;k<=np;k++)P.masts.push({dx:rd(hx+k*hw/np+(k===0?-60:k===np?60:0)),dy:y0-pl-120});
    for(let x=a+200;x<b;x+=900)P.masts.push({dx:rd(x),dy:y0-140});
    const deep=Math.max(...P.bld.map(q=>q.y+q.h),...P.pads.map(q=>q.y+q.h));
    P.lot={dy:deep+150,w:rd(R(1400,1900)),h:420};P.H=P.lot.dy+P.lot.h+20;
  }
  return P;
}
const SETTLE=new Map();
function settlement(i,j){
  const key=hkey(i,j);let S=SETTLE.get(key);if(S)return S;
  const num=unitNum(0,i,j),r=rngFactory(seedOf(num,11));for(let k=0;k<5;k++)r();
  const spawn=i===0&&j===0,Sc=CITY_SCALE,M=metroOf(i,j),mcore=!!M&&M.ci===i&&M.cj===j;
  const jx=(r()-.5)*.3,jy=(r()-.5)*.3,cx=(i+(spawn||M?0:jx))*SET_CELL,cy=(j+(spawn||M?0:jy))*SET_CELL;
  const roll=r(),kind=spawn||M?'city':roll<.3?'city':roll<.62?'town':roll<.76?'airfield':'village';
  const span=M?(mcore?[6,8]:[3,5]):kind==='city'?[4,6]:kind==='town'?[2,3]:[1,1];
  const cols=span[0]+Math.floor(r()*(span[1]-span[0]+1)),rows=span[0]+Math.floor(r()*(span[1]-span[0]+1));
  const sx=(kind==='city'?430+r()*90:kind==='town'?380+r()*70:320+r()*50)*Sc,sy=(kind==='city'?430+r()*80:kind==='town'?380+r()*70:320+r()*50)*Sc;
  const gw=cols*sx,gh=rows*sy,x0=cx-gw/2,y0=cy-gh/2,ext=230*Sc;
  const roadXs=Array.from({length:cols+1},(_,k)=>x0+k*sx),roadYs=Array.from({length:rows+1},(_,k)=>y0+k*sy);
  const phX=roadXs.map(()=>r()*6),phY=roadYs.map(()=>r()*6);
  const margin=kind==='city'?6500:kind==='airfield'?8100:kind==='town'?2400:1500;   // cities and airfields leave room for an airport
  let box={x:x0-ext-margin,y:y0-ext-margin,w:gw+2*ext+2*margin,h:gh+2*ext+2*margin};
  if(M){   // a metro cell fills its lattice cell; toward the countryside it stops 1.2 km short
    const H=SET_CELL/2,inW=inMetro(M,i-1,j)?0:1200,inE=inMetro(M,i+1,j)?0:1200,inN=inMetro(M,i,j-1)?0:1200,inS=inMetro(M,i,j+1)?0:1200;
    box={x:cx-H+inW,y:cy-H+inN,w:2*H-inW-inE,h:2*H-inN-inS};
  }
  const coreName=M&&!mcore?settlement(M.ci,M.cj).name:null;
  const name=coreName?(i<M.ci?'WEST':i>M.ci?'EAST':j<M.cj?'NORTH':'SOUTH')+' '+coreName.split(' ').pop():spawn?'PORT MERIDIAN':kind==='airfield'?(pick(NAME_A,r)+' '+pick(TOWN_SUFFIX.airfield,r)).toUpperCase():(pick(NAME_A,r)+(kind==='town'?'':' ')+pick(TOWN_SUFFIX[kind],r).toLowerCase()).toUpperCase();
  // a metro is one basin: every cell eased toward the core's level, the hills kept gentle
  const base=clamp(rawTerrain(M?M.ci*SET_CELL:cx,M?M.cj*SET_CELL:cy),10,1100),relief=M?.3:kind==='city'?.38:kind==='town'?.5:kind==='airfield'?.15:.65;
  // the built-up area the land is eased toward (the box adds room for an airport and outskirts)
  const cm=kind==='city'?900:kind==='town'?700:500;
  const core=M?{x:box.x+900,y:box.y+900,w:box.w-1800,h:box.h-1800}:{x:x0-ext-cm,y:y0-ext-cm,w:gw+2*ext+2*cm,h:gh+2*ext+2*cm};
  const outer=M?.34:clamp(.3+.45/hilliness(biomeAt(cx,cy)),relief,.75);
  S={i,j,num,key:'S:'+i+':'+j,kind,spawn,cx,cy,cols,rows,sx,sy,roadXs,roadYs,phX,phY,ext,box,core,name,base,relief,outer,pads:[],
    metro:M?{key:M.key,role:mcore?'core':'sat',name:mcore?name:coreName,cells:M.cells}:null};
  // (v25.16) its streets are made when first asked for: far more towns are looked at (for a railway, a lake) than are ever built
  let streets=null;const own=S;Object.defineProperty(S,'streets',{enumerable:true,get:()=>streets||(streets=gridStreets(own))});
  const G=gridStreets(S),mid=Math.floor(roadYs.length/2),midC=Math.floor(roadXs.length/2),row=G.find(g=>g.row===mid),col=G.find(g=>g.col===midC);
  S.gates={W:row.pts[0],E:row.pts[row.pts.length-1],N:col.pts[0],S:col.pts[col.pts.length-1],row:mid,col:midC};
  S.air=airportPlan(S);
  if(S.air){   // every site settlementLayout may pick for the airport (a metro's is in its core)
    const A=S.air,gy0=roadYs[0]-ext,gy1=roadYs[roadYs.length-1]+ext,ccx=(roadXs[0]+roadXs[roadXs.length-1])/2,P=150;
    for(const c of airportSites(A,gy0,gy1,ccx))S.pads.push({x:c.x-P,y:c.y-P,w:A.W+2*P,h:A.H+2*P});
  }
  if(SETTLE.size>4000)SETTLE.clear();
  SETTLE.set(key,S);return S;
}
// The downtown grid: gently wavy streets that run 230 units past the last block. The
// wave and widths live here once; the downtown blocks line their buildings up on them.
const gridColX=(S,k,y)=>S.roadXs[k]+18*Math.sin(y/620+S.phX[k])+9*Math.sin(y/210+S.phX[k]*1.6);
const gridRowY=(S,k,x)=>S.roadYs[k]+15*Math.sin(x/780+S.phY[k])+8*Math.sin(x/250+S.phY[k]*1.4);
const gridRowWidth=(S,k)=>k===Math.floor(S.roadYs.length/2)?104:78,GRID_COL_WIDTH=84;
function gridStreets(S){
  const out=[],ys0=S.roadYs[0]-S.ext,ys1=S.roadYs[S.roadYs.length-1]+S.ext,xs0=S.roadXs[0]-S.ext,xs1=S.roadXs[S.roadXs.length-1]+S.ext,mid=Math.floor(S.roadYs.length/2);
  S.roadXs.forEach((x,k)=>{const pts=[];for(let y=ys0;y<=ys1+1;y+=95)pts.push({x:gridColX(S,k,y),y});out.push({pts,width:GRID_COL_WIDTH,kind:'local',grid:true,col:k});});
  S.roadYs.forEach((y,k)=>{const pts=[];for(let x=xs0;x<=xs1+1;x+=105)pts.push({x,y:gridRowY(S,k,x)});out.push({pts,width:gridRowWidth(S,k),kind:k===mid?'avenue':'local',grid:true,row:k});});
  return out;
}
// Highway (or country road) from settlement (i,j) east (dir 0) or south (dir 1) to
// its lattice neighbour: straight out of each town's gate, then a lazy S-curve.
const HWAYS=new Map();
function highway(i,j,dir){
  const key=hkey(i,j)*2+dir;let H=HWAYS.get(key);if(H)return H;
  const A=settlement(i,j),B=dir?settlement(i,j+1):settlement(i+1,j),num=unitNum(1+dir,i,j),r=rngFactory(seedOf(num,7));for(let k=0;k<3;k++)r();
  const P0=dir?A.gates.S:A.gates.E,P3=dir?B.gates.N:B.gates.W,dx=dir?0:1,dy=dir?1:0,nx=-dy,ny=dx,lead=700;
  const Q0={x:P0.x+dx*lead,y:P0.y+dy*lead},Q3={x:P3.x-dx*lead,y:P3.y-dy*lead},L=Math.hypot(Q3.x-Q0.x,Q3.y-Q0.y);
  const amp1=(r()-.5)*.22*L,amp2=(r()-.5)*.08*L,c1={x:Q0.x+dx*L*.32,y:Q0.y+dy*L*.32},c2={x:Q3.x-dx*L*.32,y:Q3.y-dy*L*.32};
  const raw=[P0];
  for(let k=0,n=Math.max(12,Math.round(L/300));k<=n;k++){
    const t=k/n,u=1-t,bx=u*u*u*Q0.x+3*u*u*t*c1.x+3*u*t*t*c2.x+t*t*t*Q3.x,by=u*u*u*Q0.y+3*u*u*t*c1.y+3*u*t*t*c2.y+t*t*t*Q3.y,o=amp1*Math.sin(Math.PI*t)+amp2*Math.sin(2*Math.PI*t);
    raw.push({x:bx+nx*o,y:by+ny*o});
  }
  raw.push(P3);
  // resample to ~45-unit steps along a Catmull-Rom spline through the control points
  const make=()=>{const pts=[];
  for(let k=0;k<raw.length-1;k++){
    const p0=raw[Math.max(0,k-1)],p1=raw[k],p2=raw[k+1],p3=raw[Math.min(raw.length-1,k+2)],seg=Math.hypot(p2.x-p1.x,p2.y-p1.y),n=Math.max(1,Math.round(seg/45));
    for(let m=0;m<n;m++){const t=m/n,t2=t*t,t3=t2*t;pts.push({
      x:.5*(2*p1.x+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
      y:.5*(2*p1.y+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3)});}
  }
  pts.push({x:P3.x,y:P3.y});return pts;};
  let kept=null;const pts=make();   // (v25.16) here for the box; kept only once somebody asks for the points: most highways looked at are far away
  const big=A.kind==='city'||B.kind==='city',small=A.kind==='village'||B.kind==='village';
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),bx=Math.min(...xs)-200,by=Math.min(...ys)-200;
  const route=1+Math.floor(hash3(i*2+dir,j,SEED_NUM%9973)*(big?99:899));
  H={i,j,dir,num,key:'H:'+i+':'+j+':'+dir,A,B,get pts(){return kept||(kept=make());},width:big?124:small?80:96,kind:big?'highway':'country',name:(big?'HWY ':'ROUTE ')+route,box:{x:bx,y:by,w:Math.max(...xs)+200-bx,h:Math.max(...ys)+200-by}};
  if(HWAYS.size>4000){HWAYS.clear();hwCells.clear();}   // the cell lists hold highways too
  HWAYS.set(key,H);return H;
}
// Highways touching a settlement: east and south are its own, west and north its neighbours'.
const highwaysOf=S=>[highway(S.i,S.j,0),highway(S.i,S.j,1),highway(S.i-1,S.j,0),highway(S.i,S.j-1,1)];
function settlementsNear(box,pad=0){
  const out=[],i0=Math.round(box.x/SET_CELL)-1,i1=Math.round((box.x+box.w)/SET_CELL)+1,j0=Math.round(box.y/SET_CELL)-1,j1=Math.round((box.y+box.h)/SET_CELL)+1;
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const S=settlement(i,j);if(rectsOverlap(S.box,box,pad))out.push(S);}
  return out;
}
// trunk highways and country roads between settlements only (the lakes are placed against these)
function trunksNear(box,pad=0){
  const out=[],i0=Math.round(box.x/SET_CELL)-2,i1=Math.round((box.x+box.w)/SET_CELL)+1,j0=Math.round(box.y/SET_CELL)-2,j1=Math.round((box.y+box.h)/SET_CELL)+1;
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const d of[0,1]){const H=highway(i,j,d);if(rectsOverlap(H.box,box,pad))out.push(H);}
  return out;
}
// every graded road near a box: the country lanes first, then the trunks (so where a lane tees
// into a highway, the highway's own bed is graded last and keeps its level)
function highwaysNear(box,pad=0,known=false){const I=interstatesNear(box,pad),R=[];for(const H of I)for(const r of H.ramps)if(rectsOverlap(r.box,box,pad))R.push(r);return[...R,...I,...lanesNear(box,pad,known),...trunksNear(box,pad)];}
// ===========================================================================
// INTERSTATES: divided four-lane freeways a tier above the highways. East–west ones run along every
// fourth line of lattice-cell edges, north–south ones every fourth column of them, so they pass
// between the towns, never through them; each stretch from one cell corner (a node) to the next is
// routed round the towns, their airports and the metros on a coarse grid (A*), straightened and
// rounded. Where one crosses a highway it goes over on a bridge, and the first highway it meets on a
// stretch gets a diamond interchange: an off- and an on-ramp each way, teeing into the highway
// either side of the bridge. Where two interstates cross, the north–south one flies over.
// Each stretch is a unit, like a highway; its main object grades the land (both carriageways and
// the median), its ramps grade their own beds, and the highways it crosses keep their level under it.
// ===========================================================================
export const IST={K:4,cw:130,med:110,off:120,half:185,clear:72,grade:.045,rampW:64,D:620,lead:1600,G:500,mile:16093};
const ISTN=new Map(),ISTS=new Map(),ISTD=new Map();
const imod=(a,n)=>((a%n)+n)%n;
const istOffs=()=>({i:hash3(SEED_NUM|0,3,0x15a1)<.5?-1:1,j:hash3(SEED_NUM|0,5,0x15a2)<.5?-1:1});
export const istRow=J=>imod(J-istOffs().j,IST.K)===0,istCol=I=>imod(I-istOffs().i,IST.K)===0;
export function istName(dir,c){const o=istOffs();return dir?'I-'+(5+10*imod(Math.floor((c-o.i)/IST.K),10)):'I-'+(10+10*imod(Math.floor((c-o.j)/IST.K),9));}
function istKeep(box){const out=[];for(const S of settlementsNear(box,3000)){out.push(S.box);for(const P of S.pads)out.push(P);}return out;}
const istHit=(K,x,y,pad)=>{for(const R of K)if(inRect(x,y,R,pad))return true;return false;};
// a node: the cell corner, or the nearest point clear of the towns and well away from the highways
// (so a bridge's approaches never reach the next stretch)
function istNode(I,J){
  const key=I+','+J;let N=ISTN.get(key);if(N)return N;
  const cx=(I+.5)*SET_CELL,cy=(J+.5)*SET_CELL,box={x:cx-15000,y:cy-15000,w:30000,h:30000},K=istKeep(box),C=2600,cells=new Map();
  const near0=istHit(K,cx,cy,1400)?null:trunksNear({x:cx-2700,y:cy-2700,w:5400,h:5400},0);   // (most corners are clear: only their own neighbourhood needs looking at)
  for(const T of near0&&!nearRoadLine(near0,cx,cy,2600)?[]:trunksNear(box,0))for(let k=0;k<T.pts.length;k+=3){const p=T.pts[k],key=hkey(Math.floor(p.x/C),Math.floor(p.y/C));let l=cells.get(key);if(!l)cells.set(key,l=[]);l.push(p);}
  const nearT=(x,y)=>{const i=Math.floor(x/C),j=Math.floor(y/C);for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++)for(const p of cells.get(hkey(a,b))||[])if((p.x-x)**2+(p.y-y)**2<C*C)return true;return false;};
  const bad=(x,y)=>istHit(K,x,y,1400)||nearT(x,y);
  let p={x:cx,y:cy};
  if(bad(cx,cy)){
    let f=null;
    for(let r=500;r<=13000&&!f;r+=500){const m=Math.max(8,Math.round(2*Math.PI*r/500)),a0=hash3(I,J,0x2f1)*6.283;for(let k=0;k<m&&!f;k++){const a=a0+k*6.2832/m,x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r;if(!bad(x,y))f={x,y};}}
    if(f)p=f;
  }
  let z=0;for(let k=0;k<9;k++){const a=k*.785;z+=landHeight(p.x+(k?Math.cos(a)*800:0),p.y+(k?Math.sin(a)*800:0));}
  N={x:p.x,y:p.y,z:z/9,I,J};if(ISTN.size>4000)ISTN.clear();ISTN.set(key,N);return N;
}
// A* over a G-unit grid in a box: towns (and their airports) blocked, their edges, the highways
// running the same way and steep ground dear
function istRoute(S0,S1,dir,band){
  const G=IST.G,ax0=Math.min(S0.x,S1.x),ax1=Math.max(S0.x,S1.x),ay0=Math.min(S0.y,S1.y),ay1=Math.max(S0.y,S1.y);
  const x0=(dir?(ax0+ax1)/2-band:ax0-2500),x1=(dir?(ax0+ax1)/2+band:ax1+2500),y0=(dir?ay0-2500:(ay0+ay1)/2-band),y1=(dir?ay1+2500:(ay0+ay1)/2+band);
  const nx=Math.ceil((x1-x0)/G)+1,ny=Math.ceil((y1-y0)/G)+1,N=nx*ny,box={x:x0,y:y0,w:x1-x0,h:y1-y0};
  const K=istKeep(box),par=trunksNear(box,0).filter(H=>H.dir===dir);
  // each cell worked out when the search first reaches it: blocked, its height (the raw land: the
  // towns' levelling is no matter here, they are blocked) and its extra cost
  const st=new Uint8Array(N),h=new Float32Array(N),ex=new Float32Array(N);   // st: 0 unknown, 1 open, 2 blocked
  const look=k=>{if(st[k])return st[k];const x=x0+(k%nx)*G,y=y0+Math.floor(k/nx)*G;
    if(istHit(K,x,y,650))return st[k]=2;
    h[k]=rawTerrain(x,y);ex[k]=(istHit(K,x,y,1800)?1.2:0)+(nearRoadLine(par,x,y,700)?4:0);return st[k]=1;};
  const blk={};
  const cell=p=>clamp(Math.round((p.y-y0)/G),0,ny-1)*nx+clamp(Math.round((p.x-x0)/G),0,nx-1);
  const s=cell(S0),g=cell(S1);look(s);look(g);st[s]=1;st[g]=1;
  const gx=g%nx,gy=Math.floor(g/nx),cost=new Float64Array(N).fill(Infinity),from=new Int32Array(N).fill(-1),heap=[];
  const push=(k,f)=>{heap.push([f,k]);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
  const pop=()=>{const t=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){const a=2*i+1,b=a+1;let m=i;if(a<heap.length&&heap[a][0]<heap[m][0])m=a;if(b<heap.length&&heap[b][0]<heap[m][0])m=b;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return t;};
  cost[s]=0;push(s,0);
  const D8=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  while(heap.length){
    const[f,k]=pop();if(k===g)break;const c=cost[k];if(f-Math.hypot(k%nx-gx,Math.floor(k/nx)-gy)*G>c+1e-6)continue;
    const i=k%nx,j=Math.floor(k/nx);
    for(const[di,dj]of D8){
      const a=i+di,b=j+dj;if(a<0||b<0||a>=nx||b>=ny)continue;const q=b*nx+a;if(look(q)===2)continue;
      const L=G*(di&&dj?1.4142:1),nc=c+L*(1+(ex[k]+ex[q])/2)+Math.abs(h[q]-h[k])*7;
      if(nc<cost[q]){cost[q]=nc;from[q]=k;push(q,nc+Math.hypot(a-gx,b-gy)*G);}
    }
  }
  if(from[g]<0&&g!==s)return null;
  const cells=[];for(let k=g;k>=0;k=from[k]){cells.push(k);if(k===s)break;}cells.reverse();
  const P=cells.map(k=>({x:x0+(k%nx)*G,y:y0+Math.floor(k/nx)*G}));P[0]={x:S0.x,y:S0.y};P[P.length-1]={x:S1.x,y:S1.y};
  // pull the string: the furthest waypoint each one can see past the towns
  const clear=(a,b)=>{const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/150);for(let m=1;m<n;m++){const t=m/n;if(istHit(K,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,700))return false;}return true;};
  const out=[P[0]];let i=0;
  while(i<P.length-1){let j=P.length-1;while(j>i+1&&!clear(P[i],P[j]))j--;out.push(P[j]);i=j;}
  return out;
}
function chaikin(P,it){for(let n=0;n<it;n++){const Q=[P[0]];for(let k=0;k<P.length-1;k++){const a=P[k],b=P[k+1];Q.push({x:a.x*.75+b.x*.25,y:a.y*.75+b.y*.25},{x:a.x*.25+b.x*.75,y:a.y*.25+b.y*.75});}Q.push(P[P.length-1]);P=Q;}return P;}
function resample(P,step){
  const out=[{x:P[0].x,y:P[0].y}];let carry=0;
  for(let k=0;k<P.length-1;k++){const a=P[k],b=P[k+1],L=Math.hypot(b.x-a.x,b.y-a.y);let s=step-carry;while(s<L){out.push({x:a.x+(b.x-a.x)*s/L,y:a.y+(b.y-a.y)*s/L});s+=step;}carry=L-(s-step);}
  const e=P[P.length-1],l=out[out.length-1];if(Math.hypot(e.x-l.x,e.y-l.y)<step*.4)out.pop();out.push({x:e.x,y:e.y});return out;
}
function arcLen(pts){const c=new Float64Array(pts.length);for(let k=1;k<pts.length;k++)c[k]=c[k-1]+Math.hypot(pts[k].x-pts[k-1].x,pts[k].y-pts[k-1].y);return c;}
// the grading index of a road (see roadGrade): each cell, the range of points that could be nearest
function gradeGrid(H){
  const pts=H.pts,grid=new Map(),R=H.width/2+HW_FLAT+HW_FMAX+HW_CELL;
  for(let k=0;k<pts.length;k++){const p=pts[k];for(let i=Math.floor((p.x-R)/HW_CELL);i<=Math.floor((p.x+R)/HW_CELL);i++)for(let j=Math.floor((p.y-R)/HW_CELL);j<=Math.floor((p.y+R)/HW_CELL);j++){const key=hkey(i,j),v=grid.get(key);grid.set(key,v===undefined?k*65536+k:Math.floor(v/65536)*65536+k);}}
  H.grid=grid;H.half=H.width/2;return H;
}
const boxOf=(pts,pad)=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const p of pts){if(p.x<a)a=p.x;if(p.y<b)b=p.y;if(p.x>c)c=p.x;if(p.y>d)d=p.y;}return{x:a-pad,y:b-pad,w:c-a+2*pad,h:d-b+2*pad};};
// the point s along a stretch (or any road with cum): position, unit tangent, index
export function istAt(H,s){
  const c=H.cum,P=H.pts,n=P.length;s=clamp(s,0,c[n-1]);let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m;}
  const L=(c[hi]-c[lo])||1,f=(s-c[lo])/L,tx=(P[hi].x-P[lo].x)/L,ty=(P[hi].y-P[lo].y)/L;
  return{x:P[lo].x+(P[hi].x-P[lo].x)*f,y:P[lo].y+(P[hi].y-P[lo].y)*f,tx,ty,k:lo,z:H.prof?H.prof[lo]+(H.prof[hi]-H.prof[lo])*f:0};
}
function smoothProf(z,passes){const n=z.length;for(const W of passes){const c=new Float64Array(n+1);for(let k=0;k<n;k++)c[k+1]=c[k]+z[k];const o=Float64Array.from(z);for(let k=0;k<n;k++){const a=Math.max(0,k-W),b=Math.min(n-1,k+W);o[k]=(c[b+1]-c[a])/(b-a+1);}z.set(o);}}
// where a polyline crosses another: [{k (index on A), f, q (index on B), g}] (B bucketed by cell)
function crossingsOf(A,B){
  const C=400,cells=new Map(),out=[];
  for(let q=0;q<B.length-1;q++){const a=B[q],b=B[q+1];for(let i=Math.floor(Math.min(a.x,b.x)/C);i<=Math.floor(Math.max(a.x,b.x)/C);i++)for(let j=Math.floor(Math.min(a.y,b.y)/C);j<=Math.floor(Math.max(a.y,b.y)/C);j++){const k=hkey(i,j);let l=cells.get(k);if(!l)cells.set(k,l=[]);l.push(q);}}
  for(let k=0;k<A.length-1;k++){
    const p=A[k],r=A[k+1],seen=new Set();
    for(let i=Math.floor(Math.min(p.x,r.x)/C);i<=Math.floor(Math.max(p.x,r.x)/C);i++)for(let j=Math.floor(Math.min(p.y,r.y)/C);j<=Math.floor(Math.max(p.y,r.y)/C);j++)for(const q of cells.get(hkey(i,j))||[]){
      if(seen.has(q))continue;seen.add(q);const a=B[q],b=B[q+1];
      const d1x=r.x-p.x,d1y=r.y-p.y,d2x=b.x-a.x,d2y=b.y-a.y,den=d1x*d2y-d1y*d2x;if(Math.abs(den)<1e-9)continue;
      const f=((a.x-p.x)*d2y-(a.y-p.y)*d2x)/den,g=((a.x-p.x)*d1y-(a.y-p.y)*d1x)/den;
      if(f>=0&&f<1&&g>=0&&g<1)out.push({k,f,q,g});
    }
  }
  return out;
}
// a highway's graded height at point q (+g toward q+1) without grading all of it: the same three box
// passes over just the stretch they reach (exact away from its ends, where the towns' pins act)
function profNear(T,q,g=0){
  if(T.prof||q<60||q>T.pts.length-62){roadGrade(T);return T.prof[q]+((T.prof[q+1]??T.prof[q])-T.prof[q])*g;}
  const a=q-46,b=q+47,n=b-a+1,z=new Float64Array(n);for(let k=0;k<n;k++)z[k]=landHeight(T.pts[a+k].x,T.pts[a+k].y);
  for(const W of[22,14,8]){const c=new Float64Array(n+1);for(let k=0;k<n;k++)c[k+1]=c[k]+z[k];const o=Float64Array.from(z);for(let k=0;k<n;k++){const lo=Math.max(0,k-W),hi=Math.min(n-1,k+W);o[k]=(c[hi+1]-c[lo])/(hi-lo+1);}z.set(o);}
  return z[q-a]+(z[q+1-a]-z[q-a])*g;
}
// One stretch: dir 0 east from node (a,b) to (a+1,b) on row b; dir 1 south from node (a,b) to (a,b+1) on column a.
export function istSeg(a,b,dir){
  const key='I:'+a+':'+b+':'+dir;if(ISTS.has(key))return ISTS.get(key);
  if(dir?!istCol(a):!istRow(b)){ISTS.set(key,null);return null;}
  const N0=istNode(a,b),N1=dir?istNode(a,b+1):istNode(a+1,b),ax=dir?0:1,ay=dir?1:0;
  const S0={x:N0.x+ax*IST.lead,y:N0.y+ay*IST.lead},S1={x:N1.x-ax*IST.lead,y:N1.y-ay*IST.lead};
  let way=null;for(const band of[16000,44000]){way=istRoute(S0,S1,dir,band);if(way)break;}
  if(!way)way=[S0,S1];
  const pts=resample(chaikin([{x:N0.x,y:N0.y},...way,{x:N1.x,y:N1.y}],5),45),n=pts.length,cum=arcLen(pts),len=cum[n-1];
  const name=istName(dir,dir?a:b);
  const H={key,a,b,dir,ist:true,num:unitNum(9,a*2+dir,b),pts,cum,len,width:2*IST.half,kind:'interstate',name,N0,N1,spans:[],ramps:[],crossings:[],exit:null};
  H.box=boxOf(pts,400);
  // profile: the land, smoothed over ±1.3 km, eased to each node's level
  const z=new Float64Array(n);for(let k=0;k<n;k+=4)z[k]=landHeight(pts[k].x,pts[k].y);   // (every 4th point, between them in line: it is smoothed over a kilometre)
  z[n-1]=landHeight(pts[n-1].x,pts[n-1].y);for(let k=0;k<n-1;k++){const a=k-k%4,b=Math.min(n-1,a+4);if(k!==a)z[k]=z[a]+(z[b]-z[a])*(k-a)/(b-a);}
  smoothProf(z,[30,18,10]);
  for(let k=0;k<n;k++){const wa=1-smooth01(cum[k]/1800),wb=1-smooth01((len-cum[k])/1800);z[k]+=(N0.z-z[k])*wa+(N1.z-z[k])*wb;}
  // what it crosses: the highways (over each on a bridge) and, at a node, the east–west interstate
  const lifts=[];
  for(const T of trunksNear(H.box,0)){
    for(const X of crossingsOf(pts,T.pts)){
      const s=cum[X.k]+(cum[X.k+1]-cum[X.k])*X.f,P=T.pts,q=X.q,tl=Math.hypot(P[q+1].x-P[q].x,P[q+1].y-P[q].y)||1,ta={x:(pts[X.k+1].x-pts[X.k].x)/45,y:(pts[X.k+1].y-pts[X.k].y)/45};
      const sin=Math.abs(ta.x*(P[q+1].y-P[q].y)/tl-ta.y*(P[q+1].x-P[q].x)/tl),rz=profNear(T,q,X.g);
      const half=(T.width/2+HW_FLAT+3*IST.clear+40)/Math.max(.5,sin);
      const c={s,T,q,g:X.g,sin,rz,deck:rz+IST.clear,half,x:P[q].x+(P[q+1].x-P[q].x)*X.g,y:P[q].y+(P[q+1].y-P[q].y)*X.g};
      H.crossings.push(c);lifts.push(c);
    }
  }
  if(dir)for(const[e,Nd]of[[0,N0],[1,N1]])if(istRow(Nd.J)){const c={s:e?len:0,node:true,deck:Nd.z+IST.clear,half:IST.half+HW_FLAT+3*IST.clear+40,x:Nd.x,y:Nd.y};lifts.push(c);}
  const lift=()=>{for(const c of lifts)for(let k=0;k<n;k++){const d=Math.max(0,Math.abs(cum[k]-c.s)-c.half);if(d<IST.clear/IST.grade+10)z[k]=Math.max(z[k],c.deck-d*IST.grade);}};
  lift();smoothProf(z,[8,5]);lift();
  // no steeper than 6%: within both ends' cones (cut or fill toward each node's level), then the valleys
  // filled (the least embankment that does it); the ends keep their level
  const gmax=.06,e0=N0.z+(lifts.some(c=>c.node&&c.s===0)?IST.clear:0),e1=N1.z+(lifts.some(c=>c.node&&c.s===len)?IST.clear:0);
  for(let k=0;k<n;k++){const a=cum[k],b=len-cum[k];z[k]=clamp(z[k],Math.max(e0-gmax*a,e1-gmax*b),Math.min(e0+gmax*a,e1+gmax*b));}
  for(let k=1;k<n;k++)z[k]=Math.max(z[k],z[k-1]-gmax*(cum[k]-cum[k-1]));for(let k=n-2;k>=0;k--)z[k]=Math.max(z[k],z[k+1]-gmax*(cum[k+1]-cum[k]));
  H.prof=z;
  for(const c of lifts){const s0=Math.max(0,c.s-c.half),s1=Math.min(len,c.s+c.half),k0=istAt(H,s0).k,k1=Math.min(n-1,istAt(H,s1).k+1);H.spans.push({s0,s1,k0,k1,sc:c.s,node:!!c.node,T:c.T||null,sin:c.sin||1,x:c.x,y:c.y});}
  gradeGrid(H);
  // the interchange: the first highway crossed well clear of the towns
  const K=istKeep(H.box);
  const X=H.crossings.filter(c=>c.sin>.55&&c.s>2600&&c.s<len-2600&&!istHit(K,c.x,c.y,900)).sort((p,q)=>p.s-q.s)[0];
  if(X)istInterchange(H,X);
  if(ISTS.size>2000){ISTS.clear();ISTD.clear();}
  ISTS.set(key,H);return H;
}
// along a highway from a crossing, d units toward side +1/−1 of the interstate (normal n): the point and its tangent
function walkRoad(T,q,g,d,nx,ny){
  const P=T.pts,fwd=((P[q+1].x-P[q].x)*nx+(P[q+1].y-P[q].y)*ny)>0?1:-1;
  let x=P[q].x+(P[q+1].x-P[q].x)*g,y=P[q].y+(P[q+1].y-P[q].y)*g,k=fwd>0?q+1:q,left=d;
  while(left>0&&k>=0&&k<P.length){const L=Math.hypot(P[k].x-x,P[k].y-y);if(L>=left){const f=left/L;x+=(P[k].x-x)*f;y+=(P[k].y-y)*f;left=0;break;}left-=L;x=P[k].x;y=P[k].y;k+=fwd;}
  const k0=clamp(k-fwd,0,P.length-1),k1=clamp(k,0,P.length-1),L=Math.hypot(P[k1].x-P[k0].x,P[k1].y-P[k0].y)||1;
  let kn=0,bd=Infinity;for(let m=Math.max(0,q-30);m<=Math.min(P.length-1,q+30);m++){const d=(P[m].x-x)**2+(P[m].y-y)**2;if(d<bd){bd=d;kn=m;}}
  return{x,y,k:kn,tx:(P[k1].x-P[k0].x)/L*fwd,ty:(P[k1].y-P[k0].y)/L*fwd,end:fwd>0?T.B:T.A};
}
// a diamond: for each carriageway an off-ramp before the bridge and an on-ramp after it, teeing into
// the highway IST.D either side of the interstate
function istInterchange(H,X){
  const C=istAt(H,X.s),nx=-C.ty,ny=C.tx,exitNo=imod(Math.round((H.dir?-C.y:C.x)/IST.mile)+200,400)||400;
  H.exit={s:X.s,no:exitNo,T:X.T,x:C.x,y:C.y};
  for(const side of[1,-1]){
    const J=walkRoad(X.T,X.q,X.g,IST.D,nx*side,ny*side),jz=profNear(X.T,J.k,0);
    const cw=s=>{const p=istAt(H,s);return{x:p.x-p.ty*IST.off*side,y:p.y+p.tx*IST.off*side,tx:p.tx*side,ty:p.ty*side,z:p.z};};
    const out=s=>{const p=istAt(H,s);return{x:p.x-p.ty*300*side,y:p.y+p.tx*300*side};};
    const sd=X.s-1500*side,sm=X.s+1500*side,tau={x:C.tx*side,y:C.ty*side};
    const D0=cw(sd),M1=cw(sm);
    const offPts=resample(chaikin([D0,out(sd+500*side),{x:J.x-tau.x*380,y:J.y-tau.y*380},{x:J.x,y:J.y}],4),30);
    const onPts=resample(chaikin([{x:J.x,y:J.y},{x:J.x+tau.x*380,y:J.y+tau.y*380},out(sm-500*side),M1],4),30);
    for(const[k,pts,z0,z1]of[[0,offPts,D0.z,jz],[1,onPts,jz,M1.z]]){
      const cum=arcLen(pts),n=pts.length,len=cum[n-1],prof=new Float64Array(n);
      for(let m=0;m<n;m++)prof[m]=z0+(z1-z0)*smooth01(cum[m]/len);
      const R={key:H.key+':r'+(side>0?0:2)+k,ramp:true,oneway:true,seg:H,pts,cum,len,prof,width:IST.rampW,kind:'ramp',side,on:!!k,
        name:'EXIT '+exitNo+(side>0?'':'B'),exitNo,dest:(J.end&&J.end.name)||X.T.name,road:X.T.name,J:{x:J.x,y:J.y},box:boxOf(pts,200)};
      gradeGrid(R);H.ramps.push(R);
    }
  }
}
// every stretch whose box meets a box (both directions), N–S first (it flies over, so it is graded first)
export function interstatesNear(box,pad=0){
  const out=[],o=istOffs(),i0=Math.floor((box.x-pad)/SET_CELL)-2,i1=Math.floor((box.x+box.w+pad)/SET_CELL)+1,j0=Math.floor((box.y-pad)/SET_CELL)-2,j1=Math.floor((box.y+box.h+pad)/SET_CELL)+1;
  for(let a=i0;a<=i1;a++)if(istCol(a))for(let b=j0;b<=j1;b++){const H=istSeg(a,b,1);if(H&&rectsOverlap(H.box,box,pad))out.push(H);}
  for(let b=j0;b<=j1;b++)if(istRow(b))for(let a=i0;a<=i1;a++){const H=istSeg(a,b,0);if(H&&rectsOverlap(H.box,box,pad))out.push(H);}
  return out;
}
// the deck height under (x,y) if it is on an interstate bridge, else null
// (dir: only the bridges of interstates running that way, so a carriageway passing under the other
// interstate's flyover keeps its own level)
export function istDeckZ(x,y,dir){
  const key=hkey(Math.floor(x/HCELL),Math.floor(y/HCELL));let L=ISTD.get(key);
  if(!L){const cx=Math.floor(x/HCELL)*HCELL,cy=Math.floor(y/HCELL)*HCELL;L=[];for(const H of interstatesNear({x:cx,y:cy,w:HCELL,h:HCELL},800))for(const sp of H.spans)if(rectsOverlap(boxOf(H.pts.slice(sp.k0,sp.k1+1),IST.half+60),{x:cx,y:cy,w:HCELL,h:HCELL},0))L.push([H,sp]);if(ISTD.size>3000)ISTD.clear();ISTD.set(key,L);}
  let best=null;
  for(const[H,sp]of L){
    if(dir!==undefined&&H.dir!==dir)continue;
    const P=H.pts;let bd=Infinity,bk=-1;for(let k=sp.k0;k<=sp.k1;k++){const d=(P[k].x-x)**2+(P[k].y-y)**2;if(d<bd){bd=d;bk=k;}}
    if(bk<0||bd>(IST.half+120)**2)continue;
    let dl=Math.sqrt(bd),z=H.prof[bk];
    for(const k of[bk-1,bk]){if(k<sp.k0||k+1>sp.k1)continue;const a=P[k],b=P[k+1],ux=b.x-a.x,uy=b.y-a.y,L2=ux*ux+uy*uy||1,t=clamp(((x-a.x)*ux+(y-a.y)*uy)/L2,0,1),d=Math.hypot(a.x+ux*t-x,a.y+uy*t-y);if(d<dl){dl=d;z=H.prof[k]+(H.prof[k+1]-H.prof[k])*t;}}
    if(dl>IST.half+4)continue;
    const s=H.cum[bk];if(s<sp.s0-30||s>sp.s1+30)continue;
    if(best===null||z>best)best=z;
  }
  return best;
}
// BYWAYS: country lanes across the farmland between the highways. Each square of the lattice
// (bounded by the four highways that join its corner settlements) gets none, one or two lanes,
// each teeing off one side's highway and wandering across to the opposite side's. Two in one
// square run the same way and keep well apart, so lanes never cross one another or a highway
// except where they join it; they keep clear of towns and lakes (rivers they cross on an
// embankment, as the highways do), and are graded into the land like the highways, each end
// level with the highway it joins. A lane is its own unit, like a highway.
const LANE_SK=new Map(),BYWAY_W=64;
const LANE_SUFFIX=['LANE','ROAD','LANE','PIKE','ROAD','LANE','RUN','TRAIL','ROAD','LANE'];
// a polyline resampled to ~45-unit steps along a Catmull-Rom spline through its points
function splineRoad(raw){
  const pts=[];
  for(let k=0;k<raw.length-1;k++){
    const p0=raw[Math.max(0,k-1)],p1=raw[k],p2=raw[k+1],p3=raw[Math.min(raw.length-1,k+2)],seg=Math.hypot(p2.x-p1.x,p2.y-p1.y),n=Math.max(1,Math.round(seg/45));
    for(let m=0;m<n;m++){const t=m/n,t2=t*t,t3=t2*t;pts.push({
      x:.5*(2*p1.x+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
      y:.5*(2*p1.y+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3)});}
  }
  const e=raw[raw.length-1];pts.push({x:e.x,y:e.y});return pts;
}
// the point a fraction t along a highway, with its index and the unit tangent there
function alongRoad(H,t){
  const P=H.pts;let tot=0;for(let k=1;k<P.length;k++)tot+=Math.hypot(P[k].x-P[k-1].x,P[k].y-P[k-1].y);
  let s=0,goal=tot*t;
  for(let k=1;k<P.length;k++){const d=Math.hypot(P[k].x-P[k-1].x,P[k].y-P[k-1].y);if(s+d>=goal){const f=(goal-s)/(d||1);return{x:P[k-1].x+(P[k].x-P[k-1].x)*f,y:P[k-1].y+(P[k].y-P[k-1].y)*f,tx:(P[k].x-P[k-1].x)/(d||1),ty:(P[k].y-P[k-1].y)/(d||1),k};}s+=d;}
  const n=P.length-1;return{x:P[n].x,y:P[n].y,tx:1,ty:0,k:n};
}
function lane(i,j,k){
  const key=hkey(i,j)*2+k;if(LANE_SK.has(key))return LANE_SK.get(key);
  let L=null;
  const fr=rngFactory(seedOf(unitNum(8,i,j*2),0x1a2e));fr();fr();
  const roll=fr(),ns=fr()<.5,cx=(i+.5)*SET_CELL,cy=(j+.5)*SET_CELL,moist=moistureAt(cx,cy);
  const n=roll<(moist<.22?.55:.28)?0:roll<.8?1:2;
  if(k<n){
    const r=rngFactory(seedOf(unitNum(8,i,j*2+k),0x1a2f+k));r();r();
    // the two highways it joins (top and bottom for a north–south lane, left and right for east–west)
    // and the two it runs between (and must keep away from)
    const HA=ns?highway(i,j,0):highway(i,j,1),HB=ns?highway(i,j+1,0):highway(i+1,j,1),side=ns?[highway(i,j,1),highway(i+1,j,1)]:[highway(i,j,0),highway(i,j+1,0)];
    const span=n===2?(k?[.55,.85]:[.15,.45]):[.15,.85];
    const sets=settlementsNear({x:i*SET_CELL-SET_CELL,y:j*SET_CELL-SET_CELL,w:3*SET_CELL,h:3*SET_CELL},0);
    // clear of the towns: outside each box, or in its rural margin at least 40 m (+pad) outside the
    // built-up footprint and off the airport's candidate sites (the town keeps lanes clear there)
    const clearOfTowns=(p,pad=300)=>sets.every(S=>rectDist(S.box,p.x,p.y)>pad||(townInset(S,p.x,p.y)<-400-pad&&!S.pads.some(P=>inRect(p.x,p.y,P,150))&&!(S.metro&&inRect(p.x,p.y,S.box,-1500))));
    const lakes=lakesNear({x:i*SET_CELL-6000,y:j*SET_CELL-6000,w:SET_CELL+12000,h:SET_CELL+12000},200);   // its own square and a margin
    const lake=p=>lakes.some(Q=>Math.hypot(Q.x-p.x,Q.y-p.y)<Q.R+60&&landHeight(p.x,p.y)<Q.L+2);   // lakes and playas; rivers it crosses on an embankment
    const nm=(pick(NAME_A,r)+' '+pick(LANE_SUFFIX,r)).toUpperCase();
    // each end: a few tries along the open stretch of its highway, clear of the towns at either end
    const endOn=H=>{for(let t=0;t<8;t++){const P=alongRoad(H,span[0]+r()*(span[1]-span[0]));if(clearOfTowns(P))return P;}return null;};
    for(let attempt=0;attempt<6&&!L;attempt++){   // other ends, other bends, round a town or a lake
    const amp0=(r()-.5)*.3,amp1=(r()-.5)*.1,PA=endOn(HA),PB=endOn(HB);if(!PA||!PB)continue;
    {
      // into the square, square off each highway
      const inA=ns?(PB.y>PA.y?1:-1):(PB.x>PA.x?1:-1),nA={x:-PA.ty,y:PA.tx},nB={x:-PB.ty,y:PB.tx};
      const sgn=(nv,dir)=>((ns?nv.y:nv.x)*dir>0?1:-1);const dA=sgn(nA,inA),dB=sgn(nB,-inA);
      const uA={x:nA.x*dA,y:nA.y*dA},uB={x:nB.x*dB,y:nB.y*dB},lead=500;
      const Q0={x:PA.x+uA.x*lead,y:PA.y+uA.y*lead},Q3={x:PB.x+uB.x*lead,y:PB.y+uB.y*lead},D=Math.hypot(Q3.x-Q0.x,Q3.y-Q0.y),px=-(Q3.y-Q0.y)/D,py=(Q3.x-Q0.x)/D;
      for(const damp of[1,.5,0]){
        const c1={x:Q0.x+uA.x*D*.3,y:Q0.y+uA.y*D*.3},c2={x:Q3.x+uB.x*D*.3,y:Q3.y+uB.y*D*.3},raw=[{x:PA.x,y:PA.y},{x:PA.x+uA.x*200,y:PA.y+uA.y*200}];
        for(let m=0,N=Math.max(8,Math.round(D/320));m<=N;m++){
          const t=m/N,u=1-t,o=(amp0*Math.sin(Math.PI*t)+amp1*Math.sin(3*Math.PI*t))*D*damp;
          raw.push({x:u*u*u*Q0.x+3*u*u*t*c1.x+3*u*t*t*c2.x+t*t*t*Q3.x+px*o,y:u*u*u*Q0.y+3*u*u*t*c1.y+3*u*t*t*c2.y+t*t*t*Q3.y+py*o});
        }
        raw.push({x:PB.x+uB.x*200,y:PB.y+uB.y*200},{x:PB.x,y:PB.y});
        const pts=splineRoad(raw);let ok=true;
        const other=k===1?lane(i,j,0):null,ists=interstatesNear({x:i*SET_CELL-6000,y:j*SET_CELL-6000,w:SET_CELL+12000,h:SET_CELL+12000},0);
        for(let q=0;q<pts.length&&ok;q+=4){   // every 18 m, the cheap tests first
          const p=pts[q],end=Math.min(q,pts.length-1-q)*45;   // how far from the nearer end
          if(nearRoadLine(side,p.x,p.y,900)||(end>600&&nearRoadLine([HA,HB],p.x,p.y,500))||(other&&nearRoadLine([other],p.x,p.y,1200))||nearRoadLine(ists,p.x,p.y,700))ok=false;   // meets the highways only at its ends
          else if(!clearOfTowns(p,0)||lake(p))ok=false;
        }
        if(!ok)continue;
        const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),bx=Math.min(...xs)-200,by=Math.min(...ys)-200;
        L={i,j,k,lane:true,num:unitNum(8,i,j*2+k),key:'L:'+i+':'+j+':'+k,pts,width:BYWAY_W,kind:'country',name:nm,ends:[HA,HB],
          box:{x:bx,y:by,w:Math.max(...xs)+200-bx,h:Math.max(...ys)+200-by}};
        break;
      }
    }
    }
  }
  if(LANE_SK.size>8000){LANE_SK.clear();hwCells.clear();}
  LANE_SK.set(key,L);return L;
}
// (known: only lanes already worked out, never computing one: for the streaming list, which the
// prefetch keeps ahead of)
export function lanesNear(box,pad=0,known=false){
  const out=[],i0=Math.floor(box.x/SET_CELL)-1,i1=Math.floor((box.x+box.w)/SET_CELL)+1,j0=Math.floor(box.y/SET_CELL)-1,j1=Math.floor((box.y+box.h)/SET_CELL)+1;
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const k of[0,1]){
    if(known&&!LANE_SK.has(hkey(i,j)*2+k))continue;
    const L=lane(i,j,k);if(L&&rectsOverlap(L.box,box,pad))out.push(L);
  }
  return out;
}
// WIND FARMS: now and then the open country in a square of the lattice (never one touching a
// metro) carries a wind farm: one or two staggered rows of turbines (80 m to the hub, 45 m
// blades) across the wind, clear of towns, roads and water. A pure function of the lattice like the
// roads, so the client draws distant ones from here; a chunk adds the towers as buildings.
const WINDS=new Map(),TURBINE={hub:800,blade:450,base:42};   // (world units: 80 m to the hub, 45 m blades, a 4.2 m tower)
// where a square's wind farm would look for railway lines, or null when it has none
function windNeeds(i,j){
  const r=rngFactory(seedOf(unitNum(8,i,j*2+1),0x3d1d));r();r();
  const corners=[[i,j],[i+1,j],[i,j+1],[i+1,j+1]];if(r()>=.16||corners.some(([a,b])=>metroOf(a,b)))return null;
  const sets=corners.map(([a,b])=>settlement(a,b)),cx=sets.reduce((t,S)=>t+S.cx,0)/4,cy=sets.reduce((t,S)=>t+S.cy,0)/4;
  return{x:cx-9300,y:cy-9300,w:18600,h:18600};   // (its box and the 300 a line's own box has over its path's)
}
function windFarm(i,j){
  const key=hkey(i,j);if(WINDS.has(key))return WINDS.get(key);
  let F=null;
  const r=rngFactory(seedOf(unitNum(8,i,j*2+1),0x3d1d));r();r();
  const corners=[[i,j],[i+1,j],[i,j+1],[i+1,j+1]];
  if(r()<.16&&!corners.some(([a,b])=>metroOf(a,b))){
    const sets=corners.map(([a,b])=>settlement(a,b)),cx=sets.reduce((t,S)=>t+S.cx,0)/4,cy=sets.reduce((t,S)=>t+S.cy,0)/4;
    const roads=highwaysNear({x:cx-9000,y:cy-9000,w:18000,h:18000},0),rails=railLinesNear({x:cx-9000,y:cy-9000,w:18000,h:18000},0),wind=r()*Math.PI,ax=Math.cos(wind+Math.PI/2),ay=Math.sin(wind+Math.PI/2);   // rows run across the wind
    const rows=r()<.5?2:1,n=4+Math.floor(r()*5),sp=2600+r()*700,ox=(r()-.5)*3000,oy=(r()-.5)*3000,T=[];
    for(let row=0;row<rows;row++)for(let q=0;q<n;q++){
      const along=(q-(n-1)/2)*sp+(row?sp/2:0),across=(row-(rows-1)/2)*3200;
      const x=cx+ox+ax*along+Math.cos(wind)*across,y=cy+oy+ay*along+Math.sin(wind)*across;
      if(sets.some(S=>rectDist(S.box,x,y)<400||(inRect(x,y,S.box,0)&&townInset(S,x,y)>-1200))||nearRoadLine(roads,x,y,350)||railCorridorHit(rails,x-1,y-1,2,2,TURBINE.blade+150)||waterAt(x,y,120))continue;
      T.push({x,y,id:T.length,ph:r()*6.283});
    }
    if(T.length>=3){const xs=T.map(t=>t.x),ys=T.map(t=>t.y),R=TURBINE.blade+50;F={key:'W:'+i+':'+j,turbines:T,wind,box:{x:Math.min(...xs)-R,y:Math.min(...ys)-R,w:Math.max(...xs)-Math.min(...xs)+2*R,h:Math.max(...ys)-Math.min(...ys)+2*R}};}
  }
  if(WINDS.size>8000)WINDS.clear();
  WINDS.set(key,F);return F;
}
export function windFarmsNear(box,pad=0){
  const out=[],i0=Math.floor(box.x/SET_CELL)-1,i1=Math.floor((box.x+box.w)/SET_CELL)+1,j0=Math.floor(box.y/SET_CELL)-1,j1=Math.floor((box.y+box.h)/SET_CELL)+1;
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const F=windFarm(i,j);if(F&&rectsOverlap(F.box,box,pad))out.push(F);}
  return out;
}
export {TURBINE};
// ===========================================================================
// PLACES (v23.1, docs/CARTRIDGE-DESIGN.md): what a cartridge adds to the generated world, every part optional.
//   reset()        a new world is being built: forget what was worked out for the last one
//   chunk(B,T)     a generator: a countryside chunk is being built, and nothing stands in it yet. Build there with T
//   room(b,kind)   the room a building's inside gets (interiors.js genInterior, `room`), or null
// A place is worked out from the seed and its own surroundings, never from the order things load in, and draws from its own
// stream of numbers (T.api's salt): the rest of the chunk must come out as it would without it. Set before buildWorld.
// ===========================================================================
let PLACES={};
export function usePlaces(places){PLACES=places||{};}
const PLACE_TOOLS={api:salt=>parcelApi(rngFactory(seedOf(UNIT.num,salt)),'country'),lamp:(x,y,dx,dy)=>addLotLamp(x,y,dx,dy)};
export function forgetInside(b){INTERIORS.delete(String(b.id));}   // its room changed: made again when next asked for
export {CHUNK,rawTerrain,waterPrefetch,runGen};
// ===========================================================================
// RAIL: high-speed lines between the metros.
// Every metro has a station: an elevated platform in the strip between its downtown grid and its
// international airport (which, for a metro, stands STATION_GAP further out to make room), the
// tracks running along the airport's length. Lines join the stations as a relative-neighbourhood
// graph (two are joined unless some third station is nearer to both), no longer than 45 km and at
// most four to a station, so the network never crosses itself. A line leaves along the station's
// axis, runs past the end of the airport and swings across country to the other station on a
// viaduct 11 m above the ground (higher over valleys: the deck follows a smoothed ridge line of
// the ground), crossing roads, rivers and towns without touching them; units keep the corridor
// under it clear of buildings and trees and stand its piers where they don't block a road.
// Trains run to a timetable that is a pure function of the shared clock: every client sees the
// same trains without a byte on the wire. All of it a pure function of the seed, like the roads.
// ===========================================================================
export const STATION_GAP=1100;
export const RAIL={clear:80,earth:180,bed:5,townPad:400,roadPad:250,fillMax:70,cutMax:150,bedHalf:110,slopeMax:900,bend:25000,deck:110,slot:200,track:30,plat:1100,carLen:255,cars:6,vmax:1000,acc:20,headway:240,dwellMin:45,half:70,lead:6000,span:320,max:450000};
const STATIONS=new Map(),RAILNB=new Map(),RAILLINES=new Map();
// the airport site of a metro's core: fixed from the skeleton (the station beside it must be known
// before the town is built), the first of the four that is clear of the highways and in the box
function intlSite(S){
  if(S._site!==undefined)return S._site;
  const A=S.air,gy0=S.roadYs[0]-S.ext,gy1=S.roadYs[S.roadYs.length-1]+S.ext,ccx=(S.roadXs[0]+S.roadXs[S.roadXs.length-1])/2;
  const cands=airportSites(A,gy0,gy1,ccx),k0=Math.floor(hash3(S.i,S.j,0x57a7)*4),hws=highwaysOf(S);
  let site=null;
  for(let k=0;k<4&&!site;k++){
    const c=cands[(k0+k)%4],R={x:c.x,y:c.flip?c.y-STATION_GAP:c.y,w:A.W,h:A.H+STATION_GAP};
    if(!inRect(R.x,R.y,S.box,-200)||!inRect(R.x+R.w,R.y+R.h,S.box,-200))continue;
    if(hws.some(H=>H.pts.some(p=>inRect(p.x,p.y,R,150))))continue;
    site={...c,k:(k0+k)%4};
  }
  return S._site=site||{...cands[k0],k:k0};
}
export function stationAt(bi,bj){
  const key=hkey(bi,bj);if(STATIONS.has(key))return STATIONS.get(key);
  const M=metroAt(bi,bj);let st=null;
  if(M){
    const S=settlement(M.ci,M.cj);
    if(S.air&&S.air.tier==='intl'){
      const c=intlSite(S),A=S.air,edge=c.flip?c.y:c.y+A.H,y=c.flip?edge-STATION_GAP/2:edge+STATION_GAP/2,x=c.x+A.W/2;
      st={key:'ST:'+bi+':'+bj,bi,bj,S,name:S.name,x,y,airport:{x:c.x,y:c.y,w:A.W,h:A.H},flip:c.flip,z:landHeight(x,y)+RAIL.deck};
    }
  }
  if(STATIONS.size>4000)STATIONS.clear();
  STATIONS.set(key,st);return st;
}
const stDist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
// the relative-neighbourhood graph within RAIL.max (symmetric: a third station that rules a pair
// out is within RAIL.max of both, so both ends see it)
function rngNeighbours(st){
  let nb=RAILNB.get(st.key);if(nb)return nb;
  const R=Math.ceil(RAIL.max/(METRO_B*SET_CELL))+1,cand=[];
  for(let a=st.bi-R;a<=st.bi+R;a++)for(let b=st.bj-R;b<=st.bj+R;b++){if(a===st.bi&&b===st.bj)continue;const o=stationAt(a,b);if(o&&stDist(st,o)<RAIL.max)cand.push(o);}
  nb=cand.filter(B=>{const d=stDist(st,B);return !cand.some(C=>C!==B&&Math.max(stDist(st,C),stDist(B,C))<d);});
  nb.sort((a,b)=>stDist(st,a)-stDist(st,b));
  if(RAILNB.size>4000)RAILNB.clear();
  RAILNB.set(st.key,nb);return nb;
}
// a station's lines: its four nearest graph neighbours that also count it among theirs
export function stationLinks(st){
  if(st.links)return st.links;
  const nb=rngNeighbours(st).slice(0,4).filter(B=>rngNeighbours(B).slice(0,4).some(q=>q.key===st.key));
  // slots across the station, north to south by where the line heads, so lines leaving the same
  // side never cross each other
  nb.sort((a,b)=>((a.y-st.y)/(Math.abs(a.x-st.x)+1))-((b.y-st.y)/(Math.abs(b.x-st.x)+1)));
  return st.links=nb;
}
const slotOff=(st,o)=>{const L=stationLinks(st),i=L.findIndex(q=>q.key===o.key);return(i-(L.length-1)/2)*RAIL.slot;};
export const stationWidth=st=>Math.max(1,stationLinks(st).length)*RAIL.slot+120;
// the line between two stations (in key order): its path first (from the stations and towns
// alone), then its deck
const RAILPATHS=new Map();

function* railPathGen(A,B){
  if(A.key>B.key)[A,B]=[B,A];
  const key='R:'+A.key+'~'+B.key;let P=RAILPATHS.get(key);if(P)return P;
  const dA=Math.sign(B.x-A.x)||1,dB=Math.sign(A.x-B.x)||-dA,oA=slotOff(A,B),oB=slotOff(B,A);
  const leadA=A.airport.w/2+RAIL.lead,leadB=B.airport.w/2+RAIL.lead;
  const QA={x:A.x+dA*leadA,y:A.y+oA},QB={x:B.x+dB*leadB,y:B.y+oB},D=Math.hypot(QB.x-QA.x,QB.y-QA.y),px=-(QB.y-QA.y)/D,py=(QB.x-QA.x)/D;
  const sets=settlementsNear({x:Math.min(QA.x,QB.x)-D*.4,y:Math.min(QA.y,QB.y)-D*.4,w:Math.abs(QB.x-QA.x)+D*.8,h:Math.abs(QB.y-QA.y)+D*.8},0);
  // from each lead's end the shortest Dubins path (arc, straight, arc) on bends of RAIL.bend (2.5 km),
  // the radius a 360 km/h line can take; the sway bows the straight sideways round towns and
  // airports, by sin² so it starts and ends straight
  const h0=dA>0?0:Math.PI,h1=dB>0?Math.PI:0,Rb=RAIL.bend;
  const dub=(()=>{let best=null;
    for(const[a,b]of[[1,1],[-1,-1],[1,-1],[-1,1]]){   // 1 = left
      const c0={x:QA.x-a*Rb*Math.sin(h0),y:QA.y+a*Rb*Math.cos(h0)},c1={x:QB.x-b*Rb*Math.sin(h1),y:QB.y+b*Rb*Math.cos(h1)};
      const dx=c1.x-c0.x,dy=c1.y-c0.y,d=Math.hypot(dx,dy),th=Math.atan2(dy,dx);
      let h;if(a===b)h=th;else{if(d<2*Rb)continue;h=th+(a>0?1:-1)*Math.asin(2*Rb/d);}
      const at=(c,t,hh)=>({x:c.x+t*Rb*Math.sin(hh),y:c.y-t*Rb*Math.cos(hh)}),t0=at(c0,a,h),t1=at(c1,b,h);
      const tw=2*Math.PI,m=v=>((v%tw)+tw)%tw,s0=a>0?m(h-h0):m(h0-h),s1=b>0?m(h1-h):m(h-h1),ls=Math.hypot(t1.x-t0.x,t1.y-t0.y);
      const len=Rb*(s0+s1)+ls;if(!best||len<best.len)best={len,a,b,c0,c1,h,t0,t1,s0,s1,ls};}
    return best;})();
  const curve=sway=>{
    const{a,b,c0,c1,h,t0,t1,s0,s1,ls}=dub,out=[],arc=(c,t,hs,sweep)=>{const n=Math.max(1,Math.ceil(sweep*Rb/200));for(let q=0;q<n;q++){const hh=hs+t*sweep*q/n;out.push({x:c.x+t*Rb*Math.sin(hh),y:c.y-t*Rb*Math.cos(hh)});}};
    arc(c0,a,h0,s0);
    const n=Math.max(1,Math.ceil(ls/250)),nx=-Math.sin(h),ny=Math.cos(h);
    for(let q=0;q<n;q++){const t=q/n,sn=Math.sin(Math.PI*t),o=sway*ls*sn*sn;out.push({x:t0.x+(t1.x-t0.x)*t+nx*o,y:t0.y+(t1.y-t0.y)*t+ny*o});}
    arc(c1,b,h,s1);out.push({x:QB.x,y:QB.y});
    return out;};
  // the whole path: platform, lead, curve, lead, platform; resampled to 100-unit steps, then
  // smoothed (the platforms and the first stretch of each lead held straight)
  const whole=C=>{
    const raw=[{x:A.x-dA*RAIL.plat,y:A.y+oA},...C,{x:B.x-dB*RAIL.plat,y:B.y+oB}],out=[{...raw[0]}];let carry=0;
    for(let k=0;k<raw.length-1;k++){const a=raw[k],b=raw[k+1],l=Math.hypot(b.x-a.x,b.y-a.y);let t=100-carry;
      for(;t<=l;t+=100)out.push({x:a.x+(b.x-a.x)*t/l,y:a.y+(b.y-a.y)*t/l});carry=l-(t-100);}
    out.push({...raw[raw.length-1]});
    const m=out.length,hold=Math.round((RAIL.plat*2.6)/100);
    for(let it=0;it<4;it++){const X=out.map(p=>p.x),Y=out.map(p=>p.y);
      for(let q=hold;q<m-hold;q++){let sx=0,sy=0,c=0;for(let r=-6;r<=6;r++){const i=Math.min(m-1,Math.max(0,q+r));sx+=X[i];sy+=Y[i];c++;}out[q].x=sx/c;out[q].y=sy/c;}}
    return out;};
  const minRadius=P=>{let r=1e12,sum=0;for(let q=5;q<P.length-5;q+=2){const a=P[q-5],b=P[q],c=P[q+5],h1=Math.atan2(b.y-a.y,b.x-a.x),h2=Math.atan2(c.y-b.y,c.x-b.x),
    dh=Math.abs(((h2-h1+3*Math.PI)%(2*Math.PI))-Math.PI),R=Math.hypot(c.x-a.x,c.y-a.y)/2/Math.max(dh,1e-9);if(R<r)r=R;if(R<20000)sum+=20000/R-1;}return{r,sum};};
  // the path that keeps off airports and out of town centres, with the widest bends
  let best=null;
  for(const sway of[0,.05,-.05,.1,-.1,.15,-.15]){
    const C=curve(sway);let score=Math.abs(sway)*20;
    for(let m=1;m<C.length-1;m+=2){
      const p=C[m];
      for(const S of sets){
        if(!inRect(p.x,p.y,S.box,0))continue;
        if(S.pads.some(P=>inRect(p.x,p.y,P,800)))score+=1000;
        const ins=townInset(S,p.x,p.y);if(ins>0)score+=S.metro?.5:1+ins/2000;
      }
    }
    const pts=whole(C),{r,sum}=minRadius(pts);score+=sum*4+(r<8000?3000:0);
    if(!best||score<best.score)best={score,pts,r};
    yield;
  }
  const pts=best.pts;
  const n=pts.length,cum=new Float64Array(n);for(let k=1;k<n;k++)cum[k]=cum[k-1]+Math.hypot(pts[k].x-pts[k-1].x,pts[k].y-pts[k-1].y);
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),bx=Math.min(...xs)-300,by=Math.min(...ys)-300;
  if(RAILPATHS.has(key))return RAILPATHS.get(key);   // (worked out meanwhile)
  P={key,A,B,pts,cum,box:{x:bx,y:by,w:Math.max(...xs)+300-bx,h:Math.max(...ys)+300-by}};
  if(RAILPATHS.size>2000)RAILPATHS.clear();
  RAILPATHS.set(key,P);return P;
}
// the lines (as paths) whose stations are near a box
function* railPathsNearGen(box){
  const out=new Map(),R=Math.ceil(RAIL.max/(METRO_B*SET_CELL))+1,B=METRO_B*SET_CELL;
  for(let bi=Math.floor(box.x/B)-R;bi<=Math.floor((box.x+box.w)/B)+R;bi++)for(let bj=Math.floor(box.y/B)-R;bj<=Math.floor((box.y+box.h)/B)+R;bj++){
    const st=stationAt(bi,bj);if(!st)continue;
    for(const o of stationLinks(st)){
      const k='R:'+(st.key<o.key?st.key+'~'+o.key:o.key+'~'+st.key);if(out.has(k))continue;
      const sb={x:Math.min(st.x,o.x)-RAIL.max*.3,y:Math.min(st.y,o.y)-RAIL.max*.3,w:Math.abs(st.x-o.x)+RAIL.max*.6,h:Math.abs(st.y-o.y)+RAIL.max*.6};
      if(!rectsOverlap(sb,box,0))continue;   // (a path can't reach further than its stations' box and a margin)
      const P=RAILPATHS.get(k)||(yield* railPathGen(st,o));if(rectsOverlap(P.box,box,0))out.set(k,P);
    }
  }
  return[...out.values()];
}
const segX=(a,b,c,d)=>{const d1=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x),d2=(b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x),d3=(d.x-c.x)*(a.y-c.y)-(d.y-c.y)*(a.x-c.x),d4=(d.x-c.x)*(b.y-c.y)-(d.y-c.y)*(b.x-c.x);
  return d1*d2<0&&d3*d4<0?d1/(d1-d2):null;};
// a town's short name on the boards: its most telling word (QUARRY BAY: QUARRY; PORT MERIDIAN: MERIDIAN)
const RAIL_GENERIC=new Set(['PORT','BAY','HAVEN','FALLS','SPRINGS','HEIGHTS','CITY','NEW','EAST','WEST','NORTH','SOUTH','MOUNT','LAKE','FORT','SAINT','ST','GRAND','UPPER','LOWER','HARBOR','HARBOUR','POINT','VALLEY','PARK','JUNCTION','CREEK','RIDGE','HILL','HILLS']);
function railShort(n){const w=String(n).toUpperCase().split(/\s+/).filter(Boolean),k=w.filter(x=>!RAIL_GENERIC.has(x));return(k.length?k.reduce((a,b)=>b.length>a.length?b:a):w[0])||'';}
export function railLine(A,B){if(A.key>B.key)[A,B]=[B,A];return RAILLINES.get('R:'+A.key+'~'+B.key)||runGen(railLineGen(A,B));}
// (a generator: the streaming prefetch works a line out a step at a time)
function* railLineGen(A,B){
  if(A.key>B.key)[A,B]=[B,A];
  const key='R:'+A.key+'~'+B.key;let L=RAILLINES.get(key);if(L)return L;
  const{pts,cum,box}=RAILPATHS.get(key)||(yield* railPathGen(A,B)),n=pts.length;
  // The profile. Through towns, at the stations and where it crosses a road or an earlier line the
  // track is up on a viaduct (RAIL.deck over the land, the streets passing under); everywhere else
  // it runs at grade on a smoothed line of the land, held to 4%, and the land is graded to it
  // (cuttings and embankments, as for the highways: railBedAt). A cutting deeper than RAIL.cutMax
  // is a tunnel instead, an embankment higher than RAIL.fillMax a viaduct.
  const g=new Float64Array(n);for(let k=0;k<n;k++){g[k]=landHeight(pts[k].x,pts[k].y);if(k%400===399)yield;}   // (the land before the roads are graded in)
  const sA=RAIL.plat,sB=cum[n-1]-RAIL.plat,G=.04,pin=k=>cum[k]<sA+RAIL.plat*1.6?A.z:cum[k]>sB-RAIL.plat*1.6?B.z:null;
  const smooth=(a,Ws)=>{for(const W of Ws){const c=new Float64Array(n+1);for(let k=0;k<n;k++)c[k+1]=c[k]+a[k];for(let k=0;k<n;k++){const lo=Math.max(0,k-W),hi=Math.min(n-1,k+W);a[k]=(c[hi+1]-c[lo])/(hi-lo+1);}}return a;};
  let z=smooth(Float64Array.from(g),[8,8,6]);for(let k=0;k<n;k++)z[k]+=RAIL.bed;
  for(let it=0;it<3;it++){   // no steeper than 4%, level with each station over its platform
    for(let k=1;k<n;k++){const ds=cum[k]-cum[k-1],p=pin(k);z[k]=p??clamp(z[k],z[k-1]-G*ds,z[k-1]+G*ds);}
    for(let k=n-2;k>=0;k--){const ds=cum[k+1]-cum[k],p=pin(k);z[k]=p??clamp(z[k],z[k+1]-G*ds,z[k+1]+G*ds);}
  }
  // where it has to be up: lb, the lowest the deck may be
  const lb=new Float64Array(n).fill(-Infinity),up=(k,v)=>{if(pin(k)===null&&v>lb[k])lb[k]=v;};
  const ridge=new Float64Array(n);for(let k=0;k<n;k++){let m=-Infinity;for(let q=Math.max(0,k-6);q<=Math.min(n-1,k+6);q++)m=Math.max(m,g[q]);ridge[k]=m;}
  smooth(ridge,[6,6]);for(let k=0;k<n;k++)ridge[k]=Math.max(ridge[k],g[k])+RAIL.deck;
  const sets=settlementsNear(box,RAIL.townPad);
  for(let k=0;k<n;k++){const p=pts[k];if(sets.some(S=>inRect(p.x,p.y,S.box,RAIL.townPad)&&townInset(S,p.x,p.y)>-RAIL.townPad))up(k,ridge[k]);if(k%800===799)yield;}   // over the towns
  const cell=new Map();for(let k=0;k<n-1;k++){const c=hkey(Math.floor(pts[k].x/1000),Math.floor(pts[k].y/1000));let l=cell.get(c);if(!l)cell.set(c,l=[]);l.push(k);}
  const crossings=(Q,on)=>{   // every crossing of polyline Q with this line: on(k, f along k→k+1, q, f along q→q+1)
    for(let q=0;q<Q.length-1;q++){const a=Q[q],b=Q[q+1],seen=new Set();
      for(let i=Math.floor(Math.min(a.x,b.x)/1000)-1;i<=Math.floor(Math.max(a.x,b.x)/1000)+1;i++)for(let j=Math.floor(Math.min(a.y,b.y)/1000)-1;j<=Math.floor(Math.max(a.y,b.y)/1000)+1;j++){
        const l=cell.get(hkey(i,j));if(!l)continue;
        for(const k of l){if(seen.has(k))continue;seen.add(k);const f=segX(pts[k],pts[k+1],a,b);if(f===null)continue;const fq=segX(a,b,pts[k],pts[k+1]);on(k,f,q,fq??0);}
      }}
  };
  const lift=(k,f,half,v)=>{const sx=cum[k]+f*(cum[k+1]-cum[k]);for(let kk=k;kk>=0&&sx-cum[kk]<half;kk--)up(kk,v);for(let kk=k+1;kk<n&&cum[kk]-sx<half;kk++)up(kk,v);};
  let bridges=0;
  const roads=new Map();   // the highways and lanes along it (asked a stretch at a time: the line's whole box is far bigger)
  for(let k=0;k<n;k+=30){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let q=k;q<=Math.min(n-1,k+30);q++){const p=pts[q];x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
    for(let i=Math.floor((x0-60)/SET_CELL)-1;i<=Math.floor((x1+60)/SET_CELL)+1;i++)for(let j=Math.floor((y0-60)/SET_CELL)-1;j<=Math.floor((y1+60)/SET_CELL)+1;j++)
      yield* laneAhead(i,j);   // (a lake, then a lane at a time: each is a few ms of work)
    for(const H of highwaysNear({x:x0,y:y0,w:x1-x0,h:y1-y0},60))roads.set(H.key||H,H);
    yield;}
  for(const H0 of roads.values()){   // over them on a bridge, the deck RAIL.clear (8 m) over the road (level crossings: later)
    // a road running close alongside: the track goes up on the viaduct there too, so its earthworks
    // never reach the road's bed
    const broad=H0.width/2+HW_FLAT+HW_FMAX+RAIL.bedHalf,cand=[];
    for(let q=0;q<H0.pts.length;q++){const p=H0.pts[q];let any=false;
      for(let i=Math.floor((p.x-broad)/1000);i<=Math.floor((p.x+broad)/1000)&&!any;i++)for(let j=Math.floor((p.y-broad)/1000);j<=Math.floor((p.y+broad)/1000)&&!any;j++)if(cell.has(hkey(i,j)))any=true;
      if(any)cand.push(q);}
    let hit=false;crossings(H0.pts,()=>{hit=true;});if(!hit&&!cand.length)continue;
    const H=roadGrade(H0);yield;
    const near=[];   // within the road's own earthworks (its flat and its cut or fill slope) plus the bed
    for(const q of cand){const p=H.pts[q],reach=H.width/2+HW_FLAT+clamp(Math.abs(H.prof[q]-landHeight(p.x,p.y))*3,90,HW_FMAX)+RAIL.bedHalf+40;
      for(let i=Math.floor((p.x-reach)/1000);i<=Math.floor((p.x+reach)/1000);i++)for(let j=Math.floor((p.y-reach)/1000);j<=Math.floor((p.y+reach)/1000);j++){
        const l=cell.get(hkey(i,j));if(!l)continue;for(const k of l)if(Math.hypot(pts[k].x-p.x,pts[k].y-p.y)<reach)near.push(k);}}
    if(near.length){const rz=k=>{let b=Infinity,z=g[k];for(let q=0;q<H.pts.length;q++){const d=Math.hypot(H.pts[q].x-pts[k].x,H.pts[q].y-pts[k].y);if(d<b){b=d;z=H.prof[q];}}return z;};
      for(const k of new Set(near))for(const kk of[k-2,k-1,k,k+1,k+2])if(kk>=0&&kk<n)up(kk,Math.max(rz(kk),g[kk])+RAIL.clear);}
    crossings(H.pts,(k,f,q,fq)=>{const rz=H.prof[q]+(H.prof[Math.min(q+1,H.prof.length-1)]-H.prof[q])*fq;lift(k,f,H.width/2+RAIL.roadPad,Math.max(rz,g[k])+RAIL.clear);bridges++;});
  }
  let flyovers=0;
  for(const Q of(yield* railPathsNearGen(box))){   // over a line that comes before it (in key order): 17 m above its deck
    if(Q.key>=key||!rectsOverlap(Q.box,box,0))continue;
    const hits=[];crossings(Q.pts,(k,f,q,fq)=>hits.push([k,f,q,fq]));if(!hits.length)continue;
    const OL=RAILLINES.get(Q.key)||(yield* railLineGen(Q.A,Q.B));
    for(const[k,f,q,fq]of hits){const zq=OL.z[q]+(OL.z[q+1]-OL.z[q])*fq;lift(k,f,350,zq+170);flyovers++;}
  }
  // ...but never more than 4% above the platforms' level, out from each station
  {const ea=sA+RAIL.plat*1.6,eb=sB-RAIL.plat*1.6;for(let k=0;k<n;k++)if(pin(k)===null&&lb[k]>-Infinity)lb[k]=Math.min(lb[k],A.z+G*(cum[k]-ea),B.z+G*(eb-cum[k]));}
  // up where it must be, ramps of 4% either side
  for(let k=0;k<n;k++)if(pin(k)===null)z[k]=Math.max(z[k],lb[k]);
  for(let it=0;it<2;it++){
    for(let k=1;k<n;k++){if(pin(k)!==null)continue;z[k]=Math.max(z[k],z[k-1]-G*(cum[k]-cum[k-1]));}
    for(let k=n-2;k>=0;k--){if(pin(k)!==null)continue;z[k]=Math.max(z[k],z[k+1]-G*(cum[k+1]-cum[k]));}
  }
  // what each point is: 0 at grade, 1 viaduct, 2 tunnel; short stretches merge into their neighbours
  const mode=new Uint8Array(n);
  for(let k=0;k<n;k++){const d=z[k]-RAIL.bed-g[k];mode[k]=pin(k)!==null||lb[k]>-Infinity||d>RAIL.fillMax?1:d<-RAIL.cutMax?2:0;}
  const runs=()=>{const r=[];for(let k=0;k<n;){let e=k;while(e+1<n&&mode[e+1]===mode[k])e++;r.push([k,e,mode[k]]);k=e+1;}return r;};
  for(const[a,b,m]of runs())if(m===2&&b-a<4)for(let k=a;k<=b;k++)mode[k]=0;   // a short tunnel: a deep cutting
  for(const[a,b,m]of runs())if(m===0&&b-a<6&&a>0&&b<n-1&&mode[a-1]===mode[b+1])for(let k=a;k<=b;k++)mode[k]=mode[a-1];   // a short gap: bridge or tunnel on through
  // how much the land is graded to the track: all of it at grade, fading over 300 units into a
  // viaduct's abutment or a tunnel's portal cutting
  const gw=new Float32Array(n);for(let k=0;k<n;k++)gw[k]=mode[k]===0?1:0;
  {const c=Float32Array.from(gw);for(let k=0;k<n;k++){if(c[k])continue;let d=99;for(let q=Math.max(0,k-3);q<=Math.min(n-1,k+3);q++)if(c[q])d=Math.min(d,Math.abs(q-k));if(d<99)gw[k]=d===1?.75:d===2?.45:.2;}}
  for(let k=0;k<n;k++)if(lb[k]>-Infinity)gw[k]=0;   // never under a bridge, a town viaduct or a flyover
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),bx=Math.min(...xs)-300,by=Math.min(...ys)-300;
  // a coarse index of the points, for the corridor and the piers
  const grid=new Map();pts.forEach((p,k)=>{const gk=hkey(Math.floor(p.x/2000),Math.floor(p.y/2000));let l=grid.get(gk);if(!l)grid.set(gk,l=[]);l.push(k);});
  const sa=railShort(A.name),sb=railShort(B.name),name=(sa!==sb?sa+' – '+sb+' EXPRESS':A.name+' – '+B.name).toUpperCase();
  L={key,A,B,pts,cum,z,g,mode,gw,len:cum[n-1],sA,sB,grid,name,flyovers,bridges,num:hash3(A.bi*31+B.bi,A.bj*37+B.bj,0x7a13),col:['#c8102e','#0057b8','#00843d','#7a2f8f','#e87722','#008c95'][Math.floor(hash3(A.bi+B.bi,A.bj+B.bj,0x7a14)*6)],
    box:{x:bx,y:by,w:Math.max(...xs)+300-bx,h:Math.max(...ys)+300-by}};
  L.time=railTiming(L);
  if(RAILLINES.has(key))return RAILLINES.get(key);   // (worked out meanwhile)
  if(RAILLINES.size>2000)RAILLINES.clear();
  RAILLINES.set(key,L);return L;
}
// lines near a box (known: only lines already worked out, for the streaming list)
export function railLinesNear(box,pad=0,known=false){
  const out=new Map(),R=Math.ceil(RAIL.max/(METRO_B*SET_CELL))+1,B=METRO_B*SET_CELL;
  const bi0=Math.floor(box.x/B)-R,bi1=Math.floor((box.x+box.w)/B)+R,bj0=Math.floor(box.y/B)-R,bj1=Math.floor((box.y+box.h)/B)+R;
  for(let bi=bi0;bi<=bi1;bi++)for(let bj=bj0;bj<=bj1;bj++){
    if(known&&!STATIONS.has(hkey(bi,bj)))continue;
    const st=stationAt(bi,bj);if(!st)continue;
    if(known&&!st.links)continue;
    for(const o of stationLinks(st)){
      const k='R:'+(st.key<o.key?st.key+'~'+o.key:o.key+'~'+st.key);if(out.has(k))continue;
      if(known&&!RAILLINES.has(k))continue;
      // a line's box can't reach further than its stations' box and a margin
      const sb={x:Math.min(st.x,o.x)-RAIL.max*.3,y:Math.min(st.y,o.y)-RAIL.max*.3,w:Math.abs(st.x-o.x)+RAIL.max*.6,h:Math.abs(st.y-o.y)+RAIL.max*.6};
      if(!rectsOverlap(sb,box,pad))continue;
      const P=RAILPATHS.get(k);if(P&&!RAILLINES.has(k)&&!rectsOverlap(P.box,box,pad+400))continue;   // (v25.16) its path is known and passes elsewhere: no need of its levels
      const L=railLine(st,o);if(rectsOverlap(L.box,box,pad))out.set(k,L);
    }
  }
  return[...out.values()];
}
export function stationsNear(box,pad=0){
  const out=[],B=METRO_B*SET_CELL;
  for(let bi=Math.floor(box.x/B)-1;bi<=Math.floor((box.x+box.w)/B)+1;bi++)for(let bj=Math.floor(box.y/B)-1;bj<=Math.floor((box.y+box.h)/B)+1;bj++){const st=stationAt(bi,bj);if(st&&inRect(st.x,st.y,box,pad+3000))out.push(st);}
  return out;
}
// the point s along a line (and off it to the left by `off`), with its deck height and heading
export function railPoint(L,s,off=0){
  const c=L.cum,n=c.length;s=clamp(s,0,c[n-1]);
  let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m;}
  const a=L.pts[lo],b=L.pts[hi],f=(s-c[lo])/((c[hi]-c[lo])||1),tx=(b.x-a.x)/((c[hi]-c[lo])||1),ty=(b.y-a.y)/((c[hi]-c[lo])||1);
  return{x:a.x+(b.x-a.x)*f-ty*off,y:a.y+(b.y-a.y)*f+tx*off,z:L.z[lo]+(L.z[hi]-L.z[lo])*f,tx,ty};
}
// what the line is at s: 0 at grade, 1 viaduct, 2 tunnel
export function railModeAt(L,s){const c=L.cum,n=c.length;if(s<=0)return L.mode[0];if(s>=c[n-1])return L.mode[n-1];let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m;}return L.mode[s-c[lo]<c[hi]-s?lo:hi];}
// The land graded to an at-grade line: flat at the bed's foot across RAIL.bedHalf either side of
// the centre, then cut or fill slopes about 1:2.5 (up to RAIL.slopeMax wide). Returns the graded
// height or null when (x,y) is out of reach.
function railBedAt(L,x,y,z){
  const R=RAIL.bedHalf+RAIL.slopeMax;
  if(x<L.box.x-R||x>L.box.x+L.box.w+R||y<L.box.y-R||y>L.box.y+L.box.h+R)return null;
  let best=Infinity,bk=-1;
  for(let gx=Math.floor((x-R)/2000);gx<=Math.floor((x+R)/2000);gx++)for(let gy=Math.floor((y-R)/2000);gy<=Math.floor((y+R)/2000);gy++){
    const l=L.grid.get(hkey(gx,gy));if(!l)continue;
    for(const k of l){const dx=L.pts[k].x-x,dy=L.pts[k].y-y,d=dx*dx+dy*dy;if(d<best){best=d;bk=k;}}
  }
  if(bk<0||best>R*R)return null;
  let dl=Math.sqrt(best),pz=L.z[bk],w=L.gw[bk];
  for(const k of[bk-1,bk]){if(k<0||k+1>=L.pts.length)continue;const a=L.pts[k],b=L.pts[k+1],ux=b.x-a.x,uy=b.y-a.y,L2=ux*ux+uy*uy||1,t=clamp(((x-a.x)*ux+(y-a.y)*uy)/L2,0,1),d=Math.hypot(a.x+ux*t-x,a.y+uy*t-y);if(d<dl){dl=d;pz=L.z[k]+(L.z[k+1]-L.z[k])*t;w=L.gw[k]+(L.gw[k+1]-L.gw[k])*t;}}
  if(w<=0)return null;
  pz-=RAIL.bed;
  const F=clamp(Math.abs(z-pz)*2.5,90,RAIL.slopeMax);if(dl>=RAIL.bedHalf+F)return null;
  const k=dl<=RAIL.bedHalf?1:1-smooth01((dl-RAIL.bedHalf)/F);
  return z+(pz-z)*k*w;
}
const railCells=new Map();
function railGradedNear(x,y){
  const key=hkey(Math.floor(x/HCELL),Math.floor(y/HCELL));let l=railCells.get(key);
  if(!l){const cx=Math.floor(x/HCELL)*HCELL,cy=Math.floor(y/HCELL)*HCELL;l=railLinesNear({x:cx,y:cy,w:HCELL,h:HCELL},RAIL.bedHalf+RAIL.slopeMax);if(railCells.size>3000)railCells.clear();railCells.set(key,l);}
  return l;
}
// is the rect within `pad` of a line's deck (lines given)? (at grade, its earthworks too)
export function railCorridorHit(lines,x,y,w,h,pad=0){
  const R0=RAIL.half+pad,R=R0+RAIL.earth;
  for(const L of lines){
    if(!rectsOverlap(L.box,{x,y,w,h},R))continue;
    for(let gx=Math.floor((x-R)/2000);gx<=Math.floor((x+w+R)/2000);gx++)for(let gy=Math.floor((y-R)/2000);gy<=Math.floor((y+h+R)/2000);gy++){
      const l=L.grid.get(hkey(gx,gy));if(!l)continue;
      for(const k of l){const p=L.pts[k],r=L.mode[k]===0||L.gw[k]>0?R:L.mode[k]===2?R0-RAIL.half-40:R0;if(r>0&&p.x>x-r&&p.x<x+w+r&&p.y>y-r&&p.y<y+h+r)return true;}
    }
  }
  return false;
}
// a station's own footprint (the platforms over the strip): kept clear of buildings like the line
export function stationRect(st,pad=0){const w=stationWidth(st);return{x:st.x-RAIL.plat-pad,y:st.y-w/2-pad,w:2*(RAIL.plat+pad),h:w+2*pad};}

// ---- walkable stations (v17.4) ----
// A station is laid out from its skeleton alone (so you can walk it before its town is built):
// in its own frame u runs along the tracks (u = x − st.x) and v across (v = y − st.y). Each line
// has a slot; its trains stand on the track on the side they leave by, beside the island platform
// there. Islands lie between the slots (the end ones run out to the deck's edge), 1.2 m above the
// track; under the middle of the deck, the full width of it, is the ticket hall, with doors in its
// long sides; on every island a well opens over the hall with an up escalator, stairs and a down
// escalator. Ticket machines stand in the hall (by its west doors) and on every island;
// benches and shelters line the islands.
export const STN={plat:12,hallHalf:240,doorHalf:36,doors:[-160,192],well:{w:56,run:214,u0:-70,lane:17,speed:6},canopy:46,ceil:24};   // (doors clear of the wells, the machines by the west door)
const STNGEOM=new Map();
export function stationGeom(st){
  let G=STNGEOM.get(st.key);if(G)return G;
  const links=stationLinks(st),n=Math.max(1,links.length),w=stationWidth(st),slot=RAIL.slot,trk=RAIL.track,e=slot/2-(trk+20);
  const zt=st.z,zp=st.z+STN.plat,P=RAIL.plat,hh=STN.hallHalf,W=STN.well;
  const islands=[];
  for(let k=0;k<=n;k++){const b=(k-n/2)*slot,lo=k===0?-w/2:b-e,hi=k===n?w/2:b+e;islands.push({k,lo,hi,c:(lo+hi)/2,lines:[]});}
  const lines=links.map((o,i)=>{const c=(i-(n-1)/2)*slot,d=Math.sign(o.x-st.x)||1,k=i+(d>0?1:0);const q={key:o.key,name:o.name,c,tv:c+d*trk,k,d};islands[k].lines.push(q);return q;});
  const wells=islands.map(I=>{const gb=terrainHeight(st.x+W.u0,st.y+I.c);return{k:I.k,c:I.c,u0:W.u0,u1:W.u0+W.run,gb};});
  // ticket machines (u,v,facing): two by each hall door, one by each well's top on its island
  const machines=[];
  for(const mu of[-222,-104])for(const sv of[-1,1])machines.push({u:mu,v:sv*(w/2-22),a:sv>0?-Math.PI/2:Math.PI/2,k:-1});   // either side of the west doors (the wells fill the middle)
  for(const I of islands)machines.push({u:W.u0+W.run+70,v:I.c+(I.hi-I.c)*.62,a:Math.PI,k:I.k});
  // walls: {u0,v0,u1,v1,z0,z1} segments in the station frame
  const walls=[],seg=(u0,v0,u1,v1,z0,z1)=>walls.push({u0,v0,u1,v1,z0,z1});
  for(const I of islands){   // the platform's edges and ends (nobody walks onto the track)
    seg(-P,I.lo,P,I.lo,zp-20,zp+60);seg(-P,I.hi,P,I.hi,zp-20,zp+60);seg(-P,I.lo,-P,I.hi,zp-20,zp+60);seg(P,I.lo,P,I.hi,zp-20,zp+60);
  }
  for(const Wl of wells){   // the well's sides all the way down, and a balustrade across its low end up top
    const a=Wl.c-W.w/2,b=Wl.c+W.w/2;seg(Wl.u0,a,Wl.u1,a,Wl.gb-20,zp+60);seg(Wl.u0,b,Wl.u1,b,Wl.gb-20,zp+60);seg(Wl.u0,a,Wl.u0,b,zp-40,zp+60);
  }
  {const top=zt-STN.ceil,lo=-1e5;   // the hall's walls, with doors in its long sides
    for(const sv of[-w/2,w/2]){let u=-hh;for(const du of STN.doors){seg(u,sv,du-STN.doorHalf,sv,lo,top);u=du+STN.doorHalf;}seg(u,sv,hh,sv,lo,top);}
    seg(-hh,-w/2,-hh,w/2,lo,top);seg(hh,-w/2,hh,w/2,lo,top);}
  G={st,w,n,zt,zp,islands,lines,wells,machines,walls,hall:{x:st.x-hh,y:st.y-w/2,w:2*hh,h:w},box:stationRect(st,0)};
  if(STNGEOM.size>500)STNGEOM.clear();
  STNGEOM.set(st.key,G);return G;
}
// the station a point is in (its deck's footprint), from the skeleton
const STNCELL=6000,STNCELLS=new Map();
function stationGeomAt(x,y){
  const key=hkey(Math.floor(x/STNCELL),Math.floor(y/STNCELL));let l=STNCELLS.get(key);
  if(!l){const bx=Math.floor(x/STNCELL)*STNCELL,by=Math.floor(y/STNCELL)*STNCELL;l=stationsNear({x:bx,y:by,w:STNCELL,h:STNCELL},0).filter(st=>rectsOverlap(stationRect(st,60),{x:bx,y:by,w:STNCELL,h:STNCELL},0));if(STNCELLS.size>2000)STNCELLS.clear();STNCELLS.set(key,l);}
  for(const st of l){const R=stationRect(st,0);if(x>=R.x&&x<=R.x+R.w&&y>=R.y&&y<=R.y+R.h)return stationGeom(st);}
  return null;
}
// what you stand on in a station at height z: the surfaces there, lowest first, and the one under
// you (up to a step above, to climb the escalator); the ceiling over it; an escalator's pull
function stationLevels(G,u,v,x,y){
  const W=STN.well;
  for(const Wl of G.wells)if(u>=Wl.u0&&u<=Wl.u1&&v>=Wl.c-W.w/2&&v<=Wl.c+W.w/2){
    const f=(u-Wl.u0)/(Wl.u1-Wl.u0),g=Wl.gb+(G.zp-Wl.gb)*f,lane=v<Wl.c-W.w/2+W.lane?1:v>Wl.c+W.w/2-W.lane?-1:0;
    return{L:[g],ceil:G.zp+STN.canopy,conv:lane?{x:lane*W.speed,y:0}:null,well:Wl,lane};
  }
  const ground=physGround(x,y),isl=G.islands.find(I=>v>=I.lo&&v<=I.hi);
  return{L:[ground,isl?G.zp:G.zt],ceil:null,conv:null,island:isl||null};
}
export function stationSurface(x,y,z){
  const G=stationGeomAt(x,y);if(!G)return null;
  const u=x-G.st.x,v=y-G.st.y,S=stationLevels(G,u,v,x,y),L=S.L;
  let i=0;if(z!==undefined)while(i+1<L.length&&L[i+1]<=z+DECK_STEP)i++;
  const g=L[i];
  return{G,g,level:S.well?'well':i===0?'ground':S.island?'platform':'track',ceil:S.ceil??(i===0?G.zt-STN.ceil:G.zp+STN.canopy),conv:S.conv,island:S.island,well:S.well,lane:S.lane,u,v};
}
// a station wall in the way of something of radius r whose floor is at z
function stationBlocked(x,y,z,r){
  const G=stationGeomAt(x,y)||stationGeomAt(x-r,y)||stationGeomAt(x+r,y)||stationGeomAt(x,y-r)||stationGeomAt(x,y+r);if(!G)return null;
  const u=x-G.st.x,v=y-G.st.y;if(z===undefined)z=physGround(x,y);
  for(const s of G.walls){
    if(z<s.z0||z>=s.z1)continue;
    const du=s.u1-s.u0,dv=s.v1-s.v0,L2=du*du+dv*dv||1,t=clamp(((u-s.u0)*du+(v-s.v0)*dv)/L2,0,1);
    if(Math.hypot(s.u0+du*t-u,s.v0+dv*t-v)<r*.75)return G;   // (a little closer than to a building: rails and glass, not brick)
  }
  return null;
}
// the ticket machine within reach of someone at (x,y,z)
export function ticketMachineNear(x,y,z,reach=24){
  const G=stationGeomAt(x,y);if(!G)return null;
  const S=stationSurface(x,y,z),lvl=S&&S.level==='platform'?'platform':'ground';
  for(const m of G.machines){if((m.k>=0)!==(lvl==='platform'))continue;if(Math.hypot(G.st.x+m.u-x,G.st.y+m.v-y)<reach)return{G,st:G.st,m};}
  return null;
}

// ---- the timetable ----
// A trainset runs A→B, dwells, runs B→A, dwells, and goes again; departures from each end every
// RAIL.headway seconds; dwells are set so a round trip is a whole number of headways (so a train
// never waits on a platform another needs). Each run: accelerate at RAIL.acc to RAIL.vmax, cruise,
// brake. Times in seconds of the shared clock (sim elapsed).
function railTiming(L){
  const R=L.sB-L.sA,a=RAIL.acc,v=RAIL.vmax,da=v*v/(2*a);
  const T=R>2*da?R/v+v/a:2*Math.sqrt(R/a),H=RAIL.headway,m=Math.ceil((2*T+2*RAIL.dwellMin)/H),D=(m*H-2*T)/2;
  return{R,T,D,m,H,phase:L.num*H};
}
// distance run and speed τ seconds into a run
function runAt(L,tau){
  const{R,T}=L.time,a=RAIL.acc,v=RAIL.vmax,ta=Math.min(v/a,T/2),vm=a*ta;
  tau=clamp(tau,0,T);
  if(tau<ta)return{d:a*tau*tau/2,v:a*tau};
  if(tau>T-ta){const u=T-tau;return{d:R-a*u*u/2,v:a*u};}
  return{d:a*ta*ta/2+vm*(tau-ta),v:vm};
}
const xover=(L,s,from,to,base)=>{const d=Math.abs(s-base),k=smooth01((d-1400)/700);return from+(to-from)*k;};
// every trainset on a line at time t: its centre s, heading (+1 toward B), lateral track offset,
// speed, and what it's doing; j identifies the departure from A it started as
export function railTrains(L,t){
  const{T,D,m,H,phase}=L.time,out=[],jHi=Math.floor((t-phase)/H),t1=-RAIL.track,t2=RAIL.track;
  for(let j=jHi-m+1;j<=jHi;j++){
    const tau=t-(j*H+phase);let o;
    if(tau<T){const r=runAt(L,tau),s=L.sA+r.d;o={s,dir:1,off:xover(L,s,t2,t1,L.sA),v:r.v,leg:'AB'};}
    else if(tau<T+D)o={s:L.sB,dir:1,off:t1,v:0,leg:'atB'};
    else if(tau<2*T+D){const r=runAt(L,tau-T-D),s=L.sB-r.d;o={s,dir:-1,off:xover(L,s,t1,t2,L.sB),v:r.v,leg:'BA'};}
    else o={s:L.sA,dir:-1,off:t2,v:0,leg:'atA'};
    o.j=j;o.tau=tau;out.push(o);
  }
  return out;
}
// the next departure from station st on line L after time t (a run of j), and when it gets in
export function railNextDeparture(L,st,t,margin=0){
  const{T,D,H,phase}=L.time,fromA=st.key===L.A.key,off=fromA?0:T+D;
  const j=Math.ceil((t+margin-phase-off)/H);
  return{j,fromA,dep:j*H+phase+off,arr:j*H+phase+off+T};
}
// where a run is at time t: centre s, heading, track offset, speed (null outside the run)
export function railRun(L,j,fromA,t){
  const{T,D,H,phase}=L.time,t0=j*H+phase+(fromA?0:T+D),tau=t-t0;
  if(tau<0||tau>T)return null;
  const r=runAt(L,tau),t1=-RAIL.track,t2=RAIL.track;
  if(fromA){const s=L.sA+r.d;return{s,dir:1,off:xover(L,s,t2,t1,L.sA),v:r.v};}
  const s=L.sB-r.d;return{s,dir:-1,off:xover(L,s,t1,t2,L.sB),v:r.v};
}
// ---- rail in a unit ----
// The viaducts and stations near a unit, for its reservations (set at its start).
function railReserve(B){UNIT.rails=railLinesNear(B,600);UNIT.stations=stationsNear(B,0).filter(st=>rectsOverlap(stationRect(st,400),B,0));}
const railBlocked=(x,y,w,h,pad=30)=>!!UNIT.rails&&(railCorridorHit(UNIT.rails,x,y,w,h,pad)||UNIT.stations.some(st=>rectsOverlap(stationRect(st,pad),{x,y,w,h},0)));
// After the unit is laid out: anything still under a deck goes (buildings, trees), and the unit
// stands the piers in its own ground (own(x,y)), clear of its roads; a station's own settlement
// adds its platform piers and the station hall beside the airport drive, its door where you buy a
// ticket.
function railBuild(B,own){
  if(!UNIT.rails)railReserve(B);
  const lines=UNIT.rails,sts=UNIT.stations;
  if(!lines.length&&!sts.length)return;
  filterInPlace(buildings,b=>!railBlocked(b.x,b.y,b.w,b.h,20));
  filterInPlace(trees,t=>{const r=(t.r||14)*1.4;return !railBlocked(t.x-r,t.y-r,2*r,2*r,0);});
  buildBuildingGrid();
  const pier=(x,y,zTop,a,key)=>{
    const R={x:x-17,y:y-17,w:34,h:34};
    if(!inRect(x,y,B,0)||!own(x,y)||!rectClearOfRoads(R.x,R.y,R.w,R.h,8)||(airport.w>0&&inRect(x,y,airport,40))||RUNWAYS.some(r=>inRect(x,y,r,60)))return;
    if(zTop-terrainHeight(x,y)<40)return;   // in a cutting or a tunnel: no pier
    const b=fillBuilding(R,{model:'pier',kind:'pier',H:1,levels:1,shop:false,noProps:true,color:'#b9bbb6',heading:a,rail:key});
    b.top=zTop;b.H=b.top-b.base;
  };
  for(const L of lines){
    const s0=L.sA+RAIL.plat*1.6;
    for(let s=s0;s<L.sB-RAIL.plat*1.6;s+=RAIL.span){if(railModeAt(L,s)!==1)continue;const p=railPoint(L,s);if(inRect(p.x,p.y,B,0))pier(p.x,p.y,p.z-16,Math.atan2(p.ty,p.tx),L.key);}
  }
  for(const st of sts){
    if(!UNIT.S||st.S.key!==UNIT.S.key)continue;   // the station's own town builds it
    // the hall: under the middle of the deck, the full width of it (its walls are the station's)
    const G=stationGeom(st),hall={R:G.hall};
    const H=fillBuilding(hall.R,{kind:'block',model:'stationHall',H:RAIL.deck-STN.ceil,levels:1,shop:false,noProps:true,color:'#d9dcd8',station:st.key});
    H.hollow=true;H.top=st.z-STN.ceil;H.H=H.top-H.base;
    const town=st.airport.y+st.airport.h/2>st.y?-1:1,door={x:st.x+STN.doors[0],y:st.y+town*(G.w/2+8),a:town*Math.PI/2};
    UNIT.station={key:st.key,name:st.name,door,hall:hall.R,building:H};
    // the platforms' piers, a row under each island, round the hall
    const links=stationLinks(st);
    for(let i=0;i<Math.max(1,links.length);i++){const y=st.y+(i-(links.length-1)/2)*RAIL.slot;for(let x=st.x-RAIL.plat+100;x<=st.x+RAIL.plat-100;x+=400)if(!hall||!inRect(x,y,hall.R,30))pier(x,y,st.z-16,0,st.key);}
  }
  buildBuildingGrid();
}
// a station's door (if its town is loaded)
export function stationDoorOf(key){for(const l of LAYOUTS.values())if(l.station&&l.station.key===key)return{...l.station,st:STATION_BY_KEY(key)};return null;}
const STATION_BY_KEY=key=>{const m=/^ST:(-?\d+):(-?\d+)$/.exec(key);return m?stationAt(+m[1],+m[2]):null;};
export const stationByKey=STATION_BY_KEY;
// warm the rail skeleton of the stations around B, a piece at a time (the streaming prefetch)
function* railPrefetch(B){
  const S=METRO_B*SET_CELL,R=Math.ceil(RAIL.max/S)+1;
  for(let bi=Math.floor(B.x/S)-R;bi<=Math.floor((B.x+B.w)/S)+R;bi++)for(let bj=Math.floor(B.y/S)-R;bj<=Math.floor((B.y+B.h)/S)+R;bj++){
    if(!STATIONS.has(hkey(bi,bj))){stationAt(bi,bj);yield;}
  }
  // every line that could pass near B (its stations' box and a margin reach it), a step at a time
  const reach=RAIL.bedHalf+RAIL.slopeMax+600;
  for(let bi=Math.floor(B.x/S)-R;bi<=Math.floor((B.x+B.w)/S)+R;bi++)for(let bj=Math.floor(B.y/S)-R;bj<=Math.floor((B.y+B.h)/S)+R;bj++){
    const st=stationAt(bi,bj);if(!st)continue;
    if(!st.links){stationLinks(st);yield;}
    for(const o of st.links){
      const k='R:'+(st.key<o.key?st.key+'~'+o.key:o.key+'~'+st.key);if(RAILLINES.has(k))continue;
      const sb={x:Math.min(st.x,o.x)-RAIL.max*.3,y:Math.min(st.y,o.y)-RAIL.max*.3,w:Math.abs(st.x-o.x)+RAIL.max*.6,h:Math.abs(st.y-o.y)+RAIL.max*.6};
      if(!rectsOverlap(sb,B,reach))continue;
      const P=RAILPATHS.get(k)||(yield* railPathGen(st,o));if(!rectsOverlap(P.box,B,reach))continue;
      yield* railLineGen(st,o);yield;
    }
  }
}
// Utility poles beside a lane (always), a country route (most) or a highway (some): one every
// 44–50 m on a side fixed per road, from the road's own line alone (towns, water and other roads'
// junction mouths are known to every unit), so the pole a wire runs to across a chunk border is
// the same one the next chunk puts there. null where a pole would stand in the way.
export function polesOf(H){
  if(H.poles!==undefined)return H.poles;
  if(H.ist||H.ramp)return H.poles=null;   // (an interstate has none)
  const hr=rngFactory(seedOf(H.num,0x9013)),prob=H.lane?1:H.kind==='country'?.7:.4;
  if(hr()>prob)return H.poles=null;
  const side=hr()<.5?1:-1,span=440+Math.floor(hr()*60),off=H.width/2+24,pts=H.pts,out=[];
  const near=highwaysNear(H.box,0).filter(o=>o!==H&&o.key!==H.key),sets=settlementsNear(H.box,0),rails=railLinesNear(H.box,0);
  let s=0,next=span*hr();
  for(let k=1;k<pts.length;k++){
    const a=pts[k-1],b=pts[k],L=Math.hypot(b.x-a.x,b.y-a.y)||1,tx=(b.x-a.x)/L,ty=(b.y-a.y)/L;
    while(next<=s+L){
      const f=(next-s)/L,x=a.x+(b.x-a.x)*f-ty*side*off,y=a.y+(b.y-a.y)*f+tx*side*off;
      const ok=sets.every(S=>!inRect(x,y,S.box,150)||(!S.metro&&townInset(S,x,y)<-600&&!S.pads.some(P=>inRect(x,y,P,100))))&&!waterAt(x,y,10)&&!nearRoadLine(near,x,y,40)&&!railCorridorHit(rails,x-1,y-1,2,2,40);   // (in a town's rural margin too, well outside the built-up edge)
      out.push(ok?{x,y,a:Math.atan2(ty,tx)}:null);next+=span;
    }
    s+=L;
  }
  return H.poles=out;
}
// the graded height of a highway at its point nearest (x,y): where a lane's end sits
function gradeAt(H,x,y){
  roadGrade(H);const P=H.pts;let best=Infinity,bk=0;
  for(let k=0;k<P.length;k++){const d=(P[k].x-x)**2+(P[k].y-y)**2;if(d<best){best=d;bk=k;}}
  return H.prof[bk];
}
// Pieces of a polyline that run inside a (padded) box, as separate runs.
function clipRuns(pts,box,pad){
  const runs=[];let cur=null;
  for(let k=0;k<pts.length;k++){const p=pts[k];if(inRect(p.x,p.y,box,pad)){if(!cur){cur=k>0?[pts[k-1]]:[];runs.push(cur);}cur.push(p);}else if(cur){cur.push(p);cur=null;}}
  return runs.filter(r=>r.length>=2);
}
function regionName(x,y){
  const rx=Math.floor(x/16000),ry=Math.floor(y/16000),r=rngFactory(seedOf(rx>>>0,ry>>>0,0x5e610));r();r();
  const cx=(rx+.5)*16000,cy=(ry+.5)*16000,b=biomeAt(cx,cy),bi=BIOMES.findIndex(q=>b<=q.max);
  return(pick(NAME_A,r)+' '+pick(REGION_SUFFIX[bi],r)).toUpperCase();
}

// ===========================================================================
// ROADS (generation helpers; everything here works on the current context)
// ===========================================================================
function cubicPath(a,b,c,d,steps=50){
  const pts=[];for(let i=0;i<=steps;i++){const t=i/steps,u=1-t;pts.push({x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,y:u*u*u*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t*t*t*d.y});}return pts;
}
// near a highway or country road that belongs to another unit?
const nearForeign=(x,y,pad)=>forSamplesNear(x,y,64+pad,s=>{const R=roadPaths[s.ri];return !!(R&&R.foreign)&&Math.hypot(s.x-x,s.y-y)<s.half+pad;});
function roadPathOK(pts,local=false){
  const B=UNIT.box,S=local?UNIT.S:null;
  for(const p of pts){
    if(!inRect(p.x,p.y,B,-120))return false;
    if(S&&S.box&&townInset(S,p.x,p.y)<-250)return false;   // local streets reach a little past the built-up edge, no further
    if(inRect(p.x,p.y,airport,70)||inRect(p.x,p.y,dtBox,-5))return false;
    if(UNIT.stations&&UNIT.stations.some(st=>inRect(p.x,p.y,stationRect(st,50))))return false;   // the strip under a station's platforms (the airport drive alone crosses it)
    if(nearForeign(p.x,p.y,46))return false;
    if(UNIT.keep&&UNIT.keep.some(R=>inRect(p.x,p.y,R)))return false;
  }
  return true;
}
// Fraction of a candidate path (ignoring its first/last stretch) that runs within `gap` of an existing road.
// The road-point grid grows with roadPaths (rebuilt when roads were taken back), so a metro's
// thousand side streets don't each re-index every road.
let crowdGrid=null,crowdN=0,crowdRef=null,crowdLast=null;
function crowdIndex(){
  const cell=120;
  if(crowdRef!==roadPaths||crowdN>roadPaths.length||(crowdN&&roadPaths[crowdN-1]!==crowdLast)){crowdGrid=new Map();crowdN=0;crowdRef=roadPaths;}
  for(;crowdN<roadPaths.length;crowdN++){const r=roadPaths[crowdN];if(!r)continue;for(const p of r.pts){const k=hkey(Math.floor(p.x/cell),Math.floor(p.y/cell));let a=crowdGrid.get(k);if(!a)crowdGrid.set(k,a=[]);a.push(p);}}
  crowdLast=roadPaths[crowdN-1];
  return crowdGrid;
}
function crowding(pts,gap){
  const cell=120,grid=crowdIndex();
  let close=0,n=0;
  for(let i=0;i<pts.length;i++){
    const p=pts[i];if(i<4||i>pts.length-5)continue;n++;
    const cx=Math.floor(p.x/cell),cy=Math.floor(p.y/cell);let hit=false;
    for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++){const a=grid.get(hkey(cx+dx,cy+dy));if(a)for(const q of a)if(Math.hypot(q.x-p.x,q.y-p.y)<gap){hit=true;break;}}
    if(hit)close++;
  }
  return n?close/n:0;
}
// A gently curving road from a to b; retries with smaller bends, gives up if it would leave the unit or hit the airfield, downtown or a highway.
function tryRoad(a,b,rng,width,kind,maxCrowd=1){
  if(!a||!b)return false;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!(len>=120))return false;
  const nx=-dy/len,ny=dx/len;
  const b0=kind==='local'?.16:.3;   // (local streets bend gently: v17.6)
  for(let k=0;k<12;k++){
    const bend=k<8?b0:.06*(11-k)*b0/.3,o1=(rng()*2-1)*bend*len,o2=(rng()*2-1)*bend*len;
    const pts=cubicPath(a,{x:a.x+dx/3+nx*o1,y:a.y+dy/3+ny*o1},{x:a.x+dx*2/3+nx*o2,y:a.y+dy*2/3+ny*o2},b,Math.max(8,Math.round(len/45)));
    if(roadPathOK(pts,kind==='local')&&(maxCrowd>=1||crowding(pts,150)<=maxCrowd)){roadPaths.push({pts,width,kind});return true;}
  }
  return false;
}
function* buildRoadNetwork(S,rng){
  const Sc=CITY_SCALE,gridEnds=[];
  for(const g of S.streets){
    roadPaths.push({pts:g.pts,width:g.width,kind:g.kind,grid:true});
    const gate=g.row===S.gates.row||g.col===S.gates.col;
    if(!gate)gridEnds.push(g.pts[0],g.pts[g.pts.length-1]);
  }
  // Hubs: district centres and the airfield gate, joined to the downtown grid.
  const hubs=DISTRICTS.map(d=>({x:d.x,y:d.y}));
  if(airport.w>0){const cx=airport.x+airport.w/2,cy=airport.y+airport.h/2,dx=dtBox.x+dtBox.w/2-cx,dy=dtBox.y+dtBox.h/2-cy;
    hubs.push(Math.abs(dx)/airport.w>Math.abs(dy)/airport.h?{x:cx+Math.sign(dx)*(airport.w/2+120*Sc),y:cy}:{x:cx,y:cy+Math.sign(dy)*(airport.h/2+120*Sc)});}
  if(!gridEnds.length)return;
  const DT=hubs.length;hubs.push({x:dtBox.x+dtBox.w/2,y:dtBox.y+dtBox.h/2,dt:true});
  // Minimum spanning tree (Prim) keeps every hub reachable; a few extra links add loops.
  const n=hubs.length,inTree=new Set([DT]),edges=[],D=(i,j)=>Math.hypot(hubs[i].x-hubs[j].x,hubs[i].y-hubs[j].y),key=(i,j)=>Math.min(i,j)+'-'+Math.max(i,j),have=new Set();
  while(inTree.size<n){let bi=-1,bj=-1,bd=Infinity;for(const i of inTree)for(let j=0;j<n;j++)if(!inTree.has(j)&&D(i,j)<bd){bd=D(i,j);bi=i;bj=j;}inTree.add(bj);edges.push([bi,bj,true]);have.add(key(bi,bj));}
  for(let i=0;i<n;i++){const near=[...Array(n).keys()].filter(j=>j!==i).sort((a,b)=>D(i,a)-D(i,b));const j=near[1];if(j!==undefined&&!have.has(key(i,j))&&D(i,j)<2600*Sc&&rng()<.8){edges.push([i,j,false]);have.add(key(i,j));}}
  const usedEnds=new Set();
  const endFor=o=>{let best=-1,bd=Infinity;gridEnds.forEach((e,k)=>{if(usedEnds.has(k))return;const d=Math.hypot(e.x-o.x,e.y-o.y);if(d<bd){bd=d;best=k;}});if(best<0)return null;usedEnds.add(best);return gridEnds[best];};
  const inner={x:UNIT.box.x+150*Sc,y:UNIT.box.y+150*Sc,w:UNIT.box.w-300*Sc,h:UNIT.box.h-300*Sc};
  let en=0;
  for(const[i,j,main]of edges){
    if(++en%3===0)yield 'arterials';
    let a=hubs[i],b=hubs[j];if(a.dt)a=endFor(b);if(b.dt)b=endFor(a);if(!a||!b)continue;
    const len=Math.hypot(b.x-a.x,b.y-a.y),width=main?(len>1500?116+rng()*16:98+rng()*10):84+rng()*12,kind=main?(width>110?'boulevard':len>1200?'bypass':'avenue'):'local';
    if(tryRoad(a,b,rng,width,kind,main?1:.2)||!main)continue;
    let ok=false;const nx=-(b.y-a.y)/len,ny=(b.x-a.x)/len;
    for(const k of[.45,-.45,.75,-.75,1.05,-1.05]){
      const w={x:(a.x+b.x)/2+nx*len*k,y:(a.y+b.y)/2+ny*len*k};
      if(!inRect(w.x,w.y,inner)||inRect(w.x,w.y,airport,120*Sc)||inRect(w.x,w.y,dtBox,60*Sc))continue;
      const n0=roadPaths.length;
      if(tryRoad(a,w,rng,width,kind)&&tryRoad(w,b,rng,width,kind)){ok=true;break;}
      roadPaths.length=n0;
    }
    if(!ok){const pts=roadPaths.filter(r=>!r.grid&&!r.foreign).flatMap(r=>r.pts).sort((p,q)=>Math.hypot(p.x-b.x,p.y-b.y)-Math.hypot(q.x-b.x,q.y-b.y));for(const p of pts.slice(0,12))if(tryRoad(b,p,rng,width,kind))break;}
  }
  // The airport drive: from the end of a downtown street straight into the airport car park.
  if(airport.lotGate){
    // (v25.0) it leaves the street straight on and bends to meet the car park square, ending at the car park's edge
    const a=airport.lotEnd,g=airport.lotGate,dir=Math.sign(g.y-a.y)||1,Lt=airport.lot,b={x:g.x,y:dir>0?Lt.y:Lt.y+Lt.h},k=Math.abs(b.y-a.y)*.55;
    const pts=cubicPath(a,{x:a.x,y:a.y+dir*k},{x:b.x,y:b.y-dir*k},b,Math.max(6,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/40)));
    roadPaths.push({pts,width:84,kind:'local',name:UNIT.S.name+(airport.tier==='field'?' AIRFIELD ROAD':' AIRPORT DRIVE')});
  }
  if(S.metro)yield* buildMetroGrid(S,rng);
  // Side streets branch off the arterials into each district.
  const arterials=roadPaths.filter(r=>!r.grid&&!r.foreign);
  for(const d of DISTRICTS){yield 'side';for(let k=0,m=d.type==='industrial'?3:3+Math.floor(rng()*3);k<m;k++){
    let best=null,bd=Infinity;
    for(let t=0;t<40;t++){const r=arterials[Math.floor(rng()*arterials.length)];if(!r||r.pts.length<3)continue;const p=r.pts[1+Math.floor(rng()*(r.pts.length-2))];const dd=Math.hypot(p.x-d.x,p.y-d.y);if(dd<bd){bd=dd;best=p;}}
    if(!best||bd>1300*Sc)continue;
    const ang=rng()*Math.PI*2,L=(450+rng()*550)*Sc;
    tryRoad(best,{x:best.x+Math.cos(ang)*L,y:best.y+Math.sin(ang)*L},rng,70+rng()*16,'local',.08);
  }}
  yield* linkStreets(rng);
}

// ---- tying the streets together (v17.6) ----
// After the network is laid: a dead end that nearly meets another is joined to it; one that points
// at a street close ahead runs on into it; and the rest finish in a cul-de-sac, a ring of road
// round a little planted island with the houses round its outside (the parcels find it like any
// street).
function* linkStreets(rng){
  const cell=200,G=new Map(),addPts=(r)=>{for(const p of r.pts){const k=hkey(Math.floor(p.x/cell),Math.floor(p.y/cell));let a=G.get(k);if(!a)G.set(k,a=[]);a.push({p,r});}};
  for(const r of roadPaths)if(r&&r.pts&&r.pts.length>1)addPts(r);
  const near=(x,y,rad,fn)=>{for(let i=Math.floor((x-rad)/cell);i<=Math.floor((x+rad)/cell);i++)for(let j=Math.floor((y-rad)/cell);j<=Math.floor((y+rad)/cell);j++){const a=G.get(hkey(i,j));if(a)for(const o of a)if(fn(o)===true)return true;}return false;};
  const ends=[];
  for(const r of roadPaths){
    if(!r||r.foreign||(r.kind!=='local'&&!r.grid)||r.ring||r.pts.length<2)continue;
    for(const e of[0,1]){
      const P=r.pts,p=e?P[P.length-1]:P[0],q=e?P[P.length-2]:P[1],l=Math.hypot(p.x-q.x,p.y-q.y)||1;
      if(near(p.x,p.y,140,o=>o.r!==r&&Math.hypot(o.p.x-p.x,o.p.y-p.y)<o.r.width*.5+45))continue;   // it meets a street already
      ends.push({r,e,p,dx:(p.x-q.x)/l,dy:(p.y-q.y)/l,w:Math.min(r.width,90),done:false,cul:!!r.wantCul,grid:!!r.grid});
    }
  }
  const clear=(pts,skip)=>{   // nothing else in the way between the two ends
    for(let i=2;i<pts.length-2;i++){const p=pts[i];if(near(p.x,p.y,90,o=>!skip.includes(o.r)&&Math.hypot(o.p.x-p.x,o.p.y-p.y)<o.r.width*.5+42))return false;}
    return roadPathOK(pts,true);
  };
  const curve=(a,ta,b,tb)=>{const d=Math.hypot(b.x-a.x,b.y-a.y),k=d/3;return cubicPath(a,{x:a.x+ta.x*k,y:a.y+ta.y*k},{x:b.x+tb.x*k,y:b.y+tb.y*k},b,Math.max(4,Math.round(d/45)));};
  const add=(pts,w,extra)=>{const r={pts,width:w,kind:'local',...extra};roadPaths.push(r);addPts(r);return r;};
  let n=0;
  // 1. two dead ends that nearly meet, facing each other well enough: join them
  for(const e of ends){
    if(e.done||e.cul)continue;let best=null,bs=Infinity;
    for(const f of ends){
      if(f===e||f.done||f.cul||f.r===e.r)continue;const dx=f.p.x-e.p.x,dy=f.p.y-e.p.y,d=Math.hypot(dx,dy);if(d>1100||d<20)continue;
      const ca=(e.dx*dx+e.dy*dy)/d,cb=-(f.dx*dx+f.dy*dy)/d;if(ca<.15||cb<.15)continue;   // each heads (roughly) toward the other
      const sc=d*(2.2-ca-cb);if(sc<bs){bs=sc;best=f;}
    }
    if(best){const pts=curve(e.p,{x:e.dx,y:e.dy},best.p,{x:best.dx,y:best.dy});if(clear(pts,[e.r,best.r])){add(pts,Math.min(e.w,best.w));e.done=best.done=true;}}
    if(++n%60===0)yield 'link';
  }
  // 2. a dead end with a street close ahead: run on into it
  for(const e of ends){
    if(e.done||e.cul)continue;let best=null,bd=Infinity;
    const reach=e.grid?1500:900;
    near(e.p.x,e.p.y,reach,o=>{if(o.r===e.r||o.r.ring)return;const dx=o.p.x-e.p.x,dy=o.p.y-e.p.y,d=Math.hypot(dx,dy);if(d<60||d>reach)return;const ca=(e.dx*dx+e.dy*dy)/d;if(ca<.6)return;const sc=d/ca;if(sc<bd){bd=sc;best=o;}});
    if(best){const dx=best.p.x-e.p.x,dy=best.p.y-e.p.y,d=Math.hypot(dx,dy),pts=curve(e.p,{x:e.dx,y:e.dy},best.p,{x:-dx/d,y:-dy/d});if(clear(pts,[e.r,best.r])){add(pts,e.w);e.done=true;}}
    if(++n%60===0)yield 'link';
  }
  // 3. the rest: a cul-de-sac. A ring of road round a planted island, the street meeting its rim
  for(const e of ends){
    if(e.done||e.grid)continue;   // (downtown's grid doesn't end in a cul-de-sac)
    // where there's no room at the very end (the edge of town, a park), the street is cut back a little
    // (and at the edge of town it's cut back to where the houses are, not left out in the fields)
    const P=e.r.pts,S=UNIT.S,maxBack=Math.max(8,Math.floor(P.length*.45));
    for(let back=0;back<=maxBack&&!e.done&&P.length-back>=4;back+=2){
      const i=e.e?P.length-1-back:back,p=P[i],q=P[e.e?i-1:i+1],l=Math.hypot(p.x-q.x,p.y-q.y)||1,dx=(p.x-q.x)/l,dy=(p.y-q.y)/l;
      for(const R of[120,96]){
        const c={x:p.x+dx*R,y:p.y+dy*R},a0=Math.atan2(-dy,-dx),pts=[];
        for(let k=0;k<=24;k++){const a=a0+k/24*Math.PI*2;pts.push({x:c.x+Math.cos(a)*R,y:c.y+Math.sin(a)*R});}
        if(S&&S.box&&townInset(S,c.x,c.y)<250)continue;
        if(!roadPathOK(pts,true)||near(c.x,c.y,R+90,o=>o.r!==e.r&&Math.hypot(o.p.x-c.x,o.p.y-c.y)<R+o.r.width*.5+50))continue;
        if(back){if(e.e)P.length=P.length-back;else P.splice(0,back);}
        add(pts,e.w,{ring:true,cul:{x:c.x,y:c.y,r:R}});e.done=true;break;
      }
    }
    if(++n%60===0)yield 'link';
  }
}

// A metro's arterial grid: avenues every 240 m both ways, aligned to the world so they run
// straight on into the next cell of the metro (and join up there), kept out of the downtown grid,
// the airport, parks and yards and off the highways' line; then curving residential streets
// branch off them into every superblock, which the parcels fill.
const METRO_GRID=2400;   // UNIT.keep: superblocks a metro cell keeps open for shopping centres (no side streets, no houses)
function* buildMetroGrid(S,rng){
  const B=UNIT.box,M=metroAt(Math.floor((S.i+1)/METRO_B),Math.floor((S.j+1)/METRO_B)),Sc=CITY_SCALE;
  const lim={x:B.x+(inMetro(M,S.i-1,S.j)?0:500),y:B.y+(inMetro(M,S.i,S.j-1)?0:500)};
  lim.w=B.x+B.w-(inMetro(M,S.i+1,S.j)?0:500)-lim.x;lim.h=B.y+B.h-(inMetro(M,S.i,S.j+1)?0:500)-lim.y;
  const hw=roadPaths.filter(r=>r.foreign);
  const bad=(x,y,tx,ty)=>!inRect(x,y,lim)||townInset(S,x,y)<-250||inRect(x,y,dtBox,70)||inRect(x,y,airport,160)||(!!UNIT.stations&&UNIT.stations.some(st=>inRect(x,y,stationRect(st,60))))||inRect(x,y,yard,40)||inRect(x,y,civic,40)||parks.some(p=>inRect(x,y,p,40))||
    forSamplesNear(x,y,150,o=>{const R=roadPaths[o.ri];return !!R&&R.foreign&&Math.abs(o.tx*tx+o.ty*ty)>.7&&Math.hypot(o.x-x,o.y-y)<R.width*.5+90;});
  const G=METRO_GRID,made=[];
  // three superblocks kept open (no side streets into them) for shopping centres
  const blocks=[];
  for(let kx=Math.ceil(lim.x/G);(kx+1)*G<=lim.x+lim.w;kx++)for(let ky=Math.ceil(lim.y/G);(ky+1)*G<=lim.y+lim.h;ky++){
    const R={x:kx*G+150,y:ky*G+150,w:G-300,h:G-300};
    if(townInset(S,R.x+R.w/2,R.y+R.h/2)<1500||rectsOverlap(R,dtBox,200)||rectsOverlap(R,airport,200)||rectsOverlap(R,yard,100)||rectsOverlap(R,civic,100)||parks.some(p=>rectsOverlap(R,p,100)))continue;
    blocks.push({R,k:rng()});
  }
  blocks.sort((a,b)=>a.k-b.k);UNIT.keep=blocks.slice(0,3).map(b=>b.R);rng();
  for(const vert of[true,false]){
    const a0=vert?lim.x:lim.y,a1=a0+(vert?lim.w:lim.h),b0=vert?lim.y:lim.x,b1=b0+(vert?lim.h:lim.w);
    for(let k=Math.ceil(a0/G);k*G<=a1;k++){
      const major=k%3===0,w=major?112:94,ph=hash3(k,vert?1:2,SEED_NUM%9973)*6;let run=[];
      const flush=()=>{if(run.length>=6){const r={pts:run,width:w,kind:major?'boulevard':'avenue'};roadPaths.push(r);made.push(r);}run=[];};
      for(let b=Math.ceil(b0/60)*60;b<=b1;b+=60){
        const o=14*Math.sin(b/1300+ph),x=vert?k*G+o:b,y=vert?b:k*G+o;
        if(bad(x,y,vert?0:1,vert?1:0))flush();else run.push({x,y});
      }
      flush();
      yield 'metro grid';
    }
  }
  // the streets inside each superblock (v17.6): a pattern per block, from how far into town it is
  // and a roll of the dice. A grid of ~80 m blocks toward the middle; a ladder of parallel
  // through-streets; a spine with cul-de-sacs off it; or a crescent looping in off one avenue with
  // a cul-de-sac from the other. Pieces that would cross something they mustn't are cut there (the
  // link pass then ties the loose ends off).
  const ok=p=>roadPathOK([p],true)&&!bad(p.x,p.y,0,0);
  const street=(pts,w,extra={})=>{let run=[];const flush=()=>{if(run.length>=5)roadPaths.push({pts:run,width:w,kind:'local',...extra});run=[];};for(const p of pts){if(ok(p))run.push(p);else flush();}flush();};
  const line=(ax,ay,bx,by,ph,amp)=>{const d=Math.hypot(bx-ax,by-ay),n=Math.max(4,Math.round(d/45)),nx=-(by-ay)/d,ny=(bx-ax)/d,pts=[];for(let i=0;i<=n;i++){const t=i/n,o=amp*Math.sin(t*Math.PI)*Math.sin(ph+t*2.1);pts.push({x:ax+(bx-ax)*t+nx*o,y:ay+(by-ay)*t+ny*o});}return pts;};
  let nb=0;
  for(let kx=Math.floor(lim.x/G);kx*G<lim.x+lim.w;kx++)for(let ky=Math.floor(lim.y/G);ky*G<lim.y+lim.h;ky++){
    const X0=kx*G,Y0=ky*G,cx=X0+G/2,cy=Y0+G/2;
    if(!inRect(cx,cy,lim)||UNIT.keep.some(R=>inRect(cx,cy,R)))continue;
    const ins=townInset(S,cx,cy),h=hash3(kx,ky,SEED_NUM%7919),h2=hash3(ky,kx+5,SEED_NUM%6007),flip=h2<.5,w=66+Math.floor(h2*12),ph=h*6.28;
    // in the block's frame: u along the block, v across (flip swaps the two)
    const P=(u,v)=>flip?{u:v,v:u}:{u,v},L=(u0,v0,u1,v1,amp)=>{const a=P(u0,v0),b=P(u1,v1);return line(X0+a.u,Y0+a.v,X0+b.u,Y0+b.v,ph+u0*.01,amp);};
    const kind=ins>4500?(h<.55?'grid':h<.9?'ladder':'spine'):(h<.35?'crescent':h<.65?'spine':h<.9?'ladder':'grid');
    if(kind==='grid'){for(const f of[1/3,2/3])street(L(G*f,0,G*f,G,6),w);street(L(0,G/2,G,G/2,6),w);}
    else if(kind==='ladder'){for(const f of[.25,.5,.75])street(L(G*f,0,G*f,G,9),w);}
    else if(kind==='spine'){street(L(G/2,0,G/2,G,8),w);for(const f of[.27,.73])for(const sd of[-1,1]){if(hash3(kx*7+ky,Math.round(f*100),sd+3)<.2)continue;street(L(G/2,G*f,G/2+sd*G*.27,G*f,4),w-4,{wantCul:true});}}
    else{   // a crescent: in off one avenue, round, and back out onto it; a cul-de-sac in from the other
      const pts=[],a=.24*G,b=.76*G,leg=.3*G,R=(b-a)/2;
      for(let v=0;v<leg;v+=45)pts.push(P(a,v));
      for(let k=0;k<=12;k++){const t=Math.PI-k/12*Math.PI;pts.push(P(G/2+Math.cos(t)*R,leg+Math.sin(t)*R));}
      for(let v=leg-45;v>=0;v-=45)pts.push(P(b,v));pts.push(P(b,0));
      street(pts.map(q=>({x:X0+q.u,y:Y0+q.v})),w);
      street(L(G/2,G,G/2,G*.8,3),w-4,{wantCul:true});
    }
    if(++nb%6===0)yield 'metro streets';
  }
}
// Road samples live in a spatial hash. They drive building/tree clearance,
// junction detection for traffic, and intersection-aware sidewalks.
const SAMPLE_STEP=12,HASH=48;
function sampleRoad(r,s){
  s=clamp(s,0,r.len);const c=r.cum;let lo=0,hi=c.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m;}
  const a=r.pts[lo],b=r.pts[hi],seg=c[hi]-c[lo]||1,t=(s-c[lo])/seg;
  return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,tx:(b.x-a.x)/seg,ty:(b.y-a.y)/seg};
}
function forSamplesNear(x,y,rad,fn){
  const c0=Math.floor((x-rad)/HASH),c1=Math.floor((x+rad)/HASH),r0=Math.floor((y-rad)/HASH),r1=Math.floor((y+rad)/HASH);
  for(let cx=c0;cx<=c1;cx++)for(let cy=r0;cy<=r1;cy++){const a=roadHash.get(hkey(cx,cy));if(a)for(const s of a)if(fn(s)===true)return true;}
  return false;
}
function measureRoad(r,ri){
  r.index=ri;r.half=r.width*.5;r.cum=[0];r.junctions=[];r.tapers=null;
  for(let i=1;i<r.pts.length;i++)r.cum.push(r.cum[i-1]+Math.hypot(r.pts[i].x-r.pts[i-1].x,r.pts[i].y-r.pts[i-1].y));
  r.len=r.cum[r.cum.length-1];
}
function hashRoad(r,ri){
  if(r.raised&&!r.foot)return;   // (v25.4: only a ramp's foot is among the streets)
  const rural=r.kind==='highway'||r.kind==='country'||r.ist||r.ramp;let verge=false;
  for(let s=0;s<=r.len;s+=SAMPLE_STEP){
    if(r.raised&&(r.on?s>r.foot:s<r.len-r.foot))continue;
    const p=sampleRoad(r,s),smp={ri,s,x:p.x,y:p.y,tx:p.tx,ty:p.ty,half:r.half};
    if(rural&&(s%96<SAMPLE_STEP||s===0))verge=settlementsNear({x:p.x,y:p.y,w:0,h:0}).length===0;
    if(rural&&verge)smp.verge=true;
    const k=hkey(Math.floor(p.x/HASH),Math.floor(p.y/HASH));let a=roadHash.get(k);if(!a)roadHash.set(k,a=[]);a.push(smp);
  }
}
// samples only (no junctions): enough for clearance checks
function indexRoads(){roadHash.clear();roadPaths.forEach((r,ri)=>{measureRoad(r,ri);hashRoad(r,ri);});}
function prepareRoads(){runGen(prepareRoadsG());}
// roads that cross without meeting: an interstate's carriageways meet only their own ramps and their own
// carriageway on into the next stretch
const gradeSep=(a,b)=>(a.ist&&!b.ist&&!b.ramp)||(b.ist&&!a.ist&&!a.ramp)||(a.ist&&b.ist&&(a.side!==b.side||a.dir!==b.dir));
function* prepareRoadsG(){
  roadHash.clear();   // indexRoads, a road at a time
  for(let ri=0;ri<roadPaths.length;ri++){if(sliceDue())yield 'index';measureRoad(roadPaths[ri],ri);hashRoad(roadPaths[ri],ri);}
  for(const list of roadHash.values()){
    if(sliceDue())yield 'prepare';
    for(const a of list){
    forSamplesNear(a.x,a.y,11,o=>{
      if(o.ri===a.ri||Math.hypot(o.x-a.x,o.y-a.y)>=11)return;
      const r=roadPaths[a.ri],ro=roadPaths[o.ri];
      if(gradeSep(r,ro))return;   // an interstate meets only its ramps and its own carriageway on
      if(!r.junctions.some(j=>j.to===o.ri&&Math.abs(j.s-a.s)<120))r.junctions.push({s:a.s,to:o.ri,ts:o.s,end:false,gap:0});
    });
    }
  }
  for(const r of roadPaths)for(const endS of [0,r.len]){
    const p=sampleRoad(r,endS);let best=null,bd=95;
    forSamplesNear(p.x,p.y,95,o=>{if(o.ri===r.index)return;const ro=roadPaths[o.ri];if(gradeSep(r,ro))return;const d=Math.hypot(o.x-p.x,o.y-p.y);if(d<bd){bd=d;best=o;}});
    if(best){r.junctions=r.junctions.filter(j=>!(j.to===best.ri&&Math.abs(j.s-endS)<120));r.junctions.push({s:endS,to:best.ri,ts:best.s,end:true,gap:bd});}
  }
  for(const r of roadPaths)r.junctions.sort((a,b)=>a.s-b.s);
  computeTapers();
  totalRoadLen=roadPaths.reduce((a,r)=>a+(r.foreign?0:r.len),0);
}
// Where a wider road runs straight on into a narrower one, the wider one narrows over the
// last stretch (lanes merge) instead of stopping square against the narrow road.
// endJoin: the far road's end that this end meets head-on, with both directions into/out of the join.
function endJoin(r,j){
  const o=roadPaths[j.to];if(!o||!j.end)return null;
  const oe=j.ts<30?0:j.ts>o.len-30?1:-1;if(oe<0)return null;
  const re=j.s<1?0:1,p=sampleRoad(r,re?r.len:0),q=sampleRoad(o,oe?o.len:0);
  const ix=re?p.tx:-p.tx,iy=re?p.ty:-p.ty,ox=oe?-q.tx:q.tx,oy=oe?-q.ty:q.ty;
  return{o,re,oe,p,q,ix,iy,ox,oy,dot:ix*ox+iy*oy};
}
function computeTapers(){
  for(const r of roadPaths){
    for(const j of r.junctions){
      const J=endJoin(r,j);if(!J||J.dot<.85)continue;
      const dh=r.half-J.o.half;if(dh<2)continue;
      const len=Math.min(clamp(dh*7,50,160),r.len*.4);
      (r.tapers||(r.tapers=[])).push({end:J.re,len,h:J.o.half});
    }
  }
}
// Half-width of a road's asphalt at distance s along it (narrower inside a taper).
function halfAt(r,s){
  let h=r.half;if(!r.tapers)return h;
  for(const tp of r.tapers){const d=tp.end?r.len-s:s;if(d>=tp.len)continue;const t=Math.max(d,0)/tp.len,k=t*t*(3-2*t);h=Math.min(h,tp.h+(r.half-tp.h)*k);}
  return h;
}
// Keep only the largest connected network so every road can be reached by car.
// Roads that belong to other units (highways) always stay.
function pruneDisconnected(){
  const comp=new Array(roadPaths.length).fill(-1);let best=-1,bestLen=-1;
  for(let i=0;i<roadPaths.length;i++){
    if(comp[i]>=0)continue;let len=0;const stack=[i];comp[i]=i;
    while(stack.length){const r=roadPaths[stack.pop()];len+=r.len;for(const j of r.junctions)if(comp[j.to]<0){comp[j.to]=i;stack.push(j.to);}}
    if(len>bestLen){bestLen=len;best=i;}
  }
  if(comp.every(c=>c===best))return false;
  const keep=roadPaths.filter((r,i)=>comp[i]===best||r.foreign);roadPaths.length=0;roadPaths.push(...keep);
  prepareRoads();return true;
}
function rectClearOfRoads(x,y,w,h,margin){
  if(raisedOver(x,y,w,h,margin))return false;
  return !forSamplesNear(x+w/2,y+h/2,Math.hypot(w,h)/2+70+margin,s=>{
    const dx=Math.max(x-s.x,0,s.x-(x+w)),dy=Math.max(y-s.y,0,s.y-(y+h));
    return dx*dx+dy*dy<(s.half+margin)**2;
  });
}
function onOtherRoad(x,y,ri,pad,tx=0,ty=0){
  return forSamplesNear(x,y,70+pad,s=>{
    if(s.ri===ri)return;
    if((tx||ty)&&Math.abs(s.tx*tx+s.ty*ty)>.85)return;
    const dx=s.x-x,dy=s.y-y;return dx*dx+dy*dy<(s.half+pad)**2;
  });
}
function nearestRoadSample(x,y,rad=500,ri=-1,ok=null){
  let best=null,bd=Infinity;
  forSamplesNear(x,y,rad,s=>{if(ri>=0&&s.ri!==ri)return;const d=(s.x-x)**2+(s.y-y)**2;if(d<bd&&(!ok||ok(roadPaths[s.ri]))){bd=d;best=s;}});
  return best;
}
// Is (x,y) on another road's asphalt? The true lateral/along distance to the nearest centreline sample (no angle
// exemptions, so shallow merges are caught); with `collinear`, a coincident continuation of the same carriageway
// (markings that line up) is not a hit. For many points close together: asphaltCands gathers the other roads'
// samples around them once (rad must reach 90 past every point), and onAsphaltIn tests a point against them,
// keeping to the hash cells a 90-unit search round the point would have scanned.
const ASPH_C=[];
function asphaltCands(x,y,rad,ri){ASPH_C.length=0;const me=roadPaths[ri];forSamplesNear(x,y,rad,o=>{if(o.ri!==ri&&!(me&&me.apart&&me.apart.some(q=>q.under&&q.o===roadPaths[o.ri]&&Math.hypot(q.x-o.x,q.y-o.y)<q.R)))ASPH_C.push(o);});return ASPH_C;}
function onAsphaltIn(C,x,y,tx=0,ty=0,collinear=false){
  const c0=Math.floor((x-90)/HASH),c1=Math.floor((x+90)/HASH),r0=Math.floor((y-90)/HASH),r1=Math.floor((y+90)/HASH);
  for(let i=0;i<C.length;i++){
    const o=C[i],gx=Math.floor(o.x/HASH),gy=Math.floor(o.y/HASH);if(gx<c0||gx>c1||gy<r0||gy>r1)continue;
    const dx=x-o.x,dy=y-o.y,lat=Math.abs(-o.ty*dx+o.tx*dy),along=Math.abs(o.tx*dx+o.ty*dy);
    if(along>SAMPLE_STEP*.55)continue;
    const R=roadPaths[o.ri],oh=R&&R.tapers?halfAt(R,o.s):o.half;if(lat>=oh-.5)continue;
    if(collinear&&Math.abs(o.tx*tx+o.ty*ty)>.97&&lat<4)continue;
    return true;
  }
  return false;
}
// Road pieces are cut into ~10-unit slices. For each side we keep how much sidewalk fits
// before running into another road's asphalt (0, 5, 10, 15 or the full 22), then merge equal
// neighbours into runs. Markings get their own runs. drawRoads renders the runs.
const SLICE=10,WALK_STEPS=[5,10,15,22];
// Two-lane major roads get passing zones in the double yellow, US style: each direction may pass
// unless a bend, a crest or a junction is within sight ahead (or the stretch is simply marked
// no-passing), so a zone can open for both directions or for one only. r.pass = {p,m}: the
// stretches where traffic heading +s (p, line on the +n side) or -s (m, the other line) may pass.
export const PASS_TUNE={step:20,sight:1100,bend:.32,bendWin:240,crest:2.2,crestWin:220,junction:650,after:200,minZone:420,minGap:160};
function passZones(r){
  const T=PASS_TUNE,N=Math.floor(r.len/T.step)+1;if(r.len<T.minZone*2)return null;
  const P=[],ang=[],z=[];
  for(let i=0;i<N;i++){const q=sampleRoad(r,Math.min(r.len,i*T.step));P.push(q);ang.push(Math.atan2(q.ty,q.tx));z.push(terrainHeight(q.x,q.y));}
  // hazard[i]: something there you can't see past (bends, crests) or that traffic turns at (junctions)
  const hz=new Uint8Array(N),bw=Math.round(T.bendWin/2/T.step),cw=Math.round(T.crestWin/T.step);
  for(let i=0;i<N;i++){
    const a=ang[Math.max(0,i-bw)],b=ang[Math.min(N-1,i+bw)];let d=b-a;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;
    if(Math.abs(d)>T.bend)hz[i]=1;
    if(i>=cw&&i<N-cw&&z[i-cw]+z[i+cw]-2*z[i]<-T.crest)hz[i]=1;
  }
  // through towns the centre line stays solid (and the highways are four lanes there)
  const town=new Uint8Array(N);for(let i=0;i<N;i++)town[i]=settlementsNear({x:P[i].x,y:P[i].y,w:0,h:0},200).length?1:0;
  const blocks=[];   // junctions and road ends: no passing on the approach and just after
  for(const j of r.junctions)blocks.push(j.s);blocks.push(0,r.len);
  // some stretches are marked no-passing anyway, for both directions (driveways, a school) or
  // for one (a climbing lane's other side, a blind entrance on one side)
  const rq=rngFactory(seedOf(Math.round(r.pts[0].x*7+r.pts[0].y*13+r.len),0x9a55)),PB=1300;
  const policy=[];for(let s=0;s<r.len;s+=PB){const u=rq();policy.push(u<.15?3:u<.27?1:u<.39?2:0);}   // bit 1: +s side closed, bit 2: -s side
  const zones=dir=>{
    const ok=new Uint8Array(N),ahead=Math.round(T.sight/T.step);
    for(let i=0;i<N;i++){
      let clear=!(policy[Math.floor(i*T.step/PB)]&(dir>0?1:2));
      for(let k=1;clear&&k<=ahead;k++){const q=i+dir*k;if(q<0||q>=N)break;if(hz[q])clear=false;}
      if(hz[i]||town[i])clear=false;
      const s=i*T.step;
      for(const b of blocks){const d=(b-s)*dir;if(d>-T.after&&d<T.junction){clear=false;break;}}
      ok[i]=clear?1:0;
    }
    // runs, then drop zones too short to use and fill gaps too short to matter
    let runs=[];for(let i=0;i<N;){if(!ok[i]){i++;continue;}let k=i;while(k+1<N&&ok[k+1])k++;runs.push([i*T.step,Math.min(r.len,k*T.step)]);i=k+1;}
    runs=runs.filter(q=>q[1]-q[0]>=T.minZone);
    const out=[];for(const q of runs){const l=out[out.length-1];if(l&&q[0]-l[1]<T.minGap)l[1]=q[1];else out.push(q.slice());}
    return out.map(q=>[Math.round(q[0]),Math.round(q[1])]);
  };
  const p=zones(1),m=zones(-1);
  return p.length||m.length?{p,m}:null;
}
// (v25.4) a raised road's pieces: 6 m long, without pavements. `open`: the sides (0 left, 1 right of the way it goes) where a
// ramp runs beside it on one level, so no parapet stands there and no edge line is drawn; `piers`: the columns by it.
function raisedPieces(r){
  const n=r.pts.length-1,ks=[];for(let k=0;k<n;k+=3)ks.push(k);if(n-ks[ks.length-1]<2)ks.pop();ks.push(n);
  const nr=k=>{const a=r.pts[k?k-1:r.loop?n-1:0],b=r.pts[k<n?k+1:r.loop?1:n],l=Math.hypot(b.x-a.x,b.y-a.y)||1;return{x:-(b.y-a.y)/l,y:(b.x-a.x)/l};};
  for(let i=0;i+1<ks.length;i++){
    const k0=ks[i],k1=ks[i+1],a=r.pts[k0],b=r.pts[k1],na=nr(k0),nb=nr(k1),km=(k0+k1)>>1,m=r.pts[km],q=nr(km),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    const open=[-1,1].map(sd=>raisedHits(m.x+q.x*sd*(r.half+7),m.y+q.y*sd*(r.half+7)).some(h=>h.r!==r&&Math.abs(h.z-r.z[km])<12&&h.r!==r.twin)),on=raisedHits(m.x,m.y).some(h=>h.r!==r&&!r.loop&&Math.abs(h.z-r.z[km])<3);
    const tw=r.twin&&raisedHits(m.x-q.x*(r.half+18),m.y-q.y*(r.half+18)).find(h=>h.r===r.twin&&Math.abs(h.z-r.z[km])<5),beside=!tw?0:Math.abs(tw.z-r.z[km])<.2?1:2;   // the other carriageway on its level: one barrier between them (2: with a small step in it)
    const g=[a,b].map((p,e)=>{const v=e?nb:na;return[-1,0,1].map(l=>terrainHeight(p.x+v.x*l*(r.half+EXP.wall),p.y+v.y*l*(r.half+EXP.wall)));});
    roadPieces.push({road:r,a:{x:a.x,y:a.y},b:{x:b.x,y:b.y},mx,my,s0:r.cum[k0],s1:r.cum[k1],h0:r.half,h1:r.half,na,nb,side:[[],[]],walk:[false,false],major:true,verge:false,markRuns:[{t0:0,t1:1,w:1}],mark:true,dash:false,wear:false,
      raised:{za:r.z[k0],zb:r.z[k1],g,open,on,beside,solid:[r.z[k0]-g[0][1]<EXP.clear,r.z[k1]-g[1][1]<EXP.clear],piers:(r.piers||[]).filter(p=>!p.taken&&Math.hypot(p.x-mx,p.y-my)<260&&(p.taken=true))}});
  }
}
function* buildRoadPieces(){
  for(const r of roadPaths){
    if(r.foreign)continue;
    if(r.raised){raisedPieces(r);if(sliceDue())yield 'pieces';continue;}
    r.pass=r.kind==='highway'||(r.kind!=='local'&&r.width<=100)?passZones(r):null;
    let idx=0;const rural=r.kind==='highway'||r.kind==='country'||r.ist||r.ramp;
    for(let i=0;i<r.pts.length-1;i++){
      const A=r.pts[i],B=r.pts[i+1],dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy);if(len<2)continue;
      // piece ends at a bend are mitred (normal halfway between the two segments, stretched so
      // offsets land on the offset lines): neighbouring pieces then share an edge and leave no crack
      const segN=k=>{const P=r.pts[k],Q=r.pts[k+1];if(!P||!Q)return null;const l=Math.hypot(Q.x-P.x,Q.y-P.y);return l<2?null:{x:-(Q.y-P.y)/l,y:(Q.x-P.x)/l};};
      const miter=(m,n)=>{if(!m)return n;let x=m.x+n.x,y=m.y+n.y;const l=Math.hypot(x,y);if(l<1e-6)return n;x/=l;y/=l;const k=1/Math.max(.5,x*n.x+y*n.y);return{x:x*k,y:y*k};};
      const sa=r.cum[i],inTaper=r.tapers&&r.tapers.some(tp=>tp.end?sa+len>r.len-tp.len:sa<tp.len);
      const n=Math.max(1,Math.ceil(len/(inTaper?20:70))),tx=dx/len,ty=dy/len,nx=-ty,ny=tx,nc={x:nx,y:ny},nIn=miter(segN(i-1),nc),nOut=miter(segN(i+1),nc);
      for(let j=0;j<n;j++){
        const a={x:A.x+dx*j/n,y:A.y+dy*j/n},b={x:A.x+dx*(j+1)/n,y:A.y+dy*(j+1)/n},mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
        const plen=len/n,m=Math.max(1,Math.round(plen/SLICE));
        const walks=[[],[]],marks=[];
        // country roads and highways have verges, not pavements, except where they pass through a town
        const kerbed=!rural||settlementsNear({x:mx,y:my,w:0,h:0}).length>0;
        for(let k=0;k<m;k++){
          const t=(k+.5)/m,px=a.x+(b.x-a.x)*t,py=a.y+(b.y-a.y)*t,hk=halfAt(r,sa+len*(j+t)/n);
          // other roads' samples around this slice, gathered once for all its tests below
          const C=asphaltCands(px,py,90+hk+22,r.index);
          for(let si=0;si<2;si++){
            const sd=si?1:-1;let w=0;
            if(kerbed){
              for(const W of WALK_STEPS){const lat=hk+Math.min(W,21);if(onAsphaltIn(C,px+nx*sd*lat,py+ny*sd*lat))break;w=W;}
              if(w&&onAsphaltIn(C,px+nx*sd*(hk-3),py+ny*sd*(hk-3)))w=0;   // our kerb line would sit on their road
            }
            walks[si].push(w);
          }
          marks.push(onRamp(r,sa+len*(j+t)/n)||!onAsphaltIn(C,px,py,tx,ty,true));
        }
        const runs=arr=>{const out=[];let st=0;for(let k=1;k<=arr.length;k++)if(k===arr.length||arr[k]!==arr[st]){if(arr[st])out.push({t0:st/m,t1:k/m,w:arr[st]===true?1:arr[st]});st=k;}return out;};
        const side=walks.map(runs),markRuns=runs(marks);
        const s0=sa+len*j/n,s1=sa+len*(j+1)/n;
        roadPieces.push({road:r,a,b,mx,my,s0,s1,h0:halfAt(r,s0),h1:halfAt(r,s1),na:j===0?nIn:nc,nb:j===n-1?nOut:nc,side,walk:side.map(x=>x.length>0),major:r.kind!=='local',verge:!kerbed,markRuns,mark:markRuns.length>0,dash:idx%2===0,wear:idx%11===4&&r.width>88});
        idx++;
      }
      if(sliceDue())yield 'pieces';
    }
  }
  yield* buildJointsG();
}
// Two roads that meet end to end leave square ends, a wedge at a bend and a gap where they
// don't quite touch. A joint fills it: an asphalt patch, a rounded outer kerb with its
// pavement and a mitred pavement corner on the inside. Drawn by the client; no physics.
function onAsphaltExcept(x,y,a,b){
  return forSamplesNear(x,y,90,o=>{
    if(o.ri===a||o.ri===b)return;
    const dx=x-o.x,dy=y-o.y,lat=Math.abs(-o.ty*dx+o.tx*dy),along=Math.abs(o.tx*dx+o.ty*dy);
    const R=roadPaths[o.ri],oh=R&&R.tapers?halfAt(R,o.s):o.half;
    return along<=SAMPLE_STEP*.55&&lat<oh-.5;
  });
}
function hull(P){
  const p=P.slice().sort((a,b)=>a.x-b.x||a.y-b.y),cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x),lo=[],up=[];
  for(const q of p){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q);}
  for(let i=p.length-1;i>=0;i--){const q=p[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q);}
  return lo.slice(0,-1).concat(up.slice(0,-1));
}
// Time slicing for unit generation: stepUnit notes when a step starts, and the long loops yield
// once SLICE_MS has gone (only pausing: nothing is computed differently, so a unit is the same
// however it's sliced). A plain call of a sliced builder runs it straight through (runGen).
let sliceT0=0;const SLICE_MS=4;
const sliceDue=()=>now()-sliceT0>SLICE_MS;
function runGen(g){let r;do r=g.next();while(!r.done);return r.value;}
function* buildJointsG(){
  const ends=new Map();
  for(const pc of roadPieces){if(pc.joint)continue;const r=pc.road;let e=ends.get(r);if(!e)ends.set(r,e=[null,null]);if(pc.s0<.01)e[0]=pc;if(pc.s1>r.len-.01)e[1]=pc;}
  const kerbed=(r,end,p)=>{const pc=ends.get(r)?.[end];if(pc)return !pc.verge;return !(r.kind==='highway'||r.kind==='country'||r.ist||r.ramp)||settlementsNear({x:p.x,y:p.y,w:0,h:0}).length>0;};
  const walkAt=(r,end,si,p)=>{const pc=ends.get(r)?.[end];if(!pc)return kerbed(r,end,p)?22:0;const run=pc.side[si].find(q=>end?q.t1>.999:q.t0<.001);return run?run.w:0;};
  const done=new Set(),P2=(x,y)=>({x:Math.round(x*10)/10,y:Math.round(y*10)/10});
  for(const r of roadPaths){
    if(r.foreign)continue;
    if(sliceDue())yield 'joints';
    for(const j of r.junctions){
      if(r.raised||roadPaths[j.to]?.raised)continue;
      const J=endJoin(r,j);if(!J||J.dot<-.2)continue;
      const o=J.o,P=J.p,Q=J.q;if(Math.hypot(P.x-Q.x,P.y-Q.y)>40)continue;
      const k1=r.index+'.'+J.re,k2=o.index+'.'+J.oe,key=k1<k2?k1+'|'+k2:k2+'|'+k1;if(done.has(key))continue;done.add(key);
      const hA=halfAt(r,J.re?r.len:0),hB=halfAt(o,J.oe?o.len:0),C={x:(P.x+Q.x)/2,y:(P.y+Q.y)/2};
      const LA={x:-J.iy,y:J.ix},LB={x:-J.oy,y:J.ox},so=(J.ix*J.oy-J.iy*J.ox)>0?-1:1;   // so: the outer side, as a multiple of L
      const cA=sd=>({x:P.x+LA.x*hA*sd,y:P.y+LA.y*hA*sd}),cB=sd=>({x:Q.x+LB.x*hB*sd,y:Q.y+LB.y*hB*sd});
      const pts=[];for(const sd of[-1,1]){const a=cA(sd),b=cB(sd);pts.push(a,b,{x:a.x-J.ix*4,y:a.y-J.iy*4},{x:b.x+J.ox*4,y:b.y+J.oy*4});}
      const Ao=cA(so),Bo=cB(so),rA=Math.hypot(Ao.x-C.x,Ao.y-C.y),rB=Math.hypot(Bo.x-C.x,Bo.y-C.y),a0=Math.atan2(Ao.y-C.y,Ao.x-C.x);
      let da=Math.atan2(Bo.y-C.y,Bo.x-C.x)-a0;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
      const arc=[];
      if(Math.abs(da)>.02){const N=Math.max(2,Math.ceil(Math.abs(da)/(Math.PI/16)));for(let i=0;i<=N;i++){const t=i/N,an=a0+da*t,rad=rA+(rB-rA)*t;arc.push({t,an,rad,x:C.x+Math.cos(an)*rad,y:C.y+Math.sin(an)*rad});}}
      pts.push(...arc);
      const poly=hull(pts).map(q=>P2(q.x,q.y));
      // outer pavement: a ring behind the rounded kerb, as wide as each road's pavement on that side
      // (v21.25) not at a cul-de-sac's mouth: its ring runs on through it and the street meets the ring's
      // side, so there is no corner there to kerb (it drew a kerb out into the turning circle)
      const cul=!!(r.ring||o.ring);
      let ring=null;
      const siA=(so>0)===(J.re===1)?1:0,siB=(so>0)===(J.oe===0)?1:0,wA=walkAt(r,J.re,siA,P),wB=walkAt(o,J.oe,siB,Q);
      if(!cul&&arc.length&&(wA||wB)){
        const inn=[],out=[];let ok=true;
        for(const q of arc){const w=wA+(wB-wA)*q.t,ox=C.x+Math.cos(q.an)*(q.rad+w),oy=C.y+Math.sin(q.an)*(q.rad+w);if(onAsphaltExcept(ox,oy,r.index,o.index)){ok=false;break;}inn.push(P2(q.x,q.y));out.push(P2(ox,oy));}
        if(ok)ring={inn,out};
      }
      // inner corner: the two kerb lines cross; pave the corner behind that point
      let miter=null;
      if(!cul&&Math.abs(da)>.15&&(kerbed(r,J.re,P)||kerbed(o,J.oe,Q))){
        const NA={x:-so*LA.x,y:-so*LA.y},NB={x:-so*LB.x,y:-so*LB.y};
        const p1={x:P.x+NA.x*hA,y:P.y+NA.y*hA},p2={x:Q.x+NB.x*hB,y:Q.y+NB.y*hB},den=J.ix*J.oy-J.iy*J.ox;
        if(Math.abs(den)>1e-3){
          const t=((p2.x-p1.x)*J.oy-(p2.y-p1.y)*J.ox)/den,X={x:p1.x+J.ix*t,y:p1.y+J.iy*t};
          let mx=NA.x+NB.x,my=NA.y+NB.y;const ml=Math.hypot(mx,my)||1;mx/=ml;my/=ml;
          const w=21,mlen=w/Math.max(.35,mx*NA.x+my*NA.y);
          const q=[X,{x:X.x+NA.x*w,y:X.y+NA.y*w},{x:X.x+mx*mlen,y:X.y+my*mlen},{x:X.x+NB.x*w,y:X.y+NB.y*w}];
          if(Math.hypot(X.x-C.x,X.y-C.y)<3*Math.max(hA,hB)&&!q.slice(1).some(z=>onAsphaltExcept(z.x,z.y,r.index,o.index)))miter=q.map(z=>P2(z.x,z.y));
        }
      }
      roadPieces.push({joint:true,road:r,mx:C.x,my:C.y,C:P2(C.x,C.y),poly,ring,miter});
    }
  }
  // (v25.0) a street that meets nothing at its end is closed there: the kerb and the pavement run round it
  for(const r of roadPaths){
    if(r.foreign||r.ring||r.ist||r.ramp||r.kind==='highway'||r.kind==='country')continue;
    if(sliceDue())yield 'joints';
    for(const e of[0,1]){
      const p=sampleRoad(r,e?r.len:0),h=halfAt(r,e?r.len:0),ox=e?p.tx:-p.tx,oy=e?p.ty:-p.ty,nx=-oy,ny=ox;
      if(!inRect(p.x,p.y,UNIT.box,-150)||r.junctions.some(j=>Math.abs(j.s-(e?r.len:0))<60)||!kerbed(r,e,p))continue;   // (at the town's edge the next one may carry it on)
      if(airport.lot&&inRect(p.x,p.y,airport.lot,30))continue;   // the airport's drive runs into its car park
      let hit=false;for(const d of[-1,-.5,0,.5,1])for(const o of[4,21])if(onAsphaltExcept(p.x+ox*o+nx*d*h,p.y+oy*o+ny*d*h,r.index,r.index))hit=true;
      if(hit)continue;
      const wa=walkAt(r,e,1,p),wb=walkAt(r,e,0,p),L=e?wb:wa,R=e?wa:wb,W=22,A=(u,v)=>P2(p.x+nx*u+ox*v,p.y+ny*u+oy*v);
      const inn=[A(-h,0),A(h,0)],out=[A(-h,W),A(h,W)];if(L){inn.unshift(A(-h,0));out.unshift(A(-h-L,0));}if(R){inn.push(A(h,0));out.push(A(h+R,0));}
      if(L)out.splice(1,0,A(-h-L,W)),inn.splice(1,0,A(-h,0));if(R)out.splice(out.length-1,0,A(h+R,W)),inn.splice(inn.length-1,0,A(h,0));
      const C=A(0,-2);roadPieces.push({joint:true,cap:{x:ox,y:oy},road:r,mx:p.x,my:p.y,C,poly:[A(-h,-4),A(h,-4),A(h,0),A(-h,0)],ring:{inn,out},miter:null});
    }
  }
}
function randomRoadPoint(r=rand){
  let t=r()*totalRoadLen;
  for(const road of roadPaths){if(!road||road.foreign||road.raised)continue;if(t<road.len)return{r:road,s:t};t-=road.len;}
  for(const road of roadPaths)if(road&&!road.foreign)return{r:road,s:0};
  return null;
}

// ===========================================================================
// BUILDINGS, TREES, LAMPS
// ===========================================================================
function overlapsReserved(x,y,w,h){
  const hit=r=>x<r.x+r.w&&x+w>r.x&&y<r.y+r.h&&y+h>r.y;
  return hit(airport)||parks.some(hit)||hit(civic)||(!!UNIT.keep&&UNIT.keep.some(hit))||outsideTownEdge(x,y,w,h)||railBlocked(x,y,w,h);
}
function overlapsBuilding(x,y,w,h,pad=22){
  if(bgrid.size){
    const g0=Math.floor((x-pad)/BGRID),g1=Math.floor((x+w+pad)/BGRID),h0=Math.floor((y-pad)/BGRID),h1=Math.floor((y+h+pad)/BGRID);
    for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const a=bgrid.get(hkey(gx,gy));if(a)for(const b of a)if(x<b.x+b.w+pad&&x+w>b.x-pad&&y<b.y+b.h+pad&&y+h>b.y-pad)return true;}
    return false;
  }
  for(const b of buildings)if(x<b.x+b.w+pad&&x+w>b.x-pad&&y<b.y+b.h+pad&&y+h>b.y-pad)return true;
  return false;
}
// outside the unit being generated (a building must sit wholly inside its unit)
function xOutside(x,y,w,h){const B=UNIT.box;return x<B.x+20||y<B.y+20||x+w>B.x+B.w-20||y+h>B.y+B.h-20;}
function addBuilding(b){
  b.id=idBase(UNIT.num)*ID_SPAN+buildings.length;
  b.H=b.H||Math.max(42,b.levels*(b.kind==='tower'?38:29));
  b.g00=terrainHeight(b.x,b.y);b.g10=terrainHeight(b.x+b.w,b.y);b.g11=terrainHeight(b.x+b.w,b.y+b.h);b.g01=terrainHeight(b.x,b.y+b.h);
  b.base=Math.max(b.g00,b.g10,b.g11,b.g01);b.top=b.base+b.H;
  const hh=k=>hash3(b.id,k,99+SEED_NUM%997);
  b.litRatio=b.kind==='tower'?.55:(b.kind==='warehouse'?.15:.28+hh(11)*.35);
  b.fou=Math.floor(hh(1)*4)*16;b.fov=Math.floor(hh(2)*4)*16;
  b.shop=b.kind==='block'&&b.levels>=2&&b.w>60&&b.h>55&&hh(3)<.75;
  b.sign=['#b0453a','#2f6f8f','#d9a441','#3f7a52','#7b4f9a','#c96f3a','#1f2a36'][Math.floor(hh(4)*7)];
  b.awning=hh(5)<.5?['#a8473b','#2f5f6f','#3f6a46','#c49a3e','#5b4a7a'][Math.floor(hh(6)*5)]:null;
  b.cornice=shade(b.color,.82);b.roofCol=shade(b.color,.78);
  b.props=[];
  if(b.w>60&&b.h>55&&!b.barn){
    const n=1+Math.floor(hh(7)*3);
    for(let i=0;i<n;i++){const pw=8+hh(10+i)*10,ph=6+hh(20+i)*8;b.props.push({t:'ac',x:b.x+8+pw/2+hh(30+i)*(b.w-16-pw),y:b.y+8+ph/2+hh(40+i)*(b.h-16-ph),w:pw,h:ph,hz:5+hh(50+i)*4});}
    if(b.kind!=='warehouse'&&hh(8)<.5)b.props.push({t:'hut',x:b.x+b.w*.72,y:b.y+b.h*.3,w:14,h:12,col:shade(b.color,.9)});
    if(b.kind==='block'&&b.levels>=3&&hh(9)<.4)b.props.push({t:'tank',x:b.x+b.w*.3,y:b.y+b.h*.68,r:7});
  }
  buildings.push(b);gridBuilding(bgrid,b);   // always: the grid answers overlapsBuilding exactly as a scan of every building would, without the scan
}
function* buildCityG(S){
  const palettes=['#78858a','#8c9694','#9a8d7d','#6f8289','#a19a8c','#727c80','#8a887e','#67777a'];
  if(airport.w>0){   // the airport's own buildings, as its plan lays them out: terminal or club house, tower, hangars, sheds
    for(const q of UNIT.S.air.bld){const{x,y,w,h,front,pier,hall,...o}=q;addBuilding({...apR(x,y,w,h),...o,...(front!==undefined?{front:airport.flip?front^1:front}:{})});}
    if(airport.lot){const g=airport.lotGate,L=airport.lot,top=Math.abs(g.y-L.y)<Math.abs(g.y-L.y-L.h);addParking(L,rand,{occ:.5,airport:true,throat:{side:top?0:1,x:g.x,y:top?L.y:L.y+L.h,w:84}});}
  }
  yield 'ap';
  // Downtown blocks: buildings line all four sides of each block,
  // shoulder to shoulder at the back of the pavement, leaving a courtyard behind them
  // for car parks and decks. Towers take corner lots toward the middle of a city.
  const cx=dtBox.x+dtBox.w/2,cy=dtBox.y+dtBox.h/2,maxD=Math.hypot(dtBox.w,dtBox.h)/2;
  const city=S.kind==='city',town=S.kind==='town';
  // where the back of the pavement really is: the grid streets wave a little (see gridStreets)
  const rowY=(k,x)=>gridRowY(S,k,x),rowH=k=>gridRowWidth(S,k)/2,colX=(k,y)=>gridColX(S,k,y),colH=()=>GRID_COL_WIDTH/2;
  const ext=(f,a0,a1,hi)=>{let m=hi?-Infinity:Infinity;for(let i=0;i<=8;i++){const v=f(a0+(a1-a0)*i/8);m=hi?Math.max(m,v):Math.min(m,v);}return m;};
  const BACK=25;   // facade 2.5 m behind the kerb line's sidewalk edge (the sidewalk is 2.2 m)
  if(civic.w>0){   // City Hall at the back of its plaza, facing the fountain
    const hw=civic.w-180,hh=Math.min(civic.h*.27,260);
    addBuilding({x:civic.x+90,y:civic.y+30,w:hw,h:hh,color:'#cfc8b4',levels:3,H:150,roof:.5,kind:'block',hall:true,front:1});
  }
  const place=(R,o)=>{
    // trim the street face a little where a wavy street runs close, then give up
    for(let k=0;k<3;k++){
      if(!overlapsReserved(R.x,R.y,R.w,R.h)&&!overlapsBuilding(R.x,R.y,R.w,R.h,2)&&rectClearOfRoads(R.x,R.y,R.w,R.h,22)){addBuilding({...R,...o,front:o.face});return true;}
      const t=14;if(o.face===0){R.y+=t;R.h-=t;}else if(o.face===1)R.h-=t;else if(o.face===2){R.x+=t;R.w-=t;}else R.w-=t;
      if(R.w<60||R.h<60)return false;
    }
    return false;
  };
  for(let ix=0;ix<roadXs.length-1;ix++)for(let iy=0;iy<roadYs.length-1;iy++){
    if(sliceDue())yield 'city';
    const X0=roadXs[ix],X1=roadXs[ix+1],Y0=roadYs[iy],Y1=roadYs[iy+1];
    const nY=ext(x=>rowY(iy,x),X0+60,X1-60,true)+rowH(iy)+BACK,sY=ext(x=>rowY(iy+1,x),X0+60,X1-60,false)-rowH(iy+1)-BACK;
    const wX=ext(y=>colX(ix,y),Y0+60,Y1-60,true)+colH()+BACK,eX=ext(y=>colX(ix+1,y),Y0+60,Y1-60,false)-colH()-BACK;
    const I={x:wX,y:nY,w:eX-wX,h:sY-nY};
    if(overlapsReserved(I.x,I.y,I.w,I.h)&&rand()<.7)continue;
    const central=clamp(1-Math.hypot(I.x+I.w/2-cx,I.y+I.h/2-cy)/maxD,0,1);
    const depth=city?200+rand()*120*(.5+central):town?150+rand()*70:120+rand()*50;
    const levelsFor=()=>city?3+Math.floor(rand()*(3+9*central)):town?2+(rand()<.45?1:0):1+(rand()<.4?1:0);
    // now and then a drive-in parking deck on a street side
    if(city&&rand()<.1+.3*central)placeDeck(I,rand()<.5?0:1,iy,rowY,rowH,ext,BACK);
    // towers on corner lots
    if(city)for(const[qx,qy]of[[0,0],[1,0],[0,1],[1,1]]){
      if(rand()>.08+.5*central*central)continue;
      const tw=260+rand()*160,th=260+rand()*160,R={x:qx?I.x+I.w-tw:I.x,y:qy?I.y+I.h-th:I.y,w:tw,h:th};
      place(R,{color:pick(palettes),levels:10+Math.floor(rand()*(6+30*central*central)),roof:rand(),kind:'tower',face:qy?1:0});
    }
    // the four frontages: north and south run the full width, west and east fill between
    const sides=[
      {face:0,x0:I.x,x1:I.x+I.w,fixed:I.y,horiz:true},{face:1,x0:I.x,x1:I.x+I.w,fixed:I.y+I.h-depth,horiz:true},
      {face:2,x0:I.y+depth,x1:I.y+I.h-depth,fixed:I.x,horiz:false},{face:3,x0:I.y+depth,x1:I.y+I.h-depth,fixed:I.x+I.w-depth,horiz:false}];
    for(const sd of sides){
      let u=sd.x0;
      while(u<sd.x1-80){
        let f=city?170+rand()*230:town?110+rand()*130:100+rand()*80;
        if(sd.x1-u-f<110)f=sd.x1-u;                       // no slivers at the end of a row
        if(rand()<(city?.08:.18)){u+=city&&rand()<.5?Math.max(f,400):f;continue;}   // an alley, a car park or deck, a gap
        let R;
        if(sd.face===0){const y=ext(x=>rowY(iy,x),u,u+f,true)+rowH(iy)+BACK;R={x:u,y,w:f-3,h:depth};}
        else if(sd.face===1){const y=ext(x=>rowY(iy+1,x),u,u+f,false)-rowH(iy+1)-BACK;R={x:u,y:y-depth,w:f-3,h:depth};}
        else if(sd.face===2){const x=ext(y=>colX(ix,y),u,u+f,true)+colH()+BACK;R={x,y:u,w:depth,h:f-3};}
        else{const x=ext(y=>colX(ix+1,y),u,u+f,false)-colH()-BACK;R={x:x-depth,y:u,w:depth,h:f-3};}
        place(R,{color:pick(palettes),levels:levelsFor(),roof:rand(),kind:'block',face:sd.face});
        u+=f;
      }
    }
    // a few trees in the courtyard
    if(rand()>.5)for(let j=0;j<3;j++){
      const tx=I.x+depth+40+rand()*Math.max(1,I.w-2*depth-80),ty=I.y+depth+40+rand()*Math.max(1,I.h-2*depth-80),r=12+rand()*9;
      if(!overlapsBuilding(tx-r,ty-r,2*r,2*r,4)&&rectClearOfRoads(tx-r,ty-r,2*r,2*r,6))trees.push({x:tx,y:ty,r});
    }
  }
}
// A deck along the north (face 0) or south (face 1) side of a downtown block, long side
// to the street, gate on the street. Only on flat ground.
function placeDeck(I,face,iy,rowY,rowH,ext,BACK){
  const L=500+rand()*120,Wd=340+rand()*60,n=3+(rand()<.45?1:0),u0=I.x+rand()*Math.max(0,I.w-L);
  if(I.w<L+40||I.h<Wd+200)return null;
  const R=face===0?{x:u0,y:ext(x=>rowY(iy,x),u0,u0+L,true)+rowH(iy)+BACK,w:L,h:Wd}:{x:u0,y:ext(x=>rowY(iy+1,x),u0,u0+L,false)-rowH(iy+1)-BACK-Wd,w:L,h:Wd};
  const g=[terrainHeight(R.x,R.y),terrainHeight(R.x+L,R.y),terrainHeight(R.x,R.y+Wd),terrainHeight(R.x+L,R.y+Wd)];
  if(Math.max(...g)-Math.min(...g)>6||overlapsReserved(R.x,R.y,R.w,R.h)||overlapsBuilding(R.x,R.y,R.w,R.h,2)||!rectClearOfRoads(R.x,R.y,R.w,R.h,22))return null;
  const deck=face===0?{ox:R.x,oy:R.y,ux:1,uy:0,vx:0,vy:1}:{ox:R.x,oy:R.y+Wd,ux:1,uy:0,vx:0,vy:-1};
  Object.assign(deck,{L,W:Wd,n,g0:DECK_T+10,g1:DECK_T+120});
  addBuilding({...R,color:'#a9aba3',levels:n,H:n*DECK_FH,kind:'block',front:face,deck});
  const b=buildings[buildings.length-1];b.props=[];b.shop=false;
  // parked cars in bays along the street wall of lane A, on every level (not by the gate)
  for(let k=0;k<=n;k++)for(let u=DECK_T+20;u+27<=L-DECK_T;u+=27){
    if(k===0&&u<deck.g1+20)continue;if(rand()>.35)continue;
    const p=deckXY(b,u+13.5,DECK_WALL+26),a=Math.atan2(-deck.vy,-deck.vx)+(rand()<.5?0:Math.PI);
    parkCar(pick(['compact','compact','sport','pickup','van']),p.x,p.y,a,pick(PAINT),{deck:b.id,z:b.base+k*DECK_FH+(k===n?1.3:0)});
  }
  return b;
}
// What the streets outside downtown are lined with, besides plain buildings: [kind, weight]; the
// leftover weight is a plain building. Main roads get the drive-up trade.
const ORGANIC_PARCELS={
  suburb:[['home',.42],['homeGarage',.22],['messyHome',.04],['playground',.03],['church',.02],['school',.02],['allotment',.02],['court',.02],['trailers',.01],['pitch',.01],['green',.02]],
  residential:[['home',.22],['homeGarage',.06],['messyHome',.04],['terrace',.12],['apartments',.08],['church',.02],['school',.02],['playground',.03],['green',.03],['court',.02],['site',.02],['allotment',.02]],
  uptown:[['apartments',.16],['terrace',.1],['church',.02],['green',.04],['court',.02],['site',.04],['homeGarage',.04]],
  industrial:[['factory',.14],['logistics',.1],['containers',.08],['depot',.08],['mill',.06],['chemical',.06],['tankfarm',.05],['storage',.05],['lumber',.04],['tanks',.03],['site',.03],['trailers',.02]],
  arterial:[['gas',.12],['strip',.12],['motel',.08],['dealer',.08],['diner',.1],['site',.03]],
  // the works round an airport: heavy industry and distribution first
  airworks:[['factory',.2],['logistics',.14],['chemical',.1],['mill',.08],['tankfarm',.08],['depot',.06],['containers',.05],['storage',.03],['tanks',.03]]
};
// Lots in a grid that grows with LOTS (rebuilt if lots were taken back): parcels and plain
// buildings check against it, so a building never lands on a playground or a patio.
let lotGrid=null,lotN=0,lotRef=null,lotLast=null;const LOT_CELL=400;
function lotGridSync(){
  if(lotRef!==LOTS||lotN>LOTS.length||(lotN&&LOTS[lotN-1]!==lotLast)){lotGrid=new Map();lotN=0;lotRef=LOTS;}
  for(;lotN<LOTS.length;lotN++){const l=LOTS[lotN];for(let gx=Math.floor(l.x/LOT_CELL);gx<=Math.floor((l.x+l.w)/LOT_CELL);gx++)for(let gy=Math.floor(l.y/LOT_CELL);gy<=Math.floor((l.y+l.h)/LOT_CELL);gy++){const k=hkey(gx,gy);let a=lotGrid.get(k);if(!a)lotGrid.set(k,a=[]);a.push(l);}}
  lotLast=LOTS[lotN-1];
}
// any lot with (x,y) inside it, grown by r: LOTS.some(l=>inRect(x,y,l,r)) through the lot grid
function lotAt(x,y,r){
  lotGridSync();
  for(let gx=Math.floor((x-r)/LOT_CELL);gx<=Math.floor((x+r)/LOT_CELL);gx++)for(let gy=Math.floor((y-r)/LOT_CELL);gy<=Math.floor((y+r)/LOT_CELL);gy++){const a=lotGrid.get(hkey(gx,gy));if(a)for(const l of a)if(inRect(x,y,l,r))return true;}
  return false;
}
function lotsOverlap(R,pad){
  lotGridSync();
  for(let gx=Math.floor((R.x-pad)/LOT_CELL);gx<=Math.floor((R.x+R.w+pad)/LOT_CELL);gx++)for(let gy=Math.floor((R.y-pad)/LOT_CELL);gy<=Math.floor((R.y+R.h+pad)/LOT_CELL);gy++){const a=lotGrid.get(hkey(gx,gy));if(a)for(const l of a)if(overlapRect(R,l,pad))return true;}
  return false;
}
function organicFree(R){return!overlapsReserved(R.x,R.y,R.w,R.h)&&!overlapsBuilding(R.x,R.y,R.w,R.h,10)&&!xOutside(R.x,R.y,R.w,R.h)&&rectClearOfRoads(R.x,R.y,R.w,R.h,24)&&!lotsOverlap(R,8)&&!inRect(R.x+R.w/2,R.y+R.h/2,dtBox,60);}
// the strip right round an airfield is works and sheds, whichever district it falls in (v17.6)
const byField=(x,y)=>airport.w>0&&inRect(x,y,airport,1000);
function* addOrganicDistricts(){
  const palettes=['#8a918b','#a29b8c','#7c8b8a','#9b8f80','#74858b','#b0a48f','#7d8178'],B=UNIT.box,suburbStep=150;
  const pr=rngFactory(seedOf(UNIT.num,0x9a7ce1));   // the parcels' own stream: the plain buildings keep theirs
  // cul-de-sacs first: the houses round the end, each facing the turning circle, and a tree on the island
  const cr=rngFactory(seedOf(UNIT.num,0xc01de5));
  for(const road of roadPaths){
    const c=road.cul;if(!c)continue;
    const e=road.pts[0],a0=Math.atan2(e.y-c.y,e.x-c.x),dt=districtFor(c.x,c.y),ak=dt.type==='industrial'||inRect(c.x,c.y,yard,150)||byField(c.x,c.y)?'industrial':dt.type;
    const tab=ORGANIC_PARCELS[dt.air?'airworks':ak]||ORGANIC_PARCELS.residential;
    trees.push({x:c.x+(cr()-.5)*20,y:c.y+(cr()-.5)*20,r:8+cr()*5});
    for(let k=1;k<=6;k++){
      const a=a0+k*Math.PI*2/7+(cr()-.5)*.2,dx=Math.cos(a),dy=Math.sin(a);
      let roll=cr(),type=null;for(const[t,w]of tab){if(roll<w){type=t;break;}roll-=w;}
      if(!type||!/home|terrace|apartments|messy|depot|storage|logistics|factory/.test(type))type=ak==='industrial'?'depot':cr()<.6?'home':'homeGarage';
      const front=frontFrom(dx,dy),{F,D}=parcelSize(type,cr),deep=D;
      // the lot's road side as near the circle as it'll go: out along the diagonal until its nearest corner clears
      const rim=c.r+road.width*.5+26,ox=front===2?D/2:front===3?-D/2:0,oy=front===0?D/2:front===1?-D/2:0;
      for(let t=rim;t<rim+160;t+=12){
        const R=siteRect(c.x+dx*t+ox,c.y+dy*t+oy,front,F,D),qx=clamp(c.x,R.x,R.x+R.w),qy=clamp(c.y,R.y,R.y+R.h);
        if(Math.hypot(qx-c.x,qy-c.y)<rim)continue;
        if(organicFree(R)){placeParcel(R,front,type,cr,ak);break;}
      }
    }
  }
  for(const road of roadPaths){
    if(road.grid)continue;
    const loc=road.kind==='local';
    let d=95+rand()*65,step=loc?150:180;
    while(d<road.len-95){
      const p=sampleRoad(road,d);
      if(road.foreign&&!inRect(p.x,p.y,B,-150)){d+=115+rand()*120;continue;}
      for(const side of [-1,1]){
        if(rand()<(loc?.1:.22))continue;
        const nx=-p.ty,ny=p.tx;
        // a parcel here?
        {const q={x:p.x+nx*side*(road.half+160),y:p.y+ny*side*(road.half+160)};
          if(inRect(q.x,q.y,B,-120)&&!inRect(q.x,q.y,dtBox)){
            const dt=districtFor(q.x,q.y),ak=dt.type==='industrial'||inRect(q.x,q.y,yard,150)||byField(q.x,q.y)?'industrial':dt.type;
            const tab=ORGANIC_PARCELS[road.kind!=='local'&&ak!=='industrial'&&pr()<.35?'arterial':dt.air?'airworks':ak];
            let roll=pr(),type=null;if(tab)for(const[k,w]of tab){if(roll<w){type=k;break;}roll-=w;}
            if(type){
              const front=frontFrom(nx*side,ny*side),{F,D}=parcelSize(type,pr);let made=null;
              for(const sb of[road.half+34,road.half+56,road.half+90]){
                const c=sb+D/2,R=siteRect(p.x+nx*side*c,p.y+ny*side*c,front,F,D);
                if(organicFree(R)){made=placeParcel(R,front,type,pr,ak);break;}
              }
              if(made){step=loc?F+16:Math.max(step,F+24);continue;}
            }
          }}
        let cx=0,cy=0,bw=0,bh=0,bx=0,by=0,dist=null,industrial=false,suburb=false,uptown=false,found=false;
        for(let attempt=0;attempt<4&&!found;attempt++){
          // the district decides the size; the size decides how far back from the road it sits
          const q={x:p.x+nx*side*(road.half+160),y:p.y+ny*side*(road.half+160)};
          if(!inRect(q.x,q.y,B,-120)||inRect(q.x,q.y,dtBox))continue;
          dist=districtFor(q.x,q.y);industrial=dist.type==='industrial'||inRect(q.x,q.y,yard,150)||byField(q.x,q.y);suburb=!industrial&&dist.type==='suburb';uptown=!industrial&&dist.type==='uptown';
          const k=[1,.82,1,.9][attempt];
          if(industrial){bw=(300+rand()*320)*k;bh=(250+rand()*250)*k;}
          else if(suburb){bw=(100+rand()*40)*k;bh=(90+rand()*40)*k;}
          else if(uptown){bw=(180+rand()*180)*k;bh=(170+rand()*170)*k;}
          else{bw=(120+rand()*110)*k;bh=(110+rand()*110)*k;}
          const deep=Math.abs(nx)>Math.abs(ny)?bw:bh,setback=road.half+[40,30,70,110][attempt]+(industrial?40:0)+deep/2;
          cx=p.x+nx*side*setback;cy=p.y+ny*side*setback;
          bx=cx-bw/2;by=cy-bh/2;
          found=!overlapsReserved(bx,by,bw,bh)&&!overlapsBuilding(bx,by,bw,bh)&&!xOutside(bx,by,bw,bh)&&rectClearOfRoads(bx,by,bw,bh,24)&&!lotsOverlap({x:bx,y:by,w:bw,h:bh},6);
        }
        if(!found)continue;
        step=Math.max(step,(Math.abs(nx)>Math.abs(ny)?bh:bw)+30);
        const highrise=uptown&&rand()>.85;
        const levels=industrial?2+Math.floor(rand()*2):highrise?8+Math.floor(rand()*10):suburb?1+Math.floor(rand()*2):uptown?3+Math.floor(rand()*5):2+Math.floor(rand()*3);
        addBuilding({x:bx,y:by,w:bw,h:bh,color:pick(palettes),levels,roof:rand(),kind:industrial?'warehouse':(highrise?'tower':'block')});
        if(industrial&&dist.air&&rand()<.5){const b=buildings[buildings.length-1];b.model='factory';b.alongU=true;b.props=[];b.H=80+rand()*40;b.top=b.base+b.H;b.roofCol=pick(['#6a6e70','#5d6466','#7a7468']);}   // the works by an airport: sheds with sawtooth roofs
        if(!industrial&&!suburb&&rand()<.45){
          const w2=130+rand()*130,h2=130+rand()*140,back=(Math.abs(nx)>Math.abs(ny)?bw+w2:bh+h2)*.5+60+rand()*40,c2x=cx+nx*side*back,c2y=cy+ny*side*back;
          if(!overlapsReserved(c2x-w2/2,c2y-h2/2,w2,h2)&&!overlapsBuilding(c2x-w2/2,c2y-h2/2,w2,h2)&&!xOutside(c2x-w2/2,c2y-h2/2,w2,h2)&&!inRect(c2x,c2y,dtBox)&&rectClearOfRoads(c2x-w2/2,c2y-h2/2,w2,h2,26)&&!lotsOverlap({x:c2x-w2/2,y:c2y-h2/2,w:w2,h:h2},6))
            addBuilding({x:c2x-w2/2,y:c2y-h2/2,w:w2,h:h2,color:pick(palettes),levels:Math.max(1,levels+(rand()<.5?1:-1)),roof:rand(),kind:'block'});
        }
        if(rand()>(suburb?.35:.6)&&levels<4){
          const off=road.half+30+rand()*14,tx=p.x+nx*side*off,ty=p.y+ny*side*off,r=7+rand()*6;
          if(inRect(tx,ty,B,-20)&&!overlapsBuilding(tx-12,ty-12,24,24,5)&&rectClearOfRoads(tx-r,ty-r,2*r,2*r,4))trees.push({x:tx,y:ty,r});
        }
      }
      d+=Math.max(step,suburbStep)+rand()*(loc?45:90);step=loc?150:180;   // (house lots close up along the streets: v17.6)
    }
    yield 'organic';
  }
  for(const p of parks)for(let i=0,n=Math.round(p.w*p.h/9000);i<n;i++){
    const x=p.x+15+rand()*(p.w-30),y=p.y+15+rand()*(p.h-30),r=8+rand()*9;
    if(!overlapsBuilding(x-14,y-14,28,28,0)&&rectClearOfRoads(x-r,y-r,2*r,2*r,8))trees.push({x,y,r});
  }
  // the edge of town: scattered trees in the open ground between streets
  for(let t=0,n=Math.round(B.w*B.h/260000);t<n;t++){
    const x=B.x+60+rand()*(B.w-120),y=B.y+60+rand()*(B.h-120),r=8+rand()*8;
    if(inRect(x,y,dtBox,120)||inRect(x,y,airport,40)||overlapsReserved(x-r,y-r,2*r,2*r)||lotAt(x,y,r))continue;
    if(!overlapsBuilding(x-14,y-14,28,28,6)&&rectClearOfRoads(x-r,y-r,2*r,2*r,10))trees.push({x,y,r});
  }
}
function placeLamps(){
  const B=UNIT.box;
  for(const r of roadPaths){
    if(r.raised)continue;
    let side=1;
    for(let s=60;s<r.len-30;s+=240){
      const p=sampleRoad(r,s),nx=-p.ty,ny=p.tx,used=side;side=-side;
      const hh=halfAt(r,s),x=p.x+nx*used*(hh+6),y=p.y+ny*used*(hh+6);
      if(!inRect(x,y,B,-30)||raisedOver(x-6,y-6,12,12,2)||onRamp(r,s,10)||onOtherRoad(x,y,r.index,4)||overlapsBuilding(x-4,y-4,8,8,4)||inRect(x,y,airport))continue;
      lamps.push({x,y,dx:-nx*used,dy:-ny*used});
    }
  }
}
function hitBuilding(x,y,halfL=12,halfW=10){
  const r=Math.max(halfL,halfW)*.78;
  if(bgrid.size){
    const g0=Math.floor((x-r-5)/BGRID),g1=Math.floor((x+r+5)/BGRID),h0=Math.floor((y-r-5)/BGRID),h1=Math.floor((y+r+5)/BGRID);
    for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const a=bgrid.get(hkey(gx,gy));if(!a)continue;
      for(const b of a){if(x<b.x-r-5||x>b.x+b.w+r+5||y<b.y-r-5||y>b.y+b.h+r+5)continue;if(nearWalls(b,x,y,r))return b;}}
    return null;
  }
  if(!GEN())return null;
  for(const b of buildings){
    if(x<b.x-r-5||x>b.x+b.w+r+5||y<b.y-r-5||y>b.y+b.h+r+5)continue;
    if(nearWalls(b,x,y,r))return b;
  }
  return null;
}
// ---- a building's wings (v25.6, shapes.js) --------------------------------------------------------
// b.wings, given when its unit is finished: the boxes it is made of. A building without them fills its plot.
const PLOT=b=>[{x:b.x,y:b.y,w:b.w,h:b.h,z0:b.base,top:b.top}];
export const wingsOf=b=>b.wings||PLOT(b);
// is (x,y) within r of a wall or inside, at any height (a passage through counts as open)
function nearWalls(b,x,y,r){
  if(b.wings){for(const w of b.wings)if(!w.over&&wingDist(w,x,y)<r)return true;return false;}
  return Math.hypot(x-clamp(x,b.x,b.x+b.w),y-clamp(y,b.y,b.y+b.h))<r;
}
// the highest wing of b over (x,y), or null (its courtyard, a corner it leaves open)
function wingOver(b,x,y,r=0){let best=null;if(b.wings){for(const w of b.wings)if(wingDist(w,x,y)<=r&&(!best||w.top>best.top))best=w;}else if(x>=b.x-r&&x<=b.x+b.w+r&&y>=b.y-r&&y<=b.y+b.h+r)best=b;return best;}
// the height of the roof at (x,y), or -Infinity where there is none
function roofTop(x,y){const b=roofAt(x,y);return b?wingOver(b,x,y).top:-Infinity;}
// a wall in the way of an aircraft of radius r at height z (above its roof there is none)
function wallAt(x,y,r,z){let hit=null;buildingsNear(x,y,r+5,b=>{if(hit||z>=b.top-2)return;if(b.wings){for(const w of b.wings)if(z<w.top-2&&wingDist(w,x,y)<r){hit=b;return;}}else if(nearWalls(b,x,y,r))hit=b;});return hit;}
// Every building of a finished unit gets its wings, and those that open against a wall a door elsewhere. Nothing else
// in the unit depends on them: a building keeps its plot.
function* shapeBuildings(){
  for(const b of buildings){if(sliceDue())yield 'shapes';
    if(b.model||b.deck||b.part||b.hall||b.mall||b.bank||b.store||b.gasShop||b.school||b.mech||b.kind==='garage'||b.hollow||b.front===undefined||b.kind!=='tower'&&inRect(b.x+b.w/2,b.y+b.h/2,airport,0))continue;
    const cx=b.x+b.w/2,cy=b.y+b.h/2,d=districtFor(cx,cy),pitched=isPitched(b,d),keep=shopSides(b,pitched,d)||[false,false,false,false],seed=Math.floor(hash3(Math.round(cx),Math.round(cy),SEED_NUM)*2147483647);
    const open=si=>{const[nx,ny]=SIDE_N[si],x=cx+nx*(b.w/2+24),y=cy+ny*(b.h/2+24);return !buildingsAt(x,y,20,b);};
    const S=planShape(b,{si:b.front,keep,pitched,use:interiorKindOf(b),floor:b.kind==='tower'?38:29,docks:b.docks,open},k=>hash3(seed,k,83));
    if(S){b.shape=S.kind;b.wings=S.wings;if(S.door)b.door=S.door;}
  }
  for(const b of buildings){if((b.model==='shed'||b.model==='church')&&b.front!==undefined)turnDoor(b);b._entP=b._doors=undefined;}   // (worked out before the shapes were)
}
const buildingsAt=(x,y,r,not)=>{let hit=false;buildingsNear(x,y,r,q=>{if(q!==not&&x+r>q.x&&x-r<q.x+q.w&&y+r>q.y&&y-r<q.y+q.h)hit=true;});return hit;};
// a garden shed whose door is up against something faces another way; a church's door is in the foot of its steeple
function turnDoor(b){
  const free=si=>{const[nx,ny]=SIDE_N[si],x=b.x+b.w/2+nx*(b.w/2+11),y=b.y+b.h/2+ny*(b.h/2+11);return !buildingsAt(x,y,5,b);};
  if(b.model==='shed'){if(!free(b.front)){const s=[b.front^1,(b.front+2)%4,((b.front+2)%4)^1].find(free);if(s!==undefined)b.front=s;}return;}
  const[nx,ny]=SIDE_N[b.front],x=b.x+b.w/2+nx*(b.w/2+11),y=b.y+b.h/2+ny*(b.h/2+11);
  buildingsNear(x,y,10,q=>{if(q.model==='steeple'&&inRect(x,y,q))b.porch=b.front<2?q.h+1:q.w+1;});
}
// Areas that lift the walkable surface (parks, plazas, the airfield, car parks, garage pads)
// live in a coarse grid so the surface query stays cheap in a world of any size.
const ACELL=500;
function addArea(R,off,k){const a={x:R.x,y:R.y,w:R.w,h:R.h,off,k};for(let gx=Math.floor(R.x/ACELL);gx<=Math.floor((R.x+R.w)/ACELL);gx++)for(let gy=Math.floor(R.y/ACELL);gy<=Math.floor((R.y+R.h)/ACELL);gy++){const key=hkey(gx,gy);let l=AGRID.get(key);if(!l)AGRID.set(key,l=[]);l.push(a);}return a;}
function areasAt(x,y,fn){const l=AGRID.get(hkey(Math.floor(x/ACELL),Math.floor(y/ACELL)));if(l)for(const a of l)if(inRect(x,y,a))fn(a);}
// Height of the walkable/drivable surface: road crown, kerb-height sidewalks,
// lawns, plaza and airfield slabs sit above the raw terrain mesh.
function surfaceOffsetRaw(x,y){
  let best=Infinity,half=1,verge=false;
  forSamplesNear(x,y,90,s=>{const d=Math.hypot(s.x-x,s.y-y)-s.half;if(d<best){best=d;half=s.half;verge=s.verge;}});
  if(best<0)return 2.26+.68*clamp(-best/half,0,1);
  if(best<22)return verge?(best<6?1.6:0):onMouth(x,y)?2.9:4;
  let off=0;areasAt(x,y,a=>{if(a.off>off)off=a.off;});
  return off;
}
// The surface cache is kept in 200 m cells, so a unit coming or going clears only the cells its
// roads and areas can reach (it used to clear everything, and the sim's ground queries all missed).
const SURF_CELL=2000;
function surfDirty(u){
  let x0=u.box.x,y0=u.box.y,x1=u.box.x+u.box.w,y1=u.box.y+u.box.h;
  for(const r of u.roads||[])for(const p of r.pts){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y;}
  const pad=90+2*HASH;
  for(let gx=Math.floor((x0-pad)/SURF_CELL);gx<=Math.floor((x1+pad)/SURF_CELL);gx++)for(let gy=Math.floor((y0-pad)/SURF_CELL);gy<=Math.floor((y1+pad)/SURF_CELL);gy++)surfCache.delete(hkey(gx,gy));
}
function surfaceOffset(x,y){
  const ck=hkey(Math.floor(x/SURF_CELL),Math.floor(y/SURF_CELL));let c=surfCache.get(ck);
  if(!c){if(surfCache.size>150)surfCache.clear();surfCache.set(ck,c=new Map());}
  const k=Math.round(x*.5)*16777216+Math.round(y*.5);let v=c.get(k);if(v!==undefined)return v;
  v=surfaceOffsetRaw(x,y);if(c.size>40000)c.clear();c.set(k,v);return v;
}
const surfZ=(x,y)=>terrainHeight(x,y)+surfaceOffset(x,y);
// ---- mechanics: a garage set back from a straight stretch of road, repair pad in front
function placeMechanic(name,tx,ty,rr){
  let best=null;
  for(let t=0;t<4500;t++){   // (v25.0) no room near where it's wanted: up to twice as far out, rather than no garage at all
    if(t>=1500&&best)break;
    const rp=randomRoadPoint(rr);if(!rp)return;const{r,s}=rp;if(s<90||s>r.len-90)continue;
    const p=sampleRoad(r,s),d=Math.hypot(p.x-tx,p.y-ty);if(d>(t<1500?1200:2400)*CITY_SCALE||(best&&d>=best.d))continue;
    const alongX=Math.abs(p.tx)>.985,alongY=Math.abs(p.ty)>.985;if(!alongX&&!alongY)continue;
    for(const side of[-1,1]){
      const nx=alongX?0:side,ny=alongX?side:0,f0=r.half+24,padD=70,bd=150,bw=180,pw=90;
      const fx=p.x+nx*f0,fy=p.y+ny*f0;
      const rect=(d0,d1,w)=>{const ax=fx+nx*d0,ay=fy+ny*d0,bx=fx+nx*d1,by=fy+ny*d1;
        return alongX?{x:p.x-w/2,y:Math.min(ay,by),w,h:Math.abs(by-ay)}:{x:Math.min(ax,bx),y:p.y-w/2,w:Math.abs(bx-ax),h:w};};
      const pad=rect(0,padD,pw),bld=rect(padD,padD+bd,bw);
      const bad=q=>overlapsReserved(q.x,q.y,q.w,q.h)||overlapsBuilding(q.x,q.y,q.w,q.h,10)||xOutside(q.x,q.y,q.w,q.h)||LOTS.some(l=>overlapRect(q,l,6))||PARKED.some(c=>inRect(c.x,c.y,q,20))||MECHANICS.some(m=>Math.hypot(m.pad.x-q.x,m.pad.y-q.y)<300*CITY_SCALE);
      if(bad(pad)||bad(bld)||!rectClearOfRoads(pad.x,pad.y,pad.w,pad.h,2)||!rectClearOfRoads(bld.x,bld.y,bld.w,bld.h,26))continue;
      best={d,name,pad,bld,nx,ny,ri:r.index,s,heading:Math.atan2(ny,nx)};
    }
  }
  if(!best)return;
  const b={x:best.bld.x,y:best.bld.y,w:best.bld.w,h:best.bld.h,color:'#8f9aa0',levels:2,roof:.5,kind:'garage'};
  addBuilding(b);b.props=b.props.filter(p=>p.t==='ac');b.mech=best;
  best.building=b;best.doorSide=best.ny<0?1:best.ny>0?0:best.nx<0?3:2;   // wall that faces the road
  best.cx=best.pad.x+best.pad.w/2;best.cy=best.pad.y+best.pad.h/2;
  MECHANICS.push(best);
  const clear=q=>({x:q.x-12,y:q.y-12,w:q.w+24,h:q.h+24});
  for(const list of[trees,lamps])for(let i=list.length-1;i>=0;i--)if(inRect(list[i].x,list[i].y,clear(best.pad))||inRect(list[i].x,list[i].y,clear(best.bld)))list.splice(i,1);
}
function placeMechanics(S,rr){
  const count=S.kind==='city'?2:S.kind==='town'?1:S.kind==='village'?(rr()<.35?1:0):0;
  if(!count)return;
  const suffix=['AUTO','GARAGE','MOTORS','AUTO CARE','REPAIRS'],town=S.name.split(' ')[0];
  const targets=[{x:dtBox.x+dtBox.w/2,y:dtBox.y+dtBox.h/2,name:town+' '+pick(suffix,rr)}];
  const pool=[...DISTRICTS];
  while(targets.length<count&&pool.length){
    pool.sort((a,b)=>Math.min(...targets.map(t=>Math.hypot(t.x-b.x,t.y-b.y)))-Math.min(...targets.map(t=>Math.hypot(t.x-a.x,t.y-a.y))));
    const d=pool.shift(),word=d.name.split(' ').find(w=>!NAME_DIR.map(s=>s.toUpperCase()).includes(w))||d.name;
    targets.push({x:d.x,y:d.y,name:word+' '+suffix[targets.length%suffix.length]});
  }
  for(const t of targets)placeMechanic(t.name,t.x,t.y,rr);
}
// ---- stunt ramps: wedges that rise along their heading, kept off roads and sidewalks
function inRampRect(r,x,y,pad){const dx=x-r.x,dy=y-r.y,lx=dx*r.ca+dy*r.sa,ly=-dx*r.sa+dy*r.ca;return Math.abs(lx)<=r.len/2+pad&&Math.abs(ly)<=r.wid/2+pad?lx:null;}
function addRamp(x,y,h,len,wid,height,o={}){
  const ca=Math.cos(h),sa=Math.sin(h),corners=[[-len/2,-wid/2],[len/2,-wid/2],[len/2,wid/2],[-len/2,wid/2]].map(([lx,ly])=>({x:x+ca*lx-sa*ly,y:y+sa*lx+ca*ly}));
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),bx=Math.min(...xs),by=Math.min(...ys),bw=Math.max(...xs)-bx,bh=Math.max(...ys)-by;
  if(xOutside(bx-60,by-60,bw+120,bh+120)||overlapsBuilding(bx,by,bw,bh,12)||MECHANICS.some(m=>bx<m.pad.x+m.pad.w+30&&bx+bw>m.pad.x-30&&by<m.pad.y+m.pad.h+30&&by+bh>m.pad.y-30)||!rectClearOfRoads(bx,by,bw,bh,30)||RUNWAYS.some(r=>bx<r.x+r.w+20&&bx+bw>r.x-20&&by<r.y+r.h+20&&by+bh>r.y-20)||RAMPS.some(q=>Math.hypot(q.x-x,q.y-y)<200)||LOTS.some(l=>l!==o.lot&&rectsOverlap(l,{x:bx,y:by,w:bw,h:bh},20))||RAMPS.length>=62)return false;
  RAMPS.push({id:UNIT.num*64+RAMPS.length,x,y,h,ca,sa,len,wid,height,corners,rad:Math.hypot(len,wid)/2,...(o.style?{style:o.style,col:o.col}:{})});return true;
}
function placeRamps(S,rr){
  const cap=S.kind==='city'?10:S.kind==='town'?5:S.kind==='airfield'?3:2;
  if(airport.w>0)for(const q of S.air.ramps){const p=apR(q.dx,q.dy);addRamp(p.x,p.y,q.a,110,44,40);}
  if(yard.w>0)for(let i=0;i<2;i++)addRamp(yard.x+250+rr()*(yard.w-500),yard.y+250+rr()*(yard.h-500),rr()*6.28,110+rr()*20,46,38+rr()*8);
  for(const p of parks)for(let t=0;t<6;t++)if(addRamp(p.x+120+rr()*(p.w-240),p.y+120+rr()*(p.h-240),rr()*6.28,100,40,30+rr()*12))break;
  for(let t=0;t<900&&RAMPS.filter(r=>!r.style).length<cap;t++){
    const rp=randomRoadPoint(rr);if(!rp)break;const{r,s}=rp;if(s<120||s>r.len-120)continue;
    const p=sampleRoad(r,s),side=rr()<.5?1:-1,len=100+rr()*40,wid=40,height=32+rr()*20,off=r.half+22+34+wid/2+rr()*30;
    const x=p.x-p.ty*side*off,y=p.y+p.tx*side*off;
    if(RAMPS.some(q=>Math.hypot(q.x-x,q.y-y)<550*CITY_SCALE)||inRect(x,y,airport,40))continue;
    addRamp(x,y,Math.atan2(p.ty,p.tx)+(rr()<.5?0:Math.PI),len,wid,height);
  }
  for(const list of [trees,lamps])for(let i=list.length-1;i>=0;i--)if(RAMPS.some(r=>inRampRect(r,list[i].x,list[i].y,22)!==null))list.splice(i,1);
}
const RCELL=400;
function addRampCell(r){for(let gx=Math.floor((r.x-r.rad)/RCELL);gx<=Math.floor((r.x+r.rad)/RCELL);gx++)for(let gy=Math.floor((r.y-r.rad)/RCELL);gy<=Math.floor((r.y+r.rad)/RCELL);gy++){const k=hkey(gx,gy);let l=RGRID.get(k);if(!l)RGRID.set(k,l=[]);l.push(r);}}
function rampsAt(x,y){return RGRID.get(hkey(Math.floor(x/RCELL),Math.floor(y/RCELL)));}
// The stunt ramp under or just behind a point, for jump records.
function rampAt(x,y,pad=24){const l=RGRID.get(hkey(Math.floor(x/RCELL),Math.floor(y/RCELL)));if(l)for(const r of l){const dx=x-r.x,dy=y-r.y;if(dx*dx+dy*dy>(r.rad+30)**2)continue;if(inRampRect(r,x,y,pad)!==null)return r;}return null;}
function rampHeight(x,y){
  let best=0;const l=rampsAt(x,y);if(!l)return 0;
  for(const r of l){const dx=x-r.x,dy=y-r.y;if(dx*dx+dy*dy>r.rad*r.rad)continue;const lx=inRampRect(r,x,y,0);if(lx===null)continue;
    const h=r.height*(lx+r.len/2)/r.len;
    if(h>best)best=h;}
  return best;
}
// ---- overpasses (v25.1): a main road carried over another where they cross ------------------------
// Only the carriageway rises: the pavements stay at street level beside the retaining walls. The ramps are solid
// (whoever is at that spot is on top); the deck between them is open, so there z says which level you're on.
// r.overs: on the road that rises. r.apart: on both roads, where they pass without meeting.
export const OVER={clear:48,slab:8,steep:.12,ease:.2,wall:4,kerb:9,step:20,room:730,cell:200,apart:2600};
const eased=u=>{const f=OVER.ease,k=1/(1-f);return u<=0?0:u>=1?1:u<f?k*u*u/(2*f):u>1-f?1-k*(1-u)*(1-u)/(2*f):k*(u-f/2);};
const onRamp=(r,s,pad=0)=>(!!r.overs&&r.overs.some(F=>s>F.s0-pad&&s<F.s1+pad))||(!!r.tunnels&&r.tunnels.some(F=>s>F.s0-pad&&s<F.s1+pad));   // (or anywhere along a tunnel)
function placeOvers(S){
  const most=S.metro?7:S.kind==='city'?5:S.kind==='town'?1:0;if(!most)return;
  const main=r=>!r.foreign&&(r.kind==='avenue'||r.kind==='boulevard'),cand=[];
  for(const r of roadPaths)if(main(r))for(const j of r.junctions){
    const o=roadPaths[j.to];if(j.end||!main(o)||j.ts<200||j.ts>o.len-200)continue;
    const p=sampleRoad(r,j.s),q=sampleRoad(o,j.ts);if(Math.abs(p.tx*q.ty-p.ty*q.tx)<.94)continue;
    if(inRect(p.x,p.y,dtBox,-250)||inRect(p.x,p.y,airport,1200)||!inRect(p.x,p.y,UNIT.box,-900))continue;
    let run=Math.min(j.s,r.len-j.s)-60;
    for(const k of r.junctions)if(k!==j)run=Math.min(run,Math.abs(k.s-j.s)<60?0:Math.abs(k.s-j.s)-(roadPaths[k.to]?roadPaths[k.to].half:40)-30);
    if(o.junctions.some(k=>k.to!==r.index&&Math.abs(k.s-j.ts)<r.half+60))continue;
    const flat=o.half+30,L=Math.min(run,900)-flat;if(run<OVER.room||L<560)continue;
    // straight, on nearly level ground, with no railway over it
    let ok=true,lo=Infinity,hi=-Infinity;
    for(let t=-flat-L-30;ok&&t<=flat+L+30;t+=30){const c=sampleRoad(r,j.s+t),z=terrainHeight(c.x,c.y);lo=Math.min(lo,z);hi=Math.max(hi,z);if(Math.abs(c.tx*p.ty-c.ty*p.tx)>.2||raisedOver(c.x-r.half,c.y-r.half,2*r.half,2*r.half,40)||railBlocked(c.x-r.half-40,c.y-r.half-40,2*r.half+80,2*r.half+80))ok=false;
      // no other street's asphalt on the ramps or by them (a street that ends here is in its own list of junctions, not in r's)
      if(ok&&forSamplesNear(c.x,c.y,r.half+90,q=>q.ri!==r.index&&q.ri!==o.index&&Math.hypot(q.x-c.x,q.y-c.y)<r.half+q.half+30))ok=false;}
    if(ok&&hi-lo<16)cand.push({r,o,s:j.s,ts:j.ts,x:p.x,y:p.y,flat,L,h:hash3(Math.round(p.x),Math.round(p.y),SEED_NUM%99991+0x51)});
  }
  cand.sort((a,b)=>a.h-b.h||a.x-b.x||a.y-b.y);const got=[];
  for(const c of cand){
    if(got.length>=most)break;if(got.some(g=>Math.hypot(g.x-c.x,g.y-c.y)<OVER.apart))continue;
    got.push(c);const{r,o,flat,L}=c;let top=-Infinity;
    for(let t=-flat;t<=flat;t+=OVER.step)for(const l of[-r.half,0,r.half]){const q=sampleRoad(r,c.s+t);top=Math.max(top,terrainHeight(q.x-q.ty*l,q.y+q.tx*l));}
    top+=OVER.clear+OVER.slab;   // (the two roads' own surfaces, 2.9 each, cancel out)
    const F={s0:c.s-flat-L,s1:c.s+flat+L,sc:c.s,flat,L,half:r.half,hw:r.half+OVER.wall,top,x:c.x,y:c.y,pts:[],rad:flat+L+r.half+10,id:UNIT.num*16+got.length-1};
    const n=Math.round((F.s1-F.s0)/OVER.step);F.step=(F.s1-F.s0)/n;
    for(let k=0;k<=n;k++){const s=F.s0+F.step*k,q=sampleRoad(r,s),g=terrainHeight(q.x,q.y);F.pts.push({x:q.x,y:q.y,tx:q.tx,ty:q.ty,g,z:g+(top-g)*eased((flat+L-Math.abs(s-c.s))/L)});}
    if(F.pts.some((q,k)=>k&&Math.abs(q.z-F.pts[k-1].z)>OVER.steep*F.step)){got.pop();continue;}
    (r.overs||(r.overs=[])).push(F);
    (r.apart||(r.apart=[])).push({o,x:c.x,y:c.y,R:o.half+r.half+80});(o.apart||(o.apart=[])).push({o:r,under:true,x:c.x,y:c.y,R:o.half+r.half+80});
    r.junctions=r.junctions.filter(j=>!(j.to===o.index&&Math.abs(j.s-c.s)<120));o.junctions=o.junctions.filter(j=>!(j.to===r.index&&Math.abs(j.s-c.ts)<120));
    const cells=new Set();for(const q of F.pts)for(const i of[-1,0,1])for(const k of[-1,0,1])cells.add(hkey(Math.floor((q.x+i*F.hw)/OVER.cell),Math.floor((q.y+k*F.hw)/OVER.cell)));
    for(const k of cells){let l=OGRID.get(k);if(!l)OGRID.set(k,l=[]);l.push(F);}
  }
}
// The overpass over or under a point: {F, s (from its foot), l (across), z (its road bed), rise, open (you can be under it)}
function overAt(x,y,pad=0){
  const L=OGRID.get(hkey(Math.floor(x/OVER.cell),Math.floor(y/OVER.cell)));if(!L)return null;
  for(const F of L){
    const P=F.pts,m=P[P.length>>1];let k=clamp(Math.round((P.length-1)/2+((x-m.x)*m.tx+(y-m.y)*m.ty)/F.step),0,P.length-1),al=0;
    for(let i=0;i<4;i++){al=(x-P[k].x)*P[k].tx+(y-P[k].y)*P[k].ty;const d=Math.round(al/F.step);if(!d||k+d<0||k+d>=P.length)break;k+=d;}
    const a=P[k],l=-(x-a.x)*a.ty+(y-a.y)*a.tx;if(Math.abs(l)>F.hw+pad)continue;
    const s=k*F.step+al;if(s<0||s>F.s1-F.s0)continue;
    const i=Math.min(P.length-2,Math.floor(s/F.step)),t=s/F.step-i,z=P[i].z+(P[i+1].z-P[i].z)*t,g=P[i].g+(P[i+1].g-P[i].g)*t;
    return{F,s,l,z,rise:z-g,open:Math.abs(s+F.s0-F.sc)<F.flat-6};
  }
  return null;
}
// ---- the expressway (v25.4): a raised road round a metro's downtown ---------------------------------
// Its route is searched for, the way one is threaded through a city that was there first. Stations go round downtown; at
// each the route may stand nearer or further out, and the cheapest closed line wins: parks, squares, the airport, stations
// and the railway are barred, running along above a street is dear, crossing one squarely is cheap, and a slow drift from
// the seed (`want`) makes it wander where nothing is in the way.
export const EXP={near:-40,far:1900,step:70,gap:150,corner:900,clearOf:150,minR:520};
function ringRoute(salt=0){
  const E=EXP,D=dtBox,out=400,X0=D.x-out,X1=D.x+D.w+out,Y0=D.y-out,Y1=D.y+D.h+out,R=E.corner,B=[];
  const line=(x0,y0,x1,y1,nx,ny)=>{const L=Math.hypot(x1-x0,y1-y0),n=Math.max(1,Math.round(L/E.gap));for(let i=0;i<n;i++)B.push({x:x0+(x1-x0)*i/n,y:y0+(y1-y0)*i/n,nx,ny});};
  const arc=(cx,cy,a0)=>{const n=Math.round(R*Math.PI/2/E.gap);for(let i=0;i<n;i++){const a=a0+i/n*Math.PI/2;B.push({x:cx+Math.cos(a)*R,y:cy+Math.sin(a)*R,nx:Math.cos(a),ny:Math.sin(a)});}};
  line(X0+R,Y0,X1-R,Y0,0,-1);arc(X1-R,Y0+R,-Math.PI/2);line(X1,Y0+R,X1,Y1-R,1,0);arc(X1-R,Y1-R,0);line(X1-R,Y1,X0+R,Y1,0,1);arc(X0+R,Y1-R,Math.PI/2);line(X0,Y1-R,X0,Y0+R,-1,0);arc(X0+R,Y0+R,Math.PI);
  const N=B.length,M=Math.floor((E.far-E.near)/E.step)+1,off=m=>E.near+m*E.step,ph=k=>hash3(k+salt*16,SEED_NUM%99991,0x3e9)*Math.PI*2;
  const want=i=>{const a=i/N*Math.PI*2;return 660+520*Math.sin(3*a+ph(1))+360*Math.sin(5*a+ph(2))+260*Math.sin(8*a+ph(3));};
  const barred=(x,y)=>{const c=E.clearOf;return inRect(x,y,airport,c+60)||inRect(x,y,civic,c)||inRect(x,y,yard,c)||parks.some(p=>inRect(x,y,p,c))||railBlocked(x-c,y-c,2*c,2*c)||!inRect(x,y,UNIT.box,-1500);};
  // what it costs to stand at station i, m steps out, heading d (steps a station)
  const cost=new Float64Array(N*M*3);
  for(let i=0;i<N;i++)for(let m=0;m<M;m++){
    const b=B[i],o=off(m),x=b.x+b.nx*o,y=b.y+b.ny*o,w=(o-want(i))/430,base=barred(x,y)?1e5:w*w;
    for(let d=0;d<3;d++){
      let tx=-b.ny,ty=b.nx;const k=(d-1)*E.step/E.gap;tx+=b.nx*k;ty+=b.ny*k;const l=Math.hypot(tx,ty);tx/=l;ty/=l;let along=0;
      if(base<1e5)forSamplesNear(x,y,150,q=>{if(Math.hypot(q.x-x,q.y-y)<q.half+80){const c=Math.abs(q.tx*tx+q.ty*ty);if(c>.45)along=Math.max(along,(c-.45)*(roadPaths[q.ri].kind==='local'?3:6));}});
      cost[(i*M+m)*3+d]=base+along;
    }
  }
  // the cheapest way round from a given place back to it
  const run=start=>{
    let C=new Float64Array(M*3).fill(Infinity);const from=[];
    if(start)C[start.m*3+start.d]=0;else for(let j=0;j<M*3;j++)C[j]=cost[j];
    for(let i=1;i<=N;i++){const n=new Float64Array(M*3).fill(Infinity),f=new Int16Array(M*3).fill(-1),at=i%N;
      for(let m=0;m<M;m++)for(let d=0;d<3;d++){const m0=m-(d-1);if(m0<0||m0>=M)continue;for(let e=0;e<3;e++){const c=C[m0*3+e]+cost[(at*M+m)*3+d]+(d-e)*(d-e)*.55+(d!==1?.05:0);if(c<n[m*3+d]){n[m*3+d]=c;f[m*3+d]=m0*3+e;}}}
      from.push(f);C=n;}
    let j=start?start.m*3+start.d:0;if(!start)for(let q=1;q<M*3;q++)if(C[q]<C[j])j=q;if(!Number.isFinite(C[j]))return null;
    const path=[];let q=j;for(let i=N;i>0;i--){q=from[i-1][q];path[i-1]=q;}return{path,cost:C[j]};
  };
  const a=run(null);if(!a)return null;const mid=a.path[N>>1];   // settle on a start, then close the loop on it
  let best=null;for(const q of new Set([a.path[0],mid]))for(const d of[0,1,2]){const r=run({m:Math.floor(q/3),d});if(r&&(!best||r.cost<best.cost))best=r;}
  if(!best||best.cost>=1e5)return null;
  let P=best.path.map((q,i)=>{const o=off(Math.floor(q/3)),b=B[i];return{x:b.x+b.nx*o,y:b.y+b.ny*o};});
  const round=Q=>Q.map((p,i)=>{let x=0,y=0,w=0;for(let k=-3;k<=3;k++){const q=Q[(i+k+Q.length)%Q.length],f=4-Math.abs(k);x+=q.x*f;y+=q.y*f;w+=f;}return{x:x/w,y:y/w};});
  const even=(Q,step)=>{const o=[];let L=0;const n=Q.length,c=[0];for(let i=0;i<n;i++){const a=Q[i],b=Q[(i+1)%n];L+=Math.hypot(b.x-a.x,b.y-a.y);c.push(L);}const K=Math.round(L/step);let i=0;for(let k=0;k<K;k++){const s=L*k/K;while(c[i+1]<s)i++;const t=(s-c[i])/(c[i+1]-c[i]||1),a=Q[i],b=Q[(i+1)%n];o.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}return o;};
  const tight=Q=>{let r=Infinity;for(let i=0;i<Q.length;i++){const a=Q[(i+Q.length-3)%Q.length],b=Q[i],c=Q[(i+3)%Q.length],A=Math.atan2(b.y-a.y,b.x-a.x),C=Math.atan2(c.y-b.y,c.x-b.x),t=Math.abs(angleWrap(C-A));r=Math.min(r,Math.hypot(c.x-a.x,c.y-a.y)/2/Math.max(t,1e-6));}return r;};
  P=even(round(P),100);for(let t=0;t<12&&tight(P)<E.minR;t++)P=even(round(P),100);
  return tight(P)<E.minR||P.some(p=>barred(p.x,p.y)&&!nearlyClear(p))?null:{pts:P,cost:best.cost,r:tight(P)};
}
const nearlyClear=p=>!inRect(p.x,p.y,airport,150)&&!inRect(p.x,p.y,civic,115)&&!inRect(p.x,p.y,yard,115)&&!parks.some(q=>inRect(p.x,p.y,q,115))&&!railBlocked(p.x-115,p.y-115,230,230);   // rounding the line may shave a little off
// The deck: two carriageways, one way each, their ramps, and the columns. A raised road (`r.raised`) has a height for each of
// its points (`r.z`) and an index of its own (XGRID); the streets' index knows only the last metres of a ramp, at street level.
Object.assign(EXP,{cw:116,off:66,wall:4,kerb:9,clear:48,slab:9,grade:.045,rampW:60,lane:166,foot:70,merge:280,steep:.105,cell:200,pier:260,most:8});
function* buildRing(S){
  // the first wandering that has a way on and a way off in both directions; none in six, and the city has no expressway
  // (v25.5) and a place for the stack; if none has that, the first ring without one
  let plain=null;
  for(let t=0;t<6;t++){
    const route=ringRoute(t);yield 'ring';if(!route)continue;const G=ringLine(route);yield 'ring';
    const ramps=ringRamps(G);yield 'ring';const got=ramps(null);if(!got)continue;plain=plain||{...G,got};
    const K=yield* planStack(S,G,ramps);if(K){layRing(S,{...G,got:K.got,K});return;}
  }
  if(plain)layRing(S,plain);
}
// the ring's middle line, 2 m a station, and its height
function ringLine(route){
  const E=EXP;
  const wrap=Q=>Q.concat([Q[0]]),n0=route.pts.length;let C=resample(wrap(route.pts),20);C.pop();   // evenly, 2 m apart, and rounded
  for(let t=0;t<4;t++)C=C.map((p,i)=>{let x=0,y=0,w=0;for(let k=-4;k<=4;k++){const q=C[(i+k+C.length)%C.length],f=5-Math.abs(k);x+=q.x*f;y+=q.y*f;w+=f;}return{x:x/w,y:y/w};});
  const N=C.length,m=i=>((i%N)+N)%N;for(let i=0;i<N;i++){const a=C[m(i-1)],b=C[m(i+1)],l=Math.hypot(b.x-a.x,b.y-a.y);C[i].tx=(b.x-a.x)/l;C[i].ty=(b.y-a.y)/l;}
  const at=(i,l)=>{const p=C[m(i)];return{x:p.x-p.ty*l,y:p.y+p.tx*l};};
  // its height: clear of the land everywhere under it, no steeper than a road like it is, and smooth
  let z=C.map((p,i)=>{let h=-Infinity;for(const l of[-190,-120,-60,0,60,120,190]){const q=at(i,l);h=Math.max(h,terrainHeight(q.x,q.y));}return h+E.clear+E.slab+5;});
  const W0=16;z=z.map((_,i)=>{let h=-Infinity;for(let k=-W0;k<=W0;k++)h=Math.max(h,z[m(i+k)]);return h;});
  for(let t=0;t<2;t++){for(let i=0;i<2*N;i++)z[m(i)]=Math.max(z[m(i)],z[m(i-1)]-E.grade*20);for(let i=2*N;i>0;i--)z[m(i)]=Math.max(z[m(i)],z[m(i+1)]-E.grade*20);}
  const box=z.slice();z=z.map((_,i)=>{let h=0;for(let k=-W0;k<=W0;k++)h+=box[m(i+k)];return h/(2*W0+1);});
  return{C,z,N,m,at};
}
// ---- the street ramps, clear of the stack (K). Each ends at a street that passes under; it lies beside the deck, off the outer edge of its carriageway.
function ringRamps({C,z,N,m,at}){
  const E=EXP,crossings=[],all=[];
  for(let i=0;i<N;i+=2){const p=C[i];forSamplesNear(p.x,p.y,30,q=>{const o=roadPaths[q.ri];if(o.raised||o.foreign||o.ring||o.len<500||Math.abs(q.tx*p.tx+q.ty*p.ty)>.35||crossings.some(c=>c.o===o&&Math.min(Math.abs(c.i-i),N-Math.abs(c.i-i))<20))return;crossings.push({i,o});});}
  const cand=[];
  for(const c of crossings)for(const side of[1,-1])for(const on of[0,1]){
    // f: the way from the foot to the deck, in stations. The foot is where the ramp's lane meets the street's edge.
    const f=side*(on?1:-1);let k0=null;
    for(let k=-14;k<=14&&k0===null;k++){const i=c.i+f*k,q=at(i,side*E.lane),s=nearestRoadSample(q.x,q.y,c.o.half+60,c.o.index);if(s&&k>-14){const d=Math.hypot(s.x-q.x,s.y-q.y);if(d>=c.o.half-3&&((s.x-q.x)*C[m(i)].tx+(s.y-q.y)*C[m(i)].ty)*f<0)k0=k;}}
    if(k0===null)continue;const i0=c.i+f*k0,F=at(i0,side*E.lane),s=nearestRoadSample(F.x,F.y,c.o.half+60,c.o.index);
    if(!s||s.s<90||s.s>c.o.len-90||c.o.junctions.some(j=>Math.abs(j.s-s.s)<c.o.half+30))continue;
    const g0=terrainHeight(F.x,F.y),nf=Math.round(E.foot/20),nm=Math.round(E.merge/20);
    let nd=26;for(;nd<80;nd++){const rise=z[m(i0+f*(nf+nd))]-g0;if(rise*1.25<=E.steep*nd*20)break;}if(nd>=80)continue;
    const n=nf+nd+nm,pts=[],zs=[];let ok=true;
    for(let k=0;k<=n&&ok;k++){
      const i=i0+f*k,u=clamp((k-nf-nd)/nm,0,1),l=side*(E.lane+(E.off+E.cw/2-E.rampW/2-2-E.lane)*smooth01(u)),q=at(i,l),g=terrainHeight(q.x,q.y),dz=z[m(i)],h=k<=nf?g:k>=nf+nd?dz:g+(dz-g)*eased((k-nf)/nd);
      pts.push(q);zs.push(h);if(k>nf+nd)continue;   // (beside the deck, over what the deck is over)
      if(k>1&&h-g<E.clear+E.slab+2&&forSamplesNear(q.x,q.y,150,o=>(o.ri!==c.o.index||k>5)&&!roadPaths[o.ri].raised&&Math.hypot(o.x-q.x,o.y-q.y)<o.half+E.rampW/2+26))ok=false;
      if(inRect(q.x,q.y,airport,60)||inRect(q.x,q.y,civic,60)||parks.some(p=>inRect(q.x,q.y,p,60))||railBlocked(q.x-50,q.y-50,100,100))ok=false;
    }
    if(!ok||zs.some((h,k)=>k&&Math.abs(h-zs[k-1])>.13*20))continue;
    all.push({c,side,on,f,i0,n,nm,pts,zs,ts:s.s,lo:Math.min(i0,i0+f*n)-6,hi:Math.max(i0,i0+f*n)+6,h:hash3(Math.round(F.x),Math.round(F.y),SEED_NUM%99991+0x77)});
  }
  return K=>{
  // one of each kind first (on and off, each way), the rarest first; then more, spread round the ring
  const clash=(a,b)=>a.side===b.side&&[-N,0,N].some(w=>a.lo<b.hi+w&&a.hi>b.lo+w),gapTo=(a,b)=>{const d=Math.abs(a.i0-b.i0)%N;return Math.min(d,N-d);};
  const cand=K?all.filter(a=>!clash(a,{side:a.side,...K.span[a.side]})):all;
  const kinds=[[1,0],[1,1],[-1,0],[-1,1]].map(([sd,on])=>cand.filter(a=>a.side===sd&&a.on===on).sort((a,b)=>a.h-b.h)).sort((a,b)=>a.length-b.length);
  const first=(k,got)=>{if(k===4)return got;for(const a of kinds[k]){if(got.some(b=>clash(a,b)))continue;const g=first(k+1,[...got,a]);if(g)return g;}return null;};
  const got=first(0,[]);if(!got)return null;
  while(got.length<E.most){
    let best=null,bv=-Infinity;
    for(const a of cand){if(got.some(b=>b===a||clash(a,b)))continue;const same=got.filter(b=>b.side===a.side&&b.on===a.on);if(same.length>1)continue;let v=a.h*8;for(const b of same)v+=Math.min(gapTo(a,b),N/2);for(const b of got)v+=Math.min(gapTo(a,b),N/8)*.3;if(v>bv){bv=v;best=a;}}
    if(!best)break;got.push(best);
  }
  return got;
  };
}
// ---- the stack and the link (v25.5) -----------------------------------------------------------------
// A second raised road leaves the ring and winds out to an avenue by the highway that meets the interstate. All four ways
// between the two are free: the right turns outside the ring, the left turns off its inner side and over it, one over the
// other. Everything is worked out here as lines with heights, before anything is laid; null if there is no room.
Object.assign(EXP,{over:62,lane2:192,axis:66,Rside:520,merge2:480,climb:.09});
function* planStack(S,{C,z,N,m,at},ramps){
  const E=EXP,D=dtBox,mid={x:D.x+D.w/2,y:D.y+D.h/2},M=metroAt(Math.floor((S.i+1)/METRO_B),Math.floor((S.j+1)/METRO_B));
  const barred=(x,y,c)=>inRect(x,y,airport,c)||inRect(x,y,civic,c)||inRect(x,y,yard,c)||parks.some(p=>inRect(x,y,p,c))||railBlocked(x-c,y-c,2*c,2*c)||!inRect(x,y,UNIT.box,-300);
  // the ways out of town: first the highway with an interchange just outside, last one that only leads to the next part of the city
  const ists=interstatesNear(S.box,3000),outs=[];
  highwaysOf(S).forEach((H,h)=>{
    const P=H.A.key===S.key||(H.A.i===S.i&&H.A.j===S.j)?H.pts:H.pts.slice().reverse(),k=P.findIndex(p=>!inRect(p.x,p.y,S.box,-300));if(k<0)return;
    const I=ists.find(I=>I.exit&&I.exit.T.key===H.key&&rectDist(S.box,I.exit.x,I.exit.y)<3000),o=h===0?[1,0]:h===1?[0,1]:h===2?[-1,0]:[0,-1];
    outs.push({H,Q:P[k],P:P.slice(Math.max(0,k-140),k+1),I,rank:I?0:inMetro(M,S.i+o[0],S.j+o[1])?2:1,h});
  });
  outs.sort((a,b)=>a.rank-b.rank||a.h-b.h);
  // where the ring is straight enough for the junction, and which way is out
  const spots=[];for(let i=0;i<N;i+=5){const p=C[i];let bend=0;for(let k=-50;k<=50;k+=5)bend=Math.max(bend,Math.abs(angleWrap(Math.atan2(C[m(i+k)].ty,C[m(i+k)].tx)-Math.atan2(p.ty,p.tx))));if(bend>.6)continue;
    const J={i,bend,x:p.x,y:p.y,ox:p.ty,oy:-p.tx},A=[];for(let k=0;k<70;k++)A.push({x:p.x+J.ox*20*k,y:p.y+J.oy*20*k,tx:J.ox,ty:J.oy});
    J.R=[700,800,900,620].find(R=>[1,-1].every(q=>tightest(resample(stackBend({C,m,at},i,A,q,E.off-2,E.lane2,q*E.axis,E.merge2,30,R).pts,20))>=470));J.A=withTangents(A);if(J.R)spots.push(J);}
  for(const W of outs){
    // ---- where it can come down: an avenue near the highway, with room for both carriageways between two junctions
    const feet=[];
    for(const o of roadPaths){
      if(o.raised||o.foreign||o.ring||(o.kind!=='avenue'&&o.kind!=='boulevard'))continue;
      for(let s=260;s<=o.len-260;s+=40){
        const p=sampleRoad(o,s),far=Math.hypot(p.x-W.Q.x,p.y-W.Q.y);if(far>5600||o.junctions.some(j=>Math.abs(j.s-s)<o.half+E.axis+E.cw/2+50))continue;
        let hw=Infinity;for(const q of W.P)hw=Math.min(hw,Math.hypot(q.x-p.x,q.y-p.y));if(hw<260||hw>2700)continue;
        const sg=(-p.ty*(p.x-mid.x)+p.tx*(p.y-mid.y))>0?1:-1,nx=-p.ty*sg,ny=p.tx*sg,F={x:p.x-nx*(o.half+1),y:p.y-ny*(o.half+1)};   // nx,ny: the way it arrives
        const g0=terrainHeight(F.x,F.y);let ok=true;
        for(let k=0;ok&&k<=46;k++){const x=F.x-nx*20*k,y=F.y-ny*20*k;if(barred(x,y,150)||(k<5&&[-124,124].some(l=>Math.abs(terrainHeight(x-ny*l,y+nx*l)-g0)>5)))ok=false;
          else if(k<36&&forSamplesNear(x,y,230,q=>(q.ri!==o.index||k>9)&&Math.hypot(q.x-x,q.y-y)<q.half+E.axis+E.cw/2+16))ok=false;}
        if(ok)feet.push({o,s,x:F.x,y:F.y,nx,ny,g0,v:far+hw*.6});
      }
    }
    yield 'ring';
    // the likeliest pairs of a place on the ring and a place to land, then a route for each
    const pairs=[];for(const F of feet)for(const J of spots){
      const dx=F.x-J.x,dy=F.y-J.y,d=Math.hypot(dx,dy),c0=(dx*J.ox+dy*J.oy)/d,c1=(dx*F.nx+dy*F.ny)/d;if(d<4200||c0<.72||c1<.72)continue;
      pairs.push({F,J,v:d*.5+F.v+J.bend*3000+(2-c0-c1)*4000});}
    pairs.sort((a,b)=>a.v-b.v);const used=[];let n=0;
    for(const p of pairs){
      if(used.some(q=>Math.hypot(q.F.x-p.F.x,q.F.y-p.F.y)<240&&Math.abs(q.J.i-p.J.i)<24))continue;used.push(p);
      if(p.J.lead===undefined)p.J.lead=stackRoads(p.J,p.J.A,null,{C,z,N,m,at},barred);if(!p.J.lead)continue;if(++n>24)break;
      const A=linkLine(p.J,p.F,barred);yield 'ring';if(!A||A.some((q,j)=>j>40&&C.some((c,k)=>k%6===0&&Math.hypot(c.x-q.x,c.y-q.y)<420)))continue;
      const K=stackRoads(p.J,A,p.F,{C,z,N,m,at},barred);yield 'ring';const got=K&&ramps(K);if(got)return{...K,got,W,F:p.F};
    }
  }
  return null;
}
// The link's middle line from the ring (J, square to it) to its landing (F): straight at both ends and searched for between,
// as the ring is: 2 m a station, or null
function linkLine(J,F,barred){
  const E=EXP,a={x:J.x+J.ox*1500,y:J.y+J.oy*1500},b={x:F.x-F.nx*1000,y:F.y-F.ny*1000},L=Math.hypot(b.x-a.x,b.y-a.y),K=Math.round(L/E.gap);if(K<6)return null;
  const ux=(b.x-a.x)/L,uy=(b.y-a.y)/L,H=24,W=2*H+1,ph=k=>hash3(k,Math.round(J.x),Math.round(F.y)+0x51c)*Math.PI*2,want=k=>260*Math.sin(k/K*Math.PI)*Math.sin(k/K*7+ph(1));
  const pt=(k,w)=>({x:a.x+ux*L*k/K-uy*(w-H)*E.step,y:a.y+uy*L*k/K+ux*(w-H)*E.step});
  let c=new Float64Array(W*3).fill(Infinity);c[H*3+1]=0;const from=[];
  for(let k=1;k<=K;k++){
    const n=new Float64Array(W*3).fill(Infinity),f=new Int16Array(W*3).fill(-1);
    for(let w=0;w<W;w++){
      if(Math.abs(w-H)>Math.min(k,K-k))continue;const p=pt(k,w),bad=barred(p.x,p.y,E.clearOf+40),q=((w-H)*E.step-want(k))/700;if(bad)continue;
      for(let d=0;d<3;d++){
        const w0=w-(d-1);if(w0<0||w0>=W)continue;let tx=ux-uy*(d-1)*E.step/E.gap,ty=uy+ux*(d-1)*E.step/E.gap,along=0;const l=Math.hypot(tx,ty);tx/=l;ty/=l;
        forSamplesNear(p.x,p.y,190,o=>{if(Math.hypot(o.x-p.x,o.y-p.y)<o.half+100){const s=Math.abs(o.tx*tx+o.ty*ty);if(s>.45)along=Math.max(along,(s-.45)*(roadPaths[o.ri].kind==='local'?3:6));}});
        for(let e=0;e<3;e++){const v=c[w0*3+e]+q*q+along+(d-e)*(d-e)*.55+(d!==1?.05:0);if(v<n[w*3+d]){n[w*3+d]=v;f[w*3+d]=w0*3+e;}}
      }
    }
    from.push(f);c=n;
  }
  let q=-1;for(const d of[0,1,2])if(Number.isFinite(c[H*3+d])&&(q<0||c[H*3+d]<c[q]))q=H*3+d;if(q<0)return null;
  const mid=[];for(let k=K;k>=0;k--){mid.unshift(pt(k,Math.floor(q/3)));if(k)q=from[k-1][q];}
  let P=resample([{x:J.x,y:J.y},...mid,{x:F.x,y:F.y}],100);
  const tight=Q=>{let r=Infinity;for(let i=3;i<Q.length-3;i++){const a=Q[i-3],b=Q[i],c=Q[i+3],t=Math.abs(angleWrap(Math.atan2(c.y-b.y,c.x-b.x)-Math.atan2(b.y-a.y,b.x-a.x)));r=Math.min(r,Math.hypot(c.x-a.x,c.y-a.y)/2/Math.max(t,1e-6));}return r;};
  const round=(Q,w)=>Q.map((p,i)=>{const r=Math.min(w,i,Q.length-1-i);let x=0,y=0,s=0;for(let k=-r;k<=r;k++){const f=r+1-Math.abs(k);x+=Q[i+k].x*f;y+=Q[i+k].y*f;s+=f;}return{x:x/s,y:y/s};});
  for(let t=0;t<14&&(t<2||tight(P)<E.minR+140);t++)P=round(P,3);if(tight(P)<E.minR+140)return null;
  P=round(round(resample(P,20),5),5);if(P.some(p=>barred(p.x,p.y,125)))return null;
  return withTangents(P);
}
function withTangents(P){const n=P.length;for(let i=0;i<n;i++){const a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1;P[i].tx=(b.x-a.x)/l;P[i].ty=(b.y-a.y)/l;}return P;}
// From the ring's lane l0 out to l1 beside it, `lead` stations along, round a bend of radius R and on to l2 beside the link's
// line A. q: which way along the ring it starts from. Its points as far as the link, and the link's station there (je).
function stackBend({C,m,at},i,A,q,l0,l1,l2,merge,lead,R){
  const dir=l1>0?-1:1,nm=Math.round(merge/20),kb=Math.round((R+dir*Math.abs(l2))/20),pts=[],k0=q*dir;   // kb: stations from the middle where the bend starts
  for(let k=nm+lead;k>=0;k--)pts.push(at(i+k0*(kb+k),l0+(l1-l0)*smooth01((nm+lead-k)/nm)));
  const e=C[m(i+k0*kb)],je=Math.round((R-l1)/20),T=A[je],b={x:T.x-T.ty*l2,y:T.y+T.tx*l2},a=pts[pts.length-1],h=Math.hypot(b.x-a.x,b.y-a.y)/Math.SQRT2*.5523;
  const p1={x:a.x-e.tx*k0*h,y:a.y-e.ty*k0*h},p2={x:b.x-T.tx*h,y:b.y-T.ty*h};
  for(let t=1;t<40;t++){const u=t/40,v=1-u,f0=v*v*v,f1=3*v*v*u,f2=3*v*u*u,f3=u*u*u;pts.push({x:a.x*f0+p1.x*f1+p2.x*f2+b.x*f3,y:a.y*f0+p1.y*f1+p2.y*f2+b.y*f3});}
  return{pts,je,nm,reach:kb+lead+nm};
}
// the tightest bend of a line with points 2 m apart
function tightest(P){let r=Infinity;for(let k=6;k<P.length-6;k++){const a=P[k-6],b=P[k],c=P[k+6];r=Math.min(r,120/Math.max(1e-6,Math.abs(angleWrap(Math.atan2(c.y-b.y,c.x-b.x)-Math.atan2(b.y-a.y,b.x-a.x)))));}return r;}
// The four roads of the stack at station i of the ring, for the link's line A: {out, back, right, left, span}, each {pts, z},
// or null. All are worked out going outward from the ring; those that come in are turned round at the end.
function stackRoads(J,A,F,{C,z,N,m,at},barred){   // (without a landing F: only whether the flyovers can climb here, and from how far)
  const E=EXP,{i,R}=J,G=E.climb*20,ax=(j,l)=>{const p=A[clamp(Math.round(j),0,A.length-1)];return{x:p.x-p.ty*l,y:p.y+p.tx*l};};
  const line=[];for(let k=-190;k<=190;k++)line.push({...C[m(i+k)],z:z[m(i+k)]});
  const near=(P,x,y)=>{let j=0,bd=Infinity;const n=P.length,see=k=>{const p=P[k],d=(p.x-x)**2+(p.y-y)**2;if(d<bd){bd=d;j=k;}};for(let k=0;k<n;k+=6)see(k);for(let k=Math.max(0,j-5),e=Math.min(n-1,j+5);k<=e;k++)see(k);return{p:P[j],d:Math.sqrt(bd)};};
  // heights: never under `low`, given at both ends, no steeper than a flyover may be; null if that can't be
  const heights=(low,n0,z0,n1,z1)=>{
    const n=low.length,W=8,pin=k=>k<n0?z0(k):k>=n-n1?z1(k):null,wide=low.map((_,k)=>{let h=-Infinity;for(let a=Math.max(0,k-W);a<=Math.min(n-1,k+W);a++)if(pin(a)===null)h=Math.max(h,low[a]);return h;});
    const h=wide.map((v,k)=>pin(k)??v);for(let k=1;k<n;k++)h[k]=Math.max(h[k],h[k-1]-G);for(let k=n-2;k>=0;k--)h[k]=Math.max(h[k],h[k+1]-G);
    for(let k=0;k<n;k++){const p=pin(k);if(p!==null&&h[k]>p+.5)return null;}
    const o=h.map((_,k)=>{const w=Math.max(0,Math.min(W,k-n0+1,n-n1-k));let s=0;for(let a=-w;a<=w;a++)s+=h[k+a];return s/(2*w+1);});
    for(let k=1;k<n;k++)if(Math.abs(o[k]-o[k-1])>.118*20)return null;return o;
  };
  const land=(P,w)=>P.map((p,k)=>{const a=P[Math.max(0,k-1)],b=P[Math.min(P.length-1,k+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/l,ny=(b.x-a.x)/l;let h=-Infinity;for(const s of[-w-30,-w,0,w,w+30])h=Math.max(h,terrainHeight(p.x+nx*s,p.y+ny*s));return h+E.clear+E.slab+5;});
  const free=(P,c)=>!P.some(p=>barred(p.x,p.y,c)),W=E.cw/2;
  // the two carriageways of the link: the one coming in crosses the ring first, the one going out over both
  const main=(q,under)=>{
    for(let lead=F?J.lead[q]:q<0?30:60;lead<=140;lead+=8){
      const B=stackBend({C,m,at},i,A,q,E.off-2,E.lane2,q*E.axis,E.merge2,lead,R);let pts=B.pts.slice();for(let j=B.je;j<A.length;j++)pts.push(ax(j,q*E.axis));pts=resample(pts,20);if(tightest(pts)<400)return null;
      const over=land(pts,W),n=pts.length,free0=B.nm+4;let left=false;
      pts.forEach((p,k)=>{const r=near(line,p.x,p.y),c=r.p,l=-(p.x-c.x)*c.ty+(p.y-c.y)*c.tx;if(k<free0+lead-4)return;if(Math.abs(l)<E.lane2-1)left=true;
        if(left&&r.d<E.lane2+20)over[k]=Math.max(over[k],c.z+E.over);
        if(under){const u=near(under,p.x,p.y);if(u.d<2*W+12)over[k]=Math.max(over[k],u.p.z+E.over);}});
      if(!F){const h=heights(over,free0,k=>near(line,pts[k].x,pts[k].y).p.z,0);if(!h)continue;if(!free(pts,95))return null;pts.forEach((p,k)=>p.z=h[k]);return{pts,z:h,lead};}
      for(let nd=34;nd<=54;nd+=4){
        const low=over.map((v,k)=>k>n-5-nd?-Infinity:v),h=heights(low,free0,k=>near(line,pts[k].x,pts[k].y).p.z,4,k=>terrainHeight(pts[k].x,pts[k].y));if(!h)continue;
        // nothing may cross where there is no room under it
        if(pts.some((p,k)=>k<n-9&&k>n-60&&h[k]-terrainHeight(p.x,p.y)<E.clear+E.slab+2&&forSamplesNear(p.x,p.y,190,o=>Math.hypot(o.x-p.x,o.y-p.y)<o.half+W+16)))break;
        if(!free(pts,95))return null;
        pts.forEach((p,k)=>p.z=h[k]);return{pts,z:h,reach:B.reach};
      }
    }
    return null;
  };
  const back=main(-1);if(!back)return null;const out=main(1,back.pts);if(!out)return null;if(!F)return{[-1]:back.lead,1:out.lead};
  // the right turns: off the ring's outer lane, and into the link where the heights meet
  const side=(q,M)=>{
    const lane=E.lane,l0=-(E.off+W-E.rampW/2-2),nm=Math.round(E.merge/20);
    for(let j1=60;j1<A.length-70;j1+=5){
      const B=stackBend({C,m,at},i,A,q,l0,-lane,q*lane,E.merge,4,E.Rside);if(B.je+4>j1)continue;let pts=B.pts.slice();
      for(let j=B.je;j<=j1+nm;j++)pts.push(ax(j,q*(lane+(E.axis+W-E.rampW/2-2-lane)*smooth01((j-j1)/nm))));pts=resample(pts,20);if(tightest(pts)<380)return null;
      const h=heights(land(pts,E.rampW/2),nm+3,k=>near(line,pts[k].x,pts[k].y).p.z,nm+3,k=>near(M.pts,pts[k].x,pts[k].y).p.z);if(!h||!free(pts,60))continue;
      return{pts,z:h,reach:B.reach};
    }
    return null;
  };
  const right=side(1,out),left=right&&side(-1,back);if(!left)return null;
  // the ring's stations taken up, on each side of it
  const span={1:{lo:i-out.reach-20,hi:i+back.reach+20},[-1]:{lo:i-left.reach-20,hi:i+right.reach+20}};
  for(const r of[back,left]){r.pts.reverse();r.z.reverse();}
  return{out,back,right,left,span};
}
function layRing(S,{C,z,N,m,at,got,K}){
  const E=EXP;
  const name=(S.name||'CITY')+' LOOP',put=(pts,zs,o)=>{const r={pts,z:zs,width:E.cw,kind:'expressway',raised:true,oneway:true,name,...o};measureRoad(r,roadPaths.length);r.signals=[];roadPaths.push(r);return r;};
  // side 1 is the inner carriageway, which goes the way the line does; -1 the outer, which goes back
  const ringOf=side=>{const pts=[],zs=[];for(let i=0;i<=N;i++){const k=side>0?i:N-i;pts.push(at(k,side*E.off));zs.push(z[m(k)]);}return put(pts,zs,{loop:true,side});};
  const cw={1:ringOf(1),[-1]:ringOf(-1)};cw[1].twin=cw[-1];cw[-1].twin=cw[1];for(const r of Object.values(cw))r.junctions.push({s:r.len,to:r.index,ts:0,end:true,gap:0});
  for(const a of got){
    const R=put(a.on?a.pts:a.pts.slice().reverse(),a.on?a.zs:a.zs.slice().reverse(),{kind:'ramp',ramp:true,width:E.rampW,loop:false,on:!!a.on,side:a.side,name:a.on?name:name+' EXIT',foot:E.foot}),road=cw[a.side],o=a.c.o;
    const top=a.on?R.len:0,ft=a.on?0:R.len,e=sampleRoad(R,top);let ts=0,bd=Infinity;for(let k=0;k<road.pts.length;k++){const d=Math.hypot(road.pts[k].x-e.x,road.pts[k].y-e.y);if(d<bd){bd=d;ts=road.cum[k];}}
    R.junctions.push({s:top,to:road.index,ts,end:true,gap:bd},{s:ft,to:o.index,ts:a.ts,end:true,gap:o.half});R.junctions.sort((p,q)=>p.s-q.s);
    road.junctions.push({s:ts,to:R.index,ts:top,end:false,gap:bd});o.junctions.push({s:a.ts,to:R.index,ts:ft,end:false,gap:o.half});o.junctions.sort((p,q)=>p.s-q.s);
    hashRoad(R,R.index);
  }
  if(K)layStack(K,{put,cw,S});
  for(const r of Object.values(cw))r.junctions.sort((p,q)=>p.s-q.s);
  totalRoadLen=roadPaths.reduce((a,r)=>a+(r.foreign||r.raised?0:r.len),0);
  // ---- where it is, by cells
  const add=(k,it)=>{let l=XGRID.get(k);if(!l)XGRID.set(k,l=[]);l.push(it);};
  for(const r of roadPaths)if(r.raised)for(let k=0;k<r.pts.length-1;k++){const a=r.pts[k],b=r.pts[k+1],w=r.half+40,it={r,k},done=new Set();for(const dx of[-w,0,w])for(const dy of[-w,0,w]){const q=hkey(Math.floor(((a.x+b.x)/2+dx)/E.cell),Math.floor(((a.y+b.y)/2+dy)/E.cell));if(!done.has(q)){done.add(q);add(q,it);}}}
  cw[1].masts=[];for(let i=10;i<N-8;i+=20)cw[1].masts.push({x:C[i].x,y:C[i].y,z:z[i],a:Math.atan2(C[i].ty,C[i].tx)});   // lamps on the barrier between the carriageways, every 40 m
  // ---- columns: a pair every 26 m, each moved outward or left out where a street runs under
  const ring=cw[1];ring.piers=[];const step=Math.round(E.pier/20);
  const stand=(x,y,top,own=ring)=>{if(forSamplesNear(x,y,140,q=>!roadPaths[q.ri].raised&&Math.hypot(q.x-x,q.y-y)<q.half+30))return false;for(const h of raisedHits(x,y,14))if((h.rise<E.clear&&h.z<top-6)||(own!==ring&&h.r!==own&&h.z<top+12))return false;const P={pier:true,x,y,top:top-E.slab,r:9};own.piers.push(P);for(const dx of[-20,20])for(const dy of[-20,20]){const k=hkey(Math.floor((x+dx)/E.cell),Math.floor((y+dy)/E.cell)),l=XGRID.get(k);if(!l||!l.includes(P))add(k,P);}return true;};
  for(let i=0;i<N-step/2;i+=step)for(const sd of[-1,1])for(const[di,l]of[[0,72],[0,104],[0,40],[-3,72],[3,72],[-5,72],[5,72]]){const q=at(i+di,sd*l);if(stand(q.x,q.y,z[m(i+di)]))break;}
  for(const a of got)for(let k=a.n-a.nm-1;k>4;k-=step){const q=a.pts[k];if(a.zs[k]-terrainHeight(q.x,q.y)>E.clear+E.slab+4)stand(q.x,q.y,a.zs[k]);}
  // (v25.5) under the link and the stack, clear of whatever passes below; lamps on the link's barrier
  for(const r of roadPaths)if(r.link||r.turn){r.piers=[];
    for(let k=6;k<r.pts.length-6;k+=step)for(const[dk,l]of r.link?[[0,0],[0,28],[0,-28],[-3,0],[3,0],[-5,0],[5,0]]:[[0,0],[-3,0],[3,0],[-5,0],[5,0]]){const j=clamp(k+dk,1,r.pts.length-2),a=r.pts[j-1],b=r.pts[j+1],p=r.pts[j],L=Math.hypot(b.x-a.x,b.y-a.y)||1,x=p.x-(b.y-a.y)/L*l,y=p.y+(b.x-a.x)/L*l;if(r.z[j]-terrainHeight(x,y)>E.clear+E.slab+4&&stand(x,y,r.z[j],r))break;}
    // (where a flyover is on its own, on its left parapet with one arm)
    if(r.link){r.masts=[];for(let k=24;k<r.pts.length-14;k+=20){const p=r.pts[k],b=r.pts[k+1],a=Math.atan2(b.y-p.y,b.x-p.x),x=p.x+Math.sin(a)*(r.half+2),y=p.y-Math.cos(a)*(r.half+2);if(r.z[k]-terrainHeight(x,y)>E.clear&&!raisedHits(x+Math.sin(a)*16,y-Math.cos(a)*16).some(h=>h.r!==r&&Math.abs(h.z-r.z[k])<14)&&!raisedHits(x,y,8).some(h=>h.r!==r&&h.z>r.z[k]-14&&h.z<r.z[k]+100))r.masts.push({x,y,z:r.z[k],a,one:true});}}
    if(r.link&&!r.on){for(let k=30;k<r.pts.length-14;k+=20){const p=r.pts[k],b=r.pts[k+1],a=Math.atan2(b.y-p.y,b.x-p.x),x=p.x+Math.sin(a)*E.axis,y=p.y-Math.cos(a)*E.axis,w=raisedHits(x+Math.sin(a)*E.axis,y-Math.cos(a)*E.axis).find(h=>h.r===r.twin);if(w&&Math.abs(w.z-r.z[k])<5&&!raisedHits(x,y,8).some(h=>h.r!==r&&h.r!==r.twin))r.masts.push({x,y,z:r.z[k],a});}}
  }
}
// (v25.5) the link's two carriageways and the two right turns as roads, joined to the ring, to each other and to the avenue
function layStack({out,back,right,left,F,W},{put,cw,S}){
  const E=EXP,name=(W.I?W.I.name:W.H.name)+' LINK',ring=(S.name||'CITY')+' LOOP',near=(r,x,y)=>{let s=0,d=Infinity;for(let k=0;k<r.pts.length;k++){const q=Math.hypot(r.pts[k].x-x,r.pts[k].y-y);if(q<d){d=q;s=r.cum[k];}}return{s,d};};
  const O=put(out.pts,out.z,{ramp:true,link:true,on:false,side:1,foot:E.foot,name}),B=put(back.pts,back.z,{ramp:true,link:true,on:true,side:-1,foot:E.foot,name:ring});
  const turn={kind:'ramp',ramp:true,turn:true,width:E.rampW,foot:0},R=put(right.pts,right.z,{...turn,on:false,side:1,name}),L=put(left.pts,left.z,{...turn,on:true,side:-1,name:ring});
  O.twin=B;B.twin=O;
  const meet=(r,s,o,ts,gap)=>{r.junctions.push({s,to:o.index,ts,end:true,gap});o.junctions.push({s:ts,to:r.index,ts:s,end:false,gap});r.junctions.sort((p,q)=>p.s-q.s);o.junctions.sort((p,q)=>p.s-q.s);};
  const onto=(r,end,o)=>{const e=sampleRoad(r,end?r.len:0),n=near(o,e.x,e.y);meet(r,end?r.len:0,o,n.s,n.d);};
  onto(O,0,cw[1]);onto(B,1,cw[1]);onto(R,0,cw[-1]);onto(R,1,O);onto(L,0,B);onto(L,1,cw[-1]);
  for(const[r,end]of[[O,1],[B,0]]){const e=sampleRoad(r,end?r.len:0),o=F.o,q=nearestRoadSample(e.x,e.y,o.half+60,o.index);meet(r,end?r.len:0,o,q?q.s:F.s,o.half);}
  for(const r of[O,B])hashRoad(r,r.index);
}
// The raised roads at a point: [{r, s, l (across), z (its road bed), g (the land), rise, solid (nothing passes under)}]
function raisedHits(x,y,pad=0){
  const L=XGRID.get(hkey(Math.floor(x/EXP.cell),Math.floor(y/EXP.cell)));if(!L)return NONE;let out=null;
  for(const it of L){if(it.pier)continue;const{r,k}=it,a=r.pts[k],b=r.pts[k+1],dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy||1,t=((x-a.x)*dx+(y-a.y)*dy)/L2;if(t<-.12||t>1.12)continue;
    const len=Math.sqrt(L2),l=(-(x-a.x)*dy+(y-a.y)*dx)/len;if(Math.abs(l)>r.half+pad)continue;
    const u=clamp(t,0,1),z=r.z[k]+(r.z[k+1]-r.z[k])*u,h=out&&out.find(o=>o.r===r);
    if(h){if(Math.abs(l)<Math.abs(h.l)){h.l=l;h.z=z;h.s=r.cum[k]+len*u;h.k=k;}}else(out||(out=[])).push({r,s:r.cum[k]+len*u,l,z,k});}
  if(!out)return NONE;const g=terrainHeight(x,y);for(const h of out){h.g=g;h.rise=h.z-g;h.solid=h.rise<EXP.clear;}return out;
}
const NONE=[];
// the one you are on at height z; without a height, only a ramp's solid part (there is nothing under it)
function raisedAt(x,y,z){
  let best=null;for(const h of raisedHits(x,y,EXP.wall)){if(h.r.foot&&h.rise<1.5&&h.s>h.r.len-h.r.foot===!h.r.on)continue;if(z===undefined?h.solid:(h.solid||z>h.z-16))if((z===undefined||h.z<z+16||h.solid)&&(!best||h.z>best.z))best=h;}
  return best;
}
// its bed at s along it; and a place on one near a point, for traffic (as roadSpotNear, which only knows the streets)
export function raisedZ(r,s){s=clamp(s,0,r.len);const c=r.cum;let lo=0,hi=c.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m;}return r.z[lo]+(r.z[hi]-r.z[lo])*(s-c[lo])/(c[hi]-c[lo]||1);}
export function raisedSpotNear(x,y,minD,maxD,rng,tries,filter){
  if(!XGRID.size)return null;const R=roadPaths.filter(r=>r&&r.raised&&(r.loop||r.link));if(!R.length)return null;
  for(let i=0;i<tries;i++){const r=R[Math.floor(rng()*R.length)],e=r.loop?0:900,s=e+rng()*(r.len-2*e),p=sampleRoad(r,s),d=Math.hypot(p.x-x,p.y-y);if(d>minD&&d<maxD&&(!filter||filter(r,p,s)))return{r,s,p};}
  return null;
}
// The road somebody at (x,y,z) is on or nearest to: the raised one if they are up there, else a street. {ri, s, x, y}
export function roadHere(x,y,z,rad=300){
  const h=XGRID.size&&z!==undefined?raisedAt(x,y,z):null;if(h&&h.r.index!==undefined&&(h.rise>6||h.r.loop)){const p=sampleRoad(h.r,h.s);return{ri:h.r.index,s:h.s,x:p.x,y:p.y};}
  return nearestRoadSample(x,y,rad);
}
// Is there a raised road over (or its columns in) a rectangle?
function raisedOver(x,y,w,h,margin){
  if(!XGRID.size)return false;const m=margin+80;
  for(let gx=Math.floor((x-m)/EXP.cell);gx<=Math.floor((x+w+m)/EXP.cell);gx++)for(let gy=Math.floor((y-m)/EXP.cell);gy<=Math.floor((y+h+m)/EXP.cell);gy++){const L=XGRID.get(hkey(gx,gy));if(L)for(const it of L){if(it.pier)continue;const a=it.r.pts[it.k],dx=Math.max(x-a.x,0,a.x-(x+w)),dy=Math.max(y-a.y,0,a.y-(y+h)),R=it.r.half+EXP.wall+margin;if(dx*dx+dy*dy<R*R)return true;}}
  return false;
}
// Walls: the parapets, unless the way on is another raised road at the same level (a ramp leaving); under it, a ramp's solid
// part and the columns
function raisedBlocked(x,y,r,z){
  const L=XGRID.get(hkey(Math.floor(x/EXP.cell),Math.floor(y/EXP.cell)));if(!L)return false;
  for(const p of L)if(p.pier&&z<p.top&&Math.hypot(p.x-x,p.y-y)<p.r+r)return true;
  const H=raisedHits(x,y,EXP.wall+r);if(!H.length)return false;
  for(const h of H){
    if(h.rise<5||z>h.z+EXP.kerb+4)continue;
    if(z<=h.z-16){if(h.solid&&z<h.z-7)return true;continue;}
    const edge=Math.abs(h.l)-h.r.half;if(edge<-r)continue;
    // past the edge: is there road there? (a car is as wide as r; look that far out)
    const a=h.r.pts[h.k],b=h.r.pts[h.k+1],len=Math.hypot(b.x-a.x,b.y-a.y)||1,sg=Math.sign(h.l),d=Math.max(2,r+edge+1);
    const ox=x-(b.y-a.y)/len*sg*Math.max(2,d-Math.max(0,edge)),oy=y+(b.x-a.x)/len*sg*Math.max(2,d-Math.max(0,edge));
    if(H.some(o=>o!==h&&Math.abs(o.z-h.z)<12&&Math.abs(o.l)<=o.r.half)&&raisedHits(ox,oy,0).some(o=>o.r!==h.r&&Math.abs(o.z-h.z)<12))continue;
    if(H.some(o=>o!==h&&Math.abs(o.z-h.z)<12&&Math.abs(o.l)<=o.r.half-r))continue;
    return true;
  }
  return false;
}
// ---- tunnels (v25.2): an overpass upside down ------------------------------------------------------
// A main road goes down an open ramp, under the streets that crossed it, and up again. The ground's own height never
// changes: the road has a level of its own below it. On a ramp the road is all there is; over the covered part (`lid`,
// from sa to sb) z says whether you are in the tunnel or in the street above. r.tunnels: on the road that goes down.
export const TUN={clear:48,slab:9,ramp:640,steep:.125,lids:[3000,2400,1800,1200,700],wall:4,kerb:9,step:20,cell:200,apart:2600};
function placeTunnels(S){
  const most=S.metro?3:S.kind==='city'?2:0;if(!most)return;const cand=[];
  for(const r of roadPaths){
    if(r.foreign||(r.kind!=='avenue'&&r.kind!=='boulevard')||r.len<2*TUN.ramp+900)continue;
    // what touches it, and where along it: {o, lo, hi, end}
    const hits=new Map();for(let s=0;s<=r.len;s+=20){const p=sampleRoad(r,s);forSamplesNear(p.x,p.y,r.half+95,q=>{if(q.ri===r.index)return;const o=roadPaths[q.ri];if(Math.hypot(q.x-p.x,q.y-p.y)>r.half+q.half+30)return;
      let l=hits.get(q.ri);if(!l)hits.set(q.ri,l=[]);let h=l.find(e=>s-e.hi<200);if(!h)l.push(h={o,lo:s,hi:s,t:q.s,end:false});h.hi=s;if(q.s<120||q.s>o.len-120)h.end=true;});}
    const at=[...hits.values()].flat();
    // (found as far as both roads' halves reach; a street that crosses about square is only as wide as itself)
    for(const h of at){const w=h.hi-h.lo;if(w<2*(r.half+h.o.half)+100){const c=(h.lo+h.hi)/2,k=h.o.half+30;h.lo=Math.max(h.lo,c-k);h.hi=Math.min(h.hi,c+k);}}
    const free=(s,e)=>!at.some(h=>h.hi>s-40&&h.lo<e+40)&&!(r.overs||[]).some(F=>F.s0-80<e&&F.s1+80>s);
    let made=-1e9;for(let s=80;s<r.len-2*TUN.ramp-780;s+=100){if(!free(s,s+TUN.ramp))continue;
      for(const lid of TUN.lids){const a=s+TUN.ramp,b=a+lid,e=b+TUN.ramp;if(e>r.len-80||!free(b,e)||(r.overs||[]).some(F=>F.s0<b&&F.s1>a))continue;
        const X=at.filter(h=>h.hi>a&&h.lo<b);if(!X.length||X.some(h=>h.end||h.o.foreign||onRamp(h.o,h.t,200)||h.lo<a+30||h.hi>b-30||h.hi-h.lo>320))continue;
        const m=sampleRoad(r,(a+b)/2),p0=sampleRoad(r,a);if(inRect(m.x,m.y,airport,1400)||!inRect(m.x,m.y,UNIT.box,-1400))continue;
        let ok=true,lo=Infinity,hi=-Infinity;for(let t=s;ok&&t<=e;t+=50){const c=sampleRoad(r,t),z=terrainHeight(c.x,c.y);lo=Math.min(lo,z);hi=Math.max(hi,z);if(Math.abs(c.tx*p0.ty-c.ty*p0.tx)>.14||raisedOver(c.x-r.half,c.y-r.half,2*r.half,2*r.half,40)||railBlocked(c.x-r.half-40,c.y-r.half-40,2*r.half+80,2*r.half+80))ok=false;}
        if(!ok||hi-lo>30)continue;
        cand.push({r,s,a,b,e,X,x:m.x,y:m.y,town:inRect(m.x,m.y,dtBox,0),h:hash3(Math.round(m.x),Math.round(m.y),SEED_NUM%99991+0x7e)});break;}}
  }
  cand.sort((p,q)=>q.town-p.town||q.X.length-p.X.length||p.h-q.h||p.x-q.x||p.y-q.y);const got=[];
  for(const c of cand){
    if(got.length>=most)break;const{r,s,a,b,e}=c;
    if(got.some(g=>Math.hypot(g.x-c.x,g.y-c.y)<TUN.apart||g.r===r||g.X.some(h=>h.o===r||c.X.some(k=>k.o===h.o))||c.X.some(h=>h.o===g.r)))continue;
    const n=Math.round((e-s)/TUN.step),step=(e-s)/n,F={s0:s,s1:e,sa:a,sb:b,half:r.half,hw:r.half+TUN.wall,x:c.x,y:c.y,step,pts:[],rad:(e-s)/2+r.half+10,id:UNIT.num*16+got.length};
    for(let k=0;k<=n;k++){const q=sampleRoad(r,s+step*k);let g=terrainHeight(q.x,q.y),low=g;for(const l of[-r.half,r.half])low=Math.min(low,terrainHeight(q.x-q.ty*l,q.y+q.tx*l));F.pts.push({x:q.x,y:q.y,tx:q.tx,ty:q.ty,g,low,z:g});}
    // under the lid the bed is one even slope, low enough everywhere; the ramps come up from it
    const P=F.pts,ka=Math.round(TUN.ramp/step),kb=n-ka,line=k=>P[ka].low+(P[kb].low-P[ka].low)*(k-ka)/(kb-ka);let drop=0;for(let k=ka;k<=kb;k++)drop=Math.max(drop,line(k)-P[k].low);
    drop+=TUN.clear+TUN.slab;for(let k=0;k<=n;k++){const u=k<ka?k/ka:k>kb?(n-k)/ka:1;P[k].z=P[k].g+(line(k)-drop-P[k].g)*eased(u);}
    if(P.some((q,k)=>k&&Math.abs(q.z-P[k-1].z)>TUN.steep*step))continue;
    F.ka=ka;F.kb=kb;got.push(c);(r.tunnels||(r.tunnels=[])).push(F);
    for(const h of c.X){const o=h.o,q=sampleRoad(r,(h.lo+h.hi)/2),R=o.half+r.half+80;(o.apart||(o.apart=[])).push({o:r,x:q.x,y:q.y,R,under:true});
      r.junctions=r.junctions.filter(j=>!(j.to===o.index&&j.s>a&&j.s<b));o.junctions=o.junctions.filter(j=>!(j.to===r.index&&j.ts>a&&j.ts<b));}
    const cells=new Set();for(const q of P)for(const i of[-1,0,1])for(const k of[-1,0,1])cells.add(hkey(Math.floor((q.x+i*F.hw)/TUN.cell),Math.floor((q.y+k*F.hw)/TUN.cell)));
    for(const k of cells){let l=TGRID.get(k);if(!l)TGRID.set(k,l=[]);l.push(F);}
  }
}
// The strip of green over a tunnel, where the carriageway was: trees down the middle, clear of the streets that cross
function greenLids(){
  for(const r of roadPaths)for(const F of r.tunnels||[]){const g=rngFactory(seedOf(UNIT.num,0x6a11+(F.id&15)));
    for(let s=F.sa+70;s<F.sb-50;s+=95+g()*50){const p=sampleRoad(r,s),l=(g()-.5)*r.half,x=p.x-p.ty*l,y=p.y+p.tx*l,rad=10+g()*7;if(!onOtherRoad(x,y,r.index,34))trees.push({x,y,r:rad});}}
}
// The tunnel at a point: {F, s (from its mouth), l (across), z (its road bed), g (the ground), deep, lid (there is a street above)}
function tunnelAt(x,y,pad=0){
  const L=TGRID.get(hkey(Math.floor(x/TUN.cell),Math.floor(y/TUN.cell)));if(!L)return null;
  for(const F of L){
    const P=F.pts,m=P[P.length>>1];let k=clamp(Math.round((P.length-1)/2+((x-m.x)*m.tx+(y-m.y)*m.ty)/F.step),0,P.length-1),al=0;
    for(let i=0;i<4;i++){al=(x-P[k].x)*P[k].tx+(y-P[k].y)*P[k].ty;const d=Math.round(al/F.step);if(!d||k+d<0||k+d>=P.length)break;k+=d;}
    const a=P[k],l=-(x-a.x)*a.ty+(y-a.y)*a.tx;if(Math.abs(l)>F.hw+pad)continue;
    const s=k*F.step+al;if(s<0||s>F.s1-F.s0)continue;
    const i=Math.min(P.length-2,Math.floor(s/F.step)),t=s/F.step-i,z=P[i].z+(P[i+1].z-P[i].z)*t,g=P[i].g+(P[i+1].g-P[i].g)*t;
    return{F,s,l,z,g,deep:g-z,lid:s>=F.ka*F.step&&s<=F.kb*F.step};
  }
  return null;
}
const inTunnel=(T,z)=>!T.lid||(z!==undefined&&z<T.g-18);
// Walls: a ramp's sides from below, the parapet round it from the street, and the tunnel's own
function tunnelBlocked(x,y,r,z){
  const T=tunnelAt(x,y,r);if(!T||T.deep<4)return false;const e=Math.abs(T.l)-T.F.hw;
  if(z<T.g-6||(!T.lid&&z<T.z+7))return e>-r;                                  // down there
  if(z>T.g+TUN.kerb+8)return false;
  if(!T.lid)return true;                                                    // over a ramp: the parapet stops you at its edge
  return Math.min(Math.abs(T.s-T.F.ka*T.F.step),Math.abs(T.s-T.F.kb*T.F.step))<r&&e<0;   // over a portal
}
// Walls: the parapets, for whoever is up there; the ramps' sides, for whoever is in the street
function overBlocked(x,y,r,z){
  if(tunnelBlocked(x,y,r,z)||raisedBlocked(x,y,r,z))return true;
  const O=overAt(x,y,r);if(!O||O.rise<4||z>O.z+OVER.kerb+1)return false;
  const e=Math.abs(O.l)-O.F.hw;if(O.open&&z<=O.z-16)return false;
  return Math.abs(e)<r||(e<0&&z<O.z-7);
}
// (on an overpass's ramp there's nothing underneath: the ground there is its road; under the open deck it is the street)
const physGround=(x,y)=>{if(XGRID.size){const R=raisedAt(x,y);if(R)return R.z;}const T=tunnelAt(x,y);if(T&&!T.lid)return T.z;const O=overAt(x,y);return O&&!O.open&&O.rise>0?O.z:terrainHeight(x,y)+rampHeight(x,y);};
const groundZ=(x,y)=>physGround(x,y)+surfaceOffset(x,y);
// Rooftops count as ground for a car that is already up there (or arriving from above).
const BGRID=200;
function buildBuildingGrid(){
  bgrid.clear();
  for(const b of buildings)gridBuilding(bgrid,b);
}
function gridBuilding(G,b){for(let gx=Math.floor(b.x/BGRID);gx<=Math.floor((b.x+b.w)/BGRID);gx++)for(let gy=Math.floor(b.y/BGRID);gy<=Math.floor((b.y+b.h)/BGRID);gy++){const k=hkey(gx,gy);let a=G.get(k);if(!a)G.set(k,a=[]);a.push(b);}}
export function buildingsNear(x,y,r,fn){const seen=new Set(),g0=Math.floor((x-r)/BGRID),g1=Math.floor((x+r)/BGRID),h0=Math.floor((y-r)/BGRID),h1=Math.floor((y+r)/BGRID);
  for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const a=bgrid.get(hkey(gx,gy));if(a)for(const b of a)if(!seen.has(b)){seen.add(b);fn(b);}}}
export const isShop=b=>!!(b.store||b.gasShop||b.model==='diner');
export function shopDoor(b,x,y){const s=b.front??0,cl=(v,a,l)=>Math.max(a+6,Math.min(a+l-6,v));
  return s===0?{x:cl(x,b.x,b.w),y:b.y-8}:s===1?{x:cl(x,b.x,b.w),y:b.y+b.h+8}:s===2?{x:b.x-8,y:cl(y,b.y,b.h)}:{x:b.x+b.w+8,y:cl(y,b.y,b.h)};}
// the shop whose door is within reach of a point
function roofAt(x,y){const a=bgrid.get(hkey(Math.floor(x/BGRID),Math.floor(y/BGRID)));if(a)for(const b of a)if(x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h&&(!b.wings||wingOver(b,x,y)))return b;return null;}
function playerGround(x,y,z){
  const T=stationSurface(x,y,z);if(T)return{g:T.g,surf:0,roof:null,ceil:T.ceil,conv:T.conv,station:T};
  if(z!==undefined){const D=istDeckZ(x,y);if(D!==null&&z>D-16)return{g:D,surf:0,roof:null};}   // on an interstate bridge (under it, the road below)
  if(XGRID.size){const R=raisedAt(x,y,z);if(R)return{g:R.z,surf:2.9,roof:null,raised:R.r};   // (v25.4) up on the expressway or a ramp
    let c=Infinity;for(const h of raisedHits(x,y))if(h.z>z)c=Math.min(c,h.z-EXP.slab);if(c<Infinity&&!overAt(x,y)&&!tunnelAt(x,y))return{g:physGround(x,y),surf:surfaceOffset(x,y),roof:null,ceil:c};}
  { const T=tunnelAt(x,y);if(T&&inTunnel(T,z))return{g:T.z,surf:2.26+.68*clamp(1-Math.abs(T.l)/T.F.half,0,1),roof:null,tunnel:true,...(T.lid?{ceil:T.z+TUN.clear}:{})}; }   // (v25.2)
  { const O=overAt(x,y);if(O&&O.rise>0){if(!O.open||z===undefined||z>O.z-16)return{g:O.z,surf:2.26+.68*clamp(1-Math.abs(O.l)/O.F.half,0,1),roof:null,over:true};
    return{g:physGround(x,y),surf:surfaceOffset(x,y),roof:null,ceil:O.z-OVER.slab}; } }   // (v25.1) on an overpass, or in the street under it
  const b=roofAt(x,y);
  if(b&&b.deck){const S=deckSurface(b,x,y,z);return{g:S.g,surf:0,roof:S.g>b.base+1?b:null,ceil:S.ceil};}
  if(b){const w=wingOver(b,x,y);if(z>w.top-6)return{g:w.top+1.3,surf:0,roof:b};
    if(w.over&&z!==undefined&&z<w.z0)return{g:physGround(x,y),surf:surfaceOffset(x,y),roof:null,ceil:w.z0};}   // (v25.6) in the passage to a courtyard
  { const t=stepTop(x,y);if(t!==null){const g=physGround(x,y),sf=surfaceOffset(x,y);if(t>g+sf)return{g:t,surf:0,roof:null,step:true};return{g,surf:sf,roof:null};} }   // (v21.25) up an entrance's steps (above the sidewalk)
  return{g:physGround(x,y),surf:surfaceOffset(x,y),roof:null};
}

// ---- drive-in parking decks: a single-helix multi-storey car park -----------------
// In the deck's own frame u runs along the street side (0..L) and v away from the street
// (0..W). A core wall splits it into two lanes between turn zones at each end. Lane A
// (street side) is flat on every level; lane B is a ramp that climbs one floor toward
// u=0, so a lap — along A, round the far turn, up B, round the near turn — goes up a
// level. The gate is in the street wall of lane A on the ground floor.
const DECK_FH=40,DECK_T=140,DECK_WALL=8,DECK_CORE=12,DECK_SLAB=3,DECK_STEP=12;
function deckUV(b,x,y){const D=b.deck,dx=x-D.ox,dy=y-D.oy;return{u:dx*D.ux+dy*D.uy,v:dx*D.vx+dy*D.vy};}
function deckXY(b,u,v){const D=b.deck;return{x:D.ox+u*D.ux+v*D.vx,y:D.oy+u*D.uy+v*D.vy};}
// heights of every surface you can stand on at (u,v), lowest first
function deckLevels(b,u,v){
  const D=b.deck,out=[];
  if(v>D.W/2&&u>DECK_T&&u<D.L-DECK_T){const f=(D.L-DECK_T-u)/(D.L-2*DECK_T);for(let k=0;k<D.n;k++)out.push(b.base+(k+f)*DECK_FH);}
  else for(let k=0;k<=D.n;k++)out.push(b.base+k*DECK_FH);
  return out;
}
// the surface under something at height z (it can be up to a step above, to climb a ramp)
// and the underside of the one above it
function deckSurface(b,x,y,z){
  const{u,v}=deckUV(b,x,y),L=deckLevels(b,u,v);let i=0;
  while(i+1<L.length&&L[i+1]<=z+DECK_STEP)i++;
  return{g:L[i]+(i===L.length-1&&L[i]>=b.top-1?1.3:0),ceil:i+1<L.length?L[i+1]-DECK_SLAB:Infinity,level:i};
}
// walls inside and around a deck, for something of radius r at height z
function deckBlocked(b,x,y,z,r,big=false){
  const D=b.deck,{u,v}=deckUV(b,x,y);
  if(z>b.top+8)return false;                                              // above it all
  if(u>DECK_T-r&&u<D.L-DECK_T+r&&Math.abs(v-D.W/2)<DECK_CORE/2+r)return true;   // the core wall
  if(u>DECK_WALL+r&&u<D.L-DECK_WALL-r&&v>DECK_WALL+r&&v<D.W-DECK_WALL-r)return false;
  return big||!(z<b.base+DECK_FH*.5&&u>D.g0+r&&u<D.g1-r&&v<D.W/2);          // outer walls, except the gate
}
// Something solid at (x,y) for a body of half-size hl×hw whose floor is at z: a building
// below its roofline, or a deck's walls. `margin` is how far below the roof still counts.
// plain: only ordinary buildings, so that a deck or a station beside one doesn't hide it (v23.6).
function solidAt(x,y,hl,hw,z,margin=2,big=false,plain=false){
  const r=Math.max(hl,hw)*.78,a0=Math.floor((x-r-25)/BGRID),a1=Math.floor((x+r+25)/BGRID),c0=Math.floor((y-r-25)/BGRID),c1=Math.floor((y+r+25)/BGRID);
  for(let gx=a0;gx<=a1;gx++)for(let gy=c0;gy<=c1;gy++){const l=bgrid.get(hkey(gx,gy));if(!l)continue;
    for(const b of l){if(x<b.x-r-25||x>b.x+b.w+r+25||y<b.y-r-25||y>b.y+b.h+r+25)continue;
      if(entranceBlocked(b,x,y,r,z,margin))return b;   // (v21.25) a porch's glass, columns, posts
      if(b.wings){for(const w of b.wings)if(z<w.top-margin&&(!w.over||z>w.z0-35)&&wingDist(w,x,y)<r)return b;continue;}
      const cx=clamp(x,b.x,b.x+b.w),cy=clamp(y,b.y,b.y+b.h);if(Math.hypot(x-cx,y-cy)>=r)continue;
      if(b.hollow||(plain&&b.deck))continue;   // (a station hall: its walls are the station's)
      if(b.deck?deckBlocked(b,x,y,z,r,big):z<b.top-margin)return b;}}
  return plain?null:stationBlocked(x,y,z,r);
}

const TYPES={
  // real widths (a compact is 1.8 m across, a bus 2.55 m); lengths were already right
  compact:{label:'Compact',class:'CITY CAR',max:290,acc:235,turn:2.55,mass:1,color:'#d6dce0',length:42,width:18,cruise:150},
  sport:{label:'Sports Coupe',class:'SPORT',max:410,acc:330,turn:2.9,mass:.8,color:'#e36a50',length:46,width:19,cruise:175},
  pickup:{label:'Pickup',class:'PICKUP TRUCK',max:270,acc:205,turn:2.05,mass:1.25,color:'#c79b5c',length:53,width:20,cruise:140},
  van:{label:'Delivery Van',class:'VAN',max:255,acc:190,turn:1.95,mass:1.35,color:'#e9e2d1',length:55,width:20.5,cruise:130},
  truck:{label:'Box Truck',class:'HEAVY TRUCK',max:205,acc:135,turn:1.45,mass:2.2,color:'#7ca8a0',length:75,width:24.5,cruise:115},
  bus:{label:'City Bus',class:'TRANSIT',max:190,acc:125,turn:1.25,mass:2.6,color:'#d6b25c',length:120,width:25.5,cruise:105},
  tow:{label:'Tow Truck',class:'RECOVERY',max:240,acc:170,turn:1.8,mass:2,color:'#e0a530',length:64,width:24,cruise:160},
  plane:{label:'Meridian Skyhopper',class:'SINGLE-ENGINE AIRCRAFT',max:520,acc:170,turn:1.15,mass:1.5,color:'#e2e7e8',length:83,width:110,cruise:0},
  // a light business jet, 15 m long, 13.5 m span; and a five-seat helicopter, 11 m long, 10 m rotor
  jet:{label:'Meridian Swift',class:'BUSINESS JET',max:1150,acc:150,turn:.85,mass:3,color:'#eef0f0',length:150,width:136,cruise:0},
  heli:{label:'Meridian Kestrel',class:'HELICOPTER',max:340,acc:160,turn:1.7,mass:1.4,color:'#c23b32',length:110,width:26,cruise:0},
  // (v20.2) the experimental warp-drive test aircraft: 17 m, 9 m across its delta, 2,048 km/h (v20.4).
  // There's one, always, on the apron at Port Meridian's airport, and nowhere else.
  interceptor:{label:'Meridian Interceptor',class:'EXPERIMENTAL WARP DRIVE',max:5689,acc:900,turn:1.15,mass:3,color:'#1f252c',length:170,width:90,cruise:0}
};
// Aircraft. Their height is v.alt above the ground (or the roof) under them; fixed-wing ones
// have a throttle lever (v.thr, set with W/S and left there). Speeds in units/s, rates per second.
//   lever: throttle travel per second · lift: speed where SPACE climbs · stall: below it you sink
//   climb/dive: vertical rates · ceiling: highest above the ground · drag: slowing toward the lever
// the black business jets are another model: the Meridian Shadow, about 620 km/h flat out against the
// Swift's 414 (same airframe, so everything else that knows 'jet' still holds). Told apart by paint,
// which every client already has, so prediction and the server agree.
export const JET_DARK='#2b343b';
export const FAST_JET={...TYPES.jet,label:'Meridian Shadow',class:'FAST BUSINESS JET',max:1722,acc:290};
export const specOf=v=>v.type==='jet'&&v.color===JET_DARK?FAST_JET:TYPES[v.type];
const AIR=new Set(['plane','jet','heli','interceptor']),WINGS=new Set(['plane','jet','interceptor']);
const AIR_SPEC={
  plane:{lever:.5,lift:110,stall:90,climb:72,dive:78,ceiling:2500,drag:55,r:30},
  jet:{lever:.35,lift:250,stall:200,climb:118,dive:125,ceiling:3800,drag:70,r:40},
  heli:{climb:62,dive:70,ceiling:2500,r:28},
  // (it sheds speed hard when you pull the lever back: a warp field, not a turbine. Below 200 m over the
  // ground the field stays furled (v20.4): it flies like the black jet, up to its 620 km/h at its pull; above
  // that it opens up to 2,048 km/h. Dropping below 200 m keeps whatever speed you have.)
  interceptor:{lever:.45,lift:260,stall:210,climb:320,dive:340,ceiling:3900,drag:1300,r:40,low:{h:2000,max:FAST_JET.max,acc:FAST_JET.acc}}
};
const ALT_MAX=4000;   // the snapshot carries altitude in eighths of a unit in 16 bits
const PAINT=['#e0e4e0','#b5c2c2','#d16b58','#5c8490','#d3b66e','#738b82','#a2a5ab','#2f3a40','#8a4b5c','#3d6e5a'];
// Runtime vehicles (traffic, police, cars people drive): ids come from the owner's allocator.
function addVehicle(type,x,y,a=0,color=null){
  const v={id:vehIdAlloc?vehIdAlloc():nextVehicleId++,type,x,y,a,speed:0,vx:0,vy:0,steer:0,throttle:0,alt:0,occupied:false,color:color||TYPES[type].color,wheel:0,damage:0,ai:null,bumpCooldown:0};
  vehicles.push(v);vehicleById.set(v.id,v);return v;
}
// (v24.8) Which body a vehicle has, as a number from 0 to 255 for the client to choose by (bodyIndex, vehicle-shapes.js): one it
// was given (v.shape: a car from the garage), or worked out from what it is, so that it is the same whenever it is looked at.
// 0 is the first body of its type. Nothing here depends on it.
function bodyNumber(v){if(v.shape!==undefined)return v.shape&255;let h=Math.imul((v.pk??v.id)+1,0x9e3779b1);h^=h>>>15;h=Math.imul(h,0x85ebca6b);h^=h>>>13;return h&255;}
// Parked cars belong to a unit: every side knows where they are from the seed. They become
// real vehicles (dormant until touched) when the unit loads.
function parkCar(type,x,y,a,color,extra){const c={pk:idBase(UNIT.num)*ID_SPAN+PARKED.length,type,x,y,a,color:color||TYPES[type].color,...extra};PARKED.push(c);return c;}
function vehCircles(v){
  const s=TYPES[v.type];if(AIR.has(v.type))return[{x:v.x,y:v.y,r:AIR_SPEC[v.type].r}];
  const r=s.width*.55,n=Math.max(1,Math.round(s.length/(s.width*1.1))),span=s.length/2-r,out=[],B=v.rb,ox=B?B.u[0]*s.width*.35:0,oy=B?B.u[1]*s.width*.35:0;   // (v25.15: lying on its side, it lies beside its floor)
  for(let i=0;i<n;i++){const t=n===1?0:-span+2*span*i/(n-1);out.push({x:v.x+ox+Math.cos(v.a)*t,y:v.y+oy+Math.sin(v.a)*t,r});}
  return out;
}
function seedParked(S){
  const kerb=S.kind==='city'?22:S.kind==='town'?10:S.kind==='village'?4:3;
  let placed=0,tries=0;
  while(placed<kerb&&tries<kerb*40){
    tries++;const rp=randomRoadPoint();if(!rp)break;const{r,s}=rp;if(r.width<90||s<50||s>r.len-50||onRamp(r,s,40))continue;
    const type=pick(['compact','compact','sport','pickup','van']),p=sampleRoad(r,s),side=rand()<.5?1:-1,off=(halfAt(r,s)-TYPES[type].width/2-3)*side,x=p.x-p.ty*off,y=p.y+p.tx*off;
    if(onOtherRoad(x,y,r.index,16)||hitBuilding(x,y,26,14)||inRect(x,y,airport,30)||PARKED.some(o=>Math.hypot(o.x-x,o.y-y)<70))continue;
    parkCar(type,x,y,side>0?Math.atan2(p.ty,p.tx):Math.atan2(-p.ty,-p.tx),pick(PAINT));placed++;
  }
  if(yard.w>0&&rand()<.6){   // a row of work vans by the yard gate
    for(let t=0;t<30;t++){
      const x=yard.x+80+rand()*(yard.w-160),y0=yard.y+60;
      if(!rectClearOfRoads(x-16,y0,32,6*70,6)||overlapsBuilding(x-16,y0,32,6*70,6))continue;
      for(let i=0,y=y0;i<6;i++){const type=i%3===0?'truck':'van',l=TYPES[type].length+1;parkCar(type,x,y+l/2,Math.PI/2);y+=l+7;}break;   // (v25.0) spaced by their own lengths: a truck and a van overlapped
    }
  }
  if(airport.w>0){
    // where the plan parks them: light aircraft and business jets on the apron, noses toward the
    // taxiway, and (at an international airport) jets at the piers' stands; the runways are clear
    const out=airport.flip?Math.PI/2:-Math.PI/2,head={out,in:-out,e:0,w:Math.PI};
    // (v20.2) Port Meridian's own airport keeps the Meridian Interceptor on its first jet stand
    const xp=S.spawn?UNIT.S.air.spots.find(q=>q.type==='jet'):null;
    for(const q of UNIT.S.air.spots){const p=apR(q.dx,q.dy);
      if(q===xp){parkCar('interceptor',p.x,p.y,head[q.a],TYPES.interceptor.color,{xp:true});continue;}
      parkCar(q.type,p.x,p.y,head[q.a],q.type==='jet'?pick(['#eef0f0','#e8e4da','#dfe6ea',JET_DARK],rand):pick(['#e2e7e8','#e9e2d1','#d9e1e6','#f0e6c8'],rand));}
    for(const[k,P]of airport.pads.entries()){if(k===0||rand()<.85)parkCar('heli',P.x+P.w/2,P.y+P.h/2,Math.PI/2,pick(['#c23b32','#2f5d8a','#e8c547','#eef0f0','#2f3a40','#3f7a52'],rand));}
  }
  const lot=S.spawn&&airport.lot&&LOTS.find(l=>l.airport);
  if(lot&&lot.stalls.length>2){
    // you've just got back to town: standing by your car in the airport car park. Your coupe takes
    // the stall nearest the drive; the stall beside it is left clear for you to stand in.
    const g=airport.lotGate,sorted=lot.stalls.slice().sort((p,q)=>Math.hypot(p.x-g.x,p.y-g.y)-Math.hypot(q.x-g.x,q.y-g.y));
    const st=sorted[0],nb=sorted.find(q=>q!==st&&Math.abs(Math.hypot(q.x-st.x,q.y-st.y)-27)<3)||sorted[1];
    // you stand at the driver's door; nothing else parked within reach, so E gets you your own car
    const sx=st.x+(nb.x-st.x)*.8,sy=st.y+(nb.y-st.y)*.8;
    for(let i=PARKED.length-1;i>=0;i--)if(Math.hypot(PARKED[i].x-st.x,PARKED[i].y-st.y)<20||Math.hypot(PARKED[i].x-sx,PARKED[i].y-sy)<75)PARKED.splice(i,1);
    PARKED.forEach((c,k)=>c.pk=idBase(UNIT.num)*ID_SPAN+k);
    const car=parkCar('sport',st.x,st.y,st.a,'#e36a50',{spawn:true});SPAWN.pk=car.pk;
    SPAWN.x=sx;SPAWN.y=sy;SPAWN.a=Math.atan2(st.y-sy,st.x-sx);   // facing your car
  }else if(S.spawn){
    // (no airport car park) the player starts on a downtown sidewalk with a sports coupe at the kerb
    const sp=nearestRoadSample(dtBox.x+dtBox.w/2,dtBox.y+dtBox.h/2,900),r=roadPaths[sp.ri],p=sampleRoad(r,sp.s);
    const sh=halfAt(r,sp.s);SPAWN.x=p.x-p.ty*(sh+14);SPAWN.y=p.y+p.tx*(sh+14);SPAWN.a=Math.atan2(p.ty,p.tx);
    const s2=clamp(sp.s+60,0,r.len),q=sampleRoad(r,s2),ko=halfAt(r,s2)-TYPES.sport.width/2-3,cx=q.x-q.ty*ko,cy=q.y+q.tx*ko;
    for(let i=PARKED.length-1;i>=0;i--)if(Math.hypot(PARKED[i].x-cx,PARKED[i].y-cy)<80)PARKED.splice(i,1);
    PARKED.forEach((c,k)=>c.pk=idBase(UNIT.num)*ID_SPAN+k);
    const car=parkCar('sport',cx,cy,Math.atan2(q.ty,q.tx),'#e36a50',{spawn:true});SPAWN.pk=car.pk;
  }
}
function buildRoadGraph(){
  const stops=[],nodes=[],byRoad=[];
  roadPaths.forEach((r,ri)=>{if(!r||r.foreign)return;stops[ri]=new Set([0,r.len]);});
  for(const r of roadPaths){if(!r||r.foreign)continue;for(const j of r.junctions){if(!stops[j.to])continue;stops[r.index].add(j.s);stops[j.to].add(j.ts);}}
  roadPaths.forEach((r,ri)=>{if(!stops[ri])return;byRoad[ri]=[...stops[ri]].sort((a,b)=>a-b).map(s=>{nodes.push({ri,s,adj:[]});return nodes.length-1;});});
  const idOf=(ri,s)=>{let best=byRoad[ri][0],bd=Infinity;for(const id of byRoad[ri]){const d=Math.abs(nodes[id].s-s);if(d<bd){bd=d;best=id;}}return best;};
  for(const arr of byRoad){if(!arr)continue;const one=roadPaths[nodes[arr[0]].ri].oneway;for(let i=0;i<arr.length-1;i++){const a=arr[i],b=arr[i+1],c=nodes[b].s-nodes[a].s;nodes[a].adj.push([b,c]);if(!one)nodes[b].adj.push([a,c]);}}   // (a one-way road only forward)
  for(const r of roadPaths){if(!r||!byRoad[r.index])continue;for(const j of r.junctions){if(!byRoad[j.to])continue;const a=idOf(r.index,j.s),b=idOf(j.to,j.ts),c=j.gap+10;nodes[a].adj.push([b,c]);nodes[b].adj.push([a,c]);}}
  roadGraph={nodes,byRoad};
}
// Returns {cost, segs:[{ri,s0,s1}]}: drive along each segment, hopping roads between them.
function findRoute(ri0,s0,ri1,s1,maxCost=Infinity){
  if(!roadGraph)buildRoadGraph();
  const{nodes,byRoad}=roadGraph,N=nodes.length,START=N,GOAL=N+1;
  if(!byRoad[ri0]||!byRoad[ri1])return null;
  const D=new Float64Array(N+2).fill(Infinity),prev=new Int32Array(N+2).fill(-1),done=new Uint8Array(N+2);
  // (v25.4: on the expressway only onward)
  const A=roadPaths[ri0],Z=roadPaths[ri1],startAdj=byRoad[ri0].filter(id=>!A.raised||nodes[id].s>=s0-1).map(id=>[id,Math.abs(nodes[id].s-s0)]),goalOf=new Map(byRoad[ri1].filter(id=>!Z.raised||nodes[id].s<=s1+1).map(id=>[id,Math.abs(nodes[id].s-s1)]));
  D[START]=0;if(ri0===ri1&&(!A.raised||s1>=s0)){D[GOAL]=Math.abs(s1-s0);prev[GOAL]=START;}
  const hk=[],hv=[];
  const push=(k,v)=>{let i=hk.length;hk.push(k);hv.push(v);while(i>0){const p=(i-1)>>1;if(hk[p]<k||(hk[p]===k&&hv[p]<v))break;hk[i]=hk[p];hv[i]=hv[p];i=p;}hk[i]=k;hv[i]=v;};
  const pop=()=>{const v=hv[0],lk=hk.pop(),lv=hv.pop();if(hk.length){let i=0;const n=hk.length;for(;;){let l=2*i+1,r=l+1,m=i,mk=lk,mv=lv;if(l<n&&(hk[l]<mk||(hk[l]===mk&&hv[l]<mv))){m=l;mk=hk[l];mv=hv[l];}if(r<n&&(hk[r]<mk||(hk[r]===mk&&hv[r]<mv))){m=r;}if(m===i)break;hk[i]=hk[m];hv[i]=hv[m];i=m;}hk[i]=lk;hv[i]=lv;}return v;};
  push(0,START);if(ri0===ri1&&(!A.raised||s1>=s0))push(D[GOAL],GOAL);
  while(hk.length){
    const u=pop();if(done[u])continue;done[u]=1;if(u===GOAL)break;if(D[u]>maxCost)break;
    for(const[w,c]of u===START?startAdj:nodes[u].adj)if(D[u]+c<D[w]){D[w]=D[u]+c;prev[w]=u;push(D[w],w);}
    if(u<N&&goalOf.has(u)&&D[u]+goalOf.get(u)<D[GOAL]){D[GOAL]=D[u]+goalOf.get(u);prev[GOAL]=u;push(D[GOAL],GOAL);}
  }
  if(!Number.isFinite(D[GOAL]))return null;
  const ids=[];for(let u=prev[GOAL];u!==START&&u>=0;u=prev[u])ids.unshift(u);
  const pts=[{ri:ri0,s:s0},...ids.map(id=>({ri:nodes[id].ri,s:nodes[id].s})),{ri:ri1,s:s1}],segs=[];
  for(let i=0;i<pts.length-1;i++){
    const p=pts[i],q=pts[i+1];if(p.ri!==q.ri||(roadPaths[p.ri].loop&&p.s>roadPaths[p.ri].len-1&&q.s<1))continue;
    const last=segs[segs.length-1];
    if(last&&last.ri===p.ri&&Math.abs(last.s1-p.s)<1&&Math.sign(q.s-p.s)===Math.sign(last.s1-last.s0))last.s1=q.s;
    else if(Math.abs(q.s-p.s)>.5)segs.push({ri:p.ri,s0:p.s,s1:q.s});
  }
  if(!segs.length)segs.push({ri:ri1,s0:s1,s1:s1});
  return{cost:D[GOAL],segs};
}
// ===========================================================================
// TRAFFIC SIGNALS: one per downtown grid crossing. Axis 0 = the first road,
// axis 1 = the crossing road. Phases are a pure function of shared sim time.
// ===========================================================================
const SIGNAL_CYCLE=26;
function buildSignals(){
  for(const r of roadPaths)r.signals=[];
  for(const r of roadPaths){if(r.raised)continue;
    if(!r.grid)continue;
    for(const j of r.junctions){
      const o=roadPaths[j.to];if(!o||!o.grid||j.end)continue;
      const P=sampleRoad(r,j.s);
      let S=SIGNALS.find(q=>Math.hypot(q.x-P.x,q.y-P.y)<80);
      if(!S){S={id:UNIT.num*256+SIGNALS.length,x:P.x,y:P.y,ph:hash3(P.x|0,P.y|0,SEED_NUM%977)*SIGNAL_CYCLE,roads:[r.index,o.index],s:[j.s,j.ts],halves:[r.half,o.half]};SIGNALS.push(S);}
      const axis=S.roads[0]===r.index?0:1;
      r.signals.push({s:j.s,sig:S.id,axis,stop:o.half+26});
    }
  }
  for(const r of roadPaths)r.signals.sort((a,b)=>a.s-b.s);
}
// 2 = green, 1 = amber, 0 = red
function signalState(S,t,axis){if(!S)return 2;const p=(((t+S.ph)%SIGNAL_CYCLE)+SIGNAL_CYCLE)%SIGNAL_CYCLE;return axis===0?(p<10?2:p<13?1:0):(p<13?0:p<23?2:1);}

// ===========================================================================
// NAMED FEATURES: stunt-jump names and race routes, per city.
// ===========================================================================
const JUMP_WORDS=['LEAP','JUMP','DROP','HOP','KICKER','LAUNCH'];
const RACE_WORDS=['SPRINT','RUN','DASH','CIRCUIT','RALLY','GRAND PRIX'];
function routePoints(route,step){
  const pts=[];let acc=0;
  for(const sg of route.segs){
    const r=roadPaths[sg.ri],dir=Math.sign(sg.s1-sg.s0)||1,len=Math.abs(sg.s1-sg.s0);
    for(let d=0;d<len;d+=step){const p=sampleRoad(r,sg.s0+dir*d);pts.push({x:p.x,y:p.y,tx:p.tx*dir,ty:p.ty*dir,acc:acc+d});}
    acc+=len;
  }
  const last=route.segs[route.segs.length-1],lr=roadPaths[last.ri],lp=sampleRoad(lr,last.s1);
  pts.push({x:lp.x,y:lp.y,tx:lp.tx,ty:lp.ty,acc});
  return pts;
}
function nameFeatures(S){
  const rng=rngFactory(seedOf(UNIT.num,0x7a11ce)),used=new Set();
  for(const r of RAMPS)r.name=genName(rng,used,JUMP_WORDS);
  if(S.kind!=='city'&&S.kind!=='town')return;
  // races draw from a stream of their own, so ramps and parcels coming and going never move them
  const rq=rngFactory(seedOf(UNIT.num,0x9ace51)),want=S.kind==='city'?2:(rq()<.5?1:0);
  for(let t=0;t<70&&RACES.length<want;t++){
    const a=randomRoadPoint(rq);if(!a||a.s<90||a.s>a.r.len-90)continue;
    const pa=sampleRoad(a.r,a.s);
    if(inRect(pa.x,pa.y,airport,200)||RACES.some(q=>Math.hypot(q.x-pa.x,q.y-pa.y)<2000))continue;
    const b=randomRoadPoint(rq),pb=sampleRoad(b.r,b.s),d=Math.hypot(pb.x-pa.x,pb.y-pa.y);
    if(d<(S.kind==='city'?4500:2500)||d>11000||inRect(pb.x,pb.y,airport,200))continue;
    const route=findRoute(a.r.index,a.s,b.r.index,b.s);
    if(!route||route.cost<(S.kind==='city'?7000:4000)||route.cost>17000)continue;
    const pts=routePoints(route,40),cps=[];
    for(const p of pts)if(!cps.length||p.acc-cps[cps.length-1].acc>=2000)cps.push(p);
    const end=pts[pts.length-1];if(end.acc-cps[cps.length-1].acc<800)cps.pop();cps.push(end);
    cps.shift();
    RACES.push({id:UNIT.num*8+4+RACES.length,name:genName(rq,used,RACE_WORDS),   // ids 4–7 since v15 (0–3: the routes before races had their own stream)
      town:S.name,x:pa.x,y:pa.y,a:Math.atan2(pts[0].ty,pts[0].tx),ri:a.r.index,s:a.s,length:route.cost,checkpoints:cps.map(p=>({x:p.x,y:p.y})),path:pts.filter((p,i)=>i%3===0).map(p=>({x:p.x,y:p.y}))});
  }
}

const PARKED_MAX=320,DRIVE_MAX=220;   // cars in lots; cars on house drives (a budget of their own)
const overlapRect=(a,b,p=0)=>a.x<b.x+b.w+p&&a.x+a.w>b.x-p&&a.y<b.y+b.h+p&&a.y+a.h>b.y-p;
function lotFree(R,pad=14,allowYard=false){
  const{x,y,w,h}=R;
  if(xOutside(x-40,y-40,w+80,h+80))return false;
  if(overlapsReserved(x-pad,y-pad,w+2*pad,h+2*pad))return false;
  if(!allowYard&&overlapRect(R,yard,40))return false;
  if(overlapsBuilding(x,y,w,h,pad))return false;
  if(!rectClearOfRoads(x,y,w,h,26))return false;
  if(RAMPS.some(r=>overlapRect(R,{x:r.x-r.rad,y:r.y-r.rad,w:2*r.rad,h:2*r.rad},110)))return false;
  if(MECHANICS.some(m=>overlapRect(R,m.pad,40)))return false;
  if(LOTS.some(l=>overlapRect(R,l,pad)))return false;
  if(PARKED.some(v=>v.x>x-34&&v.x<x+w+34&&v.y>y-34&&v.y<y+h+34))return false;
  if(UNIT.spawn&&Math.hypot(clamp(SPAWN.x,x,x+w)-SPAWN.x,clamp(SPAWN.y,y,y+h)-SPAWN.y)<70)return false;
  return true;
}
// Which side of a rect faces the street (facade order: 0 -y, 1 +y, 2 -x, 3 +x).
function frontSide(x,y,w,h){
  const ns=nearestRoadSample(x+w/2,y+h/2,600);if(!ns)return 1;
  const dx=ns.x-(x+w/2),dy=ns.y-(y+h/2);
  return Math.abs(dx)/w>Math.abs(dy)/h?(dx<0?2:3):(dy<0?0:1);
}
function fillBuilding(R,o){
  const b={x:R.x,y:R.y,w:R.w,h:R.h,roof:.3,kind:'block',fill:true,...o};
  b.front=frontSide(b.x,b.y,b.w,b.h);
  const H=o.H;addBuilding(b);
  if(H){b.H=H;b.top=b.base+H;}
  if(o.shop!==undefined)b.shop=o.shop;
  b.props=o.noProps?[]:b.props;
  return b;
}
// trees are drawn about twice their trunk-clearance radius across; drop the ones whose
// crown would sit inside a building.
const CANOPY=1.9;
function pruneCanopies(){for(let i=trees.length-1;i>=0;i--){const t=trees[i],c=(t.r||14)*CANOPY*.8;if(overlapsBuilding(t.x-c,t.y-c,2*c,2*c,0))trees.splice(i,1);}}
function clearTreesIn(R,pad=6){for(let i=trees.length-1;i>=0;i--){const t=trees[i];if(t.x>R.x-t.r-pad&&t.x<R.x+R.w+t.r+pad&&t.y>R.y-t.r-pad&&t.y<R.y+R.h+t.r+pad)trees.splice(i,1);}}
function addLotLamp(x,y,dx,dy){if(!lamps.some(l=>Math.abs(l.x-x)<30&&Math.abs(l.y-y)<30))lamps.push({x,y,dx,dy,lot:true});}
// (v25.0) where a lot's way in comes through its edge (side 0 -y, 1 +y, 2 -x, 3 +x): the bays between it and the first aisle go
function inThroat(T,x,y){const v=T.side<2,off=v?x-T.x:y-T.y,dep=(v?y-T.y:x-T.x)*(T.side%2?-1:1);return dep>-6&&dep<76&&Math.abs(off)<T.w/2+15;}
// Parking: rows of stalls, some occupied by real (jackable) cars, lamps on the edges.
function addParking(R,fr,o={}){
  const L={k:'parking',...R,stalls:[],...o};
  const alongX=R.w>=R.h,len=alongX?R.w:R.h,dep=alongX?R.h:R.w,SW=27,SD=50,aisle=58;
  const rows=[];for(let d=10;d+SD<=dep-8;){rows.push({d,face:1});d+=SD;if(d+aisle+SD<=dep-8){d+=aisle;rows.push({d,face:-1});d+=SD;}else break;}
  for(const row of rows)for(let u=14;u+SW<=len-14;u+=SW){
    const cu=u+SW/2,cd=row.d+SD/2,x=alongX?R.x+cu:R.x+cd,y=alongX?R.y+cd:R.y+cu,a=alongX?(row.face>0?Math.PI/2:-Math.PI/2):(row.face>0?0:Math.PI);
    L.stalls.push({x,y,a,alongX,face:row.face});
  }
  const occ=o.occ??.45;
  for(const st of L.stalls){
    if(PARKED_FILL>=PARKED_MAX||fr()>occ)continue;
    const gone=L.throat&&inThroat(L.throat,st.x,st.y);   // (v25.0: its random numbers are drawn all the same, so the city after it stays as it was)
    const kind=o.trucks&&fr()<.45?(fr()<.5?'truck':'van'):['compact','compact','sport','pickup','van','compact'][Math.floor(fr()*6)];
    if(kind==='truck'&&!o.trucks)continue;
    // (v21.25) a car longer than its bay (a pickup, a van: their models are a unit longer than here)
    // stands forward into the aisle by its overhang and 15 cm (the same 0.45 m for both, so two side by
    // side stay in line), so its back stays in its own bay, clear of the row parked back to back with it
    const len=TYPES[kind].length+1,over=len>SD?Math.max(4.5,(len-SD)/2+1.5):0,sx=st.alongX?0:st.face*over,sy=st.alongX?st.face*over:0;
    const a=st.a+(fr()<.5?0:Math.PI)+(fr()-.5)*.06,col=kind==='truck'?null:PAINT[Math.floor(fr()*PAINT.length)];if(gone)continue;
    const c=parkCar(kind,st.x+sx,st.y+sy,a,col,o.sale?{lot:true,sale:1}:{lot:true});
    st.car=c.pk;PARKED_FILL++;
  }
  if(L.throat)L.stalls=L.stalls.filter(q=>!inThroat(L.throat,q.x,q.y));
  const n=Math.max(1,Math.round(R.w*R.h/26000));
  for(let i=0;i<n;i++){const t=(i+.5)/n;if(alongX)addLotLamp(R.x+R.w*t,R.y+(i%2?R.h-3:3),0,i%2?-1:1);else addLotLamp(R.x+(i%2?R.w-3:3),R.y+R.h*t,i%2?-1:1,0);}
  LOTS.push(L);clearTreesIn(R);return L;
}
function addJunkLot(R,k,fr){
  const L={k,...R,wrecks:[],fence:k==='scrap'?'chain':k==='vacant'?(fr()<.5?'none':'chain'):(fr()<.6?'wood':'chain'),gate:Math.floor(fr()*4),seed:Math.floor(fr()*1e6)};
  const nw=k==='scrap'?Math.floor(R.w*R.h/2600):k==='vacant'?(fr()<.5?1:0):(fr()<.55?1:0);
  for(let i=0;i<nw;i++){const x=R.x+20+fr()*(R.w-40),y=R.y+20+fr()*(R.h-40);if(L.wrecks.some(q=>Math.hypot(q.x-x,q.y-y)<36))continue;L.wrecks.push({x,y,a:fr()*6.28,col:PAINT[Math.floor(fr()*PAINT.length)],stack:k==='scrap'&&fr()<.3,flat:fr()<.35});}
  LOTS.push(L);clearTreesIn(R);return L;
}
const STORE_COLS=['#c8b59a','#b7a48d','#9fa8a0','#c4a383','#a9b0b5','#d0c3a8'];
// most of a kind a settlement gets
const FILL_CAP={factory:8,logistics:6,chemical:3,mill:3,tankfarm:3,vacant:60,scrap:40,plaza:24,bank:12,church:3,school:2,gas:5,diner:4,motel:2,dealer:2,strip:3,pitch:2,trailers:2,containers:4,storage:3,tanks:2,lumber:2,depot:5,site:6,apartments:14,allotment:4,playground:8,court:8,green:10,messyHome:40};
// city density: full / medium / light / off thin out the generated fill (both sides
// build with the same setting, so the city still matches).
const FILL_DENSITIES={full:1,medium:.6,light:.3,off:0};
let FILL_KEEP=1,FILL_DENSITY='full';
const keepFill=fr=>FILL_KEEP>=1||fr()<FILL_KEEP;
function placeFillAt(R,type,fr){
  if(FILL_CAP[type]&&(FILL_N[type]||0)>=FILL_CAP[type])return null;
  if(!keepFill(fr))return null;
  const made=placeFillRaw(R,type,fr);if(made)FILL_N[type]=(FILL_N[type]||0)+1;return made;
}
function placeFillRaw(R,type,fr){
  switch(type){
    case'store':{const two=fr()<.35;return fillBuilding(R,{color:STORE_COLS[Math.floor(fr()*STORE_COLS.length)],levels:two?2:1,store:true,shop:true,H:two?75:45+fr()*8});}
    case'bank':return fillBuilding(R,{color:['#cfc6b0','#d8d2c2','#bfb6a2'][Math.floor(fr()*3)],levels:2,bank:true,shop:false,H:78});
    case'warehouse':return fillBuilding(R,{color:['#8f9a99','#7d8784','#9a948a'][Math.floor(fr()*3)],levels:1,kind:'warehouse',shop:false,H:70+fr()*30});
    case'parking':return addParking(R,fr);
    case'scrap':case'vacant':return addJunkLot(R,type,fr);
    case'plaza':{const L={k:'plaza',...R};LOTS.push(L);clearTreesIn(R);return L;}
  }
}
// The api the parcel recipes (parcels.js) build with.
function parcelApi(fr,ak){
  return{fr,ak,pick:a=>a[Math.floor(fr()*a.length)],shade,
    building(R,o){const b=fillBuilding(R,o);if(o.front!==undefined)b.front=o.front;if(o.sign)b.sign=o.sign;if(o.awning)b.awning=o.awning;return b;},
    lot(R,k,o={}){const L={k,...R,seed:Math.floor(fr()*1e6),items:[],props:[],...o};LOTS.push(L);clearTreesIn(R);return L;},
    parking:(R,o)=>addParking(R,fr,o),
    ramp:(x,y,h,len,wid,height,o)=>addRamp(x,y,h,len,wid,height,o),
    // (depot trucks may go a little over the cap)
    car(type,x,y,a,col,extra){if(extra&&extra.drive?PARKED.filter(c=>c.drive).length>=DRIVE_MAX:PARKED_FILL>=PARKED_MAX+(type==='truck'?40:0))return null;if(hitBuilding(x,y,type==='truck'?24:13,9))return null;if(!(extra&&extra.drive))PARKED_FILL++;return parkCar(type,x,y,a,type==='truck'?null:col||PAINT[Math.floor(fr()*PAINT.length)],{lot:true,...extra});},
    tree(x,y,r){if(!overlapsBuilding(x-r,y-r,2*r,2*r,2))trees.push({x,y,r});},
    hits:R=>overlapsBuilding(R.x,R.y,R.w,R.h,2),
    free:(R,pad)=>lotFree(R,pad)
  };
}
// A parcel facing its street on `front`: the whole plot must be free, then the recipe lays it out.
function placeParcel(R,front,type,fr,ak){
  if(FILL_CAP[type]&&(FILL_N[type]||0)>=FILL_CAP[type])return null;
  if(!keepFill(fr))return null;
  const S=site(R,front);S.ak=ak;
  const made=PARCELS[type].build(parcelApi(fr,ak),S);
  if(made)FILL_N[type]=(FILL_N[type]||0)+1;
  return made||null;
}
const FILL_SIZE={store:[100,150,110,170],bank:[150,210,130,180],warehouse:[300,560,240,420],parking:[260,480,220,360],scrap:[300,520,260,420],vacant:[160,320,140,260],plaza:[160,280,160,280]};
// what goes where: parcels (oriented to their street) and the plain kinds above
const FILL_MIX={
  downtown:[['parking',.3],['store',.18],['bank',.05],['plaza',.1],['site',.12],['court',.05],['gas',.05],['diner',.04],['green',.06],['vacant',.05]],
  uptown:[['store',.12],['bank',.03],['parking',.14],['apartments',.14],['home',.1],['terrace',.11],['site',.06],['gas',.04],['diner',.03],['church',.03],['plaza',.04],['green',.06],['court',.04],['homeGarage',.03],['vacant',.03]],
  residential:[['home',.3],['homeGarage',.1],['terrace',.1],['messyHome',.05],['apartments',.06],['store',.07],['church',.03],['school',.03],['playground',.05],['court',.03],['gas',.03],['diner',.02],['allotment',.04],['green',.04],['vacant',.03],['bank',.02]],
  suburb:[['home',.36],['homeGarage',.2],['messyHome',.04],['terrace',.03],['playground',.06],['church',.03],['school',.03],['court',.03],['allotment',.05],['store',.05],['gas',.03],['pitch',.03],['trailers',.03],['vacant',.03]],
  industrial:[['factory',.12],['logistics',.09],['chemical',.04],['mill',.04],['tankfarm',.04],['containers',.1],['storage',.07],['depot',.1],['warehouse',.08],['scrap',.08],['lumber',.05],['tanks',.04],['site',.04],['parking',.03],['vacant',.03],['gas',.02],['diner',.03]],
  airworks:[['factory',.16],['logistics',.12],['chemical',.07],['mill',.06],['tankfarm',.06],['depot',.08],['warehouse',.1],['containers',.06],['storage',.04],['scrap',.05],['vacant',.04],['parking',.04],['diner',.02],['gas',.02]],
  // along the main roads out of the middle: the drive-up trade
  arterial:[['gas',.18],['strip',.16],['motel',.12],['dealer',.12],['diner',.14],['store',.1],['parking',.06],['depot',.04],['apartments',.08]]
};
function pickFill(kind,fr){const t=FILL_MIX[kind]||FILL_MIX.residential;let r=fr();for(const[k,w]of t){if(r<w)return k;r-=w;}return t[0][0];}
// a parcel's frontage F and depth D, or a plain kind's w and h
function parcelSize(type,fr){const S=PARCELS[type].size;return{F:S[0]+fr()*(S[1]-S[0]),D:S[2]+fr()*(S[3]-S[2])};}
function sizeFor(type,fr){const S=FILL_SIZE[type];return{w:S[0]+fr()*(S[1]-S[0]),h:S[2]+fr()*(S[3]-S[2])};}
function* buildFill(S){
  for(const b of buildings){if(sliceDue())yield 'front';if(b.front===undefined)b.front=frontSide(b.x,b.y,b.w,b.h);}
  if(FILL_KEEP<=0)return;
  const fr=rngFactory(seedOf(UNIT.num,0x6f11a5)),B=UNIT.box,mallCap=S.kind==='city'?2:S.kind==='town'&&fr()<.35?1:0;
  // 1) shopping centres: the biggest open sites outside downtown get a big box behind a big car park
  // (a metro cell's kept superblocks are open for them from here on, and for the rest of the fill)
  UNIT.keep=null;
  let malls=0;const sites=[];
  if(mallCap)for(let gx=B.x+300;gx<B.x+B.w-300;gx+=210){for(let gy=B.y+300;gy<B.y+B.h-300;gy+=210){
    if(sliceDue())yield 'sites';
    const ak=areaKind(gx,gy);if(ak==='downtown'||ak==='park'||ak==='airport'||ak==='industrial')continue;
    if(overlapsBuilding(gx-500,gy-500,1000,1000,0))continue;
    if(forSamplesNear(gx,gy,560,s=>Math.hypot(s.x-gx,s.y-gy)<560))continue;   // a road within 560: the nearest one is too (cheaper than finding it)
    const ns=nearestRoadSample(gx,gy,1100);if(!ns||Math.hypot(ns.x-gx,ns.y-gy)<560)continue;sites.push({x:gx,y:gy,ns,k:fr()});
  }}
  sites.sort((a,b)=>a.k-b.k);
  for(const S of sites){
    if(malls>=Math.min(mallCap,FILL_KEEP>=1?2:FILL_KEEP>=.5?1:0))break;
    const W2=1100+fr()*300,D=1000+fr()*160,alongX=Math.abs(S.ns.x-S.x)<Math.abs(S.ns.y-S.y);
    const R=alongX?{x:S.x-W2/2,y:S.y-D/2,w:W2,h:D}:{x:S.x-D/2,y:S.y-W2/2,w:D,h:W2};
    if(LOTS.some(l=>l.mall&&Math.hypot(l.x-R.x,l.y-R.y)<1600))continue;
    if(!lotFree(R,16))continue;
    const toRoadNeg=alongX?S.ns.y<S.y:S.ns.x<S.x,ld=D*.48;
    let LR,MR;
    if(alongX){LR=toRoadNeg?{x:R.x,y:R.y,w:R.w,h:ld}:{x:R.x,y:R.y+R.h-ld,w:R.w,h:ld};MR=toRoadNeg?{x:R.x+20,y:R.y+ld+8,w:R.w-40,h:R.h-ld-8}:{x:R.x+20,y:R.y,w:R.w-40,h:R.h-ld-8};}
    else{LR=toRoadNeg?{x:R.x,y:R.y,w:ld,h:R.h}:{x:R.x+R.w-ld,y:R.y,w:ld,h:R.h};MR=toRoadNeg?{x:R.x+ld+8,y:R.y+20,w:R.w-ld-8,h:R.h-40}:{x:R.x,y:R.y+20,w:R.w-ld-8,h:R.h-40};}
    addParking(LR,fr,{occ:.55,mall:true});
    const m=fillBuilding(MR,{color:['#c9c2b2','#bfc4c2','#d2c7b4'][malls%3],levels:2,mall:true,shop:true,H:95});
    m.front=alongX?(toRoadNeg?0:1):(toRoadNeg?2:3);malls++;
  }
  yield 'malls';
  // 2) corner stores at junction corners
  let jn=0;
  for(const r of roadPaths)if(!r.foreign)for(const j of r.junctions){if(++jn%60===0)yield 'corners';
    if(j.to<r.index||fr()<.55)continue;
    const o=roadPaths[j.to];if(!o)continue;const P=sampleRoad(r,j.s);
    const qx=fr()<.5?1:-1,qy=fr()<.5?1:-1,{w,h}=sizeFor('store',fr),m=Math.max(w,h)/2+36;
    const dx=P.tx*qx*(o.half+m)-P.ty*qy*(r.half+m),dy=P.ty*qx*(o.half+m)+P.tx*qy*(r.half+m);
    const cx=P.x+dx,cy=P.y+dy,R={x:cx-w/2,y:cy-h/2,w,h};
    const ak=areaKind(cx,cy);if(ak==='park'||ak==='airport')continue;
    if(lotFree(R))placeFillAt(R,fr()<.08&&ak!=='suburb'?'bank':'store',fr);
  }
  yield 'corners';
  // 3) frontage: walk every road and plug gaps between existing buildings
  for(const r of roadPaths){if(r.raised)continue;yield 'frontage';for(let s0=70+fr()*80;s0<r.len-70;s0+=130+fr()*150){
    const p=sampleRoad(r,s0);if(!inRect(p.x,p.y,B,-60))continue;
    for(const side of[-1,1]){
      if(fr()<.25)continue;
      const nx=-p.ty*side,ny=p.tx*side,ak=areaKind(p.x+nx*(r.half+90),p.y+ny*(r.half+90));
      if(ak==='park'||ak==='airport')continue;
      const art=r.kind!=='local'&&ak!=='downtown'&&fr()<.3,type=pickFill(art?'arterial':ak==='industrial'&&districtFor(p.x,p.y).air?'airworks':ak,fr);
      if(PARCELS[type]){
        const front=frontFrom(nx,ny),{F,D}=parcelSize(type,fr);
        for(const sb of[r.half+40,r.half+70,r.half+110]){
          const d=sb+D/2,R=siteRect(p.x+nx*d,p.y+ny*d,front,F,D);
          if(lotFree(R,8)){placeParcel(R,front,type,fr,ak);break;}
        }
        continue;
      }
      const{w,h}=sizeFor(type,fr);
      for(const sb of[r.half+40,r.half+70,r.half+110]){
        const d=sb+Math.max(w,h)/2,cx=p.x+nx*d,cy=p.y+ny*d,R={x:cx-w/2,y:cy-h/2,w,h};
        if(lotFree(R,14,type==='scrap')){placeFillAt(R,type,fr);break;}
      }
    }
  }}
  yield 'frontage';
  // (v25.0) the town you start in always has a chemical plant (the story needs one, and chance gave a city none): on the first
  // free frontage in the works, or else anywhere outside downtown
  if(UNIT.spawn&&FILL_KEEP>=1&&!LOTS.some(l=>l.k==='plant')){
    const pr=rngFactory(seedOf(UNIT.num,0x91a7)),{F,D}=parcelSize('chemical',pr);let done=false;
    for(const works of[true,false])for(const r of roadPaths){if(r.raised)continue;
      if(done)break;if(r.foreign||r.ring||sliceDue())yield 'frontage';
      for(let s=90;s<r.len-90&&!done;s+=45){const p=sampleRoad(r,s);if(!inRect(p.x,p.y,B,-60)||r.junctions.some(j=>Math.abs(j.s-s)<130))continue;
        for(const side of[-1,1]){const nx=-p.ty*side,ny=p.tx*side,ak=areaKind(p.x+nx*(r.half+90),p.y+ny*(r.half+90));
          if(works?ak!=='industrial':ak==='downtown'||ak==='park'||ak==='airport')continue;
          const front=frontFrom(nx,ny),d=r.half+40+D/2,R=siteRect(p.x+nx*d,p.y+ny*d,front,F,D);
          if(!r.foreign&&!r.ring&&lotFree(R,8)){placeParcel(R,front,'chemical',pr,'industrial');done=LOTS.some(l=>l.k==='plant');if(done)break;}}}
    }
  }
  // 4) downtown block leftovers
  for(let ix=0;ix<roadXs.length-1;ix++)for(let iy=0;iy<roadYs.length-1;iy++){
    const B={x:roadXs[ix]+70,y:roadYs[iy]+70,w:roadXs[ix+1]-roadXs[ix]-140,h:roadYs[iy+1]-roadYs[iy]-140};
    for(let t=0,fails=0;t<40&&fails<14;t++){
      const type=pickFill('downtown',fr);
      if(PARCELS[type]){
        const{F,D}=parcelSize(type,fr),front=Math.floor(fr()*4),w=front<2?F:D,h=front<2?D:F;if(w>B.w-10||h>B.h-10){fails++;continue;}
        const R={x:B.x+fr()*(B.w-w),y:B.y+fr()*(B.h-h),w,h};
        // face the nearer street of the block
        const nf=frontSide(R.x,R.y,R.w,R.h);
        const R2=nf<2===front<2?R:{x:R.x,y:R.y,w:h,h:w};
        if(R2.w<=B.w-10&&R2.h<=B.h-10&&R2.x+R2.w<=B.x+B.w&&R2.y+R2.h<=B.y+B.h&&lotFree(R2,12)&&placeParcel(R2,nf,type,fr,'downtown'))fails=0;else fails++;
        continue;
      }
      const{w,h}=sizeFor(type,fr);if(w>B.w-10||h>B.h-10){fails++;continue;}
      const R={x:B.x+fr()*(B.w-w),y:B.y+fr()*(B.h-h),w,h};
      if(lotFree(R,12)&&placeFillAt(R,type,fr))fails=0;else fails++;
    }
  }
  yield 'leftovers';
  // 5) open ground away from the streets: vacant lots, scrap and yards
  for(let gx=B.x+250;gx<B.x+B.w-250;gx+=380){yield 'open';for(let gy=B.y+250;gy<B.y+B.h-250;gy+=380){
    const cx=gx+(fr()-.5)*160,cy=gy+(fr()-.5)*160,ak=areaKind(cx,cy);
    if(ak==='park'||ak==='airport'||ak==='downtown')continue;
    const OPEN={industrial:[['scrap',.24],['vacant',.14],['containers',.14],['storage',.1],['lumber',.1],['tanks',.08],['depot',.1],['trailers',.1]],
      suburb:[['home',.34],['homeGarage',.16],['messyHome',.1],['allotment',.1],['pitch',.08],['trailers',.07],['playground',.05],['vacant',.1]],
      residential:[['home',.3],['messyHome',.12],['homeGarage',.08],['allotment',.1],['playground',.08],['green',.08],['court',.06],['site',.06],['vacant',.12]]}[ak]||[['parking',.3],['home',.2],['site',.15],['green',.15],['vacant',.2]];
    let roll=fr(),type=OPEN[0][0];for(const[k,w]of OPEN){if(roll<w){type=k;break;}roll-=w;}
    if(PARCELS[type]){
      const ns=nearestRoadSample(cx,cy,1200),front=ns?frontFrom(cx-ns.x,cy-ns.y):Math.floor(fr()*4),{F,D}=parcelSize(type,fr),R=siteRect(cx,cy,front,F,D);
      if(lotFree(R,18))placeParcel(R,front,type,fr,ak);
      continue;
    }
    const{w,h}=sizeFor(type,fr),R={x:cx-w/2,y:cy-h/2,w,h};
    if(lotFree(R,18,type==='scrap'))placeFillAt(R,type,fr);
  }}
  surfCache.clear();
}

// ---------------------------------------------------------------- dirt tracks
// Houses, yards, scrap lots and anything else set back from the street get a dirt track
// (a gravel drive when it's short). A track joins the nearest road edge or, when that's
// cheaper, an existing track, so they branch into little networks. Tracks are ground,
// not roads: cars drive on them like any open ground, traffic stays on the streets.
const LCELL=200,LANE_W=38,DRIVE_W=28;
function lgridAdd(G,seg){
  const x0=Math.min(seg.ax,seg.bx)-seg.hw,x1=Math.max(seg.ax,seg.bx)+seg.hw,y0=Math.min(seg.ay,seg.by)-seg.hw,y1=Math.max(seg.ay,seg.by)+seg.hw;
  for(let gx=Math.floor(x0/LCELL);gx<=Math.floor(x1/LCELL);gx++)for(let gy=Math.floor(y0/LCELL);gy<=Math.floor(y1/LCELL);gy++){const k=hkey(gx,gy);let l=G.get(k);if(!l)G.set(k,l=[]);l.push(seg);}
}
const segDist=(x,y,g)=>{const dx=g.bx-g.ax,dy=g.by-g.ay,L2=dx*dx+dy*dy||1,t=clamp(((x-g.ax)*dx+(y-g.ay)*dy)/L2,0,1);return Math.hypot(x-g.ax-dx*t,y-g.ay-dy*t);};
// Is (x,y) on a track (within pad of its edge)?
function onLane(x,y,pad=0){
  const l=LGRID.get(hkey(Math.floor(x/LCELL),Math.floor(y/LCELL)));if(!l)return false;
  for(const g of l)if(segDist(x,y,g)<g.hw+pad)return true;
  return false;
}
function onMouth(x,y){
  const l=LGRID.get(hkey(Math.floor(x/LCELL),Math.floor(y/LCELL)));if(!l)return false;
  for(const g of l)if(g.mouth&&segDist(x,y,g)<g.hw)return true;
  return false;
}
// ---- the ways in (v25.0, docs/CITY-DESIGN.md) ------------------------------------------------
// Every lot that cars use gets a mouth on its road: from a place on the lot's edge to the nearest point of the road, so
// it's always square to the road. L.mouth: q the road's edge there, (nx,ny) from the road to the lot, w its width at the road,
// quad the paving between the pavement and the lot (or null where they touch), side the lot's side it comes in by, x,y the
// place on that side. The kerb drops for it (cutKerb), props and trees keep off it (it's in LGRID, as tracks are).
const MOUTH_W={drive:0,parking:52,forecourt:66,scrap:44,mall:60},MOUTH_FLARE=12,MOUTH_LOTS=new Set(['drive','parking','scrap','forecourt','depot','containers','storage','works','plant','tankfarm','site','lumber']);
function* buildMouths(){
  const B=UNIT.box,all=LOTS.filter(l=>MOUTH_LOTS.has(l.k)&&!l.airport),pieces=new Map(),gone=[];if(!all.length)return;
  for(const pc of roadPieces){if(pc.joint)continue;let l=pieces.get(pc.road);if(!l)pieces.set(pc.road,l=[]);l.push(pc);}
  const LG=new Map();for(const l of LOTS){if(l.k==='field'||l.k==='verge')continue;for(let gx=Math.floor(l.x/LCELL);gx<=Math.floor((l.x+l.w)/LCELL);gx++)for(let gy=Math.floor(l.y/LCELL);gy<=Math.floor((l.y+l.h)/LCELL);gy++){const k=hkey(gx,gy);let a=LG.get(k);if(!a)LG.set(k,a=[]);a.push(l);}}
  const otherLot=(x,y,self)=>{const a=LG.get(hkey(Math.floor(x/LCELL),Math.floor(y/LCELL)));return!!a&&a.some(l=>l!==self&&inRect(x,y,l,-1)&&!(l.x<=self.x+1&&l.y<=self.y+1&&l.x+l.w>=self.x+self.w-1&&l.y+l.h>=self.y+self.h-1));};
  const made=[];
  for(const L of all){
    if(sliceDue())yield 'mouths';
    const drive=L.k==='drive',R=L,cx=R.x+R.w/2,cy=R.y+R.h/2,reach=drive?170:900,near=nearestRoadSample(cx,cy,Math.max(R.w,R.h)/2+reach);if(!near)continue;
    const D0=Math.hypot(near.x-cx,near.y-cy)+Math.max(R.w,R.h);
    // the places on its edge to try: a drive's two ends, a gate's middle, or along every side
    const E=[],side=(i,t,pen=0)=>E.push(i<2?{i,x:R.x+R.w*t,y:i?R.y+R.h:R.y,sx:0,sy:i?1:-1,len:R.w,pen}:{i,x:i===3?R.x+R.w:R.x,y:R.y+R.h*t,sx:i===3?1:-1,sy:0,len:R.h,pen});
    if(drive)for(const i of R.w>=R.h?[2,3]:[0,1])side(i,.5);
    else if(L.fence&&L.fence!=='none'&&L.gate!==undefined)for(let i=0;i<4;i++){if(i===L.gate||L.k==='scrap')side(i,.5,i===L.gate?0:30);}
    else{const long=R.w>=R.h?0:2;for(let i=0;i<4;i++){const len=i<2?R.w:R.h,ends=L.k==='parking'&&(i>>1)!==(long>>1);
      if(ends){if(len>140)side(i,89/len);else side(i,.5);}   // in at the end of the first aisle
      else for(let n=Math.max(1,Math.min(9,Math.round(len/60))),k=0;k<n;k++)side(i,(k+.5)/n,L.k==='parking'?25:0);}}
    let best=null;
    // a car park behind a building may have a narrow drive (3.2 m) past the building's corner; if there's no room for one, it's a yard for people
    for(const slim of L.k==='parking'?[false,true]:[false]){if(best)break;   // (v25.1: a mall's too, 4.8 m wide)
    if(slim){E.length=0;for(let i=0;i<4;i++){const len=i<2?R.w:R.h;for(let u=20;u<=len-20;u+=16)side(i,u/len,25);}}
    for(const e of E){
      const w=slim?(L.mall?48:32):Math.min(drive?Math.min(R.w,R.h):L.mall?MOUTH_W.mall:MOUTH_W[L.k]||48,e.len-6),sm=nearestRoadSample(e.x,e.y,Math.min(D0,reach+90));if(!sm)continue;
      const al=(e.x-sm.x)*sm.tx+(e.y-sm.y)*sm.ty,r=roadPaths[sm.ri],m=w/2+MOUTH_FLARE;if(r.ist||r.ramp||(r.foreign&&UNIT.S&&r.kind!=='highway'&&r.kind!=='country'))continue;   // (a street of the next district: its kerb isn't ours to open)
      const lat0=-sm.ty*(e.x-sm.x)+sm.tx*(e.y-sm.y),sd=lat0>0?1:-1;
      const bad=q=>onRamp(r,q,m)||(q<(r.foreign?0:m+4)||q>r.len-(r.foreign?0:m+4))||r.junctions.some(v=>Math.abs(v.s-q)<m+(roadPaths[v.to]?roadPaths[v.to].half:40)+(drive?2:16));
      // the nearest point of the road; by its end or a junction, the nearest one along it that will do (the paving then runs a little aslant)
      let s=sm.s+clamp(al,-SAMPLE_STEP,SAMPLE_STEP);if(bad(s)){let f=null;for(let k=1;k<=12&&f===null;k++)for(const q of[s+k*12,s-k*12])if(!bad(q)){f=q;break;}if(f===null)continue;s=f;}
      const P=sampleRoad(r,s),px=P.x,py=P.y,nx=-P.ty*sd,ny=P.tx*sd,hk=halfAt(r,clamp(s,0,r.len)),d=(e.x-px)*nx+(e.y-py)*ny,sh=(e.x-px)*P.tx*sd+(e.y-py)*P.ty*sd;
      if(d<hk+3||d>hk+reach||Math.abs(sh)>Math.max(8,(d-hk)*(slim?1.2:.8)))continue;
      const sq=-(nx*e.sx+ny*e.sy);if(sq<(drive?.5:.72))continue;
      let ok=true;const n=Math.max(1,Math.ceil((d-hk)/14));
      for(let i=0;i<=n&&ok;i++)for(const q of[-.5,0,.5]){const t=hk+3+(d-hk-5)*i/n,v=sh*(t-hk)/(d-hk)+w*q*sd,x=px+nx*t+P.tx*sd*v,y=py+ny*t+P.ty*sd*v;
        if(!inRect(x,y,B,-2)||overlapsBuilding(x-2,y-2,4,4,2)||otherLot(x,y,L)||overlapsReserved(x-1,y-1,2,2)||onOtherRoad(x,y,sm.ri,2)||MECHANICS.some(M=>inRect(x,y,M.pad,4))||RAMPS.some(q2=>inRampRect(q2,x,y,14)!==null)){ok=false;break;}}
      if(!ok)continue;
      if(made.some(M=>M.r===r&&M.lat===sd&&Math.abs(M.s-s)<m+M.m-(drive?MOUTH_FLARE*2-2:0)))continue;
      const cost=d-hk+Math.abs(sh)+(1-sq)*160+e.pen+(lamps.some(l=>Math.abs(l.x-px-nx*(hk+6))<m&&Math.abs(l.y-py-ny*(hk+6))<m)?40:0);
      if(!best||cost<best.cost)best={cost,e,w,px,py,nx,ny,d,hk,r,s,sq,m,sh,lat:sd};
    }}
    if(!best&&L.k==='parking'&&!L.mall){L.k='plaza';delete L.stalls;gone.push(c=>!!c.lot&&inRect(c.x,c.y,R));for(let i=lamps.length-1;i>=0;i--)if(lamps[i].lot&&inRect(lamps[i].x,lamps[i].y,R,4))lamps.splice(i,1);}
    if(!best)continue;
    const{e,w,px,py,nx,ny,d,hk,r,s,m,sq,sh}=best,rural=r.kind==='highway'||r.kind==='country',kerb=!rural||settlementsNear({x:px,y:py,w:0,h:0}).length>0;
    const over=kerb&&!!r.foreign,t0=over?hk-6:kerb?hk+21:hk-2,hw=w/2,ex=e.sy?1:0,ey=e.sx?1:0,sg=(-ny*ex+nx*ey)<0?-1:1,he=Math.min(e.len/2,hw/Math.max(.72,sq)),fl=kerb?0:MOUTH_FLARE;
    const quad=d>t0+.5?[{x:px+nx*t0-ny*(hw+fl),y:py+ny*t0+nx*(hw+fl)},{x:e.x+ex*he*sg-e.sx*3,y:e.y+ey*he*sg-e.sy*3},{x:e.x-ex*he*sg-e.sx*3,y:e.y-ey*he*sg-e.sy*3},{x:px+nx*t0+ny*(hw+fl),y:py+ny*t0-nx*(hw+fl)}]:null;
    L.mouth={x:e.x,y:e.y,side:e.i,w,nx,ny,q:{x:px+nx*hk,y:py+ny*hk},len:d-hk,quad,kerb,over};   // (over: a highway through town is another unit's, so its kerb stays up and the paving goes over it)
    if(L.gate!==undefined&&L.fence&&L.fence!=='none'){L.gate=e.i;L._segs=undefined;}
    if(!r.foreign)made.push({r,s,m,lat:best.lat});
    lgridAdd(LGRID,{ax:px+nx*hk,ay:py+ny*hk,bx:e.x,by:e.y,hw:hw+(kerb?4:0),mouth:!over});
    if(kerb&&!over)cutKerb(pieces.get(r),s,hw,best.lat>0?1:0);
    // what stood in it
    const ax=ny,ay=-nx,inWay=(x,y,pad)=>{const u=(x-px)*nx+(y-py)*ny,v=(x-px)*ax+(y-py)*ay-sh*clamp((u-hk)/(d-hk),0,1);return u>hk-24&&u<d+2&&Math.abs(v)<hw+pad;};
    for(let i=lamps.length-1;i>=0;i--)if(inWay(lamps[i].x,lamps[i].y,5))lamps.splice(i,1);
    for(let i=trees.length-1;i>=0;i--)if(inWay(trees[i].x,trees[i].y,6+(trees[i].r||14)*.5))trees.splice(i,1);
    const T=L.stalls?{side:e.i,x:e.x,y:e.y,w}:null;if(T)L.stalls=L.stalls.filter(q=>!inThroat(T,q.x,q.y));
    gone.push(c=>inWay(c.x,c.y,16)&&!inRect(c.x,c.y,L)||(!!T&&!!c.lot&&inRect(c.x,c.y,L)&&inThroat(T,c.x,c.y)));
  }
  // the cars parked in the way go, and the rest are numbered again (a car's number is its place in the list)
  const keep=PARKED.filter(c=>c.spawn||!gone.some(f=>f(c)));
  if(keep.length<PARKED.length){
    const spawn=keep.find(c=>c.spawn);PARKED.length=0;PARKED.push(...keep);PARKED.forEach((c,k)=>c.pk=idBase(UNIT.num)*ID_SPAN+k);if(spawn)SPAWN.pk=spawn.pk;
  }
  yield 'mouths';
}
// The kerb on one side of a road drops across a mouth: that part of the pavement's runs says how far (d0, d1: 0 full height, 1 dropped)
function cutKerb(L,s,hw,si){
  if(!L)return;const F=MOUTH_FLARE,at=[s-hw-F,s-hw,s+hw,s+hw+F],dr=v=>clamp(1-(Math.abs(v-s)-hw)/F,0,1);
  for(const pc of L){
    if(pc.s1<=at[0]||pc.s0>=at[3])continue;const len=pc.s1-pc.s0,out=[];
    for(const run of pc.side[si]){
      const a=pc.s0+run.t0*len,b=pc.s0+run.t1*len,cuts=[a,...at.filter(v=>v>a+.05&&v<b-.05),b];
      if(b<=at[0]||a>=at[3]){out.push(run);continue;}
      const was=v=>run.d0===undefined?0:run.d0+(run.d1-run.d0)*clamp((v-a)/(b-a),0,1);
      for(let i=0;i+1<cuts.length;i++){const u=cuts[i],v=cuts[i+1],d0=Math.max(dr(u),was(u)),d1=Math.max(dr(v),was(v)),q={t0:(u-pc.s0)/len,t1:(v-pc.s0)/len,w:run.w};if(d0>.001||d1>.001){q.d0=d0;q.d1=d1;}out.push(q);}
    }
    pc.side[si]=out;
  }
}
function* buildLanes(S){
  const B=UNIT.box,lr=rngFactory(seedOf(UNIT.num,0x1a7e5));
  // a coarse index of road samples for this pass: nearest-road questions here reach far
  const RC=400,RS=new Map();
  for(const l of roadHash.values())for(const q of l){const k=hkey(Math.floor(q.x/RC),Math.floor(q.y/RC));let a=RS.get(k);if(!a)RS.set(k,a=[]);a.push(q);}
  const ringScan=(x,y,maxR,fn)=>{const cx=Math.floor(x/RC),cy=Math.floor(y/RC),K=Math.ceil(maxR/RC)+1;
    for(let k=0;k<=K;k++){for(let i=-k;i<=k;i++)for(let j=-k;j<=k;j++){if(Math.max(Math.abs(i),Math.abs(j))!==k)continue;const a=RS.get(hkey(cx+i,cy+j));if(a)for(const q of a)fn(q);}if(fn.done&&fn.done(k*RC))return;}};
  const nearRoad=(x,y,maxR)=>{let best=null,bd=maxR*maxR;const f=q=>{const d=(q.x-x)**2+(q.y-y)**2;if(d<bd){bd=d;best=q;}};f.done=r=>best&&bd<=r*r;ringScan(x,y,maxR,f);return best;};
  // lots on a grid, so a track can steer clear of them
  const LG=new Map();for(const l of LOTS){if(l.k==='field')continue;for(let gx=Math.floor(l.x/LCELL);gx<=Math.floor((l.x+l.w)/LCELL);gx++)for(let gy=Math.floor(l.y/LCELL);gy<=Math.floor((l.y+l.h)/LCELL);gy++){const k=hkey(gx,gy);let a=LG.get(k);if(!a)LG.set(k,a=[]);a.push(l);}}
  const inLot=(x,y,self)=>{const a=LG.get(hkey(Math.floor(x/LCELL),Math.floor(y/LCELL)));if(a)for(const l of a)if(l!==self&&inRect(x,y,l,4))return true;return false;};
  const fields=LOTS.filter(l=>l.k==='field'),fieldAt=(x,y)=>fields.length>0&&fields.some(l=>inRect(x,y,l,-6));
  const roadAt=(x,y,pad)=>forSamplesNear(x,y,90+pad,q=>Math.hypot(q.x-x,q.y-y)<q.half+pad);
  const fixed=[...RAMPS.map(r=>({x:r.x-r.rad-14,y:r.y-r.rad-14,w:2*r.rad+28,h:2*r.rad+28,r})),...MECHANICS.map(m=>({x:m.pad.x-10,y:m.pad.y-10,w:m.pad.w+20,h:m.pad.h+20}))];
  const blocked=(x,y,self)=>!inRect(x,y,B,-15)||(self.b?!inRect(x,y,self.R,6):true)&&overlapsBuilding(x-7,y-7,14,14,0)||inLot(x,y,self.lot)||overlapsReserved(x-4,y-4,8,8)||
    fixed.some(f=>inRect(x,y,f,0)&&(!f.r||inRampRect(f.r,x,y,14)!==null||!f.r.len));
  // a leg from a to b is clear: off buildings, lots and roads (except where it meets the road at b)
  const clear=(a,b,self,toRoad)=>{
    const L=Math.hypot(b.x-a.x,b.y-a.y),n=Math.max(1,Math.ceil(L/14));
    for(let i=1;i<=n;i++){const t=i/n,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
      if(blocked(x,y,self))return false;
      if(fieldAt(x,y))return false;
      if((!toRoad||L*(1-t)>24)&&roadAt(x,y,6))return false;}
    return true;
  };
  // what needs a way in
  const T=[];
  const consider=(R,kind,self)=>{
    const cx=R.x+R.w/2,cy=R.y+R.h/2,ns=nearRoad(cx,cy,Math.max(R.w,R.h)/2+6000);if(!ns)return;
    const dx=Math.max(R.x-ns.x,0,ns.x-(R.x+R.w)),dy=Math.max(R.y-ns.y,0,ns.y-(R.y+R.h)),gap=Math.hypot(dx,dy)-ns.half;
    const need=kind==='house'?36:kind==='lot'?60:90;if(gap<need)return;
    // doors: the middle of each side, a little out from the wall, the one facing the road first
    const vx=ns.x-cx,vy=ns.y-cy,face=Math.abs(vx)/R.w>Math.abs(vy)/R.h?(vx<0?2:3):(vy<0?0:1),o=10;
    const doorOf=side=>side===0?{x:cx,y:R.y-o}:side===1?{x:cx,y:R.y+R.h+o}:side===2?{x:R.x-o,y:cy}:{x:R.x+R.w+o,y:cy};
    const doors=[face,face^1,(face+2)%4,((face+2)%4)^1].map(doorOf);
    T.push({R,kind,gap,doors,self:{...self,R}});
  };
  for(const b of buildings){
    if(sliceDue())yield 'lanes';
    if(b.deck||b.mall||b.mech||b.hall||b.tower||b.part||inRect(b.x+b.w/2,b.y+b.h/2,dtBox,0)||inRect(b.x+b.w/2,b.y+b.h/2,airport,0))continue;
    if(b.driveLot){if(b.driveLot.mouth)continue;consider(b.driveLot,'house',{lot:b.driveLot});continue;}   // a house with its own drive: the drive needs the way in
    consider(b,b.house||b.farm?'house':'bld',{b});
  }
  for(const l of LOTS){
    if(!(l.k==='yard'||l.k==='scrap'||l.k==='vacant'||l.k==='parking'||l.access)||l.mall)continue;
    if(l.mouth)continue;   // (v25.0) it has a proper way in
    if(l.k==='yard'&&overlapsBuilding(l.x,l.y,l.w,l.h,26))continue;   // a yard beside a house shares its drive
    consider(l,'lot',{lot:l});
  }
  T.sort((a,b)=>a.gap-b.gap);
  const LP=new Map(),lpAdd=(x,y)=>{const k=hkey(Math.floor(x/LCELL),Math.floor(y/LCELL));let a=LP.get(k);if(!a)LP.set(k,a=[]);a.push({x,y});};
  const lanePoints=(x,y,R)=>{const out=[];for(let gx=Math.floor((x-R)/LCELL);gx<=Math.floor((x+R)/LCELL);gx++)for(let gy=Math.floor((y-R)/LCELL);gy<=Math.floor((y+R)/LCELL);gy++){const a=LP.get(hkey(gx,gy));if(a)for(const q of a)out.push(q);}return out;};
  // road-edge points near P: the nearest, plus a spread of others along nearby roads
  const roadEdges=(P,R)=>{
    const out=[],pick=[];
    const f=q=>{const d=Math.hypot(q.x-P.x,q.y-P.y);if(d<=R)pick.push({q,d});};f.done=r=>r>R;ringScan(P.x,P.y,R,f);
    pick.sort((a,b)=>a.d-b.d);
    for(const{q}of pick){if(out.length>=7)break;if(out.some(o=>Math.hypot(o.q.x-q.x,o.q.y-q.y)<70))continue;
      const ux=P.x-q.x,uy=P.y-q.y,ul=Math.hypot(ux,uy)||1;out.push({q,p:{x:q.x+ux/ul*(q.half-3),y:q.y+uy/ul*(q.half-3)}});}
    return out;
  };
  let n=0;
  for(const t of T){
    if(sliceDue())yield 'lanes';
    let path=null,road0=false;
    for(const P of t.doors){
      if(blocked(P.x,P.y,t.self))continue;
      const ns=nearRoad(P.x,P.y,t.gap+Math.max(t.R.w,t.R.h)+400);if(!ns)break;
      const near=Math.hypot(ns.x-P.x,ns.y-P.y);if(near>6000)break;
      const cands=roadEdges(P,Math.min(6000,near*1.8+120)).map(e=>({p:e.p,cost:Math.hypot(e.p.x-P.x,e.p.y-P.y),road:true}));
      for(const q of lanePoints(P.x,P.y,Math.min(near,1400))){const d=Math.hypot(q.x-P.x,q.y-P.y);if(d>8)cands.push({p:q,cost:d*.8+20,road:false});}
      cands.sort((a,b)=>a.cost-b.cost);
      for(const c of cands.slice(0,12)){if(clear(P,c.p,t.self,c.road)){path=[P,c.p];road0=c.road;break;}}
      if(!path)for(const c of cands.slice(0,6)){   // a dog-leg round whatever is in the way
        for(const M of[{x:P.x,y:c.p.y},{x:c.p.x,y:P.y}])if(clear(P,M,t.self,false)&&clear(M,c.p,t.self,c.road)){path=[P,M,c.p];road0=c.road;break;}
        if(path)break;
      }
      if(path)break;
    }
    if(!path)continue;
    // long straight legs get a gentle bend
    if(path.length===2){const[a,b]=path,L=Math.hypot(b.x-a.x,b.y-a.y);if(L>220){const k=(lr()-.5)*.14*L,m={x:(a.x+b.x)/2+(a.y-b.y)/L*k,y:(a.y+b.y)/2+(b.x-a.x)/L*k};if(clear(a,m,t.self,false)&&clear(m,b,t.self,road0))path=[a,m,b];}}
    let len=0;for(let i=1;i<path.length;i++)len+=Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y);
    const drive=t.kind==='house'&&len<180,lane={pts:path.map(q=>({x:q.x,y:q.y})),wid:drive?DRIVE_W:LANE_W,kind:drive?'drive':'lane'};
    LANES.push(lane);
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],L=Math.hypot(b.x-a.x,b.y-a.y);
      lgridAdd(LGRID,{ax:a.x,ay:a.y,bx:b.x,by:b.y,hw:lane.wid/2,lane});
      if(!drive)for(let d=30;d<L-10;d+=40)lpAdd(a.x+(b.x-a.x)*d/L,a.y+(b.y-a.y)*d/L);   // others may join a track, not a drive
    }
  }
  // trees don't grow on tracks
  for(let i=trees.length-1;i>=0;i--){const t=trees[i];if(onLane(t.x,t.y,(t.r||14)*.5))trees.splice(i,1);}
  yield 'lanes';
}

// ---------------------------------------------------------------- street furniture & crossings
// Generated from the seed on both sides, so a prop id means the same lamp post
// to the server and to every browser. Only knock-overs travel over the network.
const PCELL=200;
function gridProp(G,p){const key=hkey(Math.floor(p.x/PCELL),Math.floor(p.y/PCELL));let l=G.get(key);if(!l)G.set(key,l=[]);l.push(p);}
function addProp(k,x,y,a,extra){if(PROPS.length>=ID_SPAN-1)return null;if(XGRID.size&&raisedHits(x,y,12).some(h=>h.solid))return null;const p={id:idBase(UNIT.num)*ID_SPAN+PROPS.length,k,x,y,a:a||0,...extra};PROPS.push(p);gridProp(PGRID,p);return p;}
function propsNear(x,y,r,fn){const g0=Math.floor((x-r)/PCELL),g1=Math.floor((x+r)/PCELL),h0=Math.floor((y-r)/PCELL),h1=Math.floor((y+r)/PCELL);for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const l=PGRID.get(hkey(gx,gy));if(l)for(const q of l)fn(q);}}
function propFree(x,y,d){let ok=true;propsNear(x,y,d,q=>{if(ok&&Math.abs(q.x-x)<d&&Math.abs(q.y-y)<d)ok=false;});return ok;}
const AREA_PROPS={   // [kind, weight] picked at each kerb slot; leftover weight = empty slot
  downtown:[['meter',.18],['newsbox',.12],['bags',.16],['bin',.14],['hydrant',.07],['bench',.06]],
  uptown:[['meter',.18],['bin',.14],['bench',.1],['newsbox',.07],['hydrant',.07],['bags',.05]],
  residential:[['bin',.16],['bags',.12],['hydrant',.08],['bench',.03],['newsbox',.02]],
  suburb:[['bin',.12],['hydrant',.06],['bags',.05]],
  industrial:[['barrel',.18],['crate',.18],['cone',.12],['bags',.08],['hydrant',.05],['bin',.05]],
  park:[['bench',.22],['bin',.14]],
  airport:[['cone',.1]],
  country:[['bin',.03]]
};
// "Is any point of arr within d (a box, |dx|<d and |dy|<d) of (x,y)?" through a grid kept per array
// (rebuilt when its length changes) rather than a scan of the whole list: props were checked against
// every lamp and parked car of a unit, thousands of each in a metro.
const PT_IDX=new WeakMap(),PT_CELL=64;
function anyPointNear(arr,x,y,d){
  let I=PT_IDX.get(arr);
  if(!I||I.n!==arr.length){const g=new Map();for(const p of arr){const k=hkey(Math.floor(p.x/PT_CELL),Math.floor(p.y/PT_CELL));let l=g.get(k);if(!l)g.set(k,l=[]);l.push(p);}I={n:arr.length,g};PT_IDX.set(arr,I);}
  const g0=Math.floor((x-d)/PT_CELL),g1=Math.floor((x+d)/PT_CELL),h0=Math.floor((y-d)/PT_CELL),h1=Math.floor((y+d)/PT_CELL);
  for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const l=I.g.get(hkey(gx,gy));if(l)for(const p of l)if(Math.abs(p.x-x)<d&&Math.abs(p.y-y)<d)return true;}
  return false;
}
function propSpotOK(x,y,ri,d){
  return !(!inRect(x,y,UNIT.box,-20)||onOtherRoad(x,y,ri,10)||overlapsBuilding(x-8,y-8,16,16,4)||inRect(x,y,airport,20)||
    anyPointNear(lamps,x,y,14)||onLane(x,y,10)||RAMPS.some(r=>inRampRect(r,x,y,24)!==null)||MECHANICS.some(m=>inRect(x,y,m.pad,14))||!propFree(x,y,d));
}
function buildCrossings(){
  for(const r of roadPaths){if(r.raised)continue;
    r.crossings=[];if(!r.grid)continue;
    for(const j of r.junctions){
      const o=roadPaths[j.to];if(!o||!o.grid||j.end)continue;
      const sg=(r.signals||[]).find(q=>Math.abs(q.s-j.s)<2);
      for(const sd of[-1,1]){const sc=j.s+sd*(o.half+15);if(sc>12&&sc<r.len-12)r.crossings.push({s:sc,sig:sg?sg.sig:-1,axis:sg?sg.axis:0});}
    }
    r.crossings.sort((a,b)=>a.s-b.s);
  }
}
function* buildPropsG(){
  lamps.forEach((l,i)=>{const p=addProp('lamp',l.x,l.y,Math.atan2(l.dy,l.dx),{li:i});if(p)l.pid=p.id;});
  yield 'props';
  for(const S of SIGNALS){
    const r=roadPaths[S.roads[0]],o=roadPaths[S.roads[1]],P=sampleRoad(r,S.s[0]),Q=sampleRoad(o,S.s[1]);
    for(const sx of[-1,1])for(const sy of[-1,1]){
      const x=P.x+P.tx*sx*(o.half+9)-P.ty*sy*(r.half+9),y=P.y+P.ty*sx*(o.half+9)+P.tx*sy*(r.half+9);
      const os=Math.sign((x-P.x)*Q.tx+(y-P.y)*Q.ty)||1;
      addProp('signal',x,y,0,{f1:Math.atan2(P.ty*sx,P.tx*sx),f2:Math.atan2(Q.ty*os,Q.tx*os),sig:S.id});
    }
  }
  const rr=rngFactory(seedOf(UNIT.num,0x51ab7));
  // bus shelters on major roads
  for(const r of roadPaths){if(r.raised)continue;
    if(r.kind==='local'||r.kind==='highway'||r.kind==='country')continue;
    for(let s0=200+rr()*300;s0<r.len-120;s0+=700+rr()*900){
      if(r.junctions.some(j=>Math.abs(j.s-s0)<90))continue;
      const p=sampleRoad(r,s0),side=rr()<.5?1:-1,lat=halfAt(r,s0)+16,x=p.x-p.ty*side*lat,y=p.y+p.tx*side*lat;
      if(!propSpotOK(x,y,r.index,30)||overlapsBuilding(x-16,y-16,32,32,4))continue;
      addProp('shelter',x,y,Math.atan2(p.ty,p.tx),{nx:-p.ty*side,ny:p.tx*side});
    }
  }
  // kerbside furniture by area
  for(const r of roadPaths){if(r.raised)continue;
    if(sliceDue())yield 'props';
    for(let s0=40+rr()*60;s0<r.len-40;s0+=55+rr()*85){
      if(r.junctions.some(j=>Math.abs(j.s-s0)<(roadPaths[j.to]?.half||30)+22))continue;
      const p=sampleRoad(r,s0),side=rr()<.5?1:-1,lat=halfAt(r,s0)+15+rr()*4,x=p.x-p.ty*side*lat,y=p.y+p.tx*side*lat;
      const table=AREA_PROPS[areaKind(x,y)]||AREA_PROPS.residential;
      let roll=rr(),k=null;for(const[t,w]of table){if(roll<w){k=t;break;}roll-=w;}
      if(!k||!propSpotOK(x,y,r.index,k==='meter'?7:12))continue;
      const a=Math.atan2(p.ty,p.tx),nx=-p.ty*side,ny=p.tx*side;
      addProp(k,x,y,k==='crate'||k==='barrel'||k==='bags'?a+(rr()-.5)*1.2:a,{nx,ny});
      // meters come in runs, crates and barrels in little stacks
      if(k==='meter')for(let m=1;m<3;m++){const sm=Math.min(r.len-5,s0+m*14),q=sampleRoad(r,sm),qh=halfAt(r,sm),mx=q.x-q.ty*side*(qh+8),my=q.y+q.tx*side*(qh+8);if(propSpotOK(mx,my,r.index,6)&&areaKind(mx,my)!=='industrial')addProp('meter',mx,my,a,{nx,ny});}
      if(k==='crate'||k==='barrel')for(let m=0;m<2;m++){if(rr()<.45)continue;const ox=x+(rr()-.5)*14,oy=y+(rr()-.5)*14;if(propSpotOK(ox,oy,r.index,5))addProp(k,ox,oy,rr()*6.28,{nx,ny});}
    }
  }
  // roadworks: a taper of cones and two barriers along the gutter
  const sites=4+Math.floor(rr()*4);
  for(let t=0,made=0;t<80&&made<sites;t++){
    const r=roadPaths[Math.floor(rr()*roadPaths.length)];if(!r||r.foreign||r.len<300||r.half<24)continue;
    const s0=80+rr()*(r.len-220);if(r.junctions.some(j=>j.s>s0-90&&j.s<s0+150))continue;
    const side=rr()<.5?1:-1;made++;
    for(let i=0;i<7;i++){const q=sampleRoad(r,s0+i*13),lat=halfAt(r,s0+i*13)-4-Math.min(i,3)*1.5,x=q.x-q.ty*side*lat,y=q.y+q.tx*side*lat;if(propFree(x,y,4))addProp('cone',x,y,0,{});}
    for(const e of[-14,104]){const q=sampleRoad(r,s0+e),lat=halfAt(r,s0+e)-7,x=q.x-q.ty*side*lat,y=q.y+q.tx*side*lat;if(propFree(x,y,6))addProp('barrier',x,y,Math.atan2(q.ty,q.tx),{});}
  }
  // park paths: benches and bins around the inner edge
  for(const pk of parks){
    const per=2*(pk.w+pk.h),n=Math.floor(per/150);
    for(let i=0;i<n;i++){
      let d=(i+.3+rr()*.4)/n*per,x,y,a;const ins=28;
      if(d<pk.w){x=pk.x+d;y=pk.y+ins;a=0;}else if((d-=pk.w)<pk.h){x=pk.x+pk.w-ins;y=pk.y+d;a=Math.PI/2;}
      else if((d-=pk.h)<pk.w){x=pk.x+pk.w-d;y=pk.y+pk.h-ins;a=Math.PI;}else{d-=pk.w;x=pk.x+ins;y=pk.y+pk.h-d;a=-Math.PI/2;}
      if(onOtherRoad(x,y,-1,8)||overlapsBuilding(x-8,y-8,16,16,4)||!propFree(x,y,14))continue;
      const nx=-Math.sin(a),ny=Math.cos(a);
      addProp(rr()<.72?'bench':'bin',x,y,a,{nx,ny});
    }
  }
  // junk in yards and scrap yards, trolleys in car parks, benches on plazas
  const lotSpot=(x,y,d)=>!overlapsBuilding(x-6,y-6,12,12,2)&&propFree(x,y,d)&&!anyPointNear(PARKED,x,y,30);
  const JUNK={yard:[['tires',.25],['appliance',.2],['pallet',.15],['barrel',.12],['bags',.14],['bin',.08],['crate',.06]],
    scrap:[['tires',.45],['barrel',.2],['pallet',.15],['appliance',.12],['crate',.08]],vacant:[['tires',.3],['bags',.25],['appliance',.2],['pallet',.15],['cone',.1]]};
  for(const L of LOTS){
    if(sliceDue())yield 'props';
    if(L.props)for(const q of L.props)if(q.own||lotSpot(q.x,q.y,5))addProp(q.k,q.x,q.y,q.a,q.k==='bench'?{nx:-Math.sin(q.a),ny:Math.cos(q.a)}:q.umb?{umb:1}:{});
    if(L.junk){for(let i=0,n=3+Math.floor(rr()*5);i<n;i++){const x=L.x+8+rr()*(L.w-16),y=L.y+8+rr()*(L.h-16);if(L.wrecks.some(w=>Math.hypot(w.x-x,w.y-y)<26)||!lotSpot(x,y,6))continue;let roll=rr(),k='tires';for(const[t,w]of JUNK.yard){if(roll<w){k=t;break;}roll-=w;}addProp(k,x,y,rr()*6.28,{});}continue;}
    if(JUNK[L.k]){
      const n=L.k==='scrap'?Math.round(L.w*L.h/1500):L.k==='yard'?3+Math.floor(rr()*5):2+Math.floor(rr()*4);
      for(let i=0;i<n;i++){
        const x=L.x+8+rr()*(L.w-16),y=L.y+8+rr()*(L.h-16);
        if(L.wrecks.some(w=>Math.hypot(w.x-x,w.y-y)<26)||!lotSpot(x,y,6))continue;
        let roll=rr(),k='tires';for(const[t,w]of JUNK[L.k]){if(roll<w){k=t;break;}roll-=w;}
        addProp(k,x,y,rr()*6.28,{});
      }
    }else if(L.k==='parking'&&L.mall){
      for(let i=0;i<Math.round(L.w*L.h/9000);i++){const x=L.x+10+rr()*(L.w-20),y=L.y+10+rr()*(L.h-20);if(lotSpot(x,y,8))addProp('cart',x,y,rr()*6.28,{});}
    }else if(L.k==='plaza'){
      const cx=L.x+L.w/2,cy=L.y+L.h/2;
      for(let i=0;i<4;i++){const a=i*Math.PI/2+.4,x=cx+Math.cos(a)*L.w*.32,y=cy+Math.sin(a)*L.h*.32;if(lotSpot(x,y,8))addProp(i%2?'bin':'bench',x,y,a+Math.PI/2,{nx:-Math.cos(a),ny:-Math.sin(a)});}
    }
  }
}

// ===========================================================================
// SETTLEMENT LAYOUT: downtown grid, civic plaza, parks, industrial yard,
// airfield and the district hubs the arterials will join up.
// ===========================================================================
// the four sites an airport may take: beside the town on its north or south side, east or west
// of the street that leaves by the middle, clear of the highway; the terminal side faces the town
function airportSites(A,gy0,gy1,ccx){const g=A.tier==='intl'?STATION_GAP:0;return[{x:ccx+1200,y:gy0-400-g-A.H,flip:false},{x:ccx-1200-A.W,y:gy0-400-g-A.H,flip:false},{x:ccx+1200,y:gy1+400+g,flip:true},{x:ccx-1200-A.W,y:gy1+400+g,flip:true}];}   // (a metro's international airport stands further out: the station goes between)
// A rect in airport coordinates (x along the runway, y from the runway side toward the terminal).
function apR(dx,dy,w=0,h=0){return{x:airport.x+dx,y:airport.flip?airport.y+airport.h-dy-h:airport.y+dy,w,h};}
function settlementLayout(S,rng){
  const Sc=CITY_SCALE,used=new Set([S.name]),cols=S.cols,rows=S.rows,sx=S.sx,sy=S.sy;
  roadXs=S.roadXs.slice();roadYs=S.roadYs.slice();
  const gw=cols*sx,gh=rows*sy,x0=roadXs[0],y0=roadYs[0];
  Object.assign(dtBox,{x:x0-90*Sc,y:y0-90*Sc,w:gw+180*Sc,h:gh+180*Sc});
  if(S.kind==='city'&&cols>=3&&rows>=3){
    const bi=Math.floor(rng()*(cols-1)),bj=Math.floor(rng()*(rows-1));
    parks.push({x:roadXs[bi]+60*Sc,y:roadYs[bj]+60*Sc,w:2*sx-120*Sc,h:2*sy-120*Sc,name:genName(rng,used,['PARK','GARDENS','COMMON'])});
    let ci,cj;do{ci=Math.floor(rng()*cols);cj=Math.floor(rng()*rows);}while(ci>=bi&&ci<=bi+1&&cj>=bj&&cj<=bj+1);
    Object.assign(civic,{x:roadXs[ci]+75*Sc,y:roadYs[cj]+75*Sc,w:sx-150*Sc,h:sy-150*Sc});
  }else if(S.kind==='city'||S.kind==='town'){
    const ci=Math.floor(rng()*cols),cj=Math.floor(rng()*rows);
    Object.assign(civic,{x:roadXs[ci]+75*Sc,y:roadYs[cj]+75*Sc,w:sx-150*Sc,h:sy-150*Sc});
  }else if(S.kind==='village'&&rng()<.6){
    parks.push({x:roadXs[0]+60*Sc,y:roadYs[0]+60*Sc,w:sx-120*Sc,h:sy-120*Sc,name:S.name.split(' ')[0]+' GREEN'});
  }
  const B=UNIT.box,inner={x:B.x+300,y:B.y+300,w:B.w-600,h:B.h-600},forbidden=[dtBox];
  const free=(r,pad)=>inRect(r.x,r.y,inner)&&inRect(r.x+r.w,r.y+r.h,inner)&&!forbidden.some(f=>rectsOverlap(r,f,pad))&&!parks.some(p=>rectsOverlap(r,p,pad))&&rectClearOfRoads(r.x,r.y,r.w,r.h,90);
  const placeRect=(w,h,pad)=>{for(let t=0;t<300;t++){const r={x:inner.x+rng()*(inner.w-w),y:inner.y+rng()*(inner.h-h),w,h};if(free(r,pad))return r;}return null;};
  if(S.air){   // every city has its airport on the edge of town (a metro: its core), sized by its tier
    const A=S.air,gy0=roadYs[0]-S.ext,gy1=roadYs[roadYs.length-1]+S.ext,ccx=(roadXs[0]+roadXs[roadXs.length-1])/2;
    const cands=airportSites(A,gy0,gy1,ccx),r0=Math.floor(rng()*4);
    if(A.tier==='intl'){const c=intlSite(S);Object.assign(airport,{x:c.x,y:c.y,w:A.W,h:A.H,flip:c.flip});}   // a metro's: the site its station was laid out against
    else{   // the first free site an express line doesn't cross (the lines keep off all four where they can; one is always clear)
      const railFree=r=>!UNIT.rails||!railCorridorHit(UNIT.rails,r.x,r.y,r.w,r.h,100);
      for(const rail of[true,false]){if(airport.w>0)break;for(let k=0;k<4;k++){const c=cands[(r0+k)%4],r={x:c.x,y:c.y,w:A.W,h:A.H};if(free(r,60)&&(!rail||railFree(r))){Object.assign(airport,r,{flip:c.flip});break;}}}
    }
    if(airport.w>0){
      airport.tier=A.tier;
      airport.name=A.tier==='intl'?S.name+' INTERNATIONAL AIRPORT':A.tier==='regional'?S.name+' AIRPORT':S.kind==='city'?S.name+' AIRFIELD':S.name;
      airport.runways=A.runways.map(q=>apR(q.x,q.y,q.w,q.h));airport.taxiways=A.taxiways.map(q=>apR(q.x,q.y,q.w,q.h));
      RUNWAYS.push(...airport.runways,...airport.taxiways);forbidden.push(airport);
      airport.pads=A.pads.map(q=>apR(q.x,q.y,q.w,q.h));   // helipads
      airport.masts=A.masts.map(q=>apR(q.dx,q.dy));         // apron floodlight masts
      // the car park: on the town-side strip of the airport, where one of the downtown streets
      // runs out toward it, so a short drive joins the two (airfields too far from the grid have none)
      const edgeY=airport.flip?airport.y:airport.y+airport.h,ends=S.streets.filter(g=>g.col!==undefined&&g.col!==S.gates.col).map(g=>airport.flip?g.pts[g.pts.length-1]:g.pts[0]);
      const LT=A.lot,lm=Math.max(500,LT.w/2+120),st=A.tier==='intl'?stationAt(Math.floor((S.i+1)/METRO_B),Math.floor((S.j+1)/METRO_B)):null;
      // (at a metro the drive crosses the station strip beside the station, and the car park is there)
      const lo=st?Math.max(airport.x+lm,st.x-700):airport.x+lm,hi=st?Math.min(airport.x+airport.w-lm,st.x+700):airport.x+airport.w-lm,reach=st?Infinity:900;   // (a metro's always has one: the drive runs from the nearest street end, however far)
      let best=null;for(const e of ends){const cx=clamp(e.x,lo,hi),d=Math.hypot(cx-e.x,edgeY-e.y);if(d<reach&&(!best||d<best.d))best={d,e,cx};}
      if(best){const lot=apR(0,LT.dy,LT.w,LT.h);lot.x=best.cx-LT.w/2;airport.lot=lot;airport.lotEnd=best.e;airport.lotGate={x:best.cx,y:edgeY};}
    }
  }
  // ZONING: the land round an airport is almost always industrial. The yard goes beside the field
  // when it can (its town side, or off an end), and works districts line the field's town side and
  // its ends, clear of the airport drive and (at a metro) the station strip.
  const zoneAir=airport.w>0&&hash3(S.i,S.j,0x2d0e)<(S.kind==='city'?1:S.kind==='village'?.6:.9);   // (a city's always)
  const edgeY=airport.flip?airport.y:airport.y+airport.h,toTown=airport.flip?-1:1;
  const driveN=airport.lotEnd?Math.ceil(Math.hypot(airport.lotGate.x-airport.lotEnd.x,airport.lotGate.y-airport.lotEnd.y)/60):0,onDrive=r=>{for(let k=0;k<=driveN;k++){const t=k/driveN;if(inRect(airport.lotEnd.x+(airport.lotGate.x-airport.lotEnd.x)*t,airport.lotEnd.y+(airport.lotGate.y-airport.lotEnd.y)*t,r,200))return true;}return false;};   // (the drive's own line, not its box: it may run aslant)
  const keepOff=r=>(airport.lotEnd&&onDrive(r))||(!!UNIT.stations&&UNIT.stations.some(st=>rectsOverlap(stationRect(st,250),r,0)));
  if((S.kind==='city'&&rng()<.75)||(S.kind==='town'&&rng()<.3)||(zoneAir&&S.kind!=='village')){
    const big=S.kind==='city',yw=(big?1000:560)*Sc,yh=(big?760:440)*Sc;let r=null;
    if(zoneAir){
      const cands=[.5,.25,.75,.08,.92].map(f=>({x:airport.x+airport.w*f-yw/2,y:toTown>0?edgeY+160:edgeY-160-yh,w:yw,h:yh}));
      cands.push({x:airport.x-160-yw,y:airport.y+airport.h/2-yh/2,w:yw,h:yh},{x:airport.x+airport.w+160,y:airport.y+airport.h/2-yh/2,w:yw,h:yh});
      r=cands.find(q=>free(q,120)&&!keepOff(q))||null;
    }
    if(!r)r=placeRect(yw,yh,250*Sc);
    if(r){Object.assign(yard,r);forbidden.push(yard);}
  }
  const extra=S.metro?3+Math.floor(rng()*3):S.kind==='city'?1+Math.floor(rng()*2):S.kind==='town'&&rng()<.4?1:0;
  for(let i=0;i<extra;i++){const sz=S.kind==='city'?(500+rng()*500)*Sc:(350+rng()*300)*Sc,r=placeRect(sz,sz*(.7+rng()*.5),200*Sc);if(r)parks.push({...r,name:genName(rng,used,['PARK','GARDENS','COMMON','WOODS'])});}
  if(yard.w>0)DISTRICTS.push({x:yard.x+yard.w/2,y:yard.y+yard.h/2,type:'industrial',name:genName(rng,used,['YARDS','WORKS','DOCKS','FLATS'])});
  if(zoneAir){   // the works round the field: one name for the lot of them
    const nm=genName(rng,used,['INDUSTRIAL PARK','WORKS','TRADING ESTATE','AIRPARK']),off=700*Sc/2.2;
    const pts=[{x:airport.x+airport.w*.22,y:edgeY+toTown*off},{x:airport.x+airport.w*.5,y:edgeY+toTown*off},{x:airport.x+airport.w*.78,y:edgeY+toTown*off},{x:airport.x-off,y:airport.y+airport.h/2},{x:airport.x+airport.w+off,y:airport.y+airport.h/2}];
    for(const p of pts)if(inRect(p.x,p.y,inner)&&!inRect(p.x,p.y,dtBox,150*Sc)&&!nearForeign(p.x,p.y,200)&&!keepOff({x:p.x-1,y:p.y-1,w:2,h:2})&&!DISTRICTS.some(d=>Math.hypot(d.x-p.x,d.y-p.y)<300))DISTRICTS.push({...p,type:'industrial',name:nm,air:true});
  }
  const maxD=S.metro?30:S.kind==='city'?10:S.kind==='town'?4:2,spacing=(S.metro?900:S.kind==='city'?1100:S.kind==='town'?800:600)*Sc;
  for(let t=0;t<900&&DISTRICTS.length<maxD;t++){
    const p={x:inner.x+rng()*inner.w,y:inner.y+rng()*inner.h};
    if(inRect(p.x,p.y,dtBox,250*Sc)||inRect(p.x,p.y,airport,150*Sc)||nearForeign(p.x,p.y,200)||DISTRICTS.some(d=>Math.hypot(d.x-p.x,d.y-p.y)<spacing))continue;
    const r=rng(),type=S.kind==='city'?(r<.16?'industrial':r<.5?'suburb':r<.84?'residential':'uptown'):S.kind==='town'?(r<.1?'industrial':r<.62?'suburb':'residential'):'suburb';
    DISTRICTS.push({...p,type,name:genName(rng,used,type==='industrial'?['YARDS','WORKS','DOCKS','FLATS']:NAME_B)});
  }
  if(!DISTRICTS.length)DISTRICTS.push({x:dtBox.x+dtBox.w/2,y:dtBox.y+dtBox.h/2,type:S.kind==='city'?'residential':'suburb',name:S.name});
}

// ===========================================================================
// UNIT GENERATORS (generator functions: they yield between stages so a client
// can spread a city over several frames and a server over several ticks)
// ===========================================================================
function* genSettlement(u){
  const S=u.S;rand=rngFactory(seedOf(u.num,1));const lr=rngFactory(seedOf(u.num,2));
  // the highways out of town belong to their own units: known here, kept clear, built along
  for(const H of highwaysOf(S))for(const run of clipRuns(H.pts,S.box,300))roadPaths.push({pts:run,width:H.width,kind:H.kind,foreign:true,name:H.name});
  for(const H of lanesNear(S.box,300))for(const run of clipRuns(H.pts,S.box,300))roadPaths.push({pts:run,width:H.width,kind:H.kind,foreign:true,name:H.name});   // and the country lanes through its rural margin
  indexRoads();
  railReserve(S.box);
  settlementLayout(S,lr);
  yield 'layout';
  yield* buildRoadNetwork(S,lr);
  yield 'network';
  yield* prepareRoadsG();
  yield 'prepare';
  pruneDisconnected();
  yield 'prune';
  if(S.metro)yield* buildRing(S);
  yield 'ring';
  placeOvers(S);
  placeTunnels(S);
  yield 'overs';
  buildBuildingGrid();
  yield 'bgrid1';
  yield* buildCityG(S);
  yield 'city';
  yield* addOrganicDistricts();
  yield 'organic-end';
  placeLamps();
  greenLids();
  yield 'lamps';
  if(RENDER)yield* buildRoadPieces();
  yield 'pieces-end';
  placeMechanics(S,rngFactory(seedOf(u.num,0x9090)));
  yield 'mech';
  placeRamps(S,rngFactory(seedOf(u.num,0x4242)));
  yield 'ramps';
  buildBuildingGrid();
  yield 'bgrid2';
  seedParked(S);
  yield 'parked';
  yield* buildFill(S);
  yield 'fill-end';
  buildBuildingGrid();
  yield 'bgrid3';
  pruneCanopies();
  yield 'fill';
  railBuild(S.box,(x,y)=>inRect(x,y,S.box,0));
  yield 'rail';
  yield* buildMouths();
  yield* buildLanes(S);
  yield 'lanes-end';
  buildRoadGraph();
  yield 'graph';
  nameFeatures(S);
  yield 'races';
  buildSignals();
  yield 'signals';
  buildCrossings();
  yield 'crossings';
  yield* buildPropsG();
  yield 'props';
  yield* finalize(u);
}
function* genHighway(u){
  const H=u.H;rand=rngFactory(seedOf(u.num,1));
  if(H.ist){yield* genInterstate(u);return;}
  roadPaths.push({pts:H.pts,width:H.width,kind:H.kind,name:H.name,...(H.lane?{lane:true}:{})});
  const ends=[H.pts[0],H.pts[H.pts.length-1]],near=p=>ends.some(e=>Math.hypot(p.x-e.x,p.y-e.y)<400);
  if(H.lane){   // a lane: the highways it tees into, where it meets them
    for(const[e,T]of[[ends[0],H.ends[0]],[ends[1],H.ends[1]]])for(const run of clipRuns(T.pts,{x:e.x-600,y:e.y-600,w:1200,h:1200},0))roadPaths.push({pts:run,width:T.width,kind:T.kind,foreign:true,name:T.name});
  }else{
    for(const S of[H.A,H.B])for(const g of S.streets)if(near(g.pts[0])||near(g.pts[g.pts.length-1]))roadPaths.push({pts:g.pts,width:g.width,kind:g.kind,grid:true,foreign:true});
    // the lanes that tee into it, their first stretch
    for(const L of lanesNear(H.box,0))L.ends.forEach((T,e)=>{if(T.key!==H.key)return;const P=e?L.pts.slice(-14).reverse():L.pts.slice(0,14);roadPaths.push({pts:e?P.reverse():P,width:L.width,kind:L.kind,foreign:true,name:L.name});});
    // the interstate ramps that tee into it, their last (or first) stretch
    for(const I of interstatesNear(H.box,0))if(I.exit&&I.exit.T.key===H.key)for(const R of I.ramps)roadPaths.push({pts:R.on?R.pts.slice(0,20):R.pts.slice(-20),width:R.width,kind:'ramp',foreign:true,oneway:true,ramp:true,name:R.name});
  }
  yield* prepareRoadsG();
  if(RENDER)yield* buildRoadPieces();
  yield* finalize(u);
}
// An interstate stretch: both carriageways (one way each, the forward one on the right of the
// line), its ramps, the first of the next stretches' carriageways either end (so they join up) and
// the highway its ramps tee into, where they meet it.
const istCarriage=(H,side,k0=0,k1=H.pts.length-1)=>{const P=H.pts,out=[];for(let k=k0;k<=k1;k++){const a=P[Math.max(0,k-1)],b=P[Math.min(P.length-1,k+1)],L=Math.hypot(b.x-a.x,b.y-a.y)||1;out.push({x:P[k].x-(b.y-a.y)/L*IST.off*side,y:P[k].y+(b.x-a.x)/L*IST.off*side});}return side>0?out:out.reverse();};
export {istCarriage};
function* genInterstate(u){
  const H=u.H,base={width:IST.cw,kind:'interstate',name:H.name,oneway:true,ist:true,dir:H.dir};
  roadPaths.push({...base,pts:istCarriage(H,1),side:1},{...base,pts:istCarriage(H,-1),side:-1});
  for(const R of H.ramps)roadPaths.push({pts:R.pts,width:R.width,kind:'ramp',name:R.name,oneway:true,ramp:true,dest:R.dest,exitNo:R.exitNo,on:R.on,side:R.side});
  const nb=H.dir?[istSeg(H.a,H.b-1,1),istSeg(H.a,H.b+1,1)]:[istSeg(H.a-1,H.b,0),istSeg(H.a+1,H.b,0)];
  nb.forEach((G,e)=>{if(!G)return;const m=Math.min(30,G.pts.length-1);for(const side of[1,-1])roadPaths.push({...base,foreign:true,side,pts:e?istCarriage(G,side,0,m):istCarriage(G,side,G.pts.length-1-m,G.pts.length-1)});});
  if(H.exit)for(const run of clipRuns(H.exit.T.pts,{x:H.exit.x-1100,y:H.exit.y-1100,w:2200,h:2200},0))roadPaths.push({pts:run,width:H.exit.T.width,kind:H.exit.T.kind,foreign:true,name:H.exit.T.name});
  yield* prepareRoadsG();
  if(RENDER)yield* buildRoadPieces();
  yield* finalize(u);
}
// wind turbines standing in a chunk: a slim tower each (the rotor is drawn, not solid)
function placeTurbines(B){
  for(const F of windFarmsNear(B,0))for(const t of F.turbines){
    if(!inRect(t.x,t.y,B,0))continue;
    const R0=TURBINE.base;fillBuilding({x:t.x-R0/2,y:t.y-R0/2,w:R0,h:R0},{model:'turbine',H:TURBINE.hub+16,color:'#e9ebe8',levels:1,shop:false,noProps:true,yaw:F.wind,ph:t.ph,turbine:true});
  }
}
// utility poles along the lanes and country routes (and some highways) standing in a chunk, wires
// strung pole to pole (see polesOf)
function placePoles(B){
  for(const H of highwaysNear(B,600)){
    const P=polesOf(H);if(!P)continue;
    let run=null;
    for(let q=0;q<P.length;q++){
      const p=P[q];if(!p||!inRect(p.x,p.y,B,0)||overlapsBuilding(p.x-4,p.y-4,8,8,2)){run=null;continue;}
      const nx=P[q+1];
      if(!run||run.items.length>=6){run={k:'verge',x:p.x,y:p.y,w:0,h:0,items:[],seed:q};LOTS.push(run);}
      run.items.push({t:'pole',x:p.x,y:p.y,a:p.a,x1:nx?nx.x:undefined,y1:nx?nx.y:undefined,tall:H.kind==='highway'});
      const x0=Math.min(run.x,p.x-4),y0=Math.min(run.y,p.y-4);run.w=Math.max(run.x+run.w,p.x+4)-x0;run.h=Math.max(run.y+run.h,p.y+4)-y0;run.x=x0;run.y=y0;
      for(let i=trees.length-1;i>=0;i--)if(Math.hypot(trees[i].x-p.x,trees[i].y-p.y)<trees[i].r+6)trees.splice(i,1);
    }
  }
}
// Countryside: fields, farmsteads by the road, woods and the odd stunt ramp on a verge.
function* genChunk(u){
  const B=u.box;rand=rngFactory(seedOf(u.num,1));PARKED_FILL=0;
  for(const H of highwaysNear(B,300))for(const run of clipRuns(H.pts,B,300))roadPaths.push({pts:run,width:H.width,kind:H.kind,foreign:true,name:H.name});
  indexRoads();
  const sets=settlementsNear(B,400),inTown=(x,y,pad)=>sets.some(S=>inRect(x,y,S.box,pad));
  railReserve(B);
  if(sets.some(S=>inRect(B.x,B.y,S.box)&&inRect(B.x+B.w,B.y+B.h,S.box))){placeTurbines(B);buildBuildingGrid();placePoles(B);yield* finalize(u);return;}   // wholly inside a town: the town owns it (but the turbines and the poles along a lane in its rural margin are ours)
  const s=SEED_NUM|0,cx=B.x+B.w/2,cy=B.y+B.h/2,moist=moistureAt(cx,cy),farm=vnz(cx/15000,cy/15000,s^0x44)*(moist<.22?.3:moist<.42?.8:1);
  // land, not water: fields, farms, trees and ramps keep off lakes, playas and rivers
  const wet=(x,y,pad)=>!!waterAt(x,y,pad),wetR=(R,pad)=>wet(R.x+R.w/2,R.y+R.h/2,Math.max(R.w,R.h)/2+pad);
  // the interstates: nothing faces them, nothing is built within 26 m of their edge, and the trees
  // keep 11 m off (their verges are mown); a farm on another road may back onto one
  const ists=interstatesNear(B,800),istFree=(x,y,pad)=>!ists.length||!nearRoadLine(ists,x,y,IST.half+pad);
  const farmFree=R=>istFree(R.x+R.w/2,R.y+R.h/2,260+Math.max(R.w,R.h)/2)&&!railBlocked(R.x,R.y,R.w,R.h)&&!xOutside(R.x,R.y,R.w,R.h)&&!inTown(R.x+R.w/2,R.y+R.h/2,Math.max(R.w,R.h)/2+40)&&!wetR(R,30)&&!overlapsBuilding(R.x,R.y,R.w,R.h,16)&&rectClearOfRoads(R.x,R.y,R.w,R.h,22)&&!LOTS.some(l=>rectsOverlap(l,R,14));
  if(PLACES.chunk)yield* PLACES.chunk(B,PLACE_TOOLS);   // (v23.1) a cartridge's own place, before anything else takes the ground
  // hamlets where a country lane tees into a highway (a little under half of them): a few houses
  // along both roads near the corner, and perhaps a chapel, a gas station or a diner on it
  for(const L of lanesNear(B,0))L.ends.forEach((T,e)=>{
    const P=e?L.pts[L.pts.length-1]:L.pts[0];
    if(!inRect(P.x,P.y,B,0)||inTown(P.x,P.y,900))return;
    const hr=rngFactory(seedOf(L.num,0x4a3e+e));if(hr()>.45)return;
    const api=parcelApi(hr,'country');api.free=farmFree;
    const runs=roadPaths.filter(r=>r.foreign&&(r.name===L.name||r.name===T.name));
    const nearS=r=>{let best=Infinity,bs=0;for(let q=0;q<=r.len;q+=20){const p=sampleRoad(r,q),d=Math.hypot(p.x-P.x,p.y-P.y);if(d<best){best=d;bs=q;}}return best<120?bs:null;};
    let corner=hr()<.7;
    for(const r of runs){
      const s0=nearS(r);if(s0===null)continue;
      for(const dir of r.name===L.name?[s0<r.len/2?1:-1]:[1,-1])for(const side of[1,-1]){
        for(let d=220+hr()*80,n=0;d<1000&&n<3;d+=200+hr()*90){
          const sq=s0+dir*d;if(sq<40||sq>r.len-40)break;
          const p=sampleRoad(r,sq),nx=-p.ty*side,ny=p.tx*side,front=frontFrom(nx,ny);
          const type=corner&&d<520&&r.name===T.name?pick(['church','gas','diner','church'],hr):'home';
          const {F,D}=parcelSize(type,hr),R=siteRect(p.x+nx*(r.half+26+D/2),p.y+ny*(r.half+26+D/2),front,F,D);
          if(!farmFree(R)||!inRect(R.x+R.w/2,R.y+R.h/2,B,-Math.max(F,D)/2))continue;
          if(hr()<(type==='home'?.72:1)&&PARCELS[type].build(api,site(R,front),{})){n++;if(type!=='home')corner=false;}
        }
      }
    }
  });
  yield;
  placeTurbines(B);
  // fields
  const nF=farm>.42?2+Math.floor(rand()*5):farm>.3?Math.floor(rand()*2):0;
  for(let t=0,made=0;t<nF*8&&made<nF;t++){
    const w=500+rand()*700,h=380+rand()*560,R={x:B.x+40+rand()*(B.w-80-w),y:B.y+40+rand()*(B.h-80-h),w,h};
    if(!farmFree(R))continue;
    LOTS.push({k:'field',...R,crop:pick(['wheat','corn','furrow','hay','green','furrow']),rows:rand()<.5?0:1,seed:Math.floor(rand()*1e6)});made++;
  }
  yield;
  // farmsteads beside the road: house, barn, sometimes a junk yard, a pickup out front
  const homes=[];
  for(const r of roadPaths){
    if(r.kind==='interstate'||r.kind==='ramp')continue;
    for(let d=200+rand()*400;d<r.len-150;d+=500+rand()*900){
      if(rand()>(farm>.3?.45:.2))continue;
      const p=sampleRoad(r,d),side=rand()<.5?1:-1,nx=-p.ty*side,ny=p.tx*side;
      const hw=100+rand()*35,hd=90+rand()*30,set=r.half+90+rand()*80,hx=p.x+nx*(set+hd/2),hy=p.y+ny*(set+hd/2),HR={x:hx-hw/2,y:hy-hd/2,w:hw,h:hd};
      if(!farmFree(HR))continue;
      fillBuilding(HR,{color:pick(['#c9c0ae','#b9a58c','#d8d2c2','#a8b0a4','#c2b8a3']),levels:1+(rand()<.4?1:0),house:true,shop:false,farm:true});
      homes.push(HR);
      const bw=200+rand()*120,bd=140+rand()*80,bset=set+hd+90+rand()*80,along=(rand()-.5)*160,bx=p.x+nx*(bset+bd/2)+p.tx*along,by=p.y+ny*(bset+bd/2)+p.ty*along,BR={x:bx-bw/2,y:by-bd/2,w:bw,h:bd};
      const barn=farmFree(BR)?fillBuilding(BR,{color:pick(['#8a3b2e','#7a3428','#9a4a32','#6f6a5e']),levels:1,barn:true,kind:'warehouse',shop:false,H:70+rand()*20,farm:true}):null;
      // the garden behind the house, silos, a farmyard, a pen, an orchard or greenhouses
      {const front=frontFrom(nx,ny),api=parcelApi(rand,'country');
        api.free=R=>!xOutside(R.x,R.y,R.w,R.h)&&!inTown(R.x+R.w/2,R.y+R.h/2,Math.max(R.w,R.h)/2+40)&&!wetR(R,20)&&!overlapsBuilding(R.x,R.y,R.w,R.h,2)&&rectClearOfRoads(R.x,R.y,R.w,R.h,22)&&!LOTS.some(l=>rectsOverlap(l,R,6))&&inRect(R.x+R.w/2,R.y+R.h/2,B,-Math.max(R.w,R.h)/2);
        const H=buildings[buildings.length-(barn?2:1)];farmExtras(api,site(HR,front),H,barn);}
      if(rand()<.25){const yw=90+rand()*60,yh=80+rand()*40,YR={x:HR.x+(rand()<.5?-yw-14:hw+14),y:HR.y,w:yw,h:yh};if(farmFree(YR))addJunkLot(YR,'yard',rand);}
      if(rand()<.7){const px=hx-nx*(hd/2+36)+p.tx*(hw/2+26),py=hy-ny*(hd/2+36)+p.ty*(hw/2+26);if(!hitBuilding(px,py,28,16)&&rectClearOfRoads(px-24,py-24,48,48,4)&&inRect(px,py,B,-30))parkCar(rand()<.75?'pickup':'van',px,py,Math.atan2(ny,nx)+(rand()<.5?0:Math.PI),pick(PAINT));}
      for(let k=0,n=2+Math.floor(rand()*3);k<n;k++){const a=rand()*6.28,rr=130+rand()*90,tx=hx+Math.cos(a)*rr,ty=hy+Math.sin(a)*rr,tr=9+rand()*8;if(inRect(tx,ty,B,-tr)&&istFree(tx,ty,110+tr)&&!overlapsBuilding(tx-tr,ty-tr,2*tr,2*tr,6)&&rectClearOfRoads(tx-tr,ty-tr,2*tr,2*tr,8)&&!LOTS.some(l=>inRect(tx,ty,l,6))&&!wet(tx,ty,tr))trees.push({x:tx,y:ty,r:tr});}
    }
  }
  yield;
  // along the highways: now and then a gas station, a diner or a motel, and billboards
  FILL_N={};
  for(const r of roadPaths){
    if(r.kind!=='highway')continue;
    for(let d=300+rand()*1200;d<r.len-300;d+=900+rand()*1600){
      const p=sampleRoad(r,d),side=rand()<.5?1:-1,nx=-p.ty*side,ny=p.tx*side,front=frontFrom(nx,ny),roll=rand();
      if(roll<.16){
        const type=roll<.08?'gas':roll<.12?'diner':'motel',{F,D}=parcelSize(type,rand),R=siteRect(p.x+nx*(r.half+50+D/2),p.y+ny*(r.half+50+D/2),front,F,D);
        if(!farmFree(R)||!inRect(R.x+R.w/2,R.y+R.h/2,B,-Math.max(F,D)/2)||(FILL_N[type]||0)>=1)continue;
        const api=parcelApi(rand,'country');api.free=farmFree;
        if(PARCELS[type].build(api,site(R,front),{}))FILL_N[type]=1;
      }else if(roll<.4){
        const R=siteRect(p.x+nx*(r.half+46),p.y+ny*(r.half+46),front,70,14);
        if(!farmFree(R)||!inRect(R.x+R.w/2,R.y+R.h/2,B,-40))continue;
        const L={k:'verge',...R,items:[],seed:Math.floor(rand()*1e6)};L.items.push({t:'billboard',x:R.x+R.w/2,y:R.y+R.h/2,a:Math.atan2(-ny,-nx),col:pick(['#c0392b','#2f6f8f','#d9a441','#3f7a52','#7b4f9a','#e8e4d8']),seed:L.seed});LOTS.push(L);
      }
    }
  }
  yield;
  // hedgerows along the field edges
  for(const L of LOTS){
    if(L.k!=='field')continue;
    const edges=[[L.x,L.y,L.x+L.w,L.y],[L.x+L.w,L.y,L.x+L.w,L.y+L.h],[L.x+L.w,L.y+L.h,L.x,L.y+L.h],[L.x,L.y+L.h,L.x,L.y]];
    for(const[x0,y0,x1,y1]of edges){const len=Math.hypot(x1-x0,y1-y0),nx=(y1-y0)/len,ny=-(x1-x0)/len;if(rand()<.35)continue;
      for(let d=30+rand()*40;d<len-20;d+=55+rand()*70){if(rand()<.35)continue;const tx=x0+(x1-x0)*d/len-nx*14,ty=y0+(y1-y0)*d/len-ny*14,tr=6+rand()*5;
        if(inRect(tx,ty,B,-tr)&&!inTown(tx,ty,30)&&istFree(tx,ty,110+tr)&&rectClearOfRoads(tx-tr,ty-tr,2*tr,2*tr,8)&&!overlapsBuilding(tx-tr,ty-tr,2*tr,2*tr,6)&&!wet(tx,ty,tr))trees.push({x:tx,y:ty,r:tr,hedge:true});}}
  }
  // woods: dense where the woodland noise is high (more of it in wet country, hardly any in the
  // desert), a lone tree here and there elsewhere; wetland lakes and rivers get trees along the shore
  const step=115,wood=.56+(.5-moist)*.34,lone=moist<.22?.004:moist<.42?.012:moist>.7?.05:.025;
  const shores=lakesNear(B,300).filter(q=>!q.dry),banks=riversNear(B,300);
  for(let gx=B.x+step/2;gx<B.x+B.w;gx+=step)for(let gy=B.y+step/2;gy<B.y+B.h;gy+=step){
    const x=gx+(rand()-.5)*step*.9,y=gy+(rand()-.5)*step*.9,f=vnz(x/5200,y/5200,s^0x55)*.7+vnz(x/1500,y/1500,s^0x66)*.3;
    let p=f>wood?(f-wood)*2.6:lone;
    if(moist>.32&&(shores.some(q=>Math.abs(Math.hypot(q.x-x,q.y-y)-q.R*.85)<q.R*.25)||banks.some(R=>{const d=riverDist(R,x,y);return d&&d.d<d.w/2+160;})))p=Math.max(p,.22);
    if(rand()>p)continue;
    const r=8+rand()*9;
    if(!inRect(x,y,B,-r)||inTown(x,y,40)||!istFree(x,y,110+r)||!rectClearOfRoads(x-r,y-r,2*r,2*r,10)||overlapsBuilding(x-r,y-r,2*r,2*r,8)||LOTS.some(l=>inRect(x,y,l,4))||wet(x,y,r+6))continue;
    trees.push({x,y,r,wild:true});
  }
  yield;
  buildBuildingGrid();yield* buildMouths();yield* buildLanes(null);
  // a ramp on a verge now and then
  if(rand()<.14&&roadPaths.length)for(let t=0;t<40;t++){
    const r=roadPaths[Math.floor(rand()*roadPaths.length)];if(r.kind==='interstate'||r.kind==='ramp')continue;const s0=rand()*r.len,p=sampleRoad(r,s0),side=rand()<.5?1:-1,len=110+rand()*40,wid=42,height=34+rand()*22,off=r.half+60+wid/2+rand()*40;
    const x=p.x-p.ty*side*off,y=p.y+p.tx*side*off;
    if(inTown(x,y,200)||LOTS.some(l=>inRect(x,y,l,90))||onLane(x,y,len)||wet(x,y,len))continue;
    if(addRamp(x,y,Math.atan2(p.ty,p.tx)+(rand()<.5?0:Math.PI),len,wid,height))break;
  }
  for(let i=trees.length-1;i>=0;i--)if(RAMPS.some(r=>inRampRect(r,trees[i].x,trees[i].y,22)!==null))trees.splice(i,1);
  placePoles(B);
  railBuild(B,(x,y)=>!sets.some(S=>inRect(x,y,S.box,0)));
  const rng=rngFactory(seedOf(u.num,0x7a11ce)),used=new Set();for(const r of RAMPS)r.name=genName(rng,used,JUMP_WORDS);
  buildBuildingGrid();
  yield* finalize(u);
}
// lots with a hard surface a little above the ground (cars ride on it)
const PAVED_LOTS=new Set(['parking','plaza','scrap','forecourt','court','storage','depot','containers','drive']);
function* finalize(u){
  yield* shapeBuildings();
  for(const p of parks)addArea(p,1.6,'park');
  if(civic.w>0){addArea(civic,1.6,'civic');addArea({x:civic.x+60,y:civic.y+60,w:civic.w-120,h:civic.h-120},1.9,'civic');}
  if(airport.w>0){addArea(airport,1.6,'airport');for(const r of RUNWAYS)addArea(r,2.6,'runway');}
  if(yard.w>0)addArea(yard,1.6,'yard');
  for(const l of LOTS)if(PAVED_LOTS.has(l.k))addArea(l,1.6,'lot');
  for(const m of MECHANICS)addArea(m.pad,1.7,'mech');
  for(const r of RAMPS)addRampCell(r);
  let h=2166136261;const mix=v=>{h=Math.imul(h^(Math.round(v*4)|0),16777619);};
  for(const b of buildings){mix(b.x);mix(b.y);mix(b.w);mix(b.h);mix(b.top);for(const w of b.wings||[]){mix(w.x);mix(w.y);mix(w.w);mix(w.top);}}
  for(const r of roadPaths)if(!r.foreign){mix(r.len);mix(r.width);}
  for(const l of LOTS){mix(l.x);mix(l.y);mix(l.w);}
  for(const r of RAMPS){mix(r.x);mix(r.y);}
  for(const l of LANES)for(const q of l.pts){mix(q.x);mix(q.y);}
  mix(PROPS.length);mix(PARKED.length);mix(trees.length);mix(lamps.length);
  u.hash=(h>>>0).toString(16);
  u.layout={key:u.key,name:u.S?u.S.name:'',kind:u.S?u.S.kind:'country',box:u.box,dtBox,airport,civic,yard,station:UNIT.station?{key:UNIT.station.key,name:UNIT.station.name,door:UNIT.station.door,hall:UNIT.station.hall}:null,parks:parks.slice(),DISTRICTS:DISTRICTS.slice(),RUNWAYS:RUNWAYS.slice()};
}

// ===========================================================================
// STREAMING: units are generated on demand around a set of focus points
// (players, the camera), committed to the loaded world in one go, and
// forgotten again once nobody is near.
// ===========================================================================
export const genSlow=[];const GEN_SLOW=12;
const units=new Map(),LAYOUTS=new Map(),unitListeners=[],freeSlots=[];
const propById=new Map(),rampById=new Map(),raceById=new Map(),signalById=new Map();
export function onUnits(fn){unitListeners.push(fn);return()=>{const i=unitListeners.indexOf(fn);if(i>=0)unitListeners.splice(i,1);};}
const now=()=>(typeof performance!=='undefined'?performance.now():Date.now());
function chunkUnit(cx,cy){return{key:'C:'+cx+':'+cy,num:unitNum(3,cx,cy),box:{x:cx*CHUNK,y:cy*CHUNK,w:CHUNK,h:CHUNK},kind:'chunk'};}
function wantedUnits(foci,R){
  const out=new Map();
  for(const f of foci){
    const box={x:f.x-R,y:f.y-R,w:2*R,h:2*R};
    for(const S of settlementsNear(box))if(rectDist(S.box,f.x,f.y)<R&&!out.has(S.key))out.set(S.key,{key:S.key,num:S.num,box:S.box,S,spawn:S.spawn,kind:'settlement'});
    for(const H of highwaysNear(box,0,true))if(!H.ramp&&rectDist(H.box,f.x,f.y)<R&&!out.has(H.key))out.set(H.key,{key:H.key,num:H.num,box:H.box,H,kind:H.ist?'interstate':'highway'});
    for(let cx=Math.floor((f.x-R)/CHUNK);cx<=Math.floor((f.x+R)/CHUNK);cx++)for(let cy=Math.floor((f.y-R)/CHUNK);cy<=Math.floor((f.y+R)/CHUNK);cy++){
      const k='C:'+cx+':'+cy;if(out.has(k))continue;const u=chunkUnit(cx,cy);if(rectDist(u.box,f.x,f.y)<R)out.set(k,u);
    }
  }
  return out;
}
function stepUnit(u){
  if(!u.gen){u.ctx=newCtx(u);setCtx(u.ctx);u.gen=(u.S?genSettlement:u.H?genHighway:genChunk)(u);u.ctx=getCtx();setCtx(GLOBAL);}
  const G=getCtx();setCtx(u.ctx);let r;const t0=now();sliceT0=t0;
  try{r=u.gen.next();}finally{u.ctx=getCtx();setCtx(G);}
  const dt=now()-t0;if(dt>GEN_SLOW)genSlow.push({unit:u.key,kind:u.S?u.S.kind:u.H?'highway':'chunk',after:u.stage||'start',ms:Math.round(dt)});u.stage=r.value;if(genSlow.length>500)genSlow.shift();
  if(r.done){const c0=now();commitUnit(u);const dc=now()-c0;if(dc>GEN_SLOW)genSlow.push({unit:u.key,kind:u.S?u.S.kind:u.H?'highway':'chunk',after:'commit',ms:Math.round(dc)});}
}
const tag=(list,u,dst)=>{for(const it of list){it._u=u;dst.push(it);}};
// ---------------------------------------------------------------- fences
// Fences break: each side of a fenced lot is cut into fixed segments with stable keys
// (lot uid : side : index), so the server, every client and a late joiner agree on which bit
// of fence a car went through. FGRID finds the fenced lots near a point.
const FCELL=400,FGRID=new Map();
export const FENCE_SEG={wood:16,picket:16,chain:16,iron:16,rail:24,hedge:20,wall:24,hoarding:24};
function fenceGate(L){return L.k==='garden'?14:L.mouth?Math.max(28,L.mouth.w-4):28;}   // (v25.0) as wide as the way in
// [x0,y0,x1,y1] of a lot's four sides in facade order (0 -y, 1 +y, 2 -x, 3 +x)
const lotSide=(L,i)=>[[L.x,L.y,L.x+L.w,L.y],[L.x,L.y+L.h,L.x+L.w,L.y+L.h],[L.x,L.y,L.x,L.y+L.h],[L.x+L.w,L.y,L.x+L.w,L.y+L.h]][i];
export function fenceSegs(L){
  if(L._segs)return L._segs;
  const out=[],seg=FENCE_SEG[L.fence]||16;
  if(!L.fence||L.fence==='none')return L._segs=out;
  for(let i=0;i<4;i++){
    if(L.open&&L.open.includes(i))continue;
    const[x0,y0,x1,y1]=lotSide(L,i),len=Math.hypot(x1-x0,y1-y0),n=Math.max(1,Math.round(len/seg)),ux=(x1-x0)/len,uy=(y1-y0)/len;
    const g=i===L.gate?fenceGate(L):0,g0=(len-g)/2,g1=(len+g)/2;
    for(let k=0;k<n;k++){
      let a=len*k/n,b=len*(k+1)/n;
      if(g){if(a>=g0&&b<=g1)continue;if(a<g0&&b>g0)b=g0;else if(a<g1&&b>g1)a=g1;if(b-a<2)continue;}
      out.push({key:L.uid+':'+i+':'+k,x0:x0+ux*a,y0:y0+uy*a,x1:x0+ux*b,y1:y0+uy*b,side:i,nx:uy,ny:-ux,len:b-a});
    }
  }
  return L._segs=out;
}
export function fencedLotsNear(x,y,r,fn){const g0=Math.floor((x-r)/FCELL),g1=Math.floor((x+r)/FCELL),h0=Math.floor((y-r)/FCELL),h1=Math.floor((y+r)/FCELL);
  for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const l=FGRID.get(hkey(gx,gy));if(l)for(const L of l)if(x>L.x-r&&x<L.x+L.w+r&&y>L.y-r&&y<L.y+L.h+r)fn(L);}}
const fenceByKey=new Map();   // lot uid → lot (to look a key up)
export function fenceSegOf(key){const i=key.indexOf(':'),L=fenceByKey.get(key.slice(0,i));if(!L)return null;const g=fenceSegs(L).find(q=>q.key===key);return g?{seg:g,lot:L}:null;}
function gridFences(u,lots){
  lots.forEach((L,i)=>{
    if(!L.fence||L.fence==='none')return;
    L.uid=u.num+'.'+i;fenceByKey.set(L.uid,L);
    for(let gx=Math.floor(L.x/FCELL);gx<=Math.floor((L.x+L.w)/FCELL);gx++)for(let gy=Math.floor(L.y/FCELL);gy<=Math.floor((L.y+L.h)/FCELL);gy++){const k=hkey(gx,gy);let l=FGRID.get(k);if(!l)FGRID.set(k,l=[]);l.push(L);u.cells.f.push(k);}
  });
}
function mergeGrid(src,dst,u,keys){for(const[k,l]of src){let d=dst.get(k);if(!d)dst.set(k,d=[]);for(const it of l){if(it._u===undefined)it._u=u;d.push(it);}keys.push(k);}}
function commitUnit(u){
  const C=u.ctx;u.state='ready';u.loadedAt=now();
  const map=new Array(C.roadPaths.length).fill(-1);u.roads=[];
  C.roadPaths.forEach((r,li)=>{if(r.foreign)return;const slot=freeSlots.length?freeSlots.pop():roadPaths.length;map[li]=slot;roadPaths[slot]=r;u.roads.push(r);});
  for(const r of u.roads){
    r.junctions=r.junctions.filter(j=>map[j.to]>=0).map(j=>({...j,to:map[j.to]}));
    for(const sg of r.signals||[])sg.road=undefined;
    r.index=map[r.index];r.unit=u;roadPaths[r.index]=r;
  }
  for(const S of C.SIGNALS)S.roads=S.roads.map(i=>map[i]);
  for(const m of C.MECHANICS)m.ri=map[m.ri];
  for(const R of C.RACES)R.ri=map[R.ri];
  u.cells={road:[],b:[],p:[],a:[],r:[],l:[],f:[],o:[],t:[],x:[]};
  for(const[k,l]of C.roadHash){let d=null;for(const smp of l){if(map[smp.ri]<0)continue;smp.ri=map[smp.ri];smp._u=u;if(!d){d=roadHash.get(k);if(!d)roadHash.set(k,d=[]);u.cells.road.push(k);}d.push(smp);}}
  linkUnit(u);
  tag(C.buildings,u,buildings);for(const b of C.buildings)gridBuilding(bgrid,b);
  for(const b of C.buildings)for(let gx=Math.floor(b.x/BGRID);gx<=Math.floor((b.x+b.w)/BGRID);gx++)for(let gy=Math.floor(b.y/BGRID);gy<=Math.floor((b.y+b.h)/BGRID);gy++)u.cells.b.push(hkey(gx,gy));
  tag(C.trees,u,trees);tag(C.lamps,u,lamps);tag(C.roadPieces,u,roadPieces);tag(C.LOTS,u,LOTS);tag(C.LANES,u,LANES);
  tag(C.RAMPS,u,RAMPS);tag(C.MECHANICS,u,MECHANICS);tag(C.RACES,u,RACES);tag(C.SIGNALS,u,SIGNALS);tag(C.PROPS,u,PROPS);
  for(const p of C.PROPS)propById.set(p.id,p);for(const r of C.RAMPS)rampById.set(r.id,r);for(const R of C.RACES)raceById.set(R.id,R);for(const S of C.SIGNALS)signalById.set(S.id,S);
  mergeGrid(C.PGRID,PGRID,u,u.cells.p);mergeGrid(C.AGRID,AGRID,u,u.cells.a);mergeGrid(C.RGRID,RGRID,u,u.cells.r);mergeGrid(C.OGRID,OGRID,u,u.cells.o);mergeGrid(C.TGRID,TGRID,u,u.cells.t);mergeGrid(C.XGRID,XGRID,u,u.cells.x);mergeGrid(C.LGRID,LGRID,u,u.cells.l);gridFences(u,C.LOTS);
  u.parked=C.PARKED;u.lanes=C.LANES;u.trees=C.trees;u.lamps=C.lamps;u.lots=C.LOTS;u.buildings=C.buildings;u.props=C.PROPS;u.pieces=C.roadPieces;u.ramps=C.RAMPS;u.races=C.RACES;u.mechanics=C.MECHANICS;
  if(u.S)LAYOUTS.set(u.key,u.layout);
  surfDirty(u);roadGraph=null;u.ctx=null;u.gen=null;
  for(const fn of unitListeners.slice())fn('load',u);
}
function addJ(r,j){if(r.junctions.some(q=>q.to===j.to&&Math.abs(q.s-j.s)<120))return;r.junctions.push(j);r.junctions.sort((a,b)=>a.s-b.s);}
function addEndJ(r,endS,o,gap){r.junctions=r.junctions.filter(j=>!(j.to===o.ri&&Math.abs(j.s-endS)<120));r.junctions.push({s:endS,to:o.ri,ts:o.s,end:true,gap});r.junctions.sort((a,b)=>a.s-b.s);}
// Junctions between this unit's roads and roads already loaded (a highway meeting a town's gate).
function linkUnit(u){
  // the scans below only act on other units' samples: skip any whose hash cells hold none
  const fc=new Map(),foreign=k=>{let v=fc.get(k);if(v===undefined){v=false;const a=roadHash.get(k);if(a)for(const o of a){const R=roadPaths[o.ri];if(R&&R.unit!==u){v=true;break;}}fc.set(k,v);}return v;};
  const anyForeign=(x,y,rad)=>{const c0=Math.floor((x-rad)/HASH),c1=Math.floor((x+rad)/HASH),r0=Math.floor((y-rad)/HASH),r1=Math.floor((y+rad)/HASH);
    for(let cx=c0;cx<=c1;cx++)for(let cy=r0;cy<=r1;cy++)if(foreign(hkey(cx,cy)))return true;return false;};
  for(const r of u.roads){
    for(let s=0;s<=r.len;s+=SAMPLE_STEP){const p=sampleRoad(r,s);if(!anyForeign(p.x,p.y,11))continue;forSamplesNear(p.x,p.y,11,o=>{const R=roadPaths[o.ri];if(!R||R.unit===u||Math.hypot(o.x-p.x,o.y-p.y)>=11||gradeSep(r,R))return;addJ(r,{s,to:o.ri,ts:o.s,end:false,gap:0});addJ(R,{s:o.s,to:r.index,ts:s,end:false,gap:0});});}
    for(const endS of[0,r.len]){const p=sampleRoad(r,endS);if(!anyForeign(p.x,p.y,95))continue;let best=null,bd=95;forSamplesNear(p.x,p.y,95,o=>{const R=roadPaths[o.ri];if(!R||R.unit===u||gradeSep(r,R))return;const d=Math.hypot(o.x-p.x,o.y-p.y);if(d<bd){bd=d;best=o;}});if(best)addEndJ(r,endS,best,bd);}
  }
  for(const R of roadPaths){
    if(!R||R.unit===u)continue;
    for(const endS of[0,R.len]){const p=sampleRoad(R,endS);if(!inRect(p.x,p.y,u.box,120))continue;let best=null,bd=95;
      forSamplesNear(p.x,p.y,95,o=>{const Q=roadPaths[o.ri];if(!Q||Q.unit!==u||gradeSep(R,Q))return;const d=Math.hypot(o.x-p.x,o.y-p.y);if(d<bd){bd=d;best=o;}});if(best)addEndJ(R,endS,best,bd);}
  }
}
function filterInPlace(a,keep){let k=0;for(let i=0;i<a.length;i++)if(keep(a[i]))a[k++]=a[i];a.length=k;}
// Units dropped together are taken out of the world's lists in one pass (each pass is over every
// road piece, prop, building and tree loaded, and a dozen countryside squares often go at once).
function unloadUnits(us){
  if(!us.length)return;
  for(const u of us)for(const fn of unitListeners.slice())fn('unload',u);
  const dead=new Set(us),slots=new Set();
  for(const u of us){   // road slots are freed unit by unit, in the same order as one at a time
    const mine=new Set(u.roads.map(r=>r.index));
    for(const s of mine){slots.add(s);roadPaths[s]=undefined;freeSlots.push(s);}
    while(roadPaths.length&&roadPaths[roadPaths.length-1]===undefined){const s=roadPaths.length-1;roadPaths.length=s;const i=freeSlots.indexOf(s);if(i>=0)freeSlots.splice(i,1);}
  }
  for(const r of roadPaths)if(r)r.junctions=r.junctions.filter(j=>!slots.has(j.to));
  const mine=it=>!dead.has(it._u);
  for(const a of[buildings,trees,lamps,roadPieces,LOTS,RAMPS,MECHANICS,RACES,SIGNALS,PROPS,LANES])filterInPlace(a,mine);
  const clean=(G,keys)=>{for(const k of new Set(keys)){const l=G.get(k);if(!l)continue;filterInPlace(l,mine);if(!l.length)G.delete(k);}};
  for(const u of us){
    clean(roadHash,u.cells.road);clean(bgrid,u.cells.b);clean(PGRID,u.cells.p);clean(AGRID,u.cells.a);clean(RGRID,u.cells.r);clean(OGRID,u.cells.o);clean(TGRID,u.cells.t);clean(XGRID,u.cells.x);clean(LGRID,u.cells.l);clean(FGRID,u.cells.f);for(const L of u.lots||[])if(L.uid)fenceByKey.delete(L.uid);
    for(const p of u.props)propById.delete(p.id);for(const r of u.ramps)rampById.delete(r.id);for(const R of u.races)raceById.delete(R.id);
  }
  for(const[id,S]of signalById)if(dead.has(S._u))signalById.delete(id);
  for(const u of us){LAYOUTS.delete(u.key);u.state='gone';surfDirty(u);}
  roadGraph=null;
}
// Load what's needed around the focus points (nearest first) within a time budget,
// and drop units nobody is near any more. Returns how much is still to do.
// ahead: also work out the water this far round the first focus with any time left (the client's
// far terrain reaches 6 km); a unit's own water is always worked out before its first step.
const WET=new WeakMap();let aheadKey='',aheadGen=null;
export function streamWorld(foci,{load=12000,keep=15000,budget=6,ahead=0}={}){
  const t0=now(),want=wantedUnits(foci,load),drop=[];
  for(const u of[...units.values()]){
    if(u.spawnPin)continue;
    let far=true;for(const f of foci)if(rectDist(u.box,f.x,f.y)<keep){far=false;break;}
    if(far){if(u.state==='ready')drop.push(u);units.delete(u.key);}
  }
  {const u0=now();unloadUnits(drop);const du=now()-u0;if(du>GEN_SLOW)genSlow.push({unit:drop.length+' units',kind:'unload',after:'-',ms:Math.round(du)});}
  for(const[k,d]of want)if(!units.has(k))units.set(k,{...d,state:'pending'});
  const dist0=u=>{let m=Infinity;for(const f of foci)m=Math.min(m,rectDist(u.box,f.x,f.y));return m;};
  const pend=[...units.values()].filter(u=>u.state!=='ready').sort((a,b)=>dist0(a)-dist0(b));
  let steps=0;
  const left=u=>({pending:pend.filter(q=>q.state!=='ready').length,steps,nearest:dist0(u)});
  for(const u of pend){
    let g=WET.get(u);if(g===undefined)WET.set(u,g=waterPrefetch(u.box));
    while(g){steps++;if(g.next().done){WET.set(u,g=null);break;}if(now()-t0>budget)return left(u);}
    while(u.state!=='ready'){stepUnit(u);steps++;if(now()-t0>budget)return left(u);}
  }
  if(ahead&&foci.length){
    const f=foci[0],k=Math.floor(f.x/SET_CELL)+','+Math.floor(f.y/SET_CELL)+','+ahead;
    if(k!==aheadKey){aheadKey=k;aheadGen=waterPrefetch({x:f.x-ahead,y:f.y-ahead,w:2*ahead,h:2*ahead},true);}
    while(aheadGen&&now()-t0<budget)if(aheadGen.next().done)aheadGen=null;
  }
  return{pending:0,steps,nearest:Infinity};
}
// Everything within `r` of the points, now (blocking). For spawning and teleports.
export function ensureAround(foci,r=6000){for(let k=0;k<1000;k++)if(streamWorld(foci,{load:r,keep:Math.max(r+3000,keepRadius(foci)),budget:Infinity}).pending===0)return;}
let lastKeep=15000;const keepRadius=()=>lastKeep;
export function setKeepRadius(r){lastKeep=r;}
export function isLoadedAt(x,y,r=0){for(const u of units.values())if(u.state==='ready'&&rectDist(u.box,x,y)<=r)return true;return false;}
export function unitStats(){let ready=0,pending=0;for(const u of units.values())u.state==='ready'?ready++:pending++;return{ready,pending,roads:roadPaths.filter(Boolean).length,buildings:buildings.length,trees:trees.length,props:PROPS.length,pieces:roadPieces.length};}
export function loadedUnits(){return[...units.values()].filter(u=>u.state==='ready');}

// ===========================================================================
// RUNTIME QUERIES: what is here, what is it called, where is the nearest …
// ===========================================================================
function layoutAt(x,y){
  if(GEN())return{dtBox,yard,parks,airport,civic,DISTRICTS,name:UNIT.S?UNIT.S.name:'',kind:UNIT.S?UNIT.S.kind:'country',box:UNIT.box};
  const i0=Math.round(x/SET_CELL),j0=Math.round(y/SET_CELL);
  for(let i=i0-1;i<=i0+1;i++)for(let j=j0-1;j<=j0+1;j++){const S=settlement(i,j);if(inRect(x,y,S.box))return LAYOUTS.get(S.key)||null;}
  return null;
}
function nearestDistrict(L,x,y){let best=L.DISTRICTS[0],bd=Infinity;for(const d of L.DISTRICTS){const dd=(d.x-x)**2+(d.y-y)**2;if(dd<bd){bd=dd;best=d;}}return best;}
// What kind of place is this? Drives prop mix (shared) and litter density (client).
function areaKind(x,y){
  const L=layoutAt(x,y);if(!L||!L.DISTRICTS.length)return'country';
  if(inRect(x,y,L.dtBox,0))return'downtown';
  if(inRect(x,y,L.yard,150))return'industrial';
  if(L.parks.some(q=>inRect(x,y,q,30)))return'park';
  if(inRect(x,y,L.airport,60))return'airport';
  return nearestDistrict(L,x,y).type;
}
function districtFor(x,y){const L=layoutAt(x,y);if(!L||!L.DISTRICTS.length)return{x,y,type:'country',name:regionName(x,y)};return nearestDistrict(L,x,y);}
function districtAt(x,y){
  const L=layoutAt(x,y);
  if(!L){const ns=nearestRoadSample(x,y,140),R=ns&&roadPaths[ns.ri];return R&&R.name&&Math.hypot(ns.x-x,ns.y-y)<R.half+40?R.name:regionName(x,y);}
  if(inRect(x,y,L.airport))return L.airport.name||L.name;
  for(const p of L.parks)if(inRect(x,y,p))return p.name;
  if(inRect(x,y,L.civic))return L.kind==='city'?'CIVIC CENTER':'TOWN HALL';
  if(inRect(x,y,L.dtBox))return L.kind==='city'?'DOWNTOWN':L.kind==='town'?'HIGH STREET':L.name;
  return nearestDistrict(L,x,y).name;
}
// The town (or the countryside) a point belongs to.
function townAt(x,y){
  const i0=Math.round(x/SET_CELL),j0=Math.round(y/SET_CELL);
  for(let i=i0-1;i<=i0+1;i++)for(let j=j0-1;j<=j0+1;j++){const S=settlement(i,j);if(inRect(x,y,S.box))return S.name;}
  return regionName(x,y);
}
function nearestLayout(x,y,want){let best=null,bd=Infinity;for(const L of LAYOUTS.values()){const R=want(L);if(!R||!(R.w>0))continue;const d=Math.hypot(R.x+R.w/2-x,R.y+R.h/2-y);if(d<bd){bd=d;best=L;}}return best;}
// Random point on a loaded road between minD and maxD from (x,y).
function roadSpotNear(x,y,minD,maxD,rng=rnd,tries=80,filter=null){
  for(let i=0;i<tries;i++){
    const a=rng()*Math.PI*2,d=minD+(maxD-minD)*Math.sqrt(rng()),ns=nearestRoadSample(x+Math.cos(a)*d,y+Math.sin(a)*d,260);if(!ns)continue;
    const r=roadPaths[ns.ri];if(!r||ns.s<40||ns.s>r.len-40)continue;
    const p=sampleRoad(r,ns.s),dd=Math.hypot(p.x-x,p.y-y);if(dd<minD||dd>maxD)continue;
    if(filter&&!filter(r,p,ns.s))continue;
    return{r,s:ns.s,p};
  }
  return null;
}

// Forget everything and start a new seed. The spawn town is built straight away;
// the rest streams in around whoever is playing.
export function buildWorld(seed,options={}){
  RENDER=options.render!==false;
  FILL_DENSITY=FILL_DENSITIES[options.fill]!==undefined?options.fill:'full';FILL_KEEP=FILL_DENSITIES[FILL_DENSITY];
  WORLD_SEED=normalizeCitySeed(seed||randomSeedName());SEED_NUM=hashSeed(WORLD_SEED);
  setCtx(GLOBAL);
  units.clear();LAYOUTS.clear();freeSlots.length=0;
  // every cache of the skeleton is a function of the seed: a new city starts them all afresh (kept,
  // a city rebuilt in the same page stood on the last one's stations, lakes and lines)
  for(const m of[SETTLE,HWAYS,terrainHeightCache,hwCells,LAKES,RIVERS,RIVER_CELLS,TOWN_FP,METROS,REGION_HUB,LANE_SK,WINDS,STATIONS,RAILNB,RAILLINES,RAILPATHS,railCells,STNGEOM,STNCELLS,ISTN,ISTS,ISTD])m.clear();
  LH_I=LH_J=NaN;LH_S=[];
  for(const a of[buildings,trees,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,RACES,LOTS,PROPS,SIGNALS,parks,RUNWAYS,LANES,vehicles,peds])a.length=0;
  for(const m of[roadHash,bgrid,PGRID,AGRID,RGRID,LGRID,FGRID,fenceByKey,surfCache,vehicleById,propById,rampById,raceById,signalById])m.clear();
  roadGraph=null;nextVehicleId=1;Object.assign(SPAWN,{x:0,y:0,a:0,pk:-1});INTERIORS.clear();PLACES.reset?.();
  const S0=settlement(0,0),u={key:S0.key,num:S0.num,box:S0.box,S:S0,spawn:true,spawnPin:!!options.pinSpawn,kind:'settlement',state:'pending'};
  units.set(u.key,u);
  while(u.state!=='ready')stepUnit(u);
  return worldFingerprint();
}
export function worldFingerprint(){
  const u=units.get('S:0:0');
  return {seed:WORLD_SEED,generator:12,density:FILL_DENSITY,hash:u?u.hash:'',spawn:{x:Math.round(SPAWN.x),y:Math.round(SPAWN.y)},town:u?u.S.name:'',
    buildings:buildings.length,roads:roadPaths.filter(Boolean).length,props:PROPS.length,lots:LOTS.length,ramps:RAMPS.length,mechanics:MECHANICS.length,races:RACES.length,units:units.size};
}
export function worldSeed(){return WORLD_SEED;}
export function seedNumber(){return SEED_NUM;}
export const propOf=id=>propById.get(id),rampOf=id=>rampById.get(id),raceOf=id=>raceById.get(id),signalOf=id=>signalById.get(id);
export const unitOf=key=>units.get(key);
export function nearestCivic(x,y){const L=nearestLayout(x,y,L=>L.civic);return L?L.civic:null;}
export function nearestYard(x,y){const L=nearestLayout(x,y,L=>L.yard);return L?L.yard:null;}   // a town's scrap yard

// ---- ways in (v20.0) ---------------------------------------------------------------------------
// Which walls of a block have shopfronts, and whether it wears a pitched roof (shared, so the door
// you can walk through is where the client draws it). A shop parcel (store, strip, mall) fronts its
// street. A plain block keeps its shop only where trade is: most of downtown, half of uptown, the
// odd corner shop in the residential streets, very few out in the suburbs; never a house or a
// pitched-roof block. Downtown and uptown a shop turns the corner onto a side street.
export const SIDE_N=[[0,-1],[0,1],[-1,0],[1,0]];
const SHOP_ODDS={downtown:.9,uptown:.55,residential:.2,suburb:.06};
export function isPitched(b,d){
  if(b.house)return true;
  const cx=b.x+b.w/2,cy=b.y+b.h/2;d=d||districtFor(cx,cy);
  return b.kind==='block'&&!b.fill&&b.levels<=2&&Math.min(b.w,b.h)<190&&areaKind(cx,cy)!=='downtown'&&(d.type==='suburb'||d.type==='residential'||d.type==='country')&&hash3(b.id,1,71)<.85;
}
export function shopSides(b,pitched,d){
  if(b._shops!==undefined)return b._shops;
  const cx=b.x+b.w/2,cy=b.y+b.h/2;d=d||districtFor(cx,cy);if(pitched===undefined)pitched=isPitched(b,d);
  if(!b.shop||b.house||pitched||b.front===undefined)return b._shops=null;
  const S=[false,false,false,false];
  if(b.fill){S[b.front]=true;return b._shops=S;}
  const ak=areaKind(cx,cy),zone=ak==='downtown'?'downtown':d.type;
  if(!(hash3(b.id,5,71)<(SHOP_ODDS[zone]||0)))return b._shops=null;
  S[b.front]=true;
  if(zone==='downtown'||zone==='uptown')for(let si=0;si<4;si++){
    if(si===b.front)continue;const[nx,ny]=SIDE_N[si],mx=si<2?cx:(si===2?b.x:b.x+b.w),my=si<2?(si===0?b.y:b.y+b.h):cy;
    if(nearestRoadSample(mx+nx*45,my+ny*45,60))S[si]=true;
  }
  return b._shops=S;
}
// The front door: the middle of the front wall, or between two bays of windows when the wall has
// an odd number of them (the facade's bays are 4.3 m, BAY1).
export const ENT_BAY1=43;
export function entranceOf(b){
  const si=b.front??0,[nx,ny]=SIDE_N[si],along=si<2?b.w:b.h,D=b.door,wall=D?D.width:along,nb=Math.max(1,Math.round(wall/ENT_BAY1)),o=D?D.in:0;   // (v25.6: in a forecourt or a house's recess, `wall` is the piece the door is in)
  const shift=(D?D.along:0)+(b.mall||b.bank||nb%2===0||D&&nb===1?0:(wall/nb)*.5*(hash3(b.id,9,71)<.5?-1:1)),ux=si<2?1:0,uy=si<2?0:1;
  return{x:(si<2?b.x+b.w/2:(si===2?b.x:b.x+b.w))+ux*shift-nx*o,y:(si<2?(si===0?b.y:b.y+b.h):b.y+b.h/2)+uy*shift-ny*o,nx,ny,si,shift,along};
}
// (v21.25) A building's entrance as it is drawn (drawEntrance and towerEntrance in game.js take their
// numbers from here): the steps up to its door, which you walk up, and what stands out from the wall
// that you can't walk through (a tower's glass porch, a bank's columns, a mall's canopy posts, a
// house porch's posts). null: none drawn (a garage; a shopfront, which has its own doors).
// In the entrance's frame a runs along the wall (ux,uy), o out from it (nx,ny), from the door (ex,ey).
export const TOWER_PORCH={pw:46,po:16,ph:34,dw:20};
export function entranceParts(b){
  if(b._entP!==undefined)return b._entP;
  const si=b.front;if(si===undefined||b.kind==='garage')return b._entP=null;
  const S=shopSides(b);if(S&&S[si]&&!b.mall&&!b.bank&&!b.store)return b._entP=null;
  const E=entranceOf(b),[nx,ny]=SIDE_N[si],ux=si<2?1:0,uy=si<2?0:1,zd=b.base+1.4,along=E.along,tower=b.kind==='tower',house=!!b.house;
  const TP=TOWER_PORCH,start=tower?TP.po:0,g=terrainHeight(E.x+nx*(tower?TP.po+10:14),E.y+ny*(tower?TP.po+10:14)),rise=Math.max(1.6,zd-g);
  const n=Math.max(tower?1:2,Math.min(8,Math.ceil(rise/1.8))),sh=rise/n;
  const sw=tower?TP.pw+6:b.bank?Math.min(along*.6,70):b.mall?Math.min(along*.3,80):house?16:22;
  const solids=[],cols=[],box=(a0,a1,o0,o1,z0,z1)=>{const P=(a,o)=>[E.x+ux*a+nx*o,E.y+uy*a+ny*o],[x0,y0]=P(a0,o0),[x1,y1]=P(a1,o1);solids.push({x:Math.min(x0,x1),y:Math.min(y0,y1),w:Math.abs(x1-x0),h:Math.abs(y1-y0),z0,z1});};
  // (v22.17) a tower's porch is solid, its doors shut: they are in its front, and that is where you go in and come out
  if(tower)box(-TP.pw/2,TP.pw/2,0,TP.po,Math.min(b.base,g),zd+TP.ph);
  else if(b.bank){const cn=Math.max(4,2*Math.round(sw/28));for(let i=0;i<cn;i++){const a=-sw/2+sw*(i+.5)/cn;cols.push(a);box(a-2,a+2,3,7,b.base,b.top-8);}}   // (an even count: the door between two, not behind one)
  else if(b.mall){for(const a of[-sw/2-5,sw/2+5])box(a-1.2,a+1.2,14.8,17.2,b.base,b.base+19);}
  else if(house){const pw=9.5+10,po=15;for(const a of[-pw/2+1.2,pw/2-1.2])box(a-.7,a+.7,po-1.9,po-.5,b.base,zd+21+4);}
  return b._entP={ex:E.x,ey:E.y,nx,ny,ux,uy,si,zd,n,sh,sw,start,tower,solids,cols,reach:start+3*n+2};
}
// the top of the entrance step under (x,y), or null (the treads: tread i reaches 3(i+1) out past the
// porch and is 1.2 wider than the one above it, its top i steps below the door's sill)
function stepTop(x,y){
  let best=null;const a0=Math.floor((x-60)/BGRID),a1=Math.floor((x+60)/BGRID),c0=Math.floor((y-60)/BGRID),c1=Math.floor((y+60)/BGRID);
  for(let gx=a0;gx<=a1;gx++)for(let gy=c0;gy<=c1;gy++){const l=bgrid.get(hkey(gx,gy));if(!l)continue;
    for(const b of l){if(x<b.x-60||x>b.x+b.w+60||y<b.y-60||y>b.y+b.h+60)continue;const e=entranceParts(b);if(!e)continue;
      const dx=x-e.ex,dy=y-e.ey,o=dx*e.nx+dy*e.ny,a=Math.abs(dx*e.ux+dy*e.uy);if(o<0||o>=e.reach)continue;
      const i=Math.max(Math.floor(Math.max(0,o-e.start)/3),Math.ceil((2*a-e.sw)/1.2));if(i<0||i>=e.n)continue;
      const t=e.zd-Math.max(0,i)*e.sh;if(best===null||t>best)best=t;}}
  return best;
}
// something of an entrance in the way of a body of radius r at (x,y), standing at z (half r: the radius
// keeps a body clear of walls; between a bank's columns a person fits)
function entranceBlocked(b,x,y,r,z,margin){
  const e=entranceParts(b);if(!e)return false;r*=.5;
  for(const s of e.solids){if(z>=s.z1-margin||z<s.z0-8)continue;const cx=clamp(x,s.x,s.x+s.w),cy=clamp(y,s.y,s.y+s.h);if(Math.hypot(x-cx,y-cy)<r)return true;}
  return false;
}
// What a building is inside (null: no way in — tanks, silos, stacks, piers, the station hall,
// half-built frames, parking decks and the mechanics' workshops, which have their own doors).
const NO_INSIDE=new Set(['tank','silo','gsilo','stack','flare','turbine','headhouse','steeple','column','sphere','island','container','frame','pier','stationHall']);
export function interiorKindOf(b){
  if(!b||b.sealed||b.deck||b.station||b.mech||b.kind==='garage'||b.kind==='pier'||NO_INSIDE.has(b.model)||b.w<24||b.h<24)return null;
  if(b._ik!==undefined)return b._ik;
  const m=b.model,k=b.kind;let ik;
  if(b.house||m==='mobile')ik='house';
  else if(m==='cabin')ik='cabin';else if(m==='motel')ik='motel';else if(m==='church')ik='church';else if(m==='diner')ik='diner';
  else if(b.gasShop)ik='mart';else if(b.store||b.mall)ik='store';else if(m==='showroom')ik='showroom';else if(b.bank)ik='bank';else if(b.hall)ik='civic';
  else if(b.barn)ik='barn';else if(m==='greenhouse')ik='greenhouse';else if(m==='factory')ik='factory';else if(k==='warehouse'||m==='storage')ik='warehouse';
  else if(m==='garage')ik='garage';else if(m==='shed')ik='shed';
  else if(k==='tower')ik='office';
  else{
    const cx=b.x+b.w/2,cy=b.y+b.h/2,d=districtFor(cx,cy),pitched=isPitched(b,d),sh=shopSides(b,pitched,d);
    if(sh)ik='boutique';
    else if(pitched)ik='house';
    else if(areaKind(cx,cy)==='downtown'||d.type==='downtown'||d.type==='industrial')ik='office';
    else if(d.type==='uptown')ik=hash3(b.id,11,71)<.5?'office':'apartment';
    else ik=b.levels>=3?'apartment':hash3(b.id,11,71)<.7?'house':'office';
  }
  return b._ik=ik;
}
// ---- doors (v21.25) -------------------------------------------------------------------------------
// A shopfront wall as the client draws it (shopfront in game.js, which takes its units from here):
// corner to corner less the near chamfer, walked round the building, so "along" runs the same way
// on every side; split into units of 6.4-8.4 m (a terrace's own count), each with a door near one end.
// (v25.6) how much of the plot's corner q (0 to 3, round from its x and y) a wing has cut off
export const cutOf=(b,q)=>{if(b.wings)for(const w of b.wings)if(w.cut&&w.cut[q]&&w.z0<=b.base&&Math.abs(w.x-b.x+(q===1||q===2?w.w-b.w:0))<.01&&Math.abs(w.y-b.y+(q>1?w.h-b.h:0))<.01)return w.cut[q];return 0;};
export function shopWall(b,si){
  const{x,y,w,h}=b,k=Math.max(2,Math.min(5.5,Math.min(w,h)*.03)),K=[0,1,2,3].map(q=>cutOf(b,q)||k),S=[[x+K[0],y,x+w-K[1],y],[x+w-K[2],y+h,x+K[3],y+h],[x,y+h-K[3],x,y+K[0]],[x+w,y+K[1],x+w,y+h-K[2]]][si];
  const wl=Math.hypot(S[2]-S[0],S[3]-S[1])||1;
  return{x0:S[0],y0:S[1],ux:(S[2]-S[0])/wl,uy:(S[3]-S[1])/wl,nx:SIDE_N[si][0],ny:SIDE_N[si][1],wl};
}
export function shopUnits(b,si,wl){
  const n=b.units>1&&b.fill?b.units:Math.max(1,Math.min(8,Math.round(wl/(64+hash3(b.id,7+si,173)*20)))),uw=wl/n,units=[];
  for(let i=0;i<n;i++){const a0=i*uw;units.push({i,a0,a1:a0+uw,da:a0+(hash3(b.id,i*13+1+si*101,177)<.5?uw*.22:uw*.78)});}
  return{n,uw,units};
}
// A building that is one business (a mall, a big store, a bank, a diner, a gas station shop, the
// city hall) is one inside whatever door you use; a row of shop units is a shop behind each door.
const oneBusiness=b=>!!(b.mall||b.bank||b.hall||b.gasShop||b.model==='diner'||(b.store&&b.units===undefined));
export const splitsIntoUnits=b=>!oneBusiness(b)&&!!(b.shop&&shopSides(b));
// A building's doors, worked out from the building itself (nothing is listed ahead): the door at
// entranceOf, and on each shopfront wall every unit's door. A door: (x,y) on the wall, (nx,ny) out
// of it, si its wall, i its unit (-1: the main door), id (its name within the building).
// (v22.17) how far out from the wall the main door is: a tower's are in the front of its glass porch
function porchOut(b){if(b.porch)return b.porch;const e=entranceParts(b);return e&&e.tower?TOWER_PORCH.po:0;}
export function doorsOf(b){
  if(b._doors)return b._doors;
  const S=interiorKindOf(b)?shopSides(b):null,out=[];
  const E=entranceOf(b),o=porchOut(b),main={x:E.x+E.nx*o,y:E.y+E.ny*o,nx:E.nx,ny:E.ny,si:E.si,i:-1,id:'m',porch:o>0};
  if(!S||oneBusiness(b))out.push(main);
  if(S)for(let si=0;si<4;si++){if(!S[si])continue;const Wl=shopWall(b,si);
    for(const u of shopUnits(b,si,Wl.wl).units)out.push({x:Wl.x0+Wl.ux*u.da,y:Wl.y0+Wl.uy*u.da,nx:Wl.nx,ny:Wl.ny,si,i:u.i,id:si+':'+u.i,unit:u});}
  return b._doors=out;
}
// the door of b nearest a point
export function doorNear(b,x,y){let best=null,bd=Infinity;for(const d of doorsOf(b)){const dd=Math.hypot(d.x-x,d.y-y);if(dd<bd){bd=dd;best=d;}}return best;}
// The way in within reach of (x,y) for a person at height z: { b, door }. A shop without units
// (a gas station shop, a diner, a store) anywhere along its front; any other building at a door.
export function doorAtPoint(x,y,reach=16,z){
  let best=null,bd=reach,bestDoor=null;
  buildingsNear(x,y,240,b=>{
    if(!interiorKindOf(b))return;
    if(z!==undefined&&Math.abs(z-b.base)>12)return;
    if(isShop(b)&&!shopSides(b)){const d=shopDoor(b,x,y),dd=Math.hypot(d.x-x,d.y-y);if(dd<bd){bd=dd;best=b;bestDoor=doorsOf(b)[0];}return;}
    for(const d of doorsOf(b)){const dd=Math.hypot(d.x-x,d.y-y);if(dd<bd){bd=dd;best=b;bestDoor=d;}}
  });
  return best?{b:best,door:bestDoor}:null;
}
export function doorAt(x,y,reach=16,z){const h=doorAtPoint(x,y,reach,z);return h?h.b:null;}
// A building's inside, built once and kept (keyed by building, and by door for a shop unit) for as
// long as this world stands.
const INTERIORS=new Map();
// A town built on demand and kept, however far the player goes: a cartridge may need one before you get there.
export function settlementReady(key){const u=units.get(key);return !!u&&u.state==='ready';}
export function pinSettlement(key){
  const m=/^S:(-?\d+):(-?\d+)$/.exec(key);if(!m)return null;
  const S=settlement(+m[1],+m[2]);if(!S)return null;
  let u=units.get(key);if(!u){u={key:S.key,num:S.num,box:S.box,S,spawn:false,kind:'settlement',state:'pending'};units.set(key,u);}
  u.spawnPin=true;
  let g=WET.get(u);if(g===undefined)WET.set(u,g=waterPrefetch(u.box));
  while(g){if(g.next().done){WET.set(u,null);break;}}
  while(u.state!=='ready')stepUnit(u);
  return u;
}
// Where a door of b is on the inside's walls: the wall ('front', 'back', 'left', 'right') and how
// far along it (0..1). The inside's x runs along the front wall the way the world's x (or y) does,
// its y from the back wall (0) to the front (D), as v20.0 laid it out.
function exitOfDoor(b,d,frontSi){
  const fx=frontSi<2,along=fx?(d.x-b.x)/b.w:(d.y-b.y)/b.h,depth=fx?b.h:b.w;
  if(d.si===frontSi)return{side:'front',t:along};
  if(d.si===(frontSi^1))return{side:'back',t:along};
  const dist=frontSi===0?d.y-b.y:frontSi===1?b.y+b.h-d.y:frontSi===2?d.x-b.x:b.x+b.w-d.x;
  const lowSide=fx?2:0;   // the wall at the low end of the front's axis is the inside's left
  return{side:d.si===lowSide?'left':'right',t:1-dist/depth};
}
// an inside made afresh, with a cartridge's room in it or none (interiorFor keeps the one players see)
export function insideOf(b,room=null){
  const kind=interiorKindOf(b),E=entranceOf(b),along=E.along,depth=E.si<2?b.h:b.w;
  const D=doorsOf(b),spec={kind,L:along,D:depth,seed:hash3(Math.round(b.x),Math.round(b.y),SEED_NUM)*4294967296,exit:.5+E.shift/along,room};
  // one business with several doors: a doorway inside for each, where it is outside
  if(D.length>1)spec.exits=D.map(d=>d.i<0?{side:'front',t:spec.exit}:exitOfDoor(b,d,E.si));
  const I=genInterior(spec);
  I.id=b.id;I.key=String(b.id);I.outDoors=D.length>1?D:[D[0]];return I;
}
// A shop unit's inside comes from its door: the seed is the door's place in the world, its size the
// unit's width and the building's depth behind it (at most 16 m), its kind the row's (a store row's
// units are small stores; a shop row's are mostly boutiques, some small stores, by the door's place).
function unitGen(b,d){
  const u=d.unit,depth=d.si<2?b.h:b.w,h=hash3(Math.round(d.x),Math.round(d.y),SEED_NUM);
  const kind=doorKind(b,d);
  // the unit's own x runs as the wall is walked, so its door is where it is outside
  const I=genInterior({kind,L:u.a1-u.a0,D:Math.min(depth,160),seed:h*4294967296,exit:(u.da-u.a0)/(u.a1-u.a0),unit:true});
  I.id=b.id;I.key=b.id+':'+d.id;I.outDoors=[d];return I;
}
// what is behind a door, for the prompt at it (a shop unit's kind without building its inside)
export function doorKind(b,d){return splitsIntoUnits(b)&&d&&d.unit?(b.store||hash3(Math.round(d.x),Math.round(d.y),SEED_NUM^0x5a5a)<.2?'store':'boutique'):interiorKindOf(b);}
export function interiorKey(b,d){return splitsIntoUnits(b)&&d&&d.unit?b.id+':'+d.id:String(b.id);}
// The inside behind door d of b (d left out: its first door, the main one where it has one).
export function interiorFor(b,d){
  const kind=interiorKindOf(b);if(!kind)return null;
  if(!d)d=doorsOf(b)[0];
  const unit=splitsIntoUnits(b)&&d&&d.unit,key=unit?b.id+':'+d.id:String(b.id);
  let I=INTERIORS.get(key);if(I)return I;
  I=unit?unitGen(b,d):insideOf(b,PLACES.room?.(b,kind)||null);
  if(INTERIORS.size>400)INTERIORS.delete(INTERIORS.keys().next().value);
  INTERIORS.set(key,I);return I;
}
// a building by its id, near a point (where its door is)
export function buildingById(id,x,y){let out=null;buildingsNear(x,y,400,b=>{if(b.id===id)out=b;});return out;}
// Where you stand outside a door, facing out, when you leave (and where you're kept, a step in from
// the doorway, while you're inside). d left out: the main door.
export function doorPost(b,d){
  if(!d){const E=entranceOf(b),o=porchOut(b);d={x:E.x+E.nx*o,y:E.y+E.ny*o,nx:E.nx,ny:E.ny,porch:o>0};}
  const o=d.porch?6:10;   // (v22.17) close to a porch's glass: some towers stand right by the kerb
  return{x:d.x+d.nx*o,y:d.y+d.ny*o,a:Math.atan2(d.ny,d.nx),inX:d.x-d.nx*6,inY:d.y-d.ny*6};
}
// The door a player inside came in by, from the building and where they are kept (P.x, P.y): the
// server sends no more than that, and client and server work it out the same way.
export function doorInside(b,x,y){return doorNear(b,x,y);}
// the door outside that doorway k of an inside leads out of (the first that maps to it)
export function exitDoor(I,k){const j=I.doorExit.indexOf(k);return I.outDoors[j>=0?j:0];}
export { INTERIOR_KINDS, atExit, atTill, exitAt, exitOut };
export function layouts(){return LAYOUTS;}

export {
  railPrefetch as __railPrefetch,waterPrefetch as __lookAhead,LAKES as __lakes,RAILLINES as __railLines,highway as __highway,rgbaColor,shade,buildings,trees,lamps,roadPaths,roadPieces,RUNWAYS,RACES,
  randomSeedName,terrainHeight,districtFor,sampleRoad,halfAt,rectClearOfRoads,onOtherRoad,nearestRoadSample,
  AIR,WINGS,AIR_SPEC,ALT_MAX,highwaysNear,hitBuilding,wallAt,roofTop,wingOver,wingDist,surfaceOffset,surfZ,MECHANICS,RAMPS,rampHeight,rampAt,physGround,groundZ,raisedAt,raisedHits,raisedOver,tunnelAt,overAt,overBlocked,onRamp,BGRID,bgrid,roofAt,playerGround,
  deckUV,deckXY,deckLevels,deckSurface,deckBlocked,solidAt,DECK_FH,DECK_T,DECK_WALL,DECK_CORE,DECK_SLAB,DECK_STEP,
  districtAt,townAt,regionName,TYPES,PAINT,addVehicle,bodyNumber,vehCircles,findRoute,PROPS,propsNear,areaKind,LOTS,
  SIGNALS,signalState,routePoints,settlement,highway,settlementsNear,moistureAt,roadSpotNear,layoutAt,areasAt,LANES,onLane
};
