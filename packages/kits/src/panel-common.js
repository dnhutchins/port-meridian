// What the panels share (v22.12): the keys' groups, a hit test, and the light readings. The pad sends arrows and Space.
export const LEFT = c => c === 'ArrowLeft' || c === 'KeyA', RIGHT = c => c === 'ArrowRight' || c === 'KeyD';
export const UP = c => c === 'ArrowUp' || c === 'KeyW', DOWN = c => c === 'ArrowDown' || c === 'KeyS', GO = c => c === 'Space' || c === 'Enter';
export const hit = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dbm = v => `${v < 0 ? '−' : '+'}${(Math.abs(v) / 100).toFixed(1)} dBm`, dB = v => `${(v / 100).toFixed(2)} dB`;
