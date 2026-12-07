// Procedural sound: per-vehicle-type engines (yours plus up to four nearby, panned),
// tyre squeal, horns, crashes, and race/stunt cues. Everything is synthesized.
const PROFILES = {
  compact: { wave: 'sawtooth', base: 44, range: 64, gears: 5, cut: 560, sub: .5, gain: 1 },
  sport: { wave: 'sawtooth', base: 58, range: 104, gears: 6, cut: 980, sub: .35, gain: 1.1 },
  pickup: { wave: 'sawtooth', base: 34, range: 50, gears: 4, cut: 430, sub: .7, gain: 1.05 },
  van: { wave: 'sawtooth', base: 37, range: 50, gears: 5, cut: 440, sub: .6, gain: .95 },
  truck: { wave: 'square', base: 26, range: 34, gears: 6, cut: 330, sub: .9, gain: 1.15 },
  bus: { wave: 'square', base: 24, range: 30, gears: 5, cut: 300, sub: .9, gain: 1.1 },
  tow: { wave: 'square', base: 29, range: 40, gears: 5, cut: 360, sub: .8, gain: 1.05 },
  plane: { wave: 'sawtooth', base: 68, range: 50, gears: 1, cut: 1200, sub: .25, gain: .9 },
  jet: { wave: 'sawtooth', base: 150, range: 140, gears: 1, cut: 2800, sub: .08, gain: .6 },
  heli: { wave: 'triangle', base: 54, range: 26, gears: 1, cut: 700, sub: .6, gain: .8 }
};
export const engineProfile = t => PROFILES[t] || PROFILES.compact;

export function engineFrequency(type, speedRatio, throttle) {
  const p = engineProfile(type), r = Math.max(0, Math.min(1.2, speedRatio));
  if (type === 'plane') return p.base + r * p.range * 2.4;
  if (type === 'jet') return p.base + (Math.max(0, throttle) * .7 + r * .3) * p.range * 2;   // the turbines follow the lever
  if (type === 'heli') return p.base + Math.max(0, throttle) * p.range + r * p.range * .5;
  const g = Math.min(p.gears - 1, Math.floor(r * p.gears)), fr = r * p.gears - g;
  return p.base + fr * p.range + g * p.range * .11 + Math.max(0, throttle) * 9;
}

