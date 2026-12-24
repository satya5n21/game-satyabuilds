import { Rng } from '../core/rng.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { SurfaceDef } from '../data/surfaces.ts';
import type { Callout, MechSound } from '../sim/events.ts';

/**
 * Every sound in the game, generated as plain sample arrays. Nothing here touches the browser, so the
 * tests can check levels and lengths in Node.
 */
export const RATE = 44100;
export type Samples = Float32Array;

const make = (seconds: number): Samples => new Float32Array(Math.ceil(seconds * RATE));
const pole = (hz: number): number => 1 - Math.exp((-2 * Math.PI * Math.min(hz, RATE * 0.45)) / RATE);

interface NoiseOptions { attack?: number; hiEnd?: number; hold?: number }

/** Adds a burst of noise between `lo` and `hi` Hz that fades with time constant `tau`. */
function hiss(o: Samples, r: Rng, at: number, tau: number, amp: number, lo: number, hi: number, q: NoiseOptions = {}): void {
  const start = Math.floor(at * RATE), attack = (q.attack ?? 0.0004) * RATE, hold = (q.hold ?? 0) * RATE, n = Math.min(o.length - start, Math.ceil(tau * RATE * 7 + attack + hold));
  const h = pole(lo);
  let a = 0, b = 0, c = 0, d = 0, k = pole(hi);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, i - attack - hold) / RATE;
    if (q.hiEnd !== undefined && i % 32 === 0) k = pole(q.hiEnd + (hi - q.hiEnd) * Math.exp(-t / (tau * 0.7)));
    const x = r.next() * 2 - 1;
    a += (x - a) * k; b += (a - b) * k; c += (b - c) * h; d += (b - c - d) * h;
    o[start + i] += (b - c - d) * amp * Math.min(1, i / attack) * Math.exp(-t / tau);
  }
}

/** Adds a sine that glides from `f0` to `f1` and fades. */
function thump(o: Samples, at: number, f0: number, f1: number, tau: number, amp: number, glide = 0.35): void {
  const s = Math.floor(at * RATE), n = Math.min(o.length - s, Math.ceil(tau * RATE * 7));
  let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / RATE; ph += (2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / (tau * glide)))) / RATE; o[s + i] += Math.sin(ph) * amp * Math.exp(-t / tau) * Math.min(1, i / 30); }
}

/** Adds struck-metal partials. */
function ring(o: Samples, r: Rng, at: number, freqs: number[], tau: number, amp: number): void {
  const s = Math.floor(at * RATE);
  freqs.forEach((f, j) => {
    const t = tau * (1 - (j / freqs.length) * 0.6), n = Math.min(o.length - s, Math.ceil(t * RATE * 6)), w = (2 * Math.PI * f * r.range(0.985, 1.015)) / RATE, a = (amp / (1 + j * 0.5)), p = r.next() * 6;
    for (let i = 0; i < n; i++) o[s + i] += Math.sin(w * i + p) * a * Math.exp(-i / RATE / t) * Math.min(1, i / 12);
  });
}

/** A metal part closing or sliding. */
function clack(o: Samples, r: Rng, at: number, amp: number, pitch: number, tau = 0.012): void {
  hiss(o, r, at, tau * 0.45, amp * 1.3, 1200 * pitch, 9000);
  ring(o, r, at, [820 * pitch, 1460 * pitch, 2330 * pitch, 3710 * pitch], tau * 1.6, amp * 0.32);
  thump(o, at, 260 * pitch, 150 * pitch, tau * 1.4, amp * 0.45);
}
const slide = (o: Samples, r: Rng, at: number, len: number, amp: number, lo: number, hi: number): void => hiss(o, r, at, len * 0.35, amp, lo, hi, { attack: len * 0.35, hold: len * 0.2 });

function finish(o: Samples, peak: number, drive = 0): Samples {
  let m = 1e-6;
  if (drive) for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * drive);
  for (const v of o) m = Math.max(m, Math.abs(v));
  const fade = Math.min(o.length, Math.floor(0.012 * RATE));
  for (let i = 0; i < o.length; i++) o[i] *= (peak / m) * (i > o.length - fade ? (o.length - i) / fade : 1);
  return o;
}

// ---- Weapons ----------------------------------------------------------------------------------------------------

interface ShotVoice { crack: number; crackTau: number; body: number; bodyTau: number; hi: number; hiEnd: number; mid: [amp: number, lo: number, hi: number, tau: number]; low: [amp: number, f0: number, f1: number, tau: number]; drive: number; dur: number; action: [at: number, amp: number, pitch: number][]; tail: number; size: number }

