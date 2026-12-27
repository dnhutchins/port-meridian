// Port Meridian: the shapes blaze.js draws with (v25.15). A soft edge is made of rings, one on another (three, or five for a big one): the translucent
// pass has no textures. Level 254 of matLevel shines by its own light, by day and by night, and isn't lit by anything else.
const RINGS = [[1, .3], [.72, .42], [.44, .6]], SOFT = [[1, .13], [.86, .18], [.71, .25], [.54, .34], [.34, .46]], ringsOf = size => size > 9 ? SOFT : RINGS;
export function worldPolyOf(game) {
  const { worldPolyT, groundZ } = game;
  const lit = (level, draw) => { const e = game.emitLevel, m = game.matLevel; game.emitLevel = 255; game.matLevel = level; draw(); game.emitLevel = e; game.matLevel = m; };
  // a ragged round towards the camera. tall: how much higher than wide, narrowing upwards
  function round(c, p, size, tall, ragged) {
    const rx = -c.sin, ry = c.cos, pts = [], n = size > 20 ? 18 : size > 9 ? 13 : 9; for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832 + (tall > 1 ? 0 : p.seed + p.age * p.turn), r = size * (1 + ragged * (Math.sin(p.seed * 7 + i / n * 18.85 + p.age * 5) * .6 + Math.sin(p.seed * 3 - i / n * 31.4 + p.age * 8) * .4)), s = Math.sin(a), w = tall > 1 && s > 0 ? 1 - .55 * s : 1, h = Math.cos(a) * r * w, z = s * r * (s > 0 ? tall : 1);
      pts.push({ x: p.x + rx * h, y: p.y + ry * h, z: p.z + z });
    } return pts;
  }
  return {
    flame(c, p, size, col, alpha) { lit(254, () => { for (const [k, a] of ringsOf(size)) worldPolyT(round(c, p, size * k, p.ball ? 1 : 1.9, .16), [Math.min(255, col[0] + (1 - k) * 60), Math.min(255, col[1] + (1 - k) * 90), Math.min(255, col[2] + (1 - k) * 70), alpha * a * 1.5], 1, null, 0); }); },
    smoke(c, p, size, dark, alpha) { if (alpha < .01) return; for (const [k, a] of ringsOf(size)) worldPolyT(round(c, p, size * k, 1, .13), [dark, dark * .97, dark * .95, alpha * a], 1, null, 0); },
    spark(p, k) {
      const l = Math.hypot(p.vx, p.vy, p.vz) || 1, t = Math.min(5, l * .03) / l, w = p.size, nx = -p.vy / l, ny = p.vx / l;
      lit(254, () => worldPolyT([{ x: p.x + nx * w, y: p.y + ny * w, z: p.z }, { x: p.x - nx * w, y: p.y - ny * w, z: p.z + w }, { x: p.x - p.vx * t, y: p.y - p.vy * t, z: p.z - p.vz * t }], [255, 190 + 50 * k, 90 + 80 * k, .4 + .6 * k], 1, null, 0));
    },
    part(p, alpha) {   // a bent piece of bodywork, tumbling
      const q = p.still ? p.seed : p.seed + p.age * p.spin, c = Math.cos(q), s = Math.sin(q), c2 = Math.cos(p.seed * 3), s2 = Math.sin(p.seed * 3), w = p.size, h = p.size * 1.7, up = p.still ? .12 : s;
      const at = (a, b) => ({ x: p.x + c2 * a * w - s2 * b * h * c, y: p.y + s2 * a * w + c2 * b * h * c, z: p.z + b * h * up + .2 }), col = p.paint ? [p.paint[0] * .55, p.paint[1] * .55, p.paint[2] * .55, alpha] : [36, 34, 33, alpha];
      worldPolyT([at(-1, -1), at(1, -.8), at(.8, 1), at(-.9, .9)], col, .8, null, 0);
    },
    flash(c, f, size, alpha) { const p = { ...f, seed: 1, age: 0, turn: 0 }; lit(254, () => { for (const [k, a] of SOFT) worldPolyT(round(c, p, size * k, 1, .03), [255, 236, 196, alpha * a], 1, null, 0); }); },
    scorch(m, r, alpha) { const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, q = r * (1 + .22 * Math.sin(m.seed + i * 2.1) + .1 * Math.sin(m.seed * 3 + i * 4.7)), x = m.x + Math.cos(a) * q, y = m.y + Math.sin(a) * q; pts.push({ x, y, z: groundZ(x, y) + .28 }); } worldPolyT(pts, [14, 13, 13, alpha], 1, null, 5); }
  };
}
