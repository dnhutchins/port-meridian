// Port Meridian — the fight's controls and view helpers (v22.0, docs/COMBAT-DESIGN.md). Pure: no DOM, no GL.
//
// One list of actions, and how each device reaches every one of them: the keyboard and mouse, the pad, and the
// touch buttons. combat-ui.test.mjs fails if an action loses its way in.

// confirm: act on the square under the cursor (attack the opponent standing there with the chosen tool, or walk there)
export const CB_ACTIONS = ['confirm', 'tool:arc', 'tool:baton', 'tool:pulse', 'tool:coil', 'tool-next', 'over', 'end', 'flee', 'target-next', 'target-prev', 'turn-left', 'turn-right', 'recentre'];

// keyboard (the mouse also moves the cursor and clicks for confirm; WASD and the arrows move it a square)
export const CB_KEYS = {
  Enter: 'confirm', KeyF: 'confirm', Digit1: 'tool:arc', Digit2: 'tool:baton', Digit3: 'tool:pulse', Digit4: 'tool:coil', KeyR: 'tool-next',
  Space: 'end', KeyO: 'over', KeyX: 'flee', Tab: 'target-next', KeyQ: 'turn-left', KeyE: 'turn-right', KeyC: 'recentre'
};
export const CB_CURSOR_KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

// pad (gamepad.js BTN names): the left stick moves the cursor; Menu still pauses
export const CB_PAD = { A: 'confirm', X: 'tool-next', Y: 'end', UP: 'over', DOWN: 'flee', LEFT: 'target-prev', RIGHT: 'target-next', LB: 'turn-left', RB: 'turn-right', B: 'recentre' };

// touch: tap a square to put the cursor there, tap it again to confirm; these buttons do the rest
export const CB_TOUCH = [
  { label: 'ARC', act: 'tool:arc', tool: 'arc' }, { label: 'BATON', act: 'tool:baton', tool: 'baton' }, { label: 'PULSE', act: 'tool:pulse', tool: 'pulse' }, { label: 'COIL', act: 'tool:coil', tool: 'coil' },
  { label: 'GO', act: 'confirm' }, { label: 'OVERWATCH', act: 'over' }, { label: 'END TURN', act: 'end' }, { label: 'SLIP AWAY', act: 'flee', edge: true },
  { label: 'NEXT TARGET', act: 'target-next' }, { label: '⟲', act: 'turn-left' }, { label: '⟳', act: 'turn-right' }, { label: 'ME', act: 'recentre' }
];
// the touch buttons that show now: the tools you carry, SLIP AWAY only on the grid's edge
export function touchButtons(opts, tools) {
  return CB_TOUCH.filter(b => (!b.tool || (tools || []).includes(b.tool)) && (!b.edge || (opts && opts.flee)));
}

// the camera looks along the grid's diagonals, from one of four sides (k = 0..3)
export const camYaw = k => Math.PI / 4 + ((k % 4 + 4) % 4) * Math.PI / 2;
// the side to look from so the camera is behind the player, looking toward (tx, ty)
export function bestSide(px, py, tx, ty) {
  const a = Math.atan2(ty - py, tx - px); let best = 0, bd = Infinity;
  for (let k = 0; k < 4; k++) { const d = Math.abs(Math.atan2(Math.sin(a - camYaw(k)), Math.cos(a - camYaw(k)))); if (d < bd) { bd = d; best = k; } }
  return best;
}
// a cursor step on screen (dx right, dy up) as a step on the grid: up the screen is the way the camera looks
export function cursorStep(k, dx, dy) {
  const y = camYaw(k), fx = Math.cos(y), fy = Math.sin(y), rx = Math.sin(y), ry = -Math.cos(y);
  const gx = fx * dy + rx * dx, gy = fy * dy + ry * dx;
  return [Math.round(gx), Math.round(gy)];
}

// the point on the ground plane at height z under a screen point (the renderer's projection, backwards).
// cam: { x, y, z, cos, sin } (yaw), pc/ps: the pitch's cosine and sine, focal, the screen centre (cx, cy)
export function screenToGround(cam, pc, ps, focal, cx, cy, sx, sy, z) {
  const a = (sx - cx) / focal, b = (cy - sy) / focal;
  const dx = cam.cos * pc - a * cam.sin - b * cam.cos * ps, dy = cam.sin * pc + a * cam.cos - b * cam.sin * ps, dz = ps + b * pc;
  if (dz > -1e-4) return null;   // at or above the horizon
  const t = (z - cam.z) / dz; return t > 0 ? { x: cam.x + dx * t, y: cam.y + dy * t } : null;
}

// the fog texture: in sight 255, seen before a dim 80, never 0
export function fogBytes(vis, seen, n) {
  const out = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) out[i] = vis[i] === '1' ? 255 : seen[i] === '1' ? 80 : 0;
  return out;
}