const SHOT: Record<WeaponId, ShotVoice> = {
  // Sharp and hard, with the bolt audible behind it.
  ar6: { crack: 1.5, crackTau: 0.0045, body: 1.1, bodyTau: 0.045, hi: 7800, hiEnd: 700, mid: [0.9, 700, 2300, 0.026], low: [1.25, 175, 52, 0.075], drive: 2.3, dur: 0.34, action: [[0.028, 0.09, 1.25], [0.062, 0.12, 0.95]], tail: 1, size: 1 },
  // Light and fast, more mechanism than blast.
  vesk9: { crack: 0.9, crackTau: 0.003, body: 0.75, bodyTau: 0.026, hi: 6200, hiEnd: 1100, mid: [0.95, 1000, 3100, 0.017], low: [0.75, 215, 88, 0.04], drive: 1.9, dur: 0.22, action: [[0.02, 0.2, 1.5], [0.046, 0.22, 1.2]], tail: 0.6, size: 0.7 },
  // A deep, wide blast.
  brack12: { crack: 1.1, crackTau: 0.007, body: 1.6, bodyTau: 0.095, hi: 5200, hiEnd: 320, mid: [0.8, 380, 1300, 0.05], low: [2, 125, 36, 0.15], drive: 2.6, dur: 0.62, action: [], tail: 1.35, size: 1.35 },
  // A dry snap.
  tarnp9: { crack: 1.25, crackTau: 0.0035, body: 0.85, bodyTau: 0.032, hi: 6800, hiEnd: 850, mid: [1.15, 850, 2500, 0.02], low: [0.85, 230, 78, 0.05], drive: 2.1, dur: 0.26, action: [[0.03, 0.12, 1.7], [0.052, 0.12, 1.45]], tail: 0.7, size: 0.75 },
};

function shot(v: ShotVoice, r: Rng): Samples {
  const o = make(v.dur), j = (): number => r.range(0.92, 1.08);
  hiss(o, r, 0, v.crackTau * j(), v.crack * 2.4, 2400, 17000, { attack: 0.0001 });
  hiss(o, r, 0.0006, v.bodyTau * j(), v.body * 2, 110, v.hi * j(), { hiEnd: v.hiEnd });
  hiss(o, r, 0.001, v.mid[3], v.mid[0] * 2, v.mid[1] * j(), v.mid[2] * j());
  thump(o, 0, v.low[1] * j(), v.low[2] * j(), v.low[3], v.low[0]);
  for (const [at, amp, pitch] of v.action) clack(o, r, at * j(), amp, pitch * j(), 0.01);
  return finish(o, 0.95, v.drive);
}

/** What comes back from streets and buildings. */
function outdoorTail(v: ShotVoice, r: Rng): Samples {
  const o = make(1.9);
  for (const [at, amp] of [[0.05, 0.5], [0.094, 0.62], [0.152, 0.45], [0.235, 0.4], [0.33, 0.26], [0.47, 0.2], [0.66, 0.12]]) hiss(o, r, at * r.range(0.93, 1.07), 0.035 + at * 0.16, amp * 1.4, 160, 2600 - at * 2400, { attack: 0.004 + at * 0.02 });
  hiss(o, r, 0.02, 0.3 * v.size, 0.55, 70, 1300, { attack: 0.03, hiEnd: 260 });
  thump(o, 0.02, 72, 40, 0.24 * v.size, 0.3);
  return finish(o, 0.5 * v.tail);
}

function indoorTail(v: ShotVoice, r: Rng): Samples {
  const o = make(0.75);
  for (let i = 0; i < 26; i++) { const at = 0.004 + (i / 26) ** 1.6 * 0.24; hiss(o, r, at, 0.018, 0.9 * Math.exp(-at * 9), 200, 4200 - at * 9000, { attack: 0.001 }); }
  hiss(o, r, 0.004, 0.11 * v.size, 0.8, 120, 2600, { attack: 0.005, hiEnd: 500 });
  return finish(o, 0.62 * v.tail);
}

/** The same shot heard from far away: rounded off and mostly low. */
function distantShot(v: ShotVoice, r: Rng): Samples {
  const o = make(1.5);
  hiss(o, r, 0, 0.03, 0.8, 180, 1500, { attack: 0.003 });
  hiss(o, r, 0.01, 0.16 * v.size, 0.9, 60, 800, { attack: 0.006, hiEnd: 200 });
  hiss(o, r, 0.13, 0.22, 0.32, 90, 620, { attack: 0.05 });
  thump(o, 0, v.low[1] * 0.6, v.low[2], v.low[3] * 1.5, 0.7);
  return finish(o, 0.7);
}

// ---- Handling ---------------------------------------------------------------------------------------------------

