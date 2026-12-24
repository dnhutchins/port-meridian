// How the city and the page look (v24.0, docs/LOOKS-AND-ROBBERS-DESIGN.md): the colours of the sky, of windows, lamps and shop
// signs, and the page's styles. This is the engine's own look, a plain gritty city (the colours are v20.4's). A cartridge's
// client half may have a `look` with the parts it changes; what it leaves out stays as it is here.
export const LOOK = {
  sky: {
    night: [8, 14, 30], day: [98, 154, 188],                 // overhead
    hazeNight: [28, 38, 60], hazeDay: [200, 212, 200],       // at the horizon, and the fog
    dusk: [234, 150, 98], duskK: .55,                        // what the horizon turns to at dusk, and how far
    duskLight: [.1, .02, -.05], nightLight: [0, 0, 0],       // added to the light on everything, at dusk and at night
    groundNight: [20, 28, 27], groundDay: [80, 99, 79]
  },
  // A window's light. 0 is the plain warm one; warm districts use 1 to 4, cool ones 4 to 8 (lightToneOf in far-data.js).
  // mixed: in flats and houses, the share of windows with a light of their own
  windows: { tones: [[1, .84, .59], [1, .72, .42], [1, .81, .56], [1, .89, .70], [1, .95, .84], [.89, .95, 1], [.78, .88, 1], [.86, 1, .86], [.72, .83, 1]], mixed: .4 },
  // Three kinds of street lamp: the lamp's own colour, and its light (tones 9 to 11)
  lamps: [{ head: '#ffa64e', light: [1, .6, .24] }, { head: '#e6efff', light: [.86, .92, 1] }, { head: '#ffe3a6', light: [1, .87, .66] }],
  // Shop signs: the paint, the tone each one shines with at night, and how brightly (open, shut; to 255)
  signs: { paint: ['#b0453a', '#2f6f8f', '#d9a441', '#3f7a52', '#7b4f9a', '#c96f3a', '#1f6f5a', '#a83a5a'], cast: [0, 0, 0, 0, 0, 0, 0, 0], lit: [230, 90] },
  glow: [58, 176, 170],                                      // over a far town, until its own colour is known
  page: { title: 'Port Meridian', themeColor: '#0a111a', css: '' }   // css: added after style.css
};
const SIZES = { 'windows.tones': 9, lamps: 3, 'signs.paint': 8, 'signs.cast': 8 };

// The engine's look with a cartridge's changes over it. A name or a number of colours the engine doesn't know is a mistake.
export function lookOf(own = {}) {
  const out = {};
  for (const k of Object.keys(own)) if (!(k in LOOK)) throw new Error(`look: there is no "${k}"`);
  for (const [k, v] of Object.entries(LOOK)) {
    const o = own[k], plain = !Array.isArray(v);
    if (o && plain) for (const j of Object.keys(o)) if (!(j in v)) throw new Error(`look: there is no "${k}.${j}"`);
    out[k] = o === undefined ? v : plain ? { ...v, ...o } : o;
  }
  for (const [path, n] of Object.entries(SIZES)) { const got = path.split('.').reduce((q, k) => q[k], out).length; if (got !== n) throw new Error(`look: ${path} has ${got}, not ${n}`); }
  return out;
}
// The twelve tones of light the shader and the far worker know: nine for windows, then the three lamps'
export const tonesOf = look => [...look.windows.tones, ...look.lamps.map(l => l.light)];

export function dressPage({ page }, doc = document) {
  doc.title = page.title;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', page.themeColor);
  doc.body?.classList.remove('undressed');
  if (page.css) { const s = doc.createElement('style'); s.id = 'look'; s.textContent = page.css; doc.head.appendChild(s); }
}
