// How far detail reaches (v25.12). One factor, VIEW, that every distance at which something near gives way to something
// plainer is multiplied by: lamplight, models, windows with depth, props, signs, road markings, shadows. 1 is how the game
// was until v25.11, 2 is twice as far. Meshes and shaders are made for one factor, so it is settled when the page opens.
// Where the detailed world itself ends (DRAW_FAR, 880 m) is not touched by it: towns are loaded for that distance.
export const VIEWS = { normal: 1, far: 2 };
export const VIEW_KEY = 'pm.view.v25';

// Twice as far by itself only on a graphics card of its own (or an Apple chip); a phone, a graphics chip in the processor
// or an unknown one keeps the old distances. What the player chose on the pause screen comes first.
const STRONG = /nvidia|geforce|quadro|\b[rg]tx\b|radeon (rx|pro|vii)|\barc\b|apple m\d/i;
export function viewChoice(saved, renderer = '', touch = false) {
  if (Object.hasOwn(VIEWS, saved ?? '')) return saved;
  return !touch && STRONG.test(renderer) ? 'far' : 'normal';
}
function ask() {
  if (typeof document === 'undefined') return 'normal';   // (the far worker, a test)
  let saved = null; try { saved = JSON.parse(localStorage.getItem(VIEW_KEY)); } catch { /* private mode, or not ours */ }
  let name = '';
  if (!Object.hasOwn(VIEWS, saved ?? '')) try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), x = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* no WebGL2: the game says so itself */ }
  return viewChoice(saved, name, typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
}
export const VIEW_NAME = ask(), VIEW = VIEWS[VIEW_NAME];

// (v25.13) How much farther off the haze closes: as many times as VIEW in clear air, and less the thicker the weather's own fog
// (0 to 1), so that fog is as thick at FAR as at NORMAL.
export const airReach = (fog, view = VIEW) => 1 + (view - 1) * (1 - fog);
