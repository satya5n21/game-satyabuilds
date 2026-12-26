import type { Rng } from '../core/rng.ts';
import type { ItemId } from './items.ts';
import type { TierId } from './enemies.ts';

/** Where things are kept. Each kind has its own size, contents and search time. */
export type ContainerKind = 'desk' | 'cabinet' | 'locker' | 'crate' | 'duffel' | 'safe' | 'register' | 'medBox' | 'ammoBox' | 'fridge' | 'suitcase' | 'toolChest' | 'dresser' | 'car';

type Entry = [id: ItemId, weight: number, min?: number, max?: number];
interface Table { name: string; size: [number, number]; /** Seconds to open. */ time: number; /** How many things are inside. */ rolls: [number, number]; entries: Entry[] }

export const CONTAINERS: Record<ContainerKind, Table> = {
  desk: { name: 'Desk drawers', size: [4, 2], time: 1, rolls: [0, 2], entries: [['phone', 4], ['battery', 4], ['lighter', 3], ['cash', 5, 2, 9], ['ration', 3], ['drive', 1.2], ['watch', 1], ['pills', 1], ['9mm', 1.5, 6, 18]] },
  cabinet: { name: 'Filing cabinet', size: [4, 3], time: 1.2, rolls: [0, 2], entries: [['battery', 3], ['cash', 3, 2, 8], ['drive', 2.2], ['camera', 1.6], ['whisky', 2], ['coins', 0.7], ['laptop', 0.8]] },
  locker: { name: 'Locker', size: [4, 4], time: 1.2, rolls: [0, 3], entries: [['bandage', 3, 1, 2], ['cola', 3], ['ration', 3, 1, 2], ['tools', 2.4], ['chestRig', 1.2], ['dayPack', 1.4], ['9mm', 2.5, 10, 30], ['watch', 1], ['radio', 0.8], ['mag:tarnp9', 1.5], ['ridgeHelmet', 0.4], ['weaponLight', 0.5], ['redDot', 0.3], ['recoilPad', 0.3]] },
  crate: { name: 'Supply crate', size: [6, 4], time: 1.6, rolls: [1, 3], entries: [['5.6mm', 3, 20, 50], ['9mm', 3, 20, 50], ['12ga', 2.4, 5, 14], ['tools', 2], ['copper', 2.2], ['battery', 2.5], ['mag:ar6', 1.4], ['mag:vesk9', 1.4], ['peaches', 2], ['radio', 1], ['assaultRig', 0.4], ['patrolVest', 0.35], ['foregrip', 0.35], ['silencer9', 0.25], ['tubeExt', 0.25], ['choke', 0.25]] },
  duffel: { name: 'Duffel bag', size: [5, 3], time: 1.2, rolls: [1, 3], entries: [['bandage', 3, 1, 2], ['9mm', 2.5, 10, 30], ['peaches', 2], ['cash', 3, 4, 14], ['camera', 1.3], ['silverware', 1.4], ['necklace', 0.8], ['tarnp9', 0.7], ['vesk9', 0.3], ['medkit', 0.8], ['whisky', 1.4]] },
  safe: { name: 'Safe', size: [4, 3], time: 4.5, rolls: [2, 3], entries: [['cash', 4, 10, 20], ['necklace', 2.4], ['coins', 2.4], ['watch', 2], ['drive', 1.8], ['tarnp9', 0.8], ['holo', 0.3], ['silencer56', 0.2], ['scope', 0.2]] },
  register: { name: 'Till', size: [3, 1], time: 1.2, rolls: [1, 1], entries: [['cash', 5, 3, 14], ['lighter', 1]] },
  medBox: { name: 'First aid box', size: [3, 2], time: 1, rolls: [1, 2], entries: [['bandage', 6, 1, 3], ['medkit', 1.7], ['pills', 2.6]] },
  ammoBox: { name: 'Ammunition box', size: [4, 2], time: 1.2, rolls: [1, 3], entries: [['5.6mm', 4, 20, 60], ['9mm', 4, 20, 60], ['12ga', 3, 6, 18], ['mag:ar6', 1.6], ['mag:vesk9', 1.4], ['mag:tarnp9', 1.4], ['long:vesk9', 0.35], ['long:ar6', 0.35], ['long:tarnp9', 0.35]] },
  fridge: { name: 'Fridge', size: [3, 3], time: 1, rolls: [0, 2], entries: [['cola', 5], ['peaches', 2.5], ['whisky', 1.4], ['pills', 0.6]] },
  suitcase: { name: 'Suitcase', size: [4, 3], time: 1.1, rolls: [0, 2], entries: [['camera', 2], ['necklace', 1.2], ['silverware', 1.7], ['laptop', 1], ['lighter', 2], ['cash', 3, 2, 10], ['pills', 1.6], ['watch', 1.4]] },
  toolChest: { name: 'Tool chest', size: [4, 3], time: 1.2, rolls: [1, 2], entries: [['tools', 4], ['battery', 3], ['copper', 2.4], ['radio', 0.8]] },
  dresser: { name: 'Chest of drawers', size: [4, 3], time: 1.1, rolls: [0, 2], entries: [['necklace', 1.2], ['watch', 1.6], ['silverware', 1.7], ['lighter', 2.4], ['cash', 3, 2, 8], ['pills', 1.7], ['coins', 0.6], ['phone', 2]] },
  car: { name: 'Glove box', size: [2, 1], time: 1, rolls: [0, 1], entries: [['cola', 2], ['lighter', 2], ['cash', 2, 1, 5], ['phone', 1.5], ['bandage', 1.6], ['ration', 1.5]] },
};

/** What enemies carry besides their weapon, magazines and armour. */
export const POCKET_LOOT: Record<TierId, { chance: number; entries: Entry[] }> = {
  guard: { chance: 0.6, entries: [['cash', 4, 1, 6], ['lighter', 2], ['cola', 1.4], ['ration', 2], ['bandage', 2.4], ['phone', 1]] },
  soldier: { chance: 0.75, entries: [['cash', 3.5, 2, 9], ['bandage', 3, 1, 2], ['ration', 2.4], ['medkit', 0.5], ['watch', 0.7], ['radio', 0.3], ['5.6mm', 2, 8, 24]] },
  heavy: { chance: 1, entries: [['5.6mm', 3, 30, 60], ['medkit', 1.6], ['cash', 2, 6, 14], ['radio', 0.8], ['tools', 1], ['holo', 0.4], ['heavyStock', 0.4]] },
};

export function rollEntry(entries: Entry[], rng: Rng): { id: ItemId; n: number } {
  let left = rng.next() * entries.reduce((n, e) => n + e[1], 0);
  for (const [id, w, lo = 1, hi = lo] of entries) { left -= w; if (left <= 0) return { id, n: rng.int(lo, hi) }; }
  return { id: entries[0][0], n: 1 };
}
