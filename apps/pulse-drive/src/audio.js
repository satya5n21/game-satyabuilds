// Playback, the song clock, the melody voice and sound effects.

import { impulse, lead, mtof, noiseBuffer, noiseHit, renderTrack } from './synth.js';

export class AudioEngine {
  constructor({ volume = 0.8, muted = false } = {}) {
    this.ctx = null;
    this.volume = volume;
    this.muted = muted;
    this.cache = new Map();
    this.source = null;
    this.latency = 0;
    this.ribbon = null;
  }

  /** Must first be called from a click, tap or key press: browsers keep audio off until then. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.noise = noiseBuffer(ctx);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.12;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(comp);

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.musicGain = ctx.createGain();
    this.filter.connect(this.musicGain).connect(this.master);

    this.leadBus = ctx.createGain();
    this.leadBus.connect(this.master);
    this.echo = ctx.createDelay(2);
    const send = ctx.createGain();
    send.gain.value = 0.3;
    const back = ctx.createGain();
    back.gain.value = 0.36;
    this.leadBus.connect(send).connect(this.echo);
    this.echo.connect(back).connect(this.echo);
    this.echo.connect(this.master);
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 1.8, 3);
    const wet = ctx.createGain();
    wet.gain.value = 0.2;
    this.leadBus.connect(verb).connect(wet).connect(this.master);

    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    ctx.resume();
    return true;
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Renders a song's backing track once and keeps it. */
  prepare(track) {
    if (!this.cache.has(track.id)) {
      const job = renderTrack(track).then((r) => {
        job.result = r;
        return r;
      });
      job.catch(() => this.cache.delete(track.id));
      this.cache.set(track.id, job);
    }
    return this.cache.get(track.id);
  }

  prepared(track) {
    return this.cache.get(track.id)?.result ?? null;
  }

  /** Starts the song so that song time `from` (may be negative) is now. */
  play(track, from, { demo = false, fade = 0.02 } = {}) {
    const made = this.prepared(track);
    if (!made || !this.ctx) return false;
    this.stop(0.05);
    const { ctx } = this;
    const now = ctx.currentTime + 0.06;
    this.sound = track.sound;
    this.echo.delayTime.value = (60 / track.bpm / 4) * track.sound.delaySteps;
    const src = ctx.createBufferSource();
    src.buffer = made.buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(made.gain, now + fade);
    src.connect(g).connect(this.filter);
    src.start(now + Math.max(0, -from), Math.max(0, from));
    this.source = src;
    this.sourceGain = g;
    this.zero = now - from; // context time at song time 0
    this.latency = this._outputLatency();
    this.demo = demo;
    this.musicGain.gain.cancelScheduledValues(0);
    this.musicGain.gain.setTargetAtTime(demo ? 0.5 : 1, ctx.currentTime, 0.05);
    this.leadBus.gain.setTargetAtTime(demo ? 0.45 : 1, ctx.currentTime, 0.05);
    this.sfx.gain.setTargetAtTime(demo ? 0.35 : 0.9, ctx.currentTime, 0.05);
    this.filter.frequency.cancelScheduledValues(0);
    this.filter.frequency.setTargetAtTime(demo ? 3200 : 20000, ctx.currentTime, 0.05);
    return true;
  }

  _outputLatency() {
    return Math.min(0.35, (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0));
  }

  /** Song time of the sound leaving the speakers right now, or null when nothing plays. */
  heard() {
    if (!this.source || !this.ready) return null;
    this.latency += (this._outputLatency() - this.latency) * 0.02;
    return this.ctx.currentTime - this.zero - this.latency;
  }

  stop(fade = 0.08) {
    this.ribbonOff();
    if (!this.source) return;
    const t = this.ctx.currentTime;
    this.sourceGain.gain.cancelScheduledValues(t);
    this.sourceGain.gain.setTargetAtTime(0, t, fade / 3);
    this.source.stop(t + fade + 0.05);
    this.source = null;
  }

  /** Runs the song down like a power cut. The caller slows its own clock to match. */
  tapeStop(seconds) {
    this.ribbonOff();
    if (!this.source) return;
    const t = this.ctx.currentTime;
    this.source.playbackRate.setValueAtTime(1, t);
    this.source.playbackRate.linearRampToValueAtTime(0.02, t + seconds);
    this.filter.frequency.setTargetAtTime(300, t, seconds / 2);
    this.sourceGain.gain.setTargetAtTime(0, t + seconds * 0.7, 0.1);
    this.source.stop(t + seconds + 0.5);
    this.source = null;
  }

  _at(songTime) {
    return Math.max(this.ctx.currentTime + 0.002, this.zero + songTime);
  }

  note(midi, dur, songTime, v = 1) {
    if (!this.source || !this.ready) return;
    lead(this.ctx, this.leadBus, this._at(songTime), midi, dur, this.sound, v);
  }

