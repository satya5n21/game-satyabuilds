// All sound is synthesised with Web Audio, so there are no audio files to load.
const rand = (a, b) => a + Math.random() * (b - a);
const midiHz = (n) => 440 * Math.pow(2, (n - 69) / 12);

const REVERB_WET = { small: 0.32, medium: 0.5, huge: 0.8 };

// Dreamy progression: Dmaj9, Bm9, Gmaj9, A6sus.
const CHORDS = [
  [50, 57, 61, 64, 66],
  [47, 54, 57, 61, 62],
  [43, 50, 57, 59, 66],
  [45, 52, 57, 59, 62],
];
const BELLS = [74, 76, 78, 81, 83, 86, 88, 90];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.under = 0;
    this.floatAmt = 0;
    this.musicLevel = 0.45;
  }

  start(settings) {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 20000;
    this.lowpass.Q.value = 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.3;
    this.master.connect(this.lowpass);
    this.lowpass.connect(comp);
    comp.connect(ctx.destination);

    this.amb = this.gain(1, this.master);
    this.sfx = this.gain(1, this.master);
    this.music = this.gain(0.4, this.master);

    this.white = this.noiseBuffer('white', 3);
    this.brown = this.noiseBuffer('brown', 5);

    this.reverbSend = ctx.createGain();
    this.reverbs = {};
    for (const [name, secs, decay] of [
      ['small', 1.4, 3.2],
      ['medium', 2.8, 2.6],
      ['huge', 6.0, 2.0],
    ]) {
      const conv = ctx.createConvolver();
      conv.buffer = this.impulse(secs, decay);
      const wet = this.gain(name === 'medium' ? REVERB_WET.medium : 0, this.master);
      this.reverbSend.connect(conv);
      conv.connect(wet);
      this.reverbs[name] = wet;
    }
    this.musicVerb = ctx.createConvolver();
    this.musicVerb.buffer = this.impulse(5.5, 2.2);
    this.musicVerb.connect(this.gain(0.9, this.music));

    this.startAmbience();
    this.nextChord = ctx.currentTime + 1.5;
    this.chordIndex = 0;
    this.nextBell = ctx.currentTime + 7;
    this.setVolumes(settings);
    this.setCozy(settings.cozy);
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // ---- building blocks -----------------------------------------------------

  gain(v, dest) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }

  noiseBuffer(kind, secs) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  // Stereo noise with an exponential tail that darkens over time, like a warm tiled room.
  impulse(secs, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const a = 0.85 - 0.75 * t;
        y += a * (Math.random() * 2 - 1 - y);
        d[i] = y * Math.pow(1 - t, decay) * (i < ctx.sampleRate * 0.008 ? 0 : 1);
      }
    }
    return buf;
  }

  loop(buffer) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.loopStart = 0;
    s.start(0, Math.random() * buffer.duration);
    return s;
  }

  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  lfo(freq, depth, param) {
    const o = this.ctx.createOscillator();
    o.frequency.value = freq;
    const g = this.gain(depth);
    o.connect(g);
    g.connect(param);
    o.start();
    return o;
  }

  // Output stage for one-shot voices: optional pan, then to a bus and the room reverb.
  out(node, { pan = 0, send = 0.3, bus = this.sfx } = {}) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p);
    p.connect(bus);
    if (send > 0) p.connect(this.gain(send, this.reverbSend));
  }

  noiseHit({ buffer = this.white, type = 'bandpass', freq = 1000, q = 0.7, attack = 0.005, decay = 0.2, gain = 0.2, delay = 0, pan, send = 0.35, sweepTo }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rand(0.85, 1.15);
    const f = this.filter(type, freq, q);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f);
    f.connect(g);
    this.out(g, { pan: pan ?? rand(-0.15, 0.15), send });
    src.start(t, rand(0, buffer.duration - 1));
    src.stop(t + attack + decay + 0.05);
  }

  // Like noiseHit but with a linear fade-in and a rounded tail, so there is no click at the start.
  softHit({ buffer = this.white, type = 'lowpass', freq = 400, q = 0.3, attack = 0.02, decay = 0.12, gain = 0.05, delay = 0, pan = 0, send = 0.04 }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = this.filter(type, freq, q);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setTargetAtTime(0, t + attack, decay / 3);
    src.connect(f);
    f.connect(g);
    this.out(g, { pan, send });
    src.start(t, rand(0, buffer.duration - 1));
    src.stop(t + attack + decay * 2.5);
  }

  tone({ type = 'sine', freq = 440, to, glide = 0.05, attack = 0.005, decay = 0.3, gain = 0.1, delay = 0, pan = 0, send = 0.3, bus }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + glide);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g);
    this.out(g, { pan, send, bus });
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  // ---- ambience ------------------------------------------------------------

  startAmbience() {
    const lap = this.loop(this.brown);
    const lapF = this.filter('bandpass', 420, 0.6);
    this.lapGain = this.gain(0.32);
    lap.connect(lapF);
    lapF.connect(this.lapGain);
    this.lapGain.connect(this.amb);
    this.lapGain.connect(this.gain(0.35, this.reverbSend));
    this.lfo(0.11, 0.14, this.lapGain.gain);
    this.lfo(0.047, 0.08, this.lapGain.gain);
    this.lfo(0.07, 120, lapF.frequency);

    const trickle = this.loop(this.white);
    const trF = this.filter('bandpass', 2600, 2.5);
    const trG = this.gain(0.018);
    trickle.connect(trF);
    trF.connect(trG);
    trG.connect(this.amb);
    trG.connect(this.gain(0.5, this.reverbSend));
    this.lfo(0.23, 0.014, trG.gain);

    this.humGain = this.gain(1, this.amb);
    for (const [f, v] of [
      [55, 0.009],
      [110, 0.004],
    ]) {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      o.connect(this.gain(v, this.humGain));
      o.start();
    }
    const hiss = this.loop(this.brown);
    const hissF = this.filter('lowpass', 150, 0.5);
    hiss.connect(hissF);
    hissF.connect(this.gain(0.1, this.humGain));

    const near = this.loop(this.brown);
    const nearF = this.filter('bandpass', 800, 0.8);
    this.floatGain = this.gain(0);
    near.connect(nearF);
    nearF.connect(this.floatGain);
    this.floatGain.connect(this.amb);

    const rumble = this.loop(this.brown);
    const rumbleF = this.filter('lowpass', 260, 0.5);
    this.uwGain = this.gain(0);
    rumble.connect(rumbleF);
    rumbleF.connect(this.uwGain);
    this.uwGain.connect(this.master);
  }

  setFountain(x, y, z) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.5;
    panner.rolloffFactor = 1.3;
    panner.maxDistance = 90;
    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = y;
      panner.positionZ.value = z;
    } else panner.setPosition(x, y, z);
    const a = this.loop(this.white);
    const af = this.filter('bandpass', 1500, 0.45);
    const b = this.loop(this.brown);
    const bf = this.filter('lowpass', 700, 0.5);
    a.connect(af);
    af.connect(this.gain(0.22, panner));
    b.connect(bf);
    bf.connect(this.gain(0.5, panner));
    panner.connect(this.amb);
    panner.connect(this.gain(0.6, this.reverbSend));
  }

  setListener(pos, forward, up) {
    if (!this.ready) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(forward.x, t, 0.02);
      l.forwardY.setTargetAtTime(forward.y, t, 0.02);
      l.forwardZ.setTargetAtTime(forward.z, t, 0.02);
      l.upX.setTargetAtTime(up.x, t, 0.02);
      l.upY.setTargetAtTime(up.y, t, 0.02);
      l.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  setReverb(name) {
    if (!this.ready || this.reverbName === name) return;
    this.reverbName = name;
    const t = this.ctx.currentTime;
    for (const [k, wet] of Object.entries(this.reverbs)) wet.gain.setTargetAtTime(k === name ? REVERB_WET[k] : 0, t, 0.7);
  }

  // u: 0 above water, 1 head under. f: 0..1 floating (ears half in the water).
  setImmersion(u, f) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const freqU = 20000 * Math.pow(480 / 20000, u);
    const freqF = 20000 * Math.pow(2200 / 20000, f * 0.7);
    this.lowpass.frequency.setTargetAtTime(Math.min(freqU, freqF), t, 0.06);
    this.uwGain.gain.setTargetAtTime(u * 0.35, t, 0.1);
    this.floatGain.gain.setTargetAtTime(f * 0.12, t, 0.4);
  }

  setVolumes(s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.05);
    this.amb.gain.setTargetAtTime(s.ambience, t, 0.05);
    this.music.gain.setTargetAtTime(s.music * 0.8, t, 0.05);
    this.musicLevel = s.music;
  }

  setCozy(on) {
    if (!this.humGain) return;
    this.humGain.gain.setTargetAtTime(on ? 0.2 : 1, this.ctx.currentTime, 0.5);
  }

  // ---- one-shots -----------------------------------------------------------

  drip(pan, distance) {
    const v = 1 / (1 + distance * 0.22);
    const f0 = rand(1100, 2100);
    this.tone({ freq: f0, to: f0 * 0.33, glide: 0.07, attack: 0.003, decay: 0.12, gain: 0.16 * v, pan, send: 0.9, bus: this.amb });
    if (Math.random() < 0.5) this.tone({ freq: f0 * 0.5, to: f0 * 0.2, glide: 0.05, attack: 0.003, decay: 0.08, gain: 0.05 * v, pan, send: 0.9, bus: this.amb, delay: 0.02 });
  }

  step(type, intensity = 1) {
    const k = Math.min(1.3, Math.max(0.5, intensity));
    if (type === 'tile') {
      // A bare foot on damp tile, kept quiet and rounded: a dark heel press that rolls onto the
      // toes, with a breath of wet skin. Every layer fades in over ~20 ms (see softHit), because a
      // fast attack is what makes repeated steps sound like knocking.
      this.leftFoot = !this.leftFoot;
      const pan = (this.leftFoot ? -0.08 : 0.08) + rand(-0.03, 0.03);
      const g = k * rand(0.75, 1.0);
      const d = rand(0, 0.025); // a little timing looseness so the rhythm never feels mechanical
      this.softHit({ freq: rand(300, 420), attack: rand(0.018, 0.026), decay: rand(0.1, 0.13), gain: 0.06 * g, delay: d, pan, send: 0.04 });
      this.softHit({ freq: rand(480, 620), attack: 0.022, decay: 0.08, gain: 0.025 * g, delay: d + rand(0.06, 0.09), pan, send: 0.03 });
      this.softHit({ type: 'bandpass', freq: rand(1000, 1400), q: 0.5, attack: 0.03, decay: 0.07, gain: 0.004 * g, delay: d + 0.01, pan, send: 0.03 });
    } else if (type === 'splash') {
      // Ankle-deep water: a soft slosh as the foot pushes through, then a faint fizz. Slow fades,
      // low reverb: the old version here (a 6 ms burst at 1.3 kHz) was the loudest knock.
      const pan = rand(-0.1, 0.1);
      const g = k * rand(0.75, 1.0);
      const d = rand(0, 0.03);
      this.softHit({ freq: rand(260, 340), attack: 0.03, decay: 0.14, gain: 0.03 * g, delay: d, pan, send: 0.05 });
      this.softHit({ type: 'bandpass', freq: rand(650, 950), q: 0.4, attack: rand(0.035, 0.05), decay: rand(0.15, 0.2), gain: 0.035 * g, delay: d, pan, send: 0.08 });
      this.softHit({ type: 'highpass', freq: rand(2400, 3000), q: 0.4, attack: 0.06, decay: 0.18, gain: 0.005 * g, delay: d + 0.04, pan, send: 0.08 });
    } else {
      // Deeper wading: a slow, heavy slosh of water around the legs.
      const g = k * rand(0.8, 1.0);
      this.softHit({ buffer: this.brown, freq: 700, attack: 0.09, decay: 0.35, gain: 0.12 * g, pan: rand(-0.1, 0.1), send: 0.12 });
      this.softHit({ type: 'bandpass', freq: rand(420, 560), q: 0.5, attack: 0.1, decay: 0.3, gain: 0.02 * g, delay: 0.03, send: 0.1 });
    }
  }

  stroke(underwater) {
    this.noiseHit({ freq: 450, q: 0.9, attack: 0.09, decay: 0.5, gain: underwater ? 0.1 : 0.12, sweepTo: 1300, send: 0.35 });
    if (!underwater) this.noiseHit({ type: 'highpass', freq: 3000, attack: 0.05, decay: 0.3, gain: 0.03, delay: 0.15, send: 0.4 });
  }

  splash(strength) {
    const s = Math.min(2, Math.max(0.2, strength));
    this.noiseHit({ type: 'lowpass', freq: 2800, attack: 0.005, decay: 0.45 + 0.3 * s, gain: 0.22 * s, send: 0.5 });
    this.noiseHit({ type: 'highpass', freq: 3800, attack: 0.02, decay: 0.6, gain: 0.07 * s, delay: 0.05, send: 0.5 });
    this.tone({ freq: 75, to: 40, glide: 0.25, attack: 0.005, decay: 0.3, gain: 0.12 * s, send: 0.2 });
    if (s > 0.9) this.bubbles();
  }

  bubbles() {
    const n = 4 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const f = rand(350, 750);
      this.tone({ freq: f, to: f * rand(1.8, 2.6), glide: rand(0.03, 0.07), attack: 0.004, decay: 0.06, gain: 0.04, delay: rand(0, 0.8), pan: rand(-0.4, 0.4), send: 0.4 });
    }
  }

  land(impact, depth) {
    if (depth > 0.02) this.splash(Math.min(1, impact / 4) + depth * 0.3);
    else {
      // Both feet land together: a soft low body thud under the usual step.
      this.step('tile', 1.3);
      this.softHit({ freq: 240, attack: 0.02, decay: 0.16, gain: 0.1, send: 0.06 });
    }
  }

  squeak() {
    if (!this.ready) return;
    const ctx = this.ctx;
    for (const [delay, base] of [
      [0, 1150],
      [0.24, 980],
    ]) {
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.35, t + 0.06);
      o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.18);
      const vib = ctx.createOscillator();
      vib.frequency.value = 28;
      const vg = this.gain(35);
      vib.connect(vg);
      vg.connect(o.frequency);
      const f = this.filter('bandpass', 1900, 2.5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(f);
      f.connect(g);
      this.out(g, { send: 0.35 });
      o.start(t);
      vib.start(t);
      o.stop(t + 0.25);
      vib.stop(t + 0.25);
    }
  }

  chime(count = 3) {
    const notes = [74, 78, 81, 86, 90];
    for (let i = 0; i < count; i++) this.bell(midiHz(notes[i % notes.length]), 0.05, 0.35 + i * 0.13);
  }

  bell(freq, gain, delay = 0) {
    this.tone({ freq, attack: 0.004, decay: 2.8, gain, delay, send: 0.8 });
    this.tone({ freq: freq * 2.76, attack: 0.002, decay: 1.2, gain: gain * 0.22, delay, send: 0.6 });
  }

  // ---- music ---------------------------------------------------------------

  playChord(notes, t) {
    const ctx = this.ctx;
    for (const n of notes) {
      const f = midiHz(n);
      const lp = this.filter('lowpass', 1100, 0.3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.018, t + 4);
      g.gain.setValueAtTime(0.018, t + 8);
      g.gain.linearRampToValueAtTime(0, t + 14);
      lp.connect(g);
      g.connect(this.music);
      g.connect(this.musicVerb);
      for (const [type, cents] of [
        ['triangle', -5],
        ['sine', 5],
      ]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        o.detune.value = cents;
        o.connect(lp);
        o.start(t);
        o.stop(t + 14.2);
      }
    }
  }

  update() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (this.nextChord < now - 1) this.nextChord = now + 0.5;
    if (this.nextBell < now - 1) this.nextBell = now + 2;
    if (this.musicLevel < 0.01) return;
    if (now > this.nextChord - 0.1) {
      this.playChord(CHORDS[this.chordIndex % CHORDS.length], this.nextChord);
      this.chordIndex++;
      this.nextChord += 10;
    }
    if (now > this.nextBell) {
      const f = midiHz(BELLS[Math.floor(Math.random() * BELLS.length)]);
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      const g = this.ctx.createGain();
      const t = now + 0.05;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.025, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
      o.connect(g);
      g.connect(this.music);
      g.connect(this.musicVerb);
      o.start(t);
      o.stop(t + 3.6);
      this.nextBell = now + rand(3.5, 9);
    }
  }
}
