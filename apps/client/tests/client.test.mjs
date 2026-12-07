import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
function fn(name) {
  const m = new RegExp(`function ${name}\\(`).exec(source); assert.ok(m, `Expected ${name}() to exist`);
  const next = source.slice(m.index + 10).search(/\nfunction |\n(const|let) [A-Za-z_]+ ?=/);
  return source.slice(m.index, next < 0 ? undefined : m.index + 10 + next);
}

test('mouse look on foot moves the local camera yaw, never the body heading', () => {
  const body = fn('applyLook');
  assert.match(body, /footLookYaw\s*=\s*angleWrap\(footLookYaw\s*\+\s*mx\s*\*\s*\.0024\)/);
  assert.doesNotMatch(body, /me\.a\s*=/);
});
test('commands carry the camera heading on foot and are produced from the shared physics step', () => {
  assert.match(fn('readInput'), /h:\s*currentVehicle\s*\?\s*currentVehicle\.a\s*:\s*footLookYaw/);
  assert.match(fn('stepOnline'), /stepPlayer\(me,\s*c,\s*c\.dt,\s*predHooks\)/);
  assert.match(fn('stepOnline'), /net\.queueCmd\(c\)/);
});
test('reconciliation restores the server state, drops acknowledged commands and replays the rest', () => {
  const r = fn('reconcileSelf');
  assert.match(r, /pendingCmds\[0\]\.q\s*<=\s*s\.ack/);
  assert.match(r, /restoreVehicleState\(v,\s*S\.vehicle\)/);
  assert.match(r, /for \(const c of pendingCmds\) \{ curQ = c\.q; stepPlayer\(me,\s*c,\s*c\.dt,\s*silentHooks\); \}/);
  assert.doesNotMatch(r.replace(/else if \(prev\)[^\n]*\n/, ''), /footLookYaw\s*=/, 'look is only re-derived when leaving a vehicle');
});
test('commands are pumped on a timer, not the render loop (slow devices never starve the server)', () => {
  const net = readFileSync(new URL('../src/net.js', import.meta.url), 'utf8');
  assert.match(net, /setInterval\(pump,\s*1000 \/ 30\)/);
  assert.match(fn('makeCmds'), /Math\.min\(rem,\s*CMD_MAX_DT\)/);
});
test('third-person camera boom and first-person toggle are preserved', () => {
  assert.match(source, /cameraMode = 'third'/);
  const pose = fn('desiredCameraPose');
  assert.match(pose, /desiredX=focus\.x-fx\*distance/); assert.match(pose, /cameraBuildingAt\(x,y,rayZ\)/);
  assert.match(fn('setCameraMode'), /cameraMode==='third'\?'first':'third'/);
  assert.match(source, /case 'KeyV': setCameraMode\(\)/);
  assert.match(fn('drawObjects'), /cameraMode === 'first' && v === currentVehicle/);
});
test('GPU renderer is wired in with a software fallback', () => {
  assert.match(fn('rasterTriangle'), /if\(GLR\)\{GLR\.tri\(/);
  assert.match(fn('setupRenderer'), /createGLBackend/);
  assert.match(fn('render'), /GLR\.setLayer\(1\)/);
});
test('no debug copy in the objective bar and no client-supplied world manifest', () => {
  assert.doesNotMatch(source, /Python simulation/);
  assert.doesNotMatch(source, /manifest:/);
});

test('v10.2.1 renderer hardening: guard-band clipping and persistent GPU buffers', () => {
  const game = source;
  const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(game, /return clipGuard\(q,-gx,cw\+gx,-gy,ch\+gy\)/, 'projected polygons are clipped to a one-screen guard band');
  assert.match(game, /p\.tu=d\*\(a\.tu\*ia\+\(b\.tu\*ib-a\.tu\*ia\)\*t\)/, 'texture coordinates are interpolated perspective-correctly at the guard band');
  assert.match(gl, /gl\.bufferSubData\(gl\.ARRAY_BUFFER, 0, L\.u8, 0, bytes\)/, 'vertex lists are written into persistent buffers');
  assert.doesNotMatch(gl, /bufferData\(gl\.ARRAY_BUFFER, L\.u8\.subarray/, 'no per-draw buffer re-creation');
  const drawFn = gl.slice(gl.indexOf('function draw(L)'), gl.indexOf('function draw(L)') + 900);
  assert.doesNotMatch(drawFn, /gl\.bufferData\(/, 'a buffer in use is never resized in place (v10.2.2)');
  assert.match(drawFn, /retired\.push/, 'outgrown buffers are swapped for fresh ones and retired');
});

test('v11 weather, helicopter, shadows and density are wired into the client', () => {
  const game = source;
  const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(game, /from '@port-meridian\/shared\/weather'/, 'weather comes from the shared timeline');
  assert.match(game, /if \(mode !== 'offline' \|\| wxForce\) setWetness\(wx\.wet\)/, 'online prediction uses the same road grip as the server');
  assert.match(game, /env = applyWeather\(environment\(\)\)/);
  assert.match(gl, /uniform vec2 uWet;/); assert.match(gl, /gl\.uniform2f\(U\.uWet, env\.wet \|\| 0, env\.rain \|\| 0\)/, 'wet-road shading');
  assert.match(game, /case 'heli': onHeliMsg\(m\); break;/, 'helicopter state from the server');
  assert.match(game, /drawSunShadows\(c\);/, 'sun shadows for moving things');
  assert.match(game, /W\.buildWorld\(seed \|\| randomSeedName\(\), \{ fill: density \}\)/, 'city density reaches the generator');
  assert.match(game, /buildClientWorld\(w\.seed, w\.density \|\| 'full'\)/, 'online, the server decides the density');
  for (const id of ['weatherTag', 'weatherToggle', 'densityToggle']) assert.match(html, new RegExp(`id="${id}"`));
});
