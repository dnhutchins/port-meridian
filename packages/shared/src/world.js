// Port Meridian — shared, deterministic city generator and world queries.
// Runs unchanged in the browser (rendering + client prediction), in the Node
// room workers (authoritative simulation) and in the offline local host.
// Same seed → same city, byte for byte, as the v8.6 browser generator.
import { CITY_LAYOUT_SCALE, WORLD_BOUNDS, hashSeed, normalizeCitySeed } from './index.js';

export const WORLD={w:WORLD_BOUNDS.width,h:WORLD_BOUNDS.height};
export const CITY_SCALE=CITY_LAYOUT_SCALE;
export function rngFactory(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
let rand=rngFactory(20261130);             // world-generation stream; reseeded by buildWorld()
const rnd=Math.random;                     // runtime behaviour
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const smooth01=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const angleWrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const pick=(arr,r=rand)=>arr[Math.floor(r()*arr.length)];
export function hash3(a,b,c){let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+Math.imul(c|0,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
export function inRect(x,y,r,pad=0){return x>=r.x-pad&&x<=r.x+r.w+pad&&y>=r.y-pad&&y<=r.y+r.h+pad;}
export const vehicleById=new Map();
let nextVehicleId=0;
export const SPAWN={x:0,y:0,a:0,carId:-1};
export const RACES=[];
export function allocVehicleId(min=0){nextVehicleId=Math.max(nextVehicleId,min);return nextVehicleId++;}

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
// ===== WORLD GENERATION (moved verbatim from the v8.6 client) =====
const buildings=[],trees=[],vehicles=[],peds=[],lamps=[],roadPaths=[],roadPieces=[];
const parks=[],airport={x:550,y:560,w:1650,h:1000,name:'MERIDIAN AIRFIELD'},civic={x:0,y:0,w:0,h:0},yard={x:0,y:0,w:1250,h:950},dtBox={x:0,y:0,w:0,h:0};
const shore={base:5660,a1:118,f1:690,p1:.35,a2:54,f2:1770,p2:1.1},RUNWAYS=[];
let roadXs=[],roadYs=[],DISTRICTS=[],HILLS=[],WAVES=[],WORLD_SEED='',SEED_NUM=0,totalRoadLen=0;

const SEED_ADJ=['amber','brisk','copper','dusky','emerald','foggy','golden','hazy','indigo','jade','keen','lunar','misty','neon','olive','rusty','salty','tidal','velvet','windy','quiet','bright','silver','crimson'];
const SEED_NOUN=['harbor','falcon','ferry','lantern','marina','orchid','pier','quarry','raven','signal','tower','umbra','viaduct','wharf','yonder','zephyr','beacon','canal','delta','ember','summit','alley','bridge','comet'];
const randomSeedName=()=>`${pick(SEED_ADJ,rnd)}-${pick(SEED_NOUN,rnd)}-${10+Math.floor(rnd()*90)}`;

function riverShoreX(y){return shore.base+shore.a1*Math.sin(y/shore.f1+shore.p1)+shore.a2*Math.sin(y/shore.f2+shore.p2);}
function baseTerrainHeight(x,y){
  let z=24;
  for(const w of WAVES)z+=w.a*Math.sin(x*w.kx+y*w.ky+w.p);
  for(const h of HILLS){const dx=(x-h.x)/h.rx,dy=(y-h.y)/h.ry,e=dx*dx+dy*dy;if(e<9)z+=h.a*Math.exp(-e);}
  const bankDist=riverShoreX(y)-x;
  z-=32*(1-smooth01(bankDist/(330*CITY_SCALE)));
  const ax=clamp(Math.min(x-airport.x,airport.x+airport.w-x),0,260*CITY_SCALE);
  const ay=clamp(Math.min(y-airport.y,airport.y+airport.h-y),0,260*CITY_SCALE);
  const airportBlend=smooth01(Math.min(ax,ay)/(150*CITY_SCALE));
  z=z*(1-airportBlend)+18*airportBlend;
  return clamp(z,-24,240);
}
const terrainHeightCache=new Map();
function terrainHeight(x,y){
  const ix=Math.round(x*10),iy=Math.round(y*10),key=ix*1000000+iy;
  const cached=terrainHeightCache.get(key);if(cached!==undefined)return cached;
  const h=x>=riverShoreX(y)?-24:baseTerrainHeight(x,y);
  if(terrainHeightCache.size>240000)terrainHeightCache.clear();
  terrainHeightCache.set(key,h);return h;
}

// ---- place names -------------------------------------------------------------
const NAME_A=['Harbor','Cedar','Mill','Ridge','Copper','Lantern','Willow','Fox','Salt','Iron','Kings','Elm','Brook','Ferry','Granite','Maple','Raven','Signal','Pier','Orchard','Union','Larch','Hollow','Beacon','Chapel','Tanner','Glass','Juniper','Ash','Quarry'];
const NAME_B=['Heights','Side','Point','Hill','Vale','Crossing','Gate','Row','End','Flats','Quarter','Village','Junction','Green','Terrace','Market'];
const NAME_DIR=['North','South','East','West','Old','New','Upper','Lower'];
function genName(rng,used,suffixes=NAME_B){
  for(let i=0;i<60;i++){const n=((rng()<.25?pick(NAME_DIR,rng)+' ':'')+pick(NAME_A,rng)+' '+pick(suffixes,rng)).toUpperCase();if(!used.has(n)){used.add(n);return n;}}
  return 'DISTRICT '+used.size;
}
const rectsOverlap=(a,b,pad=0)=>a.x<b.x+b.w+pad&&a.x+a.w>b.x-pad&&a.y<b.y+b.h+pad&&a.y+a.h>b.y-pad;

// ---- macro layout: coast, hills, downtown, airport, parks, plaza, yard, districts
function generateLayout(rng){
  const used=new Set(),S=CITY_SCALE;
  // Expand the geography horizontally while keeping roads, cars, people and
  // building heights at the same real-world scale. Relief is broader and lower.
  Object.assign(shore,{base:(5380+rng()*380)*S,a1:(50+rng()*130)*S,f1:(480+rng()*520)*S,p1:rng()*6.28,a2:(25+rng()*60)*S,f2:(1100+rng()*1300)*S,p2:rng()*6.28});
  WAVES=[14,11,8].map(a=>{const ang=rng()*Math.PI*2,k=1/(S*(480+rng()*700));return{a:a*(.65+rng()*.55),kx:Math.cos(ang)*k,ky:Math.sin(ang)*k,p:rng()*6.28};});
  HILLS=[];
  for(let i=0,n=12+Math.floor(rng()*5);i<n;i++)HILLS.push({x:200*S+rng()*(shore.base-400*S),y:200*S+rng()*(WORLD.h-400*S),rx:(450+rng()*950)*S,ry:(450+rng()*900)*S,a:48+rng()*82});
  for(let i=0;i<2;i++)HILLS.push({x:600*S+rng()*(shore.base-1200*S),y:600*S+rng()*(WORLD.h-1200*S),rx:(500+rng()*500)*S,ry:(500+rng()*500)*S,a:-(25+rng()*28)});
  HILLS.push({x:shore.base*.55,y:WORLD.h*.5,rx:1800*S,ry:1300*S,a:-12});
  // Keep roughly the same block count, but give blocks and districts real breathing room.
  const cols=4+Math.floor(rng()*3),rows=4+Math.floor(rng()*3),sx=(430+rng()*90)*S,sy=(430+rng()*80)*S,gw=cols*sx,gh=rows*sy;
  const x0=1300*S+rng()*Math.max(10*S,shore.base-750*S-gw-1300*S),y0=650*S+rng()*Math.max(10*S,WORLD.h-650*S-gh-650*S);
  roadXs=Array.from({length:cols+1},(_,i)=>x0+i*sx);roadYs=Array.from({length:rows+1},(_,j)=>y0+j*sy);
  Object.assign(dtBox,{x:x0-90*S,y:y0-90*S,w:gw+180*S,h:gh+180*S});
  // Larger regional airfield; its runway and terminals scale in footprint, not height.
  airport.w=1650*S;airport.h=1000*S;
  let placed=false;
  for(let t=0;t<500&&!placed;t++){
    const a={x:250*S+rng()*Math.max(10*S,shore.base-700*S-airport.w-250*S),y:250*S+rng()*(WORLD.h-500*S-airport.h),w:airport.w,h:airport.h};
    if(rectsOverlap(a,dtBox,380*S))continue;Object.assign(airport,a);placed=true;
  }
  if(!placed)Object.assign(airport,{x:250*S,y:250*S});
  airport.name=(pick(NAME_A,rng)+' AIRFIELD').toUpperCase();
  RUNWAYS.length=0;RUNWAYS.push({x:airport.x+100*S,y:airport.y+230*S,w:1450*S,h:170*S},{x:airport.x+235*S,y:airport.y+450*S,w:1230*S,h:72*S});
  // A park spans 2×2 downtown blocks; the civic plaza occupies another block.
  parks.length=0;
  const bi=Math.floor(rng()*(cols-1)),bj=Math.floor(rng()*(rows-1));
  parks.push({x:roadXs[bi]+60*S,y:roadYs[bj]+60*S,w:2*sx-120*S,h:2*sy-120*S,name:genName(rng,used,['PARK','GARDENS','COMMON'])});
  let ci,cj;do{ci=Math.floor(rng()*cols);cj=Math.floor(rng()*rows);}while(ci>=bi&&ci<=bi+1&&cj>=bj&&cj<=bj+1);
  Object.assign(civic,{x:roadXs[ci]+75*S,y:roadYs[cj]+75*S,w:sx-150*S,h:sy-150*S});
  const forbidden=[airport,dtBox];
  const placeRect=(w,h,pad)=>{for(let t=0;t<500;t++){const r={x:150*S+rng()*(shore.base-500*S-w),y:150*S+rng()*(WORLD.h-300*S-h),w,h};if(forbidden.some(f=>rectsOverlap(r,f,pad))||parks.some(p=>rectsOverlap(r,p,pad)))continue;return r;}return null;};
  Object.assign(yard,placeRect(1250*S,950*S,250*S)||{x:150*S,y:WORLD.h-1100*S,w:1250*S,h:950*S});forbidden.push(yard);
  for(let i=0,n=1+Math.floor(rng()*2);i<n;i++){const r=placeRect((500+rng()*500)*S,(500+rng()*500)*S,200*S);if(r)parks.push({...r,name:genName(rng,used,['PARK','GARDENS','COMMON','WOODS'])});}
  // More named districts keep the expanded region inhabited instead of becoming empty countryside.
  DISTRICTS=[{x:yard.x+yard.w/2,y:yard.y+yard.h/2,type:'industrial',name:genName(rng,used,['YARDS','WORKS','DOCKS','FLATS'])}];
  for(let t=0;t<1800&&DISTRICTS.length<18;t++){
    const p={x:250*S+rng()*(shore.base-500*S),y:250*S+rng()*(WORLD.h-500*S)};
    if(inRect(p.x,p.y,dtBox,250*S)||inRect(p.x,p.y,airport,150*S)||DISTRICTS.some(d=>Math.hypot(d.x-p.x,d.y-p.y)<1100*S))continue;
    const r=rng(),type=r<.16?'industrial':r<.52?'suburb':r<.84?'residential':'uptown';
    DISTRICTS.push({...p,type,name:genName(rng,used,type==='industrial'?['YARDS','WORKS','DOCKS','FLATS']:NAME_B)});
  }
}
function districtFor(x,y){let best=DISTRICTS[0],bd=Infinity;for(const d of DISTRICTS){const dd=(d.x-x)**2+(d.y-y)**2;if(dd<bd){bd=dd;best=d;}}return best;}

// ===========================================================================
// WORLD: ROAD NETWORK
// ===========================================================================
function cubicPath(a,b,c,d,steps=50){
  const pts=[];for(let i=0;i<=steps;i++){const t=i/steps,u=1-t;pts.push({x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,y:u*u*u*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t*t*t*d.y});}return pts;
}
function roadPathOK(pts){
  for(const p of pts){
    if(p.x<90||p.y<90||p.x>WORLD.w-90||p.y>WORLD.h-90||p.x>riverShoreX(p.y)-150)return false;
    if(inRect(p.x,p.y,airport,70)||inRect(p.x,p.y,dtBox,-5))return false;
  }
  return true;
}
// A gently curving road from a to b; retries with smaller bends, gives up if it would cross the airfield, downtown or the water.
// Fraction of a candidate path (ignoring its first/last stretch) that runs within `gap` of an existing road.
function crowding(pts,gap){
  const cell=120,grid=new Map();
  for(const r of roadPaths)for(const p of r.pts){const k=hkey(Math.floor(p.x/cell),Math.floor(p.y/cell));let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(p);}
  let close=0,n=0;
  for(let i=0;i<pts.length;i++){
    const p=pts[i];if(i<4||i>pts.length-5)continue;n++;
    const cx=Math.floor(p.x/cell),cy=Math.floor(p.y/cell);let hit=false;
    for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++){const a=grid.get(hkey(cx+dx,cy+dy));if(a)for(const q of a)if(Math.hypot(q.x-p.x,q.y-p.y)<gap){hit=true;break;}}
    if(hit)close++;
  }
  return n?close/n:0;
}
function tryRoad(a,b,rng,width,kind,maxCrowd=1){
  if(!a||!b)return false;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!(len>=120))return false;
  const nx=-dy/len,ny=dx/len;
  for(let k=0;k<12;k++){
    const bend=k<8?.3:.06*(11-k),o1=(rng()*2-1)*bend*len,o2=(rng()*2-1)*bend*len;
    const pts=cubicPath(a,{x:a.x+dx/3+nx*o1,y:a.y+dy/3+ny*o1},{x:a.x+dx*2/3+nx*o2,y:a.y+dy*2/3+ny*o2},b,Math.max(8,Math.round(len/45)));
    if(roadPathOK(pts)&&(maxCrowd>=1||crowding(pts,150)<=maxCrowd)){roadPaths.push({pts,width,kind});return true;}
  }
  return false;
}
function buildRoadNetwork(rng){
  // Downtown grid; its streets run 230 units past the last block so arterials can join them.
  const S=CITY_SCALE,gridEnds=[],ys0=roadYs[0]-230*S,ys1=roadYs[roadYs.length-1]+230*S,xs0=roadXs[0]-230*S,xs1=roadXs[roadXs.length-1]+230*S,mid=Math.floor(roadYs.length/2);
  for(const x of roadXs){const pts=[],ph=rng()*6;for(let y=ys0;y<=ys1+1;y+=95)pts.push({x:x+18*Math.sin(y/620+ph)+9*Math.sin(y/210+ph*1.6),y});roadPaths.push({pts,width:84,kind:'local',grid:true});gridEnds.push(pts[0],pts[pts.length-1]);}
  roadYs.forEach((y,j)=>{const pts=[],ph=rng()*6;for(let x=xs0;x<=xs1+1;x+=105)pts.push({x,y:y+15*Math.sin(x/780+ph)+8*Math.sin(x/250+ph*1.4)});roadPaths.push({pts,width:j===mid?104:78,kind:j===mid?'avenue':'local',grid:true});gridEnds.push(pts[0],pts[pts.length-1]);});
  // Hubs: district centres, the airfield gate, waterfront points and downtown.
  const hubs=DISTRICTS.map(d=>({x:d.x,y:d.y}));
  {const cx=airport.x+airport.w/2,cy=airport.y+airport.h/2,dx=dtBox.x+dtBox.w/2-cx,dy=dtBox.y+dtBox.h/2-cy;
   const g=Math.abs(dx)/airport.w>Math.abs(dy)/airport.h?{x:cx+Math.sign(dx)*(airport.w/2+120*S),y:cy}:{x:cx,y:cy+Math.sign(dy)*(airport.h/2+120*S)};
   hubs.push({x:clamp(g.x,120,WORLD.w-120),y:clamp(g.y,120,WORLD.h-120)});}
  for(let i=0;i<3;i++){const y=Math.round((600*S+rng()*(WORLD.h-1200*S))/90)*90+200%90;hubs.push({x:riverShoreX(y)-250*S,y});}
  const DT=hubs.length;hubs.push({x:dtBox.x+dtBox.w/2,y:dtBox.y+dtBox.h/2,dt:true});
  // Minimum spanning tree (Prim) keeps every hub reachable; a few extra links add loops.
  const n=hubs.length,inTree=new Set([DT]),edges=[],D=(i,j)=>Math.hypot(hubs[i].x-hubs[j].x,hubs[i].y-hubs[j].y),key=(i,j)=>Math.min(i,j)+'-'+Math.max(i,j),have=new Set();
  while(inTree.size<n){let bi=-1,bj=-1,bd=Infinity;for(const i of inTree)for(let j=0;j<n;j++)if(!inTree.has(j)&&D(i,j)<bd){bd=D(i,j);bi=i;bj=j;}inTree.add(bj);edges.push([bi,bj,true]);have.add(key(bi,bj));}
  for(let i=0;i<n;i++){const near=[...Array(n).keys()].filter(j=>j!==i).sort((a,b)=>D(i,a)-D(i,b));const j=near[1];if(j!==undefined&&!have.has(key(i,j))&&D(i,j)<2600*S&&rng()<.8){edges.push([i,j,false]);have.add(key(i,j));}}
  const usedEnds=new Set();
  const endFor=o=>{let best=-1,bd=Infinity;gridEnds.forEach((e,k)=>{if(usedEnds.has(k))return;const d=Math.hypot(e.x-o.x,e.y-o.y);if(d<bd){bd=d;best=k;}});if(best<0)return null;usedEnds.add(best);return gridEnds[best];};
  for(const[i,j,main]of edges){
    let a=hubs[i],b=hubs[j];if(a.dt)a=endFor(b);if(b.dt)b=endFor(a);if(!a||!b)continue;
    const len=Math.hypot(b.x-a.x,b.y-a.y),width=main?(len>1500?116+rng()*16:98+rng()*10):84+rng()*12,kind=main?(width>110?'boulevard':len>1200?'bypass':'avenue'):'local';
    if(tryRoad(a,b,rng,width,kind,main?1:.2)||!main)continue;
    // Tree links must exist: detour around whatever is in the way via a waypoint off to one side…
    let ok=false;const nx=-(b.y-a.y)/len,ny=(b.x-a.x)/len;
    for(const k of[.45,-.45,.75,-.75,1.05,-1.05]){
      const w={x:(a.x+b.x)/2+nx*len*k,y:(a.y+b.y)/2+ny*len*k};
      if(w.x<150*S||w.y<150*S||w.x>WORLD.w-150*S||w.y>WORLD.h-150*S||w.x>riverShoreX(w.y)-200*S||inRect(w.x,w.y,airport,120*S)||inRect(w.x,w.y,dtBox,60*S))continue;
      const n0=roadPaths.length;
      if(tryRoad(a,w,rng,width,kind)&&tryRoad(w,b,rng,width,kind)){ok=true;break;}
      roadPaths.length=n0;
    }
    // …or, failing that, join the nearest bit of road already built.
    if(!ok){const pts=roadPaths.filter(r=>!r.grid).flatMap(r=>r.pts).sort((p,q)=>Math.hypot(p.x-b.x,p.y-b.y)-Math.hypot(q.x-b.x,q.y-b.y));for(const p of pts.slice(0,12))if(tryRoad(b,p,rng,width,kind))break;}
  }
  // Side streets branch off the arterials into each district.
  const arterialCount=roadPaths.length;
  for(const d of DISTRICTS)for(let k=0,m=d.type==='industrial'?3:3+Math.floor(rng()*3);k<m;k++){
    let best=null,bd=Infinity;
    for(let t=0;t<40;t++){const r=roadPaths[Math.floor(rng()*arterialCount)];if(!r||r.grid||r.pts.length<3)continue;const p=r.pts[1+Math.floor(rng()*(r.pts.length-2))];const dd=Math.hypot(p.x-d.x,p.y-d.y);if(dd<bd){bd=dd;best=p;}}
    if(!best||bd>1300*CITY_SCALE)continue;
    const ang=rng()*Math.PI*2,L=(450+rng()*550)*CITY_SCALE;
    tryRoad(best,{x:best.x+Math.cos(ang)*L,y:best.y+Math.sin(ang)*L},rng,70+rng()*16,'local',.08);
  }
  // Coastal drive along the waterfront (broken where it would meet downtown or the airfield).
  let run=[];const flush=()=>{if(run.length>6)roadPaths.push({pts:run,width:96,kind:'avenue'});run=[];};
  for(let y=200*CITY_SCALE;y<=WORLD.h-200*CITY_SCALE;y+=90){const p={x:riverShoreX(y)-250*CITY_SCALE,y};if(inRect(p.x,p.y,dtBox,60*CITY_SCALE)||inRect(p.x,p.y,airport,80*CITY_SCALE))flush();else run.push(p);}
  flush();
}

// Road samples live in a spatial hash. They drive building/tree clearance,
// junction detection for traffic, and intersection-aware sidewalks.
const SAMPLE_STEP=12,HASH=48,roadHash=new Map();
const hkey=(cx,cy)=>cx*100000+cy;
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
function prepareRoads(){
  roadPaths.forEach((r,ri)=>{
    r.index=ri;r.half=r.width*.5;r.cum=[0];r.junctions=[];
    for(let i=1;i<r.pts.length;i++)r.cum.push(r.cum[i-1]+Math.hypot(r.pts[i].x-r.pts[i-1].x,r.pts[i].y-r.pts[i-1].y));
    r.len=r.cum[r.cum.length-1];
    for(let s=0;s<=r.len;s+=SAMPLE_STEP){
      const p=sampleRoad(r,s),smp={ri,s,x:p.x,y:p.y,tx:p.tx,ty:p.ty,half:r.half};
      const k=hkey(Math.floor(p.x/HASH),Math.floor(p.y/HASH));let a=roadHash.get(k);if(!a)roadHash.set(k,a=[]);a.push(smp);
    }
  });
  for(const list of roadHash.values())for(const a of list){
    forSamplesNear(a.x,a.y,11,o=>{
      if(o.ri===a.ri||Math.hypot(o.x-a.x,o.y-a.y)>=11)return;
      const r=roadPaths[a.ri];
      if(!r.junctions.some(j=>j.to===o.ri&&Math.abs(j.s-a.s)<120))r.junctions.push({s:a.s,to:o.ri,ts:o.s,end:false,gap:0});
    });
  }
  for(const r of roadPaths)for(const endS of [0,r.len]){
    const p=sampleRoad(r,endS);let best=null,bd=95;
    forSamplesNear(p.x,p.y,95,o=>{if(o.ri===r.index)return;const d=Math.hypot(o.x-p.x,o.y-p.y);if(d<bd){bd=d;best=o;}});
    if(best){r.junctions=r.junctions.filter(j=>!(j.to===best.ri&&Math.abs(j.s-endS)<120));r.junctions.push({s:endS,to:best.ri,ts:best.s,end:true,gap:bd});}
  }
  for(const r of roadPaths)r.junctions.sort((a,b)=>a.s-b.s);
  totalRoadLen=roadPaths.reduce((a,r)=>a+r.len,0);
}
// Keep only the largest connected network so every road can be reached by car (and by the tow truck).
function pruneDisconnected(){
  const comp=new Array(roadPaths.length).fill(-1);let best=-1,bestLen=-1;
  for(let i=0;i<roadPaths.length;i++){
    if(comp[i]>=0)continue;let len=0;const stack=[i];comp[i]=i;
    while(stack.length){const r=roadPaths[stack.pop()];len+=r.len;for(const j of r.junctions)if(comp[j.to]<0){comp[j.to]=i;stack.push(j.to);}}
    if(len>bestLen){bestLen=len;best=i;}
  }
  if(comp.every(c=>c===best))return false;
  const keep=roadPaths.filter((r,i)=>comp[i]===best);roadPaths.length=0;roadPaths.push(...keep);
  roadHash.clear();prepareRoads();return true;
}
function rectClearOfRoads(x,y,w,h,margin){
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
function nearestRoadSample(x,y,rad=500,ri=-1){
  let best=null,bd=Infinity;
  forSamplesNear(x,y,rad,s=>{if(ri>=0&&s.ri!==ri)return;const d=(s.x-x)**2+(s.y-y)**2;if(d<bd){bd=d;best=s;}});
  return best;
}
// Is (x,y) on another road's asphalt? Uses the true lateral/along distance to the nearest
// centreline sample (no angle exemptions, so shallow merges are caught). With `collinear`,
// a coincident continuation of the same carriageway (markings that line up) is not a hit.
function onOtherAsphalt(x,y,ri,tx=0,ty=0,collinear=false){
  return forSamplesNear(x,y,90,o=>{
    if(o.ri===ri)return;
    const dx=x-o.x,dy=y-o.y,lat=Math.abs(-o.ty*dx+o.tx*dy),along=Math.abs(o.tx*dx+o.ty*dy);
    if(along>SAMPLE_STEP*.55||lat>=o.half-.5)return;
    if(collinear&&Math.abs(o.tx*tx+o.ty*ty)>.97&&lat<4)return;
    return true;
  });
}
// Road pieces are cut into ~10-unit slices. For each side we keep how much sidewalk fits
// before running into another road's asphalt (0, 5, 10, 15 or the full 22), then merge equal
// neighbours into runs. Markings get their own runs. drawRoads renders the runs.
const SLICE=10,WALK_STEPS=[5,10,15,22];
function buildRoadPieces(){
  for(const r of roadPaths){
    let idx=0;
    for(let i=0;i<r.pts.length-1;i++){
      const A=r.pts[i],B=r.pts[i+1],dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy);if(len<2)continue;
      const n=Math.max(1,Math.ceil(len/70)),tx=dx/len,ty=dy/len,nx=-ty,ny=tx;
      for(let j=0;j<n;j++){
        const a={x:A.x+dx*j/n,y:A.y+dy*j/n},b={x:A.x+dx*(j+1)/n,y:A.y+dy*(j+1)/n},mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
        const plen=len/n,m=Math.max(1,Math.round(plen/SLICE));
        const walks=[[],[]],marks=[];
        for(let k=0;k<m;k++){
          const t=(k+.5)/m,px=a.x+(b.x-a.x)*t,py=a.y+(b.y-a.y)*t;
          [-1,1].forEach((sd,si)=>{
            let w=0;
            for(const W of WALK_STEPS){const lat=r.half+Math.min(W,21);if(onOtherAsphalt(px+nx*sd*lat,py+ny*sd*lat,r.index))break;w=W;}
            if(w&&onOtherAsphalt(px+nx*sd*(r.half-3),py+ny*sd*(r.half-3),r.index))w=0;   // our kerb line would sit on their road
            walks[si].push(w);
          });
          marks.push(!onOtherAsphalt(px,py,r.index,tx,ty,true));
        }
        const runs=arr=>{const out=[];let st=0;for(let k=1;k<=arr.length;k++)if(k===arr.length||arr[k]!==arr[st]){if(arr[st])out.push({t0:st/m,t1:k/m,w:arr[st]===true?1:arr[st]});st=k;}return out;};
        const side=walks.map(runs),markRuns=runs(marks);
        roadPieces.push({road:r,a,b,mx,my,s0:r.cum[i]+len*j/n,s1:r.cum[i]+len*(j+1)/n,side,walk:side.map(x=>x.length>0),major:r.kind!=='local',markRuns,mark:markRuns.length>0,dash:idx%2===0,wear:idx%11===4&&r.width>88});
        idx++;
      }
    }
  }
}
function randomRoadPoint(r=rand){let t=r()*totalRoadLen;for(const road of roadPaths){if(t<road.len)return{r:road,s:t};t-=road.len;}return{r:roadPaths[0],s:0};}

// ===========================================================================
// WORLD: BUILDINGS, TREES, LAMPS
// ===========================================================================
function overlapsReserved(x,y,w,h){
  const hit=r=>x<r.x+r.w&&x+w>r.x&&y<r.y+r.h&&y+h>r.y;
  return hit(airport)||parks.some(hit)||hit(civic);
}
function overlapsBuilding(x,y,w,h,pad=22){
  for(const b of buildings)if(x<b.x+b.w+pad&&x+w>b.x-pad&&y<b.y+b.h+pad&&y+h>b.y-pad)return true;
  return false;
}
function xOutside(x,y,w,h){return x<0||y<0||x+w>WORLD.w||y+h>WORLD.h||x+w>riverShoreX(y+h/2)-36;}
function addBuilding(b){
  b.id=buildings.length;
  b.H=Math.max(42,b.levels*(b.kind==='tower'?38:29));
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
  if(b.w>60&&b.h>55){
    const n=1+Math.floor(hh(7)*3);
    for(let i=0;i<n;i++){const pw=8+hh(10+i)*10,ph=6+hh(20+i)*8;b.props.push({t:'ac',x:b.x+8+pw/2+hh(30+i)*(b.w-16-pw),y:b.y+8+ph/2+hh(40+i)*(b.h-16-ph),w:pw,h:ph,hz:5+hh(50+i)*4});}
    if(b.kind!=='warehouse'&&hh(8)<.5)b.props.push({t:'hut',x:b.x+b.w*.72,y:b.y+b.h*.3,w:14,h:12,col:shade(b.color,.9)});
    if(b.kind==='block'&&b.levels>=3&&hh(9)<.4)b.props.push({t:'tank',x:b.x+b.w*.3,y:b.y+b.h*.68,r:7});
  }
  buildings.push(b);
}
function buildCity(){
  const palettes=['#78858a','#8c9694','#9a8d7d','#6f8289','#a19a8c','#727c80','#8a887e','#67777a'];
  // Airfield terminal, control tower and hangar.
  addBuilding({x:airport.x+90*CITY_SCALE,y:airport.y+600*CITY_SCALE,w:390*CITY_SCALE,h:145*CITY_SCALE,color:'#b4b9b2',levels:2,roof:.5,kind:'block'});
  addBuilding({x:airport.x+510*CITY_SCALE,y:airport.y+620*CITY_SCALE,w:36*CITY_SCALE,h:36*CITY_SCALE,color:'#c0c7bd',levels:5,roof:.5,kind:'tower'});
  addBuilding({x:airport.x+575*CITY_SCALE,y:airport.y+630*CITY_SCALE,w:260*CITY_SCALE,h:105*CITY_SCALE,color:'#8f9a99',levels:2,roof:.5,kind:'warehouse'});
  // Downtown blocks: towers cluster toward the centre of the grid.
  const cx=dtBox.x+dtBox.w/2,cy=dtBox.y+dtBox.h/2,maxD=Math.hypot(dtBox.w,dtBox.h)/2;
  for(let ix=0;ix<roadXs.length-1;ix++)for(let iy=0;iy<roadYs.length-1;iy++){
    const x=roadXs[ix]+100,y=roadYs[iy]+100,w=roadXs[ix+1]-roadXs[ix]-200,h=roadYs[iy+1]-roadYs[iy]-200;
    if(overlapsReserved(x,y,w,h)||x+w>riverShoreX(y+h/2)-42)continue;
    const central=1-Math.hypot(x+w/2-cx,y+h/2-cy)/maxD,lotCount=1+Math.floor(rand()*3);
    for(let n=0;n<lotCount;n++)for(let attempt=0;attempt<4;attempt++){
      let bw,bh;
      if(lotCount===1){bw=w*(.55+rand()*.25);bh=h*(.55+rand()*.25);}else{bw=w*(.3+rand()*.28);bh=h*(.3+rand()*.28);}
      const bx=x+18+rand()*Math.max(2,w-bw-36),by=y+18+rand()*Math.max(2,h-bh-36);
      if(overlapsReserved(bx,by,bw,bh)||overlapsBuilding(bx,by,bw,bh,14)||!rectClearOfRoads(bx,by,bw,bh,26))continue;
      const tower=rand()<.04+.26*central,levels=tower?7+Math.floor(rand()*(4+central*4)):2+Math.floor(rand()*4);
      addBuilding({x:bx,y:by,w:bw,h:bh,color:pick(palettes),levels,roof:rand(),kind:tower?'tower':'block'});break;
    }
    if(rand()>.55)for(let j=0;j<3;j++){
      const tx=x+35+rand()*(w-70),ty=y+35+rand()*(h-70),r=9+rand()*8;
      if(!overlapsBuilding(tx-r,ty-r,2*r,2*r,4)&&rectClearOfRoads(tx-r,ty-r,2*r,2*r,6))trees.push({x:tx,y:ty,r});
    }
  }
}
function addOrganicDistricts(){
  const palettes=['#8a918b','#a29b8c','#7c8b8a','#9b8f80','#74858b','#b0a48f','#7d8178'];
  for(const road of roadPaths){
    if(road.grid)continue;
    let d=95+rand()*65;
    while(d<road.len-95){
      const p=sampleRoad(road,d);
      for(const side of [-1,1]){
        if(rand()<.22)continue;
        const nx=-p.ty,ny=p.tx;
        // try a few setbacks/sizes so a crossing street or a neighbour doesn't waste the whole frontage slot
        let cx=0,cy=0,bw=0,bh=0,bx=0,by=0,dist=null,industrial=false,suburb=false,uptown=false,found=false;
        for(let attempt=0;attempt<4&&!found;attempt++){
          const setback=road.half+[118,96,150,190][attempt]+rand()*40;
          cx=p.x+nx*side*setback;cy=p.y+ny*side*setback;
          if(cx<100||cy<100||cx>WORLD.w-130||cy>WORLD.h-120||cx>riverShoreX(cy)-120||inRect(cx,cy,dtBox))continue;
          dist=districtFor(cx,cy);industrial=dist.type==='industrial'||inRect(cx,cy,yard,150);suburb=dist.type==='suburb';uptown=dist.type==='uptown';
          const k=[1,.8,1,.9][attempt];
          bw=(industrial?120+rand()*120:72+rand()*76)*k;bh=(industrial?105+rand()*100:76+rand()*105)*k;
          bx=cx-bw/2;by=cy-bh/2;
          found=!overlapsReserved(bx,by,bw,bh)&&!overlapsBuilding(bx,by,bw,bh)&&!xOutside(bx,by,bw,bh)&&rectClearOfRoads(bx,by,bw,bh,24);
        }
        if(!found)continue;
        const highrise=uptown&&rand()>.88;
        const levels=industrial?1+Math.floor(rand()*2):highrise?6+Math.floor(rand()*4):suburb?1+Math.floor(rand()*2):uptown?2+Math.floor(rand()*4):1+Math.floor(rand()*4);
        addBuilding({x:bx,y:by,w:bw,h:bh,color:pick(palettes),levels,roof:rand(),kind:industrial?'warehouse':(highrise?'tower':'block')});
        if(!industrial&&!suburb&&rand()<.45){
          const c2x=cx+nx*side*(bh*.5+110+rand()*40),c2y=cy+ny*side*(bh*.5+110+rand()*40),w2=70+rand()*70,h2=70+rand()*80;
          if(!overlapsReserved(c2x-w2/2,c2y-h2/2,w2,h2)&&!overlapsBuilding(c2x-w2/2,c2y-h2/2,w2,h2)&&!xOutside(c2x-w2/2,c2y-h2/2,w2,h2)&&!inRect(c2x,c2y,dtBox)&&rectClearOfRoads(c2x-w2/2,c2y-h2/2,w2,h2,26))
            addBuilding({x:c2x-w2/2,y:c2y-h2/2,w:w2,h:h2,color:pick(palettes),levels:Math.max(1,levels+(rand()<.5?1:-1)),roof:rand(),kind:'block'});
        }
        if(rand()>(suburb?.35:.6)&&levels<4){
          const off=road.half+30+rand()*14,tx=p.x+nx*side*off,ty=p.y+ny*side*off,r=7+rand()*6;
          if(!overlapsBuilding(tx-12,ty-12,24,24,5)&&rectClearOfRoads(tx-r,ty-r,2*r,2*r,4))trees.push({x:tx,y:ty,r});
        }
      }
      d+=115+rand()*120;
    }
  }
  for(const p of parks)for(let i=0,n=Math.round(p.w*p.h/9000);i<n;i++){
    const x=p.x+15+rand()*(p.w-30),y=p.y+15+rand()*(p.h-30),r=8+rand()*9;
    if(!overlapsBuilding(x-14,y-14,28,28,0)&&rectClearOfRoads(x-r,y-r,2*r,2*r,8))trees.push({x,y,r});
  }
  for(let y=360;y<WORLD.h-180;y+=125){
    const x=riverShoreX(y)-145-rand()*55,r=8+rand()*7;
    if(!overlapsBuilding(x-12,y-12,24,24,8)&&rectClearOfRoads(x-r,y-r,2*r,2*r,8))trees.push({x,y,r});
  }
}
function placeLamps(){
  for(const r of roadPaths){
    let side=1;
    for(let s=60;s<r.len-30;s+=240){
      const p=sampleRoad(r,s),nx=-p.ty,ny=p.tx,used=side;side=-side;
      const x=p.x+nx*used*(r.half+6),y=p.y+ny*used*(r.half+6);
      if(onOtherRoad(x,y,r.index,4)||overlapsBuilding(x-4,y-4,8,8,4)||x>riverShoreX(y)-40||inRect(x,y,airport))continue;
      lamps.push({x,y,dx:-nx*used,dy:-ny*used});
    }
  }
}
function hitBuilding(x,y,halfL=12,halfW=10){
  const r=Math.max(halfL,halfW)*.78;
  if(bgrid.size){
    const g0=Math.floor((x-r-5)/BGRID),g1=Math.floor((x+r+5)/BGRID),h0=Math.floor((y-r-5)/BGRID),h1=Math.floor((y+r+5)/BGRID);
    for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const a=bgrid.get(hkey(gx,gy));if(!a)continue;
      for(const b of a){if(x<b.x-r-5||x>b.x+b.w+r+5||y<b.y-r-5||y>b.y+b.h+r+5)continue;const cx=clamp(x,b.x,b.x+b.w),cy=clamp(y,b.y,b.y+b.h);if(Math.hypot(x-cx,y-cy)<r)return b;}}
    return null;
  }
  for(const b of buildings){
    if(x<b.x-r-5||x>b.x+b.w+r+5||y<b.y-r-5||y>b.y+b.h+r+5)continue;
    const cx=clamp(x,b.x,b.x+b.w),cy=clamp(y,b.y,b.y+b.h);
    if(Math.hypot(x-cx,y-cy)<r)return b;
  }
  return null;
}
// Height of the walkable/drivable surface: road crown, kerb-height sidewalks,
// lawns, plaza and airfield slabs sit above the raw terrain mesh.
function surfaceOffsetRaw(x,y){
  let best=Infinity,half=1;
  forSamplesNear(x,y,90,s=>{const d=Math.hypot(s.x-x,s.y-y)-s.half;if(d<best){best=d;half=s.half;}});
  if(best<0)return 2.26+.68*clamp(-best/half,0,1);
  if(best<22)return 4;
  for(const m of MECHANICS)if(inRect(x,y,m.pad))return 1.7;
  if(inRect(x,y,airport))return RUNWAYS.some(r=>inRect(x,y,r))?2.6:1.6;
  if(inRect(x,y,civic))return inRect(x,y,civic,-60)?1.9:1.6;
  if(parks.some(p=>inRect(x,y,p))||inRect(x,y,yard))return 1.6;
  for(const l of LOTS)if((l.k==='parking'||l.k==='plaza'||l.k==='scrap')&&inRect(x,y,l))return 1.6;
  return 0;
}
const surfCache=new Map();
function surfaceOffset(x,y){
  const k=Math.round(x*.5)*100000+Math.round(y*.5);let v=surfCache.get(k);if(v!==undefined)return v;
  v=surfaceOffsetRaw(x,y);if(surfCache.size>300000)surfCache.clear();surfCache.set(k,v);return v;
}
const surfZ=(x,y)=>terrainHeight(x,y)+surfaceOffset(x,y);
// ---- mechanics: a garage set back from a straight stretch of road, repair pad in front
const MECHANICS=[];
function placeMechanic(name,tx,ty,rr){
  let best=null;
  for(let t=0;t<2500;t++){
    const{r,s}=randomRoadPoint(rr);if(s<90||s>r.len-90)continue;
    const p=sampleRoad(r,s),d=Math.hypot(p.x-tx,p.y-ty);if(d>1200*CITY_SCALE||(best&&d>=best.d))continue;
    const alongX=Math.abs(p.tx)>.985,alongY=Math.abs(p.ty)>.985;if(!alongX&&!alongY)continue;
    for(const side of[-1,1]){
      const nx=alongX?0:side,ny=alongX?side:0,f0=r.half+24,padD=50,bd=66,bw=100,pw=64;
      const fx=p.x+nx*f0,fy=p.y+ny*f0;
      const rect=(d0,d1,w)=>{const ax=fx+nx*d0,ay=fy+ny*d0,bx=fx+nx*d1,by=fy+ny*d1;
        return alongX?{x:p.x-w/2,y:Math.min(ay,by),w,h:Math.abs(by-ay)}:{x:Math.min(ax,bx),y:p.y-w/2,w:Math.abs(bx-ax),h:w};};
      const pad=rect(0,padD,pw),bld=rect(padD,padD+bd,bw);
      const bad=q=>overlapsReserved(q.x,q.y,q.w,q.h)||overlapsBuilding(q.x,q.y,q.w,q.h,10)||xOutside(q.x,q.y,q.w,q.h)||MECHANICS.some(m=>Math.hypot(m.pad.x-q.x,m.pad.y-q.y)<300*CITY_SCALE);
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
// One garage downtown, the rest in the most spread-out districts; each named after its neighbourhood.
function placeMechanics(rr){
  const suffix=['AUTO','GARAGE','MOTORS','AUTO CARE','REPAIRS'];
  const targets=[{x:dtBox.x+dtBox.w/2,y:dtBox.y+dtBox.h/2,name:pick(NAME_A,rr).toUpperCase()+' AUTO'}];
  const pool=[...DISTRICTS];
  while(targets.length<7&&pool.length){
    pool.sort((a,b)=>Math.min(...targets.map(t=>Math.hypot(t.x-b.x,t.y-b.y)))-Math.min(...targets.map(t=>Math.hypot(t.x-a.x,t.y-a.y))));
    const d=pool.shift(),word=d.name.split(' ').find(w=>!NAME_DIR.map(s=>s.toUpperCase()).includes(w))||d.name;
    targets.push({x:d.x,y:d.y,name:word+' '+suffix[targets.length%suffix.length]});
  }
  for(const t of targets)placeMechanic(t.name,t.x,t.y,rr);
}
// ---- stunt ramps: wedges that rise along their heading, kept off roads and sidewalks
const RAMPS=[];
function inRampRect(r,x,y,pad){const dx=x-r.x,dy=y-r.y,lx=dx*r.ca+dy*r.sa,ly=-dx*r.sa+dy*r.ca;return Math.abs(lx)<=r.len/2+pad&&Math.abs(ly)<=r.wid/2+pad?lx:null;}
function addRamp(x,y,h,len,wid,height){
  const ca=Math.cos(h),sa=Math.sin(h),corners=[[-len/2,-wid/2],[len/2,-wid/2],[len/2,wid/2],[-len/2,wid/2]].map(([lx,ly])=>({x:x+ca*lx-sa*ly,y:y+sa*lx+ca*ly}));
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),bx=Math.min(...xs),by=Math.min(...ys),bw=Math.max(...xs)-bx,bh=Math.max(...ys)-by;
  if(overlapsBuilding(bx,by,bw,bh,12)||MECHANICS.some(m=>bx<m.pad.x+m.pad.w+30&&bx+bw>m.pad.x-30&&by<m.pad.y+m.pad.h+30&&by+bh>m.pad.y-30)||!rectClearOfRoads(bx,by,bw,bh,30)||bx+bw>riverShoreX(by)-80||RUNWAYS.some(r=>bx<r.x+r.w+20&&bx+bw>r.x-20&&by<r.y+r.h+20&&by+bh>r.y-20)||RAMPS.some(q=>Math.hypot(q.x-x,q.y-y)<200))return false;
  RAMPS.push({x,y,h,ca,sa,len,wid,height,corners,rad:Math.hypot(len,wid)/2});return true;
}
function placeRamps(rr){
  // Two facing ramps on the apron, a pair in the yard, one per park; then verges beside the streets.
  addRamp(airport.x+1150*CITY_SCALE,airport.y+820*CITY_SCALE,0,110,44,40);addRamp(airport.x+1450*CITY_SCALE,airport.y+740*CITY_SCALE,Math.PI,110,44,40);
  for(let i=0;i<2;i++)addRamp(yard.x+250+rr()*(yard.w-500),yard.y+250+rr()*(yard.h-500),rr()*6.28,110+rr()*20,46,38+rr()*8);
  for(const p of parks)for(let t=0;t<6;t++)if(addRamp(p.x+120+rr()*(p.w-240),p.y+120+rr()*(p.h-240),rr()*6.28,100,40,30+rr()*12))break;
  for(let t=0;t<1500&&RAMPS.length<24;t++){
    const{r,s}=randomRoadPoint(rr);if(s<120||s>r.len-120)continue;
    const p=sampleRoad(r,s),side=rr()<.5?1:-1,len=100+rr()*40,wid=40,height=32+rr()*20,off=r.half+22+34+wid/2+rr()*30;
    const x=p.x-p.ty*side*off,y=p.y+p.tx*side*off;
    if(RAMPS.some(q=>Math.hypot(q.x-x,q.y-y)<550*CITY_SCALE)||inRect(x,y,airport,40))continue;
    addRamp(x,y,Math.atan2(p.ty,p.tx)+(rr()<.5?0:Math.PI),len,wid,height);
  }
  for(const list of [trees,lamps])for(let i=list.length-1;i>=0;i--)if(RAMPS.some(r=>inRampRect(r,list[i].x,list[i].y,22)!==null))list.splice(i,1);
}
function rampHeight(x,y){
  let best=0;
  for(const r of RAMPS){const dx=x-r.x,dy=y-r.y;if(dx*dx+dy*dy>r.rad*r.rad)continue;const lx=inRampRect(r,x,y,0);if(lx===null)continue;const h=r.height*(lx+r.len/2)/r.len;if(h>best)best=h;}
  return DECK_RAMPS.length?Math.max(best,deckRampHeight(x,y)):best;
}
const physGround=(x,y)=>terrainHeight(x,y)+rampHeight(x,y);
const groundZ=(x,y)=>physGround(x,y)+surfaceOffset(x,y);
// Rooftops count as ground for a car that is already up there (or arriving from above).
const BGRID=200,bgrid=new Map();
function buildBuildingGrid(){
  bgrid.clear();
  for(const b of buildings)for(let gx=Math.floor(b.x/BGRID);gx<=Math.floor((b.x+b.w)/BGRID);gx++)for(let gy=Math.floor(b.y/BGRID);gy<=Math.floor((b.y+b.h)/BGRID);gy++){const k=hkey(gx,gy);let a=bgrid.get(k);if(!a)bgrid.set(k,a=[]);a.push(b);}
}
function roofAt(x,y){const a=bgrid.get(hkey(Math.floor(x/BGRID),Math.floor(y/BGRID)));if(a)for(const b of a)if(x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h)return b;return null;}
function playerGround(x,y,z){const b=roofAt(x,y);if(b&&z>b.top-6)return{g:b.top+1.3,surf:0,roof:b};return{g:physGround(x,y),surf:surfaceOffset(x,y),roof:null};}
function districtAt(x,y){
  if(inRect(x,y,airport))return airport.name;
  for(const p of parks)if(inRect(x,y,p))return p.name;
  if(inRect(x,y,civic))return 'CIVIC CENTER';
  if(x>riverShoreX(y)-230)return 'THE WATERFRONT';
  if(inRect(x,y,dtBox))return 'DOWNTOWN';
  return districtFor(x,y).name;
}
const TYPES={
  compact:{label:'Compact',class:'CITY CAR',max:290,acc:235,turn:2.55,mass:1,color:'#d6dce0',length:42,width:23,cruise:150},
  sport:{label:'Sports Coupe',class:'SPORT',max:410,acc:330,turn:2.9,mass:.8,color:'#e36a50',length:47,width:23,cruise:175},
  pickup:{label:'Pickup',class:'PICKUP TRUCK',max:270,acc:205,turn:2.05,mass:1.25,color:'#c79b5c',length:49,width:25,cruise:140},
  van:{label:'Delivery Van',class:'VAN',max:255,acc:190,turn:1.95,mass:1.35,color:'#e9e2d1',length:51,width:26,cruise:130},
  truck:{label:'Box Truck',class:'HEAVY TRUCK',max:205,acc:135,turn:1.45,mass:2.2,color:'#7ca8a0',length:68,width:29,cruise:115},
  bus:{label:'City Bus',class:'TRANSIT',max:190,acc:125,turn:1.25,mass:2.6,color:'#d6b25c',length:112,width:27,cruise:105},
  tow:{label:'Tow Truck',class:'RECOVERY',max:240,acc:170,turn:1.8,mass:2,color:'#e0a530',length:62,width:27,cruise:160},
  plane:{label:'Meridian Skyhopper',class:'SINGLE-ENGINE AIRCRAFT',max:520,acc:170,turn:1.15,mass:1.5,color:'#e2e7e8',length:72,width:62,cruise:0}
};
const PAINT=['#e0e4e0','#b5c2c2','#d16b58','#5c8490','#d3b66e','#738b82','#a2a5ab','#2f3a40','#8a4b5c','#3d6e5a'];
function addVehicle(type,x,y,a=0,color=null){
  const v={id:nextVehicleId++,type,x,y,a,speed:0,vx:0,vy:0,steer:0,throttle:0,alt:0,occupied:false,color:color||TYPES[type].color,wheel:0,damage:0,ai:null,bumpCooldown:0};
  vehicles.push(v);vehicleById.set(v.id,v);return v;
}
function vehCircles(v){
  const s=TYPES[v.type];if(v.type==='plane')return[{x:v.x,y:v.y,r:30}];
  const r=s.width*.55,n=Math.max(1,Math.round(s.length/(s.width*1.1))),span=s.length/2-r,out=[];
  for(let i=0;i<n;i++){const t=n===1?0:-span+2*span*i/(n-1);out.push({x:v.x+Math.cos(v.a)*t,y:v.y+Math.sin(v.a)*t,r});}
  return out;
}
function seedVehicles(){
  const kinds=['compact','compact','compact','sport','pickup','van','truck','bus'];
  let placed=0,tries=0;
  while(placed<88&&tries<1800){
    tries++;const{r,s}=randomRoadPoint();if(s<40||s>r.len-40)continue;
    const dir=rand()<.5?1:-1,p=sampleRoad(r,s),lat=r.width*.2*dir,x=p.x-p.ty*lat,y=p.y+p.tx*lat;
    if(inRect(x,y,airport,30)||x>riverShoreX(y)-60||vehicles.some(o=>Math.hypot(o.x-x,o.y-y)<90))continue;
    const kind=pick(kinds),spec=TYPES[kind];
    const v=addVehicle(kind,x,y,Math.atan2(p.ty*dir,p.tx*dir),kind==='bus'||kind==='truck'?null:pick(PAINT));
    v.ai={ri:r.index,s,dir,lat,speed:spec.cruise*.6,cruise:spec.cruise*(.85+rand()*.3),wait:0,stun:0,cool:0,honk:0};
    placed++;
  }
  placed=0;tries=0;
  while(placed<36&&tries<1400){
    tries++;const{r,s}=randomRoadPoint();if(r.width<90||s<50||s>r.len-50)continue;
    const p=sampleRoad(r,s),side=rand()<.5?1:-1,off=(r.half-1)*side,x=p.x-p.ty*off,y=p.y+p.tx*off;
    if(onOtherRoad(x,y,r.index,16)||hitBuilding(x,y,26,14)||x>riverShoreX(y)-60||inRect(x,y,airport,30)||vehicles.some(o=>Math.hypot(o.x-x,o.y-y)<70))continue;
    addVehicle(pick(['compact','compact','sport','pickup','van']),x,y,side>0?Math.atan2(p.ty,p.tx):Math.atan2(-p.ty,-p.tx),pick(PAINT));placed++;
  }
  // A row of work vans parked on the waterfront verge.
  for(let t=0;t<60;t++){
    const y0=400*CITY_SCALE+rand()*(WORLD.h-1200*CITY_SCALE),x=riverShoreX(y0+200*CITY_SCALE)-330*CITY_SCALE;
    if(!rectClearOfRoads(x-16,y0,32,8*62,6)||overlapsBuilding(x-16,y0,32,8*62,6))continue;
    for(let i=0;i<16;i++)addVehicle(i%3===0?'truck':'van',x,y0+i*62+30,Math.PI/2);break;
  }
  addVehicle('plane',airport.x+770*CITY_SCALE,airport.y+315*CITY_SCALE,0);
  // Spawn the player on a downtown sidewalk with a sports coupe at the kerb.
  const sp=nearestRoadSample(dtBox.x+dtBox.w/2,dtBox.y+dtBox.h/2,900),r=roadPaths[sp.ri],p=sampleRoad(r,sp.s);
  SPAWN.x=p.x-p.ty*(r.half+14);SPAWN.y=p.y+p.tx*(r.half+14);SPAWN.a=Math.atan2(p.ty,p.tx);
  const s2=clamp(sp.s+60,0,r.len),q=sampleRoad(r,s2);
  const car=addVehicle('sport',q.x-q.ty*(r.half-1),q.y+q.tx*(r.half-1),Math.atan2(q.ty,q.tx),'#e36a50');
  for(let i=vehicles.length-2;i>=0;i--)if(vehicles[i]!==car&&Math.hypot(vehicles[i].x-car.x,vehicles[i].y-car.y)<80){vehicleById.delete(vehicles[i].id);vehicles.splice(i,1);}
  SPAWN.carId=car.id;
}
function seedPeds(){
  const shirts=['#c75b4a','#3f6f8f','#e1c16e','#5e8b5a','#d8d8d0','#7b5ea7','#2d3436','#d98b4a'];
  const pants=['#2b3440','#4a4f57','#5b4a3a','#1f2a36','#6a6f78'];
  const skins=['#e7c28a','#c99a6b','#8d5f3f','#f1d3b3','#6b4430'];
  let tries=0;
  while(peds.length<150&&tries<1500){
    tries++;const{r,s}=randomRoadPoint();const p=sampleRoad(r,s),side=rand()<.5?1:-1,off=r.half+14;
    const x=p.x-p.ty*side*off,y=p.y+p.tx*side*off;
    if(inRect(x,y,airport,20)||x>riverShoreX(y)-40||onOtherRoad(x,y,r.index,4))continue;
    peds.push({id:peds.length,ri:r.index,s,dir:rand()<.5?1:-1,side,off,speed:11+rand()*9,panic:0,phase:rand()*6,x,y,a:0,
      shirt:pick(shirts),pants:pick(pants),skin:pick(skins),hair:pick(['#2a2018','#5b3b22','#c9a35a','#1b1b1b','#8a8a8a'])});
  }
}
let roadGraph=null;
function buildRoadGraph(){
  const stops=roadPaths.map(r=>new Set([0,r.len]));
  for(const r of roadPaths)for(const j of r.junctions){stops[r.index].add(j.s);stops[j.to].add(j.ts);}
  const nodes=[],byRoad=[];
  roadPaths.forEach((r,ri)=>{byRoad[ri]=[...stops[ri]].sort((a,b)=>a-b).map(s=>{nodes.push({ri,s,adj:[]});return nodes.length-1;});});
  const idOf=(ri,s)=>{let best=byRoad[ri][0],bd=Infinity;for(const id of byRoad[ri]){const d=Math.abs(nodes[id].s-s);if(d<bd){bd=d;best=id;}}return best;};
  for(const arr of byRoad)for(let i=0;i<arr.length-1;i++){const a=arr[i],b=arr[i+1],c=nodes[b].s-nodes[a].s;nodes[a].adj.push([b,c]);nodes[b].adj.push([a,c]);}
  for(const r of roadPaths)for(const j of r.junctions){const a=idOf(r.index,j.s),b=idOf(j.to,j.ts),c=j.gap+10;nodes[a].adj.push([b,c]);nodes[b].adj.push([a,c]);}
  roadGraph={nodes,byRoad};
}
// Returns {cost, segs:[{ri,s0,s1}]}: drive along each segment, hopping roads between them.
function findRoute(ri0,s0,ri1,s1){
  if(!roadGraph)buildRoadGraph();
  const{nodes,byRoad}=roadGraph,N=nodes.length,START=N,GOAL=N+1;
  const D=new Float64Array(N+2).fill(Infinity),prev=new Int32Array(N+2).fill(-1),done=new Uint8Array(N+2);
  const startAdj=byRoad[ri0].map(id=>[id,Math.abs(nodes[id].s-s0)]),goalOf=new Map(byRoad[ri1].map(id=>[id,Math.abs(nodes[id].s-s1)]));
  D[START]=0;if(ri0===ri1){D[GOAL]=Math.abs(s1-s0);prev[GOAL]=START;}
  // binary-heap Dijkstra (lazy deletion); ties resolve by node index like the old linear scan
  const hk=[],hv=[];
  const push=(k,v)=>{let i=hk.length;hk.push(k);hv.push(v);while(i>0){const p=(i-1)>>1;if(hk[p]<k||(hk[p]===k&&hv[p]<v))break;hk[i]=hk[p];hv[i]=hv[p];i=p;}hk[i]=k;hv[i]=v;};
  const pop=()=>{const v=hv[0],lk=hk.pop(),lv=hv.pop();if(hk.length){let i=0;const n=hk.length;for(;;){let l=2*i+1,r=l+1,m=i,mk=lk,mv=lv;if(l<n&&(hk[l]<mk||(hk[l]===mk&&hv[l]<mv))){m=l;mk=hk[l];mv=hv[l];}if(r<n&&(hk[r]<mk||(hk[r]===mk&&hv[r]<mv))){m=r;}if(m===i)break;hk[i]=hk[m];hv[i]=hv[m];i=m;}hk[i]=lk;hv[i]=lv;}return v;};
  push(0,START);if(ri0===ri1)push(D[GOAL],GOAL);
  while(hk.length){
    const u=pop();if(done[u])continue;done[u]=1;if(u===GOAL)break;
    for(const[w,c]of u===START?startAdj:nodes[u].adj)if(D[u]+c<D[w]){D[w]=D[u]+c;prev[w]=u;push(D[w],w);}
    if(u<N&&goalOf.has(u)&&D[u]+goalOf.get(u)<D[GOAL]){D[GOAL]=D[u]+goalOf.get(u);prev[GOAL]=u;push(D[GOAL],GOAL);}
  }
  if(!Number.isFinite(D[GOAL]))return null;
  const ids=[];for(let u=prev[GOAL];u!==START&&u>=0;u=prev[u])ids.unshift(u);
  const pts=[{ri:ri0,s:s0},...ids.map(id=>({ri:nodes[id].ri,s:nodes[id].s})),{ri:ri1,s:s1}],segs=[];
  for(let i=0;i<pts.length-1;i++){
    const p=pts[i],q=pts[i+1];if(p.ri!==q.ri)continue;
    const last=segs[segs.length-1];
    if(last&&last.ri===p.ri&&Math.abs(last.s1-p.s)<1&&Math.sign(q.s-p.s)===Math.sign(last.s1-last.s0))last.s1=q.s;
    else if(Math.abs(q.s-p.s)>.5)segs.push({ri:p.ri,s0:p.s,s1:q.s});
  }
  if(!segs.length)segs.push({ri:ri1,s0:s1,s1:s1});
  return{cost:D[GOAL],segs};
}
// ===========================================================================
// TRAFFIC SIGNALS (v10): one per downtown grid crossing. Axis 0 = the first road,
// axis 1 = the crossing road. Phases are a pure function of shared sim time, so the
// browser can draw exactly what the server's traffic is obeying.
// ===========================================================================
const SIGNALS=[];
const SIGNAL_CYCLE=26;
function buildSignals(){
  SIGNALS.length=0;for(const r of roadPaths)r.signals=[];
  for(const r of roadPaths){
    if(!r.grid)continue;
    for(const j of r.junctions){
      const o=roadPaths[j.to];if(!o||!o.grid||j.end)continue;
      const P=sampleRoad(r,j.s);
      let S=SIGNALS.find(q=>Math.hypot(q.x-P.x,q.y-P.y)<80);
      if(!S){S={id:SIGNALS.length,x:P.x,y:P.y,ph:hash3(P.x|0,P.y|0,SEED_NUM%977)*SIGNAL_CYCLE,roads:[r.index,o.index],s:[j.s,j.ts],halves:[r.half,o.half]};SIGNALS.push(S);}
      const axis=S.roads[0]===r.index?0:1;
      r.signals.push({s:j.s,sig:S.id,axis,stop:o.half+26});
    }
  }
  for(const r of roadPaths)r.signals.sort((a,b)=>a.s-b.s);
}
// 2 = green, 1 = amber, 0 = red
function signalState(S,t,axis){const p=(((t+S.ph)%SIGNAL_CYCLE)+SIGNAL_CYCLE)%SIGNAL_CYCLE;return axis===0?(p<10?2:p<13?1:0):(p<13?0:p<23?2:1);}
export{SIGNALS,signalState,LOTDBG};

// ===========================================================================
// NAMED FEATURES (v9): stunt-jump names and fixed race routes per seed.
// Uses its own random stream so the v8 layout above is unchanged.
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
export {routePoints};
function nameFeatures(){
  const rng=rngFactory(SEED_NUM^0x7a11ce),used=new Set();
  for(const r of RAMPS)r.name=genName(rng,used,JUMP_WORDS);
  RAMPS.forEach((r,i)=>r.index=i);
  RACES.length=0;
  for(let t=0;t<90&&RACES.length<4;t++){
    const a=randomRoadPoint(rng);if(a.s<90||a.s>a.r.len-90)continue;
    const pa=sampleRoad(a.r,a.s);
    if(inRect(pa.x,pa.y,airport,200)||RACES.some(q=>Math.hypot(q.x-pa.x,q.y-pa.y)<2600))continue;
    const b=randomRoadPoint(rng),pb=sampleRoad(b.r,b.s),d=Math.hypot(pb.x-pa.x,pb.y-pa.y);
    if(d<8000||d>15000||inRect(pb.x,pb.y,airport,200))continue;
    const route=findRoute(a.r.index,a.s,b.r.index,b.s);
    if(!route||route.cost<10000||route.cost>26000)continue;
    const pts=routePoints(route,40),cps=[];
    for(const p of pts)if(!cps.length||p.acc-cps[cps.length-1].acc>=2300)cps.push(p);
    const end=pts[pts.length-1];if(end.acc-cps[cps.length-1].acc<900)cps.pop();cps.push(end);
    cps.shift();
    RACES.push({id:RACES.length,name:genName(rng,used,RACE_WORDS),x:pa.x,y:pa.y,a:Math.atan2(pts[0].ty,pts[0].tx),ri:a.r.index,s:a.s,length:route.cost,checkpoints:cps.map(p=>({x:p.x,y:p.y})),path:pts.filter((p,i)=>i%3===0).map(p=>({x:p.x,y:p.y}))});
  }
}



// ---------------------------------------------------------------- v10.2 urban fill
// A second, independent layer laid over the original city (own RNG, placed after
// traffic and pedestrians are seeded, so the original layout is untouched): corner
// stores, banks, shopping centres, parking lots and decks, houses, messy yards,
// scrap yards and vacant lots in the open ground between streets.
const LOTS=[],DECK_RAMPS=[];let CORE_BUILDINGS=0,PARKED_FILL=0,BANKS=0;
const PARKED_MAX=150;
const overlapRect=(a,b,p=0)=>a.x<b.x+b.w+p&&a.x+a.w>b.x-p&&a.y<b.y+b.h+p&&a.y+a.h>b.y-p;
const LOTDBG={};const why=k=>{LOTDBG[k]=(LOTDBG[k]||0)+1;return false;};
function lotFree(R,pad=14,allowYard=false){
  const{x,y,w,h}=R;
  if(x<70||y<70||x+w>WORLD.w-70||y+h>WORLD.h-70)return why('edge');
  if(Math.max(x+w-riverShoreX(y),x+w-riverShoreX(y+h),x+w-riverShoreX(y+h/2))>-70)return why('river');
  if(overlapsReserved(x-pad,y-pad,w+2*pad,h+2*pad))return why('reserved');
  if(!allowYard&&overlapRect(R,yard,40))return false;
  if(overlapsBuilding(x,y,w,h,pad))return why('bld');
  if(!rectClearOfRoads(x,y,w,h,26))return why('road');
  if(RAMPS.some(r=>overlapRect(R,{x:r.x-r.rad,y:r.y-r.rad,w:2*r.rad,h:2*r.rad},110)))return false;
  if(DECK_RAMPS.some(r=>overlapRect(R,{x:r.x-r.rad,y:r.y-r.rad,w:2*r.rad,h:2*r.rad},10)))return false;
  if(MECHANICS.some(m=>overlapRect(R,m.pad,40)))return false;
  if(LOTS.some(l=>overlapRect(R,l,pad)))return false;
  if(vehicles.some(v=>v.x>x-34&&v.x<x+w+34&&v.y>y-34&&v.y<y+h+34))return why('veh');
  if(Math.hypot(clamp(SPAWN.x,x,x+w)-SPAWN.x,clamp(SPAWN.y,y,y+h)-SPAWN.y)<70)return false;
  return true;
}
// Which side of a rect faces the street (facade order: 0 -y, 1 +y, 2 -x, 3 +x).
function frontSide(x,y,w,h){
  const ns=nearestRoadSample(x+w/2,y+h/2,600);if(!ns)return 1;
  const dx=ns.x-(x+w/2),dy=ns.y-(y+h/2);
  return Math.abs(dx)/w>Math.abs(dy)/h?(dx<0?2:3):(dy<0?0:1);
}
const FRONT_N=[[0,-1],[0,1],[-1,0],[1,0]];
function fillBuilding(R,o){
  const b={x:R.x,y:R.y,w:R.w,h:R.h,roof:.3,kind:'block',fill:true,...o};
  b.front=frontSide(b.x,b.y,b.w,b.h);
  const H=o.H;addBuilding(b);
  if(H){b.H=H;b.top=b.base+H;}
  if(o.shop!==undefined)b.shop=o.shop;
  b.props=o.noProps?[]:b.props;
  return b;
}
function clearTreesIn(R,pad=6){for(let i=trees.length-1;i>=0;i--){const t=trees[i];if(t.x>R.x-t.r-pad&&t.x<R.x+R.w+t.r+pad&&t.y>R.y-t.r-pad&&t.y<R.y+R.h+t.r+pad)trees.splice(i,1);}}
function addLotLamp(x,y,dx,dy){if(!lamps.some(l=>Math.abs(l.x-x)<30&&Math.abs(l.y-y)<30))lamps.push({x,y,dx,dy,lot:true});}
// Parking: rows of stalls, some occupied by real (jackable) cars, lamps on the edges.
function addParking(R,fr,o={}){
  const L={k:'parking',...R,stalls:[],...o};
  const alongX=R.w>=R.h,len=alongX?R.w:R.h,dep=alongX?R.h:R.w,SW=27,SD=50,aisle=58;
  const rows=[];for(let d=10;d+SD<=dep-8;){rows.push({d,face:1});d+=SD;if(d+aisle+SD<=dep-8){d+=aisle;rows.push({d,face:-1});d+=SD;}else break;}
  for(const row of rows)for(let u=14;u+SW<=len-14;u+=SW){
    const cu=u+SW/2,cd=row.d+SD/2,x=alongX?R.x+cu:R.x+cd,y=alongX?R.y+cd:R.y+cu,a=alongX?(row.face>0?Math.PI/2:-Math.PI/2):(row.face>0?0:Math.PI);
    L.stalls.push({x,y,a,alongX});
  }
  const occ=o.occ??.45;
  for(const st of L.stalls){
    if(PARKED_FILL>=PARKED_MAX||fr()>occ)continue;
    const kind=o.trucks&&fr()<.45?(fr()<.5?'truck':'van'):['compact','compact','sport','pickup','van','compact'][Math.floor(fr()*6)];
    if(kind==='truck'&&!o.trucks)continue;
    const v=addVehicle(kind,st.x,st.y,st.a+(fr()<.5?0:Math.PI)+(fr()-.5)*.06,kind==='truck'?null:PAINT[Math.floor(fr()*PAINT.length)]);
    v.lotParked=true;v.dormant=true;v.hx=v.x;v.hy=v.y;st.car=v.id;PARKED_FILL++;
  }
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
function addDeck(R,fr){
  // the ramp runs out from one side and rises to the roof edge; try the street side first
  const len=230,wid=46,f=frontSide(R.x,R.y,R.w,R.h),order=[f,f^1,(f+2)%4,((f+2)%4)^1];
  for(const side of order){
    const[nx,ny]=FRONT_N[side],along=side<2?R.w:R.h,off=Math.max(wid/2+4,Math.min(along-wid/2-4,along*(fr()<.5?.22:.78)));
    const ex=side<2?R.x+off:(side===2?R.x:R.x+R.w),ey=side<2?(side===0?R.y:R.y+R.h):R.y+off;
    const RR={x:Math.min(ex,ex+nx*len)-wid/2*Math.abs(ny),y:Math.min(ey,ey+ny*len)-wid/2*Math.abs(nx),w:Math.abs(nx)*len+Math.abs(ny)*wid,h:Math.abs(ny)*len+Math.abs(nx)*wid};
    const probe={x:RR.x-(nx<0?40:0),y:RR.y-(ny<0?40:0),w:RR.w+(nx?40:0),h:RR.h+(ny?40:0)};
    if(!lotFree(probe,6))continue;
    const levels=2+(fr()<.4?1:0);
    const b=fillBuilding(R,{color:'#a9aba3',levels,H:levels*24,deck:true,noProps:true,shop:false});
    b.rampSide=side;
    const h=Math.atan2(-ny,-nx),cx=ex+nx*len/2,cy=ey+ny*len/2,endZ=terrainHeight(ex,ey);
    const cap=b.top+1.3-endZ;
    DECK_RAMPS.push({x:cx,y:cy,h,ca:Math.cos(h),sa:Math.sin(h),len,wid,height:cap*len/(len-40),cap,deck:b.id,rad:Math.hypot(len,wid)/2,corners:[[-len/2,-wid/2],[len/2,-wid/2],[len/2,wid/2],[-len/2,wid/2]].map(([lx,ly])=>({x:cx+Math.cos(h)*lx-Math.sin(h)*ly,y:cy+Math.sin(h)*lx+Math.cos(h)*ly}))});
    LOTS.push({k:'deckramp',...RR});clearTreesIn(R);clearTreesIn(RR);
    return b;
  }
  return null;
}
const STORE_COLS=['#c8b59a','#b7a48d','#9fa8a0','#c4a383','#a9b0b5','#d0c3a8'];
const FILL_CAP={deck:9,vacant:80,scrap:55,plaza:30,bank:12};let FILL_N={};
// v11 city density: full / medium / light / off thin out the generated fill (both sides
// build with the same setting, so the city still matches).
export const FILL_DENSITIES={full:1,medium:.6,light:.3,off:0};
let FILL_KEEP=1,FILL_DENSITY='full';
const keepFill=fr=>FILL_KEEP>=1||fr()<FILL_KEEP;
function placeFillAt(R,type,fr){
  if(FILL_CAP[type]&&(FILL_N[type]||0)>=FILL_CAP[type])return null;
  if(!keepFill(fr))return null;
  const made=placeFillRaw(R,type,fr);if(made)FILL_N[type]=(FILL_N[type]||0)+1;return made;
}
function placeFillRaw(R,type,fr){
  switch(type){
    case'store':return fillBuilding(R,{color:STORE_COLS[Math.floor(fr()*STORE_COLS.length)],levels:1+(fr()<.35?1:0),store:true,shop:true,H:fr()<.5?30:36});
    case'bank':return fillBuilding(R,{color:['#cfc6b0','#d8d2c2','#bfb6a2'][Math.floor(fr()*3)],levels:2,bank:true,shop:false,H:50});
    case'house':return fillBuilding(R,{color:['#b9a58c','#a8b0a4','#c2b8a3','#9fa7ad','#b39a86','#c9c0ae'][Math.floor(fr()*6)],levels:1+(fr()<.4?1:0),house:true,shop:false});
    case'warehouse':return fillBuilding(R,{color:['#8f9a99','#7d8784','#9a948a'][Math.floor(fr()*3)],levels:1,kind:'warehouse',shop:false});
    case'parking':return addParking(R,fr);
    case'deck':return addDeck(R,fr);
    case'yard':case'scrap':case'vacant':return addJunkLot(R,type,fr);
    case'plaza':{const L={k:'plaza',...R};LOTS.push(L);clearTreesIn(R);return L;}
  }
}
const FILL_SIZE={store:[64,90,52,74],bank:[96,136,74,100],house:[58,86,52,76],warehouse:[120,200,100,160],parking:[130,250,110,170],deck:[150,210,120,160],yard:[60,100,50,80],scrap:[160,260,130,200],vacant:[90,180,80,150],plaza:[80,140,80,140]};
const FILL_MIX={
  downtown:[['parking',.3],['deck',.2],['store',.22],['bank',.06],['plaza',.14],['vacant',.08]],
  uptown:[['store',.24],['bank',.04],['parking',.24],['deck',.08],['house',.2],['plaza',.08],['vacant',.04],['yard',.08]],
  residential:[['house',.52],['yard',.22],['store',.12],['parking',.06],['vacant',.06],['bank',.02]],
  suburb:[['house',.58],['yard',.26],['store',.08],['vacant',.08]],
  industrial:[['scrap',.3],['warehouse',.22],['parking',.18],['vacant',.2],['store',.05],['yard',.05]],
  waterfront:[['parking',.3],['scrap',.18],['store',.14],['warehouse',.16],['vacant',.18]]
};
function pickFill(kind,fr){const t=FILL_MIX[kind]||FILL_MIX.residential;let r=fr();for(const[k,w]of t){if(r<w)return k;r-=w;}return t[0][0];}
function sizeFor(type,fr){const S=FILL_SIZE[type];return{w:S[0]+fr()*(S[1]-S[0]),h:S[2]+fr()*(S[3]-S[2])};}
function buildFill(){
  LOTS.length=0;DECK_RAMPS.length=0;PARKED_FILL=0;FILL_N={};
  for(const b of buildings)if(b.front===undefined)b.front=frontSide(b.x,b.y,b.w,b.h);
  if(FILL_KEEP<=0)return;
  const fr=rngFactory((SEED_NUM^0x6f11a5)>>>0);
  // 1) shopping centres: the biggest open sites outside downtown get a big box behind a big car park
  let malls=0;const sites=[];
  for(let gx=300;gx<WORLD.w-300;gx+=140)for(let gy=300;gy<WORLD.h-300;gy+=140){
    const ak=areaKind(gx,gy);if(ak==='downtown'||ak==='park'||ak==='airport'||ak==='industrial')continue;
    const ns=nearestRoadSample(gx,gy,520);if(!ns)continue;sites.push({x:gx,y:gy,ns,k:fr()});
  }
  sites.sort((a,b)=>a.k-b.k);
  for(const S of sites){
    if(malls>=(FILL_KEEP>=1?2:FILL_KEEP>=.5?1:0))break;
    const W2=360+fr()*80,D=300+fr()*50,alongX=Math.abs(S.ns.x-S.x)<Math.abs(S.ns.y-S.y);
    const R=alongX?{x:S.x-W2/2,y:S.y-D/2,w:W2,h:D}:{x:S.x-D/2,y:S.y-W2/2,w:D,h:W2};
    if(LOTS.some(l=>l.mall&&Math.hypot(l.x-R.x,l.y-R.y)<1600))continue;
    if(!lotFree(R,16))continue;
    const toRoadNeg=alongX?S.ns.y<S.y:S.ns.x<S.x,ld=D*.48;
    let LR,MR;
    if(alongX){LR=toRoadNeg?{x:R.x,y:R.y,w:R.w,h:ld}:{x:R.x,y:R.y+R.h-ld,w:R.w,h:ld};MR=toRoadNeg?{x:R.x+20,y:R.y+ld+8,w:R.w-40,h:R.h-ld-8}:{x:R.x+20,y:R.y,w:R.w-40,h:R.h-ld-8};}
    else{LR=toRoadNeg?{x:R.x,y:R.y,w:ld,h:R.h}:{x:R.x+R.w-ld,y:R.y,w:ld,h:R.h};MR=toRoadNeg?{x:R.x+ld+8,y:R.y+20,w:R.w-ld-8,h:R.h-40}:{x:R.x,y:R.y+20,w:R.w-ld-8,h:R.h-40};}
    addParking(LR,fr,{occ:.55,mall:true});
    const m=fillBuilding(MR,{color:['#c9c2b2','#bfc4c2','#d2c7b4'][malls%3],levels:2,mall:true,shop:true,H:46});
    m.front=alongX?(toRoadNeg?0:1):(toRoadNeg?2:3);malls++;
  }
  // 2) corner stores at junction corners
  for(const r of roadPaths)for(const j of r.junctions){
    if(j.to<r.index||fr()<.55)continue;
    const o=roadPaths[j.to];if(!o)continue;const P=sampleRoad(r,j.s),Q=sampleRoad(o,j.ts??0);
    const qx=fr()<.5?1:-1,qy=fr()<.5?1:-1,dx=P.tx*qx*(o.half+70)-P.ty*qy*(r.half+70),dy=P.ty*qx*(o.half+70)+P.tx*qy*(r.half+70);
    const cx=P.x+dx,cy=P.y+dy,{w,h}=sizeFor('store',fr),R={x:cx-w/2,y:cy-h/2,w,h};
    const ak=areaKind(cx,cy);if(ak==='park'||ak==='airport')continue;
    if(lotFree(R))placeFillAt(R,fr()<.08&&ak!=='suburb'?'bank':'store',fr);
  }
  // 3) frontage: walk every road and plug gaps between existing buildings
  for(const r of roadPaths)for(let s0=70+fr()*80;s0<r.len-70;s0+=80+fr()*110){
    const p=sampleRoad(r,s0);
    for(const side of[-1,1]){
      if(fr()<.25)continue;
      const nx=-p.ty*side,ny=p.tx*side,ak=areaKind(p.x+nx*(r.half+90),p.y+ny*(r.half+90));
      if(ak==='park'||ak==='airport')continue;
      const type=pickFill(ak,fr),{w,h}=sizeFor(type,fr);
      for(const sb of[r.half+40,r.half+70,r.half+110]){
        const d=sb+Math.max(w,h)/2,cx=p.x+nx*d,cy=p.y+ny*d,R={x:cx-w/2,y:cy-h/2,w,h};
        if(lotFree(R,type==='house'||type==='yard'?10:14,type==='scrap')){
          const made=placeFillAt(R,type,fr);
          // a house often gets a messy yard or a driveway beside it
          if(made&&type==='house'&&fr()<.5&&keepFill(fr)){const yw=50+fr()*40,yh=h*.9,YR=Math.abs(nx)>Math.abs(ny)?{x:R.x,y:fr()<.5?R.y-yh-12:R.y+h+12,w:w,h:yh}:{x:fr()<.5?R.x-yw-12:R.x+w+12,y:R.y,w:yw,h:yh};if(lotFree(YR,6))addJunkLot(YR,'yard',fr);}
          break;
        }
      }
    }
  }
  // 4) downtown block leftovers
  for(let ix=0;ix<roadXs.length-1;ix++)for(let iy=0;iy<roadYs.length-1;iy++){
    const B={x:roadXs[ix]+70,y:roadYs[iy]+70,w:roadXs[ix+1]-roadXs[ix]-140,h:roadYs[iy+1]-roadYs[iy]-140};
    for(let t=0,fails=0;t<40&&fails<14;t++){
      const type=pickFill('downtown',fr),{w,h}=sizeFor(type,fr);if(w>B.w-10||h>B.h-10){fails++;continue;}
      const R={x:B.x+fr()*(B.w-w),y:B.y+fr()*(B.h-h),w,h};
      if(lotFree(R,12)&&placeFillAt(R,type,fr))fails=0;else fails++;
    }
  }
  // 5) open ground away from the streets: vacant lots, scrap and yards
  for(let gx=200;gx<WORLD.w-200;gx+=260)for(let gy=200;gy<WORLD.h-200;gy+=260){
    const cx=gx+(fr()-.5)*120,cy=gy+(fr()-.5)*120,ak=areaKind(cx,cy);
    if(ak==='park'||ak==='airport'||ak==='downtown')continue;
    const type=ak==='industrial'?(fr()<.6?'scrap':'vacant'):ak==='suburb'||ak==='residential'?(fr()<.55?'house':fr()<.65?'yard':'vacant'):(fr()<.5?'parking':fr()<.5?'house':'vacant');
    const{w,h}=sizeFor(type,fr),R={x:cx-w/2,y:cy-h/2,w,h};
    if(lotFree(R,18,type==='scrap'))placeFillAt(R,type,fr);
  }
  // lot surfaces change the drivable height: forget cached offsets
  surfCache.clear();
}
function deckRampHeight(x,y){let best=0;for(const r of DECK_RAMPS){const dx=x-r.x,dy=y-r.y;if(dx*dx+dy*dy>r.rad*r.rad)continue;const lx=inRampRect(r,x,y,0);if(lx===null)continue;const t=(lx+r.len/2)/r.len,h=r.cap*t*t*(3-2*t);if(h>best)best=h;}return best;}   // S-curve: no lip at the bottom, no launch at the top

// ---------------------------------------------------------------- v10.1 street furniture & crossings
// Generated from the seed on both sides, so a prop id means the same lamp post
// to the server and to every browser. Only knock-overs travel over the network.
const PROPS=[],PGRID=new Map(),PCELL=200;
function addProp(k,x,y,a,extra){const p={id:PROPS.length,k,x,y,a:a||0,...extra};PROPS.push(p);const key=Math.floor(x/PCELL)*4096+Math.floor(y/PCELL);let l=PGRID.get(key);if(!l)PGRID.set(key,l=[]);l.push(p);return p;}
function propsNear(x,y,r,fn){const g0=Math.floor((x-r)/PCELL),g1=Math.floor((x+r)/PCELL),h0=Math.floor((y-r)/PCELL),h1=Math.floor((y+r)/PCELL);for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){const l=PGRID.get(gx*4096+gy);if(l)for(const q of l)fn(q);}}
function propFree(x,y,d){let ok=true;propsNear(x,y,d,q=>{if(ok&&Math.abs(q.x-x)<d&&Math.abs(q.y-y)<d)ok=false;});return ok;}
// What kind of place is this? Drives prop mix (shared) and litter density (client).
function areaKind(x,y){
  if(inRect(x,y,dtBox,0))return'downtown';
  if(inRect(x,y,yard,150))return'industrial';
  if(parks.some(q=>inRect(x,y,q,30)))return'park';
  if(x>riverShoreX(y)-360)return'waterfront';
  if(inRect(x,y,airport,60))return'airport';
  const d=districtFor(x,y);return d?d.type:'residential';
}
const AREA_PROPS={   // [kind, weight] picked at each kerb slot; leftover weight = empty slot
  downtown:[['meter',.18],['newsbox',.12],['bags',.16],['bin',.14],['hydrant',.07],['bench',.06]],
  uptown:[['meter',.18],['bin',.14],['bench',.1],['newsbox',.07],['hydrant',.07],['bags',.05]],
  residential:[['bin',.16],['bags',.12],['hydrant',.08],['bench',.03],['newsbox',.02]],
  suburb:[['bin',.12],['hydrant',.06],['bags',.05]],
  industrial:[['barrel',.18],['crate',.18],['cone',.12],['bags',.08],['hydrant',.05],['bin',.05]],
  waterfront:[['crate',.18],['barrel',.14],['bench',.08],['bin',.06]],
  park:[['bench',.22],['bin',.14]],
  airport:[['cone',.1]]
};
function propSpotOK(x,y,ri,d){
  return !(onOtherRoad(x,y,ri,10)||overlapsBuilding(x-8,y-8,16,16,4)||x>riverShoreX(y)-40||inRect(x,y,airport,20)||
    lamps.some(l=>Math.abs(l.x-x)<14&&Math.abs(l.y-y)<14)||RAMPS.some(r=>inRampRect(r,x,y,24)!==null)||MECHANICS.some(m=>inRect(x,y,m.pad,14))||!propFree(x,y,d));
}
function buildCrossings(){
  for(const r of roadPaths){
    r.crossings=[];if(!r.grid)continue;
    for(const j of r.junctions){
      const o=roadPaths[j.to];if(!o||!o.grid||j.end)continue;
      const sg=(r.signals||[]).find(q=>Math.abs(q.s-j.s)<2);
      for(const sd of[-1,1]){const sc=j.s+sd*(o.half+15);if(sc>12&&sc<r.len-12)r.crossings.push({s:sc,sig:sg?sg.sig:-1,axis:sg?sg.axis:0});}
    }
    r.crossings.sort((a,b)=>a.s-b.s);
  }
}
function buildProps(){
  PROPS.length=0;PGRID.clear();
  lamps.forEach((l,i)=>addProp('lamp',l.x,l.y,Math.atan2(l.dy,l.dx),{li:i}));
  for(const S of SIGNALS){
    const r=roadPaths[S.roads[0]],o=roadPaths[S.roads[1]],P=sampleRoad(r,S.s[0]),Q=sampleRoad(o,S.s[1]);
    for(const sx of[-1,1])for(const sy of[-1,1]){
      const x=P.x+P.tx*sx*(o.half+9)-P.ty*sy*(r.half+9),y=P.y+P.ty*sx*(o.half+9)+P.tx*sy*(r.half+9);
      const os=Math.sign((x-P.x)*Q.tx+(y-P.y)*Q.ty)||1;
      addProp('signal',x,y,0,{f1:Math.atan2(P.ty*sx,P.tx*sx),f2:Math.atan2(Q.ty*os,Q.tx*os),sig:S.id});
    }
  }
  const rr=rngFactory((SEED_NUM^0x51ab7)>>>0);
  // bus shelters on major roads
  for(const r of roadPaths){
    if(r.kind==='local')continue;
    for(let s0=200+rr()*300;s0<r.len-120;s0+=700+rr()*900){
      if(r.junctions.some(j=>Math.abs(j.s-s0)<90))continue;
      const p=sampleRoad(r,s0),side=rr()<.5?1:-1,lat=r.half+16,x=p.x-p.ty*side*lat,y=p.y+p.tx*side*lat;
      if(!propSpotOK(x,y,r.index,30)||overlapsBuilding(x-16,y-16,32,32,4))continue;
      addProp('shelter',x,y,Math.atan2(p.ty,p.tx),{nx:-p.ty*side,ny:p.tx*side});
    }
  }
  // kerbside furniture by area
  for(const r of roadPaths){
    for(let s0=40+rr()*60;s0<r.len-40;s0+=55+rr()*85){
      if(r.junctions.some(j=>Math.abs(j.s-s0)<(roadPaths[j.to]?.half||30)+22))continue;
      const p=sampleRoad(r,s0),side=rr()<.5?1:-1,lat=r.half+15+rr()*4,x=p.x-p.ty*side*lat,y=p.y+p.tx*side*lat;
      const table=AREA_PROPS[areaKind(x,y)]||AREA_PROPS.residential;
      let roll=rr(),k=null;for(const[t,w]of table){if(roll<w){k=t;break;}roll-=w;}
      if(!k||!propSpotOK(x,y,r.index,k==='meter'?7:12))continue;
      const a=Math.atan2(p.ty,p.tx),nx=-p.ty*side,ny=p.tx*side;
      addProp(k,x,y,k==='crate'||k==='barrel'||k==='bags'?a+(rr()-.5)*1.2:a,{nx,ny});
      // meters come in runs, crates and barrels in little stacks
      if(k==='meter')for(let m=1;m<3;m++){const q=sampleRoad(r,Math.min(r.len-5,s0+m*14)),mx=q.x-q.ty*side*(r.half+8),my=q.y+q.tx*side*(r.half+8);if(propSpotOK(mx,my,r.index,6))addProp('meter',mx,my,a,{nx,ny});}
      if(k==='crate'||k==='barrel')for(let m=0;m<2;m++){if(rr()<.45)continue;const ox=x+(rr()-.5)*14,oy=y+(rr()-.5)*14;if(propSpotOK(ox,oy,r.index,5))addProp(k,ox,oy,rr()*6.28,{nx,ny});}
    }
  }
  // roadworks: a taper of cones and two barriers along the gutter
  const sites=4+Math.floor(rr()*4);
  for(let t=0,made=0;t<80&&made<sites;t++){
    const r=roadPaths[Math.floor(rr()*roadPaths.length)];if(!r||r.len<300||r.half<24)continue;
    const s0=80+rr()*(r.len-220);if(r.junctions.some(j=>j.s>s0-90&&j.s<s0+150))continue;
    const side=rr()<.5?1:-1;made++;
    for(let i=0;i<7;i++){const q=sampleRoad(r,s0+i*13),lat=r.half-4-Math.min(i,3)*1.5,x=q.x-q.ty*side*lat,y=q.y+q.tx*side*lat;if(propFree(x,y,4))addProp('cone',x,y,0,{});}
    for(const e of[-14,104]){const q=sampleRoad(r,s0+e),lat=r.half-7,x=q.x-q.ty*side*lat,y=q.y+q.tx*side*lat;if(propFree(x,y,6))addProp('barrier',x,y,Math.atan2(q.ty,q.tx),{});}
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
  // v10.2: junk in yards and scrap yards, trolleys in car parks, benches on plazas
  const lotSpot=(x,y,d)=>!overlapsBuilding(x-6,y-6,12,12,2)&&propFree(x,y,d)&&!vehicles.some(v=>Math.abs(v.x-x)<30&&Math.abs(v.y-y)<30)&&!DECK_RAMPS.some(r=>inRampRect(r,x,y,8)!==null);
  const JUNK={yard:[['tires',.25],['appliance',.2],['pallet',.15],['barrel',.12],['bags',.14],['bin',.08],['crate',.06]],
    scrap:[['tires',.45],['barrel',.2],['pallet',.15],['appliance',.12],['crate',.08]],vacant:[['tires',.3],['bags',.25],['appliance',.2],['pallet',.15],['cone',.1]]};
  for(const L of LOTS){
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
// Rebuild everything for a seed. options.render=false skips client-only geometry.
export function buildWorld(seed,options={}){
  const render=options.render!==false;
  FILL_DENSITY=FILL_DENSITIES[options.fill]!==undefined?options.fill:'full';FILL_KEEP=FILL_DENSITIES[FILL_DENSITY];
  WORLD_SEED=normalizeCitySeed(seed||randomSeedName());SEED_NUM=hashSeed(WORLD_SEED);
  rand=rngFactory(SEED_NUM);
  for(const a of[buildings,trees,vehicles,peds,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,RACES,LOTS,DECK_RAMPS])a.length=0;
  terrainHeightCache.clear();surfCache.clear();roadHash.clear();roadGraph=null;vehicleById.clear();nextVehicleId=0;bgrid.clear();
  const lr=rngFactory(SEED_NUM^0x5bd1e995);
  generateLayout(lr);buildRoadNetwork(lr);prepareRoads();pruneDisconnected();
  buildCity();addOrganicDistricts();placeLamps();if(render)buildRoadPieces();
  placeMechanics(rngFactory(SEED_NUM^0x9090));placeRamps(rngFactory(SEED_NUM^0x4242));buildBuildingGrid();
  seedVehicles();seedPeds();
  CORE_BUILDINGS=buildings.length;buildFill();buildBuildingGrid();
  buildRoadGraph();nameFeatures();buildSignals();buildCrossings();buildProps();
  for(const v of vehicles)v.home=true;
  SEEDED_VEHICLES=vehicles.length;nextVehicleId=Math.max(nextVehicleId,1000);
  return worldFingerprint();
}
let SEEDED_VEHICLES=0;
export function seededVehicleCount(){return SEEDED_VEHICLES;}
// A compact digest of the generated city so client and server can confirm they agree.
export function worldFingerprint(){
  let h=2166136261;
  const mix=v=>{h=Math.imul(h^(Math.round(v*4)|0),16777619);};
  const core=CORE_BUILDINGS||buildings.length;
  for(let i=0;i<core;i++){const b=buildings[i];mix(b.x);mix(b.y);mix(b.w);mix(b.h);mix(b.top);}
  for(const r of roadPaths){mix(r.len);mix(r.width);}
  for(const r of RAMPS){mix(r.x);mix(r.y);}
  mix(vehicles.length-PARKED_FILL);mix(peds.length);
  const coreHash=(h>>>0).toString(16);
  for(let i=core;i<buildings.length;i++){const b=buildings[i];mix(b.x);mix(b.y);mix(b.w);mix(b.h);mix(b.top);}
  for(const l of LOTS){mix(l.x);mix(l.y);mix(l.w);mix(l.h);}
  mix(vehicles.length);mix(PROPS.length);
  return {seed:WORLD_SEED,density:FILL_DENSITY,hash:coreHash,fill:(h>>>0).toString(16),lots:LOTS.length,coreBuildings:core,parkedFill:PARKED_FILL,props:PROPS.length,buildings:buildings.length,roads:roadPaths.length,vehicles:vehicles.length,peds:peds.length,ramps:RAMPS.length,mechanics:MECHANICS.length,races:RACES.length};
}
export function worldSeed(){return WORLD_SEED;}
export function seedNumber(){return SEED_NUM;}
export function getDistricts(){return DISTRICTS;}
export function getRoadGraph(){if(!roadGraph)buildRoadGraph();return roadGraph;}
export function totalRoadLength(){return totalRoadLen;}

export {
  rgbaColor,shade,buildings,trees,vehicles,peds,lamps,roadPaths,roadPieces,parks,airport,civic,yard,dtBox,shore,RUNWAYS,
  SEED_ADJ,SEED_NOUN,randomSeedName,riverShoreX,baseTerrainHeight,terrainHeight,NAME_A,NAME_B,NAME_DIR,genName,
  districtFor,sampleRoad,forSamplesNear,rectClearOfRoads,onOtherRoad,nearestRoadSample,randomRoadPoint,overlapsBuilding,
  hitBuilding,surfaceOffset,surfZ,MECHANICS,RAMPS,inRampRect,rampHeight,physGround,groundZ,BGRID,bgrid,hkey,roofAt,playerGround,
  districtAt,TYPES,PAINT,addVehicle,vehCircles,findRoute,PROPS,propsNear,areaKind,LOTS,DECK_RAMPS,frontSide
};
