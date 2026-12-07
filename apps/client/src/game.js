import { createMultiplayerClient } from './network.js';
import { CITY_LAYOUT_SCALE, hashSeed as sharedHashSeed, normalizeCitySeed, WORLD_BOUNDS } from '@port-meridian/shared';


(() => {
'use strict';
const canvas=document.getElementById('game');
const ctx=canvas.getContext('2d');
const mini=document.getElementById('minimap');
const mctx=mini.getContext('2d');
const $=id=>document.getElementById(id);

const remotePlayers=new Map();
let networkPoseClock=0,networkSelfTarget=null,networkClockMinutes=null,networkWarmStart=false;
const multiplayer=createMultiplayerClient({
  onStatus:(message,connected)=>{
    const status=$('netStatus'),badge=$('networkBadge');
    if(status)status.textContent=message;
    if(badge){badge.textContent=connected?'ONLINE':'OFFLINE';badge.classList.toggle('online',!!connected);}
  },
  onSnapshot:(snapshot)=>{
    if(!snapshot){
      networkSelfTarget=null;networkClockMinutes=null;networkWarmStart=false;
      for(const v of vehicles){v.networkTarget=null;if(v.serverOwned){v.occupied=false;v.serverOwned=false;v.ai=null;v.speed=v.vx=v.vy=0;}}
      for(const p of peds)p.networkTarget=null;
      return;
    }
    networkClockMinutes=Number.isFinite(snapshot.clockMinutes)?snapshot.clockMinutes:null;
    if(snapshot.self){
      networkSelfTarget=snapshot.self;
      const previousVehicle=currentVehicle;
      const vehicleId=snapshot.self.vehicleId||null;
      if(vehicleId){
        const v=vehicles.find(item=>item.netId===vehicleId);
        if(v){
          if(previousVehicle&&previousVehicle!==v)previousVehicle.occupied=false;
          // Keep local camera orientation independent from server body heading.
          if(!previousVehicle||previousVehicle!==v){lookYaw=angleWrap(footLookYaw-(snapshot.self.a??v.a));lookIdle=0;}
          currentVehicle=v;v.occupied=true;
        }
      }else if(currentVehicle){
        // Preserve the driver's free-look direction when returning to foot view.
        player.a=angleWrap(snapshot.self.a??currentVehicle.a);
        footLookYaw=angleWrap(player.a+lookYaw);
        footLookTouched=false;
        currentVehicle.occupied=false;currentVehicle=null;lookYaw=0;lookIdle=9;
      }
      if(!networkWarmStart){
        player.x=snapshot.self.x;player.y=snapshot.self.y;player.a=snapshot.self.a;
        if(!footLookTouched)footLookYaw=player.a;
        {const pose=desiredCameraPose();camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;}networkWarmStart=true;
      }
    }
    if(Array.isArray(snapshot.vehicles)){
      for(const raw of snapshot.vehicles){
        const v=vehicles.find(item=>item.netId===raw.id);if(!v)continue;
        v.networkTarget=raw;v.occupied=!!raw.ownerSessionId;v.serverOwned=v.occupied;v.ai=raw.aiState?{...raw.aiState}:null;
      }
    }
    if(Array.isArray(snapshot.peds)){
      const byId=new Map(peds.map(p=>[p.netId,p]));
      for(const raw of snapshot.peds){const p=byId.get(raw.id);if(p){p.networkTarget=raw;p.ri=raw.ri??p.ri;p.s=raw.s??p.s;p.dir=raw.dir??p.dir;p.side=raw.side??p.side;p.off=raw.off??p.off;p.speed=raw.speed??p.speed;}}
    }
  },
  onPlayers:(players)=>{
    const seen=new Set();
    for(const raw of players){
      if(raw.sessionId===multiplayer.sessionId)continue;
      seen.add(raw.sessionId);
      let p=remotePlayers.get(raw.sessionId);
      if(!p){
        const hue=raw.color||'#55d7d6';
        p={sessionId:raw.sessionId,name:raw.name||'Driver',x:raw.x,y:raw.y,a:raw.a||0,tx:raw.x,ty:raw.y,ta:raw.a||0,
          mode:raw.mode||'foot',vehicleType:raw.vehicleType||'',vehicleId:raw.vehicleId||null,speed:raw.speed||0,alt:raw.alt||0,phase:0,panic:0,
          shirt:hue,pants:'#202c35',skin:'#c99a76',hair:'#29231f',shoe:'#24282b',sleeve:true,longHair:false,scale:1.02,build:1,ri:Math.abs(sharedHashSeed(raw.sessionId))%10000};
        remotePlayers.set(raw.sessionId,p);
      }
      p.name=raw.name||p.name;p.tx=raw.x;p.ty=raw.y;p.ta=raw.a||0;p.mode=raw.mode||'foot';
      p.vehicleType=raw.vehicleType||'';p.vehicleId=raw.vehicleId||null;p.speed=raw.speed||0;p.alt=raw.alt||0;
    }
    for(const id of remotePlayers.keys())if(!seen.has(id))remotePlayers.delete(id);
    const count=remotePlayers.size+1;
    if($('netStatus')&&multiplayer.connected)$('netStatus').textContent=`Connected · ${count} player${count===1?'':'s'} in city`;
  },
  onAction:(result)=>{if(result.message)toast(result.message);},
  onNotice:(message)=>{toast(message);},
  onEvent:(event)=>{
    if(event.event==='horn'){
      const t=currentVehicle||player,d=Math.hypot((event.x||0)-t.x,(event.y||0)-t.y);
      if(d<700)honk(clamp(1-d/700,.15,1)*.8);
    }
  }
});
function updateRemotePlayers(dt){
  const k=1-Math.exp(-dt*13);
  for(const p of remotePlayers.values()){
    p.x+=(p.tx-p.x)*k;p.y+=(p.ty-p.y)*k;p.a=angleWrap(p.a+angleWrap(p.ta-p.a)*k);
    p.phase+=dt*Math.max(2,Math.min(30,Math.abs(p.speed)))*.34;
  }
}
function updateNetworkTargets(dt){
  if(!multiplayer.connected)return;
  const k=1-Math.exp(-dt*17);
  if(networkSelfTarget){
    if(!currentVehicle){
      player.x+=(networkSelfTarget.x-player.x)*k;player.y+=(networkSelfTarget.y-player.y)*k;
      player.vx=networkSelfTarget.vx||0;player.vy=networkSelfTarget.vy||0;
      // Reconcile the server-owned body heading, never the local camera yaw.
      player.a=angleWrap(player.a+angleWrap(networkSelfTarget.a-player.a)*k);
    }
  }
  for(const v of vehicles){
    const t=v.networkTarget;if(!t)continue;
    v.x+=(t.x-v.x)*k;v.y+=(t.y-v.y)*k;v.a=angleWrap(v.a+angleWrap(t.a-v.a)*k);
    v.speed=t.speed||0;v.vx=t.vx||0;v.vy=t.vy||0;v.alt=t.alt||0;v.damage=t.damage||0;
    v.pitch=t.pitch||0;v.roll=t.roll||0;
    if(t.ownerSessionId)v.occupied=true;
  }
  for(const p of peds){
    const t=p.networkTarget;if(!t)continue;
    p.x+=(t.x-p.x)*k;p.y+=(t.y-p.y)*k;p.a=angleWrap(p.a+angleWrap(t.a-p.a)*k);
    p.phase=t.phase||0;p.panic=t.panic||0;
  }
  if(currentVehicle){player.x=currentVehicle.x;player.y=currentVehicle.y;player.vx=currentVehicle.vx;player.vy=currentVehicle.vy;}
}
function publishMultiplayerInput(dt){
  if(!multiplayer.connected)return;
  networkPoseClock+=dt;if(networkPoseClock<1/30)return;networkPoseClock=0;
  multiplayer.sendInput({
    forward:clamp((keys.KeyW?1:0)-(keys.KeyS?1:0)-touchAxis.y,-1,1),
    steer:clamp((keys.KeyD?1:0)-(keys.KeyA?1:0)+touchAxis.x,-1,1),
    heading:currentVehicle?currentVehicle.a:footLookYaw,
    run:!!keys.ShiftLeft,brake:!!keys.ShiftLeft,handbrake:!!keys.Space,
    climb:!!keys.Space,descend:!!keys.KeyX||!!keys.ControlLeft
  });
}

// ===========================================================================
// CONSTANTS & SMALL HELPERS
// ===========================================================================
const WORLD_TO_METERS=0.1;                 // 10 world units = 1 metre
const KMH_PER_WORLD_SPEED=WORLD_TO_METERS*3.6;
const WORLD={w:WORLD_BOUNDS.width,h:WORLD_BOUNDS.height};
const CITY_SCALE=CITY_LAYOUT_SCALE; // 2.2× linear scale; approximately 4.84× playable land area.
const CLOCK_START=14*60+32;                // in-game minutes
const CLOCK_RATE=0.75;                     // in-game minutes per real second (~32 min day)
const PROJECTION_NEAR=10;
const DRAW_FAR=8800;
const PLANE_CEILING=900;                   // 90 m

let cw=innerWidth,ch=innerHeight,dpr=Math.min(devicePixelRatio||1,2);
let last=0,paused=false,gameStarted=false,elapsed=0,clockOffset=0;
let toastTimer=0,cash=0,jobsDone=0,crashCount=0,stuntCount=0,frameNo=0;
const STUNT_G=185;   // gravity in world units/s² (arcade-floaty, ~1.9 g)
let keys=Object.create(null);
const touchAxis={x:0,y:0};

function rngFactory(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
let rand=rngFactory(20261130);             // world-generation stream; reseeded by buildWorld()
const rnd=Math.random;                     // runtime behaviour
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const smooth01=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const angleWrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const mix3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const rgbStr=c=>`rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const pick=(arr,r=rand)=>arr[Math.floor(r()*arr.length)];
function hash3(a,b,c){let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+Math.imul(c|0,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
function inRect(x,y,r,pad=0){return x>=r.x-pad&&x<=r.x+r.w+pad&&y>=r.y-pad&&y<=r.y+r.h+pad;}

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
// WORLD: SEEDED PROCEDURAL LAYOUT
// Everything below is derived from one seed string: coastline, hills, the
// downtown grid, airport, parks, plaza, industrial yard, districts and their
// names, the arterial road network, side streets, buildings, garages, ramps,
// traffic and pedestrians. Same seed → same city.
// ===========================================================================
const buildings=[],trees=[],vehicles=[],peds=[],lamps=[],roadPaths=[],roadPieces=[];
const parks=[],airport={x:550,y:560,w:1650,h:1000,name:'MERIDIAN AIRFIELD'},civic={x:0,y:0,w:0,h:0},yard={x:0,y:0,w:1250,h:950},dtBox={x:0,y:0,w:0,h:0};
const shore={base:5660,a1:118,f1:690,p1:.35,a2:54,f2:1770,p2:1.1},RUNWAYS=[];
let roadXs=[],roadYs=[],DISTRICTS=[],HILLS=[],WAVES=[],WORLD_SEED='',SEED_NUM=0,totalRoadLen=0;
function hashSeed(str){return sharedHashSeed(str);}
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
function buildRoadPieces(){
  for(const r of roadPaths){
    let idx=0;
    for(let i=0;i<r.pts.length-1;i++){
      const A=r.pts[i],B=r.pts[i+1],dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy);if(len<2)continue;
      const n=Math.max(1,Math.ceil(len/70)),tx=dx/len,ty=dy/len,nx=-ty,ny=tx;
      for(let j=0;j<n;j++){
        const a={x:A.x+dx*j/n,y:A.y+dy*j/n},b={x:A.x+dx*(j+1)/n,y:A.y+dy*(j+1)/n},mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
        const walk=[-1,1].map(s=>![a,b,{x:mx,y:my}].some(p=>onOtherRoad(p.x+nx*s*(r.half+11),p.y+ny*s*(r.half+11),r.index,12,tx,ty)));
        roadPieces.push({road:r,a,b,mx,my,s0:r.cum[i]+len*j/n,s1:r.cum[i]+len*(j+1)/n,walk,major:r.kind!=='local',mark:!onOtherRoad(mx,my,r.index,6,tx,ty),dash:idx%2===0,wear:idx%11===4&&r.width>88});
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
  return best;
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

// ===========================================================================
// VEHICLES, TRAFFIC, PEDESTRIANS
// ===========================================================================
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
  const v={netId:`veh-${vehicles.length}`,type,x,y,a,speed:0,vx:0,vy:0,steer:0,throttle:0,alt:0,occupied:false,color:color||TYPES[type].color,damage:0,ai:null,bumpCooldown:0,networkTarget:null};
  vehicles.push(v);return v;
}
function vehCircles(v){
  const s=TYPES[v.type];if(v.type==='plane')return[{x:v.x,y:v.y,r:30}];
  const r=s.width*.55,n=Math.max(1,Math.round(s.length/(s.width*1.1))),span=s.length/2-r,out=[];
  for(let i=0;i<n;i++){const t=n===1?0:-span+2*span*i/(n-1);out.push({x:v.x+Math.cos(v.a)*t,y:v.y+Math.sin(v.a)*t,r});}
  return out;
}
const player={x:3560,y:3400,a:-Math.PI/2,vx:0,vy:0};
// The local avatar is rendered only in third-person mode. Its transform follows
// the local predicted player state; multiplayer body heading remains server-owned.
const localAvatar={x:player.x,y:player.y,a:player.a,phase:0,panic:0,speed:0,ri:2718,
  shirt:'#397d88',pants:'#27333d',skin:'#c99a76',hair:'#29231f',shoe:'#24282b',
  sleeve:true,longHair:false,scale:1.02,build:1.02};
function updateLocalAvatar(dt){
  localAvatar.x=player.x;localAvatar.y=player.y;localAvatar.a=player.a;
  localAvatar.speed=Math.hypot(player.vx,player.vy);
  localAvatar.phase+=dt*localAvatar.speed*.42;
  localAvatar.panic=0;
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
  player.x=p.x-p.ty*(r.half+14);player.y=p.y+p.tx*(r.half+14);player.a=Math.atan2(p.ty,p.tx);player.vx=player.vy=0;
  const s2=clamp(sp.s+60,0,r.len),q=sampleRoad(r,s2);
  const car=addVehicle('sport',q.x-q.ty*(r.half-1),q.y+q.tx*(r.half-1),Math.atan2(q.ty,q.tx),'#e36a50');
  for(let i=vehicles.length-2;i>=0;i--)if(vehicles[i]!==car&&Math.hypot(vehicles[i].x-car.x,vehicles[i].y-car.y)<80)vehicles.splice(i,1);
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
    peds.push({netId:`ped-${peds.length}`,ri:r.index,s,dir:rand()<.5?1:-1,side,off,speed:11+rand()*9,panic:0,phase:rand()*6,x,y,a:0,networkTarget:null,
      shirt:pick(shirts),pants:pick(pants),skin:pick(skins),hair:pick(['#2a2018','#5b3b22','#c9a35a','#1b1b1b','#8a8a8a'])});
  }
}
let currentVehicle=null;

// ---- traffic AI -----------------------------------------------------------
function updateTraffic(dt){
  for(const v of vehicles){
    const ai=v.ai;if(!ai)continue;
    if(ai.stun>0){
      ai.stun-=dt;v.x+=v.vx*dt;v.y+=v.vy*dt;const f=Math.exp(-dt*3);v.vx*=f;v.vy*=f;
      if(ai.stun<=0){
        const ns=nearestRoadSample(v.x,v.y,220,ai.ri)||nearestRoadSample(v.x,v.y,320);
        if(ns){ai.ri=ns.ri;ai.s=ns.s;ai.speed=0;}else v.ai=null;
      }
      continue;
    }
    const sp=TYPES[v.type],hx=Math.cos(v.a),hy=Math.sin(v.a),look=55+ai.speed*.75;
    let gap=Infinity,byPlayer=false;
    const probe=(ox,oy,lat,len,isPlayer)=>{
      const dx=ox-v.x,dy=oy-v.y,f=dx*hx+dy*hy;if(f<=0||f>look+len)return;
      if(Math.abs(-dx*hy+dy*hx)>lat)return;const g=f-len;if(g<gap){gap=g;byPlayer=isPlayer;}
    };
    for(const o of vehicles){
      if(o===v||o.alt>20)continue;const dx=o.x-v.x,dy=o.y-v.y;if(dx*dx+dy*dy>(look+90)**2)continue;
      const os=TYPES[o.type];probe(o.x,o.y,(sp.width+os.width)*.45,(sp.length+os.length)*.5,o===currentVehicle);
    }
    if(!currentVehicle)probe(player.x,player.y,15,sp.length*.5+6,true);
    for(const p of peds){const dx=p.x-v.x,dy=p.y-v.y;if(dx*dx+dy*dy>(look+40)**2)continue;probe(p.x,p.y,sp.width*.5+5,sp.length*.5+5,false);}
    let target=ai.cruise;if(gap<look)target=ai.cruise*clamp((gap-10)/look,0,1);
    ai.speed+=target>ai.speed?Math.min(target-ai.speed,110*dt):Math.max(target-ai.speed,-420*dt);
    if(target<4&&ai.speed<6){
      ai.wait+=dt;
      if(byPlayer&&ai.wait>1.2&&ai.honk<=0){honkFrom(v);ai.honk=3+rnd()*2;}
      if(ai.wait>7){ai.dir*=-1;ai.wait=0;}
    }else ai.wait=Math.max(0,ai.wait-dt);
    ai.honk-=dt;ai.cool-=dt;
    let r=roadPaths[ai.ri];const prev=ai.s;ai.s+=ai.dir*ai.speed*dt;
    let switched=false;
    if(ai.cool<=0)for(const j of r.junctions){
      if(!((j.s-prev)*(j.s-ai.s)<=0&&j.s!==prev))continue;
      if(j.end||rnd()<.3){const nr=roadPaths[j.to];ai.ri=j.to;ai.s=j.ts;ai.dir=j.ts<25?1:(j.ts>nr.len-25?-1:(rnd()<.5?1:-1));ai.cool=1.2;switched=true;}
      break;
    }
    r=roadPaths[ai.ri];
    if(!switched&&(ai.s<0||ai.s>r.len)){ai.s=clamp(ai.s,0,r.len);ai.dir*=-1;}
    const p=sampleRoad(r,ai.s),latT=r.width*.2*ai.dir;
    ai.lat=switched?latT:ai.lat+(latT-ai.lat)*(1-Math.exp(-dt*2.2));
    const tx=p.x-p.ty*ai.lat,ty=p.y+p.tx*ai.lat,k=1-Math.exp(-dt*7),ox=v.x,oy=v.y;
    v.x+=(tx-v.x)*k;v.y+=(ty-v.y)*k;
    const idt=1/Math.max(dt,1e-4);v.vx=(v.x-ox)*idt;v.vy=(v.y-oy)*idt;
    const mv=Math.hypot(v.vx,v.vy),desired=mv>4?Math.atan2(v.vy,v.vx):Math.atan2(p.ty*ai.dir,p.tx*ai.dir);
    v.a=angleWrap(v.a+angleWrap(desired-v.a)*(1-Math.exp(-dt*(mv>4?10:3))));
    v.speed=ai.speed;
  }
}
function updatePeds(dt){
  const pv=currentVehicle,fast=pv&&pv.type!=='plane'&&Math.abs(pv.speed)>35;
  for(const p of peds){
    if(fast){const dx=p.x-pv.x,dy=p.y-pv.y;if(dx*dx+dy*dy<80*80)p.panic=3;}
    if(p.panic>0)p.panic-=dt;
    const sp=p.panic>0?52:p.speed;
    let r=roadPaths[p.ri];p.s+=p.dir*sp*dt;
    if(p.s<0||p.s>r.len){
      const endS=p.s<0?0:r.len,j=r.junctions.find(j=>j.end&&j.s===endS&&j.gap<40);
      if(j){const nr=roadPaths[j.to];p.ri=j.to;p.s=j.ts;p.dir=j.ts<20?1:(j.ts>nr.len-20?-1:(rnd()<.5?1:-1));}
      else{p.s=endS;p.dir*=-1;}
      r=roadPaths[p.ri];
    }
    const q=sampleRoad(r,p.s),offT=r.half+(p.panic>0?19:14);
    p.off+=(offT-p.off)*(1-Math.exp(-dt*3));
    p.x=q.x-q.ty*p.side*p.off;p.y=q.y+q.tx*p.side*p.off;p.a=Math.atan2(q.ty*p.dir,q.tx*p.dir);p.phase+=dt*sp*.42;
  }
}
function scarePeds(from,rad){for(const p of peds)if(Math.hypot(p.x-from.x,p.y-from.y)<rad)p.panic=2.5+rnd();}
function updateLooseVehicles(dt){
  for(const v of vehicles){
    if(v===currentVehicle||v.ai||v.towed||v.service)continue;
    if(Math.abs(v.vx)+Math.abs(v.vy)<.5){v.vx=v.vy=0;v.speed=0;continue;}
    const s=TYPES[v.type],nx=v.x+v.vx*dt,ny=v.y+v.vy*dt;
    if(hitBuilding(nx,ny,s.length*.42,s.width*.45)){v.vx*=-.2;v.vy*=-.2;}
    else{v.y=clamp(ny,20,WORLD.h-20);v.x=clamp(nx,20,riverShoreX(v.y)-42);}
    const f=Math.exp(-dt*2.6);v.vx*=f;v.vy*=f;
  }
}
function collidePair(a,o){
  let best=null;
  for(const ca of vehCircles(a))for(const cb of vehCircles(o)){
    const dx=cb.x-ca.x,dy=cb.y-ca.y,d=Math.hypot(dx,dy),ov=ca.r+cb.r-d;
    if(ov>0&&(!best||ov>best.ov))best={ov,nx:d>1e-3?dx/d:1,ny:d>1e-3?dy/d:0};
  }
  if(!best)return;
  const mA=TYPES[a.type].mass,mB=TYPES[o.type].mass,{nx,ny,ov}=best;
  a.x-=nx*ov*mB/(mA+mB);a.y-=ny*ov*mB/(mA+mB);o.x+=nx*ov*mA/(mA+mB);o.y+=ny*ov*mA/(mA+mB);
  const rel=(a.vx-o.vx)*nx+(a.vy-o.vy)*ny;
  if(rel<=0)return;
  const j=rel*1.35/(1/mA+1/mB);
  a.vx-=j/mA*nx;a.vy-=j/mA*ny;o.vx+=j/mB*nx;o.vy+=j/mB*ny;
  a.speed=a.vx*Math.cos(a.a)+a.vy*Math.sin(a.a);
  if(o.ai)o.ai.stun=2.2;
  if(rel>45){crash(rel,a);o.damage+=rel/1400;scarePeds(o,160);}
}
function resolveCollisions(){
  const pv=currentVehicle;
  if(pv){
    if(pv.type==='plane'&&pv.alt>20)return;
    for(const o of vehicles){if(o===pv||o.alt>20)continue;if(Math.abs(o.x-pv.x)>140||Math.abs(o.y-pv.y)>140)continue;if(Math.abs(vehBaseRaw(pv)-vehBaseRaw(o))>14||o.towed)continue;collidePair(pv,o);}
  }else{
    for(const o of vehicles){
      if(Math.abs(o.x-player.x)>90||Math.abs(o.y-player.y)>90)continue;
      for(const c of vehCircles(o)){const dx=player.x-c.x,dy=player.y-c.y,d=Math.hypot(dx,dy),m=c.r+7;if(d<m&&d>.001){player.x=c.x+dx/d*m;player.y=c.y+dy/d*m;}}
    }
  }
}
// ---- particles: smoke from damaged engines, dust from landings and crashes, tyre smoke
const particles=[];let smokeClock=0;
function puff(x,y,z,vx,vy,vz,life,size,grow,rgb,alpha){if(particles.length>260)particles.shift();particles.push({x,y,z,vx,vy,vz,life,age:0,size,grow,rgb,alpha});}
function dustBurst(x,y,z,n,power){for(let i=0;i<n;i++){const a=i/n*Math.PI*2+rnd(),s=20+rnd()*30*power;puff(x+Math.cos(a)*8,y+Math.sin(a)*8,z+2,Math.cos(a)*s,Math.sin(a)*s,8+rnd()*12,.9+rnd()*.6,4,10,[150,140,122],.45);}}
function updateParticles(dt){
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];p.age+=dt;if(p.age>=p.life){particles.splice(i,1);continue;}
    const d=Math.exp(-dt*1.8);p.vx*=d;p.vy*=d;p.vz=p.vz*d+5*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
  }
  smokeClock-=dt;if(smokeClock>0)return;smokeClock=.07;
  for(const v of vehicles){
    if(v.damage<.5||v.type==='plane'||Math.abs(v.x-camera.x)>900||Math.abs(v.y-camera.y)>900)continue;
    const s=TYPES[v.type],{f}=vehAxes(v),base=vehBaseRaw(v),dark=v.damage>=1?45:110;
    puff(v.x+f[0]*s.length*.36+(rnd()-.5)*6,v.y+f[1]*s.length*.36+(rnd()-.5)*6,base+12,v.vx*.3,v.vy*.3,14+rnd()*8,1.4+rnd(),3,12,[dark,dark,dark+6],.5);
  }
}
function drawParticles(c){
  const rx=-c.sin,ry=c.cos;
  for(const p of particles){
    const t=p.age/p.life,s=p.size+p.grow*t,a=p.alpha*(1-t)*(t<.12?t/.12:1);if(a<.015)continue;
    const pts=[];for(let k=0;k<8;k++){const ang=k/8*Math.PI*2,h=Math.cos(ang)*s,vz=Math.sin(ang)*s;pts.push({x:p.x+rx*h,y:p.y+ry*h,z:p.z+vz});}
    worldPolyT(pts,[p.rgb[0],p.rgb[1],p.rgb[2],a],1,null,0);
  }
}
function crash(power,v){
  {const{f}=vehAxes(v),s=TYPES[v.type];dustBurst(v.x+f[0]*s.length*.45,v.y+f[1]*s.length*.45,vehBaseRaw(v)+4,6,power/200);}
  shake=Math.min(1,Math.max(shake,power/260));v.damage+=power/1100;crashCount++;crashSound(power);
  if(v.bumpCooldown<=0){toast(v.damage>=1?'Your ride is wrecked — find another.':'Crash!');v.bumpCooldown=1;}
}

// ===========================================================================
// PLAYER
// ===========================================================================
function toast(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');toastTimer=2.6;}
function nearestVehicle(){
  let best=null,bd=60;
  for(const v of vehicles){
    if(v.alt>10||v.towed||v.service)continue;
    for(const c of vehCircles(v)){const d=Math.hypot(player.x-c.x,player.y-c.y)-c.r;if(d<bd){bd=d;best=v;}}
  }
  return best;
}
function enterExit(){
  if(riding){
    if(tow&&tow.truck.speed>20){toast('Wait for the truck to stop.');return;}
    const t=tow?tow.truck:null;riding=false;lookYaw=0;
    if(t){player.x=t.x+Math.cos(t.a+Math.PI/2)*30;player.y=t.y+Math.sin(t.a+Math.PI/2)*30;player.a=t.a;footLookYaw=player.a;footLookTouched=false;}
    toast('You hop out of the tow truck.');return;
  }
  if(!currentVehicle&&tow&&dist(player,tow.truck)<60){
    if(tow.phase==='enroute'){toast('Let the driver hook up your car first.');return;}
    if(tow.phase==='hook'||tow.phase==='towing'){riding=true;lookYaw=0;lookIdle=0;toast('You climb into the passenger seat.');return;}
  }
  if(currentVehicle){
    const v=currentVehicle;
    if(v.type==='plane'&&v.alt>12){toast('Land the aircraft before exiting.');return;}
    if(v.air){toast('Wait until you land.');return;}
    if(v.onRoof){toast("You can't get out up here — drive off the edge.");return;}
    if(Math.abs(v.speed)>38){toast('Slow down before getting out.');return;}
    const s=TYPES[v.type],out=s.width*.5+16;
    let spot=null;
    for(const side of [-1,1]){const x=v.x+Math.cos(v.a+Math.PI/2)*out*side,y=v.y+Math.sin(v.a+Math.PI/2)*out*side;if(!hitBuilding(x,y,10,9)&&x<riverShoreX(y)-34){spot={x,y};break;}}
    if(!spot)spot={x:v.x-Math.cos(v.a)*(s.length*.5+16),y:v.y-Math.sin(v.a)*(s.length*.5+16)};
    player.x=clamp(spot.x,30,WORLD.w-30);player.y=clamp(spot.y,30,WORLD.h-30);player.a=angleWrap(v.a+lookYaw);footLookYaw=player.a;footLookTouched=false;player.vx=player.vy=0;
    v.occupied=false;v.speed=0;v.throttle=0;currentVehicle=null;lookYaw=0;lastVehicle=v;toast(v.damage>=1?'Back on foot. Press C to call a tow.':'Back on foot.');return;
  }
  const v=nearestVehicle();
  if(!v){toast('No vehicle nearby.');return;}
  if(!v.ai&&Math.abs(v.speed)>25){toast('Wait for the vehicle to stop.');return;}
  const jacked=!!v.ai;
  if(jacked){v.ai=null;scarePeds(v,160);}
  currentVehicle=v;lastVehicle=v;v.occupied=true;v.steer=0;v.throttle=0;v.speed=0;v.vx=v.vy=0;
  lookYaw=angleWrap(footLookYaw-v.a);lookIdle=0;player.vx=player.vy=0;
  if(v.type==='plane')toast('Aircraft ready. Build speed down the runway, then hold SPACE to climb.');
  else toast(jacked?`You jacked a ${TYPES[v.type].label}. The driver runs off.`:`You got into a ${TYPES[v.type].label}.`);
}
function updatePlayer(dt){
  if(riding&&tow){player.x=tow.truck.x;player.y=tow.truck.y;player.vx=player.vy=0;return;}
  const forward=clamp((keys.KeyW?1:0)-(keys.KeyS?1:0)-touchAxis.y,-1,1);
  const steerInput=clamp((keys.KeyD?1:0)-(keys.KeyA?1:0)+touchAxis.x,-1,1);
  const ease=(value,target,response)=>value+(target-value)*(1-Math.exp(-dt*response));
  if(currentVehicle){
    const v=currentVehicle,s=TYPES[v.type];
    if(v.z===undefined)initVehicleZ(v);
    const cond=clamp(1-v.damage,0,1),maxSp=s.max*(.45+.55*cond);
    v.throttle=ease(v.throttle,forward,forward===0?14:5.5);
    v.steer=ease(v.steer,steerInput,8.5);
    if(v.type==='plane'){
      if(v.throttle>.015)v.speed=clamp(v.speed+s.acc*v.throttle*dt,-45,s.max);
      else if(v.throttle<-.015)v.speed=clamp(v.speed+260*v.throttle*dt,-45,s.max);
      else v.speed*=Math.exp(-dt*.13);
      if(keys.ShiftLeft)v.speed*=Math.exp(-dt*1.6);
      const steerFactor=.2+Math.min(1,Math.abs(v.speed)/210)*.8;
      v.a=angleWrap(v.a+v.steer*s.turn*steerFactor*dt*(v.speed<0?-1:1));
      if(keys.Space&&v.speed>110)v.alt=clamp(v.alt+72*dt,0,PLANE_CEILING);
      if(keys.KeyX||keys.ControlLeft)v.alt=clamp(v.alt-78*dt,0,PLANE_CEILING);
      else if(v.alt>0&&!keys.Space)v.alt=clamp(v.alt-7*dt,0,PLANE_CEILING);
      if(v.alt>0&&v.speed<90)v.alt=Math.max(0,v.alt-30*dt);
      const climb=keys.Space&&v.speed>110?.16:((keys.KeyX||keys.ControlLeft)&&v.alt>0?-.13:0);
      v.pitch=ease(v.pitch||0,v.alt>2?climb:0,3);
      v.roll=ease(v.roll||0,v.alt>4?v.steer*.42*Math.min(1,Math.abs(v.speed)/250):0,3);
    }else if(!v.air){
      if(v.damage>=1){v.throttle=0;deadToast-=dt;if(deadToast<=0&&forward!==0){toast("The engine's dead — press C to call a tow.");deadToast=4;}}
      if(v.throttle>.015)v.speed=clamp(v.speed+s.acc*v.throttle*dt*(.6+.4*cond),-70,maxSp);
      else if(v.throttle<-.015)v.speed=clamp(v.speed+s.acc*1.22*v.throttle*dt,-95,maxSp);
      else v.speed*=Math.exp(-dt*.42);
      if(v.speed>maxSp)v.speed=ease(v.speed,maxSp,2);
      if(keys.ShiftLeft)v.speed*=Math.exp(-dt*2.8);
      if(keys.Space)v.speed*=Math.exp(-dt*7);
      if((keys.Space||keys.ShiftLeft)&&Math.abs(v.speed)>110&&rnd()<.5){const{f,r}=vehAxes(v),b=vehBaseRaw(v);for(const sd of[-1,1])puff(v.x-f[0]*s.length*.32+r[0]*sd*s.width*.45,v.y-f[1]*s.length*.32+r[1]*sd*s.width*.45,b+2,-v.vx*.05,-v.vy*.05,6,.8,3,9,[220,220,214],.35);}
      v.speed-=STUNT_G*Math.sin(v.pitch||0)*dt*.6;           // hills slow you down / speed you up
      const steerFactor=.16+Math.min(1,Math.abs(v.speed)/220)*.78;
      v.a=angleWrap(v.a+v.steer*s.turn*steerFactor*dt*(v.speed<0?-1:1));
    }else v.speed*=Math.exp(-dt*.05);                        // airborne: no grip, just momentum
    if(!v.air){
      const traction=v.type==='plane'?7.5:(v.type==='bus'||v.type==='truck'?4.1:(keys.Space?2.2:6.2)),blend=1-Math.exp(-dt*traction);
      v.vx+=(Math.cos(v.a)*v.speed-v.vx)*blend;v.vy+=(Math.sin(v.a)*v.speed-v.vy)*blend;
    }
    const nx=v.x+v.vx*dt,ny=v.y+v.vy*dt;
    let blocked=false;
    if(v.type==='plane'){const b=hitBuilding(nx,ny,32,25);blocked=!!b&&groundZ(nx,ny)+v.alt<b.top+6;}
    else{
      const b=hitBuilding(nx,ny,s.length*.42,s.width*.45);
      blocked=!!b&&v.z<b.top-2;                                // below the roofline: it's a wall
      if(!blocked&&playerGround(nx,ny,v.z).g-v.z>7)blocked=true; // side or back of a ramp
    }
    if(blocked){
      const impact=Math.hypot(v.vx,v.vy);
      v.speed*=-.16;v.vx*=.08;v.vy*=.08;
      if(impact>90)crash(impact*.75,v);
      else if(v.bumpCooldown<=0){toast(v.type==='plane'?'Careful — the aircraft needs room.':'Blocked. Find another way.');v.bumpCooldown=.8;}
    }else{
      v.y=clamp(ny,20,WORLD.h-20);v.x=clamp(nx,20,v.alt>35?WORLD.w-20:riverShoreX(v.y)-42);
    }
    if(v.type!=='plane')verticalPhysics(v,dt);
    v.bumpCooldown-=dt;
    player.x=v.x;player.y=v.y;
  }else{
    const strafe=steerInput;
    // Walking direction is camera-relative. The server may reconcile player.a,
    // but it must not overwrite footLookYaw (the locally-owned view direction).
    const moveHeading=footLookYaw;
    if(!multiplayer.connected)player.a=moveHeading;
    let mx=Math.cos(moveHeading)*forward-Math.sin(moveHeading)*strafe,my=Math.sin(moveHeading)*forward+Math.cos(moveHeading)*strafe;
    const mag=Math.hypot(mx,my);if(mag>1){mx/=mag;my/=mag;}
    const maxSpeed=keys.ShiftLeft?46:23,moving=mag>0,blend=1-Math.exp(-dt*(moving?9.5:12.5));
    player.vx+=(mx*maxSpeed-player.vx)*blend;player.vy+=(my*maxSpeed-player.vy)*blend;
    const nx=player.x+player.vx*dt,ny=player.y+player.vy*dt;
    if(!hitBuilding(nx,player.y,10,9)&&groundZ(nx,player.y)-groundZ(player.x,player.y)<7)player.x=clamp(nx,18,riverShoreX(player.y)-34);else player.vx=0;
    if(!hitBuilding(player.x,ny,10,9)&&groundZ(player.x,ny)-groundZ(player.x,player.y)<7)player.y=clamp(ny,18,WORLD.h-18);else player.vy=0;
    if(moving)footBobTime+=dt*(keys.ShiftLeft?12.5:9.2);
  }
}

// ---- vertical physics & attitude -------------------------------------------
function initVehicleZ(v){v.z=physGround(v.x,v.y);v.vz=0;v.surf=surfaceOffset(v.x,v.y);v.pitch=v.pitch||0;v.roll=v.roll||0;v.air=false;v.airT=0;}
// Ballistic integration: while grounded the car rides the surface; it takes off when the
// ground falls away faster than gravity can follow (ramp lips, crests, roof edges).
function verticalPhysics(v,dt){
  const G=playerGround(v.x,v.y,v.z);
  v.onRoof=!!G.roof;v.surf+=(G.surf-v.surf)*(1-Math.exp(-dt*14));
  if(!v.air){
    const zb=v.z+v.vz*dt-.5*STUNT_G*dt*dt;
    if(zb>G.g+.6&&Math.abs(v.speed)>60){v.air=true;v.z=zb;v.vz-=STUNT_G*dt;v.airT=0;v.airX=v.x;v.airY=v.y;v.airMax=0;}
    else{v.vz=clamp((G.g-v.z)/dt,-400,400);v.z=G.g;}
    return;
  }
  v.vz-=STUNT_G*dt;v.z+=v.vz*dt;v.airT+=dt;v.airMax=Math.max(v.airMax,v.z-G.g);
  const hs=Math.hypot(v.vx,v.vy)||1,air=((keys.KeyW?1:0)-(keys.KeyS?1:0))*.2;
  v.pitch+=(clamp(Math.atan2(v.vz,hs)*.85+air,-.75,.75)-v.pitch)*(1-Math.exp(-dt*2.2));
  v.roll*=Math.exp(-dt*1.5);
  if(v.z<=G.g)land(v,G,-v.vz);
}
function land(v,G,impact){
  v.air=false;v.z=G.g;v.vz=0;
  if(impact>175)crash(impact*.45,v);
  else if(impact>70){shake=Math.max(shake,impact/420);thud(impact);}
  if(impact>60)dustBurst(v.x,v.y,G.g+G.surf,10,impact/150);
  if(v.airT>.85&&v.damage<1&&!multiplayer.connected){
    const d=Math.round(Math.hypot(v.x-v.airX,v.y-v.airY)*WORLD_TO_METERS),h=Math.round(v.airMax*WORLD_TO_METERS);
    const bonus=Math.round((v.airT*60+d*3+h*8)/10)*10;cash+=bonus;stuntCount++;
    toast(`STUNT JUMP!  ${v.airT.toFixed(1)}s · ${d} m · ${h} m high  +$${bonus}`);chime(true);
  }
}
// Pitch/roll follow the ground under the wheels (springy, so bumps read as suspension).
function updateAttitudes(dt){
  frameNo++;
  const k=1-Math.exp(-dt*9),ks=1-Math.exp(-dt*14);
  for(const v of vehicles){
    if(v.type==='plane'||v.towed)continue;
    const isP=v===currentVehicle;
    if(!isP&&(Math.abs(v.x-camera.x)>1500||Math.abs(v.y-camera.y)>1500))continue;
    if(v.z===undefined)initVehicleZ(v);
    if(!isP){v.z=physGround(v.x,v.y);v.surf+=(surfaceOffset(v.x,v.y)-v.surf)*ks;}
    v.attT=frameNo;
    if(v.air)continue;
    const s=TYPES[v.type],lf=s.length*.36,lw=s.width*.45,ca=Math.cos(v.a),sa=Math.sin(v.a);
    const gs=isP?(x,y)=>{const G=playerGround(x,y,v.z);return G.g+G.surf;}:groundZ;
    const zF=gs(v.x+ca*lf,v.y+sa*lf),zB=gs(v.x-ca*lf,v.y-sa*lf),zR=gs(v.x-sa*lw,v.y+ca*lw),zL=gs(v.x+sa*lw,v.y-ca*lw);
    v.pitch+=(clamp(Math.atan2(zF-zB,2*lf),-.6,.6)-v.pitch)*k;
    v.roll+=(clamp(Math.atan2(zR-zL,2*lw),-.5,.5)-v.roll)*k;
  }
}

// ===========================================================================
// ROAD ROUTING — Dijkstra over the junction graph (stops = road ends + junctions)
// ===========================================================================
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
  for(;;){
    let u=-1,bd=Infinity;for(let i=0;i<N+2;i++)if(!done[i]&&D[i]<bd){bd=D[i];u=i;}
    if(u<0||u===GOAL)break;done[u]=1;
    for(const[w,c]of u===START?startAdj:nodes[u].adj)if(D[u]+c<D[w]){D[w]=D[u]+c;prev[w]=u;}
    if(u<N&&goalOf.has(u)&&D[u]+goalOf.get(u)<D[GOAL]){D[GOAL]=D[u]+goalOf.get(u);prev[GOAL]=u;}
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
// MECHANICS & TOW SERVICE
// ===========================================================================
let tow=null,riding=false,lastVehicle=null,repairT=0,towCount=0,deadToast=0;
const viewVeh=()=>currentVehicle||(riding&&tow?tow.truck:null);
const repairCost=v=>Math.max(40,Math.round(v.damage*260/10)*10);
function repairAt(m,v){
  const cost=repairCost(v),paid=Math.min(cash,cost);cash-=paid;v.damage=0;
  return paid<cost?`${m.name} fixed it for the $${paid} you had.`:`${m.name} fixed your ${TYPES[v.type].label} — $${paid}.`;
}
function mechanicFor(v){return MECHANICS.find(m=>inRect(v.x,v.y,m.pad,4));}
function updateMechanics(dt){
  const v=currentVehicle;
  const m=v&&v.type!=='plane'&&!v.towed?mechanicFor(v):null;
  if(!m||v.damage<.02||Math.abs(v.speed)>25){repairT=0;return;}
  repairT+=dt;
  if(repairT>1.8){toast(repairAt(m,v));chime(true);repairT=0;}
}
function callTow(){
  if(tow){cancelTow('Tow cancelled.');return;}
  const v=currentVehicle||(lastVehicle&&dist(player,lastVehicle)<150?lastVehicle:null);
  if(!v||v.type==='plane'){toast('Stand by — or sit in — the car you want towed, then press C.');return;}
  if(v.air){toast('Land first!');return;}
  if(v.damage<.05){toast("Your car's fine — no tow needed.");return;}
  const near=nearestRoadSample(v.x,v.y,900);
  if(!near||!MECHANICS.length){toast('No tow truck can reach you here.');return;}
  let spawn=null;
  for(let i=0;i<120&&!spawn;i++){
    const{r,s}=randomRoadPoint(rnd),p=sampleRoad(r,s),d=Math.hypot(p.x-v.x,p.y-v.y);
    if(d<700||d>1400||inRect(p.x,p.y,airport,40))continue;
    const route=findRoute(r.index,s,near.ri,near.s);if(route&&route.cost<3500)spawn={r,s,p,route};
  }
  if(!spawn){toast('All tow trucks are busy — try again in a moment.');return;}
  const{r,s,p,route}=spawn,dir=Math.sign(route.segs[0].s1-route.segs[0].s0)||1,lat=r.width*.2*dir;
  const truck=addVehicle('tow',p.x-p.ty*lat,p.y+p.tx*lat,Math.atan2(p.ty*dir,p.tx*dir));
  truck.service=true;
  tow={truck,car:v,phase:'enroute',route:route.segs,k:0,ri:r.index,s,lat,speed:0,t:0,stuck:0,reqX:v.x,reqY:v.y,mech:null};
  toast(`Meridian Recovery is on the way — about ${Math.round(route.cost*WORLD_TO_METERS)} m out.`);chime(true);
}
function cancelTow(msg){
  if(!tow)return;
  const{truck,car}=tow;
  if(car.towed){car.towed=false;car.z=undefined;}
  truck.service=false;giveTruckToTraffic(truck);
  if(riding){riding=false;player.x=truck.x-Math.sin(truck.a)*24;player.y=truck.y+Math.cos(truck.a)*24;}
  tow=null;if(msg)toast(msg);
}
function giveTruckToTraffic(truck){
  const ns=nearestRoadSample(truck.x,truck.y,300);if(!ns)return;
  truck.ai={ri:ns.ri,s:ns.s,dir:rnd()<.5?1:-1,lat:0,speed:0,cruise:TYPES.tow.cruise,wait:0,stun:0,cool:1,honk:0};
}
function hookPose(truck,car){
  const back=TYPES.tow.length/2+TYPES[car.type].length/2+2;
  return{x:truck.x-Math.cos(truck.a)*back,y:truck.y-Math.sin(truck.a)*back,a:truck.a};
}
// Follows tow.route segment by segment, braking for anything in the lane. Returns true on arrival.
function towDrive(dt){
  const v=tow.truck,segs=tow.route;
  if(tow.k>=segs.length){tow.speed=Math.max(0,tow.speed-300*dt);return tow.speed<1;}
  const seg=segs[tow.k];if(tow.ri!==seg.ri){tow.ri=seg.ri;tow.s=seg.s0;}
  const r=roadPaths[tow.ri],dir=Math.sign(seg.s1-tow.s)||1;
  let remain=Math.abs(seg.s1-tow.s);for(let i=tow.k+1;i<segs.length;i++)remain+=Math.abs(segs[i].s1-segs[i].s0);
  let target=Math.min(TYPES.tow.cruise,(remain+8)*1.3);
  const hx=Math.cos(v.a),hy=Math.sin(v.a),look=50+tow.speed*.7,sp=TYPES.tow;
  let gap=Infinity;
  const probe=(ox,oy,lat,len)=>{const dx=ox-v.x,dy=oy-v.y,f=dx*hx+dy*hy;if(f<=0||f>look+len)return;if(Math.abs(-dx*hy+dy*hx)>lat)return;gap=Math.min(gap,f-len);};
  if(tow.stuck<6){
    for(const o of vehicles){if(o===v||o===tow.car||o.alt>20)continue;if(Math.abs(o.x-v.x)>look+90||Math.abs(o.y-v.y)>look+90)continue;const os=TYPES[o.type];probe(o.x,o.y,(sp.width+os.width)*.45,(sp.length+os.length)*.5);}
    if(!currentVehicle&&!riding)probe(player.x,player.y,15,sp.length*.5+6);
    for(const p of peds)if(Math.abs(p.x-v.x)<look+40&&Math.abs(p.y-v.y)<look+40)probe(p.x,p.y,sp.width*.5+5,sp.length*.5+5);
  }
  if(gap<look)target=Math.min(target,TYPES.tow.cruise*clamp((gap-10)/look,0,1));
  tow.stuck=target<3?tow.stuck+dt:Math.max(0,tow.stuck-dt*2);if(tow.stuck>9)tow.stuck=0;
  tow.speed+=target>tow.speed?Math.min(target-tow.speed,110*dt):Math.max(target-tow.speed,-420*dt);
  const step=Math.min(Math.abs(seg.s1-tow.s),tow.speed*dt);tow.s+=dir*step;
  if(Math.abs(seg.s1-tow.s)<.5){tow.k++;if(tow.k<segs.length){tow.ri=segs[tow.k].ri;tow.s=segs[tow.k].s0;}}
  const rr=roadPaths[tow.ri],p=sampleRoad(rr,tow.s),d2=tow.k<segs.length?Math.sign(segs[tow.k].s1-tow.s)||dir:dir;
  tow.lat+=(rr.width*.2*d2-tow.lat)*(1-Math.exp(-dt*2.2));
  const tx=p.x-p.ty*tow.lat,ty=p.y+p.tx*tow.lat,k=1-Math.exp(-dt*6),ox=v.x,oy=v.y;
  v.x+=(tx-v.x)*k;v.y+=(ty-v.y)*k;
  const idt=1/Math.max(dt,1e-4);v.vx=(v.x-ox)*idt;v.vy=(v.y-oy)*idt;v.speed=tow.speed;
  const mv=Math.hypot(v.vx,v.vy);if(mv>4)v.a=angleWrap(v.a+angleWrap(Math.atan2(v.vy,v.vx)-v.a)*(1-Math.exp(-dt*10)));
  return false;
}
function poseTowedCar(lift){
  const{truck,car}=tow,h=hookPose(truck,car),L=TYPES[car.type].length;
  car.x=h.x;car.y=h.y;car.a=h.a;car.pitch=.14*lift;car.roll=0;
  car.z=physGround(car.x,car.y)+L*.5*Math.sin(car.pitch);car.surf=surfaceOffset(car.x,car.y);
  car.vx=truck.vx;car.vy=truck.vy;car.speed=0;car.attT=frameNo;
}
function updateTow(dt){
  if(!tow)return;
  const{truck,car}=tow;tow.t+=dt;
  if(currentVehicle===truck){cancelTow('You took the tow truck — service cancelled.');return;}
  if(tow.phase==='enroute'){
    if(Math.hypot(car.x-tow.reqX,car.y-tow.reqY)>220){cancelTow('You drove off — tow cancelled.');return;}
    if(towDrive(dt)){
      tow.phase='hook';tow.t=0;tow.from={x:car.x,y:car.y,a:car.a};
      if(currentVehicle===car){
        currentVehicle=null;car.occupied=false;lookYaw=0;
        player.x=car.x+Math.cos(car.a+Math.PI/2)*(TYPES[car.type].width*.5+16);player.y=car.y+Math.sin(car.a+Math.PI/2)*(TYPES[car.type].width*.5+16);player.a=car.a;
      }
      toast('The driver is hooking up your car. Press E by the cab to ride along.');
    }
  }else if(tow.phase==='hook'){
    const T=clamp(tow.t/2.6,0,1),e=T*T*(3-2*T),h=hookPose(truck,car);
    car.towed=true;car.x=tow.from.x+(h.x-tow.from.x)*e;car.y=tow.from.y+(h.y-tow.from.y)*e;car.a=tow.from.a+angleWrap(h.a-tow.from.a)*e;
    car.pitch=.14*e;car.roll=0;car.z=physGround(car.x,car.y)+TYPES[car.type].length*.5*Math.sin(car.pitch);car.surf=surfaceOffset(car.x,car.y);car.attT=frameNo;car.vx=car.vy=0;
    if(T>=1){
      const ns=nearestRoadSample(truck.x,truck.y,300);let best=null;
      for(const m of MECHANICS){const r=findRoute(tow.ri,tow.s,m.ri,m.s);if(r&&(!best||r.cost<best.r.cost))best={m,r};}
      if(!best){cancelTow('The driver could not find a route — sorry!');return;}
      tow.mech=best.m;tow.route=best.r.segs;tow.k=0;tow.phase='towing';tow.speed=0;
      toast(`Towing to ${best.m.name}.`);
    }
  }else if(tow.phase==='towing'){
    const arrived=towDrive(dt);poseTowedCar(1);
    if(arrived){tow.phase='drop';tow.t=0;tow.from={x:car.x,y:car.y,a:car.a};}
  }else if(tow.phase==='drop'){
    const m=tow.mech,T=clamp(tow.t/2.4,0,1),e=T*T*(3-2*T);
    car.x=tow.from.x+(m.cx-tow.from.x)*e;car.y=tow.from.y+(m.cy-tow.from.y)*e;car.a=tow.from.a+angleWrap(m.heading-tow.from.a)*e;
    car.pitch=.14*(1-e);car.z=physGround(car.x,car.y)+TYPES[car.type].length*.5*Math.sin(car.pitch);car.surf=surfaceOffset(car.x,car.y);car.attT=frameNo;
    if(T>=1){
      car.towed=false;car.z=undefined;car.vx=car.vy=0;towCount++;
      if(riding){riding=false;player.x=m.cx-Math.cos(m.heading)*48+Math.sin(m.heading)*30;player.y=m.cy-Math.sin(m.heading)*48-Math.cos(m.heading)*30;player.a=Math.atan2(m.cy-player.y,m.cx-player.x);footLookYaw=player.a;footLookTouched=false;player.vx=player.vy=0;lookYaw=0;}
      toast(repairAt(m,car)+' It is waiting on the pad.');chime(true);
      truck.service=false;giveTruckToTraffic(truck);tow=null;
    }
  }
}
function towStatusHTML(){
  if(!tow){
    const v=currentVehicle,m=v&&v.type!=='plane'?mechanicFor(v):null;
    if(m&&v.damage>=.02)return `<b>MECHANIC</b>&nbsp;&nbsp; ${m.name} · hold still to repair · $${repairCost(v)}`;
    if(m)return `<b>MECHANIC</b>&nbsp;&nbsp; ${m.name} · your car is in good shape`;
    return null;
  }
  const t=viewVeh()||player,m=d=>Math.round(d*WORLD_TO_METERS);
  if(tow.phase==='enroute')return `<b>TOW</b>&nbsp;&nbsp; Meridian Recovery en route · ${m(dist(tow.truck,tow.car))} m · C to cancel`;
  if(tow.phase==='hook')return `<b>TOW</b>&nbsp;&nbsp; Hooking up your car… ${riding?'':'· E by the cab to ride along'}`;
  if(tow.phase==='towing')return `<b>TOW</b>&nbsp;&nbsp; Towing to ${tow.mech.name} · ${m(dist(tow.truck,{x:tow.mech.cx,y:tow.mech.cy}))} m${riding?' · riding along':' · E by the cab to ride along'}`;
  return `<b>TOW</b>&nbsp;&nbsp; Unloading at ${tow.mech.name}…`;
}

// ===========================================================================
// COURIER JOBS
// ===========================================================================
const job={state:'idle',timer:4,target:null,time:0,reward:0,district:''};
function startJob(){
  const t=currentVehicle||player;
  for(let i=0;i<80;i++){
    const{r,s}=randomRoadPoint(rnd),p=sampleRoad(r,s),off=r.half-8,x=p.x-p.ty*off,y=p.y+p.tx*off,d=Math.hypot(x-t.x,y-t.y);
    if(d<1100||d>3300||inRect(x,y,airport,40)||x>riverShoreX(y)-60)continue;
    Object.assign(job,{state:'active',target:{x,y},district:districtAt(x,y),time:Math.round(d/105+24),reward:Math.round((120+d*.12)/10)*10});
    toast(`Courier job: get the package to ${job.district} — $${job.reward}`);chime(true);return;
  }
  job.timer=2;
}
function updateJob(dt){
  const roadVeh=currentVehicle&&currentVehicle.type!=='plane';
  if(job.state==='idle'){if(roadVeh){job.timer-=dt;if(job.timer<=0)startJob();}else job.timer=Math.max(job.timer,2.5);return;}
  job.time-=dt;
  const t=currentVehicle||player,d=dist(t,job.target);
  if(d<75&&(!currentVehicle||Math.abs(currentVehicle.speed)<110)){
    const bonus=Math.max(0,Math.round(job.time*4));cash+=job.reward+bonus;jobsDone++;
    toast(`Delivered! +$${job.reward}${bonus?` · $${bonus} time bonus`:''}`);chime(true);
    Object.assign(job,{state:'idle',timer:5,target:null});
  }else if(job.time<=0){
    toast('Out of time — the client found another courier.');chime(false);
    Object.assign(job,{state:'idle',timer:6,target:null});
  }
}
function objectiveHTML(){
  if(multiplayer.connected)return '<b>SHARED CITY</b>&nbsp;&nbsp; Python simulation · players, traffic, vehicles and pedestrians are synchronized.';
  const ts=towStatusHTML();if(ts)return ts;
  if(job.state==='active'){
    const t=currentVehicle||player,m=Math.round(dist(t,job.target)*WORLD_TO_METERS),sec=Math.max(0,Math.ceil(job.time));
    const tt=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;
    return `<b>DELIVERY</b>&nbsp;&nbsp; ${job.district} · ${m} m · <span class="${sec<15?'warn':''}">${tt}</span> · $${job.reward}`;
  }
  if(currentVehicle&&currentVehicle.type==='plane')return '<b>FLIGHT</b>&nbsp;&nbsp; Courier dispatch is ground-only. Enjoy the view.';
  if(currentVehicle)return '<b>COURIER</b>&nbsp;&nbsp; Waiting for dispatch…';
  return '<b>FREE ROAM</b>&nbsp;&nbsp; Find a ride — couriers wanted.';
}

// ===========================================================================
// TIME OF DAY
// ===========================================================================
const clockMinutes=()=>networkClockMinutes!==null?networkClockMinutes:((CLOCK_START+clockOffset+elapsed*CLOCK_RATE)%1440+1440)%1440;
function clockString(){const m=Math.floor(clockMinutes());return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
function environment(){
  const sun=-Math.cos(clockMinutes()/1440*Math.PI*2);
  const day=smooth01((sun+.1)/.45),dusk=clamp(1-Math.abs(sun+.03)/.28,0,1);
  const top=mix3([8,14,30],[98,154,188],day);
  let hor=mix3([28,38,60],[200,212,200],day);hor=mix3(hor,[234,150,98],dusk*.55);
  const L=.24+.76*day,m=clockMinutes(),el=Math.asin(clamp(sun,-1,1))*.72,az=(m-360)/720*Math.PI;
  const sunDir=[Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)];
  return{day,night:1-day,dusk,top,hor,sunDir,fog:hor,fogStart:760,fogEnd:8200+2200*day,
    light:[clamp(L+dusk*.1,0,1),clamp(L+dusk*.02,0,1),clamp(L-dusk*.05,0,1)],ground:mix3([20,28,27],[80,99,79],day)};
}
const stars=[];for(let i=0;i<160;i++)stars.push({az:rand()*Math.PI*2,el:.04+rand()*1.1,s:rand()<.15?2:1,tw:rand()*6});

// ===========================================================================
// SOFTWARE RENDERER — per-pixel Z-buffer, perspective-correct mip-mapped
// procedural textures, sun/moon shading, distance fog and an emissive buffer.
// ===========================================================================
let viewPitch=.06,lookYaw=0,lookIdle=9,footLookYaw=player.a,footLookTouched=false,fovScale=1,shake=0,footBobTime=0,cameraMode='third';
let activeCamera=null,frameFocal=1,frameHorizon=0,frustumK=1,emitLevel=0,env=environment();
let depthCanvas=null,depthCtx=null,depthImage=null,depthPixels=null,depthValues=null,emitBuf=null,depthW=0,depthH=0,depthScale=.8;
let pixWorld=1,texNightEmit=0,highQuality=true,curLodK=1,SL=[0,0,1],AMB=.6,DIF=.45,deferredTrans=[];
const camera={x:player.x,y:player.y,z:groundZ(player.x,player.y)+40};
const TEX_BIAS=1048576,WARM=[255,214,150];
const shadeN=(nx,ny,nz)=>{const d=nx*SL[0]+ny*SL[1]+nz*SL[2];return AMB+DIF*(d>0?d:0);};
const gtex=t=>highQuality?t:null;   // ground textures can be switched off with G

// ---- procedural textures ----------------------------------------------------
// Each texture is a 64×64 tile of RGB multipliers (≈1.0 on average) applied on
// top of the polygon's colour, so existing palettes, shading and night lighting
// keep working. Optional cutout alpha (foliage) and emission (lit windows).
const TEX=64,trng=rngFactory(777);
function tileNoise(freq){
  const g=new Float32Array(freq*freq);for(let i=0;i<g.length;i++)g[i]=trng();
  const v=(i,j)=>g[(((j%freq)+freq)%freq)*freq+(((i%freq)+freq)%freq)];
  return(x,y)=>{const fx=x/TEX*freq,fy=y/TEX*freq,x0=Math.floor(fx),y0=Math.floor(fy),tx=fx-x0,ty=fy-y0,sx=tx*tx*(3-2*tx),sy=ty*ty*(3-2*ty);
    return(v(x0,y0)*(1-sx)+v(x0+1,y0)*sx)*(1-sy)+(v(x0,y0+1)*(1-sx)+v(x0+1,y0+1)*sx)*sy;};
}
function fbm(freqs){const ns=freqs.map(tileNoise);return(x,y)=>{let s=0,w=0,a=1;for(const n of ns){s+=n(x,y)*a;w+=a;a*=.55;}return s/w;};}
function makeTexture(fn,{cutout=false,emit=false}={}){
  const c=new Float32Array(TEX*TEX*3),a=cutout?new Float32Array(TEX*TEX):null,e=emit?new Float32Array(TEX*TEX):null;
  for(let y=0;y<TEX;y++)for(let x=0;x<TEX;x++){const o=fn(x,y),i=y*TEX+x;c[i*3]=o[0];c[i*3+1]=o[1];c[i*3+2]=o[2];if(a)a[i]=o[3]??1;if(e)e[i]=o[4]??0;}
  const mips=[];let size=TEX,cc=c,aa=a,ee=e;
  for(;;){
    mips.push({size,mask:size-1,c:cc,a:aa?Uint8Array.from(aa,v=>v>=.5?1:0):null,e:ee?Uint8Array.from(ee,v=>Math.round(clamp(v,0,1)*255)):null});
    if(size===1)break;
    const ns=size>>1,nc=new Float32Array(ns*ns*3),na=aa?new Float32Array(ns*ns):null,ne=ee?new Float32Array(ns*ns):null;
    for(let y=0;y<ns;y++)for(let x=0;x<ns;x++){
      const o=y*ns+x,q0=2*y*size+2*x,q=[q0,q0+1,q0+size,q0+size+1];
      for(let k=0;k<3;k++)nc[o*3+k]=(cc[q[0]*3+k]+cc[q[1]*3+k]+cc[q[2]*3+k]+cc[q[3]*3+k])/4;
      if(na)na[o]=(aa[q[0]]+aa[q[1]]+aa[q[2]]+aa[q[3]])/4;
      if(ne)ne[o]=(ee[q[0]]+ee[q[1]]+ee[q[2]]+ee[q[3]])/4;
    }
    size=ns;cc=nc;aa=na;ee=ne;
  }
  return{mips,maxL:mips.length-1,cutout};
}
const N4=fbm([4,8,16]),N8=fbm([8,16,32]),N16=fbm([16,32]),N2=fbm([2,4]);
const T={
  grass:makeTexture((x,y)=>{const n=N4(x,y),f=N16(x,y),h=hash3(x,y,1),w=N2(x,y);let m=.8+.34*n+.14*(f-.5);if(h<.09)m*=1.14;else if(h>.95)m*=.8;return[m*(.94+.12*w),m,m*(.9+.04*w)];}),
  asphalt:makeTexture((x,y)=>{const h=hash3(x,y,2);let m=.9+.18*(N8(x,y)-.5)+.06*(N2(x,y)-.5);if(h<.06)m*=1.3;else if(h>.965)m*=.7;return[m,m,m*1.01];}),
  slabs:makeTexture((x,y)=>{let m=.95+.12*(N8(x,y)-.5)+.07*(N2(x,y)-.5);if(hash3(x,y,3)<.03)m*=.88;const gx=x&31,gy=y&31;if(gx===0||gy===0)m*=.72;else if(gx===1||gy===1)m*=1.07;return[m,m,m*.98];}),
  concrete:makeTexture((x,y)=>{const m=.92+.14*(N8(x,y)-.5)+.08*(N2(x,y)-.5)-(hash3(x,y,4)<.04?.08:0);return[m,m,m*.98];}),
  tiles:makeTexture((x,y)=>{const gx=x&15,gy=y&15;let m=(((x>>4)+(y>>4))&1?1.04:.95)+.08*(N16(x,y)-.5);if(gx===0||gy===0)m*=.78;return[m*1.01,m,m*.97];}),
  gravel:makeTexture((x,y)=>{const m=.78+.3*hash3(x,y,5)+.18*(N16(x,y)-.5);return[m*1.02,m,m*.94];}),
  rock:makeTexture((x,y)=>{let m=.84+.14*Math.sin(y/TEX*Math.PI*10+N4(x,y)*5)+.16*(N16(x,y)-.5);if(N8(x,y)>.7)m*=.72;return[m*1.03,m,m*.93];}),
  water:makeTexture((x,y)=>{const r=Math.sin(x/TEX*Math.PI*6+N4(x,y)*6)*Math.sin(y/TEX*Math.PI*4+N16(x,y)*3);const m=.9+.13*r+.08*(N16(x,y)-.5);return[m*.95,m,m*1.06];}),
  roof:makeTexture((x,y)=>{let m=.84+.24*hash3(x,y,6)+.12*(N8(x,y)-.5);if((x&31)===0)m*=.82;return[m,m,m];}),
  leaves:makeTexture((x,y)=>{const n=N16(x,y)*.65+N4(x,y)*.35,m=.62+.75*N16(x,y)+(hash3(x,y,7)<.08?.25:0);return[m*.95,m,m*.82,n>.36?1:0];},{cutout:true}),
  bark:makeTexture((x,y)=>{const m=.78+.16*Math.sin(x/TEX*Math.PI*14+N4(x,y)*4)+.12*(N16(x,y)-.5);return[m*1.04,m,m*.92];}),
  metal:makeTexture((x,y)=>{const m=.9+.1*Math.sin(x/TEX*Math.PI*32)+.05*(N8(x,y)-.5)-(y===0?.1:0);return[m,m,m];}),
};
// Facades: one tile = 4 window bays × 4 floors (16×16 texels per bay), row 0 at street level.
function windowCell(cx,cy,bay,fl,seed){
  if(cx<4||cx>11||cy<5||cy>12)return null;
  if(cx===4||cx===11||cy===5||cy===12||cx===8)return[1.18,1.16,1.1,1,0];
  const g=.26+.12*(cy-5)/7;return[g*.8,g*.95,g*1.2,1,hash3(bay,fl,seed)<.42?1:0];
}
T.facadeBrick=makeTexture((x,y)=>{
  const cx=x&15,cy=y&15,w=windowCell(cx,cy,x>>4,y>>4,11);if(w)return w;
  if(cy===4&&cx>=3&&cx<=12)return[1.22,1.2,1.14,1,0];
  if(cy===13&&cx>=4&&cx<=11)return[.82,.8,.78,1,0];
  const course=y>>2,off=(course&1)*4;
  if((y&3)===0||((x+off)&7)===0)return[1.12,1.1,1.06,1,0];
  const m=.9+.16*(hash3((x+off)>>3,course,12)-.5)+.06*(N16(x,y)-.5);return[m*1.02,m,m*.97,1,0];
},{emit:true});
T.facadeTower=makeTexture((x,y)=>{
  const cx=x&15,cy=y&15;
  if(cx===0||cx===15)return[1.1,1.1,1.1,1,0];
  if(cy<=3)return[.78+.05*(N16(x,y)-.5),.8,.82,1,0];
  if(cy===4)return[1.15,1.15,1.15,1,0];
  const g=.3+.2*(cy-4)/11+.06*N4(x,y);return[g*.75,g*.95,g*1.15,1,hash3(x>>4,y>>4,21)<.5?1:0];
},{emit:true});
T.facadeIndustrial=makeTexture((x,y)=>{
  const cx=x&15,cy=y&15;
  if(cy>=10&&cy<=13&&cx>=2&&cx<=13){if(cy===10||cy===13||cx===2||cx===13||(cx&3)===0)return[1.1,1.1,1.05,1,0];return[.3,.36,.42,1,hash3(x>>4,y>>4,31)<.25?1:0];}
  const m=.9+.1*Math.sin(x/TEX*Math.PI*32)+.05*(N8(x,y)-.5)-(cy===0?.12:0);return[m,m,m*1.02,1,0];
},{emit:true});
T.shopfront=makeTexture((x,y)=>{
  const gx=x&31;
  if(y<4)return[.5,.5,.52,1,0];
  if(y>=56)return[1,1,1,1,0];
  if(gx<2||y===4||y===55||y===42)return[.45,.45,.47,1,0];
  if(gx>=20&&gx<=27&&y<42){if(gx===20||gx===27||y===41)return[.4,.4,.42,1,0];return[.22,.25,.3,1,.7];}
  const g=.32+.18*(y-4)/52;return[g*.85,g*.95,g*1.1,1,.95];
},{emit:true});
const FACADE={block:T.facadeBrick,tower:T.facadeTower,warehouse:T.facadeIndustrial,garage:T.facadeIndustrial};

// ---- frame buffers ------------------------------------------------------------
function ensureDepthFrame(){
  const w=Math.max(1,Math.floor(cw*depthScale)),h=Math.max(1,Math.floor(ch*depthScale));
  if(!depthCanvas)depthCanvas=document.createElement('canvas');
  if(w!==depthW||h!==depthH){
    depthW=w;depthH=h;depthCanvas.width=w;depthCanvas.height=h;
    depthCtx=depthCanvas.getContext('2d');depthImage=depthCtx.createImageData(w,h);depthPixels=depthImage.data;
    depthValues=new Float32Array(w*h);emitBuf=new Uint8Array(w*h);
  }
  depthPixels.fill(0);depthValues.fill(Infinity);emitBuf.fill(0);
}
const FOGN=256,fogCurve=new Int32Array(FOGN+1),mulR=new Int32Array(256),mulG=new Int32Array(256),mulB=new Int32Array(256);
for(let k=0;k<=FOGN;k++){const f=k/FOGN;fogCurve[k]=(f*(2-f)*256)|0;}
// Post pass: night darkening (except where the emissive buffer says "lit"), then distance fog.
function finishDepthFrame(e){
  const px=depthPixels,dv=depthValues,eb=emitBuf,n=depthW*depthH;
  const lr=e.light[0],lg=e.light[1],lb=e.light[2],fr=e.fog[0]|0,fg=e.fog[1]|0,fb=e.fog[2]|0,fs=e.fogStart,fsc=FOGN/(e.fogEnd-e.fogStart);
  const lit=lr>=.999&&lg>=.999&&lb>=.999;
  for(let k=0;k<256;k++){const t=k/255;mulR[k]=((lr+(1-lr)*t)*256)|0;mulG[k]=((lg+(1-lg)*t)*256)|0;mulB[k]=((lb+(1-lb)*t)*256)|0;}
  for(let i=0;i<n;i++){
    const k=i<<2;if(px[k+3]===0)continue;
    const z=dv[i];let fi=z===Infinity?0:((z-fs)*fsc)|0;if(fi<0)fi=0;else if(fi>FOGN)fi=FOGN;
    const em=eb[i];if(fi===0&&(lit||em===255))continue;
    const f=fogCurve[fi],inv=256-f;
    px[k]=(((px[k]*mulR[em])>>8)*inv+fr*f)>>8;px[k+1]=(((px[k+1]*mulG[em])>>8)*inv+fg*f)>>8;px[k+2]=(((px[k+2]*mulB[em])>>8)*inv+fb*f)>>8;
  }
  depthCtx.putImageData(depthImage,0,0);ctx.drawImage(depthCanvas,0,0,cw,ch);
}
function blendDepthPixel(x,y,z,rgba,tol){
  if(x<0||y<0||x>=depthW||y>=depthH||!Number.isFinite(z))return;
  const idx=y*depthW+x,old=depthValues[idx];if(z>old+tol)return;
  const a=rgba[3];if(a<=0)return;const k=idx*4;
  if(a>=.985){depthPixels[k]=rgba[0];depthPixels[k+1]=rgba[1];depthPixels[k+2]=rgba[2];depthPixels[k+3]=255;if(z<old)depthValues[idx]=z;emitBuf[idx]=emitLevel;}
  else{
    const da=depthPixels[k+3]/255,oa=a+da*(1-a),inv=1-a;
    if(oa>0){depthPixels[k]=(rgba[0]*a+depthPixels[k]*da*inv)/oa;depthPixels[k+1]=(rgba[1]*a+depthPixels[k+1]*da*inv)/oa;depthPixels[k+2]=(rgba[2]*a+depthPixels[k+2]*da*inv)/oa;depthPixels[k+3]=oa*255;}
    if(emitLevel){const e=emitBuf[idx]+emitLevel;emitBuf[idx]=e>255?255:e;}
  }
}
// Triangle rasterizer. Flat path is unchanged; the textured path interpolates
// u/d, v/d and 1/d (perspective-correct) and picks a mip level per pixel from depth.
function rasterTriangle(a,b,c,rgba,mul,tex,depthBias,emitMul){
  const sx=depthW/cw,sy=depthH/ch,ax=a.x*sx,ay=a.y*sy,bx=b.x*sx,by=b.y*sy,cx=c.x*sx,cy=c.y*sy;
  const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.0001)return;
  const minX=Math.max(0,Math.floor(Math.min(ax,bx,cx))),maxX=Math.min(depthW-1,Math.ceil(Math.max(ax,bx,cx)));
  const minY=Math.max(0,Math.floor(Math.min(ay,by,cy))),maxY=Math.min(depthH-1,Math.ceil(Math.max(ay,by,cy)));
  if(maxX<minX||maxY<minY)return;
  const invArea=1/area,da=rgba[3],opaque=da>=.985||!!tex,tolerance=opaque?.035:1.5;
  const R=rgba[0]*mul,G=rgba[1]*mul,B=rgba[2]*mul,em=emitLevel,px=depthPixels,dv=depthValues,eb=emitBuf;
  const waDx=(by-cy)*invArea,waDy=(cx-bx)*invArea,wbDx=(cy-ay)*invArea,wbDy=(ax-cx)*invArea;
  const waStart=((bx-(minX+.5))*(cy-(minY+.5))-(by-(minY+.5))*(cx-(minX+.5)))*invArea;
  const wbStart=((cx-(minX+.5))*(ay-(minY+.5))-(cy-(minY+.5))*(ax-(minX+.5)))*invArea;
  const invA=1/a.d,invB=1/b.d,invC=1/c.d;
  if(!tex){
    for(let y=minY;y<=maxY;y++){
      let wa=waStart+(y-minY)*waDy,wb=wbStart+(y-minY)*wbDy,idx=y*depthW+minX;
      for(let x=minX;x<=maxX;x++,wa+=waDx,wb+=wbDx,idx++){
        const wc=1-wa-wb;if(wa<-.0005||wb<-.0005||wc<-.0005)continue;
        const invD=wa*invA+wb*invB+wc*invC;if(invD<=0)continue;
        const zt=1/invD,old=dv[idx];if(zt-depthBias>old+tolerance)continue;
        const k=idx<<2;
        if(opaque){px[k]=R;px[k+1]=G;px[k+2]=B;px[k+3]=255;dv[idx]=zt;eb[idx]=em;}
        else{
          const inv=1-da,db=px[k+3]/255,oa=da+db*inv;
          if(oa>0){px[k]=(R*da+px[k]*db*inv)/oa;px[k+1]=(G*da+px[k+1]*db*inv)/oa;px[k+2]=(B*da+px[k+2]*db*inv)/oa;px[k+3]=oa*255;}
          if(em){const e=eb[idx]+em;eb[idx]=e>255?255:e;}
        }
      }
    }
    return;
  }
  const mips=tex.mips,maxL=tex.maxL,cut=tex.cutout,lodK=curLodK;
  const ua=a.tu*invA,ub=b.tu*invB,uc=c.tu*invC,va=a.tv*invA,vb=b.tv*invB,vc=c.tv*invC;
  const nightE=texNightEmit*emitMul/255,WR=WARM[0],WG=WARM[1],WB=WARM[2];
  for(let y=minY;y<=maxY;y++){
    let wa=waStart+(y-minY)*waDy,wb=wbStart+(y-minY)*wbDy,idx=y*depthW+minX;
    for(let x=minX;x<=maxX;x++,wa+=waDx,wb+=wbDx,idx++){
      const wc=1-wa-wb;if(wa<-.0005||wb<-.0005||wc<-.0005)continue;
      const invD=wa*invA+wb*invB+wc*invC;if(invD<=0)continue;
      const iz=1/invD,old=dv[idx];if(iz-depthBias>old+.035)continue;
      const fp=iz*lodK;let L=fp<1?0:31-Math.clz32(fp);if(L>maxL)L=maxL;
      const m=mips[L],ti=(((wa*va+wb*vb+wc*vc)*iz|0)>>L&m.mask)*m.size+((((wa*ua+wb*ub+wc*uc)*iz)|0)>>L&m.mask);
      if(cut&&!m.a[ti])continue;
      const t3=ti*3;let r=R*m.c[t3],g=G*m.c[t3+1],bl=B*m.c[t3+2],e=em;
      if(nightE>0&&m.e){const ev=m.e[ti];if(ev){const t=ev*nightE;r+=(WR-r)*t;g+=(WG-g)*t;bl+=(WB-bl)*t;const ee=t*255;if(ee>e)e=ee;}}
      const k=idx<<2;px[k]=r;px[k+1]=g;px[k+2]=bl;px[k+3]=255;dv[idx]=iz;eb[idx]=e;
    }
  }
}
// Lines are clipped to the viewport (Liang–Barsky) and walked pixel by pixel.
function rasterDepthLine(a,b,color,width,depthBias){
  const sx=depthW/cw,sy=depthH/ch,ax=a.x*sx,ay=a.y*sy,dx=b.x*sx-ax,dy=b.y*sy-ay;
  let t0=0,t1=1;
  const clip=(p,q)=>{if(p===0)return q>=0;const r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r;}else{if(r<t0)return false;if(r<t1)t1=r;}return true;};
  if(!clip(-dx,ax+1)||!clip(dx,depthW+1-ax)||!clip(-dy,ay+1)||!clip(dy,depthH+1-ay))return;
  const len=Math.hypot(dx,dy)*(t1-t0);if(len<.25)return;
  const steps=Math.ceil(len),rgba=rgbaColor(color),tol=rgba[3]<.985?1.5:.035;
  const rad=Math.max(.5,width*sx*.5),ir=rad<=.75?0:Math.ceil(rad-.5),iA=1/a.d,iB=1/b.d;
  for(let i=0;i<=steps;i++){
    const t=t0+(t1-t0)*i/steps,x=Math.floor(ax+dx*t),y=Math.floor(ay+dy*t),z=1/((1-t)*iA+t*iB)-depthBias;
    if(ir===0)blendDepthPixel(x,y,z,rgba,tol);
    else for(let oy=-ir;oy<=ir;oy++)for(let ox=-ir;ox<=ir;ox++)blendDepthPixel(x+ox,y+oy,z,rgba,tol);
  }
}
function clipNear(poly){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],ai=a.d>PROJECTION_NEAR,bi=b.d>PROJECTION_NEAR;
    if(ai)out.push(a);
    if(ai!==bi){
      const t=(PROJECTION_NEAR-a.d)/(b.d-a.d),p={r:a.r+(b.r-a.r)*t,d:PROJECTION_NEAR,z:a.z+(b.z-a.z)*t};
      if(a.tu!==undefined){p.tu=a.tu+(b.tu-a.tu)*t;p.tv=a.tv+(b.tv-a.tv)*t;}
      out.push(p);
    }
  }
  return out;
}
function projectPoly(points){
  const n=points.length;if(n<3)return null;
  const c=activeCamera,q=new Array(n);let minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;
  for(let i=0;i<n;i++){
    const p=points[i],x=cw*.5+p.r*frameFocal/p.d,y=frameHorizon-(p.z-c.z)*frameFocal/p.d;
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    q[i]={x,y,d:p.d,tu:p.tu,tv:p.tv};if(x<minx)minx=x;if(x>maxx)maxx=x;if(y<miny)miny=y;if(y>maxy)maxy=y;
  }
  if(maxx<0||minx>cw||maxy<0||miny>ch)return null;
  return q;
}
function toCamera(points,tex,su,sv,ou,ov){
  const c=activeCamera,n=points.length,cp=new Array(n);let anyFront=false;
  for(let i=0;i<n;i++){
    const p=points[i],dx=p.x-c.x,dy=p.y-c.y,d=dx*c.cos+dy*c.sin;if(d>PROJECTION_NEAR)anyFront=true;
    const o={r:-dx*c.sin+dy*c.cos,d,z:p.z};
    if(tex){o.tu=(p.u??p.x)*su+ou+TEX_BIAS;o.tv=(p.v??p.y)*sv+ov+TEX_BIAS;}
    cp[i]=o;
  }
  return anyFront?clipNear(cp):null;
}
function worldPoly(points,color,stroke=null,lw=1,depthBias=0){
  const cp=toCamera(points,null);if(!cp)return;
  const q=projectPoly(cp);if(!q)return;
  const rgba=rgbaColor(color);
  for(let i=1;i<q.length-1;i++)rasterTriangle(q[0],q[i],q[i+1],rgba,1,null,depthBias,1);
  if(stroke)for(let i=0;i<q.length;i++)rasterDepthLine(q[i],q[(i+1)%q.length],stroke,lw,depthBias+.15);
}
// Shaded (and optionally textured) polygon. u/v come from p.u/p.v, or world x/y.
function worldPolyT(points,color,mul,tex,depthBias=0,su=1,sv=1,ou=0,ov=0,emitMul=1){
  const cp=toCamera(points,tex,su,sv,ou,ov);if(!cp)return;
  const q=projectPoly(cp);if(!q)return;
  const rgba=typeof color==='string'?rgbaColor(color):color;
  if(tex)curLodK=pixWorld*Math.max(Math.abs(su),Math.abs(sv))*1.5;
  for(let i=1;i<q.length-1;i++)rasterTriangle(q[0],q[i],q[i+1],rgba,mul,tex,depthBias,emitMul);
}
const fp=(pts,col,mul=1,bias=0)=>worldPolyT(pts,col,mul,null,bias);
function inFrustum(x,y,rad){
  const c=activeCamera,dx=x-c.x,dy=y-c.y,d=dx*c.cos+dy*c.sin;
  if(d<-rad||d>DRAW_FAR+rad)return false;
  return Math.abs(-dx*c.sin+dy*c.cos)<Math.max(0,d)*frustumK+rad+60;
}
// Tapered prism between world points A and B, sides facing away from the camera culled.
// S is any vector across the axis (it is orthonormalised); `aspect` squashes the second axis.
function prismW(A,B,rA,rB,sides,S,col,tex=null,dens=0,cap=false,aspect=1){
  const ax=B.x-A.x,ay=B.y-A.y,az=B.z-A.z,al=Math.hypot(ax,ay,az)||1,dx=ax/al,dy=ay/al,dz=az/al;
  let sx=S[0],sy=S[1],sz=S[2];const dd=sx*dx+sy*dy+sz*dz;sx-=dd*dx;sy-=dd*dy;sz-=dd*dz;const sl=Math.hypot(sx,sy,sz)||1;sx/=sl;sy/=sl;sz/=sl;
  const tx=dy*sz-dz*sy,ty=dz*sx-dx*sz,tz=dx*sy-dy*sx,c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const ra=[],rb=[];
  for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,cs=Math.cos(a),sn=Math.sin(a)*aspect;
    ra.push({x:A.x+(sx*cs+tx*sn)*rA,y:A.y+(sy*cs+ty*sn)*rA,z:A.z+(sz*cs+tz*sn)*rA});
    rb.push({x:B.x+(sx*cs+tx*sn)*rB,y:B.y+(sy*cs+ty*sn)*rB,z:B.z+(sz*cs+tz*sn)*rB});}
  const seg=Math.PI*2*Math.max(rA,rB)/sides;
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides,am=(i+.5)/sides*Math.PI*2,cs=Math.cos(am),sn=Math.sin(am)/aspect,nl=Math.hypot(cs,sn);
    const nx=(sx*cs+tx*sn)/nl,ny=(sy*cs+ty*sn)/nl,nz=(sz*cs+tz*sn)/nl,p=ra[i];
    if((c.x-p.x)*nx+(c.y-p.y)*ny+(c.z-p.z)*nz<=0)continue;
    const pts=tex?[{...ra[i],u:i*seg,v:0},{...ra[j],u:(i+1)*seg,v:0},{...rb[j],u:(i+1)*seg,v:al},{...rb[i],u:i*seg,v:al}]:[ra[i],ra[j],rb[j],rb[i]];
    worldPolyT(pts,rgba,shadeN(nx,ny,nz),tex,0,dens,dens);
  }
  if(cap&&(c.x-B.x)*dx+(c.y-B.y)*dy+(c.z-B.z)*dz>0)worldPolyT(rb,rgba,shadeN(dx,dy,dz),null,0);
}
// Ellipsoid (or a latitude/longitude patch of one): fw/rt are horizontal forward/right unit vectors.
function ellipsoidW(C,fw,rt,rx,ry,rz,nu,nv,col,lat0=-Math.PI/2,lat1=Math.PI/2,lon0=0,lon1=Math.PI*2){
  const c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const P=(la,lo)=>{const cl=Math.cos(la),x=cl*Math.cos(lo),y=cl*Math.sin(lo),z=Math.sin(la);
    return{x:C.x+fw[0]*x*rx+rt[0]*y*ry,y:C.y+fw[1]*x*rx+rt[1]*y*ry,z:C.z+z*rz,nx:fw[0]*x+rt[0]*y,ny:fw[1]*x+rt[1]*y,nz:z};};
  for(let j=0;j<nv;j++){
    const la0=lat0+(lat1-lat0)*j/nv,la1=lat0+(lat1-lat0)*(j+1)/nv;
    for(let i=0;i<nu;i++){
      const lo0=lon0+(lon1-lon0)*i/nu,lo1=lon0+(lon1-lon0)*(i+1)/nu,m=P((la0+la1)/2,(lo0+lo1)/2);
      if((c.x-m.x)*m.nx+(c.y-m.y)*m.ny+(c.z-m.z)*m.nz<=0)continue;
      worldPolyT([P(la0,lo0),P(la0,lo1),P(la1,lo1),P(la1,lo0)],rgba,shadeN(m.nx,m.ny,m.nz),null,0);
    }
  }
}
const faceTowardCamera=(x,y,nx,ny,c)=>(c.x-x)*nx+(c.y-y)*ny>0;
// Oriented box, sun-shaded per face; optional texture on the four sides.
function worldBox(center,heading,length,width,z0,z1,color,topColor=null,tex=null,dens=0){
  const cs=Math.cos(heading),sn=Math.sin(heading),L=length/2,W=width/2;
  const col=typeof color==='string'?rgbaColor(color):color,tcol=topColor?(typeof topColor==='string'?rgbaColor(topColor):topColor):col;
  const pt=(lx,ly)=>({x:center.x+cs*lx-sn*ly,y:center.y+sn*lx+cs*ly});
  const P=[pt(-L,-W),pt(L,-W),pt(L,W),pt(-L,W)],lens=[length,width,length,width];
  const outward=[[sn,-cs],[cs,sn],[-sn,cs],[-cs,-sn]];
  for(let i=0;i<4;i++){
    const A=P[i],B=P[(i+1)&3],o=outward[i];
    if(!faceTowardCamera((A.x+B.x)/2,(A.y+B.y)/2,o[0],o[1],activeCamera))continue;
    const len=lens[i];
    worldPolyT([{x:A.x,y:A.y,z:z0,u:0,v:z0},{x:B.x,y:B.y,z:z0,u:len,v:z0},{x:B.x,y:B.y,z:z1,u:len,v:z1},{x:A.x,y:A.y,z:z1,u:0,v:z1}],col,shadeN(o[0],o[1],0),tex,0,dens,dens);
  }
  worldPolyT(P.map(p=>({x:p.x,y:p.y,z:z1})),tcol,shadeN(0,0,1),null,0);
}

// ---- terrain & ground surfaces -------------------------------------------
function terrainColor(h,x,y){
  const v=Math.sin(x*.011+y*.017)*.025>.01;
  if(h>320)return v?'#b2a77d':'#a49b74';
  if(h>270)return v?'#a39b75':'#99916d';
  if(h>225)return v?'#92936f':'#898c69';
  if(h>180)return v?'#858f6c':'#7d8966';
  if(h>100)return v?'#7f936c':'#778b65';
  if(h>55)return v?'#78916d':'#718968';
  return v?'#748b69':'#6e8564';
}
const GRASS_D=64/55,ROCK_D=64/70;
function terrainTri(a,b,c,col){
  const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,wx=c.x-a.x,wy=c.y-a.y,wz=c.z-a.z;
  let nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;if(nz<0){nx=-nx;ny=-ny;nz=-nz;}
  const mul=shadeN(nx,ny,nz);
  if(nz<.86)worldPolyT([a,b,c],nz<.78?'#8d8673':'#83886a',mul,gtex(T.rock),0,ROCK_D,ROCK_D);
  else worldPolyT([a,b,c],col,mul,gtex(T.grass),0,GRASS_D,GRASS_D);
}
function terrainCell(x,y,s){
  const a={x,y,z:terrainHeight(x,y)},b={x:x+s,y,z:terrainHeight(x+s,y)},d={x,y:y+s,z:terrainHeight(x,y+s)},e={x:x+s,y:y+s,z:terrainHeight(x+s,y+s)};
  const mx=x+s*.5,my=y+s*.5,h=(a.z+b.z+d.z+e.z)*.25;
  terrainTri(a,b,e,terrainColor(h,mx,my));terrainTri(a,e,d,terrainColor(h+4,mx+50,my+30));
}
function drawTerrain(c){
  const FINE=140,COARSE=280;
  const x0=Math.max(0,Math.floor((c.x-DRAW_FAR)/COARSE)*COARSE),x1=Math.min(WORLD.w,c.x+DRAW_FAR);
  const y0=Math.max(0,Math.floor((c.y-DRAW_FAR)/COARSE)*COARSE),y1=Math.min(WORLD.h,c.y+DRAW_FAR);
  for(let x=x0;x<x1;x+=COARSE)for(let y=y0;y<y1;y+=COARSE){
    const mx=x+COARSE/2,my=y+COARSE/2;if(!inFrustum(mx,my,COARSE))continue;
    const dd=Math.hypot(mx-c.x,my-c.y);if(dd>DRAW_FAR+200)continue;
    if(dd<1500){for(let i=0;i<2;i++)for(let j=0;j<2;j++)terrainCell(x+i*FINE,y+j*FINE,FINE);}
    else terrainCell(x,y,COARSE);
  }
  const wmul=shadeN(0,0,1)*.95;
  for(let y=Math.max(0,c.y-DRAW_FAR);y<Math.min(WORLD.h,c.y+DRAW_FAR);y+=150){
    const yb=Math.min(WORLD.h,y+150),sx=riverShoreX(y),sxb=riverShoreX(yb);
    if(!inFrustum((sx+WORLD.w)/2,y+75,WORLD.w-sx+200))continue;
    worldPolyT([{x:sx,y,z:-25},{x:WORLD.w+2000,y,z:-25},{x:WORLD.w+2000,y:yb,z:-25},{x:sxb,y:yb,z:-25}],'#315d6b',wmul,gtex(T.water),0,64/130,64/130,elapsed*7,elapsed*4);
    const za=terrainHeight(sx-10,y),zb=terrainHeight(sxb-10,yb);
    worldPolyT([{x:sx-10,y,z:za,u:y,v:za},{x:sxb-10,y:yb,z:zb,u:yb,v:zb},{x:sxb,y:yb,z:-25,u:yb,v:-25},{x:sx,y,z:-25,u:y,v:-25}],'#6b6555',shadeN(-1,0,.3),gtex(T.rock),0,64/60,64/40);
  }
}
function surfaceRect(x,y,w,h,offset,color,bias,tex,dens){
  const S=140,col=rgbaColor(color),mul=shadeN(0,0,1),tx=tex?gtex(T[tex]):null;
  for(let gx=Math.floor(x/S)*S;gx<x+w;gx+=S)for(let gy=Math.floor(y/S)*S;gy<y+h;gy+=S){
    const ax=Math.max(x,gx),bx=Math.min(x+w,gx+S),ay=Math.max(y,gy),by=Math.min(y+h,gy+S);
    if(bx-ax<.5||by-ay<.5)continue;
    if(!inFrustum((ax+bx)/2,(ay+by)/2,S))continue;
    worldPolyT([{x:ax,y:ay,z:terrainHeight(ax,ay)+offset},{x:bx,y:ay,z:terrainHeight(bx,ay)+offset},{x:bx,y:by,z:terrainHeight(bx,by)+offset},{x:ax,y:by,z:terrainHeight(ax,by)+offset}],col,mul,tx,bias,dens,dens);
  }
}
let SURFACES=[];
function buildSurfaces(){
  const R=RUNWAYS[0],TW=RUNWAYS[1];
  SURFACES=[
    ...parks.map(p=>[p.x,p.y,p.w,p.h,1.6,'#6b9567',1,'grass',GRASS_D]),
    [civic.x,civic.y,civic.w,civic.h,1.6,'#a3aca0',1,'tiles',64/40],[civic.x+60,civic.y+60,civic.w-120,civic.h-120,1.9,'#8e978d',1.5,'tiles',64/30],
    [airport.x,airport.y,airport.w,airport.h,1.6,'#8e9696',1,'slabs',64/90],[yard.x,yard.y,yard.w,yard.h,1.6,'#9a9b8c',1,'gravel',64/40],
    ...parks.flatMap(p=>[[p.x+45,p.y+54,p.w-90,12,2.1,'#cfc49a',2,'gravel',64/30],[p.x+55,p.y+55,12,p.h-110,2.1,'#cfc49a',2,'gravel',64/30]]),
    [R.x,R.y,R.w,R.h,2.6,'#353e41',5,'asphalt',64/60],[TW.x,TW.y,TW.w,TW.h,2.6,'#465052',5,'asphalt',64/60],
    [R.x+35,R.y+21,R.w-70,2.2,3.1,'#e0e2d8',9],[R.x+35,R.y+145,R.w-70,2.2,3.1,'#e0e2d8',9],
    ...Array.from({length:16},(_,i)=>[R.x+70+i*85,R.y+76,42,5,3.1,'#f0eddb',9])
  ];
}
function drawSurfaces(c){
  for(const s of SURFACES){
    const[x,y,w,h]=s,nx=clamp(c.x,x,x+w),ny=clamp(c.y,y,y+h);
    if(Math.hypot(nx-c.x,ny-c.y)>DRAW_FAR)continue;
    surfaceRect(...s);
  }
  for(const m of MECHANICS){
    const p=m.pad;if(Math.hypot(m.cx-c.x,m.cy-c.y)>DRAW_FAR||!inFrustum(m.cx,m.cy,80))continue;
    surfaceRect(p.x,p.y,p.w,p.h,1.7,'#9fa39b',1.2,'slabs',64/40);
    for(const q of[[p.x,p.y,p.w,2.4],[p.x,p.y+p.h-2.4,p.w,2.4],[p.x,p.y,2.4,p.h],[p.x+p.w-2.4,p.y,2.4,p.h]])surfaceRect(q[0],q[1],q[2],q[3],1.95,'#e0b640',2.2);
  }
  const fx=civic.x+civic.w/2,fy=civic.y+civic.h/2;
  if(inFrustum(fx,fy,100)){
    const base=terrainHeight(fx,fy)+1.9,ring=[],water=[];
    for(let i=0;i<20;i++){const a=i/20*Math.PI*2;ring.push({x:fx+Math.cos(a)*70,y:fy+Math.sin(a)*70,z:base+7});water.push({x:fx+Math.cos(a)*60,y:fy+Math.sin(a)*60,z:base+6.4});}
    for(let i=0;i<20;i++){const a=ring[i],b=ring[(i+1)%20],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;if(faceTowardCamera(mx,my,mx-fx,my-fy,c))worldPolyT([{...a,z:base,u:i*36,v:base},{...b,z:base,u:i*36+36,v:base},{...b,u:i*36+36,v:base+7},{...a,u:i*36,v:base+7}],'#a6ab9d',shadeN((mx-fx)/70,(my-fy)/70,0),T.concrete,0,64/40,64/40);}
    worldPolyT(ring,'#bac0ad',shadeN(0,0,1),T.concrete,0,64/40,64/40);
    worldPolyT(water,'#5d8f99',shadeN(0,0,1),T.water,1,64/50,64/50,elapsed*9,elapsed*5);
    worldBox({x:fx,y:fy},0,10,10,base+6,base+20,'#b5baa9');
    worldBox({x:fx,y:fy},0,22,22,base+18,base+21,'#b5baa9');
  }
}

// ---- roads ----------------------------------------------------------------
const ASPHALT='#3d4447',SIDEWALK='#9ea398',CURB_CAP='#c4c4b8',GUTTER='#5a6265',ASPH_D=64/60,SLAB_D=64/48;
// Road ribbons. With s0/s1 the texture runs along the road (u) and across it (v),
// so pavement slabs line up with the kerb; otherwise it is mapped in world x/y.
function roadStrip(a,b,width,offset,color,depthBias=0,lateral=0,crossfall=0,tex=null,dens=0,s0,s1){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01||width<=0)return;
  const nx=-dy/len,ny=dx/len,o=lateral+width*.5,i=lateral-width*.5;
  const x0=a.x+nx*o,y0=a.y+ny*o,x1=b.x+nx*o,y1=b.y+ny*o,x2=b.x+nx*i,y2=b.y+ny*i,x3=a.x+nx*i,y3=a.y+ny*i;
  const along=s0!==undefined;
  const pts=[{x:x0,y:y0,z:terrainHeight(x0,y0)+offset-crossfall},{x:x1,y:y1,z:terrainHeight(x1,y1)+offset-crossfall},
    {x:x2,y:y2,z:terrainHeight(x2,y2)+offset+crossfall},{x:x3,y:y3,z:terrainHeight(x3,y3)+offset+crossfall}];
  if(along){pts[0].u=s0;pts[0].v=o;pts[1].u=s1;pts[1].v=o;pts[2].u=s1;pts[2].v=i;pts[3].u=s0;pts[3].v=i;}
  if(tex||typeof color!=='string'||crossfall)worldPolyT(pts,color,shadeN(0,0,1),tex,depthBias,dens,dens);
  else worldPoly(pts,color,null,1,depthBias);
}
function roadCurbFace(a,b,lateral,side,s0,s1){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01)return;
  const nx=-dy/len,ny=dx/len,ex0=a.x+nx*lateral,ey0=a.y+ny*lateral,ex1=b.x+nx*lateral,ey1=b.y+ny*lateral;
  const ga=terrainHeight(ex0,ey0),gb=terrainHeight(ex1,ey1);
  worldPolyT([{x:ex0,y:ey0,z:ga+2.2,u:s0,v:0},{x:ex1,y:ey1,z:gb+2.2,u:s1,v:0},{x:ex1,y:ey1,z:gb+4.05,u:s1,v:2},{x:ex0,y:ey0,z:ga+4.05,u:s0,v:2}],'#8b918a',shadeN(-nx*side,-ny*side,0),gtex(T.concrete),7,64/40,64/40);
}
function drawRoads(c){
  for(const pc of roadPieces){
    if(!inFrustum(pc.mx,pc.my,80))continue;
    const d=Math.hypot(pc.mx-c.x,pc.my-c.y);if(d>DRAW_FAR)continue;
    const r=pc.road,half=r.half,a=pc.a,b=pc.b,near=d<1600,asph=gtex(T.asphalt),slab=gtex(T.slabs);
    if(near){const hp=(r.width-2)*.5;roadStrip(a,b,hp,2.6,ASPHALT,5,hp*.5,.34,asph,ASPH_D);roadStrip(a,b,hp,2.6,ASPHALT,5,-hp*.5,-.34,asph,ASPH_D);}
    else roadStrip(a,b,r.width-2,2.6,ASPHALT,5,0,0,asph,ASPH_D);
    for(let si=0;si<2;si++){
      if(!pc.walk[si])continue;const side=si?1:-1;
      roadStrip(a,b,22,4.0,SIDEWALK,3,side*(half+11),0,slab,SLAB_D,pc.s0,pc.s1);
      if(near){
        roadCurbFace(a,b,side*half,side,pc.s0,pc.s1);
        roadStrip(a,b,2.6,4.15,CURB_CAP,7,side*(half+1),0,gtex(T.concrete),64/40);
        roadStrip(a,b,4.5,2.7,GUTTER,6,side*(half-3),0,asph,ASPH_D);
      }
    }
    if(near&&pc.wear)roadStrip(a,b,r.width*.2,2.95,'rgba(27,32,34,.20)',8,r.width*.18);
    if(d<6000&&pc.mark){
      if(pc.major){
        roadStrip(a,b,1.5,3.1,'#e2c66f',9,-1.5);roadStrip(a,b,1.5,3.1,'#e2c66f',9,1.5);
        if(r.width>100){roadStrip(a,b,1.1,3.1,'rgba(231,235,223,.72)',9,-r.width*.22);roadStrip(a,b,1.1,3.1,'rgba(231,235,223,.72)',9,r.width*.22);}
      }else if(pc.dash){
        const da={x:a.x+(b.x-a.x)*.2,y:a.y+(b.y-a.y)*.2},db={x:a.x+(b.x-a.x)*.65,y:a.y+(b.y-a.y)*.65};
        roadStrip(da,db,1.45,3.1,'rgba(232,225,195,.78)',9);
      }
    }
  }
}

// ---- buildings --------------------------------------------------------------
const BAY=172,SHOP_COL='#d6d2c8';
function drawTank(cx,cy,z,r,c){
  for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]])worldBox({x:cx+sx*r*.6,y:cy+sy*r*.6},0,1.4,1.4,z,z+10,'#4a4038');
  worldBox({x:cx,y:cy},0,r*1.6,r*1.6,z+9.5,z+10.5,'#4a4038');
  const N=12,zb=z+10.5,zt=z+26;
  for(let i=0;i<N;i++){
    const a0=i/N*Math.PI*2,a1=(i+1)/N*Math.PI*2,am=(a0+a1)/2,nx=Math.cos(am),ny=Math.sin(am);
    const p0={x:cx+Math.cos(a0)*r,y:cy+Math.sin(a0)*r},p1={x:cx+Math.cos(a1)*r,y:cy+Math.sin(a1)*r};
    worldPolyT([{...p0,z:zt},{...p1,z:zt},{x:cx,y:cy,z:zt+6}],'#3e3530',shadeN(nx*.6,ny*.6,.8),null,0);
    if((c.x-(cx+nx*r))*nx+(c.y-(cy+ny*r))*ny<=0)continue;
    const u0=i*r*.77,u1=u0+r*.77;
    worldPolyT([{...p0,z:zb,u:u0,v:zb},{...p1,z:zb,u:u1,v:zb},{...p1,z:zt,u:u1,v:zt},{...p0,z:zt,u:u0,v:zt}],'#7a5a3e',shadeN(nx,ny,0),T.bark,0,64/18,64/18);
  }
}
function drawRoofProp(p,z,c){
  if(p.t==='ac')worldBox(p,0,p.w,p.h,z,z+p.hz,'#8b9497','#9aa3a6',T.metal,64/20);
  else if(p.t==='hut')worldBox(p,0,p.w,p.h,z,z+15,p.col,null,T.concrete,64/40);
  else if(p.t==='tank')drawTank(p.x,p.y,z,p.r,c);
}
function drawBuilding(b,c,night,near){
  const{x,y,w,h,top,H,base}=b,col=rgbaColor(b.color);
  const ftex=FACADE[b.kind]||T.facadeBrick,floorH=b.kind==='tower'?38:29,fsu=64/BAY,fsv=64/(4*floorH),emitMul=clamp(b.litRatio*2,0,1);
  const sides=[[0,-1,x,y,x+w,y,b.g00,b.g10],[0,1,x+w,y+h,x,y+h,b.g11,b.g01],[-1,0,x,y+h,x,y,b.g01,b.g00],[1,0,x+w,y,x+w,y+h,b.g10,b.g11]];
  for(const sd of sides){const[nx,ny,x0,y0,x1,y1,ga,gb]=sd;
    if((c.x-x0)*nx+(c.y-y0)*ny<=0)continue;
    const mul=shadeN(nx,ny,0),u0=nx===0?x0:y0,u1=nx===0?x1:y1;
    if(base-Math.min(ga,gb)>.4)worldPolyT([{x:x0,y:y0,z:ga,u:u0,v:ga},{x:x1,y:y1,z:gb,u:u1,v:gb},{x:x1,y:y1,z:base,u:u1,v:base},{x:x0,y:y0,z:base,u:u0,v:base}],col,mul*.72,T.concrete,0,64/60,64/60);
    worldPolyT([{x:x0,y:y0,z:base,u:u0,v:0},{x:x1,y:y1,z:base,u:u1,v:0},{x:x1,y:y1,z:top,u:u1,v:H},{x:x0,y:y0,z:top,u:u0,v:H}],col,mul,ftex,0,fsu,fsv,b.fou,b.fov,emitMul);
    if(near&&b.kind==='block'){
      // projecting string courses between floors break up the flat box silhouette
      const wl=Math.hypot(x1-x0,y1-y0)||1,ex=(x1-x0)/wl*1.1,ey=(y1-y0)/wl*1.1,ox=nx*1.1,oy=ny*1.1;
      for(let fl=1;fl<b.levels;fl++){
        const z=base+fl*29-.6,A={x:x0-ex+ox,y:y0-ey+oy},Bp={x:x1+ex+ox,y:y1+ey+oy};
        fp([{...A,z},{...Bp,z},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,mul*1.06,.4);
        if(c.z>z+1.8)fp([{x:x0-ex,y:y0-ey,z:z+1.8},{x:x1+ex,y:y1+ey,z:z+1.8},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,shadeN(0,0,1),.4);
        else if(c.z<z)fp([{x:x0-ex,y:y0-ey,z},{x:x1+ex,y:y1+ey,z},{...Bp,z},{...A,z}],b.cornice,mul*.55,.4);
      }
    }
    if(b.kind==='garage'&&b.mech&&sides.indexOf(sd)===b.mech.doorSide){
      const ux=(x1-x0)/(Math.hypot(x1-x0,y1-y0)||1),uy=(y1-y0)/(Math.hypot(x1-x0,y1-y0)||1),wl=Math.hypot(x1-x0,y1-y0),ox=nx*.5,oy=ny*.5;
      const P=(a,z,o=1)=>({x:x0+ux*a+ox*o,y:y0+uy*a+oy*o,z,u:a,v:z-base});
      for(const[a0,a1]of[[wl*.12,wl*.45],[wl*.55,wl*.88]]){
        emitLevel=night?140:0;fp([P(a0,base),P(a1,base),P(a1,base+18),P(a0,base+18)],'#17191c',1,1);emitLevel=0;
        worldPolyT([P(a0,base+18),P(a1,base+18),P(a1,base+26),P(a0,base+26)],'#9aa3a6',mul,T.metal,1,64/60,64/12);
        fp([P(a0-1,base),P(a0,base),P(a0,base+27),P(a0-1,base+27)],'#d6a531',mul,1.2);fp([P(a1,base),P(a1+1,base),P(a1+1,base+27),P(a1,base+27)],'#d6a531',mul,1.2);
      }
      emitLevel=night?220:0;fp([P(wl*.3,base+31,2),P(wl*.7,base+31,2),P(wl*.7,base+40,2),P(wl*.3,base+40,2)],'#2f7d52',mul,1.5);
      fp([P(wl*.47,base+33,3),P(wl*.53,base+33,3),P(wl*.53,base+38,3),P(wl*.47,base+38,3)],'#f2f2ea',mul,2);
      fp([P(wl*.44,base+34.8,3),P(wl*.56,base+34.8,3),P(wl*.56,base+36.2,3),P(wl*.44,base+36.2,3)],'#f2f2ea',mul,2);emitLevel=0;
    }
    if(b.shop&&near){
      const ox=nx*.5,oy=ny*.5,X0=x0+ox,Y0=y0+oy,X1=x1+ox,Y1=y1+oy;
      worldPolyT([{x:X0,y:Y0,z:base,u:u0,v:0},{x:X1,y:Y1,z:base,u:u1,v:0},{x:X1,y:Y1,z:base+13,u:u1,v:13},{x:X0,y:Y0,z:base+13,u:u0,v:13}],SHOP_COL,mul,T.shopfront,1,64/48,64/13,b.fou,0,1);
      emitLevel=night?150:0;
      fp([{x:X0+ox,y:Y0+oy,z:base+13},{x:X1+ox,y:Y1+oy,z:base+13},{x:X1+ox,y:Y1+oy,z:base+16},{x:X0+ox,y:Y0+oy,z:base+16}],b.sign,mul,1.5);
      emitLevel=0;
      if(b.awning){const ax=nx*9,ay=ny*9;fp([{x:X0,y:Y0,z:base+12.5},{x:X1,y:Y1,z:base+12.5},{x:X1+ax,y:Y1+ay,z:base+9},{x:X0+ax,y:Y0+ay,z:base+9}],b.awning,shadeN(nx*.5,ny*.5,.85),1);}
    }
  }
  worldBox({x:x+w/2,y:y+h/2},0,w+3,h+3,top-3,top+1.2,b.cornice);
  worldPolyT([{x:x+2,y:y+2,z:top+1.3},{x:x+w-2,y:y+2,z:top+1.3},{x:x+w-2,y:y+h-2,z:top+1.3},{x:x+2,y:y+h-2,z:top+1.3}],b.roofCol,shadeN(0,0,1),T.roof,1,64/60,64/60);
  if(near)for(const p of b.props)drawRoofProp(p,top+1.3,c);
  if(b.kind==='tower'){
    worldBox({x:x+w/2,y:y+h/2},0,2,2,top+1,top+26,'#596266');
    emitLevel=night?255:0;worldBox({x:x+w/2,y:y+h/2},0,3.4,3.4,top+26,top+29,night?'#ff5a48':'#a2453a');emitLevel=0;
  }
}

// ---- trees, lamps -------------------------------------------------------------
function drawTree(t,c,near){
  if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
  const rightX=-c.sin,rightY=c.cos,r=t.r||14,cx=t.x,cy=t.y,base=terrainHeight(cx,cy);
  const shadow=[];
  for(let i=0;i<16;i++){const a=i*Math.PI*2/16,px=cx+Math.cos(a)*r*1.5,py=cy+Math.sin(a)*r*1.1;shadow.push({x:px,y:py,z:groundZ(px,py)+.3});}
  worldPoly(shadow,'rgba(20,38,28,.20)');
  const bill=(side,up)=>({x:cx+rightX*side,y:cy+rightY*side,z:base+up,u:side,v:up});
  const lt=shadeN(0,0,1),leaves=near?T.leaves:null,ld=64/(r*2.4);
  const zc=t.kind?30:34+r*1.25;
  const trunkR=Math.max(1.8,r*.17),B0={x:cx,y:cy,z:base},B1={x:cx,y:cy,z:base+zc+4};
  if(near){
    prismW(B0,B1,trunkR,trunkR*.6,9,[1,0,0],'#5f4a36',T.bark,64/12);
    if(!t.kind){const ha=hash3(cx|0,cy|0,9)*6.28;for(const k of[0,2.3]){const a=ha+k,M={x:cx,y:cy,z:base+zc*.55};prismW(M,{x:cx+Math.cos(a)*r*.7,y:cy+Math.sin(a)*r*.7,z:base+zc+2},trunkR*.5,trunkR*.25,7,[0,0,1],'#5f4a36');}}
  }else worldPolyT([bill(-2.6,0),bill(2.6,0),bill(1.5,zc+4),bill(-1.5,zc+4)],'#5f4a36',lt*.9,null,0);
  if(t.kind){
    for(let k=0;k<5;k++){const w=r*(1.65-k*.29),z0=11+k*14,z1=z0+31;worldPolyT([bill(-w,z0),bill(w,z0),bill(0,z1)],k===3?'#3a6b4a':'#2e5a3f',lt*(.88+k*.05),leaves,0,ld,ld,k*20,0);}
    return;
  }
  const ring=(n,ox,oz,rr,rz)=>{const pts=[];for(let i=0;i<n;i++){const a=i*Math.PI*2/n;pts.push(bill(ox+Math.cos(a)*rr,zc+oz+Math.sin(a)*rz));}return pts;};
  worldPolyT(ring(24,0,0,r*1.5,r*1.2),'#34634a',lt*.86,leaves,0,ld,ld);
  worldPolyT(ring(18,-r*.3,r*.45,r*.95,r*.75),'#4d7d52',lt,leaves,-.5,ld,ld,17,9);
  worldPolyT(ring(16,r*.45,-r*.2,r*.72,r*.6),'#3f7049',lt*.94,leaves,-.3,ld,ld,31,23);
}
function drawLamp(l,c,night){
  const base=terrainHeight(l.x,l.y)+4,side=[-l.dy,l.dx,0],P=(d,z)=>({x:l.x+l.dx*d,y:l.y+l.dy*d,z:base+z});
  prismW(P(0,0),P(0,3),2.1,1.8,10,side,'#4a5357',null,0,true);
  prismW(P(0,3),P(0,57),1.05,.72,8,side,'#3b4448');
  prismW(P(0,56.5),P(4.5,60.2),.62,.55,7,side,'#3b4448');
  prismW(P(4.5,60.2),P(11,60.6),.55,.5,7,side,'#3b4448');
  emitLevel=night?255:0;
  prismW(P(9.5,59.6),P(16,59.6),2.4,2,10,side,night?'#ffe3a6':'#c9cfc9',null,0,true,.45);
  emitLevel=0;
}
// ---- vehicles -----------------------------------------------------------------
// Bodies are side profiles (x as a fraction of length, z in world units)
// extruded across the width, with a narrower glasshouse above the belt line.
const GLASS=[36,60,72,1],GLASS_LIT=[250,226,170,1],TIRE=[26,30,32,1],HUB=[168,176,178,1],TRIM=[30,34,36,1],PLATE=[232,228,208,1];
const PROFILES={
  compact:{belt:11,pts:[[-.5,8.5],[-.48,10.2],[-.42,10.8],[-.30,11],[-.18,15],[.08,15.5],[.24,11],[.46,10],[.5,8.5]],glass:[3,5],side:[4],lz:[5.5,7.8,5.6,7.6],mirror:.2,axles:[-.31,.31],wheel:3.4},
  sport:{belt:10,pts:[[-.5,7.5],[-.48,9],[-.38,10],[-.16,13.5],[.02,13.5],[.22,10],[.46,8.6],[.5,7.2]],glass:[2,4],side:[3],lz:[4.8,6.6,5,6.8],mirror:.18,axles:[-.32,.32],wheel:3.4,taper:.78},
  pickup:{belt:11.5,pts:[[-.5,11.5],[-.1,11.5],[-.1,18],[.05,18.5],[.18,11.5],[.46,11],[.5,10]],glass:[1,3],side:[2],bed:[0],lz:[6,9,7,10],mirror:.15,axles:[-.32,.3],wheel:4},
  van:{belt:13,pts:[[-.5,24],[-.45,25.5],[.06,25.5],[.18,25.5],[.30,17],[.48,13],[.5,11]],glass:[3],side:[2],lz:[6.5,9.5,7,10],mirror:.27,axles:[-.3,.31],wheel:3.8,taper:.92},
  bus:{belt:15,bottom:3,taper:1,pts:[[-.5,33],[-.48,34.5],[.47,34.5],[.5,32]],glass:[],side:[1],frontGlass:true,gb:2.5,gt:4,litGlass:true,lz:[6,10,7,11],mirror:.49,axles:[-.3,.3],wheel:5},
  truck:{belt:18,bottom:4,pts:[[.16,31],[.40,31],[.46,22],[.5,18]],glass:[1],side:[0],lz:[6,10,8,11],mirror:.42,axles:[-.36,-.22,.33],wheel:5},
  tow:{belt:15,bottom:4,pts:[[.04,26],[.28,26],[.37,19],[.5,15.5]],glass:[1],side:[0],lz:[6.5,10,7,10],mirror:.34,axles:[-.3,.3],wheel:4.6},
  plane:{belt:13,bottom:3,taper:.75,chamfer:.8,pts:[[-.5,9],[-.5,12],[-.36,12.5],[-.06,13],[.08,17],[.22,17],[.32,13.2],[.45,11.5],[.5,9.5]],glass:[3,5],side:[4],gb:.3,gt:.6}
};
function vehAxes(v){
  const ca=Math.cos(v.a),sa=Math.sin(v.a),p=v.pitch||0,ro=v.roll||0,cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(ro),sr=Math.sin(ro);
  const ux=-sp*ca,uy=-sp*sa,uz=cp;
  return{f:[ca*cp,sa*cp,sp],r:[-sa*cr+ux*sr,ca*cr+uy*sr,uz*sr],u:[ux*cr+sa*sr,uy*cr-ca*sr,uz*cr]};
}
// Body frame: local x forward, y right, z up — pitched and rolled with the vehicle.
function vehicleFrame(v,base){
  const{f,r,u}=vehAxes(v),c=activeCamera,dx=c.x-v.x,dy=c.y-v.y,dz=c.z-base;
  return{f,r,u,
    at:(lx,ly,lz)=>({x:v.x+f[0]*lx+r[0]*ly+u[0]*lz,y:v.y+f[1]*lx+r[1]*ly+u[1]*lz,z:base+f[2]*lx+r[2]*ly+u[2]*lz}),
    clx:dx*f[0]+dy*f[1]+dz*f[2],cly:dx*r[0]+dy*r[1]+dz*r[2],clz:dx*u[0]+dy*u[1]+dz*u[2],
    wn:(nx,ny,nz)=>shadeN(f[0]*nx+r[0]*ny+u[0]*nz,f[1]*nx+r[1]*ny+u[1]*nz,f[2]*nx+r[2]*ny+u[2]*nz)};
}
function localBox(F,lx,ly,len,wid,z0,z1,color,topColor=null,tex=null,dens=0){
  const{at,clx,cly,clz,wn}=F,col=typeof color==='string'?rgbaColor(color):color,tcol=topColor?(typeof topColor==='string'?rgbaColor(topColor):topColor):col;
  const x0=lx-len/2,x1=lx+len/2,y0=ly-wid/2,y1=ly+wid/2;
  const q=(ax,ay,bx,by,ul)=>[{...at(ax,ay,z0),u:0,v:z0},{...at(bx,by,z0),u:ul,v:z0},{...at(bx,by,z1),u:ul,v:z1},{...at(ax,ay,z1),u:0,v:z1}];
  if(clx>x1)worldPolyT(q(x1,y0,x1,y1,wid),col,wn(1,0,0),tex,0,dens,dens);
  if(clx<x0)worldPolyT(q(x0,y1,x0,y0,wid),col,wn(-1,0,0),tex,0,dens,dens);
  if(cly>y1)worldPolyT(q(x1,y1,x0,y1,len),col,wn(0,1,0),tex,0,dens,dens);
  if(cly<y0)worldPolyT(q(x0,y0,x1,y0,len),col,wn(0,-1,0),tex,0,dens,dens);
  if(clz>z1)worldPolyT([at(x0,y0,z1),at(x1,y0,z1),at(x1,y1,z1),at(x0,y1,z1)],tcol,wn(0,0,1),null,0);
  else if(clz<z0)worldPolyT([at(x0,y0,z0),at(x1,y0,z0),at(x1,y1,z0),at(x0,y1,z0)],col,wn(0,0,-1)*.6+.2,null,0);
}
function drawProfileBody(v,P,L,W,F,body,night){
  const hw=W/2,hn=hw*(P.taper||.8),belt=P.belt,bot=P.bottom??2,{at,clx,cly,clz,wn}=F;
  const cL=P.chamfer??1.4,cU=Math.min(1.1,hn*.12);   // bevel on body and roof edges
  const mR=wn(0,1,0),mL=wn(0,-1,0),mUp=wn(0,0,1),lit=night&&P.litGlass;
  const glass=(pts,mul)=>{if(lit)emitLevel=200;fp(pts,lit?GLASS_LIT:GLASS,mul,.5);emitLevel=0;};
  const pts=P.pts,n=pts.length;
  for(let i=0;i<n-1;i++){
    const x0=pts[i][0]*L,z0=pts[i][1],x1=pts[i+1][0]*L,z1=pts[i+1][1];
    const cabin=Math.max(z0,z1)>belt+.01,bed=P.bed&&P.bed.includes(i),flat=Math.abs(x1-x0)>.01;
    for(const s of[-1,1]){
      const m=s>0?mR:mL,out=s*cly>hw;
      if(flat&&(out||bed)){
        const t0=cabin?Math.min(z0,belt):(bed?z0:z0-cL),t1=cabin?Math.min(z1,belt):(bed?z1:z1-cL);
        fp([at(x0,s*hw,bot),at(x1,s*hw,bot),at(x1,s*hw,t1),at(x0,s*hw,t0)],body,out?m:m*.6);
      }
      if(flat&&!cabin&&!bed&&(s*cly-hw)+(clz-Math.max(z0,z1)+cL)>0)
        fp([at(x0,s*hw,z0-cL),at(x1,s*hw,z1-cL),at(x1,s*(hw-cL),z1),at(x0,s*(hw-cL),z0)],body,wn(0,s*.7,.7));
      if(cabin&&flat){
        const u0=Math.max(belt,z0-cU),u1=Math.max(belt,z1-cU);
        if(s*cly>hn){
          fp([at(x0,s*hn,belt),at(x1,s*hn,belt),at(x1,s*hn,u1),at(x0,s*hn,u0)],body,m);
          if(P.side.includes(i)){const g0=belt+(P.gb??.6),g1=Math.min(z0,z1)-Math.max(P.gt??1.2,cU+.3),yy=s*(hn+.15);if(g1>g0)glass([at(x0+.8,yy,g0),at(x1-.8,yy,g0),at(x1-.8,yy,g1),at(x0+.8,yy,g1)],m*1.05);}
        }
        if((s*cly-hn)+(clz-Math.max(z0,z1)+cU)>0)fp([at(x0,s*hn,u0),at(x1,s*hn,u1),at(x1,s*(hn-cU),z1),at(x0,s*(hn-cU),z0)],body,wn(0,s*.7,.7));
        if(hn<hw&&clz>belt)fp([at(x0,s*hn,belt),at(x1,s*hn,belt),at(x1,s*hw,belt),at(x0,s*hw,belt)],body,mUp);
      }
    }
    if(bed){fp([at(x0,-hw+1,7.5),at(x1,-hw+1,7.5),at(x1,hw-1,7.5),at(x0,hw-1,7.5)],TRIM,mUp);continue;}
    const tx=x1-x0,tz=z1-z0,tl=Math.hypot(tx,tz)||1,nxl=-tz/tl,nzl=tx/tl;
    if(nxl*(clx-x0)+nzl*(clz-z0)>0){
      const wd=cabin?hn-cU:hw-cL,quad=[at(x0,-wd,z0),at(x1,-wd,z1),at(x1,wd,z1),at(x0,wd,z0)];
      if(P.glass.includes(i))glass(quad,wn(nxl,0,nzl)*1.1);else fp(quad,body,wn(nxl,0,nzl));
    }
  }
  // End caps follow the bevelled outline (split at the belt line where the glasshouse narrows).
  const cap=(x,zt,m,frontGlass)=>{
    if(zt<=belt+.01){fp([at(x,hw,bot),at(x,-hw,bot),at(x,-hw,zt-cL),at(x,-hw+cL,zt),at(x,hw-cL,zt),at(x,hw,zt-cL)],body,m);return;}
    fp([at(x,hw,bot),at(x,-hw,bot),at(x,-hw,belt),at(x,hw,belt)],body,m);
    fp([at(x,hn,belt),at(x,-hn,belt),at(x,-hn,zt-cU),at(x,-hn+cU,zt),at(x,hn-cU,zt),at(x,hn,zt-cU)],body,m);
    if(frontGlass)glass([at(x+.2,-hn+1.2,belt-3),at(x+.2,hn-1.2,belt-3),at(x+.2,hn-1.2,zt-1.5),at(x+.2,-hn+1.2,zt-1.5)],m*1.1);
  };
  const xr=pts[0][0]*L,zr=pts[0][1],xf=pts[n-1][0]*L,zf=pts[n-1][1];
  if(clx<xr)cap(xr,zr,wn(-1,0,0),false);
  if(clx>xf)cap(xf,zf,wn(1,0,0),!!P.frontGlass);
  return Object.assign(F,{mR,mL});
}
function vehicleLights(at,xf,xr,W,f0,f1,r0,r1,night){
  emitLevel=night?255:0;
  for(const s of[-1,1])fp([at(xf,s*W*.38,f0),at(xf,s*W*.18,f0),at(xf,s*W*.18,f1),at(xf,s*W*.38,f1)],night?'#fff4d0':'#e9e1bb',1,.8);
  emitLevel=night?170:0;
  for(const s of[-1,1])fp([at(xr,s*W*.42,r0),at(xr,s*W*.22,r0),at(xr,s*W*.22,r1),at(xr,s*W*.42,r1)],night?'#ff5040':'#a84a3e',1,.8);
  emitLevel=0;
}
function drawWheel(F,lx,side,hw,r,wid){
  const A=F.at(lx,side*(hw-wid+.6),r),B=F.at(lx,side*(hw+.6),r);
  prismW(A,B,r,r,20,F.f,TIRE,null,0,true);
  if(side*F.cly>hw){
    const o=side*.4,B2={x:B.x+F.r[0]*o,y:B.y+F.r[1]*o,z:B.z+F.r[2]*o};
    prismW(B,B2,r*.6,r*.5,16,F.f,HUB,null,0,true);
  }
}
function drawVehicleSimple(v,F,L,W,night){
  localBox(F,0,0,L,W,2,12,v.color);
  if(v.type==='bus')localBox(F,0,0,L*.96,W*.96,12,34,v.color);
  else if(v.type==='truck'){localBox(F,-L*.17,0,L*.66,W*.95,6,40,'#a9b4b2');localBox(F,L*.33,0,L*.3,W*.95,12,30,v.color);}
  else{const top=v.type==='van'?25:v.type==='pickup'?18:v.type==='sport'?13.5:15;localBox(F,-L*.04,0,L*.42,W*.8,12,top,'#2d4651');}
  vehicleLights(F.at,L/2+.5,-L/2-.5,W,6,9,6,9,night);
}
function drawPlane(v,night){
  const z=groundZ(v.x,v.y)+v.alt,body=rgbaColor(v.color),F=vehicleFrame(v,z),B=drawProfileBody(v,PROFILES.plane,72,10,F,body,night),at=F.at;
  localBox(F,4,0,20,98,8.5,10.2,'#d8dfe0');
  localBox(F,4,-30,20.4,6,8.4,10.3,'#c0473b');localBox(F,4,30,20.4,6,8.4,10.3,'#c0473b');
  localBox(F,-31,0,8,30,11,12,'#d0d8d8');
  fp([at(-36,0,12),at(-26,0,12.5),at(-31,0,27),at(-36.5,0,27)],body,F.cly>0?B.mR:B.mL);
  emitLevel=night?255:0;
  localBox(F,5,-49.5,3,2,8,10.5,night?'#ff4a3a':'#a84a3e');localBox(F,5,49.5,3,2,8,10.5,night?'#4aff7a':'#4a8a5a');
  emitLevel=0;
  localBox(F,37,0,3,4,9,13,'#30383b');
  if(v===currentVehicle||Math.abs(v.speed)>2){
    const disc=[];for(let k=0;k<20;k++){const a=k/20*Math.PI*2;disc.push(at(38.6,Math.cos(a)*11,11+Math.sin(a)*11));}
    deferredTrans.push(()=>fp(disc,'rgba(40,44,46,.28)'));
  }else{
    fp([at(38.6,-11,10.4),at(38.6,11,10.4),at(38.6,11,11.6),at(38.6,-11,11.6)],TRIM);
    fp([at(38.6,-.6,0),at(38.6,.6,0),at(38.6,.6,22),at(38.6,-.6,22)],TRIM);
  }
  if(v.alt<25)for(const[lx,ly]of[[22,0],[-2,-9],[-2,9]]){localBox(F,lx,ly,1.2,1.2,2,5,'#4a5054');localBox(F,lx,ly,4,1.8,0,3.2,'#181c1e');}
}
function drawTowTruck(v,F,L,W,night){
  const body=rgbaColor(v.damage>.6?shade(v.color,.7):v.color);
  localBox(F,0,0,L*.98,W*.72,3,6.5,'#22282a');
  localBox(F,-L*.24,0,L*.52,W*.96,6.5,10,'#3a3f42','#4a5054',T.metal,64/24);           // rear deck
  localBox(F,-L*.02,0,L*.05,W*.9,6.5,22,'#3a3f42');                                     // headboard
  const B=drawProfileBody(v,PROFILES.tow,L,W,F,body,night),at=F.at;
  // crane boom from the deck out over the tail, with a cable and hook
  const b0=at(-L*.06,0,12),b1=at(-L*.47,0,23),hk=at(-L*.5,0,9);
  prismW(b0,b1,1.6,1.1,6,F.r,'#c9a23a');
  prismW(b1,hk,.25,.25,4,F.r,'#2a2d30');
  localBox(F,-L*.5,0,2.2,6,7,9.5,'#2a2d30');
  // roof light bar, flashing amber while on a call
  const flash=v.service&&Math.sin(elapsed*11)>0;
  localBox(F,L*.16,0,4,W*.7,26,27.2,'#22282a');
  emitLevel=v.service||night?255:0;
  for(const s of[-1,1])localBox(F,L*.16,s*W*.22,3.4,W*.24,27.2,29,(s>0)===flash&&v.service?'#ffb21f':'#7a5410');
  emitLevel=0;
  localBox(F,L/2-1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(B.clx>L/2)fp([at(L/2+.45,-W*.14,7),at(L/2+.45,W*.14,7),at(L/2+.45,W*.14,10),at(L/2+.45,-W*.14,10)],TRIM,1,.6);
  vehicleLights(at,L/2+.45,-L/2-.45,W,6.5,10,7,10,night);
  for(const s of[-1,1])localBox(F,L*.34,s*(W/2+1.1),1.3,1.9,17,18.6,body);
  for(const lx of PROFILES.tow.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,4.6,4);
}
function drawVehicle(v,night,c,near){
  if(v.type==='plane'){drawPlane(v,night);return;}
  const sp=TYPES[v.type],L=sp.length,W=sp.width,fresh=v.attT>=frameNo-1,base=fresh?vehBaseRaw(v):groundZ(v.x,v.y);
  const F=vehicleFrame(fresh?v:{x:v.x,y:v.y,a:v.a},base);
  if(!near){drawVehicleSimple(v,F,L,W,night);return;}
  if(v.type==='tow'){drawTowTruck(v,F,L,W,night);return;}
  const P=PROFILES[v.type],body=rgbaColor(v.damage>.6?shade(v.color,.7):v.color),truck=v.type==='truck';
  if(truck){localBox(F,0,0,L*.98,W*.7,3,6.5,'#22282a');localBox(F,-L*.17,0,L*.66,W*.96,6.5,40,'#a9b4b2','#bcc5c2',T.metal,64/24);}
  const B=drawProfileBody(v,P,L,W*(truck?.94:1),F,body,night),at=F.at;
  localBox(F,L/2-1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(!truck)localBox(F,-L/2+1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(B.clx>L/2)fp([at(L/2+.45,-W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[1]),at(L/2+.45,-W*.14,P.lz[1])],TRIM,1,.6);
  if(B.clx<-L/2)fp([at(-L/2-.45,-2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[3]-.1),at(-L/2-.45,-2.6,P.lz[3]-.1)],PLATE,1,.6);
  vehicleLights(at,L/2+.45,-L/2-.45,W,P.lz[0],P.lz[1],P.lz[2],P.lz[3],night);
  const mz=v.type==='bus'?20:P.belt;
  for(const s of[-1,1])localBox(F,P.mirror*L,s*(W/2+1.1),1.3,1.9,mz+.9,mz+2.4,v.type==='bus'?'#22282a':body);
  if(v.type==='bus'&&B.clx>L/2){emitLevel=night?255:0;fp([at(L/2+.5,-W*.3,29.5),at(L/2+.5,W*.3,29.5),at(L/2+.5,W*.3,31.6),at(L/2+.5,-W*.3,31.6)],night?'#ffb347':'#c98b2a',1,.9);emitLevel=0;}
  for(const lx of P.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,P.wheel,4);
}
// ---- stunt ramps ------------------------------------------------------------------
function drawRamp(r,c){
  const b=r.corners.map(p=>({x:p.x,y:p.y,z:surfZ(p.x,p.y)})),t1={...b[1],z:b[1].z+r.height},t2={...b[2],z:b[2].z+r.height};
  const dx=c.x-r.x,dy=c.y-r.y,clx=dx*r.ca+dy*r.sa,cly=-dx*r.sa+dy*r.ca,tl=Math.hypot(r.len,r.height),nlx=-r.height/tl,nlz=r.len/tl;
  worldPolyT([{...b[0],u:0,v:0},{...t1,u:tl,v:0},{...t2,u:tl,v:r.wid},{...b[3],u:0,v:r.wid}],'#c9a440',shadeN(r.ca*nlx,r.sa*nlx,nlz),T.metal,.5,64/90,64/40);
  if(cly<-r.wid/2)worldPolyT([b[0],b[1],t1],'#8e8a7c',shadeN(r.sa,-r.ca,0),T.concrete,0,64/40,64/40);
  if(cly>r.wid/2)worldPolyT([b[3],b[2],t2],'#8e8a7c',shadeN(-r.sa,r.ca,0),T.concrete,0,64/40,64/40);
  if(clx>r.len/2){
    const m=shadeN(r.ca,r.sa,0);
    for(let i=0;i<10;i++){
      const s0=i/10,s1=(i+1)/10,P=s=>({x:b[1].x+(b[2].x-b[1].x)*s,y:b[1].y+(b[2].y-b[1].y)*s,z:b[1].z+(b[2].z-b[1].z)*s});
      const p0=P(s0),p1=P(s1);
      worldPolyT([p0,p1,{...p1,z:p1.z+r.height},{...p0,z:p0.z+r.height}],i&1?'#22252a':'#e0b640',m,null,0);
    }
  }
  for(let i=0;i<8;i++){                                           // hazard chevrons painted on the lip
    const s0=i/8,s1=s0+1/16,P=(s,back)=>{const x=t1.x+(t2.x-t1.x)*s-r.ca*back,y=t1.y+(t2.y-t1.y)*s-r.sa*back;return{x,y,z:surfZ(x,y)+rampHeight(x,y)+.15};};
    fp([P(s0,0),P(s1,0),P(s1,10),P(s0,10)],'#1f2226',shadeN(r.ca*nlx,r.sa*nlx,nlz),.8);
  }
}
// People: jointed low-poly figures. Thighs/shins and upper/lower arms are tapered
// prisms driven by the walk cycle (knees and elbows bend), with an ellipsoid head,
// hair, eyes, hands and shoes. Three levels of detail by distance.
const SHOES=['#1f2326','#e8e4da','#5a3b28','#2c3e57'];
function drawPed(p,lod){
  if(p.scale===undefined){
    const h=k=>hash3(p.ri*131+k,Math.round(p.phase*1000),Math.round(p.speed*100));
    p.scale=.92+h(1)*.16;p.build=.9+h(2)*.24;p.longHair=h(3)<.38;p.sleeve=h(4)<.55;p.shoe=SHOES[Math.floor(h(5)*4)];
  }
  const base=groundZ(p.x,p.y),ca=Math.cos(p.a),sa=Math.sin(p.a);
  if(lod===0){worldBox(p,p.a,4.2,6,base,base+8.5,p.pants);worldBox(p,p.a,4,6.6,base+8.5,base+15,p.shirt);worldBox(p,p.a,3.4,3.4,base+15.3,base+18.8,p.skin,p.hair);return;}
  const sc=p.scale,bw=p.build,fw=[ca,sa,0],rt=[-sa,ca,0],hi=lod===2,n=hi?8:6;
  const L=(lx,ly,lz)=>({x:p.x+(ca*lx-sa*ly)*sc,y:p.y+(sa*lx+ca*ly)*sc,z:base+lz*sc});
  const run=p.panic>0?1.5:1,ph=p.phase,sw=Math.sin(ph)*.42*run,bob=Math.abs(Math.cos(ph))*.35*run;
  for(const s of[-1,1]){
    const a=s*sw,b=a-(.12+.55*Math.max(0,-s*Math.cos(ph))*run);
    const hip=[0,s*1.35*bw,9.4+bob],knee=[Math.sin(a)*4.4,hip[1],hip[2]-Math.cos(a)*4.4],foot=[knee[0]+Math.sin(b)*4.4,hip[1],knee[2]-Math.cos(b)*4.4];
    prismW(L(...hip),L(...knee),1.3*bw,1.05,n,rt,p.pants);
    prismW(L(...knee),L(...foot),1.02,.78,n,rt,p.pants);
    if(hi)prismW(L(foot[0]-.7,foot[1],foot[2]+.1),L(foot[0]+2.3,foot[1],foot[2]+.1),.75,.68,7,[0,0,1],p.shoe,null,0,true,1.1);
  }
  prismW(L(0,0,8.6+bob),L(0,0,10.4+bob),2.35*bw,2.45*bw,n+2,rt,p.pants,null,0,false,.62);
  prismW(L(0,0,10.2+bob),L(.1,0,15.4+bob),2.4*bw,3.2*bw,n+2,rt,p.shirt,null,0,true,.58);
  prismW(L(.1,0,15.3+bob),L(.15,0,16.6+bob),.72,.68,n,rt,p.skin);
  for(const s of[-1,1]){
    const a=-s*sw*.85,e=.3+.25*run,sh=[0,s*3.45*bw,14.9+bob];
    const el=[Math.sin(a)*3.6,sh[1]+s*.3,sh[2]-Math.cos(a)*3.6],ha=[el[0]+Math.sin(a+e)*3.3,el[1]+s*.1,el[2]-Math.cos(a+e)*3.3];
    prismW(L(...sh),L(...el),.95,.78,n,rt,p.shirt);
    prismW(L(...el),L(...ha),.72,.58,n,rt,p.sleeve?p.shirt:p.skin);
    if(hi)ellipsoidW(L(ha[0]+Math.sin(a+e)*.5,ha[1],ha[2]-Math.cos(a+e)*.5),fw,rt,.62*sc,.48*sc,.78*sc,7,3,p.skin);
  }
  const H=L(.2,0,18.15+bob),hu=hi?14:9,hv=hi?9:4;
  ellipsoidW(H,fw,rt,1.7*sc,1.55*sc,2*sc,hu,hv,p.skin);
  const Hb={x:H.x-fw[0]*.18*sc,y:H.y-fw[1]*.18*sc,z:H.z+.12*sc};
  ellipsoidW(Hb,fw,rt,1.84*sc,1.7*sc,2.12*sc,hu,2,p.hair,.42,Math.PI/2);
  ellipsoidW(Hb,fw,rt,1.84*sc,1.7*sc,2.12*sc,hi?9:6,hi?4:3,p.hair,p.longHair?-1.25:-.55,.5,Math.PI*.55,Math.PI*1.45);
  if(hi){
    const c=activeCamera;
    if((c.x-H.x)*fw[0]+(c.y-H.y)*fw[1]>0)for(const s of[-1,1]){
      const e=L(.2+1.6,s*.52,18.4+bob),w=.17*sc,hh=.13*sc;
      fp([{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z+hh},{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z+hh}],'#2a2420',1,.6);
    }
    prismW(L(.2+1.5,0,18.05+bob),L(.2+2.05,0,17.75+bob),.34,.14,6,[0,0,1],shade(p.skin,.88));
  }
}
function groundPoly(pts2,offset,color,bias){worldPoly(pts2.map(p=>({x:p.x,y:p.y,z:groundZ(p.x,p.y)+offset})),color,null,1,bias);}
function lightPool(x,y,r,level){
  const pts=[];for(let i=0;i<16;i++){const a=i/16*Math.PI*2;pts.push({x:x+Math.cos(a)*r,y:y+Math.sin(a)*r});}
  emitLevel=level;groundPoly(pts,.5,'rgba(255,220,160,.06)',1.5);emitLevel=0;
}
function headlightPool(v,night){
  const sp=TYPES[v.type],L=sp.length,W=sp.width,ca=Math.cos(v.a),sa=Math.sin(v.a),at=(lx,ly)=>({x:v.x+ca*lx-sa*ly,y:v.y+sa*lx+ca*ly});
  for(const[spread,lev]of[[1,34],[.55,40]]){
    const sl=[[L/2,W*.42*spread],[L/2+30,W*.95*spread],[L/2+70,W*1.6*spread],[L/2+115,W*2.1*spread],[L/2+165,W*2.5*spread]];
    for(let i=0;i<4;i++){const[l0,w0]=sl[i],[l1,w1]=sl[i+1];emitLevel=Math.round(lev*(1-i*.22)*night);groundPoly([at(l0,-w0),at(l1,-w1),at(l1,w1),at(l0,w0)],.5,'rgba(255,240,200,.04)',1.5);}
  }
  emitLevel=0;
}
function blobShadow(x,y,a,L,W,color){
  const ca=Math.cos(a),sa=Math.sin(a),pts=[],hl=L/2+1.5,hw=W/2+1.5,cr=Math.min(hl,hw)*.45;
  const corners=[[hl-cr,hw],[-hl+cr,hw],[-hl,hw-cr],[-hl,-hw+cr],[-hl+cr,-hw],[hl-cr,-hw],[hl,-hw+cr],[hl,hw-cr]];
  for(const[lx,ly]of corners)pts.push({x:x+ca*lx-sa*ly,y:y+sa*lx+ca*ly});
  groundPoly(pts,.35,color,1.5);
}
function drawObjects(c){
  const night=env.night>.3,dist2=(x,y)=>(x-c.x)**2+(y-c.y)**2;
  for(const b of buildings){
    const x=b.x+b.w/2,y=b.y+b.h/2,rad=Math.max(b.w,b.h),d2=dist2(x,y);
    if(!inFrustum(x,y,rad)||d2>(DRAW_FAR+rad)**2)continue;
    drawBuilding(b,c,night,d2<1500*1500);
  }
  for(const t of trees){const d2=dist2(t.x,t.y);if(inFrustum(t.x,t.y,90)&&d2<6800*6800)drawTree(t,c,d2<1700*1700);}
  for(const l of lamps)if(inFrustum(l.x,l.y,40)&&dist2(l.x,l.y)<4200*4200)drawLamp(l,c,night);
  for(const r of RAMPS)if(inFrustum(r.x,r.y,r.rad)&&dist2(r.x,r.y)<5600*5600)drawRamp(r,c);
  for(const v of vehicles){
    // In third-person the occupied vehicle is ordinary world geometry. In
    // first-person its cockpit is supplied by the view overlay instead.
    if((cameraMode==='first'&&v===currentVehicle)||(riding&&tow&&v===tow.truck&&cameraMode==='first'))continue;
    const d2=dist2(v.x,v.y);if(inFrustum(v.x,v.y,150)&&d2<7000*7000)drawVehicle(v,night,c,d2<1050*1050);
  }
  for(const p of peds){const d2=dist2(p.x,p.y);if(inFrustum(p.x,p.y,20)&&d2<3000*3000)drawPed(p,d2<360*360?2:d2<850*850?1:0);}
  // Draw the local character as a real world-space figure in third-person.
  if(cameraMode==='third'&&!currentVehicle&&!riding&&inFrustum(localAvatar.x,localAvatar.y,28))drawPed(localAvatar,2);
  // Network peers are replicated actors. Their transforms come from the room;
  // local rendering smooths the snapshots between server updates.
  for(const p of remotePlayers.values()){
    const d2=dist2(p.x,p.y);if(!inFrustum(p.x,p.y,100)||d2>4400*4400)continue;
    if(p.mode==='vehicle'&&TYPES[p.vehicleType]){
      if(p.vehicleId&&vehicles.some(v=>v.netId===p.vehicleId))continue;
      const v={type:p.vehicleType,x:p.x,y:p.y,a:p.a,speed:p.speed,alt:p.alt,z:groundZ(p.x,p.y),surf:0,damage:p.damage||0,steer:0,vx:0,vy:0,air:false,pitch:0,roll:0};
      drawVehicle(v,night,c,d2<1050*1050);
    }else drawPed(p,d2<360*360?2:d2<850*850?1:0);
  }
}
function drawTranslucent(c){
  const n=env.night,dist2=(x,y)=>(x-c.x)**2+(y-c.y)**2;
  for(const v of vehicles){
    if(dist2(v.x,v.y)>1500*1500||!inFrustum(v.x,v.y,120))continue;
    const sp=TYPES[v.type];
    if(v.type==='plane'){if(v.alt<120)blobShadow(v.x,v.y,v.a,54,v.alt<20?80:50,v.alt<20?'rgba(8,12,14,.26)':'rgba(8,12,14,.14)');}
    else blobShadow(v.x,v.y,v.a,sp.length,sp.width,'rgba(8,12,14,.34)');
  }
  for(const p of peds)if(dist2(p.x,p.y)<800*800&&inFrustum(p.x,p.y,20))blobShadow(p.x,p.y,p.a,4,5,'rgba(8,12,14,.26)');
  if(cameraMode==='third'&&!currentVehicle&&!riding&&dist2(localAvatar.x,localAvatar.y)<800*800&&inFrustum(localAvatar.x,localAvatar.y,22))blobShadow(localAvatar.x,localAvatar.y,localAvatar.a,4,5,'rgba(8,12,14,.30)');
  for(const p of remotePlayers.values())if(dist2(p.x,p.y)<700*700&&inFrustum(p.x,p.y,30))blobShadow(p.x,p.y,p.a,p.mode==='vehicle'?TYPES[p.vehicleType]?.length||12:4,p.mode==='vehicle'?TYPES[p.vehicleType]?.width||6:5,'rgba(8,12,14,.30)');
  if(n>.2){
    for(const l of lamps){
      if(!inFrustum(l.x,l.y,60)||dist2(l.x,l.y)>1100*1100)continue;
      const hx=l.x+l.dx*12,hy=l.y+l.dy*12;lightPool(hx,hy,48,Math.round(55*n));lightPool(hx,hy,26,Math.round(70*n));
    }
    for(const v of vehicles){
      if(v.type==='plane'||!(v.ai||v===currentVehicle))continue;
      if(dist2(v.x,v.y)>1500*1500||!inFrustum(v.x,v.y,200))continue;
      headlightPool(v,n);
    }
  }
  drawParticles(c);
  for(const f of deferredTrans)f();
  if(job.state==='active'){
    const t=job.target,base=groundZ(t.x,t.y);
    emitLevel=200;
    worldBox(t,elapsed*.6,26,26,base+4,base+420,'rgba(245,197,107,.26)','rgba(255,220,140,.35)');
    const ring=[];for(let i=0;i<16;i++){const a=i/16*Math.PI*2;ring.push({x:t.x+Math.cos(a)*62,y:t.y+Math.sin(a)*62});}
    groundPoly(ring,.6,'rgba(245,197,107,.30)',1.5);
    emitLevel=0;
  }
}

// ---- sky, sun, mountains, overlays -------------------------------------------
function setupFrameLighting(){
  const s=env.sunDir;
  if(s[2]>-.02){SL=s;AMB=.6;DIF=.5*smooth01(s[2]/.18);}
  else{SL=[-s[0],-s[1],-s[2]];AMB=.72;DIF=.2;}
  pixWorld=cw/(frameFocal*depthW);
  texNightEmit=smooth01((env.night-.3)/.4);
  deferredTrans=[];
}
function skyPoint(dir,c){
  const r=-dir[0]*c.sin+dir[1]*c.cos,d=dir[0]*c.cos+dir[1]*c.sin;if(d<=.05)return null;
  return{x:cw/2+r/d*frameFocal,y:frameHorizon-dir[2]/d*frameFocal};
}
function drawSunMoon(c){
  const s=env.sunDir;
  if(s[2]>-.08){
    const p=skyPoint(s,c);if(!p)return;
    const warm=env.dusk,glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,190);
    glow.addColorStop(0,`rgba(255,${(236-50*warm)|0},${(200-90*warm)|0},${(.42*(.4+.6*env.day+warm*.4)).toFixed(3)})`);glow.addColorStop(1,'rgba(255,220,180,0)');
    ctx.fillStyle=glow;ctx.fillRect(p.x-190,p.y-190,380,380);
    ctx.fillStyle=`rgb(255,${(246-60*warm)|0},${(222-110*warm)|0})`;ctx.beginPath();ctx.arc(p.x,p.y,13,0,Math.PI*2);ctx.fill();
  }else{
    const p=skyPoint([-s[0],-s[1],-s[2]],c);if(!p)return;
    const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,90);glow.addColorStop(0,'rgba(200,215,255,.16)');glow.addColorStop(1,'rgba(200,215,255,0)');
    ctx.fillStyle=glow;ctx.fillRect(p.x-90,p.y-90,180,180);
    ctx.fillStyle='#e6ecf5';ctx.beginPath();ctx.arc(p.x,p.y,10,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='rgba(150,162,185,.35)';ctx.beginPath();ctx.arc(p.x-3,p.y-2,3,0,Math.PI*2);ctx.arc(p.x+4,p.y+3,2,0,Math.PI*2);ctx.fill();
  }
}
// Distant ranges ring the city on every side except the sea to the east.
function drawMountains(c){
  const layers=[{D:11000,k:1,col:mix3(env.hor,env.top,.22),seed:0},{D:7000,k:.75,col:mix3(env.fog,mix3(env.top,[40,52,58],.5),.38),seed:2.3}];
  for(const Ly of layers){
    ctx.fillStyle=rgbStr(Ly.col);ctx.beginPath();ctx.moveTo(0,frameHorizon+2);
    for(let x=0;x<=cw+8;x+=8){
      const az=c.yaw+Math.atan((x-cw/2)/frameFocal);
      let h=230+130*Math.sin(3*az+1+Ly.seed)+80*Math.sin(7*az+.4+Ly.seed)+40*Math.sin(17*az+2)+18*Math.sin(41*az+Ly.seed);
      h*=Ly.k*smooth01((Math.abs(angleWrap(az))-.35)/.9);
      ctx.lineTo(x,frameHorizon-Math.max(0,h)*frameFocal/Ly.D);
    }
    ctx.lineTo(cw,frameHorizon+2);ctx.closePath();ctx.fill();
  }
}
function drawSky(c){
  const sky=ctx.createLinearGradient(0,frameHorizon-ch*.75,0,frameHorizon);
  sky.addColorStop(0,rgbStr(env.top));sky.addColorStop(1,rgbStr(env.hor));
  ctx.fillStyle=sky;ctx.fillRect(0,0,cw,Math.max(0,frameHorizon+2));
  if(env.night>.35){
    const a=(env.night-.35)/.65;
    for(const s of stars){
      const rel=angleWrap(s.az-c.yaw),cr=Math.cos(rel);if(cr<.2)continue;
      const x=cw/2+Math.tan(rel)*frameFocal,y=frameHorizon-Math.tan(s.el)/cr*frameFocal;
      if(x<0||x>cw||y<0||y>frameHorizon-6)continue;
      ctx.fillStyle=`rgba(235,240,255,${(a*(.55+.45*Math.sin(elapsed*2+s.tw))).toFixed(3)})`;ctx.fillRect(x,y,s.s,s.s);
    }
  }
  drawSunMoon(c);
  drawMountains(c);
  const ground=ctx.createLinearGradient(0,frameHorizon,0,ch);
  ground.addColorStop(0,rgbStr(env.fog));ground.addColorStop(1,rgbStr(env.ground));
  ctx.fillStyle=ground;ctx.fillRect(0,frameHorizon,cw,ch-frameHorizon);
}
function drawClouds(){
  const t=mix3([60,70,95],[244,249,241],env.day);
  ctx.fillStyle=`rgba(${t[0]|0},${t[1]|0},${t[2]|0},.12)`;
  for(let i=0;i<5;i++){const x=((i*271+elapsed*4)%(cw+240))-120,y=frameHorizon-ch*.3+(i%3)*ch*.055;if(y>frameHorizon)continue;ctx.beginPath();ctx.ellipse(x,y,50+i*8,8+i%2*4,0,0,Math.PI*2);ctx.fill();}
}
function drawMechanicLabels(c){
  ctx.save();ctx.font='800 10px ui-sans-serif,system-ui';ctx.textAlign='center';
  for(const m of MECHANICS){
    const b=m.building,dx=m.cx-c.x,dy=m.cy-c.y,d=dx*c.cos+dy*c.sin,dd=Math.hypot(dx,dy);if(d<PROJECTION_NEAR||dd>700)continue;
    const z=b.base+48,sx=cw/2+(-dx*c.sin+dy*c.cos)*frameFocal/d,sy=frameHorizon-(z-c.z)*frameFocal/d;if(sx<-80||sx>cw+80||sy<0||sy>ch)continue;
    const a=clamp((700-dd)/200,0,1),label='🔧 '+m.name,w=ctx.measureText(label).width+18;
    ctx.globalAlpha=a;ctx.fillStyle='rgba(18,64,42,.88)';ctx.fillRect(sx-w/2,sy-11,w,20);ctx.fillStyle='#e9f7ee';ctx.fillText(label,sx,sy+3);
  }
  ctx.restore();
}
function drawJobMarker(c){
  if(job.state!=='active')return;
  const t=job.target,z=terrainHeight(t.x,t.y)+70,dx=t.x-c.x,dy=t.y-c.y,r=-dx*c.sin+dy*c.cos,d=dx*c.cos+dy*c.sin;
  const meters=Math.round(Math.hypot(dx,dy)*WORLD_TO_METERS);
  let sx=0,sy=0,on=false;
  if(d>PROJECTION_NEAR){sx=cw/2+r*frameFocal/d;sy=frameHorizon-(z-c.z)*frameFocal/d;on=sx>30&&sx<cw-30&&sy>70&&sy<ch-140;}
  ctx.save();ctx.font='800 10px ui-sans-serif,system-ui';ctx.textAlign='center';
  if(on){
    ctx.translate(sx,sy);ctx.fillStyle='rgba(245,197,107,.95)';ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(8,0);ctx.lineTo(0,9);ctx.lineTo(-8,0);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(8,14,22,.75)';ctx.fillRect(-24,13,48,15);ctx.fillStyle='#f5c56b';ctx.fillText(`${meters} m`,0,24);
  }else{
    ctx.translate(cw/2,98);ctx.rotate(Math.atan2(r,d));
    ctx.fillStyle='rgba(245,197,107,.95)';ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(10,4);ctx.lineTo(0,-1);ctx.lineTo(-10,4);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
function drawFirstPersonOverlay(c){
  if(cameraMode==='third'){
    const cx=cw/2,cy=ch/2;
    const vignette=ctx.createRadialGradient(cx,cy,Math.min(cw,ch)*.28,cx,cy,Math.max(cw,ch)*.78);
    vignette.addColorStop(.55,'rgba(0,0,0,0)');vignette.addColorStop(1,`rgba(0,0,0,${(.22+shake*.2).toFixed(3)})`);
    ctx.fillStyle=vignette;ctx.fillRect(0,0,cw,ch);
    return;
  }
  const currentVehicle=viewVeh(),isPlane=currentVehicle&&currentVehicle.type==='plane';
  if(currentVehicle){
    const g=ctx.createLinearGradient(0,ch*.78,0,ch);g.addColorStop(0,'rgba(10,17,21,0)');g.addColorStop(.28,'rgba(9,15,19,.86)');g.addColorStop(1,'#080d11');
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,ch);ctx.lineTo(0,ch*.91);ctx.quadraticCurveTo(cw*.5,ch*.74,cw,ch*.91);ctx.lineTo(cw,ch);ctx.fill();
    const glow=env.night>.3?'rgba(255,190,110,.85)':'rgba(139,180,175,.75)';
    if(isPlane){
      ctx.strokeStyle='rgba(32,45,50,.96)';ctx.lineWidth=Math.max(12,cw*.018);ctx.beginPath();ctx.moveTo(cw*.08,ch);ctx.lineTo(cw*.16,ch*.13);ctx.moveTo(cw*.92,ch);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.strokeStyle='rgba(160,184,185,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cw*.16,ch*.13);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.fillStyle='#18272c';ctx.fillRect(cw*.28,ch*.91,cw*.44,ch*.09);
      ctx.fillStyle=env.night>.3?glow:'#7ec5b8';ctx.font='700 11px ui-monospace,monospace';ctx.textAlign='center';
      ctx.fillText(`ALT ${String(Math.round(currentVehicle.alt*WORLD_TO_METERS)).padStart(2,'0')}M   SPD ${String(Math.round(Math.abs(currentVehicle.speed)*KMH_PER_WORLD_SPEED)).padStart(3,'0')}   HDG ${String(Math.round(((currentVehicle.a*180/Math.PI)+450)%360)).padStart(3,'0')}`,cw*.5,ch*.965);ctx.textAlign='left';
    }else{
      ctx.fillStyle='rgba(15,23,27,.96)';ctx.beginPath();ctx.moveTo(cw*.25,ch);ctx.lineTo(cw*.34,ch*.88);ctx.quadraticCurveTo(cw*.5,ch*.82,cw*.66,ch*.88);ctx.lineTo(cw*.75,ch);ctx.fill();
      if(!riding){ctx.save();ctx.translate(cw*.5,ch*.965);ctx.rotate(currentVehicle.steer*.6);
      ctx.strokeStyle='#11191d';ctx.lineWidth=Math.max(10,cw*.012);ctx.beginPath();ctx.arc(0,0,Math.min(76,cw*.09),Math.PI*1.12,Math.PI*1.88);ctx.stroke();
      ctx.strokeStyle='rgba(160,181,182,.4)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,Math.min(65,cw*.078),Math.PI*1.12,Math.PI*1.88);ctx.stroke();ctx.restore();}
      ctx.fillStyle=glow;ctx.font='700 10px ui-monospace,monospace';ctx.textAlign='center';ctx.fillText(`${Math.round(Math.abs(currentVehicle.speed)*KMH_PER_WORLD_SPEED)} KM/H`,cw*.5,ch*.925);ctx.textAlign='left';
    }
  }else{
    const arm=ctx.createLinearGradient(0,ch*.82,0,ch);arm.addColorStop(0,'#324d5a');arm.addColorStop(1,'#172a35');
    const sway=Math.sin(footBobTime)*Math.min(1,Math.hypot(player.vx,player.vy)/30)*6;
    ctx.fillStyle=arm;ctx.beginPath();ctx.moveTo(0,ch);ctx.lineTo(0,ch*.96);ctx.lineTo(cw*.12,ch*.91+sway);ctx.lineTo(cw*.22,ch);ctx.fill();
    ctx.beginPath();ctx.moveTo(cw,ch);ctx.lineTo(cw,ch*.96);ctx.lineTo(cw*.88,ch*.91-sway);ctx.lineTo(cw*.78,ch);ctx.fill();
  }
  const cx=cw/2,cy=ch*.49;ctx.strokeStyle='rgba(241,247,245,.68)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(cx-6,cy);ctx.lineTo(cx-2,cy);ctx.moveTo(cx+2,cy);ctx.lineTo(cx+6,cy);ctx.moveTo(cx,cy-6);ctx.lineTo(cx,cy-2);ctx.moveTo(cx,cy+2);ctx.lineTo(cx,cy+6);ctx.stroke();
  const vignette=ctx.createRadialGradient(cx,cy,Math.min(cw,ch)*.2,cx,cy,Math.max(cw,ch)*.72);vignette.addColorStop(.5,'rgba(0,0,0,0)');vignette.addColorStop(1,`rgba(0,0,0,${(.33+shake*.25).toFixed(3)})`);ctx.fillStyle=vignette;ctx.fillRect(0,0,cw,ch);
}
// The radar is drawn once into an offscreen world map, then rotated heading-up each frame.
const MAP_SCALE=.25,staticMap=document.createElement('canvas');
staticMap.width=WORLD.w*MAP_SCALE;staticMap.height=WORLD.h*MAP_SCALE;
function buildStaticMap(){
  const g=staticMap.getContext('2d');g.setTransform(MAP_SCALE,0,0,MAP_SCALE,0,0);
  for(let x=0;x<WORLD.w;x+=80)for(let y=0;y<WORLD.h;y+=80){const k=clamp(terrainHeight(x+40,y+40)/300,0,1);g.fillStyle=`rgb(${100+k*55|0},${128+k*32|0},${96+k*18|0})`;g.fillRect(x,y,81,81);}
  g.fillStyle='#315a67';g.beginPath();g.moveTo(riverShoreX(0),0);for(let y=0;y<=WORLD.h;y+=55)g.lineTo(riverShoreX(y),y);g.lineTo(WORLD.w,WORLD.h);g.lineTo(WORLD.w,0);g.closePath();g.fill();
  g.fillStyle='rgba(128,175,117,.95)';for(const p of parks)g.fillRect(p.x,p.y,p.w,p.h);
  g.fillStyle='#a7ad9f';g.fillRect(civic.x,civic.y,civic.w,civic.h);
  g.fillStyle='#8b9692';g.fillRect(airport.x,airport.y,airport.w,airport.h);g.fillStyle='#303a3e';for(const r of RUNWAYS)g.fillRect(r.x,r.y,r.w,r.h);
  g.lineCap='round';g.lineJoin='round';
  for(const r of roadPaths){g.beginPath();r.pts.forEach((p,i)=>i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.strokeStyle='#3f474a';g.lineWidth=r.width;g.stroke();}
  for(const r of roadPaths){g.beginPath();r.pts.forEach((p,i)=>i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.strokeStyle='rgba(225,221,196,.35)';g.lineWidth=5;g.stroke();}
  g.fillStyle='rgba(30,43,47,.72)';for(const b of buildings)g.fillRect(b.x,b.y,b.w,b.h);
  for(const m of MECHANICS){g.fillStyle='#2f9e62';g.fillRect(m.cx-55,m.cy-55,110,110);g.fillStyle='#fff';g.fillRect(m.cx-36,m.cy-10,72,20);g.fillRect(m.cx-10,m.cy-36,20,72);}
  g.fillStyle='#e0b640';for(const r of RAMPS){g.beginPath();r.corners.forEach((p,i)=>i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.closePath();g.fill();}
}
function drawMinimap(){
  const w=mini.width,h=mini.height,t=currentVehicle||player,yaw=currentVehicle?currentVehicle.a:footLookYaw,S=.28,cx=w/2,cy=h*.6,th=-Math.PI/2-yaw;
  mctx.save();mctx.fillStyle='#22302e';mctx.fillRect(0,0,w,h);
  mctx.translate(cx,cy);mctx.rotate(th);mctx.scale(S,S);mctx.translate(-t.x,-t.y);
  mctx.drawImage(staticMap,0,0,WORLD.w,WORLD.h);
  mctx.fillStyle='rgba(235,240,235,.8)';
  for(const v of vehicles){if(v===currentVehicle||Math.abs(v.x-t.x)>900||Math.abs(v.y-t.y)>900)continue;mctx.fillRect(v.x-8,v.y-8,16,16);}
  if(tow){mctx.fillStyle='#ff9a1f';mctx.beginPath();mctx.arc(tow.truck.x,tow.truck.y,26,0,Math.PI*2);mctx.fill();}
  mctx.restore();
  const ct=Math.cos(th),st=Math.sin(th);
  if(job.state==='active'){
    const rx=job.target.x-t.x,ry=job.target.y-t.y;let sx=(rx*ct-ry*st)*S,sy=(rx*st+ry*ct)*S;
    const k=Math.min(1,(w/2-12)/Math.max(1,Math.abs(sx)),(h*.6-12)/Math.max(1,-sy),(h*.4-12)/Math.max(1,sy));
    if(k<1){sx*=k;sy*=k;}
    mctx.save();mctx.translate(cx+sx,cy+sy);mctx.fillStyle='#f5c56b';mctx.strokeStyle='#1b1406';mctx.lineWidth=2;
    mctx.beginPath();mctx.moveTo(0,-10);mctx.lineTo(9,0);mctx.lineTo(0,10);mctx.lineTo(-9,0);mctx.closePath();mctx.fill();mctx.stroke();mctx.restore();
  }
  mctx.fillStyle='rgba(255,255,255,.08)';mctx.beginPath();mctx.moveTo(cx,cy);mctx.arc(cx,cy,120,-Math.PI/2-.6,-Math.PI/2+.6);mctx.closePath();mctx.fill();
  mctx.fillStyle='#e9c46e';mctx.strokeStyle='#fff';mctx.lineWidth=2;mctx.beginPath();mctx.moveTo(cx,cy-11);mctx.lineTo(cx+8,cy+8);mctx.lineTo(cx,cy+3);mctx.lineTo(cx-8,cy+8);mctx.closePath();mctx.fill();mctx.stroke();
  const nx=st,ny=-ct,rr=Math.min(w,h)*.44,k=Math.min(1,(w/2-14)/Math.max(1e-3,Math.abs(nx*rr)),(Math.min(cy,h-cy)-12)/Math.max(1e-3,Math.abs(ny*rr)));
  mctx.fillStyle='rgba(8,14,22,.8)';mctx.beginPath();mctx.arc(cx+nx*rr*k,cy+ny*rr*k,11,0,Math.PI*2);mctx.fill();
  mctx.fillStyle='#fff';mctx.font='800 13px system-ui';mctx.textAlign='center';mctx.textBaseline='middle';mctx.fillText('N',cx+nx*rr*k,cy+ny*rr*k+1);
  mctx.strokeStyle='rgba(255,255,255,.16)';mctx.lineWidth=2;mctx.strokeRect(1,1,w-2,h-2);
  setText('mapCoords',`${Math.round(t.x)} / ${Math.round(t.y)}`);
}

// ---- camera & frame ---------------------------------------------------------
function eyeHeight(v){const t=v.type;return t==='plane'?26:t==='bus'?23.5:t==='truck'?24.5:t==='van'?19.5:t==='pickup'?18.5:15.5;}
function vehBaseRaw(v){return v.type==='plane'?groundZ(v.x,v.y)+v.alt:(v.z!==undefined?v.z+(v.surf||0):groundZ(v.x,v.y));}
function seatPoint(v,passenger=false){
  const s=TYPES[v.type],fwd=v.type==='plane'?8:(v.type==='bus'?s.length*.38:v.type==='tow'?s.length*.2:s.length*.06),seat=v.type==='plane'?0:s.width*(v.type==='bus'?.22:.18)*(passenger?1:-1);
  const{f,r,u}=vehAxes(v),eye=eyeHeight(v),base=vehBaseRaw(v);
  return{x:v.x+f[0]*fwd+r[0]*seat+u[0]*eye,y:v.y+f[1]*fwd+r[1]*seat+u[1]*eye,z:base+f[2]*fwd+r[2]*seat+u[2]*eye};
}
function cameraTarget(){
  const v=viewVeh();
  if(v)return seatPoint(v,riding);
  return{x:player.x,y:player.y,z:groundZ(player.x,player.y)+16.5};
}
function cameraBuildingAt(x,y,z){
  const bucket=bgrid.get(hkey(Math.floor(x/BGRID),Math.floor(y/BGRID)));
  if(!bucket)return false;
  for(const b of bucket)if(x>b.x-5&&x<b.x+b.w+5&&y>b.y-5&&y<b.y+b.h+5&&z<b.top+7)return true;
  return false;
}
function desiredCameraPose(){
  const v=viewVeh();
  if(cameraMode==='first'){
    const t=cameraTarget();
    return{x:t.x,y:t.y,z:t.z,yaw:v?v.a+lookYaw:footLookYaw,pitch:viewPitch,roll:v?(v.roll||0):0};
  }

  let focus,heading,distance,height,shoulder;
  if(v){
    const base=vehBaseRaw(v);
    focus={x:v.x,y:v.y,z:base+(v.type==='plane'?9:(v.type==='bus'?16:12))};
    heading=angleWrap(v.a+lookYaw);
    if(v.type==='plane'){distance=285;height=88;shoulder=10;}
    else if(v.type==='bus'){distance=205;height=67;shoulder=12;}
    else if(v.type==='truck'||v.type==='tow'){distance=180;height=61;shoulder=12;}
    else{distance=148;height=52;shoulder=13;}
  }else{
    focus={x:player.x,y:player.y,z:groundZ(player.x,player.y)+9.5};
    heading=footLookYaw;
    distance=116;height=41;shoulder=15;
  }

  const fx=Math.cos(heading),fy=Math.sin(heading),rx=-fy,ry=fx;
  const desiredX=focus.x-fx*distance+rx*shoulder;
  const desiredY=focus.y-fy*distance+ry*shoulder;
  let desiredZ=focus.z+height,safe=1;

  // Camera boom collision: stop the camera before walls or terrain that cross
  // the line from the character/vehicle to the desired over-the-shoulder point.
  for(let i=1;i<=16;i++){
    const t=i/16,x=focus.x+(desiredX-focus.x)*t,y=focus.y+(desiredY-focus.y)*t;
    const rayZ=focus.z+(desiredZ-focus.z)*t;
    if(rayZ<groundZ(x,y)+8||cameraBuildingAt(x,y,rayZ)){
      safe=Math.max(.12,t-.055);
      break;
    }
  }
  const x=focus.x+(desiredX-focus.x)*safe;
  const y=focus.y+(desiredY-focus.y)*safe;
  const z=Math.max(desiredZ,groundZ(x,y)+10);
  const dx=focus.x-x,dy=focus.y-y,d=Math.max(1,Math.hypot(dx,dy));
  const yaw=Math.atan2(dy,dx);
  const focal=Math.min(cw,ch)*1.08*fovScale;
  const desiredTargetY=ch*.60;
  const pitch=(desiredTargetY-ch*.405)/focal+(focus.z-z)/d+(viewPitch-.06);
  return{x,y,z,yaw,pitch:clamp(pitch,-.42,.12),roll:0};
}
function updateCamera(dt){
  const pose=desiredCameraPose();
  const follow=cameraMode==='first'?(currentVehicle?40:18):(currentVehicle?9.5:7.5);
  const k=1-Math.exp(-dt*follow);
  camera.x+=(pose.x-camera.x)*k;camera.y+=(pose.y-camera.y)*k;camera.z+=(pose.z-camera.z)*k;
  // If smoothing would leave the camera inside a wall or below a ridge, snap
  // toward the collision-safe boom point rather than allowing a visual clip.
  if(camera.z<groundZ(camera.x,camera.y)+7||cameraBuildingAt(camera.x,camera.y,camera.z)){
    camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;
  }
}
function setCameraMode(mode){
  const next=mode|| (cameraMode==='third'?'first':'third');
  if(next===cameraMode)return;
  cameraMode=next;
  const pose=desiredCameraPose();camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;
  toast(cameraMode==='third'?'Third-person camera':'First-person camera');
}
function cameraState(){
  const v=viewVeh();
  if(cameraMode==='first'){
    const pose=desiredCameraPose();
    const fs=Math.hypot(player.vx,player.vy),bob=fs>2?Math.sin(footBobTime)*Math.min(1,fs/48)*1.1:0;
    const z=v?pose.z:groundZ(player.x,player.y)+16.5+bob;
    const yaw=v?v.a+lookYaw:footLookYaw;
    const pitch=pose.pitch+(v?(v.pitch||0)*Math.cos(lookYaw)+(v.roll||0)*Math.sin(lookYaw):0);
    const roll=v?(v.roll||0)*Math.cos(lookYaw)-(v.pitch||0)*Math.sin(lookYaw):0;
    return{x:camera.x,y:camera.y,z,yaw,pitch,roll,cos:Math.cos(yaw),sin:Math.sin(yaw)};
  }
  const dx=(v?v.x:player.x)-camera.x,dy=(v?v.y:player.y)-camera.y;
  const yaw=Math.atan2(dy,dx);
  const targetZ=v?vehBaseRaw(v)+(v.type==='plane'?9:(v.type==='bus'?16:12)):groundZ(player.x,player.y)+9.5;
  const d=Math.max(1,Math.hypot(dx,dy));
  const focal=Math.min(cw,ch)*1.08*fovScale;
  const pitch=clamp((ch*.60-ch*.405)/focal+(targetZ-camera.z)/d+(viewPitch-.06),-.42,.12);
  return{x:camera.x,y:camera.y,z:camera.z,yaw,pitch,roll:0,cos:Math.cos(yaw),sin:Math.sin(yaw)};
}
function updateLook(dt){
  if(viewVeh()){lookIdle+=dt;if(lookIdle>1.1&&!riding)lookYaw*=Math.exp(-dt*3.2);}else lookYaw=0;
  const v=viewVeh(),target=v?1-.17*clamp(Math.abs(v.speed)/TYPES[v.type].max,0,1):1;
  fovScale+=(target-fovScale)*(1-Math.exp(-dt*3));
  shake=Math.max(0,shake-dt*2.2);
}

function drawRemoteNameTags(c){
  if(remotePlayers.size===0)return;
  ctx.save();ctx.font='700 10px Inter,system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const p of remotePlayers.values()){
    const dx=p.x-c.x,dy=p.y-c.y,d=dx*c.cos+dy*c.sin;if(d<70||d>950)continue;
    const r=-dx*c.sin+dy*c.cos,sx=cw*.5+r*frameFocal/d,sy=frameHorizon-(groundZ(p.x,p.y)+27-c.z)*frameFocal/d;
    if(sx<18||sx>cw-18||sy<20||sy>ch-40)continue;
    const a=clamp(1-d/1050,.25,.92),label=p.name||'Driver',w=ctx.measureText(label).width+16;
    ctx.globalAlpha=a;ctx.fillStyle='rgba(7,15,22,.78)';ctx.fillRect(sx-w/2,sy-9,w,18);
    ctx.fillStyle=p.shirt||'#55d7d6';ctx.fillRect(sx-w/2,sy-9,3,18);
    ctx.fillStyle='#eef7f7';ctx.fillText(label,sx,sy+.5);
  }
  ctx.restore();
}

function render(){
  env=environment();
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const c=cameraState();activeCamera=c;
  frameFocal=Math.min(cw,ch)*1.08*fovScale;frameHorizon=ch*.405+c.pitch*frameFocal;frustumK=(cw*.5/frameFocal)*1.12+.08;
  ensureDepthFrame();setupFrameLighting();
  const rolled=Math.abs(c.roll)>.002;
  if(rolled){ctx.save();ctx.translate(cw/2,ch/2);ctx.rotate(c.roll*.8);const sc=1+Math.abs(c.roll)*.9;ctx.scale(sc,sc);ctx.translate(-cw/2,-ch/2);}
  drawSky(c);
  drawTerrain(c);drawSurfaces(c);drawRoads(c);
  drawObjects(c);
  drawTranslucent(c);
  finishDepthFrame(env);
  drawClouds();
  if(rolled)ctx.restore();
  drawMechanicLabels(c);drawJobMarker(c);drawFirstPersonOverlay(c);drawRemoteNameTags(c);drawMinimap();
}
function resize(){cw=innerWidth;ch=innerHeight;dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.floor(cw*dpr);canvas.height=Math.floor(ch*dpr);}
addEventListener('resize',resize);resize();

// ===========================================================================
// HUD
// ===========================================================================
const textCache=new Map();
function setText(id,val){if(textCache.get(id)===val)return;textCache.set(id,val);$(id).textContent=val;}
function setHTML(id,val){const k='h:'+id;if(textCache.get(k)===val)return;textCache.set(k,val);$(id).innerHTML=val;}
function updateHUD(dt){
  const t=currentVehicle||player,district=districtAt(t.x,t.y);
  setText('districtName',district);setText('mapDistrict',district);setText('clock',clockString());setText('cash',`$${cash.toLocaleString()}`);
  const v=viewVeh(),speed=v?Math.round(Math.abs(v.speed)*KMH_PER_WORLD_SPEED):Math.round(Math.hypot(player.vx,player.vy)*KMH_PER_WORLD_SPEED);
  setHTML('speedReadout',`${speed}<small>KM/H</small>`);
  const max=v?TYPES[v.type].max*KMH_PER_WORLD_SPEED:20;
  $('speedMeter').style.width=`${clamp(speed/max*100,0,100).toFixed(1)}%`;
  if(riding&&v){setText('vehName','RIDING ALONG');setText('vehSub','MERIDIAN RECOVERY · E TO HOP OUT');}
  else if(v){
    setText('vehName',TYPES[v.type].label.toUpperCase());
    setText('vehSub',v.air?`AIRBORNE · ${v.airT.toFixed(1)}s`:TYPES[v.type].class+(v.type==='plane'?` · ALT ${Math.round(v.alt*WORLD_TO_METERS)}M`:` · ${Math.round(clamp(1-v.damage,0,1)*100)}% CONDITION`));
    setText('spaceHint',v.type==='plane'?'Climb':'Handbrake');
  }else{
    const n=nearestVehicle();
    if(n){setText('vehName','VEHICLE NEARBY');setText('vehSub',`E · ${n.ai?'JACK':'ENTER'} ${TYPES[n.type].label.toUpperCase()}`);}
    else{setText('vehName','ON FOOT');setText('vehSub','PEDESTRIAN · EXPLORE');}
    setText('spaceHint','Handbrake / climb');
  }
  setHTML('objective',objectiveHTML());
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show');}
}

// ===========================================================================
// AUDIO: procedural radio, engine, horn, crash
// ===========================================================================
const stations=[
  {name:'MERIDIAN FM',genre:'Low-key beats · 88.4',bpm:82,wave:'sine',scale:[0,3,5,7,10,12],root:110,volume:.13},
  {name:'COASTLINE RADIO',genre:'After-dark synth · 101.2',bpm:112,wave:'triangle',scale:[0,2,4,7,9,12],root:82.41,volume:.11},
  {name:'WXRK CITY BEAT',genre:'Uptown funk · 104.7',bpm:102,wave:'square',scale:[0,2,5,7,9,12],root:98,volume:.075}
];
let stationIndex=0,audioCtx=null,master=null,radioBus=null,sfxBus=null,engineGain=null,engineOsc=null,engineOsc2=null,radioTimer=null,radioStep=0,muted=false;
function initAudio(){
  if(audioCtx)return true;
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
  try{audioCtx=new AC();}catch(e){return false;}
  master=audioCtx.createGain();master.gain.value=.9;master.connect(audioCtx.destination);
  radioBus=audioCtx.createGain();radioBus.gain.value=0;radioBus.connect(master);
  sfxBus=audioCtx.createGain();sfxBus.connect(master);
  const filter=audioCtx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=520;
  engineGain=audioCtx.createGain();engineGain.gain.value=0;
  engineOsc=audioCtx.createOscillator();engineOsc.type='sawtooth';engineOsc.frequency.value=45;
  engineOsc2=audioCtx.createOscillator();engineOsc2.type='square';engineOsc2.frequency.value=22;
  const g2=audioCtx.createGain();g2.gain.value=.5;
  engineOsc.connect(filter);engineOsc2.connect(g2);g2.connect(filter);filter.connect(engineGain);engineGain.connect(sfxBus);
  engineOsc.start();engineOsc2.start();
  return true;
}
function tone(freq,duration,wave,gain,when=0,bus=radioBus){
  if(!audioCtx||(bus===radioBus&&muted))return;
  const t=audioCtx.currentTime+when,osc=audioCtx.createOscillator(),amp=audioCtx.createGain();
  osc.type=wave;osc.frequency.setValueAtTime(freq,t);amp.gain.setValueAtTime(.0001,t);amp.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),t+.018);amp.gain.exponentialRampToValueAtTime(.0001,t+duration);
  osc.connect(amp);amp.connect(bus);osc.start(t);osc.stop(t+duration+.03);
}
function noise(duration,gain,cutoff,bus){
  if(!audioCtx)return;
  const n=audioCtx.createBuffer(1,Math.floor(audioCtx.sampleRate*duration),audioCtx.sampleRate),d=n.getChannelData(0);
  for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3);
  const s=audioCtx.createBufferSource(),f=audioCtx.createBiquadFilter(),g=audioCtx.createGain();
  f.type='lowpass';f.frequency.value=cutoff;g.gain.value=gain;s.buffer=n;s.connect(f);f.connect(g);g.connect(bus);s.start();
}
function kick(){
  if(!audioCtx||muted)return;
  const t=audioCtx.currentTime,o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.type='sine';o.frequency.setValueAtTime(110,t);o.frequency.exponentialRampToValueAtTime(42,t+.12);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.3,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+.16);
  o.connect(g);g.connect(radioBus);o.start(t);o.stop(t+.18);
}
function hat(){if(!muted)noise(.05,.045,9000,radioBus);}
function honk(vol=1){if(!audioCtx)return;tone(392,.32,'square',.05*vol,0,sfxBus);tone(466,.32,'square',.045*vol,0,sfxBus);}
function honkFrom(v){const d=Math.hypot(v.x-player.x,v.y-player.y);if(d<700)honk(clamp(1-d/700,.15,1)*.8);}
function crashSound(p){if(!audioCtx)return;noise(.4,clamp(p/320,.08,.4),900,sfxBus);tone(70,.25,'sine',clamp(p/600,.05,.25),0,sfxBus);}
function thud(p){if(!audioCtx)return;noise(.22,clamp(p/500,.06,.22),400,sfxBus);tone(52,.22,'sine',clamp(p/700,.06,.2),0,sfxBus);}
function chime(good){if(!audioCtx)return;const b=good?660:330;tone(b,.14,'triangle',.07,0,sfxBus);tone(b*1.25,.14,'triangle',.07,.12,sfxBus);if(good)tone(b*1.5,.22,'triangle',.07,.24,sfxBus);}
function updateAudio(){
  if(!audioCtx)return;
  const now=audioCtx.currentTime,v=viewVeh();let g=0,f=40;
  if(v&&!paused&&gameStarted){
    const s=TYPES[v.type],sp=Math.abs(v.speed);
    if(v.type==='plane'){f=70+sp*.2;g=.045;}
    else{const r=sp/s.max,gear=Math.min(4,Math.floor(r*5)),fr=r*5-gear;f=(42+fr*62+gear*7+Math.max(0,v.throttle)*8)*(s.mass>2?.72:1);g=.028+Math.abs(v.throttle)*.022;}
  }
  engineGain.gain.setTargetAtTime(g,now,.08);engineOsc.frequency.setTargetAtTime(f,now,.05);engineOsc2.frequency.setTargetAtTime(f*.5,now,.05);
  radioBus.gain.setTargetAtTime(muted||!gameStarted?0:(viewVeh()?1:.3),now,.2);
}
function radioTick(){
  if(!audioCtx)return;
  const st=stations[stationIndex],step=radioStep%16,beat=60/st.bpm/2,scale=st.scale,note=scale[(step*3+Math.floor(step/4))%scale.length];
  if(step%4===0)tone(st.root/2,beat*1.7,'sine',st.volume*.9);
  if(step%2===0)tone(st.root*Math.pow(2,scale[(step+2)%scale.length]/12),beat*.72,st.wave,st.volume*(stationIndex===2?.65:.42));
  if(step%4===0)kick();else if(step%4===2&&stationIndex!==0)hat();
  if(step===4||step===12){tone(st.root*1.5,.08,'triangle',st.volume*.28);if(stationIndex===2)hat();}
  if(step===7||step===15)tone(st.root*Math.pow(2,(note+12)/12),beat*.9,'sine',st.volume*.22);
  radioStep++;
}
function startRadio(){
  if(!initAudio())return;
  try{audioCtx.resume?.();}catch(e){}
  if(radioTimer)clearInterval(radioTimer);radioStep=0;radioTick();radioTimer=setInterval(radioTick,60/stations[stationIndex].bpm*500);
}
function setStation(index){
  stationIndex=(index+stations.length)%stations.length;const st=stations[stationIndex];
  $('stationName').textContent=st.name;$('stationGenre').textContent=muted?'Radio muted':st.genre;
  if(gameStarted)startRadio();
}
function toggleMute(){muted=!muted;$('stationGenre').textContent=muted?'Radio muted':stations[stationIndex].genre;}
$('nextStation').addEventListener('click',()=>setStation(stationIndex+1));
$('prevStation').addEventListener('click',()=>setStation(stationIndex-1));

// ===========================================================================
// INPUT, PAUSE, LOOP
// ===========================================================================
let pointerLocked=false,dragging=false,lastUnlock=-1e9;
function requestLock(){try{const r=canvas.requestPointerLock?.();r?.catch?.(()=>{});}catch(e){}}
function applyLook(mx,my){
  if(viewVeh()){lookYaw=clamp(lookYaw+mx*.0024,-2.4,2.4);lookIdle=0;}
  else{footLookYaw=angleWrap(footLookYaw+mx*.0024);footLookTouched=true;}
  viewPitch=clamp(viewPitch-my*.0017,-.32,.34);
}
// Click locks the pointer; if the browser or an embedding iframe refuses, drag-to-look still works.
canvas.addEventListener('mousedown',()=>{if(!gameStarted||paused)return;dragging=true;if(!pointerLocked)requestLock();});
addEventListener('mouseup',()=>{dragging=false;});
document.addEventListener('mousemove',e=>{if(!gameStarted||paused||(!pointerLocked&&!dragging))return;applyLook(e.movementX||0,e.movementY||0);});
document.addEventListener('pointerlockchange',()=>{
  const was=pointerLocked;pointerLocked=document.pointerLockElement===canvas;
  if(pointerLocked)toast('Mouse look on · ESC to pause.');
  else if(was&&gameStarted&&!paused){lastUnlock=performance.now();setPaused(true);}
});
function setPaused(p){
  if(!gameStarted)return;
  if(p&&multiplayer.connected){
    multiplayer.sendInput({forward:0,steer:0,heading:currentVehicle?currentVehicle.a:footLookYaw,run:false,brake:true,handbrake:true,climb:false,descend:false});
  }
  paused=p;$('pauseOverlay').classList.toggle('hidden',!p);keys=Object.create(null);dragging=false;
  if(p){$('statCash').textContent=`$${cash.toLocaleString()}`;$('statJobs').textContent=jobsDone;$('statCrashes').textContent=crashCount;$('statStunts').textContent=stuntCount;$('statTows').textContent=towCount;if(document.pointerLockElement)document.exitPointerLock?.();}
}
function startGame(){
  if(gameStarted)return;
  {const s=$('seedInput').value.trim();if(s&&s.toLowerCase()!==WORLD_SEED)buildWorld(s);}gameStarted=true;paused=false;$('startOverlay').classList.add('hidden');
  startRadio();toast('Welcome to Port Meridian. Click or drag the view to look around.');requestLock();
}
function toggleFullscreen(){if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().catch(()=>{});else document.exitFullscreen?.();}

function buildNetworkManifest(){
  return {
    seed:WORLD_SEED,generatorVersion:8,bounds:{width:WORLD.w,height:WORLD.h},
    shore:{...shore},
    buildings:buildings.map(b=>({x:b.x,y:b.y,w:b.w,h:b.h,top:b.top})),
    roads:roadPaths.map(r=>({width:r.width,points:r.pts.map(p=>({x:p.x,y:p.y})),junctions:r.junctions.map(j=>({s:j.s,to:j.to,ts:j.ts,end:!!j.end,gap:j.gap||0}))})),
    vehicles:vehicles.filter(v=>v.netId&&!v.service&&!v.towed).map(v=>({
      id:v.netId,type:v.type,x:v.x,y:v.y,a:v.a,speed:v.speed,vx:v.vx,vy:v.vy,alt:v.alt,color:v.color,
      ai:v.ai?{ri:v.ai.ri,s:v.ai.s,dir:v.ai.dir,lat:v.ai.lat,speed:v.ai.speed,cruise:v.ai.cruise}:null
    })),
    peds:peds.map(p=>({id:p.netId,ri:p.ri,s:p.s,dir:p.dir,side:p.side,off:p.off,speed:p.speed,phase:p.phase,x:p.x,y:p.y,a:p.a,shirt:p.shirt,pants:p.pants,skin:p.skin,hair:p.hair}))
  };
}

function defaultGameServerUrl(){
  const configured=import.meta.env?.VITE_GAME_SERVER_URL;
  if(configured)return configured;
  const host=location.hostname||'localhost';
  return `${location.protocol==='https:'?'https':'http'}://${host}:8000`;
}
$('serverUrl').value=defaultGameServerUrl();
$('connectButton').addEventListener('click',async()=>{
  const button=$('connectButton');
  if(multiplayer.connected){await multiplayer.disconnect();remotePlayers.clear();button.textContent='CONNECT TO CITY';$('roomCode').textContent='Disconnected. You can continue playing locally.';return;}
  button.disabled=true;button.textContent='CONNECTING…';
  try{
    const info=await multiplayer.connect({endpoint:$('serverUrl').value.trim(),seed:WORLD_SEED,name:$('playerName').value.trim()||'Driver',spawn:{x:player.x,y:player.y,a:footLookYaw},manifest:buildNetworkManifest()});
    if(info.seed&&info.seed.toLowerCase()!==WORLD_SEED)buildWorld(info.seed);
    if(Number.isFinite(info.x)&&Number.isFinite(info.y)){
      player.x=info.x;player.y=info.y;player.a=Number.isFinite(info.a)?info.a:player.a;
      if(!footLookTouched)footLookYaw=player.a;
      {const pose=desiredCameraPose();camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;}
    }
    button.textContent='DISCONNECT';
    $('roomCode').textContent=`Room ${info.roomId} · Seed ${info.seed} · Share the same server address to meet here.`;
    toast(`Connected to shared city · Python simulation running at ${info.simulationHz||30} Hz`);
  }catch(error){
    console.error('Multiplayer connection failed:',error);
    $('netStatus').textContent=`Connection failed · ${error?.message||'check server URL'}`;
    $('networkBadge').textContent='OFFLINE';$('networkBadge').classList.remove('online');
    button.textContent='RETRY CONNECTION';
  }finally{button.disabled=false;}
});

$('startButton').addEventListener('click',startGame);
$('resumeButton').addEventListener('click',()=>{setPaused(false);requestLock();});
const KEYMAP={ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD',ShiftRight:'ShiftLeft',ControlRight:'ControlLeft'};
const PREVENT=new Set(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab']);
const ONE_SHOT=new Set(['KeyC','KeyG','KeyE','KeyR','KeyM','Escape','KeyF','KeyH','KeyT','KeyV','Digit1','Digit2','Digit3']);
function pressKey(code,repeat=false){
  if(repeat&&ONE_SHOT.has(code))return;
  keys[code]=true;
  if(!gameStarted){if(code==='Enter')startGame();return;}
  if(code==='Escape'){if(performance.now()-lastUnlock<450)return;setPaused(!paused);return;}
  if(paused)return;
  switch(code){
    case 'KeyE':if(multiplayer.connected)multiplayer.interact();else enterExit();break;
    case 'KeyR':setStation(stationIndex+1);break;
    case 'KeyM':toggleMute();break;
    case 'KeyF':toggleFullscreen();break;
    case 'KeyV':setCameraMode();break;
    case 'KeyH':if(currentVehicle&&currentVehicle.type!=='plane'){honk();if(multiplayer.connected)multiplayer.horn();else scarePeds(currentVehicle,220);}break;
    case 'KeyG':highQuality=!highQuality;toast(highQuality?'Ground textures on.':'Ground textures off — faster on slow machines.');break;
    case 'KeyC':if(multiplayer.connected)toast('Tow service is being migrated to the shared simulation.');else callTow();break;
    case 'KeyT':if(multiplayer.connected){multiplayer.skipHour();toast('Advancing the shared city clock.');}else{clockOffset+=60;toast(`Time skipped to ${clockString()}.`);}break;
    case 'Digit1':setStation(0);break;case 'Digit2':setStation(1);break;case 'Digit3':setStation(2);break;
  }
}
addEventListener('keydown',e=>{if(e.target&&e.target.tagName==='INPUT')return;if(PREVENT.has(e.code))e.preventDefault();pressKey(KEYMAP[e.code]||e.code,e.repeat);});
addEventListener('keyup',e=>{keys[KEYMAP[e.code]||e.code]=false;});
addEventListener('blur',()=>{keys=Object.create(null);if(gameStarted&&!paused)setPaused(true);});

// ---- touch: left stick drives/walks (analog), drag anywhere else to look, buttons map to keys
(function setupTouch(){
  const touchDevice=('ontouchstart' in window)||(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
  if(!touchDevice)return;
  $('touch').classList.add('on');
  const stick=$('stick'),knob=$('knob');let stickId=null,lookId=null,lx=0,ly=0;
  const setStick=(t)=>{const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=(t.clientX-cx)/52,dy=(t.clientY-cy)/52;const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m;}
    touchAxis.x=Math.abs(dx)<.12?0:dx;touchAxis.y=Math.abs(dy)<.12?0:dy;knob.style.transform=`translate(${dx*40}px,${dy*40}px)`;};
  stick.addEventListener('touchstart',e=>{e.preventDefault();const t=e.changedTouches[0];stickId=t.identifier;setStick(t);},{passive:false});
  addEventListener('touchmove',e=>{for(const t of e.changedTouches){if(t.identifier===stickId)setStick(t);else if(t.identifier===lookId&&gameStarted&&!paused){applyLook((t.clientX-lx)*1.5,(t.clientY-ly)*1.5);lx=t.clientX;ly=t.clientY;}}},{passive:true});
  const end=e=>{for(const t of e.changedTouches){if(t.identifier===stickId){stickId=null;touchAxis.x=touchAxis.y=0;knob.style.transform='';}if(t.identifier===lookId)lookId=null;}};
  addEventListener('touchend',end);addEventListener('touchcancel',end);
  canvas.addEventListener('touchstart',e=>{const t=e.changedTouches[0];if(lookId===null){lookId=t.identifier;lx=t.clientX;ly=t.clientY;}},{passive:true});
  for(const b of document.querySelectorAll('.tbtn')){
    const code=b.dataset.k;
    b.addEventListener('touchstart',e=>{e.preventDefault();b.classList.add('down');pressKey(code);},{passive:false});
    b.addEventListener('touchend',e=>{e.preventDefault();b.classList.remove('down');keys[code]=false;},{passive:false});
  }
})();

// Adaptive resolution keeps the software rasterizer near 60 fps on slower machines.
let perfEMA=16,perfTimer=0;
function adaptQuality(ms,dt){
  perfEMA=perfEMA*.92+ms*.08;perfTimer+=dt;if(perfTimer<1.2)return;perfTimer=0;
  if(perfEMA>24&&depthScale>.5)depthScale=Math.max(.5,depthScale-.06);
  else if(perfEMA<12&&depthScale<.9)depthScale=Math.min(.9,depthScale+.04);
}
function frame(ts){
  requestAnimationFrame(frame);
  if(!last)last=ts;const dt=Math.min(.05,(ts-last)/1000);last=ts;
  if(paused){updateAudio();return;}
  if(gameStarted){
    elapsed+=dt;
    if(multiplayer.connected)publishMultiplayerInput(dt);
    // Predict local movement immediately; authoritative snapshots reconcile it.
    updatePlayer(dt);
    updateLook(dt);
  }else{player.a=angleWrap(player.a+dt*.06);if(!footLookTouched)footLookYaw=player.a;}
  updateRemotePlayers(dt);
  if(multiplayer.connected)updateNetworkTargets(dt);
  else{updateTraffic(dt);updatePeds(dt);updateLooseVehicles(dt);}
  updateLocalAvatar(dt);
  updateAttitudes(dt);updateParticles(dt);
  if(gameStarted){
    if(!multiplayer.connected){resolveCollisions();updateTow(dt);updateMechanics(dt);updateJob(dt);}
    updateHUD(dt);
  }
  updateCamera(dt);
  const t0=performance.now();render();adaptQuality(performance.now()-t0,dt);
  updateAudio();
}
// ===========================================================================
// SEEDED WORLD (RE)GENERATION
// ===========================================================================
function buildWorld(seed){
  const t0=performance.now();
  WORLD_SEED=normalizeCitySeed(seed||randomSeedName());SEED_NUM=hashSeed(WORLD_SEED);
  rand=rngFactory(SEED_NUM);
  for(const a of[buildings,trees,vehicles,peds,lamps,roadPaths,roadPieces,MECHANICS,RAMPS,particles])a.length=0;
  terrainHeightCache.clear();surfCache.clear();roadHash.clear();roadGraph=null;
  const lr=rngFactory(SEED_NUM^0x5bd1e995);
  generateLayout(lr);buildRoadNetwork(lr);prepareRoads();pruneDisconnected();
  buildCity();addOrganicDistricts();placeLamps();buildRoadPieces();
  placeMechanics(rngFactory(SEED_NUM^0x9090));placeRamps(rngFactory(SEED_NUM^0x4242));buildBuildingGrid();
  seedVehicles();seedPeds();
  // fresh game state for the new city
  currentVehicle=null;riding=false;tow=null;lastVehicle=null;repairT=0;
  cash=0;jobsDone=crashCount=stuntCount=towCount=0;Object.assign(job,{state:'idle',timer:4,target:null});
  lookYaw=0;footLookYaw=player.a;footLookTouched=false;viewPitch=.06;
  buildSurfaces();buildStaticMap();textCache.clear();
  {const pose=desiredCameraPose();camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;}
  $('seedInput').value=WORLD_SEED;$('pauseSeed').textContent=WORLD_SEED;$('mapSeed').textContent=WORLD_SEED.toUpperCase();
  $('shareLink').value=shareLink();
  try{history.replaceState(null,'','#seed='+encodeURIComponent(WORLD_SEED));}catch(e){}
  console.info(`Port Meridian: built "${WORLD_SEED}" in ${Math.round(performance.now()-t0)} ms — ${roadPaths.length} roads, ${buildings.length} buildings, ${MECHANICS.length} garages, ${RAMPS.length} ramps.`);
}
function shareLink(){let base='';try{base=location.href.split('#')[0];}catch(e){}return base+'#seed='+encodeURIComponent(WORLD_SEED);}
function seedFromURL(){try{const m=/[#&]seed=([^&]+)/.exec(location.hash||'');return m?decodeURIComponent(m[1]):null;}catch(e){return null;}}
$('seedRandom').addEventListener('click',()=>{buildWorld(randomSeedName());toast(`New city: ${WORLD_SEED}`);});
$('seedInput').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();startGame();}});
$('seedInput').addEventListener('change',()=>{const s=$('seedInput').value.trim();if(s&&s.toLowerCase()!==WORLD_SEED)buildWorld(s);});
$('copySeed').addEventListener('click',()=>{
  const link=shareLink(),field=$('shareLink');field.value=link;
  const done=()=>toast('Share link copied — anyone who opens it gets this exact city.');
  try{navigator.clipboard.writeText(link).then(done,()=>{field.select();document.execCommand('copy');done();});}catch(e){field.select();try{document.execCommand('copy');done();}catch(_){toast('Select the link and copy it.');}}
});
$('newCity').addEventListener('click',async()=>{
  if(multiplayer.connected)await multiplayer.disconnect();
  paused=false;gameStarted=false;$('pauseOverlay').classList.add('hidden');$('startOverlay').classList.remove('hidden');
  buildWorld(randomSeedName());
});
addEventListener('hashchange',()=>{const s=seedFromURL();if(s&&s.toLowerCase()!==WORLD_SEED&&!gameStarted)buildWorld(s);});
buildWorld(seedFromURL()||randomSeedName());
setStation(0);
requestAnimationFrame(frame);
})();
