// What a cartridge adds to the world (v23.1): node dev-tools/places-sig.mjs <projectRoot> [--bare] seed [seed ...]
// Hashes every inside of the spawn town, the next city's exchange, and ANNEX with all that stands in its chunk and the
// eight round it. Two builds that make the same world print the same lines. --bare leaves the story's places out: then
// only the lines marked with a star may differ from the full ones.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { where } from './where.mjs';
const args = process.argv.slice(2), bi = args.indexOf('--bare'), bare = bi >= 0; if (bare) args.splice(bi, 1);
const root = resolve(args.shift()), at = f => import(`${root}/${where(root, f)}`), W = await at('world'), L = await at('lessons'), Pl = await at('places');
const plain = (k, v) => k[0] === '_' || k === 'grid' ? undefined : v instanceof Map ? [...v] : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v;
const H = o => createHash('sha1').update(JSON.stringify(o, plain) || '').digest('hex').slice(0, 12);
for (const seed of args) {
  if (Pl !== W && !bare) W.usePlaces(Pl.PLACES);
  W.buildWorld(seed, { render: false }); L.resetLessonSites();
  const special = bare ? new Set() : new Set([Pl.relaySite(), Pl.exchangeSite()].filter(Boolean).map(b => b.id)); if (!bare) { const s = L.lessonSites().switch; if (s) special.add(s.buildingId); }
  const rooms = [], own = []; let n = 0;
  for (const b of W.buildings.slice()) if (b._u?.spawn && W.interiorKindOf(b)) for (const d of W.doorsOf(b)) { const h = H(W.interiorFor(b, d)); n++; (special.has(b.id) ? own : rooms).push(b.id + ':' + h); }
  console.log(`${seed} insides ${n}, plain ${H(rooms)}`); console.log(`${seed} * story rooms ${own.join(' ')}`);
  if (process.env.PLAIN) console.log(rooms.join('\n'));
  if (!bare) { const F = L.farSites(true), b = F && W.buildings.find(q => q.id === F.farex.buildingId); console.log(`${seed} * far exchange ${b && b.id} ${H(b && W.interiorFor(b))}`); }
  const A = process.env.AT ? JSON.parse(process.env.AT) : Pl.annexSite(); if (!bare) console.log(`${seed} * annex ${H(A)} ${Math.round(A.x)},${Math.round(A.y)}`);
  W.ensureAround([{ x: A.x, y: A.y }], 3000);
  for (const u of W.loadedUnits().filter(u => Math.abs(u.box.x + u.box.w / 2 - A.x) < 6000 && Math.abs(u.box.y + u.box.h / 2 - A.y) < 6000).sort((p, q) => p.key < q.key ? -1 : 1)) {
    const mine = Math.abs(u.box.x + u.box.w / 2 - A.x) < 100 && Math.abs(u.box.y + u.box.h / 2 - A.y) < 100;
    console.log(`${seed} ${mine ? '*' : ' '} ${u.key} b${u.buildings.length} l${u.lots.length} t${u.trees.length} ${H([u.buildings, u.lots, u.lamps, u.trees, u.props, u.parked].map(a => a.map(o => ({ ...o, sealed: undefined }))))}`);
  }
}
