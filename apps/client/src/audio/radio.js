const OGA_FILES = 'https://opengameart.org/sites/default/files/';

function track(id, title, artist, file, remoteFiles, sourcePage) {
  const urls = (remoteFiles || [file]).map(name => OGA_FILES + name);
  return Object.freeze({
    id,
    title,
    artist,
    file,
    src: `/music/${file}`,
    fallbackUrls: urls,
    sourcePage,
    license: 'CC0 1.0'
  });
}

export const RADIO_STATIONS = Object.freeze([
  Object.freeze({
    id: 'meridian-fm',
    name: 'MERIDIAN FM',
    frequency: '88.4',
    genre: 'Lo-fi · Chillhop · Easy listening',
    tracks: Object.freeze([
      track('tad-cup-of-tea', 'A Cup of Tea', 'TAD', 'a-cup-of-tea.mp3', ['A%20cup%20of%20tea_0.mp3'], 'https://opengameart.org/content/lofi-compilation'),
      track('tad-cue', 'Cue', 'TAD', 'cue.mp3', ['Cue_0.mp3'], 'https://opengameart.org/content/lofi-compilation'),
      track('tad-bartender', 'Bartender', 'TAD', 'bartender.mp3', ['Bartender_0.mp3'], 'https://opengameart.org/content/lofi-compilation'),
      track('tad-cat-caffe', 'Cat Caffe', 'TAD', 'cat-caffe.mp3', ['Cat%20caffe_0.mp3'], 'https://opengameart.org/content/lofi-compilation'),
      track('tad-oceanside', 'Oceanside', 'TAD', 'oceanside.mp3', ['Oceanside_0.mp3'], 'https://opengameart.org/content/lofi-compilation'),
      track('tad-florist', 'Florist', 'TAD', 'florist.mp3', ['Florist_0.mp3'], 'https://opengameart.org/content/lofi-compilation')
    ])
  }),
  Object.freeze({
    id: 'coastline-radio',
    name: 'COASTLINE RADIO',
    frequency: '101.2',
    genre: 'Synthwave · Retrowave · Night drive',
    tracks: Object.freeze([
      track('desertdev-mysterywave', '80s Mysterywave', 'DesertDev', '80s-mysterywave.mp3', ['full_track.mp3'], 'https://opengameart.org/content/80s-mysterywave-music'),
      track('section31-city-speed', 'City on Speed', 'section31', 'city-on-speed.ogg', ['S31-City%20on%20Speed.ogg'], 'https://opengameart.org/content/city-on-speed'),
      track('pro-sensory-synth-wave', 'Synth Wave', 'Pro Sensory', 'synth-wave.mp3', ['Synth%20Wave_0.mp3'], 'https://opengameart.org/content/synth-wave'),
      track('pro-sensory-electronic-synth', 'Electronic Synth', 'Pro Sensory', 'electronic-synth.mp3', ['synth.mp3', 'synth_1.mp3'], 'https://opengameart.org/content/electronic-synth'),
      track('gp-synthwave-type', 'synthwave_type', 'G_P', 'synthwave-type.mp3', ['synth_type.mp3', 'synth_type_1.mp3'], 'https://opengameart.org/content/synthwavetype'),
      track('pro-sensory-electro', 'electro', 'Pro Sensory', 'electro.mp3', ['synth_wave_sept_7_5_44_mastered.mp3', 'synth_wave_sept_7_5_44_mastered_0.mp3'], 'https://opengameart.org/content/electro')
    ])
  }),
  Object.freeze({
    id: 'wxrk-city-beat',
    name: 'WXRK CITY BEAT',
    frequency: '104.7',
    genre: 'Funk · Jazz fusion · Groove',
    tracks: Object.freeze([
      track('joth-funked-up', 'Funked Up', 'Joth', 'funked-up.mp3', ['Funked%20Up.mp3', 'Funked%20Up_0.mp3'], 'https://opengameart.org/content/funked-up'),
      track('zane-wednesday-night', 'Wednesday Night (Funk Fusion)', 'Zane Little Music', 'wednesday-night.ogg', ['wednesday_night.ogg', 'wednesday_night_0.ogg'], 'https://opengameart.org/content/wednesday-night-funk-fusion'),
      track('zane-barriers', 'Barriers', 'Zane Little Music', 'barriers.mp3', ['barriers_0.mp3', 'barriers.mp3'], 'https://opengameart.org/content/barriers'),
      track('joth-bossa-nova', 'Bossa Nova', 'Joth', 'bossa-nova.mp3', ['8bit%20Bossa.mp3', '8bit%20Bossa_0.mp3'], 'https://opengameart.org/content/bossa-nova'),
      track('spring-spring-jazz', 'Jazz', 'Spring Spring', 'jazz.ogg', ['jazz.ogg', 'jazz_0.ogg'], 'https://opengameart.org/content/jazz-1'),
      track('congusbongus-mustard', 'Which Brand Of Mustard Shall I Buy', 'congusbongus', 'which-brand-of-mustard.ogg', ['which_brand_of_mustard_shall_i_buy.ogg'], 'https://opengameart.org/content/which-brand-of-mustard-shall-i-buy')
    ])
  })
]);

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/**
 * Two-deck HTMLAudioElement radio with shuffled station playlists, local-first
 * audio paths, remote OpenGameArt fallback URLs, and short crossfades.
 * The audio elements are intentionally independent from the Web Audio SFX bus.
 */
