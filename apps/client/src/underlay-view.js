// The Underlay, drawn (v22.18, docs/DECK-DESIGN.md): a scene of its own, as the insides are. The space, where you stand and
// where the watchers are come from the sim (me.under, packages/shared/src/underlay.js); this is only its picture.
//
// Every strand that never moves is one buffer on the GPU (gl-renderer.js `strands`), pulses of light included: the shader
// moves them. The mats' plates, the watchers and you are ordinary shapes, made each frame.
import { linkZ, watcherAt, underAt, WATCH } from '@port-meridian/shared/underlay';
import { strideRate } from '@port-meridian/shared/physics';
import { hash3, clamp } from '@port-meridian/shared/world';
import { turnPose } from './foot-camera.js';

export const UNDER_COL = { society: [[240, 166, 60], [255, 240, 207]], city: [[88, 214, 232], [233, 253, 255]], corp: [[224, 72, 106], [255, 217, 224]], annex: [[176, 184, 214], [255, 255, 255]] };   // (v22.20) ANNEX: pale, and every light in it moves in step
export const UNDER_FOG = [9, 15, 25];
export const STRAND_FLOATS = 16;   // two ends (xyz, how far along 0..1), colour and width, pulse colour, its speed, start, length
const H = (a, b, c) => hash3(a, b, c), mul = (c, k) => c.map(v => v / 255 * k);

// every strand's segments, as gl-renderer's `strands` takes them. One strand: points, its width, colours and pulses.
export function strandData(U) {
  const out = [], runs = {};
  const strand = (pts, w, col, hot, sp, ph, len) => {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) out.push(...pts[i], i / n, ...pts[i + 1], (i + 1) / n, ...col, w, hot[0], sp, ph, len);
  };
  U.mats.forEach((m, i) => {   // a mat: strands laid flat and close, spilling over two of its edges
    const [c, h] = UNDER_COL[m.own], n = Math.round(m.h / 2.3), x0 = m.x - m.w / 2, x1 = m.x + m.w / 2, z = m.z + .4;
    for (let k = 0; k < n; k++) {
      const y = m.y - m.h / 2 + (k + .5 + .5 * (H(k, i, 31) - .5)) * (m.h / n), o0 = 8 + 16 * H(k, i, 32), o1 = 8 + 16 * H(k, i, 33), wave = 3 * Math.sin(k * .7 + i), pts = [[x0 - o0, y, z - o0 * 1.3], [x0 - o0 * .4, y, z - o0 * .25]];
      for (let q = 0; q <= 10; q++) pts.push([x0 + (x1 - x0) * q / 10, y + wave * Math.sin(q * .9 + k * .15), z]);
      pts.push([x1 + o1 * .4, y, z - o1 * .25], [x1 + o1, y, z - o1 * 1.3]);
      strand(pts, .34, mul(c, .26 + .34 * H(k, i, 34)), mul(h, 1), m.own === 'annex' ? .16 : k % 2 ? .07 + .06 * H(k, i, 36) : 0, m.own === 'annex' ? 0 : H(k, i, 35), .035);
    }
  });
  U.links.forEach((L, i) => {   // a bundle: a little loose, gathered in the middle. One that is shut hangs dark.
    runs[L.id] = [out.length / STRAND_FLOATS, 0];
    const [c, h] = UNDER_COL[L.own], nx = -(L.by - L.ay) / L.len, ny = (L.bx - L.ax) / L.len, n = L.own === 'society' ? 36 : 44;
    for (let k = 0; k < n; k++) {
      const a0 = H(k, i, 1) * 6.283, r0 = 10 * Math.sqrt(H(k, i, 2)), tw = (H(k, i, 3) - .5) * 3, pts = [], seg = 16;
      for (let q = 0; q <= seg; q++) { const t = q / seg, a = a0 + tw * t, r = r0 * (.62 + .38 * Math.abs(2 * t - 1)), s = L.ax + (L.bx - L.ax) * t, u = L.ay + (L.by - L.ay) * t; pts.push([s + nx * Math.cos(a) * r, u + ny * Math.cos(a) * r, linkZ(L, t) - .8 - (1 + Math.sin(a)) * r * .22]); }
      strand(pts, .42, mul(c, L.open ? .42 + .5 * H(k, i, 4) : .16), mul(h, 1), L.open ? L.own === 'annex' ? .12 : .05 + .08 * H(k, i, 9) : 0, L.own === 'annex' ? 0 : H(k, i, 5), .03);
    }
  });
  const [c, h] = UNDER_COL.society;   // the way up: a column of strands into the dark
  for (let k = 0; k < 40; k++) { const a = H(k, 77, 1) * 6.283, r = 5 + 6 * H(k, 77, 2), tw = 1.5 * (H(k, 77, 3) - .5), pts = []; for (let q = 0; q <= 12; q++) { const t = q / 12; pts.push([U.up.x + Math.cos(a + tw * t) * r * (1 + t), U.up.y + Math.sin(a + tw * t) * r * (1 + t), U.up.z + t * t * 620]); } strand(pts, .4, mul(c, .4 + .4 * H(k, 77, 4)), mul(h, 1), .12 + .1 * H(k, 77, 5), H(k, 77, 6), .04); }
  return new Float32Array(out);
}

