// Puts a kit's markup and styles into the page, once (v23.3): a game that doesn't use the kit has neither. The styles come
// after the page's own, so they win where both say something.   before: the id of the element it goes in front of
export function mount(id, { html = '', css = '', before = null, into = '.ui' }) {
  if (css) { const s = document.createElement('style'); s.id = 'kit-' + id; s.textContent = css; document.head.appendChild(s); }
  if (!html) return;
  const at = before && document.getElementById(before);
  if (at) at.insertAdjacentHTML('beforebegin', html); else document.querySelector(into).insertAdjacentHTML('beforeend', html);
}