export function createRadioController({
  AudioClass = globalThis.Audio,
  onTrackChange = () => {},
  onStatus = () => {},
  fadeSeconds = 3.2,
  initialVolume = 0.58,
  now = () => (globalThis.performance?.now?.() ?? Date.now()),
  random = Math.random
} = {}) {
  const decks = AudioClass ? [new AudioClass(), new AudioClass()] : [];
  for (const deck of decks) {
    deck.preload = 'auto';
    deck.volume = 0;
  }

  let stationIndex = 0;
  let queue = [];
  let queueIndex = 0;
  let currentDeck = null;
  let currentTrack = null;
  let playing = false;
  let muted = false;
  let volume = clamp(initialVolume, 0, 1);
  let transition = null;
  let pendingDeck = null;
  let failedTracks = 0;
  const deckTokens = [0, 0];
  const deckTrack = [null, null];
  // v9: which /music files actually exist (from /music/index.json). null = unknown → try local first.
  let localFiles = null;
  // v9: optional Web Audio routing so the radio can be muffled when you step out of the car.
  let graph = null;
  const sameOrigin = url => typeof url === 'string' && url.startsWith('/');

  function station() { return RADIO_STATIONS[stationIndex]; }
  function emitTrack(track) { currentTrack = track; onTrackChange({ station: station(), stationIndex, track }); }
  function status(message, detail) { onStatus(message, detail); }
  function audibleVolume() { return muted ? 0 : volume; }

  function makeQueue() {
    queue = station().tracks.slice();
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    if (queue.length > 1 && currentTrack && queue[0].id === currentTrack.id) {
      [queue[0], queue[1]] = [queue[1], queue[0]];
    }
    queueIndex = 0;
  }

  function nextTrack() {
    if (queueIndex >= queue.length) makeQueue();
    return queue[queueIndex++];
  }

  function collapseTransition() {
    if (!transition) return;
    const p = clamp((now() - transition.startedAt) / (transition.duration * 1000), 0, 1);
    const dominant = p >= 0.5 ? transition.to : transition.from;
    const other = dominant === null ? null : (dominant === 0 ? 1 : 0);
    if (other !== null && other !== dominant) {
      decks[other].pause();
      decks[other].volume = 0;
    }
    currentDeck = dominant;
    transition = null;
  }

  function sourcesFor(track) {
    return localFiles && !localFiles.has(track.file) ? [...track.fallbackUrls] : [track.src, ...track.fallbackUrls];
  }
  // A media element routed through Web Audio plays silence for cross-origin audio without
  // CORS headers, so remote fallbacks always get a fresh, unrouted element.
  function replaceDeck(i) {
    const old = decks[i]; try { old.pause(); } catch { /* ignore */ }
    const d = new AudioClass(); d.preload = 'auto'; d.volume = 0; decks[i] = d; return d;
  }
  function route(i) {
    const deck = decks[i];
    if (!graph || deck.__routed || !graph.ctx.createMediaElementSource) return;
    try { const node = graph.ctx.createMediaElementSource(deck); node.connect(graph.input); deck.__routed = true; } catch { /* ignore */ }
  }
  function setDeckSource(deckIndex, track, token, sourceIndex = 0) {
    let deck = decks[deckIndex];
    const urls = sourcesFor(track);
    if (sourceIndex >= urls.length) {
      deck.pause();
      deck.volume = 0;
      deck.onerror = null;
      failedTracks++;
      status(`Could not load ${track.title}; skipping track.`);
      if (playing && failedTracks < station().tracks.length) advance(0.7);
      else if (failedTracks >= station().tracks.length) {
        playing = false;
        pendingDeck = null;
        currentDeck = null;
        status('ERROR', 'Radio unavailable · check local music files or network access.');
      }
      return false;
    }

    deck.onerror = () => {
      if (deckTokens[deckIndex] !== token) return;
      const hasFallback = setDeckSource(deckIndex, track, token, sourceIndex + 1);
      if (hasFallback && playing) {
        // setDeckSource may replace a Web-Audio-routed deck with an unrouted
        // element for cross-origin playback. Always play the current deck.
        const fallbackDeck = decks[deckIndex];
        const from = currentDeck === deckIndex ? null : currentDeck;
        Promise.resolve(fallbackDeck.play()).then(() => {
          if (deckTokens[deckIndex] !== token || !playing) return;
          pendingDeck = null;
          const fromVolume = from === null ? 0 : decks[from].volume;
          currentDeck = deckIndex;
          failedTracks = 0;
          transition = { from, to: deckIndex, startedAt: now(), duration: Math.max(0.15, fadeSeconds), fromVolume };
          status('ON AIR');
          update();
        }).catch(error => {
          pendingDeck = deckIndex;
          const blocked = error?.name === 'NotAllowedError';
          status(blocked ? 'BLOCKED' : 'ERROR', error?.message || 'Audio playback failed.');
        });
      }
    };
    if (deck.__routed && !sameOrigin(urls[sourceIndex])) {
      const onerror = deck.onerror; deck.onerror = null; deck = replaceDeck(deckIndex); deck.onerror = onerror;
    }
    deck.src = urls[sourceIndex];
    deck.load?.();
    if (sameOrigin(urls[sourceIndex])) route(deckIndex);
    return true;
  }

  function attemptPlay(deckIndex, from, duration) {
    const deck = decks[deckIndex], token = deckTokens[deckIndex];
    status('LOADING');
    let result;
    try { result = deck.play(); }
    catch (error) {
      pendingDeck = deckIndex;
      const blocked = error?.name === 'NotAllowedError';
      status(blocked ? 'BLOCKED' : 'ERROR', error?.message || 'Audio playback failed.');
      return;
    }
    Promise.resolve(result).then(() => {
      if (deckTokens[deckIndex] !== token || !playing) return;
      pendingDeck = null;
      const fromVolume = from === null ? 0 : decks[from].volume;
      currentDeck = deckIndex;
      failedTracks = 0;
      transition = { from, to: deckIndex, startedAt: now(), duration: Math.max(0.15, duration), fromVolume };
      status('ON AIR');
      update();
    }).catch(error => {
      if (deckTokens[deckIndex] !== token) return;
      pendingDeck = deckIndex;
      const blocked = error?.name === 'NotAllowedError';
      status(blocked ? 'BLOCKED' : 'ERROR', error?.message || 'Audio playback failed.');
    });
  }

  function beginTrack(track, duration = fadeSeconds) {
    if (!decks.length) {
      emitTrack(track);
      status('ERROR', 'Audio playback is unavailable in this browser.');
      return;
    }

    collapseTransition();
    const from = currentDeck;
    const to = from === null ? 0 : 1 - from;
    decks[to].pause();
    decks[to].currentTime = 0;
    decks[to].volume = 0;
    const token = ++deckTokens[to];
    deckTrack[to] = track;
    pendingDeck = to;
    if (!setDeckSource(to, track, token)) return;
    const deck = decks[to];
    emitTrack(track);

    deck.onended = () => {
      if (deckTokens[to] !== token || !playing || transition) return;
      if (currentDeck === to) advance(0.8);
    };

    if (!playing) {
      currentDeck = to;
      pendingDeck = null;
      return;
    }

    attemptPlay(to, from, duration);
  }

  function advance(duration = fadeSeconds) {
    if (!playing) return;
    beginTrack(nextTrack(), duration);
  }

  function update() {
    if (!decks.length || !playing) return;
    const targetVolume = audibleVolume();
    if (transition) {
      const p = clamp((now() - transition.startedAt) / (transition.duration * 1000), 0, 1);
      if (transition.from !== null) decks[transition.from].volume = targetVolume * clamp(transition.fromVolume / Math.max(volume, 0.001), 0, 1.25) * (1 - p);
      decks[transition.to].volume = targetVolume * p;
      if (p >= 1) {
        if (transition.from !== null) {
          decks[transition.from].pause();
          decks[transition.from].volume = 0;
        }
        decks[transition.to].volume = targetVolume;
        transition = null;
      }
      return;
    }
    if (currentDeck === null) return;
    const deck = decks[currentDeck];
    deck.volume = targetVolume;
    if (Number.isFinite(deck.duration) && deck.duration > fadeSeconds + 1 &&
        deck.currentTime >= deck.duration - fadeSeconds) {
      advance(fadeSeconds);
    }
  }

  function start() {
    if (!decks.length) {
      status('ERROR', 'Audio playback is unavailable in this browser.');
      return false;
    }
    playing = true;
    if (pendingDeck !== null && deckTrack[pendingDeck]) {
      attemptPlay(pendingDeck, currentDeck, 1.0);
    } else if (currentDeck === null || !deckTrack[currentDeck]) {
      beginTrack(nextTrack(), 1.0);
    } else {
      attemptPlay(currentDeck, null, 1.0);
      update();
    }
    return true;
  }

  function stop() {
    playing = false;
    transition = null;
    for (const deck of decks) {
      deck.pause();
      deck.volume = 0;
    }
  }

  function setStation(index) {
    stationIndex = (index + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    makeQueue();
    failedTracks = 0;
    const preview = queue[0] || null;
    if (playing) beginTrack(nextTrack(), 2.0);
    else if (preview) emitTrack(preview);
    return station();
  }

  function nextStation() { return setStation(stationIndex + 1); }
  function previousStation() { return setStation(stationIndex - 1); }
  function toggleMute() { muted = !muted; update(); return muted; }
  function setMuted(value) { muted = !!value; update(); return muted; }
  function setVolume(value) { volume = clamp(Number(value) || 0, 0, 1); update(); return volume; }

  function setLocalIndex(files) { localFiles = files ? new Set(files) : null; }
  function attachAudioGraph(ctx, destination) {
    if (graph || !ctx) return;
    const input = ctx.createGain(), filter = ctx.createBiquadFilter(), out = ctx.createGain();
    filter.type = 'lowpass'; filter.frequency.value = 20000; filter.Q.value = .7;
    input.connect(filter); filter.connect(out); out.connect(destination || ctx.destination);
    graph = { ctx, input, filter, out };
    decks.forEach((d, i) => { if (sameOrigin(d.src) || !d.src) route(i); });
  }
  // 0 = in the car (full range), 1 = on foot / outside (muffled, quieter).
  function setMuffle(amount) {
    if (!graph) return;
    const m = clamp(amount, 0, 1), t = graph.ctx.currentTime;
    graph.filter.frequency.setTargetAtTime(20000 * Math.pow(0.03, m), t, .12);
    graph.out.gain.setTargetAtTime(1 - .45 * m, t, .12);
  }

  makeQueue();
  return {
    start, stop, update, setStation, nextStation, previousStation,
    toggleMute, setMuted, setVolume, setLocalIndex, attachAudioGraph, setMuffle,
    getState: () => ({ stationIndex, station: station(), track: currentTrack, volume, muted, playing })
  };
}
