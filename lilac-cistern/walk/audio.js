/*
 * LILAC CISTERN · CHLORINE WARD — procedural sound effects for the free-walk prototype.
 *
 * All SFX are synthesised except the CC0 wade/splash recordings, and the ONLY music is the
 * user-supplied pause-menu track (pause_theme.flac, looped through WebAudio at a very low
 * level, only while the pause menu is open; it still obeys the master mute).
 * short filtered-noise / damped-sine one-shots and two very quiet filtered-noise room
 * beds (air + water). Footsteps are the centre of the design: layered heel / ceramic tap /
 * body thump / wet scrape for four surfaces, alternate-foot stereo panning, stride driven
 * by real distance travelled, with routeing into a zone-dependent echo + convolution tail.
 *
 * Signal graph (all inside WebAudio):
 *   one-shot voice -> stereo pan -> dry bus -------------------------------\
 *                                 -> echo send -> delay -> lowpass -> wet -> compressor -> out
 *                                                   \-> feedback -------^
 *                                 -> reverb send -> synthetic tile IR -> wet /
 *   ambience beds (air + water) -> dry bus / tiny reverb send
 */

const PROFILES = {
  hall: {
    key: 'hall', label: '高顶池厅 · HALL',
    delay: 0.233, feedback: 0.36, lowpass: 3300, echoWet: 0.42, verbWet: 0.52,
    air: 1.0, water: 1.0, eventMin: 5.2, eventMax: 10.5,
  },
  outer: {
    key: 'outer', label: '外廊 · AISLE',
    delay: 0.164, feedback: 0.33, lowpass: 2950, echoWet: 0.35, verbWet: 0.38,
    air: 0.90, water: 0.82, eventMin: 6.0, eventMax: 11.5,
  },
  tunnel: {
    key: 'tunnel', label: '暗门甬道 · TUNNEL',
    delay: 0.089, feedback: 0.54, lowpass: 2300, echoWet: 0.40, verbWet: 0.22,
    air: 0.52, water: 0.24, eventMin: 7.5, eventMax: 14.0,
  },
  gallery: {
    key: 'gallery', label: '漫水支廊 · GALLERY',
    delay: 0.117, feedback: 0.33, lowpass: 2600, echoWet: 0.38, verbWet: 0.36,
    air: 0.82, water: 1.45, eventMin: 4.0, eventMax: 8.5,
  },
};

const SURFACES = ['tile', 'mosaic', 'wade', 'tunnel'];

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function profileForZone(zone) {
  const z = String(zone || '');
  if (z.includes('FLOODED GALLERY')) return 'gallery';
  if (z.includes('NORTH PORTAL') || z.includes('SOUTH PORTAL')) return 'tunnel';
  if (z.includes('OUTER AISLE')) return 'outer';
  return 'hall';
}

function makeWhiteBuffer(ctx, seconds = 2.0, seed = 7) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds);
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), r = mulberry32(seed);
  for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
  return b;
}

function makeColoredLoop(ctx, seconds, seed, brown = true) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds);
  const b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), r = mulberry32(seed + ch * 977);
    let lp = 0, slow = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      lp += (w - lp) * (brown ? 0.028 : 0.19);
      slow += (lp - slow) * 0.0015;
      d[i] = (lp - slow) * (brown ? 3.4 : 1.1);
    }
  }
  return b;
}

/** Stereo synthetic tile-hall impulse: diffuse noise decay + sparse early reflections. */
function makeTileIR(ctx, seconds = 2.7, seed = 431) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch), r = mulberry32(seed + ch * 137);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = r() * 2 - 1;
      lp += (w - lp) * 0.34;                       // darker, glass-tile-like tail
      const env = Math.exp(-t * 2.30) * (1 - Math.exp(-t * 70));
      d[i] = (w * 0.22 + lp * 0.78) * env;
    }
    // early flutter taps from tiled walls / low vaults
    const taps = [[0.014, 0.48], [0.031, 0.35], [0.057, 0.28], [0.093, 0.21],
      [0.132, 0.15], [0.197, 0.10], [0.287, 0.065]];
    for (const [tt, gg] of taps) {
      const idx = Math.floor((tt + (ch ? 0.003 : 0)) * sr);
      if (idx < n) d[idx] += gg * (0.7 + 0.3 * r()) * (r() > 0.5 ? 1 : -1);
    }
    // gentle end fade to avoid an impulse at loop/truncation
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  }
  return buf;
}

