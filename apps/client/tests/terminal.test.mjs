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
const { createTerminal, termSuggest, termAccept, termBack, termType, termRun, termComplete, termAnswer } = T_;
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

test('the client opens it at the rack, takes typing before the game keys, and routes the pad', () => {
  assert.match(game, /m\.id === 'address'\) return openLessonPanel\(m\)/);
  assert.match(game, /if \(consoleUI && consoleUI\.term && !paused\) \{ e\.preventDefault\(\); termKeyDown\(e\); return; \}/);
  assert.match(game, /if \(C\.id === 'address'\) \{ {3}\/\/ \(v22\.8\) the pad's route/);
  assert.match(game, /shannon: \{ ri: \d+/);
});
