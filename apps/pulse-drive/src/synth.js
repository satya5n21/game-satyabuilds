// Instruments, and the offline renderer that bounces a song's backing track to an audio buffer.
// The melody is left out on purpose: the player puts it there, one caught note at a time.

import { STEPS, chordAt, hit, layoutTrack } from './tracks.js';

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export function noiseBuffer(ctx, seconds = 2) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function impulse(ctx, seconds, decay) {
  const buf = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** decay;
  }
  return buf;
}

const gainNode = (ctx, value, ...to) => {
  const g = ctx.createGain();
  g.gain.value = value;
  to.forEach((n) => g.connect(n));
  return g;
};

/** Gain envelope that starts and ends at silence, so no voice ever clicks. */
function envelope(ctx, t, peak, attack, decay, dest) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(0, t + attack, decay / 4);
  g.connect(dest);
  return g;
}

function osc(ctx, type, freq, t, end, dest, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(dest);
  o.start(t);
  o.stop(end);
  return o;
}

export function noiseHit(ctx, buf, dest, t, { type = 'highpass', freq = 8000, to = 0, q = 0.7, gain = 0.1, attack = 0.001, decay = 0.05 }) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  s.connect(f).connect(envelope(ctx, t, gain, attack, decay, dest));
  s.start(t, Math.random() * 1.5);
  s.stop(t + attack + decay * 2.2 + 0.02);
}

export function kick(ctx, buf, dest, t, v, k) {
  const e = envelope(ctx, t, v * k.gain, 0.002, k.decay * 1.5, dest);
  const o = osc(ctx, 'sine', k.from, t, t + k.decay * 2.5, e);
  o.frequency.exponentialRampToValueAtTime(k.to, t + 0.075);
  noiseHit(ctx, buf, dest, t, { type: 'bandpass', freq: 3200, q: 0.5, gain: 0.16 * v, decay: 0.014 });
}

export function clap(ctx, buf, dest, t, v) {
  for (const [at, g] of [[0, 0.5], [0.012, 0.6], [0.024, 1]]) {
    noiseHit(ctx, buf, dest, t + at, { type: 'bandpass', freq: 1500, q: 0.9, gain: 0.95 * g * v, decay: at === 0.024 ? 0.2 : 0.016 });
  }
}

export function snare(ctx, buf, dest, t, v) {
  noiseHit(ctx, buf, dest, t, { type: 'highpass', freq: 1700, gain: 0.55 * v, decay: 0.17 });
  const o = osc(ctx, 'triangle', 235, t, t + 0.2, envelope(ctx, t, 0.36 * v, 0.001, 0.13, dest));
  o.frequency.exponentialRampToValueAtTime(165, t + 0.06);
}

function pad(ctx, dest, t, dur, chord, level, cutoff) {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.4;
  f.frequency.setValueAtTime(cutoff * 0.6, t);
  f.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.5);
  f.frequency.linearRampToValueAtTime(cutoff * 0.7, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.09);
  g.gain.setValueAtTime(level, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + 0.3);
  f.connect(g).connect(dest);
  for (const n of chord.notes) {
    osc(ctx, 'sawtooth', mtof(n), t, t + dur + 0.32, f, -8);
    osc(ctx, 'sawtooth', mtof(n), t, t + dur + 0.32, f, 8);
  }
}

function stab(ctx, dest, t, chord, level) {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 2.5;
  f.frequency.setValueAtTime(3400, t);
  f.frequency.exponentialRampToValueAtTime(500, t + 0.16);
  f.connect(envelope(ctx, t, level, 0.003, 0.22, dest));
  for (const n of chord.notes) osc(ctx, 'sawtooth', mtof(n + 12), t, t + 0.4, f, (n % 3) * 6 - 6);
}

function bass(ctx, dest, t, dur, midi, sound) {
  const len = Math.max(0.08, dur * 0.92);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(1, t + 0.006);
  g.gain.setTargetAtTime(0.72, t + 0.01, 0.12);
  g.gain.setTargetAtTime(0, t + len, 0.02);
  g.connect(dest);
  osc(ctx, 'sine', mtof(midi), t, t + len + 0.14, gainNode(ctx, 0.34, g));
  // The octave above carries the line on speakers too small for the sub.
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 3;
  f.frequency.setValueAtTime(sound.bassCut * 2.4, t);
  f.frequency.exponentialRampToValueAtTime(sound.bassCut, t + 0.14);
  f.connect(gainNode(ctx, sound.bassWave === 'triangle' ? 0.3 : 0.15, g));
  osc(ctx, sound.bassWave, mtof(midi + 12), t, t + len + 0.14, f, 5);
  osc(ctx, sound.bassWave, mtof(midi + 12), t, t + len + 0.14, f, -5);
}

