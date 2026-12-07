import assert from 'node:assert/strict';
import { createRadioController, RADIO_STATIONS } from '../src/audio/radio.js';

const createdDecks = [];
class FakeAudio {
  constructor() {
    this.preload = 'none';
    this.volume = 1;
    this.src = '';
    this.currentTime = 0;
    this.duration = 100;
    this.paused = true;
    this.playCount = 0;
    this.pauseCount = 0;
    this.onerror = null;
    this.onended = null;
    createdDecks.push(this);
  }
  load() {}
  play() { this.paused = false; this.playCount++; return Promise.resolve(); }
  pause() { this.paused = true; this.pauseCount++; }
}

assert.equal(RADIO_STATIONS.length, 3, 'three stations are defined');
for (const station of RADIO_STATIONS) {
  assert.equal(station.tracks.length, 6, `${station.name} has six tracks`);
  assert.ok(station.tracks.every(t => t.license === 'CC0 1.0'));
  assert.ok(station.tracks.every(t => t.src.startsWith('/music/')));
  assert.ok(station.tracks.every(t => t.fallbackUrls.length > 0));
}

let clock = 1000;
const changes = [];
const statuses = [];
const radio = createRadioController({
  AudioClass: FakeAudio,
  now: () => clock,
  random: () => 0.37,
  onTrackChange: e => changes.push(e),
  onStatus: s => statuses.push(s),
  fadeSeconds: 3,
  initialVolume: 0.6
});

radio.setStation(0);
assert.equal(changes.at(-1).station.id, 'meridian-fm');
assert.ok(changes.at(-1).track.title);
radio.setVolume(0.42);
assert.equal(radio.getState().volume, 0.42);
radio.start();
await Promise.resolve();
radio.update();
assert.equal(radio.getState().playing, true);
assert.ok(radio.getState().track);
assert.equal(createdDecks[0].volume, 0, 'initial track starts at silence before the fade-in');
clock += 1200;
radio.update();
assert.equal(createdDecks[0].volume, 0.42, 'fade-in reaches the selected radio volume');

radio.toggleMute();
assert.equal(radio.getState().muted, true);
assert.equal(createdDecks[0].volume, 0);
radio.toggleMute();
assert.equal(radio.getState().muted, false);
assert.equal(createdDecks[0].volume, 0.42);

// Approaching the end of a track starts the next song on the other deck.
createdDecks[0].currentTime = 98;
radio.update();
await Promise.resolve();
assert.ok(createdDecks[1].playCount > 0, 'the second deck starts for a crossfade');
assert.equal(changes.at(-1).station.id, 'meridian-fm');
clock += 1500;
radio.update();
assert.ok(createdDecks[0].volume < 0.42 && createdDecks[1].volume > 0, 'both decks overlap during crossfade');
clock += 2000;
radio.update();
assert.equal(createdDecks[0].paused, true, 'old deck stops after crossfade');
assert.equal(createdDecks[1].volume, 0.42, 'new deck reaches target volume');

// If a locally hosted file is missing, the controller falls back to its OGA URL.
createdDecks[1].onerror();
assert.match(createdDecks[1].src, /^https:\/\/opengameart\.org\//);

radio.setStation(1);
await Promise.resolve();
assert.equal(radio.getState().station.id, 'coastline-radio');
assert.equal(changes.at(-1).station.name, 'COASTLINE RADIO');
clock += 2500;
radio.update();
radio.setStation(2);
await Promise.resolve();
assert.equal(radio.getState().station.id, 'wxrk-city-beat');
assert.equal(changes.at(-1).station.name, 'WXRK CITY BEAT');
assert.ok(statuses.includes('ON AIR'));

console.log('radio.test.mjs: all checks passed');
