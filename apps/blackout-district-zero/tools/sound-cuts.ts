/** Where every recorded sound is cut from, and the arithmetic shared by the listening page and the game's sound file. */
import { spawnSync } from 'node:child_process';
import { RATE } from '../src/audio/synth.ts';
import { WEAPONS } from '../src/data/weapons.ts';

export const ROOT = 'assets-raw/sounds/';
export type Cut = [file: string, from?: number, to?: number];
export interface Row { key: string; name: string; options: Record<string, Cut[]>; loop?: boolean;
  /** Echo the game plays along with the current sound. */ echo?: string;
  /** Milliseconds between shots, to hear automatic fire. */ burst?: number;
  /** Muffles the recordings like distance does, in Hz. */ dull?: number }
const steps = (d: string, n: number): Cut[] => Array.from({ length: n }, (_, i) => [`steps/x/footsteps/${d}/${i}.ogg`]);
const sfx = (...n: string[]): Cut[] => n.map((x) => [`sfx100/x/sfx100v2_${x}.ogg`]), mw = (...n: string[]): Cut[] => n.map((x) => [`metalwood/x/${x}.ogg`]), loop = (n: string): Cut[] => [[`loops/x/${n}.ogg`]];
const PISTOL = 'reload-pistol/reload.wav', RIFLE = 'reload-springy/assaultriflereload1_0.wav', SHELLS = 'reload-shotgun/x/ShotgunSounds/', COCK = 'reload-springy/shotguncock_0.wav';

/** Single shots cut from the firearm library at the moments they begin, with 1.6 s of echo. */
const shots = (gun: string, file: string, ...at: number[]): Cut[] => at.map((t) => [`firearms/x/Prepared SFX Library/${gun}/${file}.wav`, t - 0.012, t + 1.6]);
const AR = shots('AR-15', 'D_32P', 0.7, 5.64), AK = shots('AK-47', 'C_28P', 0.61, 3.25, 6.02), KG = shots('Carl Gustav M45', 'G_31P', 0.31, 3.5, 6.72), PPSH = shots('PPSh', 'P_30P', 0.96, 4.38, 8.24, 11.42);
const M12 = shots('Model 12', 'K_22P', 0.84, 7.44), NOVA = shots('Nova', 'O_21P', 0.43, 3.46), PPQ = shots('Walther PPQ', 'X_39P', 1.4, 6.44, 10.66), M1911 = shots('1911', 'A_42P', 0.94, 5);

