import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/shared/src/world.js';
import { FONT5x7 } from '../src/textures.js';
import { streetName, ST_WORDS, DT_AVES, ORD } from '../../../packages/shared/src/lessons.js';   // (v21.33) street names moved to shared: lessons name addresses

// v18.1: signs. Every word a sign can show is in the sign font; each city has its own way with
// signs (one style across a metro); street names are generated from the road, the same everywhere.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const block = (start, end) => { const a = game.indexOf(start); assert.ok(a >= 0, start); return game.slice(a, game.indexOf(end, a)); };
const src = [block('const BLADES=', '// ---- street names'), block('const ADS=[', '// a logo in a'), block('const ROOF_BRANDS=', 'const ROOF_LIT=')].join('\n');
const mk = new Function('hash3', `${src}\nreturn { cityStyle, ADS, ROOF_BRANDS };`);
const { cityStyle, ADS, ROOF_BRANDS } = mk(W.hash3);

test('signs: every word on any sign is in the sign font', () => {
  const words = [...ADS.flatMap(a => [a.brand, a.line]), ...ROOF_BRANDS, ...ST_WORDS, ...DT_AVES, 'STOP', 'ALL WAY', 'YIELD', 'SPEED', 'LIMIT', 'DEAD', 'END', 'POP. 12,340', 'EST. 1866', 'ST RD LN DR WAY PL CT CL AVE BLVD PKWY', '0123456789', ORD(1), ORD(2), ORD(3), ORD(11), ORD(22)];
  for (const w of words) for (const ch of w) assert.ok(FONT5x7[ch], `"${ch}" (in "${w}") is in the font`);
  for (const g of Object.values(FONT5x7)) assert.equal(g.length, 35, 'every glyph is 5×7');
  assert.equal(ORD(1), '1ST'); assert.equal(ORD(12), '12TH'); assert.equal(ORD(23), '23RD');
});

test('signs: each city its own style, one style across a metro', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const styles = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const S = W.settlement(i, j); if (S && S.box && S.kind !== 'airfield') styles.push([S, cityStyle(S)]); }
  const pm = cityStyle(W.settlement(0, 0));
  assert.equal(cityStyle(W.settlement(1, 0)), pm, 'East Meridian is Port Meridian');
  assert.equal(cityStyle(W.settlement(0, 1)), pm, 'and so is South Meridian');
  assert.equal(pm.mount, 'mast', 'Port Meridian hangs its signals on mast arms');
  const set = k => new Set(styles.map(([, s]) => typeof s[k] === 'object' ? s[k].bg : s[k]));
  assert.ok(set('mount').size === 3, `posts, mast arms and span wires all appear (${[...set('mount')]})`);
  assert.ok(set('blade').size >= 4, `street blades in several colours (${set('blade').size})`);
  assert.ok(set('eu').size === 2, 'US- and European-style cities both');
  const villages = styles.filter(([S]) => S.kind === 'village').map(([, s]) => s.mount);
  assert.ok(villages.filter(m => m === 'mast').length <= villages.length / 3, 'villages mostly keep their signals on posts');
  assert.equal(cityStyle(W.settlement(-1, 1)), cityStyle(W.settlement(-1, 1)), 'the same every time');
});

test('signs: street names come from the road, with a suffix for its kind', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 9000);
  const roads = W.roadPaths.filter(r => r && !r.foreign);
  const names = roads.map(r => streetName(r));
  assert.ok(roads.every((r, i) => typeof names[i] === 'string' && (r.name ? names[i] === r.name : names[i].length > 3 && names[i].length < 22)), 'every street has a name: its own (the airport drive), or a short generated one');
  for (const r of roads) {
    const n = streetName(r);
    if (r.ring || r.wantCul) assert.match(n, / (CT|CL)$/, `${n}: a cul-de-sac is a court or close`);
    else if (r.kind === 'boulevard') assert.match(n, / (BLVD|AVE)$/);
    else if (r.grid) assert.match(n, / ST$/);
  }
  assert.ok(new Set(names).size > roads.length * .3, `plenty of different names (${new Set(names).size} for ${roads.length} roads)`);
  const r0 = roads[10]; delete r0._sn; assert.equal(streetName(r0), names[10], 'the same name again');
});

test('signs: no two colours of a billboard logo fight for the same depth', () => {
  const drawLogo = new Function('fp', `${block('const LOGO_STEP=', '// ---- drawing each kind')}\nreturn (...a) => drawLogo(...a);`);
  const inside = (q, u, v) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].v > v) !== (q[j].v > v) && u < (q[j].u - q[i].u) * (v - q[i].v) / (q[j].v - q[i].v) + q[i].u) c = !c; return c; };
  let covered = 0;
  for (const kind of new Set(ADS.map(a => a.logo))) {
    const shapes = []; drawLogo((pts, col, mul, bias) => shapes.push({ pts, col, bias }))(kind, (u, v) => ({ u, v }), 0, 0, 32, 32, 'front', 'back', 1);
    assert.ok(shapes.length, `${kind} draws something`);
    for (let j = 1; j < shapes.length; j++) for (let i = 0; i < j; i++) {
      const a = shapes[i], b = shapes[j]; if (a.col === b.col) continue;
      let over = false; for (let u = .13; u < 32 && !over; u += .25) for (let v = .13; v < 32 && !over; v += .25) over = inside(a.pts, u, v) && inside(b.pts, u, v);
      if (over) { covered++; assert.ok(b.bias - a.bias >= .39, `${kind}: shape ${j} covers shape ${i} at bias ${b.bias} against ${a.bias}`); }
    }
  }
  assert.ok(covered >= 5, `the logos with one colour over another were found (${covered})`);
});
