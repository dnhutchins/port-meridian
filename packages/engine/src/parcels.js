// Parcels: the things that fill the ground between the streets, each a small composite laid
// out facing its street — a house with its drive and fenced back garden, a gas station with
// its canopy and pumps, a container yard, a church and its graveyard …
//
// A recipe works in the parcel's own frame: u runs along the street, v away from it (v = 0
// is the edge nearest the street). site() turns that into the world's axis-aligned rects.
// Recipes only call the api handed to them (world.js builds it), so they stay deterministic:
// everything comes from api.fr in a fixed order.

// Sides use the facade order: 0 = -y, 1 = +y, 2 = -x, 3 = +x.
export function frontFrom(nx, ny) { return Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 2 : 3) : (ny > 0 ? 0 : 1); }

export function site(R, front) {
  const F = front < 2 ? R.w : R.h, D = front < 2 ? R.h : R.w;
  const rect = (u, v, du, dv) => front === 0 ? { x: R.x + u, y: R.y + v, w: du, h: dv } : front === 1 ? { x: R.x + u, y: R.y + R.h - v - dv, w: du, h: dv }
    : front === 2 ? { x: R.x + v, y: R.y + u, w: dv, h: du } : { x: R.x + R.w - v - dv, y: R.y + u, w: dv, h: du };
  const pt = (u, v) => front === 0 ? { x: R.x + u, y: R.y + v } : front === 1 ? { x: R.x + u, y: R.y + R.h - v } : front === 2 ? { x: R.x + v, y: R.y + u } : { x: R.x + R.w - v, y: R.y + u };
  const vdir = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][front], udir = front < 2 ? 0 : Math.PI / 2;
  return { R, front, F, D, rect, pt, vdir, udir, alongX: front < 2, side: { front, back: front ^ 1, left: front < 2 ? 2 : 0, right: front < 2 ? 3 : 1 } };
}
// a rect of the given size (along u × along v) laid out at a world point, facing a street on `front`
export function siteRect(cx, cy, front, F, D) { return front < 2 ? { x: cx - F / 2, y: cy - D / 2, w: F, h: D } : { x: cx - D / 2, y: cy - F / 2, w: D, h: F }; }

const overlap = (a, b, p = 0) => a.x < b.x + b.w + p && a.x + a.w > b.x - p && a.y < b.y + b.h + p && a.y + a.h > b.y - p;
const mid = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

const HOUSE_COLS = ['#b9a58c', '#a8b0a4', '#c2b8a3', '#9fa7ad', '#b39a86', '#c9c0ae', '#d6cdb8', '#a99a88', '#bfae95', '#9eaa9c', '#c7b7a0', '#b4b8bc'];
const BRICK_COLS = ['#9a6a52', '#8c5e4a', '#a3735a', '#7f5a4b', '#b0846a'];
const SHED_COLS = ['#7a5d40', '#6b7a5a', '#8a8f8c', '#5f6e7a', '#94623f', '#6c5a48'];
const CONTAINER_COLS = ['#a33b2e', '#2f5b8a', '#3e7a4a', '#c08a2e', '#6b6f72', '#8a4a7a', '#c25a2a', '#2d6f72', '#9c9a8e', '#4a4f8a'];
const SIGN_COLS = ['#c0392b', '#2f6f8f', '#d9a441', '#3f7a52', '#7b4f9a', '#c96f3a', '#1f6f5a'];

// ---------------------------------------------------------------- shared bits
// Scatter non-overlapping rects of a size inside a rect.
function placer(api, A, taken = []) {
  return (w, h, pad = 6, gap = 6) => {
    if (A.w - 2 * pad < w || A.h - 2 * pad < h) return null;
    for (let t = 0; t < 10; t++) {
      const r = { x: A.x + pad + api.fr() * (A.w - 2 * pad - w), y: A.y + pad + api.fr() * (A.h - 2 * pad - h), w, h };
      if (taken.some(q => overlap(q, r, gap))) continue;
      taken.push(r); return r;
    }
    return null;
  };
}
// What fills a back garden. The garden's lot carries `items` (scenery) and `props` (knockable).
const GARDEN_FEATURES = {
  suburb: [['pool', .2], ['tramp', .14], ['swing', .12], ['shed', .16], ['beds', .1], ['line', .08], ['patio', .12], ['kennel', .04], ['playhouse', .04]],
  residential: [['shed', .2], ['beds', .14], ['line', .14], ['patio', .14], ['tramp', .08], ['swing', .06], ['kennel', .08], ['pool', .06], ['bbq', .1]],
  country: [['shed', .26], ['beds', .2], ['line', .16], ['kennel', .12], ['patio', .08], ['swing', .08], ['bbq', .1]],
  uptown: [['patio', .3], ['pool', .16], ['beds', .16], ['shed', .12], ['bbq', .14], ['line', .06], ['tramp', .06]]
};
function roll(api, table) { let r = api.fr(); for (const [k, w] of table) { if (r < w) return k; r -= w; } return table[0][0]; }
function fillGarden(api, L, S, n, area, house) {
  const put = placer(api, L), table = GARDEN_FEATURES[area] || GARDEN_FEATURES.residential, used = new Set();
  // the back door: a patch of patio by the house first, sometimes
  for (let i = 0; i < n; i++) {
    let k = roll(api, table); if (used.has(k)) k = roll(api, table); if (used.has(k)) continue; used.add(k);
    if (k === 'pool') { const r = put(70 + api.fr() * 30, 45 + api.fr() * 20, 14); if (r) L.items.push({ t: 'pool', ...r }); }
    else if (k === 'tramp') { const r = put(36, 36, 10); if (r) L.props.push({ k: 'tramp', x: r.x + 18, y: r.y + 18, a: api.fr() * 6.28, own: true }); }
    else if (k === 'swing') { const r = put(36, 22, 8); if (r) L.props.push({ k: 'swingset', ...mid(r), a: r.w > r.h ? 0 : Math.PI / 2, own: true }); }
    else if (k === 'shed') { const w = 26 + api.fr() * 14, h = 22 + api.fr() * 8, r = put(w, h, 4); if (r) api.building(r, { model: 'shed', part: true, levels: 1, H: 22 + api.fr() * 6, color: api.pick(SHED_COLS), front: S.side.front }); }
    else if (k === 'beds') { const r = put(40 + api.fr() * 30, 30 + api.fr() * 20, 8); if (r) L.items.push({ t: 'beds', ...r, rows: api.fr() < .5 }); }
    else if (k === 'line') { const r = put(50, 8, 10); if (r) L.items.push({ t: 'line', x0: r.x, y0: r.y + 4, x1: r.x + r.w, y1: r.y + 4, seed: Math.floor(api.fr() * 1e5) }); }
    else if (k === 'patio') { const r = put(46 + api.fr() * 20, 30 + api.fr() * 10, 4); if (r) { L.items.push({ t: 'patio', ...r }); L.props.push({ k: 'patioset', ...mid(r), a: 0, umb: api.fr() < .5, own: true }); } }
    else if (k === 'kennel') { const r = put(12, 12, 8); if (r) L.props.push({ k: 'kennel', ...mid(r), a: S.vdir + Math.PI, own: true }); }
    else if (k === 'playhouse') { const r = put(20, 18, 8); if (r) L.props.push({ k: 'playhouse', ...mid(r), a: S.vdir + Math.PI, own: true }); }
    else if (k === 'bbq') { const r = put(10, 8, 8); if (r) L.props.push({ k: 'bbq', ...mid(r), a: api.fr() * 6.28, own: true }); }
  }
  // a tree or two at the back
  for (let i = 0, nt = api.fr() < .6 ? 1 + (api.fr() < .4 ? 1 : 0) : 0; i < nt; i++) { const r = put(22, 22, 10, 10); if (r) api.tree(r.x + 11, r.y + 11, 9 + api.fr() * 5); }
}
function fenceFor(api, area, messy) {
  if (messy) return api.fr() < .6 ? 'wood' : 'chain';
  const t = area === 'suburb' ? [['picket', .35], ['wood', .4], ['hedge', .2], ['chain', .05]] : area === 'uptown' ? [['hedge', .35], ['wall', .35], ['iron', .2], ['wood', .1]]
    : area === 'country' ? [['wood', .5], ['hedge', .3], ['picket', .2]] : [['wood', .45], ['chain', .2], ['wall', .15], ['hedge', .1], ['picket', .1]];
  return roll(api, t);
}
const CAR_TYPES = ['compact', 'compact', 'sport', 'pickup', 'van', 'compact'];