const MECH: Record<MechSound, (r: Rng) => Samples> = {
  magOut: (r) => { const o = make(0.3); clack(o, r, 0, 0.5, 1.5, 0.008); slide(o, r, 0.02, 0.12, 0.7, 900, 5200); clack(o, r, 0.11, 0.35, 0.8); return finish(o, 0.5); },
  magIn: (r) => { const o = make(0.32); slide(o, r, 0, 0.07, 0.5, 900, 4600); clack(o, r, 0.075, 1, 0.72, 0.016); clack(o, r, 0.105, 0.55, 1.6, 0.008); return finish(o, 0.62); },
  bolt: (r) => { const o = make(0.34); slide(o, r, 0, 0.06, 0.8, 1300, 7000); clack(o, r, 0.06, 0.7, 1.05, 0.014); slide(o, r, 0.12, 0.04, 0.5, 1300, 7000); clack(o, r, 0.16, 1.1, 0.88, 0.02); return finish(o, 0.66); },
  boltLock: (r) => { const o = make(0.14); clack(o, r, 0, 1, 1.35, 0.012); return finish(o, 0.4); },
  pumpBack: (r) => { const o = make(0.24); slide(o, r, 0, 0.09, 0.9, 700, 4200); clack(o, r, 0.075, 1.1, 0.62, 0.02); return finish(o, 0.72); },
  pumpForward: (r) => { const o = make(0.26); slide(o, r, 0, 0.07, 0.8, 800, 4800); clack(o, r, 0.06, 1.3, 0.74, 0.022); clack(o, r, 0.085, 0.5, 1.4, 0.008); return finish(o, 0.76); },
  shell: (r) => { const o = make(0.22); slide(o, r, 0, 0.06, 0.6, 600, 3200); clack(o, r, 0.055, 0.8, 0.8, 0.014); hiss(o, r, 0.07, 0.02, 0.4, 300, 1500); return finish(o, 0.48); },
  dry: (r) => { const o = make(0.09); clack(o, r, 0, 1, 1.9, 0.007); return finish(o, 0.42); },
  selector: (r) => { const o = make(0.07); clack(o, r, 0, 1, 2.3, 0.005); return finish(o, 0.28); },
  draw: (r) => { const o = make(0.32); slide(o, r, 0, 0.16, 0.7, 300, 2800); clack(o, r, 0.14, 0.22, 1.1); return finish(o, 0.3); },
  holster: (r) => { const o = make(0.28); slide(o, r, 0, 0.16, 0.7, 250, 2200); return finish(o, 0.25); },
  rustle: (r) => { const o = make(0.42); slide(o, r, 0, 0.14, 0.6, 400, 3600); slide(o, r, 0.16, 0.16, 0.8, 350, 3000); return finish(o, 0.24); },
  magTap: (r) => { const o = make(0.3); clack(o, r, 0.02, 0.6, 1.7, 0.007); clack(o, r, 0.17, 0.7, 1.2, 0.01); return finish(o, 0.32); },
  bandage: (r) => { const o = make(2.3); hiss(o, r, 0.05, 0.05, 1, 1500, 8000, { attack: 0.03 }); for (let i = 0; i < 6; i++) slide(o, r, 0.45 + i * 0.29, 0.2, 0.6, 700, 4200); return finish(o, 0.34); },
  medkit: (r) => { const o = make(3.4); for (let i = 0; i < 34; i++) hiss(o, r, 0.05 + i * 0.011, 0.004, 0.8, 1800, 8000); clack(o, r, 0.62, 0.8, 1.8, 0.008); clack(o, r, 1.15, 0.7, 2.2, 0.006); hiss(o, r, 1.18, 0.35, 0.35, 2600, 8000, { attack: 0.05 }); slide(o, r, 2.5, 0.35, 0.5, 400, 3000); return finish(o, 0.36); },
  search: (r) => { const o = make(0.9); slide(o, r, 0, 0.2, 0.6, 300, 2600); clack(o, r, 0.24, 0.4, 0.9); slide(o, r, 0.36, 0.22, 0.7, 350, 3000); clack(o, r, 0.66, 0.3, 1.3); return finish(o, 0.3); },
  open: (r) => { const o = make(0.35); clack(o, r, 0, 0.8, 0.8, 0.012); slide(o, r, 0.03, 0.14, 0.6, 400, 3400); clack(o, r, 0.18, 0.4, 1.2); return finish(o, 0.4); },
  pickup: (r) => { const o = make(0.32); slide(o, r, 0, 0.1, 0.6, 350, 3200); clack(o, r, 0.09, 0.6, 1); clack(o, r, 0.15, 0.4, 1.4); return finish(o, 0.44); },
};

// ---- World ------------------------------------------------------------------------------------------------------

const STEP: Record<SurfaceDef['step'], (r: Rng) => Samples> = {
  hard: (r) => { const o = make(0.2); thump(o, 0, 150 * r.range(0.9, 1.1), 72, 0.024, 0.9); hiss(o, r, 0.001, 0.009, 0.9, 900, 5200); hiss(o, r, 0.03, 0.028, 0.5, 700, 3800, { attack: 0.012 }); return finish(o, 0.5); },
  metal: (r) => { const o = make(0.42); const f = r.range(0.9, 1.12); thump(o, 0, 170 * f, 88, 0.035, 0.7); ring(o, r, 0, [312 * f, 538 * f, 871 * f, 1390 * f, 2210 * f], 0.1, 0.42); hiss(o, r, 0, 0.008, 0.7, 1200, 6500); return finish(o, 0.52); },
  wood: (r) => { const o = make(0.26); const f = r.range(0.88, 1.12); thump(o, 0, 195 * f, 104 * f, 0.042, 1.1); ring(o, r, 0, [236 * f, 402 * f], 0.034, 0.42); hiss(o, r, 0, 0.009, 0.5, 600, 3400); return finish(o, 0.52); },
  soft: (r) => { const o = make(0.24); thump(o, 0, 108, 58, 0.026, 0.7); hiss(o, r, 0.002, 0.034, 0.9, 240, 1900, { attack: 0.008 }); return finish(o, 0.36); },
  gravel: (r) => { const o = make(0.28); thump(o, 0, 115, 62, 0.022, 0.5); for (let i = 0; i < 22; i++) hiss(o, r, r.next() ** 1.4 * 0.14, 0.004, r.range(0.4, 1), 1100, 7500); return finish(o, 0.48); },
};

