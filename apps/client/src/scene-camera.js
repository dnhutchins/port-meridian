// The camera that lifts over the city while the power comes back (v22.15). Logic only; sky-camera.test.mjs drives it.
//
// While a scene's node says `view: 'sky'` (dialogue.js), the camera climbs out of the conversation, looks along the
// city the light front crosses, and comes back down the same way when the next node doesn't say it.
import { angleWrap, clamp } from '@port-meridian/shared/world';

export const SKY_UP = 2.8, SKY_DOWN = 2.6;   // seconds; dialogue.js gives each its own beat
export const SKY_BACK = 1300, SKY_H = 1700;   // behind you and above you: 130 m and 170 m

export function skyStep(k, on, dt) { return clamp(k + (on ? dt / SKY_UP : -dt / SKY_DOWN), 0, 1); }

// Where it looks from: of 16 directions, the one with most of the city in it (tall buildings count for more), a little
// in favour of the way the camera already points. `each(fn)` calls fn(x, y, top) for every loaded building.
export function skyPose(me, ground, yaw0, each) {
  const N = 16, score = new Array(N).fill(0), near = [];
  each((x, y, top) => {
    const dx = x - me.x, dy = y - me.y, d = Math.hypot(dx, dy); if (d < SKY_BACK + 700) near.push([dx, dy, top]);
    if (d < 600 || d > 12000) return;
    const a = Math.atan2(dy, dx), w = Math.max(20, top - ground) / (1 + d / 4000);
    for (let i = 0; i < N; i++) if (Math.abs(angleWrap(a - i * 2 * Math.PI / N)) < .42) score[i] += w;
  });
  let best = 0, bs = -1; for (let i = 0; i < N; i++) { const s = (score[i] + 1) * (1 + .25 * Math.cos(i * 2 * Math.PI / N - yaw0)); if (s > bs) { bs = s; best = i; } }
  const yaw = angleWrap(best * 2 * Math.PI / N), cx = -Math.cos(yaw) * SKY_BACK, cy = -Math.sin(yaw) * SKY_BACK;
  let z = ground + SKY_H;   // over whatever stands round it, up to 260 m
  for (const [dx, dy, top] of near) if (Math.hypot(dx - cx, dy - cy) < 600) z = Math.max(z, Math.min(top + 120, ground + 2600));
  return { x: me.x + cx, y: me.y + cy, z, yaw, pitch: -.42 - .1 * clamp((z - ground - SKY_H) / 900, 0, 1) };
}

// Between the two: height first on the way up (clear of the walls beside you) and last on the way down, never jerky.
export function skyBlend(low, high, k) {
  // (v22.17) held to 1: just short of the top the sum rounds to a hair over it, and a power of a number below 0 is NaN
  const e = Math.min(1, k * k * k * (k * (k * 6 - 15) + 10)), up = 1 - (1 - e) ** 1.8, out = e ** 1.4, mix = (a, b, t) => a + (b - a) * t;
  return { x: mix(low.x, high.x, out), y: mix(low.y, high.y, out), z: mix(low.z, high.z, up), yaw: angleWrap(low.yaw + angleWrap(high.yaw - low.yaw) * e), pitch: mix(low.pitch, high.pitch, e) };
}