// ---------------------------------------------------------------- recipes
// size: [F min, F max, D min, D max] in world units (10 = 1 m)
export const PARCELS = {
  // A house with a drive down one side (a car on it, often), a fenced back garden and, now
  // and then, a garage at the end of the drive. Messy ones have junk and a wreck out back.
  home: { size: [130, 178, 240, 330], build(api, S, o = {}) {
    const { fr } = api, { F, D } = S, area = S.ak === 'country' ? 'country' : S.ak;
    const garage = !!o.garage, dw = 26, side = garage ? 66 : 34, left = fr() < .5;
    const hw = Math.max(80, Math.min(F - side - 10, 98 + fr() * 36)), hd = 88 + fr() * 30, sb = 18 + fr() * 24;
    if (sb + hd + 80 > D) return false;
    const room = F - side - hw - 6, hu = left ? side + Math.max(0, fr() * room) : 6 + Math.max(0, fr() * room);
    const house = api.building(S.rect(hu, sb, hw, hd), { house: true, levels: 1 + (fr() < .4 ? 1 : 0), color: api.pick(HOUSE_COLS), front: S.front, shop: false, ridgeX: hw >= hd ? S.alongX : !S.alongX });
    // the drive (and garage)
    const gw = 56, du = garage ? (left ? 4 + (gw - dw) / 2 : F - 4 - gw + (gw - dw) / 2) : (left ? 4 : F - dw - 4);
    let dlen = sb + hd * .72;
    if (garage) { const gu = left ? 4 : F - 4 - gw; api.building(S.rect(gu, sb + 12, gw, 62), { model: 'garage', part: true, levels: 1, H: 30, color: house.color, front: S.front }); dlen = sb + 11; }
    const DR = S.rect(du, 0, dw, dlen);
    house.driveLot = api.lot(DR, 'drive', { paved: fr() < .7 });   // the way in: lanes start from its street end
    if (dlen > 56 && fr() < .45) { const c = S.pt(du + dw / 2, dlen - 27); api.car(api.pick(CAR_TYPES), c.x, c.y, S.vdir + (fr() < .6 ? Math.PI : 0), null, { drive: 1 }); }
    else if (garage && fr() < .5) { const c = S.pt(du + dw / 2, Math.max(24, dlen - 24)); if (dlen > 40) api.car(api.pick(CAR_TYPES), c.x, c.y, S.vdir + Math.PI); }
    // the back garden
    const gv = sb + hd + 3, G = api.lot(S.rect(4, gv, F - 8, D - gv - 4), 'garden', { fence: fenceFor(api, area, o.messy), gate: left ? S.side.left : S.side.right, messy: !!o.messy, wrecks: [] });
    house.garden = G;
    if (o.messy) {
      G.junk = true;
      if (fr() < .55) { const p = placer(api, G)(46, 22, 14); if (p) G.wrecks.push({ ...mid(p), a: fr() * 6.28, col: api.pick(['#7a2f2a', '#2f4a6a', '#6a6a2f', '#3f5f4a', '#8a8a8a']), stack: false, flat: fr() < .3 }); }
      if (fr() < .5) fillGarden(api, G, S, 1, 'country', house);
    } else fillGarden(api, G, S, 2 + Math.floor(fr() * 3), area, house);
    // wheelie bins by the drive
    const bp = S.pt(left ? du + dw + 4 : du - 4, sb + hd * .45); G.props.push({ k: 'bin', x: bp.x, y: bp.y, a: S.udir });
    return house;
  } },
  homeGarage: { size: [190, 232, 250, 330], build(api, S) { return PARCELS.home.build(api, S, { garage: true }); } },
  messyHome: { size: [130, 178, 240, 320], build(api, S) { return PARCELS.home.build(api, S, { messy: true }); } },

  // A short terrace: 3–5 narrow houses wall to wall, each with its own little walled garden.
  terrace: { size: [190, 330, 220, 280], build(api, S) {
    const { fr } = api, { F, D } = S, uw = 58 + fr() * 8, n = Math.floor((F - 8) / uw);
    if (n < 2) return false;
    const hd = 92 + fr() * 14, sb = 16 + fr() * 14, base = api.pick(BRICK_COLS.concat(HOUSE_COLS.slice(0, 4))), fence = api.fr() < .5 ? 'wall' : 'wood';
    let first = null;
    for (let i = 0; i < n; i++) {
      const u = 4 + i * uw, col = i % 2 && fr() < .7 ? api.shade(base, .9 + fr() * .2) : base;
      const b = api.building(S.rect(u, sb, uw, hd), { house: true, terrace: true, levels: 2, color: col, front: S.front, shop: false, ridgeX: S.alongX });
      first = first || b;
      const gv = sb + hd + 3; if (D - gv - 4 < 50) continue;
      const G = api.lot(S.rect(u + 1, gv, uw - 2, D - gv - 4), 'garden', { fence, gate: S.side.back });
      fillGarden(api, G, S, 1 + Math.floor(fr() * 2), 'residential');
    }
    return first;
  } },

  // A block of flats with a car park behind and bins at the side.
  apartments: { size: [220, 320, 280, 380], build(api, S) {
    const { fr } = api, { F, D } = S, sb = 26 + fr() * 14, bd = 110 + fr() * 40;
    const b = api.building(S.rect(14, sb, F - 28, bd), { levels: 3 + Math.floor(fr() * 3), color: api.pick(['#a39784', '#8e9590', '#b2a48e', '#93897e', '#9a8f86', '#c0b6a2']), front: S.front, shop: false, apts: true });
    const pv = sb + bd + 18; if (D - pv - 8 >= 110) api.parking(S.rect(10, pv, F - 20, D - pv - 8), { occ: .55 });
    for (let i = 0; i < 3; i++) { const p = S.pt(i ? F - 18 : 18, sb + 20 + i * 18); api.tree(p.x, p.y, 8 + fr() * 4); }
    return b;
  } },

  // A church: the nave runs back from the street, the tower and spire stand at its front, and the
  // graveyard is beside it or behind.
  church: { size: [230, 300, 320, 420], build(api, S) {
    const { fr } = api, { F, D } = S, nw = 92 + fr() * 20, nl = 190 + fr() * 40, uc = F / 2 + (fr() < .5 ? -1 : 1) * (F - nw) * .22, sb = 48;
    if (sb + nl + 10 > D) return false;
    const col = api.pick(['#a39a88', '#b5ab95', '#8f8a80', '#9c8b78']), nu = uc - nw / 2;
    const nave = api.building(S.rect(nu, sb, nw, nl), { model: 'church', levels: 2, H: 60, color: col, front: S.front, ridgeX: !S.alongX, shop: false });
    api.building(S.rect(uc - 19, sb - 40, 38, 39), { model: 'steeple', part: true, levels: 4, H: 130 + fr() * 50, color: col, front: S.front });
    // the graveyard on the wider side
    const leftRoom = nu - 4, rightRoom = F - (nu + nw) - 4, onLeft = leftRoom > rightRoom, gw = Math.max(leftRoom, rightRoom) - 6;
    if (gw >= 70) {
      const G = api.lot(S.rect(onLeft ? 4 : nu + nw + 6, 20, gw, D - 24), 'cemetery', { fence: fr() < .5 ? 'iron' : 'hedge', gate: S.side.front });
      for (let v = 20; v < G[S.alongX ? 'h' : 'w'] - 14; v += 22) for (let u = 14; u < gw - 10; u += 18) {
        if (fr() < .22) continue;
        const p = S.alongX ? { x: G.x + u, y: G.y + v } : { x: G.x + v, y: G.y + u };
        G.items.push({ t: 'stone', x: p.x + (fr() - .5) * 3, y: p.y, a: S.vdir + Math.PI + (fr() - .5) * .12, s: fr() < .12 ? 2 : fr() < .3 ? 1 : 0 });
      }
      for (let i = 0; i < 3; i++) { const p = { x: G.x + 10 + fr() * (G.w - 20), y: G.y + 10 + fr() * (G.h - 20) }; api.tree(p.x, p.y, 7 + fr() * 4); }
    }
    return nave;
  } },

  // A school: a two-storey block on the street, a basketball court and a playground behind.
  school: { size: [300, 380, 300, 360], build(api, S) {
    const { F, D } = S, sb = 34;
    const b = api.building(S.rect(16, sb, F - 32, 96), { levels: 2, color: api.pick(BRICK_COLS), front: S.front, shop: false, school: true });
    const v0 = sb + 96 + 18, dep = D - v0 - 6; if (dep < 150) return b;
    const cw = Math.min(280, F * .58);
    PARCELS.court.make(api, S.rect(8, v0, cw, Math.min(dep, 152)), 'basket', S.alongX);
    if (F - cw - 22 >= 110) PARCELS.playground.make(api, S.rect(cw + 16, v0, F - cw - 24, Math.min(dep, 170)), S);
    return b;
  } },

  // Gas station: a forecourt with a canopy over two or three pump islands, the shop at the back,
  // a tall price sign on the corner.
  gas: { size: [210, 270, 190, 240], build(api, S) {
    const { fr } = api, { F, D } = S, kd = 64, kv = D - kd - 6;
    const brand = api.pick(['#c0392b', '#1f6f5a', '#2f5b8a', '#d9a441', '#7b4f9a']);
    const L = api.lot(S.rect(0, 0, F, kv - 2), 'forecourt', { brand });
    const cu0 = F * .14, cu1 = F * .86, cv0 = 26, cv1 = Math.min(kv - 30, cv0 + 92), C = S.rect(cu0, cv0, cu1 - cu0, cv1 - cv0);
    L.items.push({ t: 'canopy', ...C, col: brand }); L.canopy = C;
    const n = F > 240 ? 3 : 2;
    for (let i = 0; i < n; i++) { const u = cu0 + (cu1 - cu0) * (i + .5) / n; api.building(S.rect(u - 5, cv0 + 18, 10, cv1 - cv0 - 36), { model: 'island', part: true, levels: 1, H: 16, color: '#b8bab4', brand, front: S.front }); }
    api.building(S.rect(F / 2 - 52, kv, 104, kd), { store: true, shop: true, levels: 1, H: 42, color: '#d8d6ce', front: S.front, awning: brand, sign: brand, gasShop: true });
    const sp = S.pt(fr() < .5 ? 10 : F - 10, 10); L.items.push({ t: 'pricesign', ...sp, a: S.vdir + Math.PI, col: brand });
    L.props.push({ k: 'bin', ...S.pt(F / 2 + 60, kv - 8), a: S.udir }, { k: 'bin', ...S.pt(F / 2 - 60, kv - 8), a: S.udir });
    if (fr() < .5) { const c = S.pt(F / 2 + (fr() < .5 ? -1 : 1) * 70, kv - 28); api.car(api.pick(CAR_TYPES), c.x, c.y, S.vdir + Math.PI); }
    return L;
  } },

  // A strip mall: a row of shops at the back with their car park in front.
  strip: { size: [300, 460, 230, 300], build(api, S) {
    const { fr } = api, { F, D } = S;
    const b = api.building(S.rect(6, D - 96, F - 12, 90), { store: true, shop: true, levels: 1, H: 46, color: api.pick(['#c8b59a', '#b7a48d', '#c4a383', '#d0c3a8', '#bdb6aa']), front: S.front, units: 3 + Math.floor(fr() * 3) });
    api.parking(S.rect(6, 6, F - 12, D - 112), { occ: .4 });
    return b;
  } },

  // A roadside diner: a chrome-and-stripe box, a few spaces, a pole sign.
  diner: { size: [170, 220, 170, 220], build(api, S) {
    const { fr } = api, { F, D } = S, left = fr() < .5, dw = 96;
    const b = api.building(S.rect(left ? 8 : F - dw - 8, D - 66, dw, 56), { model: 'diner', levels: 1, H: 34, color: '#c9ccc8', front: S.front, stripe: api.pick(['#b8322a', '#2a6fb8', '#2f8a5a', '#d08a2a']) });
    api.parking(S.rect(6, 6, F - 12, D - 82), { occ: .35 });
    const L = api.lot(S.rect(left ? F - 24 : 4, D - 60, 20, 40), 'verge', {});
    L.items.push({ t: 'polesign', ...S.pt(left ? F - 14 : 14, D - 40), a: S.vdir + Math.PI, col: b.stripe, h: 72 });
    return b;
  } },

  // A motel: a long two-storey row of rooms with a walkway, parking in front, a sign by the road.
  motel: { size: [280, 380, 220, 280], build(api, S) {
    const { F, D } = S;
    const b = api.building(S.rect(8, D - 68, F - 16, 60), { model: 'motel', levels: 2, H: 58, color: api.pick(['#d8c8a8', '#c8b8a0', '#e0d0b8', '#b8c8c0']), front: S.front, doorCol: api.pick(['#8a3a2a', '#2a5a7a', '#3a6a4a', '#7a5a2a']) });
    api.parking(S.rect(8, 22, F - 16, D - 96), { occ: .35 });
    const L = api.lot(S.rect(4, 2, 20, 18), 'verge', {});
    L.items.push({ t: 'polesign', ...S.pt(14, 11), a: S.vdir + Math.PI, col: api.pick(SIGN_COLS), h: 90, motel: true });
    return b;
  } },

  // A car dealer: a glass showroom at the back, the forecourt packed with cars under bunting.
  dealer: { size: [280, 380, 250, 320], build(api, S) {
    const { fr } = api, { F, D } = S;
    const b = api.building(S.rect(F * .22, D - 86, F * .56, 78), { model: 'showroom', levels: 1, H: 48, color: '#e4e6e2', front: S.front, shop: true });
    const L = api.parking(S.rect(6, 6, F - 12, D - 102), { occ: .9, sale: true });
    L.dealer = true; L.items = [];
    const a = S.pt(6, 4), e = S.pt(F - 6, 4); L.items.push({ t: 'bunting', x0: a.x, y0: a.y, x1: e.x, y1: e.y, seed: Math.floor(fr() * 1e5) });
    for (const u of [10, F - 10]) L.items.push({ t: 'flag', ...S.pt(u, 6), col: api.pick(SIGN_COLS) });
    return b;
  } },

  // Container yard: stacks one to three high in paired rows, a gravel yard, a chain-link fence.
  containers: { size: [320, 480, 280, 420], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'containers', { fence: 'chain', gate: S.side.front, access: true });
    const stunt = fr() < .5 && F >= 330, v0 = stunt ? 150 : 50;
    if (stunt) {
      // two container ramps facing each other across the front strip: launch off one, land on (or over) the other
      const col = api.pick(CONTAINER_COLS), a = S.pt(F * .3, 78), b = S.pt(F * .72, 78);
      if (api.ramp(a.x, a.y, S.udir, 120, 44, 40, { lot: L, style: 'container', col })) L.stunt = true;
      api.ramp(b.x, b.y, S.udir + Math.PI, 110, 44, 34, { lot: L, style: 'container', col: api.pick(CONTAINER_COLS) });
    }
    for (let v = v0; v + 52 < D - 14; v += 100) for (let u = 22; u + 62 < F - 18; u += 70) for (let k = 0; k < 2; k++) {
      if (fr() < .16) continue;
      const n = 1 + Math.floor(fr() * 3), cols = []; for (let i = 0; i < n; i++) cols.push(api.pick(CONTAINER_COLS));
      api.building(S.rect(u, v + k * 27, 62, 25), { model: 'container', part: true, levels: n, H: 26 * n, color: cols[0], cols, front: S.front, alongU: true });
    }
    if (fr() < .6) { const c = S.pt(F / 2, 28); api.car('truck', c.x, c.y, S.udir + (fr() < .5 ? Math.PI : 0)); }
    for (let i = 0; i < 3; i++) { const p = S.pt(16 + fr() * (F - 32), 12 + fr() * 24); L.props.push({ k: fr() < .5 ? 'pallet' : 'barrel', ...p, a: fr() * 6.28 }); }
    return L;
  } },

  // Self storage: rows of long low units with roll-up doors, an office cabin at the gate.
  storage: { size: [260, 380, 260, 360], build(api, S) {
    const { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'storage', { fence: 'chain', gate: S.side.front, access: true });
    api.building(S.rect(14, 14, 62, 34), { model: 'cabin', part: true, levels: 1, H: 28, color: api.pick(['#e2e0d8', '#d8c870', '#c8d0d8']), front: S.front });
    const door = api.pick(['#d2692a', '#2a6fb8', '#c83a2a', '#d8b02a', '#3a8a5a']);
    for (let v = 74; v + 46 < D - 16; v += 92) api.building(S.rect(30, v, F - 60, 46), { model: 'storage', part: true, levels: 1, H: 30, color: '#c8c8c0', door, front: S.front, alongU: true });
    return L;
  } },

  // A depot: a warehouse at the back with trucks at its loading doors.
  depot: { size: [320, 460, 320, 420], build(api, S) {
    const { fr } = api, { F, D } = S, wd = Math.min(190, D * .5);
    const b = api.building(S.rect(10, D - wd - 6, F - 20, wd), { kind: 'warehouse', levels: 1, H: 76 + fr() * 24, color: api.pick(['#8f9a99', '#7d8784', '#9a948a', '#a49a86']), front: S.front, shop: false, docks: true });
    const L = api.lot(S.rect(6, 6, F - 12, D - wd - 18), 'depot', { access: true });
    const n = 2 + Math.floor(fr() * 3);
    for (let i = 0; i < n; i++) { if (fr() < .25) continue; const c = S.pt(30 + (F - 60) * (i + .5) / n, D - wd - 48); api.car('truck', c.x, c.y, S.vdir); }
    for (let i = 0; i < 5; i++) { const p = S.pt(14 + fr() * (F - 28), 14 + fr() * (D - wd - 90)); L.props.push({ k: fr() < .6 ? 'pallet' : 'crate', ...p, a: fr() * 6.28 }); }
    return b;
  } },

  // Building site: a hoarding round the plot, a concrete frame going up, a cabin, piles of
  // stuff and (on the bigger ones) a tower crane.
  site: { size: [230, 360, 230, 340], build(api, S) {
    const { fr } = api, { F, D } = S, dt = S.ak === 'downtown' || S.ak === 'uptown';
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'site', { fence: 'hoarding', gate: S.side.front, access: true, hoard: api.pick(['#2f5b8a', '#3e7a4a', '#c08a2e', '#8a8a82', '#a33b2e']) });
    const lv = dt ? 3 + Math.floor(fr() * 6) : 2 + Math.floor(fr() * 3), fu = F * (.2 + fr() * .1), fv = D * .3;
    api.building(S.rect(fu, fv, F * .5, D * .46), { model: 'frame', part: true, levels: lv, H: lv * 29, done: Math.floor(fr() * lv * .6), color: '#a8aaa4', front: S.front });
    api.building(S.rect(F - 76, 16, 62, 30), { model: 'cabin', part: true, levels: 1, H: 28, color: api.pick(['#e2e0d8', '#d8c870', '#e8a030']), front: S.front });
    if (lv >= 4 || fr() < .3) { const p = S.pt(fu - 22 > 30 ? fu - 22 : F * .82, D * .7); L.items.push({ t: 'crane', ...p, h: lv * 29 + 110 + fr() * 60, jib: 160 + fr() * 80, a: fr() * 6.28, col: api.pick(['#e0b020', '#d05a20', '#e8e4d8']) }); }
    if (fr() < .45) { const p = S.pt(80, D * .16); if (api.ramp(p.x, p.y, S.udir + (fr() < .5 ? 0 : Math.PI), 96, 38, 28 + fr() * 8, { lot: L, style: 'planks' })) L.stunt = true; }
    const put = placer(api, L, [S.rect(20, D * .16 - 26, 120, 52)]);
    for (let i = 0; i < 4; i++) { const r = put(26, 26, 14, 30); if (!r) continue; const k = api.pick(['sand', 'gravel', 'pipes', 'rebar', 'bricks']); L.items.push({ t: 'pile', ...mid(r), k, a: fr() * 6.28 }); }
    for (let i = 0; i < 5; i++) { const p = S.pt(16 + fr() * (F - 32), 14 + fr() * 30); L.props.push({ k: api.pick(['cone', 'cone', 'barrier', 'pallet', 'barrel']), ...p, a: S.udir + (fr() - .5) * .4 }); }
    return L;
  } },

  // Lumber yard: racks of timber in rows, a cabin office.
  lumber: { size: [260, 380, 260, 360], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'lumber', { fence: 'chain', gate: S.side.front, access: true });
    api.building(S.rect(14, 14, 62, 34), { model: 'cabin', part: true, levels: 1, H: 28, color: '#d8c870', front: S.front });
    for (let v = 70; v + 24 < D - 20; v += 52) for (let u = 20; u + 70 < F - 20; u += 84) { if (fr() < .2) continue; const c = S.pt(u + 35, v + 12); L.items.push({ t: 'lumber', ...c, a: S.udir, l: 66, h: 6 + Math.floor(fr() * 4) * 4, pipe: fr() < .2 }); }
    return L;
  } },

  // Fuel tanks behind a low bund wall.
  tanks: { size: [280, 400, 220, 300], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'tankfarm', { fence: 'chain', gate: S.side.front, access: true });
    const r = 34 + fr() * 18, n = Math.max(1, Math.floor((F - 30) / (2 * r + 26)));
    for (let i = 0; i < n; i++) { const u = 20 + i * (2 * r + 26); api.building(S.rect(u, D / 2 - r + 10, 2 * r, 2 * r), { model: 'tank', part: true, levels: 1, H: 44 + fr() * 30, color: api.pick(['#e2e2dc', '#d8dcd8', '#c8ccc4']), front: S.front }); }
    const a = S.pt(14, D / 2 + 10), e = S.pt(F - 14, D / 2 + 10); L.items.push({ t: 'pipes', x0: a.x, y0: a.y, x1: e.x, y1: e.y });
    return L;
  } },

  // ---- heavy industry (mostly the zone round an airport; v17.3) ----
  // A works: a long sawtooth-roofed shed at the back, its boiler house beside it with one to
  // three smokestacks (30–62 m, banded red and white at the top), a pipe rack from the boiler
  // house into the shed, trucks at the shed doors.
  factory: { size: [380, 540, 320, 440], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'works', { fence: 'chain', gate: S.side.front, access: true });
    const fw = Math.round(F * (.56 + fr() * .12)), fd = Math.round(D * (.5 + fr() * .14)), su = F - fw - 12, sv = D - fd - 12;
    const shed = api.building(S.rect(su, sv, fw, fd), { model: 'factory', noProps: true, levels: 1, H: 86 + fr() * 34, color: api.pick(['#8a6a58', '#7d6a5c', '#8f8a80', '#9a8a74', '#6f7a78', '#a08a6e']), roofCol: api.pick(['#6a6e70', '#5d6466', '#7a7468']), front: S.front, alongU: true, shop: false, docks: true });
    const ws = su - 22;   // the strip beside the shed: boiler house and stacks
    if (ws >= 70) {
      const bh = Math.min(fd * .5, 150), boiler = api.building(S.rect(10, sv, ws, bh), { levels: 2, H: 70 + fr() * 20, color: api.pick(['#8c5e4a', '#9a6a52', '#7f5a4b', '#8f8a80']), kind: 'warehouse', front: S.front, shop: false });
      const n = 1 + (fr() < .5 ? 1 : 0) + (fr() < .2 ? 1 : 0), sw = Math.min(40, ws - 24), H = 300 + fr() * 320, col = api.pick(['#9a6a52', '#a8a49a', '#b4b0a6', '#8c5e4a']);
      for (let i = 0; i < n; i++) { const v = sv + bh + 26 + i * (sw + 30); if (v + sw > D - 14) break; api.building(S.rect(10 + (ws - sw) / 2, v, sw, sw), { model: 'stack', noProps: true, levels: 1, H: H * (1 - i * .12), color: col, front: S.front, shop: false, smoke: fr() < .85 }); }
      const a = S.pt(10 + ws / 2, sv + bh * .5), b = S.pt(su + 6, sv + bh * .5); L.items.push({ t: 'piperack', x0: a.x, y0: a.y, x1: b.x, y1: b.y, h: 44, n: 3 });
      void boiler;
    }
    const nt = 1 + Math.floor(fr() * 3);
    for (let i = 0; i < nt; i++) { const c = S.pt(su + fw * (i + .5) / nt, sv - 36); api.car('truck', c.x, c.y, S.vdir); }
    for (let i = 0; i < 6; i++) { const p = S.pt(14 + fr() * (F - 28), 14 + fr() * Math.max(10, sv - 80)); L.props.push({ k: api.pick(['pallet', 'pallet', 'barrel', 'crate']), ...p, a: fr() * 6.28 }); }
    return shed;
  } },

  // A grain mill: a row (or two) of tall concrete silos at the back, the elevator headhouse at the
  // end of the row standing over them, a conveyor gallery down to the mill shed by the road.
  mill: { size: [300, 420, 320, 440], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'works', { fence: 'chain', gate: S.side.front, access: true });
    const d = 50 + Math.floor(fr() * 12), hw = 62, rows = D > 360 && fr() < .6 ? 2 : 1, H = 250 + fr() * 90, col = api.pick(['#c8c4b8', '#cfc9bc', '#bdb8ac']);
    const n = Math.max(2, Math.floor((F - hw - 40) / (d + 2))), v0 = D - 14 - rows * (d + 2);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) api.building(S.rect(16 + i * (d + 2), v0 + r * (d + 2), d, d), { model: 'gsilo', noProps: true, levels: 1, H, color: col, front: S.front, shop: false });
    const hu = 16 + n * (d + 2) + 4, hd = Math.min(rows * (d + 2) + 20, 130);
    api.building(S.rect(hu, D - 12 - hd, hw, hd), { model: 'headhouse', noProps: true, levels: 1, H: H + 70 + fr() * 30, color: col, front: S.front, shop: false });
    const mv = 40, md = Math.max(80, v0 - mv - 70), mw = Math.min(F - 40, 200 + fr() * 80);
    if (md >= 70) {
      api.building(S.rect(F - mw - 16, mv, mw, md), { model: 'factory', noProps: true, levels: 1, H: 64 + fr() * 16, color: api.pick(['#b8a88c', '#a89c86', '#c0b49c']), roofCol: '#7a7468', front: S.front, alongU: true, shop: false });
      const a = S.pt(hu + hw / 2, D - 12 - hd / 2), b = S.pt(F - mw / 2 - 16, mv + md * .5); L.items.push({ t: 'conveyor', x0: a.x, y0: a.y, z0: H + 40, x1: b.x, y1: b.y, z1: 62 });
    }
    if (fr() < .7) { const c = S.pt(60, 30); api.car('truck', c.x, c.y, S.udir); }
    return L;
  } },

  // A chemical plant: the control building by the gate, a main pipe rack along the plant, a row of
  // distillation columns behind it with spheres and tanks, and a flare stack in the far corner.
  chemical: { size: [520, 700, 420, 540], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'plant', { fence: 'chain', gate: S.side.front, access: true });
    api.building(S.rect(16, 16, 110, 56), { levels: 2, H: 62, color: api.pick(['#d8d4c8', '#cfd4d6', '#e0dccf']), kind: 'block', front: S.front, shop: false });
    const rv = 104, a = S.pt(20, rv), b = S.pt(F - 20, rv); L.items.push({ t: 'piperack', x0: a.x, y0: a.y, x1: b.x, y1: b.y, h: 52, n: 5 });
    // columns and spheres in a band behind the rack
    let u = 30; const bandV = rv + 34;
    const cols = 2 + Math.floor(fr() * 3), CH = 220 + fr() * 160;
    for (let i = 0; i < cols && u + 30 < F * .62; i++) { const cw = 24 + Math.floor(fr() * 10); api.building(S.rect(u, bandV + fr() * 20, cw, cw), { model: 'column', noProps: true, levels: 1, H: CH * (.7 + fr() * .45), color: api.pick(['#dcdedb', '#d2d6d4', '#e4e2dc']), front: S.front, shop: false });
      const p = S.pt(u + cw / 2, rv), q = S.pt(u + cw / 2, bandV + 4); L.items.push({ t: 'piperack', x0: p.x, y0: p.y, x1: q.x, y1: q.y, h: 30, n: 2 }); u += cw + 34 + fr() * 20; }
    const ns = 1 + Math.floor(fr() * 3);
    for (let i = 0; i < ns; i++) { const sd = 70 + Math.floor(fr() * 22); if (u + sd > F - 40) break; api.building(S.rect(u, bandV + 6, sd, sd), { model: 'sphere', noProps: true, levels: 1, H: sd * .92 + 20, color: '#eceeec', front: S.front, shop: false }); u += sd + 24; }
    // tanks at the back, the flare in the far corner
    const tv = Math.max(bandV + 140, D * .62), tr = 34 + fr() * 14;
    let tu = 24; while (tu + 2 * tr < F - 70) { if (D - 14 - tv >= 2 * tr) api.building(S.rect(tu, tv, 2 * tr, 2 * tr), { model: 'tank', noProps: true, levels: 1, H: 50 + fr() * 30, color: api.pick(['#e2e2dc', '#d8dcd8', '#c8ccc4', '#d9d2c0']), front: S.front }); tu += 2 * tr + 22; }
    api.building(S.rect(F - 44, D - 44, 18, 18), { model: 'flare', noProps: true, levels: 1, H: 340 + fr() * 140, color: '#9a9e9c', front: S.front, shop: false });
    for (let i = 0; i < 4; i++) { const p = S.pt(20 + fr() * (F - 40), 76 + fr() * 18); L.props.push({ k: api.pick(['barrel', 'barrel', 'cone']), ...p, a: fr() * 6.28 }); }
    return L;
  } },

  // A tank farm: two rows of big storage tanks inside a concrete bund, pipes along the rows, the
  // pump house by the gate.
  tankfarm: { size: [400, 560, 320, 440], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'tankfarm', { fence: 'chain', gate: S.side.front, access: true });
    api.building(S.rect(14, 14, 64, 40), { model: 'cabin', part: true, levels: 1, H: 34, color: api.pick(['#e2e0d8', '#c8d0d8']), front: S.front });
    const bund = S.rect(16, 70, F - 32, D - 86); L.items.push({ t: 'bund', x: bund.x, y: bund.y, w: bund.w, h: bund.h });
    const r = 46 + fr() * 22, rows = D - 100 > 4 * r + 40 ? 2 : 1, col = api.pick(['#e2e2dc', '#d8dcd8', '#d9d2c0', '#c8ccc4']), H = 70 + fr() * 50;
    for (let k = 0; k < rows; k++) {
      const v = 82 + k * (2 * r + 26), n = Math.max(1, Math.floor((F - 50) / (2 * r + 24)));
      for (let i = 0; i < n; i++) api.building(S.rect(26 + i * (2 * r + 24), v, 2 * r, 2 * r), { model: 'tank', noProps: true, levels: 1, H: H * (.85 + fr() * .3), color: col, front: S.front });
      const a = S.pt(22, v + 2 * r + 12), e = S.pt(F - 22, v + 2 * r + 12); L.items.push({ t: 'pipes', x0: a.x, y0: a.y, x1: e.x, y1: e.y });
    }
    if (fr() < .6) { const c = S.pt(F * .6, 40); api.car('truck', c.x, c.y, S.udir); }
    return L;
  } },

  // A distribution warehouse: a big shed with a long row of loading doors, trailers backed up to it.
  logistics: { size: [460, 640, 380, 520], build(api, S) {
    const { fr } = api, { F, D } = S, wd = Math.round(D * (.56 + fr() * .1));
    const b = api.building(S.rect(10, D - wd - 8, F - 20, wd), { kind: 'warehouse', levels: 1, H: 110 + fr() * 30, color: api.pick(['#c8ccc8', '#b8c0c4', '#d0ccc0', '#9aa4a8']), front: S.front, shop: false, docks: true, big: true });
    const L = api.lot(S.rect(6, 6, F - 12, D - wd - 20), 'depot', { access: true });
    const n = Math.floor((F - 60) / 46);
    for (let i = 0; i < n; i++) { if (fr() < .45) continue; const c = S.pt(30 + 46 * (i + .5), D - wd - 54); api.car('truck', c.x, c.y, S.vdir); }
    for (let i = 0; i < 6; i++) { const p = S.pt(14 + fr() * (F - 28), 14 + fr() * Math.max(10, D - wd - 130)); L.props.push({ k: api.pick(['pallet', 'crate', 'pallet']), ...p, a: fr() * 6.28 }); }
    return b;
  } },

  // A trailer park: rows of mobile homes on gravel pads, a car here and there.
  trailers: { size: [320, 440, 330, 440], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'trailers', { access: true });
    for (let v = 24; v + 140 < D - 10; v += 196) for (let u = 18; u + 46 < F - 14; u += 88) {
      if (fr() < .12) continue;
      api.building(S.rect(u, v, 46, 140), { model: 'mobile', part: true, levels: 1, H: 30, color: api.pick(['#e8e4da', '#d8e0e0', '#e8dcc8', '#d0d8c8', '#e0d0d0']), stripe: api.pick(['#7a8a9a', '#8a5a4a', '#5a7a5a', '#4a5a7a']), front: S.front, alongU: false });
      if (fr() < .45) { const c = S.pt(u + 68, v + 40); api.car(api.pick(CAR_TYPES), c.x, c.y, S.vdir + (fr() < .5 ? 0 : Math.PI)); }
    }
    return L;
  } },

  // Playground: a soft surface, swings, a slide, a climbing frame, a sandpit, benches.
  playground: { size: [150, 210, 150, 210], make(api, R, S) {
    const L = api.lot(R, 'playground', { fence: 'picket', gate: S ? S.side.front : 0 }), put = placer(api, L), fr = api.fr;
    for (const [t, w, h] of [['swing', 44, 24], ['slide', 40, 16], ['climber', 34, 34], ['sandbox', 34, 30], ['roundabout', 26, 26], ['springer', 10, 10]]) {
      if (t === 'springer' && fr() < .5) continue; const r = put(w, h, 12, 10); if (!r) continue;
      if (t === 'sandbox') L.items.push({ t, ...r }); else L.props.push({ k: t === 'swing' ? 'swingset' : t, ...mid(r), a: r.w >= r.h ? 0 : Math.PI / 2, own: true });
    }
    for (const [u, v] of [[.2, .08], [.8, .08]]) { const p = { x: L.x + L.w * u, y: L.y + L.h * v }; L.props.push({ k: 'bench', ...p, a: 0 }); }
    L.props.push({ k: 'bin', x: L.x + L.w * .5, y: L.y + 8, a: 0 });
    return L;
  }, build(api, S) { const L = PARCELS.playground.make(api, S.rect(6, 6, S.F - 12, S.D - 12), S); for (let i = 0; i < 2; i++) { const p = S.pt(i ? S.F - 4 : 4, S.D - 4); api.tree(p.x, p.y, 9); } return L; } },

  // Basketball or tennis behind a chain-link fence.
  court: { size: [170, 200, 290, 380], make(api, R, kind, alongX) {
    const L = api.lot(R, 'court', { court: kind, alongX: R.w >= R.h, fence: 'chain', gate: R.w >= R.h ? 0 : 2, col: api.pick(kind === 'tennis' ? ['#3f7a52', '#3a5f8a', '#b0583a'] : ['#3a5f8a', '#8a4a3a', '#4a6a4a', '#7a7d80']) });
    const ax = L.alongX, cx = R.x + R.w / 2, cy = R.y + R.h / 2, len = ax ? R.w : R.h;
    if (kind === 'basket') for (const s of [-1, 1]) L.props.push({ k: 'hoop', own: true, x: ax ? cx + s * (len / 2 - 14) : cx, y: ax ? cy : cy + s * (len / 2 - 14), a: ax ? (s > 0 ? Math.PI : 0) : (s > 0 ? -Math.PI / 2 : Math.PI / 2) });
    else L.items.push({ t: 'net', x0: ax ? cx : R.x + 14, y0: ax ? R.y + 14 : cy, x1: ax ? cx : R.x + R.w - 14, y1: ax ? R.y + R.h - 14 : cy });
    return L;
  }, build(api, S) { const tennis = api.fr() < .4; return PARCELS.court.make(api, S.rect(10, 10, Math.min(S.F - 20, tennis ? 180 : 156), Math.min(S.D - 20, tennis ? 360 : 286)), tennis ? 'tennis' : 'basket'); } },

  // Allotments: a grid of plots with crops, sheds and water butts, behind a fence.
  allotment: { size: [230, 330, 230, 330], build(api, S) {
    const { fr } = api, { F, D } = S;
    const L = api.lot(S.rect(4, 4, F - 8, D - 8), 'allotment', { fence: 'chain', gate: S.side.front, access: true });
    for (let v = 24; v + 56 < D - 12; v += 66) for (let u = 16; u + 60 < F - 14; u += 68) {
      if (fr() < .12) continue;
      const r = S.rect(u, v, 60, 56); L.items.push({ t: 'plot', ...r, crop: Math.floor(fr() * 5), rows: S.alongX === (fr() < .5) });
      const extra = fr();   // a shed on three plots in ten, a water butt on two
      if (extra < .3) { api.building(S.rect(u + 44, v + 40, 14, 14), { model: 'shed', part: true, levels: 1, H: 18, color: api.pick(SHED_COLS), front: S.front }); }
      else if (extra < .5) { const p = S.pt(u + 54, v + 50); L.props.push({ k: 'barrel', ...p, a: 0 }); }
    }
    return L;
  } },

  // A sports pitch: lines, goals at each end, a small clubhouse when there's room.
  pitch: { size: [520, 700, 380, 480], build(api, S) {
    const { F, D } = S, pw = Math.min(F - 40, 600), pd = Math.min(D - 70, 400);
    const L = api.lot(S.rect((F - pw) / 2, 20, pw, pd), 'pitch', { alongX: S.alongX, access: true });
    const ax = S.alongX, cx = L.x + L.w / 2, cy = L.y + L.h / 2;
    for (const s of [-1, 1]) L.props.push({ k: 'goal', own: true, x: ax ? cx + s * (L.w / 2 - 2) : cx, y: ax ? cy : cy + s * (L.h / 2 - 2), a: ax ? Math.PI / 2 : 0 });   // a: along the crossbar
    if (D - pd - 30 >= 50) api.building(S.rect(F / 2 - 50, pd + 30, 100, Math.min(56, D - pd - 36)), { levels: 1, H: 36, color: api.pick(['#a39784', '#8e9590', '#b2a48e']), front: S.front, shop: false });
    return L;
  } },

  // A pocket park: grass, a few trees, benches.
  green: { size: [150, 240, 150, 240], build(api, S) {
    const { fr } = api, { F, D } = S, L = api.lot(S.rect(4, 4, F - 8, D - 8), 'green', {});
    for (let i = 0, n = 3 + Math.floor(fr() * 4); i < n; i++) { const p = { x: L.x + 18 + fr() * (L.w - 36), y: L.y + 18 + fr() * (L.h - 36) }; api.tree(p.x, p.y, 10 + fr() * 6); }
    L.props.push({ k: 'bench', ...S.pt(F * .3, 14), a: S.udir }, { k: 'bench', ...S.pt(F * .7, 14), a: S.udir }, { k: 'bin', ...S.pt(F * .5, 12), a: S.udir });
    return L;
  } }
};