  /** A held melody note that lasts for as long as the player stays on the ribbon. */
  ribbonOn(midi, songTime) {
    if (!this.source || !this.ready) return;
    this.ribbonOff();
    const { ctx } = this;
    const t = this._at(songTime);
    const L = this.sound.lead;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(L.cutoff * 0.5, t);
    f.frequency.linearRampToValueAtTime(L.cutoff * 0.9, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(L.gain * 0.62, t + 0.04);
    f.connect(g).connect(this.leadBus);
    const oscs = [[L.wave, -7, 1], [L.wave, 7, 1], ['sine', 1200, 0.25]].map(([type, detune, level]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(mtof(midi), t);
      o.detune.value = detune;
      const lv = ctx.createGain();
      lv.gain.value = level;
      o.connect(lv).connect(f);
      o.start(t);
      return o;
    });
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(9, t + 0.8);
    wobble.connect(depth);
    oscs.forEach((o) => depth.connect(o.detune));
    wobble.start(t);
    this.ribbon = { g, oscs: [...oscs, wobble], tuned: oscs };
  }

  ribbonSlide(midi, songTime) {
    if (!this.ribbon) return;
    const t = this._at(songTime);
    this.ribbon.tuned.forEach((o) => o.frequency.setTargetAtTime(mtof(midi), t, 0.035));
  }

  ribbonOff() {
    if (!this.ribbon) return;
    const t = this.ctx.currentTime;
    const { g, oscs } = this.ribbon;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.05);
    oscs.forEach((o) => o.stop(t + 0.4));
    this.ribbon = null;
  }

  // ---- effects ----

  pulse(kind, chord, songTime) {
    // No song, no beat to land on: the title demo runs silently until its music is mixed.
    if (!this.ready || !this.source) return;
    const { ctx, sfx, noise } = this;
    if (kind === 'empty') {
      noiseHit(ctx, noise, sfx, ctx.currentTime, { type: 'bandpass', freq: 500, to: 1400, q: 1.2, gain: 0.07, decay: 0.09 });
      return;
    }
    if (kind === 'stray') { // a pulse that fizzles
      noiseHit(ctx, noise, sfx, ctx.currentTime, { type: 'bandpass', freq: 900, to: 180, q: 1.6, gain: 0.16, decay: 0.13 });
      return;
    }
    const t = this._at(songTime);
    const full = kind === 'perfect';
    noiseHit(ctx, noise, sfx, t, { type: 'bandpass', freq: 900, to: 6000, q: 0.7, gain: full ? 0.3 : 0.16, decay: full ? 0.3 : 0.14 });
    chord.forEach((n, i) => {
      lead(ctx, this.leadBus, t + (full ? i * 0.012 : 0), n + 12, 0.3, this.sound, full ? 0.5 : 0.28);
      if (full) lead(ctx, this.leadBus, t + i * 0.012, n + 24, 0.3, this.sound, 0.22);
    });
  }

  /** A dull thud where a note should have been. */
  miss() {
    if (!this.ready || !this.source) return;
    const { ctx, sfx, noise } = this;
    const t = ctx.currentTime;
    if (t - (this.missedAt ?? -1) < 0.1) return; // a run of misses should not turn into a drum roll
    this.missedAt = t;
    noiseHit(ctx, noise, sfx, t, { type: 'lowpass', freq: 520, to: 140, gain: 0.2, decay: 0.07 });
    this._drop(t, 'sine', 128, 62, 0.34, 0.07);
  }

  /** The streak falling apart: a tone sliding down while the band goes muffled. */
  streakLost() {
    if (!this.ready || !this.source) return;
    const t = this.ctx.currentTime;
    this._drop(t, 'triangle', 392, 98, 0.17, 0.12);
    this.duckMusic(0.3);
  }

  _drop(t, type, from, to, gain, fall) {
    const { ctx } = this;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + fall * 2);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.setTargetAtTime(0, t + fall * 0.6, fall * 0.7);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + fall * 6);
  }

  crash() {
    if (!this.ready) return;
    const { ctx, sfx, noise } = this;
    const t = ctx.currentTime;
    noiseHit(ctx, noise, sfx, t, { type: 'lowpass', freq: 2600, to: 200, gain: 0.5, decay: 0.26 });
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.24);
    g.gain.setValueAtTime(0.5, t);
    g.gain.setTargetAtTime(0, t + 0.02, 0.09);
    o.connect(g).connect(sfx);
    o.start(t);
    o.stop(t + 0.6);
    this.duckMusic(0.5);
  }

  /** Muffles the band for a moment, the way a knock to the head would. */
  duckMusic(seconds) {
    if (!this.ready || this.demo) return;
    const f = this.filter.frequency;
    const t = this.ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setTargetAtTime(420, t, 0.012);
    f.setTargetAtTime(20000, t + seconds, 0.22);
  }

  blip(midi, v = 1) {
    if (!this.ready) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = mtof(midi);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.14 * v, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.02, 0.04);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.4);
  }

  setVolume(v) {
    this.volume = v;
    this._applyVolume();
  }

  setMuted(m) {
    this.muted = m;
    this._applyVolume();
  }

  _applyVolume() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }
}
