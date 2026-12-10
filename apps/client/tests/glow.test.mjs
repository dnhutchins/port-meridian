import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v18.3: light pollution. Towns light the night haze over them, seen from past where towns are drawn.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const num = name => { const m = game.match(new RegExp(`\\b${name}\\s*=\\s*(\\d+)`)); assert.ok(m, name); return +m[1]; };
const smooth01 = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

test('glow: reaches well past the furthest towns are drawn', () => {
  assert.ok(num('GLOW_R') >= num('FAR_MAX') * 2, 'the glow is seen at least twice as far out as the far towns');
});

test('glow: one glow on each town, over the finished world, and none by day', () => {
  // v19.7: the glow sits on the town (its dome rises from the town's own place on screen), laid over the
  // world so the land's edge never cuts it off; nothing is painted behind the world along the horizon
  const sky = game.slice(game.indexOf('function drawSky(c){'), game.indexOf('// ---- light pollution'));
  assert.doesNotMatch(sky, /drawCityGlow|drawCityHaze/, 'no dome painted with the sky behind the land');
  assert.doesNotMatch(game, /function drawCityHaze/);
  const render = game.slice(game.indexOf('function render(dt)'), game.indexOf('drawClouds();', game.indexOf('function render(dt)')));
  assert.ok(render.indexOf('drawCityGlow(c)') > render.indexOf('finishDepthFrame(env)'), 'the glow lies over the finished world');
  const place = game.slice(game.indexOf('function glowPlace(c,o){'), game.indexOf('function drawCityGlow'));
  assert.match(place, /proj3\(G\.cx,G\.cy,G\.z\)/, 'anchored on the town itself');
  assert.doesNotMatch(game.slice(game.indexOf('function drawCityGlow'), game.indexOf('function drawClouds')), /glowEllipse\(g2,P\.x,skyLine/, 'not pinned to the horizon');
  const glows = game.slice(game.indexOf('function cityGlows(c){'), game.indexOf('function glowLayer'));
  assert.match(glows, /if\(dark<=0\)return null;/, 'nothing at all by day');
  const dark = day => smooth01(((1 - day) - .45) / .4);
  assert.equal(dark(1), 0); assert.equal(dark(.6), 0); assert.equal(dark(0), 1);
});

test('glow: a new city starts with its own list of towns', () => {
  const reset = game.slice(game.indexOf('function farReset(density){'), game.indexOf('\n', game.indexOf('function farReset(density){')));
  assert.match(reset, /glowAt=null/);
});
