/** Every weapon number lives here. Angles are in degrees, times in seconds, distances in metres. */
export type WeaponId = 'ar6' | 'vesk9' | 'brack12' | 'tarnp9';
export type AmmoId = '5.6mm' | '9mm' | '12ga';
export type FireMode = 'semi' | 'auto' | 'pump';

export interface ReloadSeq { dur: number; magOut: number; magIn: number; bolt?: number }

export interface WeaponDef {
  id: WeaponId;
  name: string;
  kind: 'rifle' | 'smg' | 'shotgun' | 'pistol';
  slot: 'primary' | 'sidearm';
  ammo: AmmoId;
  capacity: number;
  modes: FireMode[];
  rpm: number;
  pellets: number;
  damage: number;
  headMul: number;
  limbMul: number;
  /** Penetration power. 1 is a rifle round. */
  pen: number;
  velocity: number;
  falloff: [start: number, end: number, minFactor: number];
  tracerEvery: number;
  weight: number;
  /** Open-air distance at which enemies hear a shot. */
  noise: number;
  recoil: {
    /** [right, up] per shot. After the last entry it loops from `loopFrom`. */
    pattern: [number, number][];
    loopFrom: number;
    random: number;
    hipMul: number;
    crouchMul: number;
    /** Share of the climb that settles back by itself. */
    recover: number;
    recoverRate: number;
    /** Weapon model reaction: backwards metres, muzzle rise and roll in degrees. */
    kick: [back: number, rise: number, roll: number];
    stiffness: number;
    damping: number;
    shake: number;
  };
  spread: { hip: number; ads: number; move: number; perShot: number; max: number; decay: number; pellet: number };
  handling: {
    ads: number; adsZoom: number; draw: number; holster: number; sprintOut: number; moveMul: number; adsMoveMul: number; sway: number;
    /** Seconds a look over the weapon takes, 3.4 when left out. */
    inspect?: number;
  };
  reload:
    | { type: 'magazine'; tactical: ReloadSeq; empty: ReloadSeq; chamber: number }
    | { type: 'tube'; start: number; shell: number; end: number; pump: number };
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  ar6: {
    id: 'ar6', name: 'Harrow AR-6', kind: 'rifle', slot: 'primary', ammo: '5.6mm', capacity: 30,
    modes: ['auto', 'semi'], rpm: 720, pellets: 1, damage: 34, headMul: 3, limbMul: 0.65, pen: 1, velocity: 820,
    falloff: [35, 90, 0.7], tracerEvery: 5, weight: 3.6, noise: 95,
    recoil: {
      pattern: [
        [0.05, 0.62], [-0.08, 0.55], [0.1, 0.5], [0.16, 0.46], [0.22, 0.42], [0.26, 0.38], [0.24, 0.34], [0.12, 0.32],
        [-0.12, 0.3], [-0.3, 0.28], [-0.36, 0.26], [-0.34, 0.25], [-0.22, 0.25], [0, 0.26], [0.24, 0.25], [0.34, 0.24],
        [0.3, 0.24], [0.14, 0.24], [-0.1, 0.24], [-0.26, 0.24],
      ],
      loopFrom: 9, random: 0.13, hipMul: 1.25, crouchMul: 0.82, recover: 0.5, recoverRate: 7,
      kick: [0.03, 1.5, 1.4], stiffness: 420, damping: 24, shake: 0.35,
    },
    spread: { hip: 2.1, ads: 0.09, move: 1.6, perShot: 0.16, max: 2.2, decay: 5, pellet: 0 },
    handling: { ads: 0.24, adsZoom: 1.3, draw: 0.62, holster: 0.36, sprintOut: 0.2, moveMul: 0.96, adsMoveMul: 0.55, sway: 1 },
    reload: {
      type: 'magazine', chamber: 0.8,
      tactical: { dur: 2.15, magOut: 0.55, magIn: 1.5 },
      empty: { dur: 2.85, magOut: 0.5, magIn: 1.45, bolt: 2.2 },
    },
  },
  vesk9: {
    id: 'vesk9', name: 'Vesk-9', kind: 'smg', slot: 'primary', ammo: '9mm', capacity: 32,
    modes: ['auto', 'semi'], rpm: 930, pellets: 1, damage: 22, headMul: 2.7, limbMul: 0.7, pen: 0.55, velocity: 390,
    falloff: [14, 45, 0.5], tracerEvery: 0, weight: 2.5, noise: 65,
    recoil: {
      pattern: [
        [-0.04, 0.3], [0.08, 0.28], [-0.12, 0.26], [0.14, 0.26], [0.2, 0.22], [-0.06, 0.24], [-0.22, 0.2], [-0.24, 0.2],
        [0.1, 0.2], [0.26, 0.18], [0.12, 0.2], [-0.2, 0.18],
      ],
      loopFrom: 4, random: 0.17, hipMul: 1.1, crouchMul: 0.85, recover: 0.6, recoverRate: 9,
      kick: [0.017, 0.8, 1.9], stiffness: 560, damping: 27, shake: 0.2,
    },
    spread: { hip: 1.5, ads: 0.24, move: 0.9, perShot: 0.11, max: 1.8, decay: 6.5, pellet: 0 },
    handling: { ads: 0.16, adsZoom: 1.18, draw: 0.42, holster: 0.26, sprintOut: 0.13, moveMul: 1, adsMoveMul: 0.75, sway: 0.75, inspect: 5.8 },
    reload: {
      type: 'magazine', chamber: 0.6,
      tactical: { dur: 1.7, magOut: 0.42, magIn: 1.15 },
      empty: { dur: 2.25, magOut: 0.4, magIn: 1.1, bolt: 1.72 },
    },
  },
  brack12: {
    id: 'brack12', name: 'Brack 12', kind: 'shotgun', slot: 'primary', ammo: '12ga', capacity: 6,
    modes: ['pump'], rpm: 75, pellets: 9, damage: 15, headMul: 1.8, limbMul: 0.75, pen: 0.3, velocity: 400,
    falloff: [7, 26, 0.25], tracerEvery: 0, weight: 3.4, noise: 90,
    recoil: {
      pattern: [[0.35, 3.4], [-0.3, 3.5], [0.45, 3.3]],
      loopFrom: 0, random: 0.5, hipMul: 1.15, crouchMul: 0.8, recover: 0.78, recoverRate: 5.5,
      kick: [0.085, 6.5, 3.5], stiffness: 190, damping: 17, shake: 1.3,
    },
    spread: { hip: 1.3, ads: 0.35, move: 0.8, perShot: 0, max: 0.5, decay: 4, pellet: 2.1 },
    handling: { ads: 0.29, adsZoom: 1.15, draw: 0.7, holster: 0.42, sprintOut: 0.24, moveMul: 0.95, adsMoveMul: 0.6, sway: 1.1 },
    reload: { type: 'tube', start: 0.42, shell: 0.56, end: 0.38, pump: 0.52 },
  },
  tarnp9: {
    id: 'tarnp9', name: 'Tarn P9', kind: 'pistol', slot: 'sidearm', ammo: '9mm', capacity: 15,
    modes: ['semi'], rpm: 420, pellets: 1, damage: 27, headMul: 2.7, limbMul: 0.7, pen: 0.45, velocity: 360,
    falloff: [12, 40, 0.5], tracerEvery: 0, weight: 0.95, noise: 60,
    recoil: {
      pattern: [[0.12, 1.25], [-0.16, 1.2], [0.2, 1.3], [-0.1, 1.15]],
      loopFrom: 0, random: 0.28, hipMul: 1.1, crouchMul: 0.88, recover: 0.72, recoverRate: 10,
      kick: [0.028, 5.2, 1.6], stiffness: 380, damping: 21, shake: 0.35,
    },
    spread: { hip: 1.7, ads: 0.2, move: 0.9, perShot: 0.5, max: 2.4, decay: 5.5, pellet: 0 },
    handling: { ads: 0.13, adsZoom: 1.12, draw: 0.3, holster: 0.2, sprintOut: 0.1, moveMul: 1.03, adsMoveMul: 0.85, sway: 1.25 },
    reload: {
      type: 'magazine', chamber: 0.5,
      tactical: { dur: 1.45, magOut: 0.32, magIn: 0.98 },
      empty: { dur: 1.8, magOut: 0.28, magIn: 0.95, bolt: 1.38 },
    },
  },
};

export const FIRE_MODE_LABEL: Record<FireMode, string> = { auto: 'Auto', semi: 'Semi', pump: 'Pump' };