/** The melody voice. Used live by the player; shares its sound settings with the song. */
export function lead(ctx, dest, t, midi, dur, sound, v = 1) {
  const L = sound.lead;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.4;
  f.frequency.setValueAtTime(L.cutoff * 1.5, t);
  f.frequency.exponentialRampToValueAtTime(L.cutoff * 0.35, t + 0.1 + L.decay);
  const hold = Math.min(dur, 0.6) * 0.5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(L.gain * v, t + 0.004);
  g.gain.setTargetAtTime(L.gain * v * 0.5, t + 0.01, 0.07);
  g.gain.setTargetAtTime(0, t + hold, L.decay * 0.45);
  f.connect(g).connect(dest);
  const end = t + hold + L.decay * 3;
  osc(ctx, L.wave, mtof(midi), t, end, f, -5);
  osc(ctx, L.wave, mtof(midi), t, end, f, 6);
  osc(ctx, L.sub, mtof(midi), t, end, gainNode(ctx, L.subGain, f));
  osc(ctx, 'sine', mtof(midi + 12), t, end, gainNode(ctx, 0.25, f));
}

const BASS_STEPS = { 0: 0, 3: 3, 4: 4, 5: 7, 7: 10, 8: 12 };

const Offline = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;

/** Records one drum to a buffer, so a hit costs one node instead of a dozen. */
async function sample(sampleRate, seconds, noise, draw) {
  const ctx = new (Offline())(1, Math.ceil(seconds * sampleRate), sampleRate);
  draw(ctx, noise, ctx.destination);
  return ctx.startRendering();
}

async function recordKit(sound, sampleRate) {
  const noise = noiseBuffer(new (Offline())(1, 1, sampleRate));
  const draw = {
    kick: [1, (c, n, d) => kick(c, n, d, 0, 1, sound.kick)],
    clap: [0.7, (c, n, d) => clap(c, n, d, 0, 1)],
    snare: [0.6, (c, n, d) => snare(c, n, d, 0, 1)],
    hat: [0.12, (c, n, d) => noiseHit(c, n, d, 0, { freq: 8000, gain: 0.34, decay: 0.04 })],
    open: [0.35, (c, n, d) => noiseHit(c, n, d, 0, { freq: 6500, gain: 0.38, decay: 0.12 })],
    crash: [3.8, (c, n, d) => noiseHit(c, n, d, 0, { freq: 4500, gain: 0.42, attack: 0.002, decay: 1.7 })],
    boom: [1.8, (c, n, d) => {
      const o = osc(c, 'sine', 95, 0, 1.75, envelope(c, 0, 0.5, 0.004, 1.1, d));
      o.frequency.exponentialRampToValueAtTime(30, 0.9);
    }],
  };
  const names = Object.keys(draw);
  const made = await Promise.all(names.map((k) => sample(sampleRate, draw[k][0], noise, draw[k][1])));
  return { noise, ...Object.fromEntries(names.map((k, i) => [k, made[i]])) };
}

