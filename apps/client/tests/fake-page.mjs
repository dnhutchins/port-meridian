// A page for the UI modules' tests (v22.12): elements that keep their text, classes and listeners, and nothing drawn. Import it
// before a module of src/ that needs @port-meridian/shared: it also points that name at the working tree.
import { register } from 'node:module';
const shared = new URL('../../../packages/shared/src/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  const m = /^@port-meridian\\/shared\\/(.+)$/.exec(s); return next(m ? ${JSON.stringify(shared)} + m[1] + '.js' : s, c); }`));

export function fakeElement(id = '') {
  const on = {}, set = new Set();
  const el = {
    id, on, style: {}, dataset: {}, textContent: '', innerHTML: '', children: [], width: 800, height: 600, clientWidth: 800, clientHeight: 600,
    classList: { add: (...n) => n.forEach(x => set.add(x)), remove: (...n) => n.forEach(x => set.delete(x)), contains: n => set.has(n), toggle(n, v = !set.has(n)) { if (v) set.add(n); else set.delete(n); return v; } },
    addEventListener: (t, f) => { (on[t] ||= []).push(f); }, appendChild: c => { el.children.push(c); return c; }, querySelector: () => fakeElement(), getContext: () => ({}),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }), closest: () => null
  };
  return el;
}
// a click or a touch, given to every listener of an element (or of the window)
export const fire = (target, type, e = {}) => { for (const f of target.on[type] || []) f({ preventDefault() {}, stopPropagation() {}, touches: [], changedTouches: [], ...e }); if (typeof target['on' + type] === 'function') target['on' + type](e); };
export const press = (k, set = 'k') => ({ target: { dataset: { [set]: k }, classList: { add() {}, remove() {} }, closest: () => ({ dataset: { [set]: k }, classList: { add() {}, remove() {} } }) } });

// the globals a module reads, and `$`; `touch` makes it a phone
export function fakePage({ touch = false, fullscreen = true, ua = '' } = {}) {
  const els = new Map(), $ = id => { if (!els.has(id)) els.set(id, fakeElement(id)); return els.get(id); }, win = fakeElement('window');
  const parts = new Map(), root = fakeElement('html'); if (fullscreen) root.requestFullscreen = () => {};
  globalThis.document = { body: fakeElement('body'), documentElement: root, fullscreenEnabled: fullscreen, querySelector: q => { if (!parts.has(q)) parts.set(q, fakeElement(q)); return parts.get(q); }, getElementById: $, createElement: fakeElement };
  globalThis.addEventListener = win.addEventListener;
  globalThis.window = Object.assign(win, { document, navigator: { userAgent: ua }, matchMedia: () => ({ matches: false }) }, touch ? { ontouchstart: null } : {});
  globalThis.matchMedia = window.matchMedia;
  return { $, win };
}
