// All sound is synthesised with Web Audio: facility hum, SCP-096's crying and screaming
// (positional), footsteps, heartbeat and stingers.

function noiseBuffer(ctx, seconds, brown = false) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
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

function distortion(amount) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.voiceMode = 'off'; // off | sob | scream
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse(ctx, 2.6, 2.4);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(this.reverb).connect(this.master);

    this.white = noiseBuffer(ctx, 2);
    this.brown = noiseBuffer(ctx, 4, true);

    this.startAmbience();

    // SCP-096's voice: positional, muffled through walls
    this.voicePanner = this.makePanner(2.2, 1.25);
    this.voiceMuffle = ctx.createBiquadFilter();
    this.voiceMuffle.type = 'lowpass';
    this.voiceMuffle.frequency.value = 9000;
    this.voiceBus = ctx.createGain();
    this.voiceBus.connect(this.voiceMuffle).connect(this.voicePanner);
    this.voicePanner.connect(this.master);
    this.voicePanner.connect(this.reverbSend);

    this.stepPanner = this.makePanner(2, 1.4);
    this.stepPanner.connect(this.master);

    // tinnitus whine rises while you look at it
    this.whine = ctx.createOscillator();
    this.whine.frequency.value = 3900;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain).connect(this.master);
    this.whine.start();

    // heavy breathing (locker / exhaustion)
    this.breathGain = ctx.createGain();
    this.breathGain.gain.value = 0;
    this.breathGain.connect(this.master);

    this.dread = 0;
    this.heartLoop();
    this.voiceLoop();
    this.breathLoop();
  }

  makePanner(ref, rolloff) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = rolloff;
    p.maxDistance = 80;
    return p;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  startAmbience() {
    const ctx = this.ctx;
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.brown;
    rumble.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = ctx.createGain();
    g.gain.value = 0.22;
    rumble.connect(lp).connect(g).connect(this.master);
    rumble.start();

    for (const [f, v] of [[60, 0.025], [120, 0.012], [180, 0.006]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = v;
      o.connect(og).connect(this.master);
      o.start();
    }
    const buzz = ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.value = 120;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 6;
    const bg = ctx.createGain();
    bg.gain.value = 0.006;
    buzz.connect(bp).connect(bg).connect(this.master);
    buzz.start();

    const clank = () => {
      if (!this.ctx) return;
      if (this.ctx.state === 'running') this.metal(0.12 + Math.random() * 0.12, 120 + Math.random() * 200, this.reverbSend);
      setTimeout(clank, 7000 + Math.random() * 14000);
    };
    setTimeout(clank, 5000);
  }

  noiseBurst(t, dur, freq, q, gain, dest, type = 'bandpass') {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.white;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  tone(t, freq, dur, gain, dest, type = 'sine', endFreq) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  metal(gain = 0.3, base = 300, dest = this.master) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, 0.25, base * 1.6, 6, gain, dest);
    this.tone(t, base, 0.9, gain * 0.5, dest, 'triangle');
    this.tone(t, base * 2.76, 0.6, gain * 0.25, dest, 'sine');
  }

  // ---- player sounds --------------------------------------------------------

  footstep(loud) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, loud ? 0.12 : 0.08, 700, 0.8, loud ? 0.22 : 0.1, this.master, 'lowpass');
    this.tone(t, 90, 0.08, loud ? 0.25 : 0.12, this.master, 'sine', 50);
  }

  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [880, 1320, 1760].forEach((f, i) => this.tone(t + i * 0.09, f, 0.5, 0.12, this.master));
    this.tone(t, 2400, 0.08, 0.05, this.master, 'square');
  }

  denied() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 220, 0.18, 0.12, this.master, 'square');
    this.tone(t + 0.22, 180, 0.3, 0.12, this.master, 'square');
  }

  gate() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 784, 1046].forEach((f, i) => this.tone(t + i * 0.12, f, 0.6, 0.1, this.master));
    this.tone(t + 0.3, 45, 3, 0.4, this.master, 'sawtooth', 35);
    this.noiseBurst(t + 0.3, 3, 200, 0.7, 0.3, this.master, 'lowpass');
  }

  // ---- SCP-096 ----------------------------------------------------------------

  setVoiceListener(camera, scpPos, occluded) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    const p = camera.position;
    const f = camera.getWorldDirection(this._fwd || (this._fwd = camera.position.clone()));
    if (l.positionX) {
      l.positionX.setTargetAtTime(p.x, t, 0.02);
      l.positionY.setTargetAtTime(p.y, t, 0.02);
      l.positionZ.setTargetAtTime(p.z, t, 0.02);
      l.forwardX.setTargetAtTime(f.x, t, 0.02);
      l.forwardY.setTargetAtTime(f.y, t, 0.02);
      l.forwardZ.setTargetAtTime(f.z, t, 0.02);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
    for (const pan of [this.voicePanner, this.stepPanner]) {
      if (pan.positionX) {
        pan.positionX.setTargetAtTime(scpPos.x, t, 0.03);
        pan.positionY.setTargetAtTime(pan === this.voicePanner ? 2 : 0.1, t, 0.03);
        pan.positionZ.setTargetAtTime(scpPos.z, t, 0.03);
      } else pan.setPosition(scpPos.x, 2, scpPos.z);
    }
    this.voiceMuffle.frequency.setTargetAtTime(occluded ? 700 : 9000, t, 0.15);
  }

  scpStep(running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, running ? 0.1 : 0.07, 500, 0.8, running ? 0.6 : 0.12, this.stepPanner, 'lowpass');
    if (running) this.tone(t, 70, 0.1, 0.5, this.stepPanner, 'sine', 40);
  }

  voiceNote(t, f0, dur, gain, vib, fall) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * fall, t + dur);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5 + Math.random() * 3;
    const lg = ctx.createGain();
    lg.gain.value = f0 * vib;
    lfo.connect(lg).connect(o.frequency);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.06, dur * 0.3));
    env.gain.setValueAtTime(gain, t + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [f, q, g] of [[720, 5, 1], [1150, 7, 0.7], [2600, 9, 0.25]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * (0.95 + Math.random() * 0.1);
      bp.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = g;
      o.connect(bp).connect(fg).connect(env);
    }
    env.connect(this.voiceBus);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
    this.noiseBurst(t, dur, 1700, 1.2, gain * 0.5, this.voiceBus);
  }

  /** One phrase of crying; returns its length in seconds. */
  sobPhrase() {
    const t0 = this.ctx.currentTime + 0.05;
    let t = t0;
    const f0 = 250 + Math.random() * 70;
    // ragged inhale
    this.noiseBurst(t, 0.5, 1100, 2, 0.07, this.voiceBus);
    t += 0.45;
    const hics = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < hics; i++) {
      const d = 0.12 + Math.random() * 0.12;
      this.voiceNote(t, f0 * (1.15 + Math.random() * 0.2), d, 0.18, 0.02, 0.8);
      t += d + 0.07 + Math.random() * 0.12;
    }
    if (Math.random() < 0.7) {
      const d = 1 + Math.random() * 1.2;
      this.voiceNote(t, f0 * 1.45, d, 0.22, 0.045, 0.62);
      t += d;
    }
    return t - t0;
  }

  screamPhrase(len) {
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    const base = 430 + Math.random() * 80;
    for (const [o, m] of [[o1, 1], [o2, 1.013]]) {
      o.frequency.setValueAtTime(base * 0.7 * m, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.9 * m, t + 0.35);
      o.frequency.exponentialRampToValueAtTime(base * 1.5 * m, t + len);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 8 + Math.random() * 4;
    const lg = ctx.createGain();
    lg.gain.value = 55;
    lfo.connect(lg);
    lg.connect(o1.frequency);
    lg.connect(o2.frequency);
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortion(60);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.5, t + 0.12);
    env.gain.setValueAtTime(0.5, t + len * 0.8);
    env.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o1.connect(shaper);
    o2.connect(shaper);
    shaper.connect(bp).connect(env).connect(this.voiceBus);
    for (const o of [o1, o2, lfo]) {
      o.start(t);
      o.stop(t + len + 0.05);
    }
    this.noiseBurst(t, len, 2600, 0.9, 0.35, this.voiceBus);
  }

  voiceLoop() {
    if (!this.ctx) return;
    let wait = 400;
    if (this.ctx.state === 'running') {
      if (this.voiceMode === 'sob') wait = (this.sobPhrase() + 1.2 + Math.random() * 2.5) * 1000;
      else if (this.voiceMode === 'scream') {
        const len = 1.4 + Math.random() * 1.2;
        this.screamPhrase(len);
        wait = (len + 0.25 + Math.random() * 0.3) * 1000;
      }
    }
    setTimeout(() => this.voiceLoop(), wait);
  }

  setVoiceMode(mode) {
    if (mode === this.voiceMode) return;
    this.voiceMode = mode;
    if (mode === 'scream' && this.ctx) this.screamPhrase(2.2);
  }

  heartLoop() {
    if (!this.ctx) return;
    const d = this.dread;
    if (this.ctx.state === 'running' && d > 0.08) {
      const t = this.ctx.currentTime;
      const g = 0.15 + d * 0.5;
      this.tone(t, 62, 0.14, g, this.master, 'sine', 38);
      this.tone(t + 0.22, 58, 0.16, g * 0.7, this.master, 'sine', 36);
    }
    const bpm = 55 + d * 105;
    setTimeout(() => this.heartLoop(), 60000 / bpm);
  }

  breathLoop() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.ctx.state === 'running' && this.breathAmount > 0.05) {
      const g = 0.1 * this.breathAmount;
      this.noiseBurst(t, 0.7, 900, 1.5, g, this.master);
      this.noiseBurst(t + 0.9, 0.8, 600, 1.5, g * 0.8, this.master);
    }
    setTimeout(() => this.breathLoop(), this.breathAmount > 0.5 ? 1300 : 2200);
  }

  setDread(d, glimpse, breath) {
    if (!this.ctx) return;
    this.dread = d;
    this.breathAmount = breath;
    this.whineGain.gain.setTargetAtTime(glimpse * glimpse * 0.035, this.ctx.currentTime, 0.1);
  }

  death() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.screamPhrase(1.1);
    this.noiseBurst(t + 0.5, 1.2, 3000, 0.3, 0.9, this.master, 'lowpass');
    this.tone(t + 0.5, 40, 2.5, 0.6, this.master, 'sawtooth', 25);
  }
}