const IMPACT: Record<SurfaceDef['hole'] | 'flesh' | 'plate', (r: Rng) => Samples> = {
  stone: (r) => { const o = make(0.4); hiss(o, r, 0, 0.012, 1.4, 900, 9500); hiss(o, r, 0.004, 0.05, 0.6, 400, 4200); thump(o, 0, 260, 120, 0.018, 0.6); for (let i = 0; i < 7; i++) hiss(o, r, 0.06 + r.next() * 0.26, 0.004, 0.22, 1800, 8500); return finish(o, 0.6); },
  metal: (r) => { const o = make(0.55); const f = r.range(0.8, 1.3); hiss(o, r, 0, 0.006, 1.2, 1500, 12000); ring(o, r, 0, [610 * f, 1120 * f, 1890 * f, 2960 * f, 4310 * f], 0.13, 0.5); return finish(o, 0.62); },
  wood: (r) => { const o = make(0.24); hiss(o, r, 0, 0.012, 1.1, 500, 5200); thump(o, 0, 330, 160, 0.026, 1); hiss(o, r, 0.02, 0.03, 0.35, 1100, 5000); return finish(o, 0.58); },
  glass: (r) => { const o = make(0.3); hiss(o, r, 0, 0.006, 1, 2600, 14000); ring(o, r, 0, [3100, 4700, 6900], 0.03, 0.4); return finish(o, 0.45); },
  none: (r) => { const o = make(0.2); hiss(o, r, 0, 0.024, 1, 220, 2200); thump(o, 0, 140, 70, 0.025, 0.8); return finish(o, 0.45); },
  flesh: (r) => { const o = make(0.2); thump(o, 0, 210 * r.range(0.9, 1.1), 84, 0.032, 1.1); hiss(o, r, 0, 0.015, 0.9, 260, 2300); return finish(o, 0.6); },
  plate: (r) => { const o = make(0.3); thump(o, 0, 240, 110, 0.03, 0.8); hiss(o, r, 0, 0.007, 1, 1200, 7500); ring(o, r, 0, [940, 1630, 2480], 0.04, 0.42); return finish(o, 0.6); },
};

function ricochet(r: Rng): Samples {
  const o = make(0.7), f = r.range(1500, 2900);
  let p = 0;
  for (let i = 0; i < o.length; i++) { const t = i / RATE; p += (2 * Math.PI * f * (1 - t * 0.62)) / RATE; o[i] += (Math.sin(p) + Math.sin(p * 2.01) * 0.3) * Math.exp(-t * 6.5) * Math.min(1, t / 0.012) * (0.75 + Math.sin(t * 190) * 0.25); }
  return finish(o, 0.3);
}

function whiz(r: Rng): Samples {
  const o = make(0.3);
  hiss(o, r, 0.012, 0.0035, 2.2, 1900, 15000, { attack: 0.0001 });
  hiss(o, r, 0, 0.04, 0.9, 900, 6500 * r.range(0.8, 1.2), { attack: 0.012, hiEnd: 1300 });
  return finish(o, 0.7);
}

function glassBreak(r: Rng): Samples {
  const o = make(1.25);
  hiss(o, r, 0, 0.03, 1.5, 1800, 14000);
  for (let i = 0; i < 46; i++) { const at = r.next() ** 2 * 0.85, f = r.range(2300, 7800); ring(o, r, at, [f, f * 1.52, f * 2.1], 0.035, 0.34 * Math.exp(-at * 1.6)); }
  for (let i = 0; i < 16; i++) hiss(o, r, 0.2 + r.next() * 0.6, 0.006, 0.4, 2600, 12000);
  return finish(o, 0.72);
}

function door(r: Rng, open: boolean): Samples {
  const o = make(0.75);
  if (open) { clack(o, r, 0, 0.8, 0.95, 0.014); }
  let p = 0;
  for (let i = 0; i < 0.5 * RATE; i++) { const t = i / RATE, f = 210 + Math.sin(t * 9) * 45 + t * 120; p += f / RATE; const e = Math.sin(Math.min(1, t / 0.5) * Math.PI) ** 2; o[i + 1300] += ((p % 1) * 2 - 1) * 0.055 * e * (0.5 + 0.5 * Math.sin(t * 260)); }
  hiss(o, r, 0.05, 0.12, 0.2, 200, 1100, { attack: 0.12 });
  if (!open) { thump(o, 0.36, 120, 62, 0.05, 1.1); clack(o, r, 0.38, 0.8, 0.8, 0.018); }
  return finish(o, 0.55);
}

function casing(r: Rng, shell: boolean): Samples {
  const o = make(0.5);
  let at = 0, a = 1, gap = r.range(0.07, 0.11);
  for (let i = 0; i < 5; i++) {
    if (shell) { thump(o, at, 640 * r.range(0.9, 1.1), 420, 0.012, a * 0.7); hiss(o, r, at, 0.005, a * 0.6, 700, 3600); } else { const f = r.range(3900, 5200); ring(o, r, at, [f, f * 1.47, f * 2.13], 0.028, a * 0.6); hiss(o, r, at, 0.002, a * 0.5, 4000, 14000); }
    at += gap; gap *= 0.62; a *= 0.55;
  }
  return finish(o, 0.3);
}

