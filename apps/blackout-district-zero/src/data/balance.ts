/** Player, armour, medical and suppression numbers. */
export const PLAYER = {
  health: 100, radius: 0.3, standHeight: 1.8, crouchHeight: 1.25, standEye: 1.66, crouchEye: 1.06,
  speed: { walk: 1.65, run: 3.5, sprint: 5.7, crouch: 1.7, crouchWalk: 1.05 },
  accel: 34, decel: 26, airAccel: 6, gravity: 17, jumpSpeed: 5.1, stepUp: 0.44,
  stamina: { max: 100, sprint: 11, jump: 11, vault: 9, regen: 17, regenDelay: 0.9, exhausted: 22 },
  lean: { offset: 0.42, roll: 13, rate: 7 },
  vault: { min: 0.5, max: 1.32, reach: 0.85, time: 0.52 },
  /** Weight in kg carried for free, and where movement is at its slowest. */
  weight: { free: 13, heavy: 42, slow: 0.74 },
  /** No single shot, all pellets included, may deal more than this to the player. */
  maxShotDamage: 88,
};

export const ARMOUR = {
  /** Share of damage absorbed while durability lasts, and durability lost per point of incoming damage. */
  vest: { absorb: 0.5, wear: 0.55 },
  helmet: { absorb: 0.55, wear: 0.6 },
};

export const MEDICAL = {
  bandage: { name: 'Bandage', time: 2.6 },
  medkit: { name: 'Medkit', time: 4.6, heal: 65 },
  dressing: { name: 'Pressure dressing', time: 1.4, heal: 15 },
  traumaKit: { name: 'Trauma kit', time: 6, heal: 100 },
};

/** Condition lost by each shot, and how much wider and harder a worn-out weapon shoots. */
export const WEAR = { shot: 0.0003, shell: 0.001, spread: 0.6, recoil: 0.4 };
/** Changing to a long magazine takes this much longer. */
export const LONG_RELOAD = 1.15;
/** How much sooner enemies notice a light: the one on the shoulder and the one on a weapon. */
export const LIGHT_SEEN = { shoulder: 1.5, weapon: 2 };

export const BLEEDING = { minDamage: 20, chance: 0.4, perSecond: 1.1 };

export const SUPPRESSION = { radius: 1.9, perMiss: 0.24, decay: 0.45, enemyRadius: 1.7, enemyPerMiss: 0.3, enemyDecay: 0.28 };

/** Noise radii in metres before surface and wall losses. */
export const NOISE = {
  sprint: 19, run: 11, walk: 3.2, crouch: 2.2, land: 13, vault: 9, reload: 7, dryFire: 4, door: 13, glass: 26, callout: 24, impact: 9,
  /** Metres of hearing distance added by each wall in the way. */
  wallLoss: 7,
};
