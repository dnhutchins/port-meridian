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
  heli: { wave: 'triangle', base: 54, range: 26, gears: 1, cut: 700, sub: .6, gain: .8 },
  interceptor: { wave: 'sine', base: 30, range: 0, gears: 1, cut: 150, sub: 0, gain: 0 }   // (silent here: the warp drive has its own voice, below)
};
export const engineProfile = t => PROFILES[t] || PROFILES.compact;

export function engineFrequency(type, speedRatio, throttle) {
  const p = engineProfile(type), r = Math.max(0, Math.min(1.2, speedRatio));
  if (type === 'plane') return p.base + r * p.range * 2.4;
  if (type === 'jet') return p.base + (Math.max(0, throttle) * .7 + r * .3) * p.range * 2;   // the turbines follow the lever
  if (type === 'heli') return p.base + Math.max(0, throttle) * p.range + r * p.range * .5;
  if (type === 'interceptor') return p.base;
  const g = Math.min(p.gears - 1, Math.floor(r * p.gears)), fr = r * p.gears - g;
  return p.base + fr * p.range + g * p.range * .11 + Math.max(0, throttle) * 9;
}

export function createSfx() {
  let ctx = null, master = null, bus = null, echo = null, noiseBuf = null;
  let own = null, squeal = null, rain = null, wind = null, rotor = null, blaze = null, warp = null;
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
    // (v25.2) a tunnel's echo: everything but the radio, twice over, dying away, duller each time; shut until you are in one
    echo = ctx.createGain(); echo.gain.value = 0; bus.connect(echo);
    for (const [time, back] of [[.071, .5], [.113, .42]]) {
      const d = ctx.createDelay(.5), f = ctx.createBiquadFilter(), g = ctx.createGain();
      d.delayTime.value = time; f.type = 'lowpass'; f.frequency.value = 1500; g.gain.value = back;
      echo.connect(d); d.connect(f); f.connect(g); g.connect(d); f.connect(master);
    }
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
    blaze = loop('bandpass', 700, .6); blaze.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (blaze.pan) { blaze.g.connect(blaze.pan); blaze.pan.connect(bus); } else blaze.g.connect(bus);
    rotor = loop('lowpass', 520, .7); rotor.am = ctx.createGain(); rotor.am.gain.value = .55; rotor.g.connect(rotor.am);
    rotor.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (rotor.pan) { rotor.am.connect(rotor.pan); rotor.pan.connect(bus); } else rotor.am.connect(bus);
    rotor.lfo = ctx.createOscillator(); rotor.lfo.type = 'square'; rotor.lfo.frequency.value = 17; rotor.depth = ctx.createGain(); rotor.depth.gain.value = .45; rotor.lfo.connect(rotor.depth); rotor.depth.connect(rotor.am.gain); rotor.lfo.start();
    warp = makeWarp();
    return true;
  }
  // (v20.2) The Meridian Interceptor's warp drive: a low hum of detuned tones a fifth apart pulsing
  // in a throb that quickens with speed, a whine that climbs through a sweeping resonant filter with
  // a shimmer of high noise over it, and a sub under everything. One voice, for yours or the nearest.
  function makeWarp() {
    const out = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    out.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 6500; out.connect(lp); if (pan) { lp.connect(pan); pan.connect(bus); } else lp.connect(bus);
    const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const hum = ctx.createGain(); hum.gain.value = .5; hum.connect(out);
    const throb = osc('sine', 2), depth = ctx.createGain(); depth.gain.value = .32; throb.connect(depth); depth.connect(hum.gain);
    const tones = [['sine', 1, .55], ['sine', 1.498, .32], ['triangle', 2.003, .2], ['sine', .5, .45]].map(([t, m, g]) => { const o = osc(t, 50 * m), gg = ctx.createGain(); gg.gain.value = g; o.connect(gg); gg.connect(hum); return { o, m }; });
    const wh = osc('sawtooth', 700), bp = ctx.createBiquadFilter(), whg = ctx.createGain(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.value = 700; whg.gain.value = .1; wh.connect(bp); bp.connect(whg); whg.connect(out);
    const vib = osc('sine', 5.5), vd = ctx.createGain(); vd.gain.value = 8; vib.connect(vd); vd.connect(wh.frequency);
    const sweep = osc('sine', .27), sd = ctx.createGain(); sd.gain.value = 260; sweep.connect(sd); sd.connect(bp.frequency);
    const ns = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), sh = ctx.createGain(); ns.buffer = noiseBuf; ns.loop = true; hp.type = 'bandpass'; hp.frequency.value = 6200; hp.Q.value = 2.2; sh.gain.value = 0; ns.connect(hp); hp.connect(sh); sh.connect(out); ns.start();
    const shd = ctx.createGain(); shd.gain.value = .012; throb.connect(shd); shd.connect(sh.gain);
    return { out, pan, throb, tones, wh, bp, vd, sh };
  }
  function setWarp(level, ratio, thr, panV) {
    if (!warp) return; const t = ctx.currentTime, r = Math.max(0, Math.min(1.1, ratio)), f0 = 46 + 70 * r + 16 * thr, f1 = 620 + 2900 * r + 320 * thr;
    for (const T of warp.tones) T.o.frequency.setTargetAtTime(f0 * T.m, t, .12);
    warp.throb.frequency.setTargetAtTime(1.6 + 12 * r + 3 * thr, t, .2);
    warp.wh.frequency.setTargetAtTime(f1, t, .15); warp.bp.frequency.setTargetAtTime(f1 * 1.04, t, .15); warp.vd.gain.setTargetAtTime(f1 * .012, t, .2);
    warp.sh.gain.setTargetAtTime(.008 + .03 * r, t, .2);
    warp.out.gain.setTargetAtTime(level, t, .12);
    if (warp.pan) warp.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, panV)), t, .1);
  }
  let warpOwn = 0, warpFar = null;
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
      warpOwn = on && type === 'interceptor';
      if (warpOwn) setWarp(.05 + .03 * Math.max(0, throttle), ratio, Math.max(0, throttle), 0);
      else if (warpFar) setWarp(warpFar.level, warpFar.ratio, .5, warpFar.pan); else setWarp(0, 0, 0, 0);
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
    // another Interceptor near you (level 0 = none)
    warpNear(level, ratio, panV) { warpFar = level > .001 ? { level, ratio, pan: panV } : null; },
    // the drive spooling up as you climb in; and the field's whoom going through the sound barrier
    warpUp() { if (!ctx) return; const t = ctx.currentTime;
      for (const [f0, f1, g] of [[70, 1900, .05], [140, 3800, .025]]) { const o = ctx.createOscillator(), a = ctx.createGain(), lfo = ctx.createOscillator(), ld = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 1.3);
        a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(g, t + .25); a.gain.exponentialRampToValueAtTime(.0001, t + 1.6); lfo.frequency.setValueAtTime(4, t); lfo.frequency.linearRampToValueAtTime(22, t + 1.3); ld.gain.value = g * .6; lfo.connect(ld); ld.connect(a.gain);
        o.connect(a); a.connect(bus); o.start(t); lfo.start(t); o.stop(t + 1.7); lfo.stop(t + 1.7); } },
    warpBoom() { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(1600, t); o.frequency.exponentialRampToValueAtTime(48, t + .9);
      a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(.16, t + .04); a.gain.exponentialRampToValueAtTime(.0001, t + 1.1); o.connect(a); a.connect(bus); o.start(t); o.stop(t + 1.2); noise(.5, .18, 700); },
    squeal(amount) { if (!ctx) return; const t = ctx.currentTime; squeal.g.gain.setTargetAtTime(Math.min(.09, amount * .09), t, .05); squeal.bp.frequency.setTargetAtTime(1500 + amount * 900, t, .1); },
    honk(vol = 1, panV = 0) { tone(392, .32, 'square', .05 * vol, 0, panV); tone(466, .32, 'square', .045 * vol, 0, panV); },
    crash(p, vol = 1) { if (!ctx) return; noise(.45, Math.min(.4, Math.max(.08, p / 320)) * vol, 900); tone(70, .25, 'sine', Math.min(.25, Math.max(.05, p / 600)) * vol); },
    thud(p) { if (!ctx) return; noise(.22, Math.min(.22, Math.max(.06, p / 500)), 400); tone(52, .22, 'sine', Math.min(.2, Math.max(.06, p / 700))); },
    chime(good) { const b = good ? 660 : 330; tone(b, .14, 'triangle', .07); tone(b * 1.25, .14, 'triangle', .07, .12); if (good) tone(b * 1.5, .22, 'triangle', .07, .24); },
    walkie() { if (!ctx) return; noise(.12, .05, 3200); tone(1480, .06, 'square', .035, .1); tone(1180, .05, 'square', .03, .17); noise(.25, .02, 2600); },
    surge() { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(880, t + 2.2); a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(.07, t + .6); a.gain.exponentialRampToValueAtTime(.0001, t + 3.2); o.connect(a); a.connect(bus); o.start(t); o.stop(t + 3.3); tone(60, 1.6, 'sine', .12); noise(1.4, .05, 1800); },
    blip() { tone(740, .03, 'square', .018); },
    beep(high) { tone(high ? 1320 : 660, high ? .5 : .18, 'square', .05); },
    whoosh() { if (!ctx) return; noise(.9, .12, 2400); },
    checkpoint() { tone(880, .1, 'triangle', .08); tone(1175, .16, 'triangle', .08, .09); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .08, i * .11)); },
    // street furniture
    clang(vol = 1, panV = 0) { if (!ctx) return; [311, 487, 733, 1129].forEach((f, i) => tone(f * (.97 + Math.random() * .06), .9 - i * .15, 'triangle', .05 * vol / (1 + i * .5), 0, panV)); noise(.12, .1 * vol, 3000); },
    smash(vol = 1) { if (!ctx) return; noise(.5, .22 * vol, 9000); for (let i = 0; i < 6; i++) tone(2400 + Math.random() * 3600, .08 + Math.random() * .2, 'sine', .025 * vol, i * .035); },
    knock(vol = 1, pitch = 1, panV = 0) { if (!ctx) return; tone(170 * pitch, .12, 'triangle', .08 * vol, 0, panV); noise(.09, .08 * vol, 1400 * pitch); },
    spray(vol = 1) { if (!ctx) return; noise(1.6, .05 * vol, 5200); },
    echo(amount) { if (ctx) echo.gain.setTargetAtTime(Math.max(0, Math.min(1, amount)) * .55, ctx.currentTime, .12); },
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
    // (v25.15) a car going up: a crack, a deep thump and a long rumble. vol by distance; far 0..1 takes the top off it
    explosion(vol = 1, far = 0, panV = 0) {
      if (!ctx || vol < .01) return; const t = ctx.currentTime, s2 = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g2 = ctx.createGain(), k = Math.min(1, vol);
      f.type = 'lowpass'; f.frequency.setValueAtTime(5200 * (1 - far * .9), t); f.frequency.exponentialRampToValueAtTime(420 - far * 250, t + .35); f.frequency.exponentialRampToValueAtTime(70, t + 2.6);
      g2.gain.setValueAtTime(.0001, t); g2.gain.exponentialRampToValueAtTime(.95 * k, t + .012 + far * .08); g2.gain.exponentialRampToValueAtTime(.3 * k, t + .4); g2.gain.exponentialRampToValueAtTime(.0001, t + 3.1);
      s2.buffer = noiseBuf; s2.loop = true; s2.connect(f); f.connect(g2);
      if (panV && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = panV * .6; g2.connect(p); p.connect(bus); } else g2.connect(bus);
      s2.start(t, Math.random()); s2.stop(t + 3.3); tone(62, .55, 'sine', .6 * k); tone(34, 1.5, 'sine', .42 * k, .03);
      if (far < .3) for (let i = 0; i < 6; i++) tone(500 + Math.random() * 1500, .12 + Math.random() * .25, 'triangle', .02 * k, .5 + Math.random() * 1.6);   // bits coming down
    },
    // the nearest fire: level 0..1
    fire(level, panV = 0) {
      if (!ctx) return; const t = ctx.currentTime;
      blaze.g.gain.setTargetAtTime(Math.min(.3, level * .3) * (.75 + .5 * Math.random()), t, .06); blaze.f.frequency.setTargetAtTime(520 + Math.random() * 500, t, .08);
      if (blaze.pan) blaze.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, panV)), t, .15);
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
