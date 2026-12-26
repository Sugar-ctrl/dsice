/*
 * 万魔殿的声场 — 100% Web Audio 合成，不加载任何原作音频。
 * 三首原创循环曲目： Midight Electro Swing / After Hours / Pandæmonium Nocturne
 */
(function () {
  'use strict';

  const TRACKS = [
    { id: 'midnight', name: '酒鬼摇 · MIDNIGHT MIX', sub: 'ELECTRO SWING', bpm: 124, mode: 'swing' },
    { id: 'afterhours', name: '打烊之后', sub: 'SLOW GROOVE', bpm: 92, mode: 'after' },
    { id: 'nocturne', name: '万魔殿夜曲', sub: 'AMBIENT', bpm: 76, mode: 'ambient' },
  ];

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const rand = (a, b) => a + Math.random() * (b - a);

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.noiseBuffer = null;
      this.timer = null;
      this.step = 0;
      this.nextStepTime = 0;
      this.trackIndex = 0;
      this.volume = 0.72;
      this.musicVolume = 1;
      this.sfxVolume = 1;
      this.heat = 0;
      this.musicOn = true;
      this.sfxOn = true;
      this.playing = false;
      this.paused = false;
      this._lastHover = 0;
      this._lastHoverCard = 0;
      this._lastHoverGlass = 0;
      this._lastTick = 0;
      // 4-bar progression in D minor: Dm9 | Bbmaj7 | Gm9 | A7b9-ish
      this.prog = [
        { bass: 38, chord: [62, 65, 69, 72, 76] },
        { bass: 34, chord: [58, 62, 65, 69, 72] },
        { bass: 31, chord: [55, 58, 62, 65, 69] },
        { bass: 33, chord: [57, 61, 64, 67, 72] },
      ];
      // A hooky little motif written for this project (MIDI notes, [step, note, lengthInSteps]).
      this.hook = [
        [[0, 74, 1.5], [2, 69, 1], [4, 72, 1.5], [6, 74, 1], [8, 77, 2], [11, 76, 1], [12, 74, 1.5], [14, 72, 1]],
        [[0, 70, 1.5], [2, 74, 1], [4, 77, 2], [6, 74, 1], [8, 72, 1], [10, 69, 1.5], [12, 70, 2], [14, 74, 1]],
        [[0, 67, 1.5], [2, 70, 1], [4, 74, 1.5], [6, 77, 1], [8, 79, 2], [11, 77, 1], [12, 74, 1.5], [14, 70, 1]],
        [[0, 73, 1.5], [2, 76, 1], [4, 79, 2], [6, 76, 1], [8, 74, 1], [10, 72, 1.5], [12, 69, 2], [14, 67, 1]],
      ];
    }

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 5;
        comp.attack.value = 0.006;
        comp.release.value = 0.24;
        this.musicBus = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        this.musicBus.gain.value = this.musicOn ? this.volume * 0.54 * this.musicVolume : 0;
        this.sfxBus.gain.value = this.sfxOn ? this.volume * 0.8 * this.sfxVolume : 0;
        this.master.gain.value = 0.9;
        this.musicBus.connect(this.master);
        this.sfxBus.connect(this.master);
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        // 2 s of white noise, reused by drums / air / fire / pours.
        this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      } catch (err) {
        this.ctx = null;
      }
    }

    async resume() {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch (_) { /* ignore */ }
      }
    }

    _applyBuses(smooth = true) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const musicPeak = this.musicOn ? this.volume * 0.54 * this.musicVolume : 0;
      const sfxPeak = this.sfxOn ? this.volume * 0.8 * this.sfxVolume : 0;
      this.musicBus.gain.setTargetAtTime(musicPeak, t, smooth ? 0.05 : 0.01);
      this.sfxBus.gain.setTargetAtTime(sfxPeak, t, smooth ? 0.03 : 0.01);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      this._applyBuses();
    }

    setMusicVolume(v) {
      this.musicVolume = Math.max(0, Math.min(1, Number(v) || 0));
      this._applyBuses();
    }

    setSfxVolume(v) {
      this.sfxVolume = Math.max(0, Math.min(1, Number(v) || 0));
      this._applyBuses();
    }

    setMusic(on) {
      this.musicOn = !!on;
      this._applyBuses();
    }

    setSfx(on) {
      this.sfxOn = !!on;
      this._applyBuses();
    }

    setHeat(v) {
      this.heat = Math.max(0, Math.min(1, Number(v) || 0));
    }

    startMusic(trackIndex) {
      this.init();
      if (!this.ctx) return;
      if (typeof trackIndex === 'number') this.trackIndex = ((trackIndex % TRACKS.length) + TRACKS.length) % TRACKS.length;
      this.resume();
      if (this.timer) clearInterval(this.timer);
      this.playing = true;
      this.step = 0;
      this.nextStepTime = this.ctx.currentTime + 0.12;
      this.timer = setInterval(() => this._scheduler(), 25);
    }

    stopMusic() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.playing = false;
    }

    cycleTrack() {
      this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
      if (this.musicOn) this.startMusic(this.trackIndex);
      return TRACKS[this.trackIndex];
    }

    get track() { return TRACKS[this.trackIndex]; }

    _scheduler() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const tr = this.track;
      const baseStep = 60 / tr.bpm / 4; // 16th note
      while (this.nextStepTime < this.ctx.currentTime + 0.13) {
        const swing = tr.mode === 'swing' ? baseStep * 0.23 : tr.mode === 'after' ? baseStep * 0.14 : 0;
        const t = this.nextStepTime + ((this.step % 2) ? swing : 0);
        this._scheduleStep(this.step, t, baseStep, tr);
        this.step++;
        this.nextStepTime += baseStep;
      }
    }

    _scheduleStep(globalStep, t, stepDur, tr) {
      const s = globalStep % 16;
      const bar = Math.floor(globalStep / 16) % 4;
      const phrase = this.prog[bar];
      if (tr.mode === 'swing') {
        if (s === 0 || s === 4 || s === 8 || s === 12) this._kick(t, s === 0 ? 0.92 : 0.8);
        if (s === 4 || s === 12) this._snare(t, 0.42);
        if (s % 2 === 0) this._hat(t, s === 2 || s === 6 || s === 10 || s === 14, s % 4 === 2 ? 0.12 : 0.075);
        if (s === 3 || s === 11) this._rim(t, 0.13);
        // Walking, swung bass
        const bassPat = { 0: 0, 2: 12, 5: 7, 7: 10, 8: 0, 10: 12, 13: 7, 15: 10 };
        if (Object.prototype.hasOwnProperty.call(bassPat, s)) this._bass(t, midi(phrase.bass + bassPat[s]), stepDur * (s === 5 ? 1.4 : 1.8), 0.2);
        // Off-beat New Orleans-ish chord stab
        if (s === 4 || s === 10) this._stab(t, phrase.chord.slice(0, 4), stepDur * 1.1, 0.075);
        if (s === 7 && bar % 2 === 1) this._stab(t, phrase.chord.slice(1, 4), stepDur * 0.8, 0.045, 700);
        // Hook: sings on bars 0-1 and 2-3, with a sparkle answer
        if (s === 0) {
          const events = this.hook[bar];
          for (const ev of events) {
            const dt = (ev[0] + ((ev[0] % 2) ? 0.23 : 0)) * stepDur;
            this._lead(t + dt, midi(ev[1]), ev[2] * stepDur, 0.058, 'triangle');
          }
        }
        if (bar >= 2 && (s === 2 || s === 6 || s === 10 || s === 14)) {
          const scale = [74, 77, 81, 84, 86, 84, 81, 77];
          this._lead(t, midi(scale[(globalStep / 2 + bar * 3) % scale.length | 0]), stepDur * 1.2, 0.022, 'sine');
        }
        if (s === 0) this._pad(t, phrase.chord, stepDur * 16, 0.018);
      } else if (tr.mode === 'after') {
        if (s === 0 || s === 10) this._kick(t, s === 0 ? 0.74 : 0.5);
        if (s === 8) this._rim(t, 0.19);
        if (s % 4 === 2) this._hat(t, s === 14, 0.065);
        if (s === 0) this._bass(t, midi(phrase.bass), stepDur * 7, 0.23);
        if (s === 8) this._bass(t, midi(phrase.bass + 12), stepDur * 3.5, 0.13);
        if (s === 0) this._pad(t, phrase.chord, stepDur * 16, 0.04);
        if (s === 0 || s === 6) this._ep(t, phrase.chord.slice(1, 5), stepDur * 3.8, 0.06);
        if (s === 4 || s === 12) this._epNoise(t, 0.035);
        if (bar % 2 === 1 && s === 0) {
          const events = this.hook[bar];
          for (const ev of events.slice(0, 4)) {
            const dt = (ev[0] + ((ev[0] % 2) ? 0.14 : 0)) * stepDur;
            this._lead(t + dt, midi(ev[1] - 12), ev[2] * stepDur * 1.5, 0.032, 'sine');
          }
        }
      } else {
        // Ambient nocturne: soft pulse, glassy arpeggio
        if (s === 0 || s === 8) this._subPulse(t, midi(phrase.bass), 0.09);
        if (s === 0) this._pad(t, phrase.chord, stepDur * 16, 0.055);
        const arp = [0, 2, 4, 3, 1, 3, 4, 2, 0, 3, 2, 4, 1, 2, 3, 4];
        if (s % 2 === 0 || s === 7 || s === 13) {
          const n = phrase.chord[arp[s]];
          this._glassy(t, midi(n + 12), stepDur * 2.2, 0.035 + (s % 4 === 0 ? 0.012 : 0));
        }
        if (bar % 2 === 1 && s === 0) {
          for (const ev of this.hook[bar]) {
            const dt = ev[0] * stepDur;
            this._lead(t + dt, midi(ev[1]), ev[2] * stepDur * 1.7, 0.022, 'sine');
          }
        }
      }
      // v1.7 — adaptive "heat" layer. As the table gets drunker, extra ghost hats / rim / glassy
      // answers join the existing track without changing its tempo or the player's controls.
      const heat = this.heat || 0;
      if (heat > 0.34) {
        if (tr.mode === 'swing') {
          if (s === 2 || s === 6 || s === 10 || s === 14) this._hat(t, false, 0.025 + heat * 0.03);
          if (heat > 0.62 && s === 14 && bar % 2 === 1) this._stab(t, phrase.chord.slice(1, 4), stepDur * 0.7, 0.02 + heat * 0.022, 1200);
          if (heat > 0.76 && s === 15) this._rim(t, 0.03 + heat * 0.035);
        } else if (tr.mode === 'after') {
          if (s === 6 || s === 14) this._hat(t, false, 0.02 + heat * 0.025);
          if (heat > 0.62 && (s === 4 || s === 12)) this._rim(t, 0.025 + heat * 0.035);
        } else if (heat > 0.5 && (s === 7 || s === 15)) {
          this._glassy(t, midi(phrase.chord[4] + 12), stepDur * 1.3, 0.018 + heat * 0.02);
        }
      }
    }

    _gain(bus, t, attack, decay, peak, sustain = 0.0001) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.002, attack));
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + attack + decay);
      g.connect(bus);
      return g;
    }

    _noise(t, dur, peak, filterType = 'highpass', frequency = 5000, q = 0.7) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(frequency, t);
      f.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.musicBus);
      src.start(t, Math.random() * 1.3, dur + 0.05);
      return g;
    }

    _kick(t, peak = 0.8) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(155, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
      o.frequency.exponentialRampToValueAtTime(36, t + 0.28);
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.31);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.34);
    }

    _snare(t, peak = 0.4) {
      this._noise(t, 0.16, peak, 'bandpass', 1900, 0.8);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(190, t);
      o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
      g.gain.setValueAtTime(peak * 0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.12);
    }

    _hat(t, open, peak) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 7600;
      const g = this.ctx.createGain();
      const dur = open ? 0.17 : 0.032;
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.musicBus);
      src.start(t, Math.random(), dur + 0.02);
    }

    _rim(t, peak = 0.15) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1240, t);
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.05);
    }

    _bass(t, freq, dur, peak = 0.2) {
      const g = this._gain(this.musicBus, t, 0.012, dur, peak, 0.0001);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(560, t); f.frequency.exponentialRampToValueAtTime(180, t + dur * 0.9); f.Q.value = 0.9;
      const saw = this.ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = freq;
      const sine = this.ctx.createOscillator(); sine.type = 'sine'; sine.frequency.value = freq;
      const mix = this.ctx.createGain(); mix.gain.value = 0.7;
      saw.connect(mix); sine.connect(mix); mix.connect(f); f.connect(g);
      saw.start(t); sine.start(t); saw.stop(t + dur + 0.08); sine.stop(t + dur + 0.08);
    }

    _stab(t, notes, dur, peak = 0.06, lpf = 1650) {
      const g = this._gain(this.musicBus, t, 0.006, dur, peak, 0.0001);
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lpf * 1.5, t); f.frequency.exponentialRampToValueAtTime(lpf * 0.5, t + dur);
      f.connect(g);
      for (const n of notes) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = rand(-7, 7);
        const ng = this.ctx.createGain(); ng.gain.value = 1 / notes.length;
        o.connect(ng); ng.connect(f); o.start(t); o.stop(t + dur + 0.04);
      }
    }

    _lead(t, freq, dur, peak = 0.05, wave = 'triangle') {
      const g = this._gain(this.musicBus, t, 0.012, dur, peak, 0.0001);
      const o = this.ctx.createOscillator(); o.type = wave; o.frequency.setValueAtTime(freq, t);
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 5.3;
      const lg = this.ctx.createGain(); lg.gain.value = freq * 0.005;
      lfo.connect(lg); lg.connect(o.frequency);
      o.connect(g); o.start(t); lfo.start(t); o.stop(t + dur + 0.12); lfo.stop(t + dur + 0.12);
    }

    _pad(t, notes, dur, peak = 0.02) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.55);
      g.gain.setValueAtTime(peak, t + Math.max(0.6, dur - 0.55));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 980;
      for (const n of notes) {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = rand(-11, 11);
        const ng = this.ctx.createGain(); ng.gain.value = 0.32 / notes.length;
        o.connect(ng); ng.connect(f); o.start(t); o.stop(t + dur + 0.1);
      }
      f.connect(g); g.connect(this.musicBus);
    }

    _ep(t, notes, dur, peak = 0.05) {
      for (let i = 0; i < notes.length; i++) {
        const tt = t + i * 0.012;
        const g = this._gain(this.musicBus, tt, 0.006, dur, peak * (1 - i * 0.12), 0.0001);
        const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = midi(notes[i]);
        const mod = this.ctx.createOscillator(); mod.frequency.value = midi(notes[i]) * 2; mod.type = 'sine';
        const mg = this.ctx.createGain(); mg.gain.setValueAtTime(midi(notes[i]) * 1.3, tt); mg.gain.exponentialRampToValueAtTime(1, tt + 0.25);
        mod.connect(mg); mg.connect(o.frequency); mod.start(tt); mod.stop(tt + dur + 0.1);
        o.connect(g); o.start(tt); o.stop(tt + dur + 0.1);
      }
    }

    _epNoise(t, peak = 0.03) {
      this._noise(t, 0.07, peak, 'bandpass', 3200, 1.5);
    }

    _subPulse(t, freq, peak) {
      const g = this._gain(this.musicBus, t, 0.2, 0.9, peak, 0.0001);
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
      o.connect(g); o.start(t); o.stop(t + 1.2);
    }

    _glassy(t, freq, dur, peak = 0.04) {
      const g = this._gain(this.musicBus, t, 0.008, dur, peak, 0.0001);
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
      const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.01;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.22;
      o2.connect(g2); g2.connect(g); o.connect(g); o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
    }

    // ------------------------------------------------------------------
    //  Sound effects
    // ------------------------------------------------------------------
    sfx(name) {
      this.init();
      if (!this.ctx || !this.sfxOn) return;
      this.resume();
      if (name === 'hover') {
        const now = performance.now();
        if (now - this._lastHover < 60) return;
        this._lastHover = now;
      }
      if (name === 'hover-card') {
        const now = performance.now();
        if (now - this._lastHoverCard < 110) return;
        this._lastHoverCard = now;
      }
      if (name === 'hover-glass') {
        const now = performance.now();
        if (now - this._lastHoverGlass < 120) return;
        this._lastHoverGlass = now;
      }
      if (name === 'tick') {
        const now = performance.now();
        if (now - this._lastTick < 55) return;
        this._lastTick = now;
      }
      const ctx = this.ctx, t = ctx.currentTime + 0.005, bus = this.sfxBus;
      const tone = (type, f0, f1, dur, peak, delay = 0) => {
        const tt = t + delay;
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(f0, tt);
        if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), tt + dur);
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), tt + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
        o.connect(g); g.connect(bus); o.start(tt); o.stop(tt + dur + 0.03);
      };
      const noise = (dur, peak, filterType, freq, delay = 0, sweepTo) => {
        const tt = t + delay;
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
        const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.setValueAtTime(freq, tt);
        if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, tt + dur);
        f.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(peak, tt + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
        src.connect(f); f.connect(g); g.connect(bus);
        src.start(tt, Math.random(), dur + 0.04);
      };
      switch (name) {
        case 'hover': tone('sine', 1180, 1260, 0.035, 0.022); tone('triangle', 590, 630, 0.045, 0.011, 0.008); break;
        case 'hover-card': noise(0.035, 0.03, 'highpass', 2400, 0, 3600); tone('sine', 980, 1080, 0.05, 0.02); break;
        case 'hover-glass': tone('sine', 2093, 2110, 0.06, 0.021); tone('sine', 3136, 3150, 0.04, 0.01, 0.015); break;
        case 'click': noise(0.032, 0.04, 'highpass', 2300, 0, 4200); tone('triangle', 500, 640, 0.075, 0.062); tone('sine', 960, 1240, 0.085, 0.035, 0.02); break;
        case 'cancel': tone('triangle', 450, 290, 0.1, 0.055); noise(0.035, 0.025, 'bandpass', 650, 0, 320); break;
        case 'open': tone('sine', 440, 660, 0.11, 0.05); tone('sine', 660, 990, 0.12, 0.04, 0.06); break;
        case 'back': tone('sine', 520, 360, 0.12, 0.055); break;
        case 'card': noise(0.12, 0.12, 'highpass', 1700, 0, 4200); tone('triangle', 1040, 1560, 0.12, 0.05, 0.05); break;
        case 'select': tone('sine', 880, 1175, 0.085, 0.052); tone('sine', 1760, 1760, 0.13, 0.026, 0.03); noise(0.04, 0.03, 'highpass', 2600, 0, 4200); break;
        case 'confirm': noise(0.045, 0.035, 'highpass', 2300, 0, 3600); tone('triangle', 523, 523, 0.14, 0.064); tone('sine', 784, 880, 0.16, 0.05, 0.05); tone('sine', 1175, 1175, 0.22, 0.032, 0.11); break;
        case 'reveal': tone('triangle', 1320, 1320, 0.05, 0.032); tone('sine', 1975, 1975, 0.07, 0.02, 0.02); break;
        case 'swoosh': noise(0.26, 0.065, 'bandpass', 440, 0, 2100); break;
        case 'handoff-you': tone('sine', 660, 520, 0.18, 0.055); tone('triangle', 330, 330, 0.18, 0.032, 0.04); break;
        case 'handoff-femme': tone('sine', 880, 1175, 0.15, 0.042); tone('sine', 1480, 1760, 0.18, 0.028, 0.06); break;
        case 'round-report': [784, 988, 1319].forEach((f, i) => tone('sine', f, f, 0.28, 0.042, i * 0.055)); tone('triangle', 392, 392, 0.2, 0.038); break;
        case 'tab': tone('triangle', 520, 680, 0.05, 0.03); noise(0.04, 0.024, 'highpass', 2800, 0, 4000); break;
        case 'tick': tone('sine', 1100, 1100, 0.025, 0.02); break;
        case 'deny': tone('square', 180, 140, 0.12, 0.05); tone('square', 150, 110, 0.14, 0.05, 0.11); break;
        case 'pour': noise(0.52, 0.16, 'bandpass', 470, 0, 1500); tone('sine', 320, 180, 0.35, 0.04, 0.02); tone('sine', 250, 140, 0.3, 0.035, 0.22); break;
        case 'clink':
          tone('sine', 2217, 2217, 0.36, 0.085); tone('sine', 3310, 3270, 0.28, 0.055); tone('sine', 4760, 4700, 0.19, 0.033);
          break;
        case 'clink-small': tone('sine', 2900, 2880, 0.16, 0.04); tone('sine', 4160, 4100, 0.13, 0.025); break;
        case 'gulp':
          tone('sine', 208, 76, 0.15, 0.15); noise(0.11, 0.045, 'bandpass', 600, 0, 280);
          tone('sine', 180, 66, 0.16, 0.135, 0.19); noise(0.1, 0.042, 'bandpass', 500, 0.19, 250);
          tone('sine', 1560, 1400, 0.07, 0.013, 0.4); noise(0.05, 0.016, 'highpass', 3500, 0.4, 5000);
          break;
        case 'fire': noise(0.38, 0.14, 'bandpass', 900, 0, 2100); noise(0.2, 0.06, 'highpass', 4200, 0.05); tone('sine', 330, 520, 0.32, 0.05); break;
        case 'coin': tone('sine', 1318, 1318, 0.15, 0.07); tone('sine', 1976, 1976, 0.22, 0.06, 0.055); tone('triangle', 2637, 2637, 0.25, 0.04, 0.1); break;
        case 'coin-big':
          [1318, 1661, 1976, 2637, 3322].forEach((f, i) => tone('sine', f, f, 0.32, 0.065, i * 0.055));
          break;
        case 'bell': tone('sine', 523, 523, 1.15, 0.16); tone('sine', 1046, 1040, 0.85, 0.1); tone('sine', 1560, 1550, 0.65, 0.06); tone('triangle', 2090, 2090, 0.5, 0.04); break;
        case 'bell-fail': tone('sine', 392, 350, 0.7, 0.1); tone('sine', 588, 520, 0.5, 0.055); break;
        case 'smash': noise(0.25, 0.24, 'highpass', 1900, 0, 7000); tone('sine', 3100, 1900, 0.2, 0.09); tone('sine', 4700, 3400, 0.25, 0.06, 0.02); tone('sine', 6300, 5000, 0.17, 0.035, 0.04); break;
        case 'tickspin': tone('triangle', 1300, 1300, 0.025, 0.05); break;
        case 'spinstop': tone('sine', 880, 880, 0.2, 0.09); tone('sine', 1320, 1320, 0.28, 0.06, 0.03); break;
        case 'rule':
          tone('sawtooth', 82, 55, 0.65, 0.16); tone('sine', 146, 92, 0.8, 0.13, 0.04);
          [220, 233, 311, 415].forEach((f, i) => tone('triangle', f, f * 0.7, 0.9, 0.045, 0.05 + i * 0.06));
          break;
        case 'magic': [660, 880, 1100, 1320, 1760].forEach((f, i) => tone('sine', f, f * 1.03, 0.3, 0.045, i * 0.045)); break;
        case 'ice': tone('sine', 3400, 2700, 0.18, 0.07); noise(0.24, 0.09, 'highpass', 4800); tone('sine', 2450, 2300, 0.35, 0.045, 0.06); break;
        case 'drop': tone('sine', 800, 300, 0.16, 0.13); tone('sine', 600, 260, 0.13, 0.07, 0.14); break;
        case 'levelup': [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.42, 0.085, i * 0.07)); break;
        case 'win': [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone('triangle', f, f, 0.5, 0.1, i * 0.09)); tone('sine', 2093, 2093, 0.8, 0.055, 0.63); break;
        case 'overkill': [392, 523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => tone('sawtooth', f, f, 0.34, 0.05, i * 0.065)); [1175, 1568, 2349].forEach((f, i) => tone('sine', f, f, 0.7, 0.07, 0.55 + i * 0.07)); break;
        case 'lose': tone('triangle', 392, 294, 0.45, 0.11); tone('triangle', 330, 196, 0.7, 0.1, 0.26); tone('sine', 130, 65, 0.9, 0.08, 0.43); break;
        case 'ending': tone('sine', 261, 261, 2.2, 0.12); tone('triangle', 329, 329, 2.0, 0.05, 0.18); tone('sine', 392, 392, 2.4, 0.07, 0.35); tone('sine', 523, 523, 2.7, 0.065, 0.55); break;
        case 'cheer': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.2, 0.07, i * 0.045)); noise(0.25, 0.06, 'bandpass', 1500, 0.02, 3200); break;
        default: break;
      }
    }
  }

  window.ShotAudio = { AudioEngine, TRACKS };
})();
