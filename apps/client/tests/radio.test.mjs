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


// Playback is attempted synchronously, and a browser autoplay rejection remains
// retryable from a deliberate user gesture rather than advancing to another track.
class GestureAudio extends FakeAudio {
  static blockNext = true;
  play() {
    this.paused = false; this.playCount++;
    if (GestureAudio.blockNext) {
      GestureAudio.blockNext = false;
      const error = new Error('User activation required'); error.name = 'NotAllowedError';
      return Promise.reject(error);
    }
    return Promise.resolve();
  }
}
const gestureStatuses = [];
const gestureDeckStart = createdDecks.length;
const gestureRadio = createRadioController({
  AudioClass: GestureAudio,
  onStatus: (state, detail) => gestureStatuses.push({ state, detail }),
  random: () => 0.2
});
GestureAudio.blockNext = true;
const startResult = gestureRadio.start();
assert.equal(startResult, true);
assert.equal(createdDecks[gestureDeckStart].playCount, 1, 'play() is invoked synchronously by start()');
await Promise.resolve();
await Promise.resolve();
assert.ok(gestureStatuses.some(s => s.state === 'BLOCKED'), 'autoplay rejection is exposed as a visible state');
assert.equal(gestureRadio.getState().playing, true, 'radio intent remains active so retry can reuse the same track');
const blockedTrack = gestureRadio.getState().track.id;
gestureRadio.start();
await Promise.resolve();
await Promise.resolve();
assert.equal(gestureRadio.getState().track.id, blockedTrack, 'retry does not silently skip the selected track');
assert.ok(gestureStatuses.some(s => s.state === 'ON AIR'), 'successful retry reports ON AIR');

// A failed local track must switch to a fresh, unrouted deck for its remote
// fallback, and that replacement deck must actually become audible.
const fallbackDeckStart = createdDecks.length;
let fallbackClock = 5000;
const fakeGraph = {
  currentTime: 0,
  destination: {},
  createGain() { return { gain: { setTargetAtTime() {} }, connect() {} }; },
  createBiquadFilter() {
    return { type: '', frequency: { value: 20000, setTargetAtTime() {} }, Q: { value: 0.7 }, connect() {} };
  },
  createMediaElementSource() { return { connect() {} }; }
};
const fallbackStatuses = [];
const fallbackRadio = createRadioController({
  AudioClass: FakeAudio,
  now: () => fallbackClock,
  onStatus: state => fallbackStatuses.push(state),
  random: () => 0.1,
  initialVolume: 0.55,
  fadeSeconds: 1
});
fallbackRadio.attachAudioGraph(fakeGraph, {});
fallbackRadio.start();
const routedDeck = createdDecks[fallbackDeckStart];
assert.equal(routedDeck.__routed, true, 'local deck is routed through Web Audio');
routedDeck.onerror();
await Promise.resolve();
await Promise.resolve();
const remoteDeck = createdDecks.at(-1);
assert.notEqual(remoteDeck, routedDeck, 'cross-origin fallback replaces the routed media element');
assert.equal(remoteDeck.playCount, 1, 'fallback playback uses the replacement deck');
fallbackClock += 1200;
fallbackRadio.update();
assert.equal(remoteDeck.volume, 0.55, 'remote fallback deck fades up to audible volume');
assert.ok(fallbackStatuses.includes('ON AIR'), 'successful remote fallback reports ON AIR');

console.log('radio.test.mjs: autoplay, retry, and remote-fallback checks passed');