const plateRing = (r: Rng, centre: boolean): Samples => { const o = make(1.3), f = centre ? 1.32 : 1; hiss(o, r, 0, 0.005, 1, 1500, 11000); ring(o, r, 0, [742 * f, 1187 * f, 2009 * f, 3120 * f, 4570 * f], centre ? 0.42 : 0.26, 0.6); return finish(o, 0.62); };
const land = (r: Rng): Samples => { const o = make(0.32); thump(o, 0, 130, 46, 0.055, 1.3); hiss(o, r, 0, 0.022, 0.8, 300, 3200); slide(o, r, 0.03, 0.14, 0.4, 500, 3000); return finish(o, 0.68); };
const vault = (r: Rng): Samples => { const o = make(0.55); slide(o, r, 0, 0.2, 0.8, 300, 2700); thump(o, 0.06, 150, 80, 0.035, 0.7); slide(o, r, 0.22, 0.22, 0.7, 350, 3100); return finish(o, 0.42); };
const breath = (r: Rng): Samples => { const o = make(0.95); hiss(o, r, 0, 0.12, 0.7, 500, 2500, { attack: 0.16 }); hiss(o, r, 0.42, 0.15, 0.9, 300, 1700, { attack: 0.1 }); return finish(o, 0.3); };
const heart = (): Samples => { const o = make(0.5); thump(o, 0, 62, 42, 0.05, 1); thump(o, 0.17, 54, 38, 0.045, 0.7); return finish(o, 0.55); };

/** Steady wind that loops without a seam. */
function wind(r: Rng): Samples {
  const n = 9 * RATE, x = RATE, raw = new Float32Array(n + x), o = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / RATE, k = pole(240 + 170 * Math.sin(t * 0.7) * Math.sin(t * 0.31 + 1) + 90 * Math.sin(t * 1.9));
    a += (r.next() * 2 - 1 - a) * k; b += (a - b) * k; c += (b - c) * 0.004; raw[i] = (b - c) * (0.72 + 0.28 * Math.sin(t * 0.52 + 0.8));
  }
  for (let i = 0; i < n; i++) { const w = i < x ? i / x : 1; o[i] = raw[i] * Math.sqrt(w) + (i < x ? raw[n + i] * Math.sqrt(1 - w) : 0); }
  let m = 0; for (const v of o) m = Math.max(m, Math.abs(v));
  return o.map((v) => (v / m) * 0.6);
}

/** Mains hum of a building with a few lamps still on. */
function hum(r: Rng): Samples {
  const o = make(2);
  for (const [f, a] of [[50, 0.5], [100, 1], [200, 0.36], [300, 0.2], [600, 0.06]]) { const p = r.next() * 6; for (let i = 0; i < o.length; i++) o[i] += Math.sin((2 * Math.PI * f * i) / RATE + p) * a; }
  let m = 0; for (const v of o) m = Math.max(m, Math.abs(v));
  return o.map((v) => (v / m) * 0.4);
}

/** Rain on asphalt and roofs, without a seam. */
function rain(r: Rng): Samples {
  const n = 7 * RATE, x = RATE, raw = new Float32Array(n + x), o = new Float32Array(n); let a = 0, b = 0, c = 0; const k = pole(6500), h = pole(500);
  for (let i = 0; i < raw.length; i++) { a += (r.next() * 2 - 1 - a) * k; b += (a - b) * h; c += (Math.abs(r.next()) > 0.9985 ? 1 : 0) - c * 0.02; raw[i] = (a - b) * (0.75 + Math.min(0.9, c * 0.6)); }
  for (let i = 0; i < n; i++) { const w = i < x ? i / x : 1; o[i] = raw[i] * Math.sqrt(w) + (i < x ? raw[n + i] * Math.sqrt(1 - w) : 0); }
  let m = 0; for (const v of o) m = Math.max(m, Math.abs(v));
  return o.map((v) => (v / m) * 0.5);
}
/** Deep plant noise under the ground: fans, water and something else. */
function plant(r: Rng): Samples {
  const o = make(8), n = o.length; let a = 0, b = 0;
  for (const [f, g, w] of [[41, 0.8, 0.125], [55, 0.5, 0.25], [82.5, 0.4, 0.375], [123.75, 0.16, 0.125], [330, 0.03, 0.5]]) { const F = Math.round(f * 8) / 8, p = r.next() * 6; for (let i = 0; i < n; i++) { const t = i / RATE; o[i] += Math.sin(2 * Math.PI * F * t + p) * g * (0.65 + 0.35 * Math.sin(2 * Math.PI * w * t)); } }
  const k = pole(420), air = new Float32Array(n + RATE); for (let i = 0; i < air.length; i++) { a += (r.next() * 2 - 1 - a) * k; b += (a - b) * 0.004; air[i] = (a - b) * 1.6; }
  for (let i = 0; i < n; i++) { const w = i < RATE ? i / RATE : 1; o[i] += air[i] * Math.sqrt(w) + (i < RATE ? air[n + i] * Math.sqrt(1 - w) : 0); }
  let m = 0; for (const v of o) m = Math.max(m, Math.abs(v));
  return o.map((v) => (v / m) * 0.5);
}
const motor = (r: Rng, len: number, hz: number, start: boolean): Samples => { const o = make(len); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE, up = start ? Math.min(1, t / 1.1) : 1, f = hz * (0.35 + 0.65 * up); ph += f / RATE; o[i] += (Math.sin(ph * 6.283) + 0.5 * Math.sin(ph * 12.566) + 0.35 * Math.sign(Math.sin(ph * 3.1416))) * 0.4 * Math.min(1, t * 6) * Math.min(1, (len - t) * 2.2); } for (let t = 0.05; t < len - 0.4; t += start ? 0.09 : 0.24) clack(o, r, t, 0.16, r.range(0.4, 0.6), 0.012); hiss(o, r, 0, len * 0.3, 0.25, 120, 1500, { attack: 0.3 }); return finish(o, 0.62); };
/** Two-tone horn, six seconds. */
const siren = (): Samples => { const o = make(6); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE, f = 430 + 190 * Math.min(1, (t % 1.5) / 0.9); ph += f / RATE; o[i] = Math.tanh(Math.sin(ph * 6.283) * 2.2 + 0.4 * Math.sin(ph * 12.566)) * Math.min(1, t * 8) * Math.min(1, (6 - t) * 1.5) * (t % 1.5 > 1.36 ? 0.1 : 1); } return finish(o, 0.6); };
const squelch = (r: Rng, len: number): Samples => { const o = make(len); hiss(o, r, 0, len * 0.4, 1, 900, 3400, { attack: 0.004, hold: len * 0.4 }); clack(o, r, 0, 0.5, 1.9, 0.004); clack(o, r, len - 0.03, 0.6, 1.7, 0.004); return finish(o, 0.4); };

