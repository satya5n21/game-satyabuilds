import type { ClientId } from './contracts.ts';
import type { ItemId, ItemKind } from './items.ts';

/** Level needed before the supplier sells something. Anything found in the district can be used at once. */
export const UNLOCKS: Partial<Record<ItemId, number>> = {
  vesk9: 2, patrolVest: 2, redDot: 2, recoilPad: 2, weaponLight: 2,
  ar6: 3, ridgeHelmet: 3, assaultRig: 3, silencer9: 3, foregrip: 3,
  fieldPack: 4, holo: 4, choke: 4, tubeExt: 4, 'long:tarnp9': 4, 'long:vesk9': 4,
  silencer56: 5, heavyStock: 5, 'long:ar6': 5,
  plateVest: 6, heavyBarrel: 6, scope: 6,
};
export const unlockLevel = (id: ItemId): number => UNLOCKS[id] ?? 1;

/** How well a client knows the player. Better standing means riskier contracts, better pay and lower prices for their goods. */
export const STANDING: { from: number; name: string; pay: number; off: number; risk: 1 | 2 | 3 }[] = [
  { from: 0, name: 'Stranger', pay: 1, off: 0, risk: 1 },
  { from: 16, name: 'Known', pay: 1.06, off: 0.05, risk: 2 },
  { from: 48, name: 'Trusted', pay: 1.12, off: 0.1, risk: 3 },
  { from: 100, name: 'Partner', pay: 1.2, off: 0.15, risk: 3 },
];
export const standingOf = (rep: number): number => { let i = 0; while (i + 1 < STANDING.length && rep >= STANDING[i + 1].from) i++; return i; };
/** Whose good word lowers the price of what. */
export const PATRON: Partial<Record<ItemKind, ClientId>> = {
  weapon: 'halcyon', armour: 'halcyon', helmet: 'halcyon', medical: 'relief', food: 'relief', rig: 'relief', backpack: 'relief', attachment: 'desk', magazine: 'desk', ammo: 'desk',
};
export const PATRON_TEXT: Record<ClientId, string> = { halcyon: 'weapons and armour', relief: 'medical supplies, food, rigs and packs', desk: 'attachments, magazines and ammunition' };

export type StationId = 'operations' | 'intelligence' | 'storage' | 'workshop' | 'medical';
export interface Upgrade { money: number; parts: [ItemId, number][]; gives: string }
export interface StationInfo { id: StationId; name: string; /** What it does before any upgrade. */ base: string; /** Second and third level. */ next: [Upgrade, Upgrade] }
export const STATIONS: Record<StationId, StationInfo> = {
  operations: { id: 'operations', name: 'Operations Room', base: 'Six contracts on the board.', next: [
    { money: 900, parts: [['radio', 1]], gives: 'Eight contracts on the board, and one call for a new set between deployments.' },
    { money: 2600, parts: [['radio', 1], ['laptop', 1]], gives: 'Choose between two forecasts for every deployment.' }] },
  intelligence: { id: 'intelligence', name: 'Intelligence Room', base: 'Archive, history and what is known about each faction.', next: [
    { money: 700, parts: [['camera', 1]], gives: 'Papers you have not read yet are marked on the deployment map.' },
    { money: 2400, parts: [['drive', 1], ['laptop', 1]], gives: 'An informant keeps one more free way out open in the zone of your contract.' }] },
  storage: { id: 'storage', name: 'Storage', base: 'A stash of 10 by 30 cells.', next: [
    { money: 800, parts: [['tools', 1]], gives: 'Ten more rows in the stash.' },
    { money: 2200, parts: [['tools', 1], ['copper', 1]], gives: 'Ten more rows, and buyers who pay a little more for everything.' }] },
  workshop: { id: 'workshop', name: 'Weapon Workshop', base: 'Fits attachments. Repairs weapons and armour up to 80%.', next: [
    { money: 1000, parts: [['tools', 2]], gives: 'Repairs to 100%.' },
    { money: 2800, parts: [['tools', 2], ['copper', 1]], gives: 'Repairs cost 30% less.' }] },
  medical: { id: 'medical', name: 'Medical Station', base: 'Makes bandages and medkits.', next: [
    { money: 800, parts: [['pills', 2]], gives: 'Makes pressure dressings.' },
    { money: 2400, parts: [['pills', 2], ['battery', 2]], gives: 'Makes trauma kits.' }] },
};
export const STATION_IDS = Object.keys(STATIONS) as StationId[];

/** What the medical station makes, at which of its levels, and from what. */
export interface Recipe { id: ItemId; n: number; level: 1 | 2 | 3; from: [ItemId, number][] }
export const RECIPES: Recipe[] = [
  { id: 'bandage', n: 3, level: 1, from: [['whisky', 1]] },
  { id: 'medkit', n: 1, level: 1, from: [['pills', 1], ['bandage', 1]] },
  { id: 'dressing', n: 2, level: 2, from: [['pills', 1], ['bandage', 2]] },
  { id: 'traumaKit', n: 1, level: 3, from: [['medkit', 1], ['pills', 2]] },
];

/** Share of the full price that a complete repair costs. Always more than the repair adds to what a buyer pays. */
export const REPAIR = { weapon: 0.62, armour: 0.76, limit: [0.8, 1, 1], price: [1, 1, 0.7] };
export const BOARD = { offers: [6, 8, 8], rows: [30, 40, 50], sellBonus: [0, 0, 0.05] };
