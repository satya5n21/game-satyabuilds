import type { WeaponDef, WeaponId } from './weapons.ts';

/** Parts that can be fitted to weapons in the workshop. Every one of them gives something and costs something. */
export type PartSlot = 'sight' | 'muzzle' | 'barrel' | 'grip' | 'stock' | 'tube' | 'light';
export type PartId = 'redDot' | 'holo' | 'scope' | 'silencer56' | 'silencer9' | 'heavyBarrel' | 'choke' | 'tubeExt' | 'foregrip' | 'heavyStock' | 'recoilPad' | 'weaponLight';
export type Fitted = Partial<Record<PartSlot, PartId>>;

/** Numbers a part multiplies. Left out means unchanged. */
interface Change { noise?: number; ads?: number; draw?: number; recoil?: number; spreadHip?: number; spreadAds?: number; pellet?: number; range?: number; velocity?: number; sway?: number; move?: number }
export interface PartDef { slot: PartSlot; weight: number; mul: Change; /** Magnification when aiming, instead of the weapon's own. */ zoom?: number; /** Extra shells. */ shells?: number; good: string; bad: string }

export const PARTS: Record<PartId, PartDef> = {
  redDot: { slot: 'sight', weight: 0.15, zoom: 1.35, mul: { spreadHip: 1.08, sway: 0.92 }, good: 'Clear aiming point, steadier aim', bad: 'Wider hip fire' },
  holo: { slot: 'sight', weight: 0.28, zoom: 1.7, mul: { ads: 1.08, sway: 0.92 }, good: 'More magnification', bad: 'Slower to aim, heavier' },
  scope: { slot: 'sight', weight: 0.5, zoom: 3, mul: { ads: 1.3, spreadHip: 1.2, spreadAds: 0.7 }, good: 'Three times magnification', bad: 'Much slower to aim, narrow view, poor hip fire' },
  silencer56: { slot: 'muzzle', weight: 0.45, mul: { noise: 0.42, ads: 1.12, recoil: 0.95 }, good: 'Shots carry less than half as far', bad: 'Slower to aim, heavier' },
  silencer9: { slot: 'muzzle', weight: 0.3, mul: { noise: 0.38, ads: 1.12, velocity: 0.94 }, good: 'Shots carry little more than a third as far', bad: 'Slower to aim, slower bullets' },
  heavyBarrel: { slot: 'barrel', weight: 0.6, mul: { spreadAds: 0.65, range: 1.3, velocity: 1.08, recoil: 0.92, ads: 1.1, move: 0.98 }, good: 'Tighter grouping, longer range', bad: 'Heavier, slower to aim' },
  choke: { slot: 'barrel', weight: 0.12, mul: { pellet: 0.68, range: 1.25, spreadHip: 0.9, recoil: 1.08 }, good: 'Tighter shot, more reach', bad: 'Kicks harder, needs better aim up close' },
  tubeExt: { slot: 'tube', weight: 0.4, shells: 2, mul: { draw: 1.12, ads: 1.06 }, good: 'Holds two more shells', bad: 'Heavier at the front, slower handling' },
  foregrip: { slot: 'grip', weight: 0.18, mul: { recoil: 0.84, ads: 1.06 }, good: 'Less recoil', bad: 'Slightly slower to aim' },
  heavyStock: { slot: 'stock', weight: 0.4, mul: { recoil: 0.86, sway: 0.75, draw: 1.18, move: 0.98 }, good: 'Less recoil, steadier aim', bad: 'Slower to draw, heavier' },
  recoilPad: { slot: 'stock', weight: 0.2, mul: { recoil: 0.82, draw: 1.1 }, good: 'Softer kick', bad: 'Slower to draw' },
  weaponLight: { slot: 'light', weight: 0.13, mul: { draw: 1.04 }, good: 'Twice as bright as the shoulder light and reaches further', bad: 'Easier for enemies to notice' },
};
export const PART_IDS = Object.keys(PARTS) as PartId[];
export const PART_SLOT_LABEL: Record<PartSlot, string> = { sight: 'Sight', muzzle: 'Muzzle', barrel: 'Barrel', grip: 'Foregrip', stock: 'Stock', tube: 'Magazine tube', light: 'Light' };

/** What each weapon can carry. */
export const ACCEPTS: Record<WeaponId, PartId[]> = {
  ar6: ['redDot', 'holo', 'scope', 'silencer56', 'heavyBarrel', 'foregrip', 'heavyStock', 'weaponLight'],
  vesk9: ['redDot', 'holo', 'silencer9', 'weaponLight'],
  brack12: ['redDot', 'holo', 'choke', 'tubeExt', 'recoilPad', 'weaponLight'],
  tarnp9: ['silencer9', 'weaponLight'],
};
export const accepts = (weapon: WeaponId, part: PartId): boolean => ACCEPTS[weapon].includes(part);
export const slotsOf = (weapon: WeaponId): PartSlot[] => [...new Set(ACCEPTS[weapon].map((p) => PARTS[p].slot))];

const ready = new Map<string, WeaponDef>();
/** The weapon as it behaves with these parts on it. Without parts this is `base` itself. */
export function withParts(base: WeaponDef, fitted: Fitted): WeaponDef {
  const ids = (Object.values(fitted) as PartId[]).sort(), key = `${base.id}:${ids.join()}`;
  if (!ids.length) return base;
  let d = ready.get(key);
  if (d) return d;
  const m = (k: keyof Change): number => ids.reduce((n, id) => n * (PARTS[id].mul[k] ?? 1), 1), r = base.recoil, s = base.spread, h = base.handling, kick = m('recoil');
  d = {
    ...base,
    capacity: base.capacity + ids.reduce((n, id) => n + (PARTS[id].shells ?? 0), 0), weight: base.weight + ids.reduce((n, id) => n + PARTS[id].weight, 0),
    noise: base.noise * m('noise'), velocity: base.velocity * m('velocity'), falloff: [base.falloff[0] * m('range'), base.falloff[1] * m('range'), base.falloff[2]],
    recoil: { ...r, pattern: r.pattern.map(([x, y]) => [x * kick, y * kick]), kick: [r.kick[0] * kick, r.kick[1] * kick, r.kick[2]] },
    spread: { ...s, hip: s.hip * m('spreadHip'), ads: s.ads * m('spreadAds'), pellet: s.pellet * m('pellet') },
    handling: { ...h, ads: h.ads * m('ads'), draw: h.draw * m('draw'), sway: h.sway * m('sway'), moveMul: h.moveMul * m('move'), adsZoom: ids.reduce((z, id) => PARTS[id].zoom ?? z, h.adsZoom) },
  };
  ready.set(key, d);
  return d;
}
/** Quiet enough that listeners should hear a different shot. */
export const isQuiet = (def: WeaponDef, base: WeaponDef): boolean => def.noise < base.noise * 0.6;
