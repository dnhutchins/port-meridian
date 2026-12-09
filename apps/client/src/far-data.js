// What the far layer needs to know about a town: its buildings as plain blocks, where its street
// lamps hang and where its streets run. Built from a loaded unit, either in the page (a town you
// have been to) or in the far worker (a town on the horizon, generated in the background with the
// same generator, so its skyline is the real one). Pure data: structured-clone safe.
const LAMP_HEAD = 63.6;   // drawLamp: head at ground + 4 + 59.6, 12.5 out from the post

export function farTownData(W, u) {
  const buildings = u.buildings.filter(b => b.kind !== 'pier').map(b => ({   // (viaduct piers: drawRail draws them far)
    id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, base: b.base, top: b.top, color: b.color, cols: b.cols || null,
    kind: b.kind, levels: b.levels, H: b.H, house: !!b.house, model: b.model || null, deck: !!b.deck, part: !!b.part,
    litRatio: b.litRatio ?? .3, fou: b.fou || 0, fov: b.fov || 0, ridgeX: b.ridgeX, smoke: b.smoke === false ? 0 : 1
  }));
  const lamps = new Float32Array(u.lamps.length * 4);
  u.lamps.forEach((l, i) => {
    const x = l.x + l.dx * 12.5, y = l.y + l.dy * 12.5;
    lamps.set([x, y, W.terrainHeight(l.x, l.y) + LAMP_HEAD, l.lot ? 1 : 0], i * 4);
  });
  // town streets as polylines thinned to ~150-unit steps; highways are drawn from the skeleton
  const roads = [];
  for (const r of u.roads) {
    if (r.kind === 'highway' || r.kind === 'country' || !r.pts || r.pts.length < 2) continue;
    const P = r.pts, out = [P[0]];
    let acc = 0;
    for (let i = 1; i < P.length; i++) {
      acc += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
      if (acc >= 150 || i === P.length - 1) { out.push(P[i]); acc = 0; }
    }
    const pts = new Float32Array(out.length * 3);
    out.forEach((p, i) => pts.set([p.x, p.y, W.terrainHeight(p.x, p.y)], i * 3));
    roads.push({ w: r.width, pts });
  }
  // the airport (flat pad, runway, taxiway, helipads): drawn from here at every distance
  // (one runway or two, each with its taxiway; the tier decides how much of the lighting it has)
  const A = u.layout && u.layout.airport;
  const rect = q => ({ x: q.x, y: q.y, w: q.w, h: q.h });
  const airport = A && A.w > 0 && A.runways && A.runways.length ? { ...rect(A), flip: !!A.flip, tier: A.tier || 'regional', pads: (A.pads || []).map(rect),
    runways: A.runways.map(rect), taxiways: (A.taxiways || []).map(rect), masts: (A.masts || []).map(p => ({ x: p.x, y: p.y })) } : null;
  return { key: u.key, buildings, lamps, roads, airport };
}
