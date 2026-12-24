import type { WeaponId } from './weapons.ts';

export type TierId = 'guard' | 'soldier' | 'heavy';

export interface TierDef {
  id: TierId;
  name: string;
  health: number;
  /** Chance to carry each weapon. */
  weapons: [WeaponId, number][];
  vest: number;
  helmetChance: number;
  walk: number;
  run: number;
  turn: number;
  /** Seconds between seeing a threat clearly and acting on it. */
  reaction: number;
  sight: { range: number; halfAngle: number; gain: number };
  hearing: number;
  /** Aim cone in degrees: when the target first appears, once settled, and how long settling takes. */
  aim: { start: number; settled: number; settle: number };
  burst: [number, number];
  pause: [number, number];
  spareMags: number;
  /** Behaviour weights, 0 to 1. */
  flank: number;
  aggression: number;
  retreatBelow: number;
  usesPeek: boolean;
  /** Rounds before reloading, when more than the weapon normally holds. */
  belt?: number;
  /** Thick plates in front, nothing behind: damage multipliers for the plate while it lasts, the bare back and the limbs. */
  plate?: { front: number; back: number; limb: number; wear: number };
}

export const TIERS: Record<TierId, TierDef> = {
  guard: {
    id: 'guard', name: 'Guard', health: 100, weapons: [['vesk9', 0.6], ['tarnp9', 0.2], ['brack12', 0.2]],
    vest: 0, helmetChance: 0, walk: 1.35, run: 3.9, turn: 3.6, reaction: 0.95,
    sight: { range: 42, halfAngle: 58, gain: 0.95 }, hearing: 0.85,
    aim: { start: 7.5, settled: 2.1, settle: 2.6 }, burst: [2, 5], pause: [0.6, 1.3],
    spareMags: 3, flank: 0.1, aggression: 0.3, retreatBelow: 55, usesPeek: true,
  },
  soldier: {
    id: 'soldier', name: 'Soldier', health: 100, weapons: [['ar6', 0.75], ['vesk9', 0.15], ['brack12', 0.1]],
    vest: 90, helmetChance: 0.6, walk: 1.45, run: 4.6, turn: 5, reaction: 0.5,
    sight: { range: 58, halfAngle: 62, gain: 1.3 }, hearing: 1,
    aim: { start: 5.2, settled: 1.25, settle: 2 }, burst: [3, 6], pause: [0.45, 1],
    spareMags: 4, flank: 0.6, aggression: 0.6, retreatBelow: 32, usesPeek: true,
  },
  // Slow to turn and deaf behind the plates. He walks in, keeps firing and has to stop for a long reload.
  heavy: {
    id: 'heavy', name: 'Heavy', health: 140, weapons: [['ar6', 1]],
    vest: 170, helmetChance: 1, walk: 1.15, run: 2.1, turn: 1.9, reaction: 0.8,
    sight: { range: 50, halfAngle: 48, gain: 1.05 }, hearing: 0.7,
    aim: { start: 6.4, settled: 2.1, settle: 2.8 }, burst: [9, 15], pause: [0.7, 1.4],
    spareMags: 4, flank: 0, aggression: 1, retreatBelow: 0, usesPeek: false, belt: 60, plate: { front: 0.28, back: 1.9, limb: 1.2, wear: 0.36 },
  },
};