export function createUnderlayView(game) {
  const { worldBox, worldPolyT, ellipsoidW, prismW, shadeN, drawPerson, localAvatar, project, ctx } = game;
  let mesh = null, was = null, seenK = 0; const cam = { x: 0, y: 0, z: 0 }, pose = {}, av = { hero: true, phase: 0 };
  const rgb = (c, k = 1) => `rgb(${c.map(v => Math.round(Math.min(255, v * k))).join(',')})`;
  // the camera: the street's, over the shoulder; nothing to bump into but the plates, which turn see-through
  function camera(dt) {
    const B = game.me.under, first = game.cameraMode === 'first', yaw = game.footLookYaw, pitch = game.viewPitch;
    if (first) return { x: B.x, y: B.y, z: B.z + 15.6, yaw, pitch, first };
    const R = 124, e = clamp(.34 - (pitch - .06) * .95, -.02, 1.35), rest = .34 - (pitch - .06) * .95 - e, fx = Math.cos(yaw), fy = Math.sin(yaw), want = { x: B.x - fx * R * Math.cos(e) - fy * 13, y: B.y - fy * R * Math.cos(e) + fx * 13, z: B.z + 11 + R * Math.sin(e) };
    const k = was === B ? 1 - Math.exp(-dt * 7.5) : 1; for (const q of ['x', 'y', 'z']) cam[q] += (want[q] - cam[q]) * k;
    const dx = B.x - cam.x, dy = B.y - cam.y, d = Math.max(1, Math.hypot(dx, dy));
    return { x: cam.x, y: cam.y, z: cam.z, yaw: Math.atan2(dy, dx), pitch: clamp(Math.atan2(B.z + 11 - cam.z, d) + .14 * Math.cos(e) ** 2 - rest, -1.5, 1.5), first };
  }
  const glow = (v, f) => { game.emitLevel = v; f(); game.emitLevel = 0; };
  function draw(c, dt) {
    const B = game.me.under, U = B.U, GLR = game.GLR, key = U.links.map(L => +L.open).join('');
    if (!mesh || mesh.U !== U || mesh.key !== key || mesh.on !== GLR) { if (mesh && mesh.on === GLR) GLR.strandsFree(mesh.h); mesh = { U, key, on: GLR, h: GLR.strandsCreate(strandData(U)) }; }
    GLR.strands(mesh.h); const fight = game.status.combat && game.status.combat.under;
    for (const m of U.mats) worldBox(m, 0, m.w, m.h, m.z - 5, m.z, '#141d29', '#141d29');
    for (const s of U.stacks) {
      const [col, hot] = UNDER_COL[s.own], see = !c.first && inWay(c, B, s);
      for (let i = 0; i < s.n; i++) {
        const on = s.block ? i === s.n - 1 : s.lit ? s.lit[i] : hash3(i, s.id, 3) > .4, z = s.z + 2 + i * (s.lit ? 5.2 : 3.2), top = z + (s.lit ? 2 : 1.1), k = .62, a = see && !fight ? .09 : 1, C = on ? col.map(v => v * k) : [28, 40, 56];
        game.emitLevel = on && !see ? 170 : 0; worldBox(s, 0, s.w, s.d, z, top, `rgba(${C.map(Math.round).join(',')},${a})`); game.emitLevel = 0;
        if (on && !see && !s.block) glow(255, () => worldBox({ x: s.x - s.w / 2 - .2, y: s.y + (hash3(i, s.id, 8) - .5) * s.d * .7 }, 0, .6, 2.2, z, top, rgb(hot)));
      }
    }
    U.watchers.forEach((w, i) => watcher(watcherAt(w, B.t), B.seen, i));
    // (v22.19) who waits at the gate; in a fight they are drawn by fight-view.js, only as far as you can see them
    if (!fight && game.status.under && game.status.under.guards) { const at = game.status.under.guards, L = U.links.find(l => l.b === at), gate = { x: L.bx, y: L.by }, edge = U.mats.find(m => m.id === at); for (const q of U.posts) if (q.mat === at) foe(q.kind, { ...q, a: Math.atan2(gate.y - q.y, gate.x - q.x) }, edge.z, false, false); }
    if (!c.first) {
      const sp = Math.hypot(B.vx, B.vy), pace = turnPose(pose, B.a, sp, dt); av.phase += dt * strideRate(pace);
      const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, o = fight ? localAvatar : B; pts.push({ x: o.x + Math.cos(a) * 5, y: o.y + Math.sin(a) * 4, z: B.z + .7 }); } worldPolyT(pts, 'rgba(2,4,8,.5)', shadeN(0, 0, 1), null, 2);
      const f = fight && localAvatar; if (f) av.phase += dt * strideRate(f.speed);
      Object.assign(av, localAvatar, { x: f ? f.x : B.x, y: f ? f.y : B.y, z: B.z, a: f ? f.a : B.a, speed: f ? f.speed : pace, bank: f ? 0 : pose.bank || 0, phase: av.phase, sit: 0 }); drawPerson(av, 2);
    }
    seenK += ((B.seen ? 1 : 0) - seenK) * (1 - Math.exp(-dt * 9)); was = B;
  }
  // a stack between the camera and you
  function inWay(c, B, s) { const dx = B.x - c.x, dy = B.y - c.y, d = Math.hypot(dx, dy) || 1, sx = s.x - c.x, sy = s.y - c.y, f = (sx * dx + sy * dy) / d, r = Math.abs(-sx * dy + sy * dx) / d; return f > -s.w && f < d - 4 && r < s.w * .7 + 5; }
  // a watcher: a red eye over the strands, and the light it walks behind
  function watcher(q, hot, i) {
    const z = q.z + 26 + Math.sin(game.elapsed * 1.7 + i) * 1.2, e = [Math.cos(q.a), Math.sin(q.a)], n = 14, fan = r => { const o = [{ x: q.x, y: q.y, z: q.z + .9 }]; for (let k = 0; k <= n; k++) { const a = q.a - WATCH.half + 2 * WATCH.half * k / n; o.push({ x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r, z: q.z + .9 }); } return o; };
    const col = hot ? '255,60,60' : '255,96,110';
    game.matLevel = 254; for (const [r, a] of [[WATCH.range, .10], [WATCH.range * .7, .10], [WATCH.range * .4, .12]]) worldPolyT(fan(r), `rgba(${col},${hot ? a * 1.7 : a})`, 1, null, 3); game.matLevel = 0;
    ellipsoidW({ x: q.x, y: q.y, z }, [1, 0, 0], [0, 1, 0], 6, 6, 6, 12, 8, '#1b1016');
    glow(255, () => { ellipsoidW({ x: q.x + e[0] * 4.4, y: q.y + e[1] * 4.4, z: z - .6 }, [1, 0, 0], [0, 1, 0], 2.6, 2.6, 2.6, 10, 6, rgb([255, 90, 100])); for (let k = 0; k < 3; k++) { const a = game.elapsed * 1.3 + k * 2.094, p = { x: q.x + Math.cos(a) * 9, y: q.y + Math.sin(a) * 9, z: z - 1 }; prismW(p, { x: p.x, y: p.y, z: z + 4 }, .4, .4, 4, [1, 0, 0], rgb([224, 72, 106]), null, 0, true); } });
  }
  // (v22.19) those at the gate: a watcher without its light, and a filter, a frame of red strands across a way
  function foe(kind, q, g, down, aim) {
    const s = [-Math.sin(q.a), Math.cos(q.a)], e = [Math.cos(q.a), Math.sin(q.a)];
    if (kind === 'watcher') {
      const z = down ? g + 5 : g + 19 + Math.sin(game.elapsed * 1.7 + q.x) * 1.2; ellipsoidW({ x: q.x, y: q.y, z }, [1, 0, 0], [0, 1, 0], 5, 5, 5, 12, 8, '#2a1820'); if (down) return;
      glow(255, () => { ellipsoidW({ x: q.x + e[0] * 3.6, y: q.y + e[1] * 3.6, z: z - .5 }, [1, 0, 0], [0, 1, 0], 2.3, 2.3, 2.3, 10, 6, aim ? '#ffd0d6' : '#ff5a64'); for (let k = 0; k < 3; k++) { const a = game.elapsed * 1.3 + k * 2.094, p = { x: q.x + Math.cos(a) * 7.5, y: q.y + Math.sin(a) * 7.5, z: z - 1.5 }; prismW(p, { x: p.x, y: p.y, z: z + 2.5 }, .4, .4, 4, [1, 0, 0], '#e0486a', null, 0, true); } });
      return;
    }
    if (kind === 'warden') {   // (v22.20) a stack that walks: plates turning against each other, one slit of light where it looks
      const n = down ? 2 : 9; for (let k = 0; k < n; k++) { const w = 11 - k * .75, z = g + 1.5 + k * 3.3; worldBox(q, q.a + Math.sin(game.elapsed * .9 + k * .8) * .22, w, w * 1.15, z, z + 2, k === 6 ? '#59627c' : '#232a3a'); }
      if (!down) glow(255, () => { for (const [z, h] of [[21.8, 1.3], [8, .5], [14.6, .5]]) worldBox({ x: q.x + e[0] * 4.6, y: q.y + e[1] * 4.6 }, q.a, 1.2, 8, g + z, g + z + h, aim ? '#ffffff' : '#c9d2f2'); });
      return;
    }
    const at = (u, z) => ({ x: q.x + s[0] * u, y: q.y + s[1] * u, z: g + z }), H = down ? 3 : 22;
    for (const u of [-6.4, 6.4]) prismW(at(u, 0), at(u, H), 1.1, 1.1, 6, [1, 0, 0], '#2a1820', null, 0, true);
    if (!down) glow(210, () => { for (let k = 0; k < 7; k++) { const z = 3 + k * 2.9 + .5 * Math.sin(game.elapsed * 2.2 + k); prismW(at(-6, z), at(6, z), .3, .3, 4, [0, 0, 1], k % 3 ? '#e0486a' : '#ffd9e0', null, 0, true); } });
  }
  // over the picture: the machines' names near you, the edge of the screen red while you are seen
  function labels() {
    if (game.status.combat) return;
    const B = game.me.under, c = game.activeCamera, at = underAt(B), cw = game.cw, ch = game.canvas.clientHeight || innerHeight;
    ctx.save(); ctx.textAlign = 'center';
    const tag = (x, y, z, name, on, own) => { const d = Math.hypot(x - B.x, y - B.y); if (d > 190) return; const q = project(x, y, z, c); if (!q) return; ctx.globalAlpha = on ? 1 : clamp((190 - d) / 70, 0, .8); ctx.font = `800 ${on ? 12 : 10}px ui-monospace,monospace`; const w = ctx.measureText(name).width + 12; ctx.fillStyle = 'rgba(4,8,14,.72)'; ctx.fillRect(q.x - w / 2, q.y - 9, w, 17); ctx.fillStyle = on ? '#fff' : rgb(UNDER_COL[own][0]); ctx.fillText(name, q.x, q.y + 4); };
    for (const s of B.U.stacks) if (!s.block) tag(s.x, s.y, s.z + 6 + s.n * (s.lit ? 5.2 : 3.2), s.name, at === s, s.own);
    tag(B.U.up.x, B.U.up.y, B.U.up.z + 30, 'THE WAY UP', at === 'up', 'society');
    ctx.globalAlpha = 1;
    const k = Math.max(seenK, B.trace / 100 * .45);
    if (k > .01) { const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * .42, cw / 2, ch / 2, Math.max(cw, ch) * .72); g.addColorStop(0, 'rgba(255,40,60,0)'); g.addColorStop(1, `rgba(255,40,60,${(k * .5).toFixed(3)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); }
    ctx.restore();
  }
  return { camera, draw, labels, foe };
}