// ---------------------------------------------------------------- country
// A farmstead's extras around its house (H) and barn (B): a fenced garden behind the house,
// silos by the barn, a farmyard with bales, maybe a pen, an orchard or greenhouses.
export function farmExtras(api, S, H, Bn) {
  const { fr } = api, out = [];
  // the garden behind the house
  const gd = 70 + fr() * 40, back = S.vdir, G = { x: 0, y: 0, w: 0, h: 0 };
  const hx = H.x + H.w / 2, hy = H.y + H.h / 2, along = S.alongX ? H.w + 20 : H.h + 20, deep = S.alongX ? H.h : H.w;
  const gc = { x: hx + Math.cos(back) * (deep / 2 + 4 + gd / 2), y: hy + Math.sin(back) * (deep / 2 + 4 + gd / 2) };
  Object.assign(G, siteRect(gc.x, gc.y, S.front, along, gd));
  if (api.free(G, 4)) { const L = api.lot(G, 'garden', { fence: fenceFor(api, 'country'), gate: S.side.front }); fillGarden(api, L, S, 2 + Math.floor(fr() * 2), 'country'); out.push(L); }
  if (Bn) {
    // silos at the barn's end
    const n = fr() < .7 ? 1 + Math.floor(fr() * 2) : 0, r = 18 + fr() * 6;
    for (let i = 0; i < n; i++) {
      const R = S.alongX ? { x: Bn.x + Bn.w + 10 + i * (2 * r + 8), y: Bn.y + 10, w: 2 * r, h: 2 * r } : { x: Bn.x + 10, y: Bn.y + Bn.h + 10 + i * (2 * r + 8), w: 2 * r, h: 2 * r };
      if (api.free(R, 4)) api.building(R, { model: 'silo', part: true, farm: true, levels: 1, H: 110 + fr() * 40, color: api.pick(['#c8ccc8', '#b8bcb8', '#8a9aa8', '#a84a3a']), front: S.front });
    }
    // a farmyard of bales in front of the barn
    // (at the barn's other end from the silos)
    const F = S.alongX ? { x: Bn.x - 104, y: Bn.y, w: 94, h: Bn.h } : { x: Bn.x, y: Bn.y - 104, w: Bn.w, h: 94 };
    if (api.free(F, 4)) { const L = api.lot(F, 'farmyard', {}); for (let i = 0, k = 2 + Math.floor(fr() * 5); i < k; i++) { const p = { x: L.x + 10 + fr() * (L.w - 20), y: L.y + 10 + fr() * (L.h - 20) }; L.items.push({ t: 'bale', ...p, a: fr() * 6.28, round: fr() < .6 }); } out.push(L); }
  }
  // a pen, an orchard or greenhouses further back
  const what = fr(), off = 60 + fr() * 160, sd = (fr() < .5 ? -1 : 1) * (330 + fr() * 160), c = { x: hx + Math.cos(back) * off + Math.cos(S.udir) * sd, y: hy + Math.sin(back) * off + Math.sin(S.udir) * sd };
  if (what < .35) {
    const R = siteRect(c.x, c.y, S.front, 160 + fr() * 80, 120 + fr() * 60);
    if (api.free(R, 10)) { const L = api.lot(R, 'pen', { fence: 'rail', gate: S.side.front }); for (let i = 0; i < 2; i++) L.items.push({ t: 'trough', x: L.x + L.w * (.3 + .4 * i), y: L.y + L.h * .5, a: S.udir }); L.items.push({ t: 'bale', x: L.x + 16, y: L.y + 16, a: 0, round: true }); out.push(L); }
  } else if (what < .65) {
    const R = siteRect(c.x, c.y, S.front, 220 + fr() * 120, 180 + fr() * 100);
    if (api.free(R, 10)) { const L = api.lot(R, 'orchard', {}); for (let x = L.x + 20; x < L.x + L.w - 10; x += 34) for (let y = L.y + 20; y < L.y + L.h - 10; y += 34) api.tree(x, y, 7 + fr() * 2, true); out.push(L); }
  } else if (what < .82) {
    const R = siteRect(c.x, c.y, S.front, 200, 150);
    if (api.free(R, 10)) { const T = site(R, S.front); for (let i = 0; i < 3; i++) api.building(T.rect(8 + i * 64, 10, 52, 130), { model: 'greenhouse', part: true, farm: true, levels: 1, H: 30, color: '#d8e4e0', front: S.front, alongU: false }); }
  }
  return out;
}
