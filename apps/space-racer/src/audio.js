// All sound is synthesised with Web Audio: the engine, boost, scrapes and bumps, countdown
// beeps, and a small generative synthwave soundtrack.

function noiseBuffer(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function impulse(ctx, seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Dm9 - Bbmaj7 - Fmaj7 - C(add9), two bars each.
const CHORDS = [
  { bass: 38, notes: [62, 65, 69, 72, 76] },
  { bass: 34, notes: [58, 62, 65, 69, 74] },
  { bass: 41, notes: [57, 60, 64, 65, 69] },
  { bass: 36, notes: [55, 60, 64, 67, 74] },
];
const ARP = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 4, 2, 3, 1, 2, 4];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.musicVolume = 0.55;
    this.muted = false;
    this.intensity = 0;
    this.musicOn = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3.5;
    this.master.connect(comp).connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicVolume * 0.7;
    this.music.connect(this.master);

    this.verb = ctx.createConvolver();
    this.verb.buffer = impulse(ctx, 3.2, 2.6);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.55;
    this.verb.connect(verbOut).connect(this.music);

    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = (60 / 108) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2400;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    dl.connect(this.music);

    this.noise = noiseBuffer(ctx, 2);
    this._engine();
    this._scrape();
  }

  _engine() {
    const ctx = this.ctx;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.Q.value = 3;
    this.eo1 = ctx.createOscillator();
    this.eo1.type = 'sawtooth';
    this.eo2 = ctx.createOscillator();
    this.eo2.type = 'square';
    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    this.eo1.connect(this.engFilter);
    this.eo2.connect(g2).connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.sfx);
    this.eo1.start();
    this.eo2.start();

    const roar = ctx.createBufferSource();
    roar.buffer = this.noise;
    roar.loop = true;
    this.roarBP = ctx.createBiquadFilter();
    this.roarBP.type = 'bandpass';
    this.roarBP.Q.value = 0.7;
    this.roarGain = ctx.createGain();
    this.roarGain.gain.value = 0;
    roar.connect(this.roarBP).connect(this.roarGain).connect(this.sfx);
    roar.start();
  }

  _scrape() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2600;
    hp.Q.value = 2;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    src.connect(hp).connect(this.scrapeGain).connect(this.sfx);
    src.start();
  }

  setEngine(speed01, throttle, boost) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + 130 * speed01 + boost * 30;
    this.eo1.frequency.setTargetAtTime(f, t, 0.06);
    this.eo2.frequency.setTargetAtTime(f * 0.502, t, 0.06);
    this.engFilter.frequency.setTargetAtTime(220 + 1900 * speed01 * (0.55 + 0.45 * throttle) + boost * 1400, t, 0.08);
    this.engGain.gain.setTargetAtTime(0.035 + 0.05 * throttle + 0.03 * speed01, t, 0.1);
    this.roarBP.frequency.setTargetAtTime(380 + 2400 * speed01 + 1800 * boost, t, 0.1);
    this.roarGain.gain.setTargetAtTime(0.015 + 0.07 * speed01 * speed01 + 0.12 * boost, t, 0.12);
  }

  engineOff() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(0, t, 0.2);
    this.roarGain.gain.setTargetAtTime(0, t, 0.2);
    this.scrapeGain.gain.setTargetAtTime(0, t, 0.1);
  }

  setScrape(level) {
    if (!this.ctx) return;
    this.scrapeGain.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.04);
  }

  _tone(freq, dur, { type = 'sine', gain = 0.2, when = 0, dest = this.sfx, attack = 0.005, glide = 0 } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return g;
  }

  _noise(dur, { freq = 1000, q = 1, type = 'bandpass', gain = 0.2, when = 0, sweepTo = 0, dest = this.sfx } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  beep(go = false) {
    if (!this.ctx) return;
    if (go) {
      this._tone(880, 0.7, { type: 'square', gain: 0.08 });
      this._tone(1320, 0.7, { type: 'sine', gain: 0.1 });
    } else {
      this._tone(440, 0.3, { type: 'square', gain: 0.07 });
    }
  }

  boost() {
    if (!this.ctx) return;
    this._noise(0.8, { freq: 300, sweepTo: 4000, q: 1.2, gain: 0.3 });
    this._tone(90, 0.5, { gain: 0.25, glide: 0.5 });
  }

  bump(strength = 1) {
    if (!this.ctx) return;
    this._tone(80, 0.25, { gain: 0.3 * strength, glide: 0.4 });
    this._noise(0.12, { freq: 1800, q: 0.8, gain: 0.25 * strength });
  }

  whoosh() {
    if (!this.ctx) return;
    this._noise(0.6, { freq: 2500, sweepTo: 400, q: 1.5, gain: 0.12 });
  }

  lap(final = false) {
    if (!this.ctx) return;
    const notes = final ? [74, 78, 81, 86, 90] : [69, 73, 76, 81];
    notes.forEach((n, i) => this._tone(mtof(n), 0.5, { type: 'triangle', gain: 0.12, when: i * 0.08 }));
  }

  finish(win) {
    if (!this.ctx) return;
    const notes = win ? [62, 66, 69, 74, 78, 81, 86] : [62, 65, 69, 74];
    notes.forEach((n, i) => {
      this._tone(mtof(n), 1.4, { type: 'sawtooth', gain: 0.05, when: i * 0.11, dest: this.music });
      this._tone(mtof(n), 1.4, { type: 'triangle', gain: 0.1, when: i * 0.11 });
    });
  }

  // ---- Music ----
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 40);
  }

  _schedule() {
    const ctx = this.ctx;
    const stepDur = 60 / 108 / 4;
    while (this.nextTime < ctx.currentTime + 0.2) {
      this._playStep(this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  _playStep(step, t, sd) {
    const ctx = this.ctx;
    const when = t - ctx.currentTime;
    const chord = CHORDS[Math.floor(step / 32) % CHORDS.length];
    const s = step % 16;
    const I = this.intensity;
    if (step % 32 === 0) this._pad(chord, t, sd * 32);
    // Arpeggio
    if (I > 0.2 || s % 2 === 0) {
      const n = chord.notes[ARP[s]] + 12;
      const g = this._tone(mtof(n), sd * 1.6, { type: 'triangle', gain: 0.045, when, dest: this.music });
      g.connect(this.delay);
    }
    // Bass on eighths
    if (s % 2 === 0) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(chord.bass + (s === 6 || s === 14 ? 12 : 0));
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(900 * (0.4 + I * 0.6), t);
      f.frequency.exponentialRampToValueAtTime(140, t + sd * 1.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11 * (0.35 + I * 0.65), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sd * 1.9);
      o.connect(f).connect(g).connect(this.music);
      o.start(t);
      o.stop(t + sd * 2);
    }
    if (I > 0.5) {
      // Kick on beats, hats off-beat, snare on 2 and 4
      if (s % 4 === 0) this._tone(140, 0.35, { gain: 0.32, when, glide: 0.3, dest: this.music });
      if (s % 4 === 2) this._noise(0.05, { freq: 9000, type: 'highpass', gain: 0.07, when, dest: this.music });
      if (s === 4 || s === 12) {
        this._noise(0.18, { freq: 1800, q: 0.7, gain: 0.16, when, dest: this.music });
        this._tone(190, 0.12, { gain: 0.1, when, glide: 0.6, dest: this.music });
      }
    }
  }

  _pad(chord, t, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1100;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 1.4);
    g.gain.setValueAtTime(0.05, t + dur - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.2);
    f.connect(g);
    g.connect(this.music);
    g.connect(this.verb);
    for (const n of chord.notes.slice(0, 4)) {
      for (const det of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n - 12);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 1.3);
      }
    }
  }

  setIntensity(v) {
    this.intensity = v;
  }

  setVolume(v) {
    this.volume = v;
    if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  setMusicVolume(v) {
    this.musicVolume = v;
    if (this.ctx) this.music.gain.setTargetAtTime(v * 0.7, this.ctx.currentTime, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
}