export function createAudioEngine() {
  let ctx = null;
  let unlocked = false;
  let muted = false;
  let playing = false;
  let activeProfile = 'hall';
  let lastSurface = 'tile';
  let stepAcc = 0, stepIndex = 0, idle = 0;
  let lastBumpAt = -10;
  let nextEventAt = 0;
  let nodes = null;
  let graphTimer = null, pendingCue = null;
  let noiseBuf = null;
  const WADE_SAMPLE_NAMES = Array.from({ length: 12 }, (_, i) => 'wade_' + String(i + 1).padStart(2, '0'));
  const SAMPLE_BASE = new URL('./assets/audio/', import.meta.url);
  const sampleState = {
    preloadWanted: false, loading: false, ready: false, error: null,
    wade: [], splash: null, lastWade: -1, wadePlays: 0, splashPlays: 0, lastPlayed: null,
  };
  const PAUSE_MUSIC_LEVEL = 0.035;
  const PAUSE_MUSIC_FILE = 'pause_theme.flac';
  const pauseMusic = { buffer: null, loading: false, ready: false, error: null, wanted: false, preloadWanted: false, voice: null, plays: 0 };
  const stats = {
    steps: 0, bumps: 0, splashes: 0, ui: 0, shutters: 0, drips: 0, knocks: 0,
    bySurface: { tile: 0, mosaic: 0, wade: 0, tunnel: 0 },
    lastStep: null, lastBump: null, lastSplash: null, lastEvent: null,
  };

  const R = (a, b) => a + Math.random() * (b - a);
  const now = () => (ctx ? ctx.currentTime : 0);

  function profile() { return PROFILES[activeProfile]; }

  // The wade steps + entry splash are real CC0 recordings (ryansitz, Freesound 342932,
  // sliced by scripts/walk_audio_slice.mjs into 12 wade one-shots + 1 longer splash).
  // They are loaded only when the walk page calls preloadWade(), so the photo tour
  // does not download audio. If loading has not finished yet, the old synthetic water
  // timbre remains as a graceful fallback; the dry-surface synth is untouched.
  function loadWadeSamples() {
    if (!ctx || sampleState.ready || sampleState.loading) return;
    sampleState.loading = true; sampleState.error = null;
    const names = WADE_SAMPLE_NAMES.concat('splash_entry');
    Promise.all(names.map(async (name) => {
      const res = await fetch(new URL(name + '.wav', SAMPLE_BASE));
      if (!res.ok) throw new Error(name + ' HTTP ' + res.status);
      const ab = await res.arrayBuffer();
      return await ctx.decodeAudioData(ab);
    })).then((bufs) => {
      sampleState.wade = bufs.slice(0, WADE_SAMPLE_NAMES.length);
      sampleState.splash = bufs[WADE_SAMPLE_NAMES.length] || null;
      sampleState.ready = sampleState.wade.length === WADE_SAMPLE_NAMES.length && !!sampleState.splash;
      sampleState.loading = false;
    }).catch((err) => {
      sampleState.loading = false;
      sampleState.error = String((err && err.message) || err);
    });
  }

  function preloadWade() {
    sampleState.preloadWanted = true;
    loadWadeSamples();
  }

  function loadPauseMusic() {
    if (!ctx || pauseMusic.ready || pauseMusic.loading) return false;
    pauseMusic.loading = true; pauseMusic.error = null;
    fetch(new URL(PAUSE_MUSIC_FILE, SAMPLE_BASE))
      .then((res) => { if (!res.ok) throw new Error(PAUSE_MUSIC_FILE + ' HTTP ' + res.status); return res.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => {
        pauseMusic.buffer = buf; pauseMusic.loading = false; pauseMusic.ready = true;
        if (pauseMusic.wanted) startPauseVoice();
      })
      .catch((err) => { pauseMusic.loading = false; pauseMusic.error = String((err && err.message) || err); });
    return true;
  }
  function preloadPauseMusic() {
    pauseMusic.preloadWanted = true;
    if (ctx) loadPauseMusic();
    return pauseMusic.ready;
  }
  function startPauseVoice() {
    if (!ctx || !nodes || !pauseMusic.buffer || !pauseMusic.wanted) return false;
    if (pauseMusic.voice) return true;
    const src = ctx.createBufferSource(); src.buffer = pauseMusic.buffer; src.loop = true;
    const gain = ctx.createGain(); const t = ctx.currentTime;
    try { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(PAUSE_MUSIC_LEVEL, t + 2.4); }
    catch (err) { gain.gain.value = PAUSE_MUSIC_LEVEL; }
    src.connect(gain); gain.connect(nodes.master);
    const voice = { src, gain };
    pauseMusic.voice = voice; pauseMusic.plays++;
    src.onended = () => { if (pauseMusic.voice === voice) pauseMusic.voice = null; };
    try { src.start(t); } catch (err) { pauseMusic.voice = null; try { src.disconnect(); gain.disconnect(); } catch (err2) { /* */ } return false; }
    return true;
  }
  function setPauseMusic(on) {
    const want = !!on; pauseMusic.wanted = want;
    if (!ctx || !nodes) return false;
    if (want) {
      if (pauseMusic.voice) {
        const t = ctx.currentTime;
        try { pauseMusic.voice.gain.gain.cancelScheduledValues(t); pauseMusic.voice.gain.gain.setTargetAtTime(PAUSE_MUSIC_LEVEL, t, 0.55); } catch (err) { /* */ }
      } else if (pauseMusic.buffer) startPauseVoice();
      else loadPauseMusic();
    } else if (pauseMusic.voice) {
      const v = pauseMusic.voice, t = ctx.currentTime;
      try { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, 0.42); } catch (err) { /* */ }
      setTimeout(() => {
        if (pauseMusic.voice === v && !pauseMusic.wanted) {
          try { v.src.stop(); } catch (err) { /* */ }
          try { v.src.disconnect(); v.gain.disconnect(); } catch (err) { /* */ }
          pauseMusic.voice = null;
        }
      }, 2400);
    }
    return !!(pauseMusic.voice && pauseMusic.wanted);
  }

  function playWadeSample(intensity, pan) {
    if (!ctx || !nodes || !sampleState.ready || !sampleState.wade.length) return false;
    const len = sampleState.wade.length;
    let idx = Math.floor(Math.random() * len);
    if (len > 1 && idx === sampleState.lastWade) idx = (idx + 1 + Math.floor(Math.random() * (len - 1))) % len;
    sampleState.lastWade = idx;
    const buf = sampleState.wade[idx];
    const src = ctx.createBufferSource(); src.buffer = buf;
    const rate = R(0.94, 1.06); src.playbackRate.value = rate;
    const g = ctx.createGain();
    const gain = clamp(0.60 + 0.14 * intensity, 0.55, 0.90) * R(0.88, 1.08);
    g.gain.value = gain;
    src.connect(g); g.connect(makeVoice(pan));
    src.start(ctx.currentTime + 0.004);
    sampleState.wadePlays++;
    sampleState.lastPlayed = { kind: 'wade', index: idx + 1, rate: +rate.toFixed(3), gain: +gain.toFixed(3), duration: +buf.duration.toFixed(3) };
    return true;
  }

  function buildGraph() {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -17; comp.knee.value = 14; comp.ratio.value = 3.0;
    comp.attack.value = 0.004; comp.release.value = 0.26;
    comp.connect(ctx.destination);
    const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
    comp.connect(analyser);
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.90;
    master.connect(comp);
    const dry = ctx.createGain(); dry.gain.value = 0.90; dry.connect(master);

    // Discrete echo / flutter loop + shared synthetic tile-hall convolution.
    const echoSend = ctx.createGain(); echoSend.gain.value = 0.62;
    const delay = ctx.createDelay(1.2); delay.delayTime.value = profile().delay;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.35;
    lp.frequency.value = profile().lowpass;
    const fb = ctx.createGain(); fb.gain.value = profile().feedback;
    const echoWet = ctx.createGain(); echoWet.gain.value = profile().echoWet;
    echoSend.connect(delay); delay.connect(lp); lp.connect(echoWet); echoWet.connect(master);
    lp.connect(fb); fb.connect(delay);

    const verbSend = ctx.createGain(); verbSend.gain.value = 0.46;
    const convolver = ctx.createConvolver(); convolver.buffer = makeTileIR(ctx);
    const verbWet = ctx.createGain(); verbWet.gain.value = profile().verbWet;
    verbSend.connect(convolver); convolver.connect(verbWet); verbWet.connect(master);

    // Very quiet non-musical room/water beds (filtered looped noise only).
    const airSrc = ctx.createBufferSource(); airSrc.buffer = makeColoredLoop(ctx, 6.5, 812, true); airSrc.loop = true;
    const airLP = ctx.createBiquadFilter(); airLP.type = 'lowpass'; airLP.frequency.value = 310; airLP.Q.value = 0.45;
    const airGain = ctx.createGain(); airGain.gain.value = 0;
    airSrc.connect(airLP); airLP.connect(airGain); airGain.connect(master);
    const airVerb = ctx.createGain(); airVerb.gain.value = 0.10; airGain.connect(airVerb); airVerb.connect(verbSend);
    airSrc.start();

    const waterSrc = ctx.createBufferSource(); waterSrc.buffer = makeColoredLoop(ctx, 7.3, 978, false); waterSrc.loop = true;
    const waterBP = ctx.createBiquadFilter(); waterBP.type = 'bandpass'; waterBP.frequency.value = 760; waterBP.Q.value = 0.52;
    const waterGain = ctx.createGain(); waterGain.gain.value = 0;
    waterSrc.connect(waterBP); waterBP.connect(waterGain); waterGain.connect(master);
    const waterVerb = ctx.createGain(); waterVerb.gain.value = 0.08; waterGain.connect(waterVerb); waterVerb.connect(verbSend);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.085;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.0045;
    lfo.connect(lfoDepth); lfoDepth.connect(waterGain.gain); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.147;
    const lfo2Depth = ctx.createGain(); lfo2Depth.gain.value = 0.003;
    lfo2.connect(lfo2Depth); lfo2Depth.connect(waterBP.frequency); lfo2.start();

    noiseBuf = makeWhiteBuffer(ctx, 2.0);
    nodes = { master, dry, echoSend, delay, lp, fb, echoWet, verbSend, convolver, verbWet, analyser,
      airGain, airLP, waterGain, waterBP };
  }

  function applyProfile() {
    if (!ctx || !nodes) return;
    const p = profile(), t = ctx.currentTime;
    const smooth = (param, value, tc) => { try { param.setTargetAtTime(value, t, tc); } catch (e) { param.value = value; } };
    smooth(nodes.delay.delayTime, p.delay, 0.06);
    smooth(nodes.fb.gain, p.feedback, 0.08);
    smooth(nodes.lp.frequency, p.lowpass, 0.08);
    smooth(nodes.echoWet.gain, p.echoWet, 0.08);
    smooth(nodes.verbWet.gain, p.verbWet, 0.08);
    applyAmbience();
  }

  function applyAmbience() {
    if (!ctx || !nodes) return;
    const p = profile(), on = playing ? 1 : 0, t = ctx.currentTime;
    try {
      nodes.airGain.gain.setTargetAtTime(0.018 * p.air * on, t, 0.24);
      nodes.waterGain.gain.setTargetAtTime(0.024 * p.water * on, t, 0.24);
      nodes.airLP.frequency.setTargetAtTime(240 + 90 * p.air, t, 0.3);
      nodes.waterBP.frequency.setTargetAtTime(640 + 110 * p.water, t, 0.3);
    } catch (e) { /* */ }
  }

  // Build the context + convolver/noise graph BEFORE the first user gesture, while the
  // page is loading. Creating an AudioContext is allowed before a gesture (it simply
  // stays 'suspended' until unlock() calls resume()); doing the heavy graph construction
  // here removes the two main-thread hitches that used to land during the first turn:
  // AudioContext construction on pointerdown (~50 ms) and the deferred buildGraph()
  // 900 ms later (~100 ms).
  function prewarm() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try { ctx = new AC({ latencyHint: 'interactive' }); }
      catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; return false; } }
    }
    if (!nodes && !graphTimer) {
      try { buildGraph(); applyProfile(); applyAmbience(); if (pauseMusic.wanted) startPauseVoice(); }
      catch (e) { nodes = null; return false; }
    }
    if (pauseMusic.preloadWanted) loadPauseMusic();
    if (pauseMusic.wanted) startPauseVoice();
    return !!nodes;
  }

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try { ctx = new AC({ latencyHint: 'interactive' }); }
      catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; return false; } }
    }
    if (ctx.state === 'suspended') {
      try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ }
    }
    unlocked = true;
    if (sampleState.preloadWanted) loadWadeSamples();
    if (pauseMusic.preloadWanted) loadPauseMusic();
    if (pauseMusic.wanted) startPauseVoice();
    if (!nodes) {
      // Building a Convolver + noise loops is a few tens of ms; defer it off the input
      // handler so the first click/key (and the 360° crossfade) never stalls behind it.
      if (!graphTimer) graphTimer = setTimeout(() => {
        graphTimer = null;
        if (!ctx || nodes) return;
        try { buildGraph(); applyProfile(); applyAmbience(); if (pauseMusic.wanted) startPauseVoice(); }
        catch (e) { nodes = null; return; }
        if (pendingCue) { const q = pendingCue; pendingCue = null; ui(q); }
      }, 900);
    } else {
      applyProfile();
    }
    return true;
  }

  function makeVoice(pan) {
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (out.pan) out.pan.value = clamp(pan || 0, -1, 1);
    out.connect(nodes.dry); out.connect(nodes.echoSend); out.connect(nodes.verbSend);
    return out;
  }

  function noiseHit(dest, o) {
    const t = o.t, dur = Math.max(0.012, o.dur || 0.06), attack = Math.min(dur * 0.5, o.attack || 0.003);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const flt = ctx.createBiquadFilter(); flt.type = o.type || 'bandpass';
    flt.frequency.setValueAtTime(o.freq || 1800, t);
    if (o.freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(30, o.freqEnd), t + dur);
    flt.Q.value = o.q === undefined ? 1.0 : o.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, o.gain || 0.1), t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, (o.gain || 0.1) * 0.035), t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.018);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.06);
    return g;
  }

  function sineHit(dest, o) {
    const t = o.t, dur = Math.max(0.02, o.dur || 0.1);
    const os = ctx.createOscillator(); os.type = o.type || 'sine';
    os.frequency.setValueAtTime(o.f0 || 120, t);
    if (o.f1) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur * (o.glide || 0.8));
    const g = ctx.createGain();
    const attack = Math.min(dur * 0.4, o.attack || 0.004);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, o.gain || 0.1), t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, (o.gain || 0.1) * 0.025), t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    os.connect(g); g.connect(dest);
    os.start(t); os.stop(t + dur + 0.05);
    return g;
  }

  /*
   * User-approved timbre note: normal walking used to be a busy, bright "ceramic"
   * composite while bumping into a wall produced a much more natural low thud.
   * Every footstep now uses that wall-bump voice as its shared base:
   *   300 Hz band-pass sole thud  +  1250 Hz short contact  +  88->54 Hz damped body.
   * Surface variants only make small EQ / decay / wet-texture adjustments around it.
   * No high-pitched chirps, scrapes or pitched whines.
   */
  function footCore(dest, t, A, o = {}) {
    noiseHit(dest, { t, dur: 0.075, gain: A(0.28), type: 'bandpass', freq: o.low || 300, q: 0.8 });
    noiseHit(dest, { t, dur: 0.021, gain: A(o.clickGain === undefined ? 0.12 : o.clickGain), type: 'bandpass', freq: o.click || 1250, q: 1.2 });
    sineHit(dest, { t, f0: o.f0 || 88, f1: o.f1 || 54, dur: o.sineDur || 0.16, gain: A(0.25) });
  }

  function stepSound(surface, intensity, pan) {
    const t = ctx.currentTime + 0.006;
    const out = makeVoice(pan);
    const level = (0.88 + 0.18 * intensity) * (0.88 + Math.random() * 0.24);
    const A = (x) => x * level;
    const fr = (x) => x * (0.95 + Math.random() * 0.10);
    if (surface === 'wade') {
      // Primary: a recorded CC0 one-shot cut from ryansitz's "Wading in Shallow Water".
      // The old all-synth water-v3 voice is now ONLY a short preload fallback.
      if (!playWadeSample(intensity, pan)) {
        footCore(out, t, (x) => A(x) * 0.18, { low: 250, click: 900, clickGain: 0.055, f0: 76, f1: 48, sineDur: 0.13 });
        noiseHit(out, { t: t + 0.004, dur: 0.24, gain: A(0.125), type: 'bandpass', freq: fr(620), freqEnd: fr(360), q: 0.55, attack: 0.022 });
        noiseHit(out, { t: t + 0.010, dur: 0.17, gain: A(0.21), type: 'bandpass', freq: fr(1550), freqEnd: fr(760), q: 0.72, attack: 0.010 });
        noiseHit(out, { t: t + 0.018, dur: 0.11, gain: A(0.085), type: 'highpass', freq: fr(2800), q: 0.6, attack: 0.008 });
        if (Math.random() < 0.62) noiseHit(out, { t: t + R(0.055, 0.095), dur: 0.065, gain: A(0.065), type: 'bandpass', freq: fr(2200), q: 0.9, attack: 0.008 });
        const nB = 1 + (Math.random() < 0.45 ? 1 : 0);
        for (let i = 0; i < nB; i++) {
          const f = fr(R(600, 1050));
          sineHit(out, { t: t + R(0.035, 0.14), f0: f, f1: f * R(1.25, 1.7), dur: R(0.025, 0.055), gain: A(R(0.012, 0.024)) });
        }
      }
    } else if (surface === 'mosaic') {
      footCore(out, t, A, { low: 330, click: 1330, clickGain: 0.10, f0: 96, f1: 58, sineDur: 0.145 });
      noiseHit(out, { t: t + 0.004, dur: 0.06, gain: A(0.035), type: 'bandpass', freq: fr(1100), q: 0.8, attack: 0.01 });
    } else if (surface === 'tunnel') {
      footCore(out, t, A, { low: 270, click: 1120, clickGain: 0.10, f0: 84, f1: 50, sineDur: 0.175 });
      noiseHit(out, { t, dur: 0.085, gain: A(0.035), type: 'bandpass', freq: fr(430), q: 1.8 });
    } else {
      footCore(out, t, A);
    }
    stats.steps++;
    if (stats.bySurface[surface] !== undefined) stats.bySurface[surface]++;
    stats.lastStep = { surface, intensity: +intensity.toFixed(2), pan: +pan.toFixed(2),
      foot: pan < 0 ? 'L' : 'R', at: +t.toFixed(3), profile: activeProfile };
  }

  function motion(distance, dt, speed, surface) {
    if (!ctx || !unlocked || !nodes) return;
    lastSurface = surface || lastSurface;
    if (distance > 0.0005 && speed > 0.2) {
      idle = 0;
      stepAcc += distance;
      const stride = speed > 2.5 ? 1.06 : 0.74;
      if (stepAcc >= stride) {
        stepAcc = stepAcc % stride;
        if (stepAcc > stride * 0.8) stepAcc = 0;
        stepIndex++;
        const pan = (stepIndex % 2 ? 0.22 : -0.22) + (Math.random() - 0.5) * 0.055;
        if (!muted) stepSound(lastSurface, speed > 2.5 ? 0.94 : 0.62, pan);
      }
    } else {
      idle += dt || 0.016;
      if (idle > 0.24) stepAcc = Math.min(stepAcc, 0.2);
    }
  }

  function bump(strength) {
    if (!ctx || !unlocked || !nodes || muted) return false;
    const t = ctx.currentTime;
    if (t - lastBumpAt < 0.42) return false;
    lastBumpAt = t;
    const out = makeVoice(0);
    const a = clamp(strength || 0.7, 0.35, 1.2);
    footCore(out, t, (x) => x * a);
    stats.bumps++; stats.lastBump = { strength: +a.toFixed(2), at: +t.toFixed(3) };
    return true;
  }

  // Explicit water-entry splash (also usable for a future diving pass). A rounded,
  // broad splash rather than the tile thud: low-mid surge + wet noise sweep + spray
  // tail + small droplet/bubble blips. Fired once when crossing from dry to water.
  function splash(strength = 1, pan = 0) {
    if (!ctx || !unlocked || !nodes || muted) return false;
    const t = ctx.currentTime + 0.004;
    const a = clamp(strength || 1, 0.3, 1.5);
    if (sampleState.ready && sampleState.splash) {
      const src = ctx.createBufferSource(); src.buffer = sampleState.splash;
      const rate = R(0.97, 1.03); src.playbackRate.value = rate;
      const g = ctx.createGain();
      const gain = clamp(0.58 + 0.30 * a, 0.55, 1.0) * R(0.93, 1.05);
      g.gain.value = gain;
      src.connect(g); g.connect(makeVoice(clamp(pan, -0.65, 0.65)));
      src.start(ctx.currentTime + 0.003);
      sampleState.splashPlays++;
      sampleState.lastPlayed = { kind: 'splash', rate: +rate.toFixed(3), gain: +gain.toFixed(3), duration: +sampleState.splash.duration.toFixed(3) };
      stats.splashes++;
      stats.lastSplash = { strength: +a.toFixed(2), pan: +pan.toFixed(2), at: +t.toFixed(3), sampled: true };
      return true;
    }
    const out = makeVoice(clamp(pan, -0.65, 0.65));
    noiseHit(out, { t, dur: 0.34, gain: 0.20 * a, type: 'bandpass', freq: R(1050, 1450), freqEnd: R(420, 560), q: 0.55, attack: 0.008 });
    noiseHit(out, { t: t + 0.008, dur: 0.22, gain: 0.105 * a, type: 'highpass', freq: R(1800, 2300), q: 0.6, attack: 0.006 });
    noiseHit(out, { t: t + 0.025, dur: 0.20, gain: 0.055 * a, type: 'bandpass', freq: R(2500, 3200), q: 0.8, attack: 0.015 });
    sineHit(out, { t: t + 0.01, f0: 96, f1: 54, dur: 0.24, gain: 0.075 * a, attack: 0.012 });
    for (let i = 0; i < 3; i++) {
      const f = R(520, 1050);
      sineHit(out, { t: t + R(0.045, 0.22), f0: f, f1: f * R(1.25, 1.7), dur: R(0.025, 0.065), gain: a * R(0.010, 0.022) });
    }
    stats.splashes++;
      stats.lastSplash = { strength: +a.toFixed(2), pan: +pan.toFixed(2), at: +t.toFixed(3), sampled: false };
    return true;
  }

  function ui(kind = 'tick') {
    if (!ctx || !unlocked || muted) return;
    if (!nodes) { pendingCue = kind; return; }
    const t = ctx.currentTime + 0.004;
    const out = makeVoice(0);
    if (kind === 'enter') {
      noiseHit(out, { t, dur: 0.52, gain: 0.19, type: 'lowpass', freq: 460, freqEnd: 190, q: 0.55, attack: 0.10 });
      sineHit(out, { t, f0: 76, f1: 42, dur: 0.42, gain: 0.065, attack: 0.05 });
      noiseHit(out, { t: t + 0.01, dur: 0.04, gain: 0.07, type: 'bandpass', freq: 2300, q: 1.0 });
    } else if (kind === 'switch') {
      // 360° photo-tour camera change: a short airy pan with no musical pitch.
      noiseHit(out, { t, dur: 0.36, gain: 0.13, type: 'bandpass', freq: 620, freqEnd: 310, q: 0.55, attack: 0.07 });
      noiseHit(out, { t, dur: 0.045, gain: 0.035, type: 'bandpass', freq: 2400, q: 1.2 });
      sineHit(out, { t: t + 0.015, f0: 86, f1: 54, dur: 0.19, gain: 0.035, attack: 0.02 });
    } else if (kind === 'pause') {
      sineHit(out, { t, f0: 92, f1: 48, dur: 0.21, gain: 0.075 });
      noiseHit(out, { t, dur: 0.10, gain: 0.055, type: 'lowpass', freq: 380, q: 0.5 });
    } else {
      noiseHit(out, { t, dur: 0.022, gain: 0.06, type: 'bandpass', freq: 1900, q: 1.6 });
      sineHit(out, { t, f0: 520, f1: 420, dur: 0.045, gain: 0.026 });
    }
    stats.ui++; stats.lastEvent = 'ui:' + kind;
  }

  // Digital-camera mechanical shutter: front-curtain crisp click, rear-curtain clack
  // ~55 ms later, and a small body-vibration thump. Fully procedural, no new samples.
  function shutter() {
    if (!ctx || !unlocked || muted || !nodes) return;
    const t = ctx.currentTime + 0.004;
    const out = makeVoice(0.08);
    noiseHit(out, { t, dur: 0.022, gain: 0.22, type: 'bandpass', freq: 3100, q: 1.1, attack: 0.001 });
    sineHit(out, { t, f0: 165, f1: 72, dur: 0.055, gain: 0.11, attack: 0.001 });
    noiseHit(out, { t: t + 0.055, dur: 0.030, gain: 0.14, type: 'bandpass', freq: 2100, q: 0.9 });
    sineHit(out, { t: t + 0.052, f0: 118, f1: 55, dur: 0.085, gain: 0.065 });
    sineHit(out, { t: t + 0.065, f0: 74, f1: 44, dur: 0.11, gain: 0.035 });
    stats.shutters++; stats.lastEvent = 'shutter';
  }

  // M3 first-bloom cues: very quiet procedural tones, all respecting the mute switch.
  function m3Clue() {
    if (!ctx || !unlocked || muted || !nodes) return;
    const t = ctx.currentTime + 0.004;
    const out = makeVoice(0);
    sineHit(out, { t, f0: 680, f1: 830, dur: 0.16, gain: 0.036, attack: 0.018 });
    sineHit(out, { t: t + 0.085, f0: 920, f1: 1080, dur: 0.20, gain: 0.025, attack: 0.022 });
    stats.ui++; stats.lastEvent = 'm3:clue';
  }
  function m3Found() {
    if (!ctx || !unlocked || muted || !nodes) return;
    const t = ctx.currentTime + 0.004;
    const out = makeVoice(0);
    sineHit(out, { t, f0: 523.25, dur: 0.28, gain: 0.036, attack: 0.025 });
    sineHit(out, { t: t + 0.11, f0: 659.25, dur: 0.30, gain: 0.032, attack: 0.025 });
    sineHit(out, { t: t + 0.22, f0: 783.99, dur: 0.42, gain: 0.038, attack: 0.03 });
    noiseHit(out, { t: t + 0.22, dur: 0.18, gain: 0.022, type: 'bandpass', freq: 3400, q: 0.8, attack: 0.05 });
    stats.ui++; stats.lastEvent = 'm3:found';
  }
  function m3Fail() {
    if (!ctx || !unlocked || muted || !nodes) return;
    const t = ctx.currentTime + 0.004;
    const out = makeVoice(0);
    sineHit(out, { t, f0: 196, f1: 147, dur: 0.18, gain: 0.04, attack: 0.012 });
    noiseHit(out, { t, dur: 0.08, gain: 0.025, type: 'lowpass', freq: 420, q: 0.6 });
    stats.ui++; stats.lastEvent = 'm3:fail';
  }

  function scheduleDrip(t) {
    const pan = (Math.random() * 2 - 1) * 0.68;
    const out = makeVoice(pan);
    const base = R(980, 1580);
    sineHit(out, { t, f0: base * 0.60, f1: base * 1.35, dur: R(0.045, 0.075), gain: R(0.060, 0.095), attack: 0.002, glide: 0.5 });
    if (Math.random() < 0.62) sineHit(out, { t: t + R(0.055, 0.085), f0: base * 1.12, f1: base * 0.94, dur: 0.11, gain: 0.018 });
    noiseHit(out, { t, dur: 0.026, gain: 0.022, type: 'bandpass', freq: base * 2.2, q: 2.0 });
    stats.drips++; stats.lastEvent = 'drip';
  }

  function scheduleKnock(t) {
    const pan = (Math.random() * 2 - 1) * 0.55;
    const out = makeVoice(pan);
    sineHit(out, { t, f0: R(66, 88), f1: R(42, 54), dur: R(0.22, 0.34), gain: 0.085, attack: 0.006 });
    noiseHit(out, { t, dur: 0.05, gain: 0.032, type: 'bandpass', freq: 190, q: 1.4 });
    stats.knocks++; stats.lastEvent = 'pipe-knock';
  }

  function update(dt, zone, isPlaying) {
    const pkey = profileForZone(zone);
    if (pkey !== activeProfile) { activeProfile = pkey; applyProfile(); }
    if (isPlaying !== playing) setPlaying(isPlaying);
    if (!ctx || !unlocked || !nodes || !playing || muted) return;
    const t = ctx.currentTime;
    if (nextEventAt === 0) nextEventAt = t + R(2.2, 4.0);
    if (t >= nextEventAt) {
      if (Math.random() < 0.16) scheduleKnock(t + 0.03);
      else scheduleDrip(t + 0.03);
      const p = profile();
      nextEventAt = t + R(p.eventMin, p.eventMax);
    }
  }

  function setPlaying(v) {
    playing = !!v;
    if (ctx) {
      applyAmbience();
      if (playing) nextEventAt = ctx.currentTime + R(2.0, 3.8);
    }
  }

  function resetMotion() { stepAcc = 0; idle = 0; stepIndex = 0; }

  function toggleMuted() {
    muted = !muted;
    if (ctx && nodes) {
      const t = ctx.currentTime;
      try { nodes.master.gain.cancelScheduledValues(t); nodes.master.gain.setTargetAtTime(muted ? 0 : 0.90, t, 0.03); }
      catch (e) { nodes.master.gain.value = muted ? 0 : 0.90; }
    }
    if (playing && !muted && ctx) nextEventAt = ctx.currentTime + R(2.2, 4.0);
    return muted;
  }

  function getState() {
    const p = profile();
    let rms = null;
    if (nodes && nodes.analyser) {
      const meter = new Float32Array(nodes.analyser.fftSize);
      nodes.analyser.getFloatTimeDomainData(meter);
      let sum = 0;
      for (let i = 0; i < meter.length; i++) sum += meter[i] * meter[i];
      rms = Math.sqrt(sum / meter.length);
    }
    return {
      available: !!ctx,
      graphReady: !!nodes,
      unlocked,
      contextState: ctx ? ctx.state : 'uninitialized',
      sampleRate: ctx ? ctx.sampleRate : null,
      muted,
      playing,
      hasBackgroundMusic: !!(pauseMusic.ready || pauseMusic.loading || pauseMusic.preloadWanted),
      hasAudioElement: false,
      pauseMusic: {
        file: PAUSE_MUSIC_FILE, ready: pauseMusic.ready, loading: pauseMusic.loading, error: pauseMusic.error,
        duration: (pauseMusic.ready && pauseMusic.buffer) ? +pauseMusic.buffer.duration.toFixed(2) : null,
        wanted: pauseMusic.wanted, playing: !!pauseMusic.voice, audible: !!(pauseMusic.voice && pauseMusic.wanted && !muted && ctx && ctx.state === 'running'),
        volume: PAUSE_MUSIC_LEVEL, loop: true, fadeInSeconds: 2.4, fadeOutSeconds: 1.2, plays: pauseMusic.plays,
      },
      profile: activeProfile,
      label: p.label,
      surface: lastSurface,
      surfaces: SURFACES.slice(),
      timbre: 'bump-core-v2: 300Hz sole thud + 1250Hz touch + 88->54Hz damped body, lightly varied per surface',
      wadeTimbre: sampleState.ready
        ? 'recorded-CC0: 12 wade one-shots sliced from ryansitz / Freesound 342932 (RMS-normalised mono 48 kHz WAV); entry splash from the same recording'
        : 'water-v3 fallback (samples loading or unavailable): footCore × 0.18 + 620→360 Hz surge + 1550→760 Hz splash band + highpass spray + rising bubble blips',
      samples: {
        source: 'ryansitz — Wading in Shallow Water.wav, Freesound 342932, CC0 1.0',
        preloadWanted: sampleState.preloadWanted, loading: sampleState.loading, ready: sampleState.ready, error: sampleState.error,
        wadeLoaded: sampleState.wade.length, splashLoaded: !!sampleState.splash,
        wadePlays: sampleState.wadePlays, splashPlays: sampleState.splashPlays, lastPlayed: sampleState.lastPlayed,
        files: WADE_SAMPLE_NAMES.map((n) => n + '.wav').concat('splash_entry.wav'),
      },
      echo: {
        delayMs: Math.round(p.delay * 1000), feedback: p.feedback, lowpassHz: p.lowpass,
        echoWet: p.echoWet, verbWet: p.verbWet, reverbSeconds: 2.7,
      },
      profiles: Object.fromEntries(Object.values(PROFILES).map((x) => [x.key, {
        label: x.label, delayMs: Math.round(x.delay * 1000), feedback: x.feedback,
        lowpassHz: x.lowpass, echoWet: x.echoWet, verbWet: x.verbWet,
      }])),
      ambience: nodes ? { airLevel: +nodes.airGain.gain.value.toFixed(4),
        waterLevel: +nodes.waterGain.gain.value.toFixed(4), music: !!(pauseMusic.voice && pauseMusic.wanted) } : null,
      meter: rms === null ? null : { rms: +rms.toFixed(5) },
      stats: { steps: stats.steps, bumps: stats.bumps, splashes: stats.splashes, ui: stats.ui, shutters: stats.shutters, drips: stats.drips,
        knocks: stats.knocks, bySurface: { ...stats.bySurface },
        lastStep: stats.lastStep, lastBump: stats.lastBump, lastSplash: stats.lastSplash, lastEvent: stats.lastEvent },
    };
  }

  return {
    prewarm, unlock, preloadWade, preloadPauseMusic, setPauseMusic, update, motion, bump, splash, ui, shutter, m3Clue, m3Found, m3Fail, setPlaying, resetMotion, toggleMuted,
    getState, profileLabel: () => profile().label, profileKey: () => activeProfile,
    get muted() { return muted; },
  };
}
