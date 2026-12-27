import { type AmmoId, WEAPONS, type WeaponDef, type WeaponId } from '../data/weapons.ts';

export interface Magazine { id: number; weapon: WeaponId; ammo: AmmoId; capacity: number; rounds: number }

/** One physical weapon with its own magazine, chamber and wear. */
export interface WeaponItem {
  id: number;
  def: WeaponDef;
  chambered: boolean;
  mag: Magazine | null;
  tube: number;
  mode: number;
  /** 1 is new, 0 is worn out. Weapons never jam. */
  condition: number;
}

let nextId = 1;

export function makeMag(weapon: WeaponId, rounds = WEAPONS[weapon].capacity): Magazine {
  const def = WEAPONS[weapon];
  return { id: nextId++, weapon, ammo: def.ammo, capacity: def.capacity, rounds };
}

export function makeWeapon(weapon: WeaponId, rounds = WEAPONS[weapon].capacity, chambered = true, condition = 1): WeaponItem {
  const def = WEAPONS[weapon], tube = def.reload.type === 'tube';
  return { id: nextId++, def, chambered, mag: tube ? null : makeMag(weapon, rounds), tube: tube ? rounds : 0, mode: 0, condition };
}

export const loadedRounds = (w: WeaponItem): number => (w.chambered ? 1 : 0) + (w.mag ? w.mag.rounds : w.tube);

/** Moves the next round into the chamber. Returns whether there was one. */
export function chamberNext(w: WeaponItem): boolean {
  if (w.def.reload.type === 'tube') {
    if (w.tube > 0) { w.tube--; w.chambered = true; return true; }
  } else if (w.mag && w.mag.rounds > 0) { w.mag.rounds--; w.chambered = true; return true; }
  w.chambered = false;
  return false;
}

/** Wording used when the player checks a magazine instead of reading a counter. */
export function estimate(rounds: number, capacity: number): string {
  const f = rounds / capacity;
  if (rounds <= 0) return 'Empty';
  if (f >= 0.97) return 'Full';
  if (f > 0.7) return 'Nearly full';
  if (f > 0.55) return 'More than half';
  if (f > 0.4) return 'About half';
  if (f > 0.18) return 'Less than half';
  return 'Nearly empty';
}
