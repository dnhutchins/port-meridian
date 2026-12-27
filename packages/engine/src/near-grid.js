// Who is near a point, without asking everybody (v25.14). Things with an x and a y are sorted into squares; `around` calls back for
// all those in the squares a circle touches (so some a little outside it: the caller still measures). Traffic asks this for every
// car, every tick. It answers for where things were put: whoever moves one while the grid is in use tells it so (`move`).
import { hkey } from './world.js';
export function nearGrid(cell = 400) {
  const squares = new Map(), at = new Map(), sq = v => Math.floor(v / cell);
  const put = (it, k) => { let L = squares.get(k); if (!L) squares.set(k, L = []); L.push(it); at.set(it, k); };
  return {
    fill(list) { squares.clear(); at.clear(); for (const it of list) put(it, hkey(sq(it.x), sq(it.y))); },
    move(it) {
      const k = hkey(sq(it.x), sq(it.y)), k0 = at.get(it); if (k === k0 || k0 === undefined) return;
      const L = squares.get(k0); L.splice(L.indexOf(it), 1); put(it, k);
    },
    around(x, y, r, fn) {
      for (let i = sq(x - r), i1 = sq(x + r); i <= i1; i++) for (let j = sq(y - r), j1 = sq(y + r); j <= j1; j++) { const L = squares.get(hkey(i, j)); if (L) for (const it of L) fn(it); }
    }
  };
}
