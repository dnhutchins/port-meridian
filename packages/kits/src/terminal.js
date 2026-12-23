// Port Meridian — the terminal (v22.8, docs/SYSTEMS-DESIGN.md): chapter 3's console screen.
//
// One command line. Every token can be picked from a short list (the arrows or the pad's D-pad, then accept), and on a
// keyboard it can be typed, completed from the same lists. This file is the line and the lists, common to every lesson;
// a lesson (v22.13: terminal-address.js, terminal-route.js) brings its commands:
//   commands              [[word, what it does]]; `help`, `clear` and `exit` are added here
//   help                  the lines `help` prints
//   suggest(T, done)      what may follow the whole words typed so far: [{ tok, note }]
//   complete(T, words)    is this a whole command?
//   run(T, words)         does it, saying what happened; { send: answer } hands an answer to the sim
// Logic only (no drawing, no DOM), so the tests can drive it. Only the sim checks an answer.
export const TERM_PROMPT = 'exch#', termPrompt = T => T.prompt || TERM_PROMPT;   // (v22.16) a lesson elsewhere brings its own
export const TERM_OUT_MAX = 60;
const COMMON = [['help', 'what each command does'], ['clear', 'clear the screen'], ['exit', 'close the terminal']];

export function createTerm(lesson, P, state = {}) { return { lesson, P, line: '', sel: 0, out: [], ...state }; }
export function say(T, ...lines) { for (const l of lines) T.out.push(l); if (T.out.length > TERM_OUT_MAX) T.out.splice(0, T.out.length - TERM_OUT_MAX); }

// the tokens typed so far (all complete) and the partial one being typed
export function termTokens(line) {
  const parts = line.replace(/^\s+/, '').split(/\s+/);
  const part = parts.pop() || '';
  return { done: parts.map(t => t.toLowerCase()), part };
}
// what may come next: [{ tok, note }], filtered by the partial token
export function termSuggest(T) {
  const { done, part } = termTokens(T.line), pl = part.toLowerCase();
  const L = done.length ? T.lesson.suggest(T, done) : [...T.lesson.commands, ...COMMON].map(([tok, note]) => ({ tok, note }));
  return pl ? L.filter(s => s.tok.toLowerCase().startsWith(pl)) : L;
}
// is the line a whole command (Enter runs it rather than taking a suggestion)?
export function termComplete(T) {
  const { done, part } = termTokens(T.line), t = part ? [...done, part.toLowerCase()] : done;
  return COMMON.some(([c]) => c === t[0]) ? t.length === 1 : T.lesson.complete(T, t);
}
export function termAccept(T, i = T.sel) {
  const L = termSuggest(T); if (!L.length) return false;
  const s = L[Math.max(0, Math.min(L.length - 1, i))], { done } = termTokens(T.line);
  T.line = [...done, s.tok].join(' ') + ' '; T.sel = 0;
  return true;
}
export function termBack(T) {   // a whole token back (the pad, the touch button)
  const { done, part } = termTokens(T.line);
  if (part) done.push(part.toLowerCase());
  done.pop(); T.line = done.length ? done.join(' ') + ' ' : ''; T.sel = 0;
}
export function termType(T, ch) { if (T.line.length < 64 && /^[ -~]$/.test(ch)) { T.line += ch; T.sel = 0; } }
export function termErase(T) { T.line = T.line.slice(0, -1); T.sel = 0; }
// Run the line. Returns { send: answer } for an answer, { exit: true }, or null; prints what happened.
export function termRun(T) {
  const { done, part } = termTokens(T.line), t = part ? [...done, part.toLowerCase()] : done;
  if (!t.length) return null;
  say(T, `${termPrompt(T)} ${t.join(' ')}`); T.line = ''; T.sel = 0;
  if (t[0] === 'help') { say(T, ...T.lesson.help(T)); return null; }
  if (t[0] === 'clear') { T.out.length = 0; return null; }
  if (t[0] === 'exit') return { exit: true };
  if (!T.lesson.commands.some(([c]) => c === t[0])) { say(T, `% unknown command "${t[0]}" · help`); return null; }
  return T.lesson.run(T, t) || null;
}