/** Reads a song into a flat list of { t, end, play(bus, t) }. `t` in play is local to its chunk. */
function arrange(track, kit) {
  const { sections, stepDur, duration } = layoutTrack(track);
  const { sound } = track;
  const events = [];
  const kicks = [];
  const add = (t, len, play) => events.push({ t, end: t + len, play });
  const shot = (name, bus, t, v) => add(t, kit[name].duration, (b, at) => {
    const src = b.ctx.createBufferSource();
    src.buffer = kit[name];
    src.connect(gainNode(b.ctx, v, b[bus]));
    src.start(at);
  });

  for (const sec of sections) {
    const n = sec.end - sec.start;
    for (let i = 0; i < n; i++) {
      const t = (sec.start + i) * stepDur;
      const chord = chordAt(sec, i);
      const bar = Math.floor(i / STEPS);
      const s = i % STEPS;
      // The last half bar of a build drops out, so the drop lands in the hole it leaves.
      const breath = sec.roll && bar === sec.bars - 1 && s >= 10;

      const k = breath ? 0 : hit(sec.kick, i);
      if (k) {
        shot('kick', 'drums', t, k);
        kicks.push([t, k]);
      }
      const sn = hit(sec.snare, i);
      if (sn) shot(sn === 1 ? sound.snare : 'snare', 'claps', t, sn === 1 ? 1 : 0.28);
      const h = breath ? 0 : hit(sec.hat, i);
      if (h) shot(h === 1 && s % 4 === 2 ? 'open' : 'hat', 'hats', t, h);
      if (sec.roll && !breath) {
        const every = bar < sec.bars - 2 ? 4 : bar < sec.bars - 1 ? 2 : 1;
        if (i % every === 0) shot('snare', 'claps', t, 0.22 + 0.5 * (i / n));
      }
      if (hit(sec.stab, i)) add(t, 0.45, (b, at) => stab(b.ctx, b.stabs, at, chord, 0.13));
      if (sec.arp && !breath) {
        const c = sec.arp[i % sec.arp.length];
        if (c !== '.') {
          const m = chord.notes[Number(c) % chord.notes.length] + 12;
          const level = 0.13 * (sec.roll ? 0.5 + (0.8 * i) / n : 1);
          add(t, 0.42, (b, at) => {
            const e = envelope(b.ctx, at, level, 0.004, 0.2, b.arps);
            osc(b.ctx, 'triangle', mtof(m), at, at + 0.4, e);
            osc(b.ctx, 'square', mtof(m), at, at + 0.4, gainNode(b.ctx, 0.16, e));
          });
        }
      }
      if (sec.bass) {
        const c = sec.bass[i % sec.bass.length];
        if (c !== '.' && c !== '-') {
          let len = 1;
          while (sec.bass[(i + len) % sec.bass.length] === '-' && len < STEPS && i + len < n) len++;
          const midi = chord.root + BASS_STEPS[c];
          add(t, len * stepDur + 0.15, (b, at) => bass(b.ctx, b.bass, at, len * stepDur, midi, sound));
        }
      }
      // Hold a pad through repeated chords instead of striking it every bar.
      if (s === 0 && sec.pad && !(i > 0 && chordAt(sec, i - STEPS).name === chord.name)) {
        let bars = 1;
        while (i + bars * STEPS < n && chordAt(sec, i + bars * STEPS).name === chord.name) bars++;
        const len = bars * STEPS * stepDur;
        add(t, len + 0.35, (b, at) => pad(b.ctx, b.pads, at, len, chord, 0.085 * sec.pad, sound.padCut));
      }
    }
    if (sec.riser) {
      const len = Math.min(sec.t1 - sec.t0, 4 * STEPS * stepDur);
      add(sec.t1 - len, len, (b, at) => {
        const src = b.ctx.createBufferSource();
        src.buffer = kit.noise;
        src.loop = true;
        const f = b.ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 1.6;
        f.frequency.setValueAtTime(350, at);
        f.frequency.exponentialRampToValueAtTime(7500, at + len);
        const g = b.ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.34, at + len - 0.02);
        g.gain.linearRampToValueAtTime(0, at + len);
        src.connect(f).connect(g).connect(b.drums);
        src.start(at);
        src.stop(at + len + 0.02);
      });
    }
    if (sec.drop) {
      shot('crash', 'claps', sec.t0, 1);
      shot('boom', 'drums', sec.t0, 1);
    } else if (sec.index > 0) shot('crash', 'claps', sec.t0, 0.35);
  }
  // Let the last chord ring instead of stopping dead.
  const last = sections[sections.length - 1];
  add(duration, 1, (b, at) => pad(b.ctx, b.pads, at, 0.6, chordAt(last, last.end - last.start - 1), 0.07, 900));
  return { events, kicks };
}

