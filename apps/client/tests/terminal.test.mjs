import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

// v22.8: chapter 3's terminal (docs/SYSTEMS-DESIGN.md). terminal.js imports the shared package by its alias, as the
// client does under vite; here a resolve hook maps it to packages/shared/src.
const shared = new URL('../../../packages/shared/src/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  const m = /^@port-meridian\\/shared\\/(.+)$/.exec(s); return next(m ? ${JSON.stringify(shared)} + m[1] + '.js' : s, c); }`));
const T_ = await import('../src/terminal.js');
const { addressPuzzle, addressCheck, addressSolve, ADDR_SITES, dotted } = await import('../../../packages/shared/src/systems.js');
const { termSuggest, termAccept, termBack, termType, termRun, termComplete } = T_;
const { createTerminal, termAnswer } = await import('../src/terminal-address.js');
const { createRouteTerminal, routeAt, routeDone } = await import('../src/terminal-route.js');
const { routePuzzle, routeCheck, routeText, holds } = await import('../../../packages/shared/src/systems.js');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

const typeLine = (T, s) => { for (const ch of s) termType(T, ch); };

test('typed commands build the plan the sim accepts', () => {
  for (let k = 0; k < 60; k++) {
    const P = addressPuzzle('term-' + k), A = addressSolve(P), T = createTerminal(P);
    ADDR_SITES.forEach((site, i) => {
      typeLine(T, `subnet ${site} /${A[i * 3]} ${dotted(P, A[i * 3 + 1])}`); assert.ok(termComplete(T)); assert.equal(termRun(T), null);
      typeLine(T, `gateway ${site} ${dotted(P, A[i * 3 + 2])}`); termRun(T);
    });
    assert.deepEqual(termAnswer(T), A);
    typeLine(T, 'commit'); const r = termRun(T); assert.deepEqual(r.send, A); assert.deepEqual(addressCheck(P, r.send), { ok: true });
  }
});

test('picking from the lists alone reaches every command (the pad and touch way)', () => {
  const P = addressPuzzle('term-pick'), A = addressSolve(P), T = createTerminal(P);
  const pick = tok => { const L = termSuggest(T), i = L.findIndex(s => s.tok === tok); assert.ok(i >= 0, `${tok} offered after "${T.line}"`); termAccept(T, i); };
  ADDR_SITES.forEach((site, i) => {
    pick('subnet'); pick(site); pick('/' + A[i * 3]); pick(dotted(P, A[i * 3 + 1])); assert.ok(termComplete(T)); assert.deepEqual(termSuggest(T), []); termRun(T);
    pick('gateway'); pick(site); pick(dotted(P, A[i * 3 + 2])); termRun(T);
  });
  pick('commit'); assert.deepEqual(termRun(T).send, A);
  pick('show'); pick('plan'); termRun(T); assert.ok(T.out.some(l => l.startsWith('harold')));
  pick('exit'); assert.deepEqual(termRun(T), { exit: true });
});

test('completion, the back step, and what the terminal refuses', () => {
  const P = addressPuzzle('term-refuse'), T = createTerminal(P);
  typeLine(T, 'su'); assert.deepEqual(termSuggest(T).map(s => s.tok), ['subnet']); termAccept(T); assert.equal(T.line, 'subnet ');
  typeLine(T, 'ha'); termAccept(T); assert.equal(T.line, 'subnet harold '); termBack(T); assert.equal(T.line, 'subnet '); termBack(T); termBack(T); assert.equal(T.line, '');
  const n0 = T.out.length;
  typeLine(T, `subnet harold /26 ${dotted(P, 32)}`); termRun(T); assert.match(T.out.at(-1), /^% a \/26 starts on a multiple of 64/);
  typeLine(T, 'gateway exchange 5'); termRun(T); assert.match(T.out.at(-1), /no subnet yet/);
  typeLine(T, 'commit'); termRun(T); assert.match(T.out.at(-1), /^% harold: no subnet/);
  typeLine(T, 'subnet link 0/30'); termRun(T); typeLine(T, `gateway link ${dotted(P, 0)}`); termRun(T); assert.match(T.out.at(-1), /own name, not usable/);
  typeLine(T, 'gateway link 3'); termRun(T); assert.match(T.out.at(-1), /broadcast/);
  typeLine(T, 'subnet farcell /30 ' + dotted(P, 0)); termRun(T); assert.match(T.out.at(-1), /OVERLAPS LINK/); assert.match(T.out.at(-1), /TOO SMALL/);
  typeLine(T, 'reboot'); termRun(T); assert.match(T.out.at(-1), /unknown command/);
  assert.ok(T.out.length > n0);
  const L = termSuggest(Object.assign(createTerminal(P), { line: 'subnet exchange /27 ' }));
  assert.equal(L.length, 8); assert.equal(L.filter(s => /CITY RANGE/.test(s.note)).length, 1, 'the city\'s /27 marked');
});

// v22.13: lesson 3.2
test('route: typed, the longest match at each hop makes a trail the sim accepts', () => {
  for (let k = 0; k < 60; k++) {
    const P = routePuzzle('trail-' + k), T = createRouteTerminal(P);
    P.hops.forEach((h, i) => { assert.equal(routeAt(T).name, h.name); typeLine(T, 'follow ' + routeText(h.routes[h.right])); assert.ok(termComplete(T)); assert.equal(termRun(T), null); assert.equal(T.picks.length, i + 1); });
    assert.ok(routeDone(T)); assert.match(T.out.at(-1), /ANNEX/); typeLine(T, 'follow 0.0.0.0/0'); termRun(T); assert.match(T.out.at(-1), /complete/);
    typeLine(T, 'commit'); assert.deepEqual(routeCheck(P, termRun(T).send), { ok: true });
  }
});
test('route: a shorter match is a loop you can see and step out of; a miss can\'t be followed', () => {
  const P = routePuzzle('trail-wrong'), T = createRouteTerminal(P), h = P.hops[0], go = r => { typeLine(T, 'follow ' + routeText(r)); return termRun(T); };
  go(h.routes.find(r => !holds(r, P.src))); assert.match(T.out.at(-1), /doesn't hold/); assert.equal(T.picks.length, 0); assert.equal(T.stray, null);
  for (const r of h.routes.filter((r, i) => holds(r, P.src) && i !== h.right)) {
    go(r); assert.equal(T.stray, r.via); assert.match(T.out.at(-1), /where you came from/); assert.equal(routeAt(T).routes.length, 1);
    typeLine(T, 'commit'); assert.equal(termRun(T), null, 'nothing is sent from a loop'); assert.match(T.out.at(-1), /loop/);
    typeLine(T, 'back'); termRun(T); assert.equal(T.stray, null); assert.equal(routeAt(T).name, h.name);
    go(r); go({ net: 0, p: 0 }); assert.equal(T.stray, null, 'its default brings you round'); assert.ok(T.out.some(l => /round in a loop/.test(l)));
  }
  typeLine(T, 'commit'); assert.equal(termRun(T), null); assert.match(T.out.at(-1), /hop 1 of 4/);
  go(h.routes[h.right]); typeLine(T, 'back'); termRun(T); assert.equal(T.picks.length, 0); typeLine(T, 'back'); termRun(T); assert.match(T.out.at(-1), /first router/);
  typeLine(T, 'show packet'); termRun(T); assert.ok(T.out.some(l => /one a second/.test(l))); typeLine(T, 'show route'); termRun(T); assert.ok(T.out.at(-1).includes('via'));
  typeLine(T, 'subnet harold '); termRun(T); assert.match(T.out.at(-1), /unknown command/, 'the other lesson\'s commands aren\'t here');
});

test('the page gives the terminal the keyboard before the game keys', () => {   // (its screen and input: panels.test.mjs)
  assert.match(game, /if \(panels\.typing && !paused\) \{ e\.preventDefault\(\); panels\.type\(e\); return; \}/);
  assert.match(game, /shannon: \{ ri: \d+/);
});