export function createSfx() {
  let ctx = null, master = null, bus = null, noiseBuf = null;
  let own = null, squeal = null, rain = null, wind = null, rotor = null;
  const voices = [];

  function voice(dest) {
    const osc = ctx.createOscillator(), osc2 = ctx.createOscillator(), g2 = ctx.createGain(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    filter.type = 'lowpass'; filter.frequency.value = 500; gain.gain.value = 0; g2.gain.value = .5;
    osc.type = 'sawtooth'; osc2.type = 'square'; osc.frequency.value = 40; osc2.frequency.value = 20;
    osc.connect(filter); osc2.connect(g2); g2.connect(filter); filter.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(dest); } else gain.connect(dest);
    osc.start(); osc2.start();
    return { osc, osc2, g2, filter, gain, pan, type: null };
  }
  function tuneVoice(vc, type, freq, level, panV) {
    const p = engineProfile(type), t = ctx.currentTime;
    if (vc.type !== type) { vc.type = type; vc.osc.type = p.wave; vc.g2.gain.setTargetAtTime(p.sub, t, .05); vc.filter.frequency.setTargetAtTime(p.cut, t, .05); }
    vc.osc.frequency.setTargetAtTime(freq, t, .05); vc.osc2.frequency.setTargetAtTime(freq * .5, t, .05);
    vc.gain.gain.setTargetAtTime(level * p.gain, t, .08);
    if (vc.pan) vc.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, panV)), t, .08);
  }
  function init() {
    if (ctx) return true;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return false;
    try { ctx = new AC(); } catch { return false; }
    master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
    bus = ctx.createGain(); bus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    own = voice(bus);
    for (let i = 0; i < 4; i++) voices.push(voice(bus));
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; src.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 6; g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(bus); src.start();
    squeal = { g, bp };
    // ambience loops: rain hiss, wind, helicopter rotor (all silent until driven)
    const loop = (type, freq, q) => { const s2 = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g2 = ctx.createGain(); s2.buffer = noiseBuf; s2.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g2.gain.value = 0; s2.connect(f); f.connect(g2); s2.start(0, Math.random() * 1.5); return { f, g: g2 }; };
    rain = loop('highpass', 1600, .5); rain.lp = ctx.createBiquadFilter(); rain.lp.type = 'lowpass'; rain.lp.frequency.value = 7000; rain.g.connect(rain.lp); rain.lp.connect(bus);
    wind = loop('bandpass', 420, .8); wind.g.connect(bus);
    rotor = loop('lowpass', 520, .7); rotor.am = ctx.createGain(); rotor.am.gain.value = .55; rotor.g.connect(rotor.am);
    rotor.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (rotor.pan) { rotor.am.connect(rotor.pan); rotor.pan.connect(bus); } else rotor.am.connect(bus);
    rotor.lfo = ctx.createOscillator(); rotor.lfo.type = 'square'; rotor.lfo.frequency.value = 17; rotor.depth = ctx.createGain(); rotor.depth.gain.value = .45; rotor.lfo.connect(rotor.depth); rotor.depth.connect(rotor.am.gain); rotor.lfo.start();
    return true;
  }
  function tone(freq, duration, wave, gain, when = 0, panV = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + when, osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.type = wave; osc.frequency.setValueAtTime(freq, t); amp.gain.setValueAtTime(.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), t + .018); amp.gain.exponentialRampToValueAtTime(.0001, t + duration);
    osc.connect(amp);
    if (panV && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = panV; amp.connect(p); p.connect(bus); } else amp.connect(bus);
    osc.start(t); osc.stop(t + duration + .03);
  }
  function noise(duration, gain, cutoff) {
    if (!ctx) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    s.buffer = noiseBuf; s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + duration + .05);
  }
  return {
    init, get ctx() { return ctx; }, get output() { return master; },
    resume() { try { ctx?.resume?.(); } catch { /* ignore */ } },
    // own engine: type, speed ratio (0..1), throttle (-1..1), audible?
    engine(type, ratio, throttle, on) {
      if (!ctx) return;
      const lvl = on ? (type === 'plane' || type === 'jet' || type === 'heli' ? .045 : .03 + Math.abs(throttle) * .024) : 0;
      tuneVoice(own, type || 'compact', engineFrequency(type, ratio, throttle), lvl, 0);
    },
    // nearby engines: [{type, ratio, dist, pan}] nearest first
    traffic(list) {
      if (!ctx) return;
      for (let i = 0; i < voices.length; i++) {
        const e = list[i];
        if (!e) { voices[i].gain.gain.setTargetAtTime(0, ctx.currentTime, .15); continue; }
        const att = Math.max(0, 1 - e.dist / 900) ** 2;
        tuneVoice(voices[i], e.type, engineFrequency(e.type, e.ratio, .3), .022 * att, e.pan);
      }
    },
    squeal(amount) { if (!ctx) return; const t = ctx.currentTime; squeal.g.gain.setTargetAtTime(Math.min(.09, amount * .09), t, .05); squeal.bp.frequency.setTargetAtTime(1500 + amount * 900, t, .1); },
    honk(vol = 1, panV = 0) { tone(392, .32, 'square', .05 * vol, 0, panV); tone(466, .32, 'square', .045 * vol, 0, panV); },
    crash(p, vol = 1) { if (!ctx) return; noise(.45, Math.min(.4, Math.max(.08, p / 320)) * vol, 900); tone(70, .25, 'sine', Math.min(.25, Math.max(.05, p / 600)) * vol); },
    thud(p) { if (!ctx) return; noise(.22, Math.min(.22, Math.max(.06, p / 500)), 400); tone(52, .22, 'sine', Math.min(.2, Math.max(.06, p / 700))); },
    chime(good) { const b = good ? 660 : 330; tone(b, .14, 'triangle', .07); tone(b * 1.25, .14, 'triangle', .07, .12); if (good) tone(b * 1.5, .22, 'triangle', .07, .24); },
    beep(high) { tone(high ? 1320 : 660, high ? .5 : .18, 'square', .05); },
    whoosh() { if (!ctx) return; noise(.9, .12, 2400); },
    checkpoint() { tone(880, .1, 'triangle', .08); tone(1175, .16, 'triangle', .08, .09); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .08, i * .11)); },
    // street furniture
    clang(vol = 1, panV = 0) { if (!ctx) return; [311, 487, 733, 1129].forEach((f, i) => tone(f * (.97 + Math.random() * .06), .9 - i * .15, 'triangle', .05 * vol / (1 + i * .5), 0, panV)); noise(.12, .1 * vol, 3000); },
    smash(vol = 1) { if (!ctx) return; noise(.5, .22 * vol, 9000); for (let i = 0; i < 6; i++) tone(2400 + Math.random() * 3600, .08 + Math.random() * .2, 'sine', .025 * vol, i * .035); },
    knock(vol = 1, pitch = 1, panV = 0) { if (!ctx) return; tone(170 * pitch, .12, 'triangle', .08 * vol, 0, panV); noise(.09, .08 * vol, 1400 * pitch); },
    spray(vol = 1) { if (!ctx) return; noise(1.6, .05 * vol, 5200); },
    // weather: rain hiss (0..1; muffled = inside a vehicle), wind (0..1), thunder (distance 0 near .. 1 far)
    weather(rainAmt, windAmt, muffled) {
      if (!ctx) return; const t = ctx.currentTime;
      rain.g.gain.setTargetAtTime(Math.min(.12, rainAmt * .11), t, .4); rain.lp.frequency.setTargetAtTime(muffled ? 1500 : 7000, t, .2);
      wind.g.gain.setTargetAtTime(Math.min(.08, Math.max(0, windAmt - .3) * .11), t, .8); wind.f.frequency.setTargetAtTime(300 + windAmt * 260 + Math.sin(t * .7) * 90, t, .5);
    },
    thunder(dist = .5) {
      if (!ctx) return; const d = Math.max(0, Math.min(1, dist));
      const t = ctx.currentTime, s2 = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g2 = ctx.createGain();
      f.type = 'lowpass'; f.frequency.setValueAtTime(900 - d * 600, t); f.frequency.exponentialRampToValueAtTime(90, t + 3.5);
      const pk = .5 - d * .3; g2.gain.setValueAtTime(.0001, t); g2.gain.exponentialRampToValueAtTime(pk, t + .05 + d * .4);
      g2.gain.setValueAtTime(pk * .6, t + .6 + d * .4); g2.gain.exponentialRampToValueAtTime(pk * .8, t + 1.1 + d * .3); g2.gain.exponentialRampToValueAtTime(.0001, t + 4.5);
      s2.buffer = noiseBuf; s2.loop = true; s2.connect(f); f.connect(g2); g2.connect(bus); s2.start(t, Math.random()); s2.stop(t + 4.8);
      tone(38, 2.2, 'sine', .18 * (1 - d * .7), .02);
    },
    // police helicopter: level 0..1 by distance, pan -1..1
    rotor(level, panV = 0) {
      if (!ctx) return; const t = ctx.currentTime;
      rotor.g.gain.setTargetAtTime(Math.min(.5, level * .5), t, .25); rotor.lfo.frequency.setTargetAtTime(16 + level * 3, t, .3);
      if (rotor.pan) rotor.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, panV)), t, .15);
    },
    siren(panV = 0, vol = 1) { tone(740, .22, 'sawtooth', .02 * vol, 0, panV); tone(988, .22, 'sawtooth', .02 * vol, .22, panV); }
  };
}