/** Impulse responses for the two reverbs. */
export function impulse(kind: 'room' | 'street', r: Rng): [Samples, Samples] {
  const side = (): Samples => {
    const o = make(kind === 'room' ? 0.8 : 1.7);
    if (kind === 'room') { hiss(o, r, 0.003, 0.13, 1, 180, 5200, { attack: 0.002, hiEnd: 1100 }); for (let i = 0; i < 14; i++) o[Math.floor(r.range(0.003, 0.06) * RATE)] += r.range(-0.7, 0.7); }
    else { for (let i = 0; i < 9; i++) hiss(o, r, 0.06 + i * r.range(0.05, 0.085), 0.02 + i * 0.008, 0.8 * Math.exp(-i * 0.3), 200, 2800 - i * 220, { attack: 0.004 }); hiss(o, r, 0.05, 0.32, 0.22, 150, 1500, { attack: 0.05 }); }
    return finish(o, 0.7);
  };
  return [side(), side()];
}

// ---- Voices -----------------------------------------------------------------------------------------------------

type Phone = { f: [number, number, number]; voiced: number; noise?: [amp: number, lo: number, hi: number]; stop?: boolean; dur: number; amp: number };
const V = (a: number, b: number, c: number, dur = 0.12): Phone => ({ f: [a, b, c], voiced: 1, dur, amp: 1 });
const PHONES: Record<string, Phone> = {
  a: V(760, 1150, 2500), e: V(530, 1780, 2500), i: V(300, 2250, 2950), o: V(560, 880, 2420), u: V(330, 900, 2250), A: V(650, 1220, 2450, 0.1), I: V(400, 1950, 2550, 0.09), E: V(500, 1380, 1750, 0.12),
  m: { f: [270, 1000, 2100], voiced: 0.8, dur: 0.06, amp: 0.42 }, n: { f: [280, 1500, 2400], voiced: 0.8, dur: 0.05, amp: 0.42 }, N: { f: [280, 1900, 2500], voiced: 0.8, dur: 0.07, amp: 0.4 },
  l: { f: [360, 1200, 2600], voiced: 0.9, dur: 0.05, amp: 0.65 }, r: { f: [340, 1180, 1560], voiced: 0.9, dur: 0.05, amp: 0.65 }, w: { f: [310, 720, 2200], voiced: 0.9, dur: 0.05, amp: 0.6 }, v: { f: [300, 1200, 2300], voiced: 0.7, noise: [0.12, 2500, 8000], dur: 0.05, amp: 0.5 },
  s: { f: [400, 1600, 2600], voiced: 0, noise: [0.3, 4200, 11000], dur: 0.09, amp: 1 }, S: { f: [400, 1600, 2600], voiced: 0, noise: [0.34, 2000, 7000], dur: 0.09, amp: 1 }, f: { f: [400, 1300, 2500], voiced: 0, noise: [0.17, 1800, 9000], dur: 0.07, amp: 1 }, h: { f: [600, 1300, 2500], voiced: 0.1, noise: [0.18, 700, 4500], dur: 0.05, amp: 1 },
  t: { f: [450, 1800, 2700], voiced: 0, noise: [0.5, 2800, 9500], stop: true, dur: 0.065, amp: 1 }, k: { f: [400, 1700, 2300], voiced: 0, noise: [0.5, 1200, 5200], stop: true, dur: 0.07, amp: 1 }, p: { f: [400, 900, 2300], voiced: 0, noise: [0.4, 400, 3400], stop: true, dur: 0.065, amp: 1 },
  d: { f: [350, 1700, 2600], voiced: 0.5, noise: [0.2, 2400, 7500], stop: true, dur: 0.05, amp: 0.8 }, g: { f: [320, 1900, 2300], voiced: 0.5, noise: [0.2, 1000, 4000], stop: true, dur: 0.055, amp: 0.8 }, b: { f: [320, 900, 2200], voiced: 0.5, noise: [0.12, 300, 2400], stop: true, dur: 0.05, amp: 0.8 },
  ' ': { f: [500, 1400, 2400], voiced: 0, dur: 0.045, amp: 0 },
};

