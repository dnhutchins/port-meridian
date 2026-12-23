import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v21.32: while Harold runs up and talks you stand still, and a scene camera frames the two of you (from the actor's
// mode, `m`, in the sim's status); traffic near the scene halts (sim) and the night holds until the power-on (sim).
const game = readFileSync(new URL('../../../apps/client/src/game.js', import.meta.url), 'utf8');
const story = readFileSync(new URL('../../../cartridges/blackout/client.js', import.meta.url), 'utf8');
const talk = readFileSync(new URL('../src/conversation.js', import.meta.url), 'utf8');
// (v23.0) the engine's sim and the story's half of it
const sim = ['../../engine/src/sim.js', '../../../cartridges/blackout/index.js'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');

test('scene camera: input is blocked and the camera takes over while Harold runs up or talks, on foot', () => {
  assert.match(talk, /function sceneOn\(\) \{ return !!scenePed && \(sceneMode === 'run' \|\| sceneMode === 'talk'\) && !game\.currentVehicle; \}/);
  assert.match(game, /const inputBlocked = \(\) => [^\n]*\|\| !!cart\.holds\?\.\(\);/); assert.match(story, /holds: \(\) => busy\(\) \|\| talk\.sceneOn\(\)/);
  assert.match(talk, /sceneMode = A\.m \|\| null;/);
  // the pose: pulled out on the side away from Harold, looking just past you toward him; closer once talking
  assert.match(talk, /const dist=talk\?100:170,ht=talk\?32:58,/);
  assert.match(talk, /for\(const side of\[1,-1,2,-2\]\)\{const t=Math\.atan2\(-hy,-hx\)\+side\*\.61,/);
  assert.match(game, /sceneCam=cart\.camera\?\.\(\)\|\|null;[^\n]*\n {2}if\(sceneCam\)return sceneCam;/); assert.match(story, /: talk\.sceneOn\(\) \? talk\.sceneCamPose\(\) : null,/);
  // looked at ahead of first person and the vehicle views
  const cs = game.slice(game.indexOf('function cameraState(){'));
  assert.ok(cs.indexOf('if(sceneCam)') < cs.indexOf("if(cameraMode==='first')"), 'the scene camera comes before first person');
  assert.match(sim, /sp: Math\.round\(actor\.sp\), m: actor\.mode \}, \.\.\.\(crowd \|\| \[\]\)/, "(v21.33) the scene's actor first: Harold or an Electron (v22.3: then the crowd, mode 'crowd')");
});

test('scene: traffic near the conversation halts and waits, and the night holds until the power-on', () => {
  assert.match(sim, /const halted = !!cart\.trafficStops\?\.\(v\); if \(halted\) target = 0;/); assert.match(sim, /trafficStops: v => sceneHalts\(v\) \|\| streetClosed\(v\)/);
  assert.match(sim, /if \(halted\) ai\.wait = 0;/);
  assert.match(sim, /function clockHeld\(\) \{ return !hasFlag\(campaign, 'powered'\); \}/);
  assert.match(sim, /if \(!cart\.clockHeld\?\.\(\)\) clock \+= dt \* CLOCK_RATE;/);
  assert.match(sim, /export const CLOCK_START = 21 \* 60 \+ 30;/);
});
