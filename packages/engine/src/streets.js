// Port Meridian — street names, made from the road itself: the same in every build of a world. (Out of lessons.js in v23.2.)
import { hash3 } from './world.js';

// ---- street names (moved from the client: the dialogue names addresses, and client and server must agree)
export const ST_WORDS=['OAK','ELM','MAPLE','CEDAR','BIRCH','WILLOW','ASH','PINE','HAZEL','LINDEN','CHESTNUT','LAUREL','ALDER','JUNIPER','MAGNOLIA','SPRUCE','HICKORY','POPLAR','HARBOR','MILL','MARKET','CHURCH','BRIDGE','CANAL','LAKE','RIVER','ORCHARD','MEADOW','QUARRY','FERRY','BEACON','LANTERN','SUMMIT','VALLEY','GROVE','STATION','UNION','FOUNDRY','WHARF','SPRING','GARDEN','HIGHLAND','PROSPECT','LIBERTY','SHERIDAN','ASHFORD','KESTREL','WREN','FALCON','HERON','SPARROW','CRANE','OSPREY','LARK','CLOVER','THISTLE','HEATHER','FERN','IVY','HOLLY','ROSE','DAISY','PRIMROSE','BRAMBLE'];
export const DT_AVES = ['MAIN', 'MARKET', 'BROAD', 'HIGH', 'FRONT', 'STATE', 'CENTRAL', 'COURT', 'FEDERAL', 'WATER', 'EXCHANGE', 'CIVIC'];
export const ORD = n => n + (n % 100 > 10 && n % 100 < 14 ? 'TH' : ['TH', 'ST', 'ND', 'RD', 'TH', 'TH', 'TH', 'TH', 'TH', 'TH'][n % 10]);
export function streetName(r) {
  if (!r) return ''; if (r._sn !== undefined) return r._sn;
  if (r.name) return r._sn = r.name;
  const a = r.pts[0], b = r.pts[r.pts.length - 1], dx = b.x - a.x, dy = b.y - a.y, vert = Math.abs(dy) > Math.abs(dx) * 3, horz = Math.abs(dx) > Math.abs(dy) * 3;
  if (r.grid || r.kind === 'avenue' || r.kind === 'boulevard') {   // grid lines: one name the length of the line
    const line = vert ? Math.round((a.x + b.x) / 2 / 330) : Math.round((a.y + b.y) / 2 / 330), hs = hash3(line, vert ? 1 : 2, 9191);
    if (r.grid) return r._sn = vert ? DT_AVES[Math.floor(hs * DT_AVES.length)] + ' ST' : ORD(1 + ((line % 14) + 14) % 14) + ' ST';
    if (vert || horz) return r._sn = (vert ? ORD(1 + ((Math.round((a.x + b.x) / 2 / 2400) % 40) + 40) % 40) + ' AVE' : ST_WORDS[Math.floor(hs * ST_WORDS.length)] + (r.kind === 'boulevard' ? ' BLVD' : ' AVE'));
  }
  const m = r.pts[r.pts.length >> 1], hs = hash3(Math.round(m.x / 40), Math.round(m.y / 40), 8383), w = ST_WORDS[Math.floor(hs * ST_WORDS.length)];
  const suf = r.ring ? 'CT' : r.wantCul ? (hash3(hs * 1e6 | 0, 1, 3) < .5 ? 'CT' : 'CL') : r.kind === 'bypass' ? 'PKWY' : r.kind === 'avenue' ? 'AVE' : r.kind === 'boulevard' ? 'BLVD' : ['ST', 'RD', 'LN', 'DR', 'WAY', 'PL', 'ST', 'RD'][Math.floor(hash3(hs * 1e6 | 0, 2, 3) * 8)];
  return r._sn = w + ' ' + suf;
}
