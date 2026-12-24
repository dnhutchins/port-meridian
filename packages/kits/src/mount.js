// Puts a kit's markup and styles into the page, once (v23.3): a game that doesn't use the kit has neither. The styles come
// after the page's own, so they win where both say something.   before: the id of the element it goes in front of
export function mount(id, { html = '', css = '', before = null, into = '.ui' }) {
  if (css) { const s = document.createElement('style'); s.id = 'kit-' + id; s.textContent = css; document.head.appendChild(s); }
  if (!html) return;
  const at = before && document.getElementById(before);
  if (at) at.insertAdjacentHTML('beforebegin', html); else document.querySelector(into).insertAdjacentHTML('beforeend', html);
}

// (v24.0) one of the look's two accents ('cyan' or 'mag', whatever colour it is in the game being played), for what is drawn on a canvas
const seen = new Map();
export function accent(name, a = '1') {
  if (!seen.has(name)) seen.set(name, getComputedStyle(document.documentElement).getPropertyValue(`--${name}-rgb`).trim());
  return `rgba(${seen.get(name)},${a})`;
}
