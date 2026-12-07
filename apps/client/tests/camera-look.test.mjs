import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

function functionBody(name, nextName) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Expected ${name}() to exist`);
  const end = nextName ? source.indexOf(`function ${nextName}(`, start + 1) : source.length;
  return source.slice(start, end === -1 ? source.length : end);
}

test('on-foot mouse look updates the local camera yaw, not the authoritative body heading', () => {
  const body = functionBody('applyLook', 'requestLock');
  assert.match(body, /else\s*\{\s*footLookYaw\s*=\s*angleWrap\(footLookYaw\s*\+\s*mx\s*\*\s*\.0024\)/);
  assert.doesNotMatch(body, /else\s+player\.a\s*=/);
});

test('first-person fallback and on-foot movement retain the local view yaw', () => {
  const camera = functionBody('cameraState', 'updateLook');
  const movement = functionBody('updatePlayer', 'initVehicleZ');
  assert.match(camera, /const yaw=v\?v\.a\+lookYaw:footLookYaw/);
  assert.match(movement, /const\s+moveHeading\s*=\s*footLookYaw/);
});

test('multiplayer input sends the local view yaw while walking', () => {
  const input = functionBody('publishMultiplayerInput', '');
  assert.match(input, /heading\s*:\s*currentVehicle\s*\?\s*currentVehicle\.a\s*:\s*footLookYaw/);
});

test('server snapshot reconciliation is kept on body heading state', () => {
  const reconcile = functionBody('updateNetworkTargets', 'publishMultiplayerInput');
  assert.match(reconcile, /player\.a\s*=\s*angleWrap\(player\.a\s*\+\s*angleWrap\(networkSelfTarget\.a\s*-\s*player\.a\)\s*\*\s*k\)/);
  assert.doesNotMatch(reconcile, /footLookYaw\s*=/);
});


test('third-person is the default camera mode and has a trailing camera boom', () => {
  assert.match(source, /cameraMode='third'/);
  const pose = functionBody('desiredCameraPose', 'updateCamera');
  assert.match(pose, /desiredX=focus\.x-fx\*distance/);
  assert.match(pose, /desiredY=focus\.y-fy\*distance/);
  assert.match(pose, /cameraBuildingAt\(x,y,rayZ\)/);
  assert.match(pose, /groundZ\(x,y\)\+8/);
});

test('local player avatar and occupied vehicle are rendered in third-person', () => {
  const objects = functionBody('drawObjects', 'drawTranslucent');
  assert.match(objects, /cameraMode==='first'&&v===currentVehicle/);
  assert.match(objects, /cameraMode==='third'&&!currentVehicle&&!riding/);
  assert.match(objects, /drawPed\(localAvatar,2\)/);
});

test('V toggles between first- and third-person camera modes', () => {
  assert.match(source, /'KeyV'/);
  assert.match(source, /case 'KeyV':setCameraMode\(\)/);
  const toggle = functionBody('setCameraMode', 'cameraState');
  assert.match(toggle, /cameraMode==='third'\?'first':'third'/);
});