export const GROUPS: [string, Row[]][] = [
  ['Gunshots', [
    { key: 'shot:ar6', name: 'Rifle', echo: 'tailOut:ar6', burst: 60000 / WEAPONS.ar6.rpm, options: { A: AR, B: AK } },
    { key: 'shot:vesk9', name: 'SMG (Vesk-9)', echo: 'tailOut:vesk9', burst: 60000 / WEAPONS.vesk9.rpm, options: { A: KG, B: PPSH } },
    { key: 'shot:brack12', name: 'Shotgun', echo: 'tailOut:brack12', options: { A: M12, B: NOVA } },
    { key: 'shot:tarnp9', name: 'Pistol', echo: 'tailOut:tarnp9', options: { A: PPQ, B: M1911 } },
    { key: 'far:ar6', name: 'Rifle, far away', echo: 'tailOut:ar6', dull: 1400, options: { A: shots('AR-15', 'D_24P', 0.54, 3.9) } },
    { key: 'far:vesk9', name: 'SMG, far away', echo: 'tailOut:vesk9', dull: 1400, options: { A: shots('Carl Gustav M45', 'G_20P', 0.34, 2.25, 5.26) } },
    { key: 'far:brack12', name: 'Shotgun, far away', echo: 'tailOut:brack12', dull: 1400, options: { A: shots('Model 12', 'K_17P', 0.9, 7.05) } },
    { key: 'far:tarnp9', name: 'Pistol, far away', echo: 'tailOut:tarnp9', dull: 1400, options: { A: shots('Walther PPQ', 'X_31P', 1.08, 5.24) } },
  ]],
  ['Reloading', [
    { key: 'mech:magOut', name: 'Magazine out', options: { A: [[RIFLE, 0.12, 0.6]], B: [[PISTOL, 0.06, 0.5]] } },
    { key: 'mech:magIn', name: 'Magazine in', options: { A: [[RIFLE, 1.0, 1.55]], B: [[PISTOL, 0.55, 0.98]] } },
    { key: 'mech:bolt', name: 'Bolt or slide', options: { A: [[PISTOL, 1.0, 1.5]] } },
    { key: 'mech:pumpBack', name: 'Pump back', options: { A: [[`${SHELLS}4 Shell Reload.mp3`, 0.05, 0.2]], B: [[COCK, 0.02, 0.2]] } },
    { key: 'mech:pumpForward', name: 'Pump forward', options: { A: [[`${SHELLS}4 Shell Reload.mp3`, 0.19, 0.46]], B: [[COCK, 0.2, 0.47]] } },
    { key: 'mech:shell', name: 'Shotgun shell in', options: { A: [[`${SHELLS}Subsequent Shells.mp3`, 0.66, 1.1], [`${SHELLS}5 Shell Reload.mp3`, 3.04, 3.5]] } },
  ]],
  ['Footsteps', [
    { key: 'step:hard', name: 'Concrete and tarmac', options: { A: steps('boots', 9), B: steps('tile', 9) } },
    { key: 'step:metal', name: 'Metal', options: { A: steps('metal', 8) } },
    { key: 'step:wood', name: 'Wood', options: { A: steps('wood', 9), B: sfx('footstep_wood_01', 'footstep_wood_03', 'footstep_wood_04') } },
    { key: 'step:soft', name: 'Earth and carpet', options: { A: steps('grass', 9) } },
    { key: 'step:gravel', name: 'Gravel', options: { A: steps('gravel', 10) } },
  ]],
  ['Bullets hitting things', [
    { key: 'impact:stone', name: 'Concrete and brick', options: { A: sfx('stones_01', 'stones_02', 'stones_03'), B: sfx('hit_01', 'hit_03') } },
    { key: 'impact:metal', name: 'Metal', options: { A: mw('metal_hit_01', 'metal_hit_02', 'metal_hit_04'), B: sfx('metal_03', 'metal_04', 'metal_06') } },
    { key: 'impact:wood', name: 'Wood', options: { A: mw('wood_hammer_01', 'wood_hammer_02', 'wood_hit_07'), B: mw('wood_breaking_01', 'wood_breaking_02', 'wood_cracking_04') } },
    { key: 'glass', name: 'Window breaking', options: { A: sfx('glass_02', 'glass_03', 'glass_05'), B: sfx('glass_01', 'glass_04', 'glass_06') } },
    { key: 'plate', name: 'Training target', options: { A: sfx('metal_01', 'metal_hit_01'), B: mw('metal_hit_02', 'metal_hit_05') } },
  ]],
  ['Doors and locks', [
    { key: 'doorOpen', name: 'Door opening', options: { A: mw('door_open_01'), B: sfx('door_03') } },
    { key: 'doorClose', name: 'Door closing', options: { A: mw('wood_close_01', 'wood_close_02'), B: mw('wood_slam_02', 'wood_slam_03') } },
    { key: 'lock', name: 'Lock', options: { A: mw('lock_open_01'), B: sfx('lock_open_01') } },
  ]],
  ['Background', [
    { key: 'rain', name: 'Rain', loop: true, options: { A: [['rain/x/2.ogg', 0, 16]], B: [['rain/x/3.ogg', 0, 16]] } },
    { key: 'hum', name: 'Indoor hum', loop: true, options: { A: loop('ambient_01'), B: sfx('loop_ambient_04') } },
    { key: 'plant', name: 'Machinery', loop: true, options: { A: sfx('loop_machine_01'), B: loop('machine_08') } },
    { key: 'generator', name: 'Generator', loop: true, options: { A: loop('pump_01'), B: loop('machine_09') } },
    { key: 'lift', name: 'Goods lift', loop: true, options: { A: sfx('loop_machine_04'), B: loop('machine_11') } },
    { key: 'siren', name: 'Alarm', loop: true, options: { A: [['siren/storm_3_siren.ogg', 0, 16]] } },
  ]],
];

export const read = ([file, from = 0, to = 600]: Cut): Float32Array => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', ROOT + file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${file}: ${r.stderr}`);
  const all = new Float32Array(new Uint8Array(r.stdout).buffer), s = all.slice(Math.floor(from * RATE), Math.floor(to * RATE)), n = Math.min(s.length, 220);
  for (let i = 0; i < n; i++) { if (from) s[i] *= i / n; s[s.length - 1 - i] *= i / n; } return s;
};
export const soften = (s: Float32Array, hz: number): Float32Array => { const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE); let a = 0, b = 0; return s.map((v) => { a += k * (v - a); b += k * (a - b); return b; }); };
export const mix = (a: Float32Array, b: Float32Array, gain: number): Float32Array => Float32Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0) * gain);
/** Loudest tenth of a second, so neither side wins by being louder. */
export const punch = (s: Float32Array): number => { const w = Math.min(s.length, RATE / 10); let e = 0, best = 0; for (let i = 0; i < s.length; i++) { e += s[i] ** 2; if (i >= w) e -= s[i - w] ** 2; best = Math.max(best, e); } return Math.sqrt(best / w); };
export const peak = (s: Float32Array): number => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
