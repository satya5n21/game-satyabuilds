// All music and effects are synthesised here. Only the announcer is recorded (site/audio, made with Kokoro).
let ctx, out, music, noise, scream, creakAt = 0, song = null, beat = 0, nextAt = 0;
let muted = false;
try { muted = localStorage.getItem('p27-muted') === '1'; } catch { /* storage blocked */ }
const voices = {};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// Note numbers per eighth note; 0 is a rest. All tunes are original.
const SONGS = {
  aim: { bpm: 104, wave: 'triangle', lead: [64, 0, 67, 0, 64, 0, 63, 0, 64, 0, 67, 0, 71, 70, 69, 0], bass: [40, 0, 47, 0, 40, 0, 47, 0], vol: 0.09, stab: 0 },
  party: { bpm: 150, wave: 'sawtooth', lead: [72, 72, 76, 79, 0, 79, 76, 72, 74, 74, 77, 81, 0, 81, 77, 74, 71, 74, 79, 83, 0, 83, 79, 74, 72, 76, 79, 84, 0, 79, 84, 0],
    bass: [48, 0, 43, 0, 48, 0, 43, 0, 50, 0, 45, 0, 50, 0, 45, 0, 43, 0, 50, 0, 43, 0, 50, 0, 48, 0, 43, 0, 48, 0, 43, 0], vol: 0.09, stab: 1 },
  dance: { bpm: 126, wave: 'square', lead: [69, 0, 69, 72, 0, 71, 69, 0, 76, 0, 74, 72, 0, 71, 72, 0, 65, 0, 65, 69, 0, 72, 69, 0, 64, 0, 68, 71, 0, 76, 74, 71],
    bass: [33, 45, 33, 45, 33, 45, 33, 45, 33, 45, 33, 45, 33, 45, 33, 45, 29, 41, 29, 41, 29, 41, 29, 41, 28, 40, 28, 40, 28, 40, 28, 40], vol: 0.07, stab: 2 } };

function env(node, at, peak, len, attack = 0.005) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  node.connect(g); node.start(at); node.stop(at + len + 0.02); return g;
}
function tone(freq, to, len, vol, type = 'sine', at = ctx.currentTime, dest = out) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
  env(o, at, vol, len).connect(dest);
}
function hiss(len, vol, freq, type = 'lowpass', at = ctx.currentTime, attack = 0.005, dest = out) {
  const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = Math.random();
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; env(s, at, vol, len, attack).connect(f).connect(dest);
}
function schedule() {
  if (!song || ctx.state !== 'running') return;
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.03;
  while (nextAt < ctx.currentTime + 0.25) {
    const s = SONGS[song], n = s.lead[beat % s.lead.length], b = s.bass[beat % s.bass.length], len = 30 / s.bpm;
    if (n) { tone(hz(n), hz(n), len * 1.1, s.vol, s.wave, nextAt, music); if (s.stab === 1) tone(hz(n - 12), hz(n - 12), len, s.vol * 0.7, 'square', nextAt, music); }
    if (b) tone(hz(b), hz(b), len * 1.2, 0.2, 'triangle', nextAt, music);
    if (s.stab === 1 && beat % 2) hiss(0.05, 0.12, 5000, 'highpass', nextAt, 0.002, music);
    if (s.stab === 2) { if (beat % 2 === 0) tone(130, 45, 0.16, 0.4, 'sine', nextAt, music); else hiss(0.06, 0.12, 6000, 'highpass', nextAt, 0.002, music); }
    beat++; nextAt += len;
  }
}

