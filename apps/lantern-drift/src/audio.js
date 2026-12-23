// Everything you hear is synthesised with Web Audio: river and wind, crickets, an owl now and then,
// oar splashes, a slow pad, and a bell note each time a lantern is lit.
import { BELL_NOTES } from './config.js';

const CHORDS = [
  [146.83, 220.0, 261.63, 329.63], // D A C E
  [116.54, 174.61, 220.0, 293.66], // Bb F A D
  [98.0, 146.83, 196.0, 261.63], // G D G C
  [110.0, 164.81, 220.0, 293.66], // A E A D
];

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.muted = false;
    this.bellIndex = 0;
    this.nextOwl = 14;
    this.nextDrip = 3;
    this.chord = 0;
    this.nextChord = 0;
  }

  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());

    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.amb = ctx.createGain();
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.amb.connect(this.master);
    this.music.connect(this.master);
    this.sfx.connect(this.master);

    // Reverb: noise that fades away, used for bells, owls and splashes.
    const len = Math.floor(ctx.sampleRate * 2.6);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = impulse;
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.55;
    this.verb.connect(verbOut).connect(this.master);

    const noiseLen = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;

    this.buildAmbience();
    this.buildPad();
    this.applySettings();
    this.nextChord = ctx.currentTime + 18;
  }

  loopNoise() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start();
    return s;
  }

  buildAmbience() {
    const ctx = this.ctx;
    // Deep river murmur.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0.08;
    this.loopNoise().connect(lp).connect(this.riverGain).connect(this.amb);

    // Water lapping at the hull, louder when moving.
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.9;
    this.lapGain = ctx.createGain();
    this.lapGain.gain.value = 0;
    this.loopNoise().connect(bp).connect(this.lapGain).connect(this.amb);

    // Wind in the trees.
    const wind = ctx.createBiquadFilter();
    wind.type = 'bandpass';
    wind.frequency.value = 320;
    wind.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(windGain.gain);
    lfo.start();
    this.loopNoise().connect(wind).connect(windGain).connect(this.amb);

    // Crickets: a few high tones, each switched on and off very quickly.
    [3900, 4150, 4380].forEach((freq, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0.004;
      const gate = ctx.createOscillator();
      gate.frequency.value = 16 + i * 4.5;
      const gateGain = ctx.createGain();
      gateGain.gain.value = 0.004;
      gate.connect(gateGain).connect(g.gain);
      o.connect(g).connect(this.amb);
      o.start();
      gate.start();
    });
  }

  buildPad() {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(this.music);
    lp.connect(this.verb);
    this.padVoices = CHORDS[0].map((freq, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sine';
      o.frequency.value = freq;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.05;
      const trem = ctx.createOscillator();
      trem.frequency.value = 0.06 + i * 0.02;
      const tremGain = ctx.createGain();
      tremGain.gain.value = 0.025;
      trem.connect(tremGain).connect(g.gain);
      trem.start();
      o.connect(g).connect(lp);
      o.start();
      return o;
    });
  }

  applySettings() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.muted ? 0 : this.settings.master;
    this.master.gain.setTargetAtTime(m, t, 0.05);
    this.amb.gain.setTargetAtTime(this.settings.ambience, t, 0.05);
    this.music.gain.setTargetAtTime(this.settings.music * 0.6, t, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.applySettings();
    return this.muted;
  }

  suspend() {
    this.ctx?.suspend();
  }

  resume() {
    this.ctx?.resume();
  }

  /** Called every frame with the boat's speed (m/s). */
  update(dt, speed, paused) {
    if (!this.ctx || paused) return;
    const t = this.ctx.currentTime;
    this.lapGain.gain.setTargetAtTime(Math.min(0.09, speed * 0.025), t, 0.3);

    if (t > this.nextChord) {
      this.chord = (this.chord + 1) % CHORDS.length;
      this.padVoices.forEach((o, i) => o.frequency.setTargetAtTime(CHORDS[this.chord][i], t, 3));
      this.nextChord = t + 16 + Math.random() * 6;
    }
    if (t > this.nextOwl) {
      this.owl();
      this.nextOwl = t + 24 + Math.random() * 30;
    }
    if (t > this.nextDrip) {
      this.drip();
      this.nextDrip = t + 2.5 + Math.random() * 6;
    }
  }

  tone(freq, { type = 'sine', gain = 0.1, attack = 0.01, decay = 1.5, dest = this.sfx, verb = 0.5, pan = 0, when = 0 } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p);
    p.connect(dest);
    if (verb > 0) {
      const send = ctx.createGain();
      send.gain.value = verb;
      p.connect(send).connect(this.verb);
    }
    o.start(t);
    o.stop(t + attack + decay + 0.1);
  }

  /** A soft bell: the next note of the scale each time a lantern is lit. */
  bell() {
    if (!this.ctx) return;
    const note = BELL_NOTES[this.bellIndex % BELL_NOTES.length];
    this.bellIndex++;
    this.tone(note, { gain: 0.16, decay: 2.8, verb: 0.9 });
    this.tone(note * 2.01, { gain: 0.05, decay: 1.6, verb: 0.9 });
    this.tone(note * 3.97, { gain: 0.02, decay: 0.9, verb: 0.9 });
  }

  /** The whoosh of a wick catching. */
  ignite() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(1800, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    src.connect(bp).connect(g).connect(this.sfx);
    src.start(t, Math.random() * 2);
    src.stop(t + 0.8);
  }

  splash(strength = 1, pan = 0, low = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (low ? 500 : 800) + Math.random() * 500;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * strength, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(bp).connect(g).connect(p).connect(this.sfx);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    p.connect(send).connect(this.verb);
    src.start(t, Math.random() * 2);
    src.stop(t + 0.5);
    if (!low) this.tone(110 + Math.random() * 30, { gain: 0.05 * strength, decay: 0.2, verb: 0, pan });
  }

  /** Oar creaking in its lock. */
  creak() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(190 + Math.random() * 40, t);
    o.frequency.linearRampToValueAtTime(240 + Math.random() * 60, t + 0.3);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.012, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(lp).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.4);
  }

  /** Hull rubbing the bank. */
  bump(strength = 1) {
    if (!this.ctx) return;
    this.tone(70, { type: 'triangle', gain: 0.14 * strength, decay: 0.3, verb: 0.1 });
    this.splash(0.5 * strength, 0, true);
  }

  drip() {
    const pan = Math.random() * 2 - 1;
    this.tone(1300 + Math.random() * 700, { gain: 0.03, decay: 0.18, verb: 0.8, pan });
    this.tone(900 + Math.random() * 300, { gain: 0.015, decay: 0.3, verb: 0.8, pan, when: 0.08 });
  }

  owl() {
    const pan = Math.random() < 0.5 ? -0.7 : 0.7;
    const o = { type: 'sine', gain: 0.05, attack: 0.08, decay: 0.45, verb: 1, pan };
    this.tone(392, o);
    this.tone(392, { ...o, when: 0.65 });
    this.tone(330, { ...o, when: 1.3, decay: 0.8 });
  }

  /** A lantern rising into the sky at the lake: a soft shimmer. */
  chime() {
    if (!this.ctx) return;
    const note = BELL_NOTES[Math.floor(Math.random() * BELL_NOTES.length)] * 2;
    this.tone(note, { gain: 0.05, decay: 2.2, verb: 1, pan: Math.random() * 2 - 1 });
  }
}