/** What each callout says, as shown in captions, and how the synthetic voice pronounces it. */
export const LINES: Record<Callout, { text: string; say: string; pitch: number; loud: number }> = {
  suspicious: { text: 'What was that?', say: 'wAt wAs dat', pitch: 118, loud: 0.55 }, nothing: { text: 'Nothing here.', say: 'nAfIN hir', pitch: 104, loud: 0.5 },
  contact: { text: 'Contact!', say: 'kaantaakt', pitch: 172, loud: 1 }, lost: { text: 'Lost visual!', say: 'laast vISuAl', pitch: 142, loud: 0.8 },
  searching: { text: 'Check the corners.', say: 'tSek dA kornErs', pitch: 122, loud: 0.65 }, reloading: { text: 'Reloading!', say: 'riloodIN', pitch: 160, loud: 0.95 },
  flanking: { text: 'Going around!', say: 'gooIN Araaund', pitch: 156, loud: 0.95 }, covering: { text: 'Covering!', say: 'kAAvErIN', pitch: 152, loud: 0.9 },
  advancing: { text: 'Push up!', say: 'puuS AAp', pitch: 164, loud: 1 }, hit: { text: "I'm hit!", say: 'aaIm hIIt', pitch: 186, loud: 1 },
  manDown: { text: 'Man down!', say: 'maan daaun', pitch: 178, loud: 1 }, retreat: { text: 'Falling back!', say: 'foolIN baak', pitch: 168, loud: 1 },
  suppressed: { text: 'Taking fire!', say: 'teekIN faaIr', pitch: 170, loud: 1 }, giveUp: { text: 'Must have moved on.', say: 'mAst av muuvd on', pitch: 108, loud: 0.5 },
  body: { text: 'Body here!', say: 'baadi hiir', pitch: 158, loud: 0.9 },
  radio: { text: 'Need support, send help!', say: 'niid sAppoort send help', pitch: 162, loud: 0.9 }, alarm: { text: 'Hit the alarm!', say: 'hIt di Alaarm', pitch: 174, loud: 1 },
  pushing: { text: 'Moving up!', say: 'muuvIN AAp', pitch: 128, loud: 1 }, chatter: { text: 'Talking quietly', say: 'nAfIN An dA reedio tAnaait', pitch: 108, loud: 0.45 },
};

/** Formant synthesis: a stand-in for recorded voices. */
export function speak(line: Callout, seed: number): Samples {
  const { say, pitch, loud } = LINES[line], r = new Rng(seed), phones = [...say].map((c) => PHONES[c]), total = phones.reduce((s, p) => s + p.dur, 0) + 0.12, o = make(total), rate = r.range(0.92, 1.08), P = pitch * r.range(0.9, 1.1);
  const y1 = [0, 0, 0], y2 = [0, 0, 0], f = [...phones[0].f], hiN = [0, 0];
  let t0 = 0, idx = 0, ph = 0, amp = 0, voiced = 0, jitter = 1;
  for (let i = 0; i < o.length; i++) {
    const t = (i / RATE) * rate;
    while (idx < phones.length - 1 && t > t0 + phones[idx].dur) { t0 += phones[idx].dur; idx++; }
    const p = phones[idx], q = (t - t0) / p.dur, ended = q > 1, closed = p.stop && q < 0.55, near = 1 - Math.exp(-1 / (RATE * 0.014));
    for (let k = 0; k < 3; k++) f[k] += (p.f[k] - f[k]) * near;
    amp += ((ended || closed ? 0 : p.amp) - amp) * (1 - Math.exp(-1 / (RATE * 0.007))); voiced += ((ended || closed ? 0 : p.voiced) - voiced) * near;
    // Shouts start high and fall.
    const hz = P * (1.14 - 0.34 * Math.min(1, t / total)) * jitter;
    ph += hz / RATE; if (ph >= 1) { ph -= 1; jitter = 1 + (r.next() - 0.5) * 0.045 * (1 + loud); }
    const glottal = ph < 0.62 ? Math.sin((ph / 0.62) * Math.PI) ** 2 - 0.35 : -0.35 - (ph > 0.62 && ph < 0.68 ? 1.1 * loud : 0), white = r.next() * 2 - 1, src = glottal * voiced + white * 0.05 * voiced * (1 + loud);
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const bw = [90, 120, 190][k] * (1 + loud * 0.4), R = Math.exp((-Math.PI * bw) / RATE), y = src * (1 - R) * 2.2 + 2 * R * Math.cos((2 * Math.PI * f[k]) / RATE) * y1[k] - R * R * y2[k];
      y2[k] = y1[k]; y1[k] = y; s += y * [1, 0.85 + loud * 0.4, 0.42 + loud * 0.3][k] * 9;
    }
    if (p.noise && !ended && !closed) { hiN[0] += (white - hiN[0]) * pole(p.noise[2]); hiN[1] += (hiN[0] - hiN[1]) * pole(p.noise[1]); s += (hiN[0] - hiN[1]) * p.noise[0] * 1.6 * (p.stop ? Math.exp(-(q - 0.55) * 7) : Math.sin(Math.min(1, q) * Math.PI)); }
    o[i] = s * amp;
  }
  // A scarf over the mouth takes the edge off.
  let a = 0; const k = pole(3600); for (let i = 0; i < o.length; i++) { a += (o[i] - a) * k; o[i] = a * 0.8 + o[i] * 0.2; }
  return finish(o, 0.75, 1.5);
}

// ---- Bank -------------------------------------------------------------------------------------------------------

export type Bank = Map<string, Samples[]>;

