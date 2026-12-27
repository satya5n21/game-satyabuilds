/**
 * Packs the recorded sounds the user chose on the listening page into one small file for the game.
 * `node tools/build-sounds.ts`. Needs ffmpeg and the packs in assets-raw/sounds. Writes public/assets/sounds.{mp3,json}.
 */
import { spawnSync } from 'node:child_process';
import { statSync, writeFileSync } from 'node:fs';
import { type ClipFile, MARK } from '../src/audio/recorded.ts';
import { RATE, buildBank } from '../src/audio/synth.ts';
import { GROUPS, mix, peak, punch, read, soften } from './sound-cuts.ts';

/** Chosen by the user on 26 December 2026. Everything absent here stays generated; the alarm was kept on purpose. */
const PICKS: Record<string, string> = {
  'shot:ar6': 'A', 'shot:vesk9': 'A', 'shot:brack12': 'A', 'shot:tarnp9': 'B', 'far:ar6': 'A', 'far:vesk9': 'A', 'far:brack12': 'A', 'far:tarnp9': 'A',
  'mech:magOut': 'B', 'mech:magIn': 'A', 'mech:bolt': 'A', 'mech:pumpBack': 'A', 'mech:pumpForward': 'B', 'mech:shell': 'A',
  'step:hard': 'A', 'step:metal': 'A', 'step:wood': 'B', 'step:soft': 'A', 'step:gravel': 'A',
  'impact:stone': 'A', 'impact:metal': 'A', 'impact:wood': 'A', glass: 'A', plate: 'A', doorOpen: 'B', doorClose: 'B', lock: 'B',
  rain: 'B', hum: 'A', plant: 'A', generator: 'A', lift: 'B',
};
/** Loops that play all the time, and machines that run once for as long as their generated version did. */
const STEADY = ['rain', 'hum', 'plant'], RUNS = ['generator', 'lift'];
/** No clip may peak above this in the game before its own volume is applied. */
const TOP = 1.3;
const S = (t: number): number => Math.round(t * RATE), rms = (s: Float32Array): number => Math.sqrt(s.reduce((n, v) => n + v * v, 0) / s.length);

/** Folds the end into the start, so that the loop has no seam. */
const seamless = (s: Float32Array, fade: number): Float32Array => { const n = s.length - fade; return Float32Array.from({ length: n }, (_, i) => (i < fade ? s[i] * Math.sqrt(i / fade) + s[n + i] * Math.sqrt(1 - i / fade) : s[i])); };
const run = (s: Float32Array, len: number): Float32Array => Float32Array.from({ length: len }, (_, i) => s[i % s.length] * Math.min(1, i / S(0.5), (len - i) / S(0.6)));
/** The crack of a shot, which walls do not change, and the echo after it, which only open streets give. The echo fades faster than recorded, because holding the peaks down raised it. */
const crack = (i: number): number => { const t = (i / RATE - 0.1) / 0.25; return t <= 0 ? 1 : t >= 1 ? 0 : 0.5 + 0.5 * Math.cos(t * Math.PI); };

/** Raises a sound and holds its peaks at the ceiling, looking 1.5 ms ahead and letting go over 6 ms. Real shots are nearly all peak and would seem weak without it. */
const press = (s: Float32Array, up: number): Float32Array => {
  const ahead = S(0.0015), back = Math.exp(-1 / (0.006 * RATE)), need = s.map((v) => Math.min(1, TOP / Math.max(1e-9, Math.abs(v * up)))), low = new Float32Array(s.length); let g = 1;
  for (let i = 0; i < s.length; i++) { let m = 1; for (let j = i; j <= Math.min(s.length - 1, i + ahead); j++) m = Math.min(m, need[j]); g = Math.min(m, 1 - (1 - g) * back); low[i] = g; }
  // Ease into each dip instead of stepping.
  let a = 0; const eased = low.map((_, i) => { a += low[Math.min(s.length - 1, i)] - (i >= ahead ? low[i - ahead] : 0); return a / Math.min(i + 1, ahead); });
  return s.map((v, i) => v * up * Math.min(eased[i], need[i]));
};
const db = (a: number, b: number): number => 20 * Math.log10(a / b);

const bank = buildBank(), clips: [key: string, sound: Float32Array, gain: number, steady: boolean][] = [], rows = GROUPS.flatMap(([, r]) => r);
for (const [key, pick] of Object.entries(PICKS)) {
  const row = rows.find((r) => r.key === key)!, was = bank.get(key)!, now = row.echo ? was.map((t) => mix(t, bank.get(row.echo!)![0], row.dull ? 0.6 : 1)) : was, steady = STEADY.includes(key);
  let takes = row.options[pick].map(([f, a, b]) => read(key === 'rain' ? [f, 0, 18] : [f, a, b])).map((t) => (row.dull ? soften(t, row.dull) : t));
  if (key === 'rain') takes = takes.map((t) => seamless(t, S(2)));
  if (RUNS.includes(key)) takes = takes.map((t) => run(t, was[0].length));
  const loud = steady || RUNS.includes(key) ? rms : punch, want = Math.max(...now.map(loud)); let k = Math.min(want / Math.max(...takes.map(loud)), TOP / Math.max(...takes.map(peak)));
  if (row.echo) { // Each shot on its own, so that no take is weaker than the others.
    takes = takes.map((t) => { let up = TOP / peak(t), out = t; for (let n = 0; n < 64; n++, up *= 1.06) { out = press(t, up); if (punch(out) >= want * (key.startsWith('shot:') ? 0.85 : 0.8)) break; } return out; }); k = 1;
  }
  const off = db(k * Math.max(...takes.map(loud)), want); if (row.echo || Math.abs(off) > 1.5) console.log(`${key} ${off.toFixed(1)} dB against the generated sound`);
  if (key.startsWith('shot:')) for (const t of takes) { clips.push([key, t.slice(0, S(0.36)).map((v, i) => v * crack(i)), k, false]); clips.push([row.echo!, t.map((v, i) => v * (1 - crack(i)) * Math.exp(-Math.max(0, i / RATE - 0.25) / 0.4)), k, false]); }
  else for (const t of takes) clips.push([key, t, k, steady]);
}

// One file: a click to find the start by, whatever silence a decoder adds, then the clips with gaps between them.
const GAP = S(0.05), file: ClipFile = { length: 0, clips: {} }; let at = S(0.5);
const spots = clips.map(([, s]) => { const p = at + GAP; at = p + s.length + GAP; return p; }), all = new Float32Array(at + S(0.2)); file.length = all.length;
for (let i = -3; i <= 3; i++) all[MARK + i] = 0.9 * (1 - Math.abs(i) / 4);
clips.forEach(([key, s, k, steady], n) => {
  const up = 0.9 / peak(s); for (let i = steady ? -GAP : 0; i < s.length + (steady ? GAP : 0); i++) all[spots[n] + i] = s[(i + s.length) % s.length] * up;
  (file.clips[key] ??= []).push([spots[n] - MARK, s.length, Number((k / up).toFixed(4))]);
});
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', 'public/assets/sounds.mp3'], { input: Buffer.from(all.buffer) });
if (r.status !== 0) throw new Error(String(r.stderr));
writeFileSync('public/assets/sounds.json', JSON.stringify(file));
console.log(`${clips.length} clips for ${Object.keys(file.clips).length} sounds, ${(all.length / RATE).toFixed(0)} s, ${(statSync('public/assets/sounds.mp3').size / 1e6).toFixed(2)} MB`);
