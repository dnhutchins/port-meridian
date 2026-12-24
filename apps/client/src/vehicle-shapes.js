// Vehicle body shapes, shared by the built-in drawing (game.js) and the model generator
// (dev-tools/make-models.mjs). A body is a side profile, pts = [x as a fraction of length, z in world
// units], extruded across the width, with a narrower glasshouse above the belt line.
//   belt: where the glasshouse starts · bottom: underside height (default 2) · taper: glasshouse width as a
//   share of the body's (default .8) · chamfer: bevel on the body's top edges (default 1.4)
//   glass: profile segments that are windscreen or back light · side: segments with a side window
//   gb, gt: side-window margins above the belt and below the roof · bed: open load-bed segments
//   lz: lamp heights [head low, head high, tail low, tail high] · mirror: mirror position along the length
//   axles: axle positions along the length · wheel: wheel radius
//   front (v24.5): where the cabin ends, as a share of the length, if that is behind the windscreen's foot (its dash is
//   drawn by the game, and must stay behind the model's face: cars.test.mjs)
//   seat (v21.12): {drop: lower than roof less 10.6, cushion: its depth (default 1.4), recline: seat back and
//   driver tilted back, radians}: the models' roofs are rounded and lower over the driver than the profile's
// (v23.4) where each one's headlamps are in its model: how far either side of the middle, and how high (local-lights.test.mjs
// measures the models)
export const HEADLAMPS={compact:[5.7,7.3],sport:[5.9,6.1],pickup:[7.4,9],van:[7.7,8.9],bus:[8.9,11.1],truck:[8.5,11.6],tow:[8.3,10.4]};
export const PROFILES={
  compact:{belt:11,pts:[[-.5,8.5],[-.48,10.2],[-.42,10.8],[-.30,11],[-.18,15],[.08,15.5],[.24,11],[.46,10],[.5,8.5]],glass:[3,5],side:[4],lz:[5.5,7.8,5.6,7.6],mirror:.2,axles:[-.31,.31],wheel:3.4,seat:{drop:1}},
  sport:{belt:9.4,gb:.3,gt:.8,pts:[[-.5,7.5],[-.48,9],[-.32,9.4],[-.21,13.5],[-.04,13.5],[.15,9.4],[.42,8.4],[.5,6.2]],door:[-6.6,6.2],glass:[2,4],side:[3],lz:[4.8,6.6,5,6.8],mirror:.18,axles:[-.32,.32],wheel:3.4,taper:.78,seat:{cushion:.9,recline:.42}},
  pickup:{belt:11.5,pts:[[-.5,11.5],[-.1,11.5],[-.1,18],[.05,18.5],[.18,11.5],[.46,11],[.5,10]],glass:[1,3],side:[2],bed:[0],lz:[6,9,7,10],mirror:.15,axles:[-.32,.3],wheel:4,seat:{drop:2.2}},
  van:{belt:14.5,seat:{drop:1.5},pts:[[-.5,24],[-.45,25.5],[.06,25.5],[.18,25.5],[.315,14.5],[.45,12.8],[.5,10.5]],glass:[3],side:[2],lz:[6.5,9.5,7,10],mirror:.27,front:.303,axles:[-.3,.31],wheel:3.8,taper:.92},
  bus:{belt:15,bottom:3,taper:1,pts:[[-.5,33],[-.48,34.5],[.47,34.5],[.5,32]],glass:[],side:[1],frontGlass:true,gb:2.5,gt:4,litGlass:true,lz:[6,10,7,11],mirror:.49,front:.458,axles:[-.3,.3],wheel:5},
  truck:{belt:19.4,bottom:4,seat:{drop:3.6},door:[13.4,23],pts:[[.16,31],[.325,31],[.392,19.4],[.47,17.6],[.5,12]],glass:[1],side:[0],lz:[6,10,8,11],mirror:.42,axles:[-.36,-.22,.33],wheel:5},
  tow:{belt:16.3,bottom:4,seat:{drop:2.4},door:[4.3,15.2],pts:[[.04,26],[.26,26],[.35,16.3],[.47,14.8],[.5,11.5]],glass:[1],side:[0],lz:[6.5,10,7,10],mirror:.34,axles:[-.3,.3],wheel:4.6},
  jet:{belt:16,bottom:7,taper:.7,chamfer:1,pts:[[-.5,20],[-.5,24],[-.3,25],[.24,25],[.34,22],[.44,17],[.5,13]],glass:[3],side:[],gb:.4,gt:.8},
  plane:{belt:13,bottom:3,taper:.75,chamfer:.8,pts:[[-.5,9],[-.5,12],[-.36,12.5],[-.06,13],[.08,17],[.22,17],[.32,13.2],[.45,11.5],[.5,9.5]],glass:[3,5],side:[4],gb:.3,gt:.6}
};

// The driver's door along the length, [back edge, front edge (the hinge)]: between the front wheel arch and the
// B-pillar (a coupe's runs further back); a cab's under its glass. cx0 is where the cabin starts at the back.
export function doorSpan(type, P, L, cx0) {
  const fs = P.axles[1] * L - P.wheel - 2.2, rs = P.axles[0] * L + P.wheel + 2.2, mid = (fs + rs) / 2;
  if (P.door) return P.door;   // (a cabin set back from the front wheels)
  if (type === 'truck' || type === 'tow') return [cx0 + 2, cx0 + 12.5];
  if (type === 'bus') return [L * .36, L * .47];   // a folding door, kerb side at the front (drawn shut)
  return [type === 'sport' ? rs + (fs - rs) * .28 : type === 'compact' ? mid - (fs - mid) * .3 : mid, fs];   // (a four-door's front door is the longer)
}
