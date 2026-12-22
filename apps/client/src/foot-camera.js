// The camera on foot, and how the walking body leans (v22.14). Logic only; foot-camera.test.mjs drives it.
//
// The body and the camera are apart: the body turns toward where you walk (physics.js stepFoot, `turn`), and the camera
// goes where you point it. Left alone, it swings round behind you as you walk.
import { angleWrap, clamp } from '@port-meridian/shared/world';

export const LOOK_HOLD = 1.2;     // seconds after a look by hand before the camera follows again
export const FOLLOW_RATE = .65;   // radians a second at most, walking straight across the view
const FOLLOW_EASE = .8;           // seconds for the following to come in fully

// The camera's yaw after dt, you moving at (vx, vy). It turns by the sideways part of where you go: most when you cross
// the view, not at all walking away from the camera or straight at it (it never flips round when you turn back).
export function followYaw(yaw, vx, vy, idle, dt) {
  const sp = Math.hypot(vx, vy); if (sp < 8 || idle < LOOK_HOLD) return yaw;
  const side = Math.sin(Math.atan2(vy, vx) - yaw), pace = clamp(sp / 62, 0, 1.4), ease = clamp((idle - LOOK_HOLD) / FOLLOW_EASE, 0, 1);
  return angleWrap(yaw + side * FOLLOW_RATE * pace * ease * dt);
}

// How the figure shows a turn: it leans into it when moving, and steps round on the spot when it isn't. `A` keeps
// { was, bank }; `a` is the body's heading. Returns the pace its legs show.
export function turnPose(A, a, speed, dt) {
  const rate = A.was === undefined || !(dt > 0) ? 0 : clamp(angleWrap(a - A.was) / dt, -12, 12); A.was = a;
  const want = clamp(rate * .16, -1.3, 1.3) * clamp(speed / 62, 0, 1.3);
  A.bank = (A.bank || 0) + (want - (A.bank || 0)) * (1 - Math.exp(-Math.max(0, dt) * 10));
  return Math.max(speed, Math.min(34, Math.abs(rate) * 6));
}