/** The mixing desk. Everything in it is linear, so chunks can be mixed apart and added up. */
function desk(ctx, track, room) {
  const { sound, layout } = track;
  const out = gainNode(ctx, 0.72, ctx.destination);
  const drums = gainNode(ctx, 0.8, out);
  const ducked = gainNode(ctx, 1, out);
  const music = gainNode(ctx, 0.9, ducked);

  const verb = ctx.createConvolver();
  verb.buffer = room;
  verb.connect(gainNode(ctx, 0.5, ducked));

  const echoL = ctx.createDelay(2);
  const echoR = ctx.createDelay(2);
  echoL.delayTime.value = echoR.delayTime.value = layout.stepDur * sound.delaySteps;
  const pan = (v, to) => {
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    p.connect(to);
    return p;
  };
  echoL.connect(pan(-0.6, music));
  echoR.connect(pan(0.6, music));
  echoL.connect(gainNode(ctx, 0.5, echoR));
  echoR.connect(gainNode(ctx, 0.5, echoL));
  const echo = gainNode(ctx, 0.35, echoL);

  return {
    ctx, drums, ducked,
    bass: gainNode(ctx, 0.5, ducked),
    pads: gainNode(ctx, 1, music, gainNode(ctx, 0.5, verb)),
    stabs: gainNode(ctx, 1, music, echo, gainNode(ctx, 0.3, verb)),
    arps: gainNode(ctx, 1, music, echo, gainNode(ctx, 0.25, verb)),
    claps: gainNode(ctx, 1, drums, gainNode(ctx, 0.16, verb)),
    hats: pan(0.18, drums),
  };
}

const CHUNK_BARS = 2;
const RING = 1.8; // seconds of echo and room kept after a chunk's last sound

/**
 * Bounces a song's backing track. Resolves to { buffer, gain } with gain levelling loudness.
 *
 * A browser spends time on every voice for the full length of a render, even while it is silent,
 * so one pass over a whole song takes most of a minute. Short overlapping chunks, several at a
 * time, bring that down to a few seconds.
 */
export async function renderTrack(track, sampleRate = 44100) {
  const { stepDur, duration } = layoutTrack(track);
  const kit = await recordKit(track.sound, sampleRate);
  const { events, kicks } = arrange(track, kit);
  const room = impulse(new (Offline())(2, 1, sampleRate), 1.3, 2.2);
  const total = Math.ceil((duration + RING) * sampleRate);
  const mix = [new Float32Array(total), new Float32Array(total)];

  const span = CHUNK_BARS * STEPS * stepDur;
  const chunks = [];
  for (const e of events) (chunks[Math.floor(e.t / span + 1e-6)] ??= []).push(e);
  const jobs = Object.entries(chunks);

  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [index, list] = job;
      const from = Math.round(index * span * sampleRate); // start on a whole sample
      const t0 = from / sampleRate;
      const end = Math.max(...list.map((e) => e.end)) + RING;
      const length = Math.min(total - from, Math.ceil((end - t0) * sampleRate));
      const ctx = new (Offline())(2, length, sampleRate);
      const bus = desk(ctx, track, room);
      for (const [t, v] of kicks) {
        if (t < t0 - 0.5 || t > end) continue;
        bus.ducked.gain.setTargetAtTime(1 - (1 - track.sound.duck) * v, Math.max(0, t - t0 - 0.004), 0.004);
        bus.ducked.gain.setTargetAtTime(1, Math.max(0.004, t - t0 + 0.035), 0.085);
      }
      for (const e of list) e.play(bus, Math.max(0, e.t - t0));
      const part = await ctx.startRendering();
      for (let ch = 0; ch < 2; ch++) {
        const src = part.getChannelData(ch);
        const dst = mix[ch];
        for (let i = 0; i < src.length; i++) dst[from + i] += src[i];
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, Math.max(2, navigator.hardwareConcurrency || 4)) }, work));

  // Soft clip: keeps the kick loud without letting peaks through. Then measure loudness.
  const buffer = new AudioBuffer({ length: total, numberOfChannels: 2, sampleRate });
  const top = Math.tanh(1.6);
  let sum = 0;
  let count = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = mix[ch];
    for (let i = 0; i < total; i++) {
      const v = Math.tanh(d[i] * 1.6) / top;
      d[i] = v;
      if (v > 0.02 || v < -0.02) {
        sum += v * v;
        count++;
      }
    }
    buffer.copyToChannel(d, ch);
  }
  const rms = Math.sqrt(sum / Math.max(1, count));
  return { buffer, rms, gain: Math.min(1.4, 0.2 / Math.max(0.05, rms)) };
}