export const audio = {
  get muted() { return muted; },
  setMuted(v) { muted = v; try { localStorage.setItem('p27-muted', v ? '1' : '0'); } catch { /* storage blocked */ } if (ctx) out.gain.setTargetAtTime(v ? 0 : 0.8, ctx.currentTime, 0.02); },
  // Must be called from a click or key press.
  unlock() {
    if (ctx) { if (!document.hidden) ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8;
    const squash = ctx.createDynamicsCompressor(); out.connect(squash).connect(ctx.destination);
    music = ctx.createGain(); music.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    setInterval(schedule, 90);
    document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
    for (const id of ['rich', 'love', 'famous', 'dead', 'married', 'baby', 'travel', 'denied'])
      fetch(`./audio/${id}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => { voices[id] = b; }).catch(() => {});
  },
  song(name) { if (!ctx) return; if (song !== name) { song = name; beat = 0; nextAt = ctx.currentTime + 0.05; music.gain.cancelScheduledValues(ctx.currentTime); music.gain.setTargetAtTime(name ? 1 : 0, ctx.currentTime, 0.02); } },
  say(id, delay = 0) {
    if (!ctx || !voices[id]) return; const at = ctx.currentTime + delay, s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 1.5; s.buffer = voices[id]; s.connect(g).connect(out); s.start(at);
    if (song) { music.gain.setTargetAtTime(0.35, at, 0.08); music.gain.setTargetAtTime(1, at + s.buffer.duration, 0.3); }
  },
  creak(p) { if (!ctx || ctx.currentTime < creakAt) return; creakAt = ctx.currentTime + 0.07; tone(120 + p * 260, 150 + p * 330, 0.07, 0.05 + p * 0.05, 'sawtooth'); },
  twang() { if (!ctx) return; tone(340, 80, 0.4, 0.35, 'triangle'); hiss(0.3, 0.25, 900, 'bandpass'); },
  screamStart() {
    if (!ctx) return; audio.screamStop();
    const o = ctx.createOscillator(), wob = ctx.createOscillator(), wg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 600; wob.frequency.value = 9; wg.gain.value = 26; wob.connect(wg).connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 2.2; g.gain.value = 0.0001; g.gain.setTargetAtTime(0.3, ctx.currentTime, 0.04);
    o.connect(f).connect(g).connect(out); o.start(); wob.start(); scream = { o, wob, g };
  },
  screamPitch(speed, slow) { if (scream) { scream.o.frequency.setTargetAtTime((380 + speed * 0.42) * (slow ? 0.6 : 1), ctx.currentTime, 0.05); } },
  screamStop() { if (!scream) return; const s = scream; scream = null; s.g.gain.cancelScheduledValues(ctx.currentTime); s.g.gain.setTargetAtTime(0, ctx.currentTime, 0.025); s.o.stop(ctx.currentTime + 0.2); s.wob.stop(ctx.currentTime + 0.2); },
  bonk() { if (!ctx) return; tone(520, 180, 0.16, 0.4, 'square'); },
  thud() { if (!ctx) return; tone(160, 50, 0.2, 0.6); hiss(0.1, 0.25, 700); },
  teeter() { if (!ctx) return; for (let i = 0; i < 7; i++) tone(500 + (i % 2) * 90, 520 + (i % 2) * 90, 0.12, 0.14, 'triangle', ctx.currentTime + i * 0.18); },
  gulp() { if (!ctx) return; tone(500, 90, 0.25, 0.5); tone(120, 320, 0.12, 0.4, 'sine', ctx.currentTime + 0.25); },
  boom(size) { if (!ctx) return; hiss(0.7 * size, 0.28, 420); hiss(0.6, 0.05, 4500, 'highpass', ctx.currentTime + 0.12); tone(90, 35, 0.35, 0.3); },
  cheer() { if (!ctx) return; const t = ctx.currentTime; hiss(3.6, 0.3, 1300, 'bandpass', t, 0.25); hiss(3.2, 0.2, 2300, 'bandpass', t, 0.4); for (let i = 0; i < 5; i++) tone(700 + Math.random() * 500, 1300 + Math.random() * 500, 0.35, 0.05, 'triangle', t + Math.random() * 1.4); },
  aww() { if (!ctx) return; tone(330, 311, 0.3, 0.2, 'sawtooth'); tone(277, 150, 0.8, 0.2, 'sawtooth', ctx.currentTime + 0.32); },
  stamp() { if (!ctx) return; tone(110, 40, 0.25, 0.8); hiss(0.08, 0.5, 1800); },
};
