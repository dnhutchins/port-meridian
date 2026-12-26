// Where things are in the four aircraft (v25.3, docs/AIRCRAFT-DESIGN.md): what the game and the model generator
// (dev-tools/aircraft.mjs, cockpit.mjs) must agree on. No DOM, no imports. Aircraft frame: x forward, y right, z up, 0.1 m.
//   seat: the pilot's hips (hipZ) and shins, as cabinSpots has them for a car · eye: how far the eye is from the hips
//   face: the panel's plane: a point on it and how far it leans back (radians); dials and screens lie on it at [y, z]
//   dials: { k: what it shows, y, z, r } · k: speed, alt (two needles), climb, ball (the horizon), card (the compass), thr, bank
//   digits: { k: speed, alt, heading, thr, y, z, h: their height, n: how many places, on: 'hud' for the glass in front of the panel }
//   sticks: the controls the game moves: { name: [kind, amount...] }, see controlPose
//   door: the node that opens, by how far (radians, about the hinge in the file) · way: where you walk, from the ground to the seat
//   plan: the outline from above, in convex pieces (the soft and the flat shadows); one all on the right is on the left too
export const AIR={
  plane:{seat:{x:3.4,y:-2.9,hipZ:10,shin:.45},eye:[-.9,.4,7.7],face:{x:15.5,z:12,lean:.07},
    dials:[{k:'speed',y:-4.4,z:14.6,r:.78},{k:'ball',y:-2.65,z:14.6,r:.78},{k:'alt',y:-.9,z:14.6,r:.78},{k:'bank',y:-4.4,z:12.85,r:.78},{k:'card',y:-2.65,z:12.85,r:.78},{k:'climb',y:-.9,z:12.85,r:.78},{k:'thr',y:4.2,z:14.6,r:.78}],digits:[],
    controls:{ctl_yoke_l:'yoke',ctl_yoke_r:'yoke',ctl_throttle:'push',ctl_pedal_l:'pedal',ctl_pedal_r:'pedal'},
    door:{node:'door_pilot',open:1.15},way:[[-9,-13,0],[-4,-11,6.6],[5,-9.5,6.6]],
    plan:[[[41,-3],[41,3],[14,6],[-12,5.5],[-40,1.5],[-40,-1.5],[-12,-5.5],[14,-6]],[[13,6],[8,54],[-2,54],[-6,6]],[[-31,2],[-32,18],[-39,18],[-40,2]]]},
  jet:{seat:{x:43.4,y:-3.4,hipZ:14.2,shin:.45},eye:[-.9,.5,7.75],face:{x:50,z:17,lean:.12},
    dials:[{k:'ball',y:-4.7,z:18.95,r:.92},{k:'card',y:-1.68,z:18.72,r:1.1},{k:'ball',y:4.7,z:18.95,r:.92},{k:'thr',y:1.0,z:18.98,r:.56},{k:'thr',y:2.35,z:18.98,r:.56}],
    digits:[{k:'speed',y:-5.5,z:17.3,h:.42,n:3},{k:'alt',y:-4.05,z:17.3,h:.42,n:4},{k:'heading',y:-1.6,z:17.25,h:.42,n:3},{k:'thr',y:1.7,z:17.5,h:.5,n:3}],
    controls:{ctl_yoke_l:'yoke',ctl_yoke_r:'yoke',ctl_lever:'lever',ctl_pedal_l:'pedal',ctl_pedal_r:'pedal'},
    door:{node:'door_stair',open:2.2},way:[[38,-23,0],[38,-19,2.4],[38,-10,9.6]],
    plan:[[[74,-1.5],[74,1.5],[50,8],[-26,8.5],[-66,1.5],[-66,-1.5],[-26,-8.5],[50,-8]],[[17,8],[-29,62],[-34,67],[-41,67],[-22,8]],[[-61,2],[-70,25],[-76,25],[-73,2]]]},
  heli:{seat:{x:8,y:-4.6,hipZ:10.6,shin:.45},eye:[-.9,.5,7.7],face:{x:18.4,z:12.5,lean:.22},
    dials:[{k:'speed',y:-2.3,z:14.6,r:.95},{k:'ball',y:0,z:14.6,r:.95},{k:'alt',y:2.3,z:14.6,r:.95},{k:'thr',y:-2.3,z:12.3,r:.95},{k:'card',y:0,z:12.3,r:.95},{k:'climb',y:2.3,z:12.3,r:.95}],digits:[],
    controls:{ctl_stick:'stick',ctl_collective:'collective',ctl_pedal_l:'pedal',ctl_pedal_r:'pedal'},
    door:{node:'door_pilot',open:1.2},way:[[11,-19,0],[11,-12.6,4.4]],
    plan:[[[29,-6],[29,6],[10,11.4],[0,11.4],[-20,4.2],[-20,-4.2],[0,-11.4],[10,-11.4]],[[-20,-3.6],[-20,3.6],[-66,1.8],[-66,-1.8]],[[-42,2],[-43,13],[-49,13],[-49,2]]]},
  interceptor:{seat:{x:33,y:0,hipZ:15.9,shin:.3},eye:[-.9,0,7.75],face:{x:43,z:18.4,lean:.2},
    dials:[{k:'thr',y:-2.25,z:18.7,r:1.05},{k:'card',y:2.25,z:18.7,r:1.15}],
    digits:[{k:'speed',y:-1.55,z:22.6,h:.36,n:4,on:'hud'},{k:'alt',y:1.55,z:22.6,h:.36,n:4,on:'hud'},{k:'heading',y:0,z:21.75,h:.3,n:3,on:'hud'},{k:'thr',y:-2.25,z:17.2,h:.4,n:3}],hud:{x:42.6,z:22.6},
    controls:{ctl_side:'stick',ctl_lever:'lever',ctl_pedal_l:'pedal',ctl_pedal_r:'pedal'},
    door:{node:'door_canopy',open:.62},ladder:true,way:[[39,-16,0],[39,-13,1.5],[39,-11,14.5],[38.5,-6.5,20]],
    plan:[[[85,0],[60,5.5],[30,9],[30,-9],[60,-5.5]],[[30,9],[-50,45],[-68,45],[-76,12],[-76,-12],[-68,-45],[-50,-45],[30,-9]]]}
};
const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
// (km/h for the dials' ends, metres for the altimeter's round: 1000 for the long needle, 10,000 for the short)
export const DIAL={plane:{speed:300,climb:9},jet:{speed:700,climb:16},heli:{speed:320,climb:9},interceptor:{speed:2200,climb:40}};
// what an aircraft is doing, for its instruments, controls and surfaces, from what the simulation keeps. S: what was kept from the
// last time (the game holds one for each aircraft); changed and returned. dt in seconds; low: metres over the ground.
export function flightState(S,v,{dt,low,heli=false,landing=0,running=true}){
  const k=(r)=>1-Math.exp(-dt*r),p=v.pitch||0,q=S.pitch??p,rate=dt>0?cl((p-q)/dt,-1.5,1.5):0,alt=v.alt||0,h=S.alt===undefined||Math.abs(alt-S.alt)>200?0:dt>0?(alt-S.alt)/dt:0;
  S.pitch=p;S.alt=alt;S.climb=(S.climb||0)+(h*.1-(S.climb||0))*k(5);                          // metres a second
  S.ail=(S.ail||0)+(cl(v.steer||0,-1,1)-(S.ail||0))*k(12);
  const e=running?cl(heli?-p*4:p*3.2+rate*.55,-1,1):0;S.ele=(S.ele||0)+(e-(S.ele||0))*k(9);     // 1: pulling up
  S.flap=(S.flap||0)+cl((running?landing:0)-(S.flap||0),-dt*.45,dt*.45);S.thr=(S.thr||0)+(cl(v.thr??v.throttle??0,0,1)-(S.thr||0))*k(9);
  S.lift=(S.lift||0)+(cl(low>.4?.5+S.climb*.07:.05,0,1)-(S.lift||0))*k(6);
  return S;
}
// how far each surface is turned: its trailing edge down is positive; a rudder's is to the left (gltf.js: axis)
export function surfaceAngle(name,S){
  const side=name.endsWith('_l')?-1:1;
  if(name.startsWith('surf_aileron'))return S.ail*side*-.32;
  if(name.startsWith('surf_flap'))return S.flap*.6;
  if(name.startsWith('surf_elevator'))return S.ele*-.36;
  if(name.startsWith('surf_elevon'))return cl(S.ele*-.24+S.ail*side*-.26,-.42,.42);
  if(name.startsWith('surf_canard'))return S.ele*.2;
  if(name.startsWith('surf_rudder'))return S.ail*-.3;
  return 0;
}
// how a control stands: { move: [x, y, z] from its place, turn: [[axis, angle], ...] }
export function controlPose(kind,name,S){
  switch(kind){
    case 'yoke':return{move:[-S.ele*1.1,0,0],turn:[[[1,0,0],S.ail*-1.0]]};
    case 'stick':return{move:[0,0,0],turn:[[[0,1,0],S.ele*.24],[[1,0,0],S.ail*-.26]]};
    case 'collective':return{move:[0,0,0],turn:[[[0,1,0],-.12-.42*S.lift]]};
    case 'lever':return{move:[0,0,0],turn:[[[0,1,0],.55-1.05*S.thr]]};
    case 'push':return{move:[-1.3+1.3*S.thr,0,0],turn:[]};
    case 'pedal':return{move:[(name.endsWith('_l')?-1:1)*S.ail*.7,0,0],turn:[]};
  }
  return{move:[0,0,0],turn:[]};
}
// a needle's angle, clockwise from straight up as the pilot sees it; the second is the altimeter's short hand
export function needle(k,S,v,type,speed){
  const D=DIAL[type],alt=(v.alt||0)*.1;
  if(k==='speed')return[-2.4+4.8*cl(speed/D.speed,0,1.02)];
  if(k==='climb')return[-Math.PI/2+cl(S.climb/D.climb,-1.02,1.02)*2.6];
  if(k==='thr')return[-2.4+4.8*cl(type==='heli'?.18+.75*S.lift:S.thr,0,1)];
  if(k==='bank')return[cl(-(v.roll||0)*1.6,-1,1)];
  if(k==='alt')return[alt/1000*2*Math.PI,alt/10000*2*Math.PI];
  return[];
}
export const readout=(k,S,v,speed)=>k==='speed'?Math.round(speed):k==='alt'?Math.round((v.alt||0)*.1):k==='heading'?Math.round((v.a*180/Math.PI+450)%360)%360:Math.round(S.thr*100);