/** Generates the whole set. Several takes of each sound avoid the machine-gun effect. */
export function buildBank(seed = 7): Bank {
  const bank: Bank = new Map(), r = new Rng(seed);
  const put = (key: string, takes: number, f: () => Samples): void => { bank.set(key, Array.from({ length: takes }, f)); };
  for (const id of Object.keys(SHOT) as WeaponId[]) { const v = SHOT[id]; put(`shot:${id}`, 4, () => shot(v, r)); put(`tailOut:${id}`, 2, () => outdoorTail(v, r)); put(`tailIn:${id}`, 2, () => indoorTail(v, r)); put(`far:${id}`, 2, () => distantShot(v, r)); }
  for (const k of Object.keys(MECH) as MechSound[]) put(`mech:${k}`, 2, () => MECH[k](r));
  for (const k of Object.keys(STEP) as SurfaceDef['step'][]) put(`step:${k}`, 5, () => STEP[k](r));
  for (const k of Object.keys(IMPACT) as (keyof typeof IMPACT)[]) put(`impact:${k}`, 3, () => IMPACT[k](r));
  put('ricochet', 3, () => ricochet(r)); put('whiz', 4, () => whiz(r)); put('glass', 2, () => glassBreak(r)); put('doorOpen', 1, () => door(r, true)); put('doorClose', 1, () => door(r, false));
  put('casing', 4, () => casing(r, false)); put('hull', 3, () => casing(r, true)); put('plate', 2, () => plateRing(r, false)); put('centre', 1, () => plateRing(r, true)); put('land', 2, () => land(r)); put('vault', 2, () => vault(r)); put('breath', 3, () => breath(r)); put('heart', 1, heart);
  put('wind', 1, () => wind(r)); put('rain', 1, () => rain(r)); put('plant', 1, () => plant(r));
  put('lift', 1, () => motor(r, 5.6, 46, true)); put('generator', 1, () => motor(r, 4.2, 74, true)); put('siren', 1, siren); put('squelch', 2, () => squelch(r, 0.42));
  put('lock', 1, () => { const o = make(0.7); clack(o, r, 0, 1, 0.7, 0.02); slide(o, r, 0.1, 0.26, 0.6, 300, 2600); clack(o, r, 0.42, 1.2, 0.5, 0.03); return finish(o, 0.6); }); put('wires', 1, () => { const o = make(0.4); clack(o, r, 0, 0.8, 2.1, 0.005); clack(o, r, 0.16, 0.9, 1.8, 0.006); hiss(o, r, 0.17, 0.03, 0.8, 3000, 12000); return finish(o, 0.45); });
  put('halt', 1, () => { const o = make(0.8); thump(o, 0, 90, 42, 0.1, 1.2); clack(o, r, 0.02, 1.1, 0.42, 0.04); slide(o, r, 0.1, 0.3, 0.3, 200, 1500); return finish(o, 0.7); });
  put('beep', 1, () => { const o = make(0.09); const n = Math.floor(0.06 * RATE); for (let i = 0; i < n; i++) o[i] = Math.sin((i / RATE) * 1240 * 6.283) * Math.sin((i / n) * Math.PI); return finish(o, 0.22); });
  put('paper', 1, () => { const o = make(0.5); slide(o, r, 0, 0.12, 0.7, 1200, 7000); slide(o, r, 0.16, 0.2, 0.8, 1000, 6200); return finish(o, 0.3); }); put('hum', 1, () => hum(r));
  put('ui:move', 1, () => { const o = make(0.04); clack(o, r, 0, 1, 2.6, 0.003); return finish(o, 0.14); });
  const tone = (o: Float32Array, at: number, hz: number, len: number, amp: number): void => { const n0 = Math.floor(at * RATE), n = Math.floor(len * RATE); for (let i = 0; i < n && n0 + i < o.length; i++) { const t = i / RATE; o[n0 + i] += Math.sin(t * hz * Math.PI * 2) * Math.exp((-t * 5) / len) * Math.min(1, t * 400) * amp; } };
  put('ui:item', 1, () => { const o = make(0.1); clack(o, r, 0, 0.8, 0.9, 0.012); return finish(o, 0.24); });
  put('ui:deny', 1, () => { const o = make(0.2); tone(o, 0, 170, 0.12, 1); tone(o, 0.07, 140, 0.12, 0.8); return finish(o, 0.22); });
  put('ui:tick', 1, () => { const o = make(0.12); tone(o, 0, 880, 0.1, 1); return finish(o, 0.16); });
  put('ui:goal', 1, () => { const o = make(0.7); tone(o, 0, 523, 0.35, 0.8); tone(o, 0.13, 784, 0.5, 0.9); return finish(o, 0.24); });
  put('ui:out', 1, () => { const o = make(1.3); tone(o, 0, 392, 0.5, 0.7); tone(o, 0.16, 523, 0.6, 0.8); tone(o, 0.32, 784, 0.9, 0.9); return finish(o, 0.28); });
  put('ui:press', 1, () => { const o = make(0.12); clack(o, r, 0, 1, 1.5, 0.008); return finish(o, 0.3); });
  put('clear', 1, () => { const o = make(1.6); ring(o, r, 0, [392, 784], 0.35, 0.5); ring(o, r, 0.16, [523, 1046], 0.45, 0.5); return finish(o, 0.3); });
  for (const line of Object.keys(LINES) as Callout[]) { let n = line.length * 97; put(`voice:${line}`, 2, () => speak(line, n++)); }
  return bank;
}
