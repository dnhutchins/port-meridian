// The cast (v25.10, docs/PEOPLE-DESIGN.md): the people with a figure of their own, as measures. passersby.mjs has the forms.
// Nobody is modelled on a real person, and the officers' uniform and badge (a plain disc) are no real force's.
//   base, stout  the rig and how far from the lighter body (0) to the heavier one (1)
//   faces        as passersby.mjs FACES; `tash` a moustache
//   line         how far back the hair starts (0 low, 1 far)
//   wear         the pieces, in passersby.mjs `wardrobe`; a colour given here stays, the rest come from the look (`shirt`, `pants`)
export const CAST = {
  // the story's (cartridges/blackout/client.js LOOKS)
  'cast-harold': { base: 'man', stout: .75, seed: 610, line: 1, faces: [{ jw: .52, ch: .21, cz: -.97, nw: 1.2, nl: 1.16, lp: .85, ey: .9, br: 1.3, ck: 1, old: .85, tash: true }], wear: { hair: 'short', jacket: { pockets: true, open: 12.0, zip: true }, tee: '#d9d4c8', bands: '#c9ccc4', legs: true, shoes: true } },
  'cast-farad': { base: 'woman', stout: .15, seed: 620, faces: [{ jw: .43, ch: .16, cz: -.92, nw: 1.12, nl: .86, lp: 1.3, ey: 1.06, br: .7, ck: 1.2, old: .15 }], wear: { hair: 'braid', shirt: { short: true, open: 12.3, pockets: true }, tee: '#23262b', belt: '#6b4a2c', pouches: [[1.25, '#7a5633'], [-1.15, '#7a5633'], [2.0, '#c9402c']], legs: true, shoes: true } },
  'cast-ohm': { base: 'man', stout: 1.1, seed: 630, line: .6, faces: [{ jw: .52, ch: .2, cz: -1, nw: 1.2, nl: 1.05, lp: .85, ey: .84, br: 1.2, ck: 1, old: .6, beard: 2 }], wear: { hair: 'short', shirt: { short: true, open: 12.7 }, apron: '#6a4a30', legs: true, shoes: true } },
  'cast-henry': { base: 'man', stout: 0, seed: 640, faces: [{ jw: .5, ch: .2, cz: -1, nw: 1.12, nl: 1.02, lp: 1.05, ey: .92, br: 1.25, ck: 1.1, old: .2, beard: 1 }], wear: { hair: 'crop', jacket: { rib: true, zip: true, open: 11.2, pockets: false }, tee: '#1c1d20', belt: '#26221f', pouches: [[1.5, '#33302c']], legs: true, shoes: true } },
  'cast-joule': { base: 'woman', stout: 0, seed: 650, faces: [{ jw: .41, ch: .15, cz: -.94, nw: .9, nl: .92, lp: 1.05, ey: 1.16, br: .6, ck: 1.1, old: 0 }], wear: { hair: 'long', shirt: { color: '#3a3f4a' }, vest: { pockets: true, zip: true, open: 11.9 }, goggles: '#2b2a2c', legs: true, shoes: true } },
  'cast-baud': { base: 'man', stout: .2, seed: 660, line: 1, faces: [{ jw: .46, ch: .18, cz: -1, nw: 1.05, nl: 1.2, lp: .8, ey: .86, br: 1, ck: 1, old: 1, specs: true }], wear: { hair: 'ring', shirt: { color: '#e4e0d6', open: 13.1 }, tie: '#39465e', cardigan: true, legs: true, shoes: true } },
  'cast-hartley': { base: 'woman', stout: .2, seed: 670, faces: [{ jw: .42, ch: .16, cz: -.96, nw: .95, nl: 1.12, lp: .85, ey: .92, br: .8, ck: 1.25, old: .75 }], wear: { hair: 'long', coat: true, legs: true, shoes: true } },
  'cast-pascal': { base: 'man', stout: .95, seed: 680, line: .8, faces: [{ jw: .55, ch: .23, cz: -.96, nw: 1.35, nl: 1.05, lp: .9, ey: .84, br: 1.2, ck: .9, old: .8 }], wear: { hair: 'crop', cap: 'flat', capColor: '#4a463c', shirt: { open: 12.8 }, bib: true, legs: true, shoes: true } },
  'cast-candela': { base: 'woman', stout: .7, seed: 690, faces: [{ jw: .45, ch: .16, cz: -.92, nw: 1.05, nl: .98, lp: 1, ey: .98, br: .6, ck: 1.05, old: .85, specs: true }], wear: { hair: 'bun', shirt: { color: '#e9e2d3', open: 13.2 }, cardigan: true, skirt: true, shoes: true } },
  'cast-gilbert': { base: 'man', stout: 0, seed: 700, line: 1, faces: [{ jw: .45, ch: .18, cz: -1, nw: 1.05, nl: 1.22, lp: .75, ey: .82, br: 1.35, ck: 1.05, old: 1, beard: 2 }], wear: { hair: 'ring', shirt: { color: '#d8d2c2', open: 12.9 }, vest: { buttons: true, open: 12.1 }, legs: true, shoes: true } },
  'cast-shannon': { base: 'woman', stout: .3, seed: 710, faces: [{ jw: .44, ch: .17, cz: -.91, nw: 1.2, nl: .84, lp: 1.4, ey: 1.08, br: .7, ck: 1.15, old: .1 }], wear: { hair: 'locs', hoodie: true, headset: '#1d2024', legs: true, shoes: true } },
  // officers and guards: a peaked cap in the shirt's colour, a tie, a plain badge, a belt with a radio, a torch and pouches
  'officer-a': { base: 'woman', stout: .2, seed: 720, faces: [{ jw: .43, ch: .16, cz: -.93, nw: 1, nl: .95, lp: 1.05, ey: 1.04, br: .7, ck: 1.05, old: .1 }, { jw: .45, ch: .17, cz: -.9, nw: 1.2, nl: .86, lp: 1.3, ey: 1, br: .65, ck: 1.15, old: .35 }], wear: { hair: 'tail', cap: 'peaked', uniform: true, legs: true, shoes: true } },
  'officer-b': { base: 'man', stout: .3, seed: 730, line: .4, faces: [{ jw: .52, ch: .22, cz: -.98, nw: 1.05, nl: 1.05, lp: .9, ey: .92, br: 1.05, ck: 1, old: .25 }, { jw: .49, ch: .2, cz: -.97, nw: 1.25, nl: 1, lp: 1.2, ey: .95, br: 1.1, ck: 1.05, old: .5, tash: true }], wear: { hair: 'crop', cap: 'peaked', uniform: true, legs: true, shoes: true } },
};
export const FIGURES = Object.keys(CAST);
