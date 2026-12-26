import { PARTS, type PartId } from './attachments.ts';
import { type AmmoId, WEAPONS, type WeaponId } from './weapons.ts';

/** Everything that can be carried, stored, bought or sold. Sizes are in grid cells, weights in kg, values in marks. */
export type Rarity = 'common' | 'uncommon' | 'rare';
export type ItemKind = 'weapon' | 'magazine' | 'ammo' | 'medical' | 'food' | 'armour' | 'helmet' | 'rig' | 'backpack' | 'valuable' | 'contract' | 'attachment';

export type ItemId =
  | WeaponId | PartId | 'long:ar6' | 'long:vesk9' | 'long:tarnp9' | 'mag:ar6' | 'mag:vesk9' | 'mag:tarnp9' | '5.6mm' | '9mm' | '12ga'
  | 'bandage' | 'medkit' | 'dressing' | 'traumaKit' | 'ration' | 'peaches' | 'cola'
  | 'patrolVest' | 'plateVest' | 'ridgeHelmet' | 'chestRig' | 'assaultRig' | 'dayPack' | 'fieldPack'
  | 'watch' | 'necklace' | 'coins' | 'lighter' | 'phone' | 'camera' | 'laptop' | 'drive' | 'copper' | 'tools' | 'radio' | 'pills' | 'battery' | 'silverware' | 'whisky' | 'cash'
  | 'dossier' | 'medCase' | 'dogTag' | 'keyHollow' | 'keyMeridian';

export interface ItemDef {
  id: ItemId;
  name: string;
  kind: ItemKind;
  w: number; h: number;
  weight: number;
  value: number;
  rarity: Rarity;
  /** How many share one cell block. */
  stack: number;
  text: string;
  weapon?: WeaponId;
  ammo?: AmmoId;
  /** Rounds a magazine holds, when it is not the weapon's usual one. */
  rounds?: number;
  part?: PartId;
  /** Full durability of armour. */
  durability?: number;
  /** Storage inside rigs and backpacks. */
  holds?: [w: number, h: number];
  /** Seconds to eat, and how long and how strongly stamina benefits. */
  food?: { time: number; lasts: number; regen: number; use: number };
}

const list: ItemDef[] = [
  { id: 'ar6', name: 'Harrow AR-6', kind: 'weapon', w: 5, h: 2, weight: WEAPONS.ar6.weight, value: 1500, rarity: 'uncommon', stack: 1, weapon: 'ar6', text: 'Service rifle in 5.6mm. Reliable at any range the district allows.' },
  { id: 'vesk9', name: 'Vesk-9', kind: 'weapon', w: 3, h: 2, weight: WEAPONS.vesk9.weight, value: 950, rarity: 'uncommon', stack: 1, weapon: 'vesk9', text: 'Short 9mm submachine gun with a very high rate of fire. Weak past forty metres.' },
  { id: 'brack12', name: 'Brack 12', kind: 'weapon', w: 5, h: 2, weight: WEAPONS.brack12.weight, value: 820, rarity: 'uncommon', stack: 1, weapon: 'brack12', text: 'Pump shotgun. Six shells in the tube, loaded one at a time.' },
  { id: 'tarnp9', name: 'Tarn P9', kind: 'weapon', w: 2, h: 1, weight: WEAPONS.tarnp9.weight, value: 300, rarity: 'common', stack: 1, weapon: 'tarnp9', text: 'Common 9mm sidearm, carried by police and everyone who robbed them.' },
  { id: 'mag:ar6', name: 'AR-6 magazine', kind: 'magazine', w: 1, h: 2, weight: 0.12, value: 40, rarity: 'common', stack: 1, weapon: 'ar6', text: 'Holds 30 rounds of 5.6mm.' },
  { id: 'mag:vesk9', name: 'Vesk-9 magazine', kind: 'magazine', w: 1, h: 2, weight: 0.12, value: 34, rarity: 'common', stack: 1, weapon: 'vesk9', text: 'Holds 32 rounds of 9mm.' },
  { id: 'mag:tarnp9', name: 'Tarn P9 magazine', kind: 'magazine', w: 1, h: 1, weight: 0.1, value: 20, rarity: 'common', stack: 1, weapon: 'tarnp9', text: 'Holds 15 rounds of 9mm.' },
  { id: 'long:ar6', name: 'AR-6 long magazine', kind: 'magazine', w: 1, h: 2, weight: 0.24, value: 170, rarity: 'uncommon', stack: 1, weapon: 'ar6', rounds: 45, text: 'Holds 45 rounds of 5.6mm. Heavier, and slower to change.' },
  { id: 'long:vesk9', name: 'Vesk-9 long magazine', kind: 'magazine', w: 1, h: 2, weight: 0.22, value: 140, rarity: 'uncommon', stack: 1, weapon: 'vesk9', rounds: 46, text: 'Holds 46 rounds of 9mm. Heavier, and slower to change.' },
  { id: 'long:tarnp9', name: 'Tarn P9 long magazine', kind: 'magazine', w: 1, h: 2, weight: 0.16, value: 80, rarity: 'uncommon', stack: 1, weapon: 'tarnp9', rounds: 22, text: 'Holds 22 rounds of 9mm. Sticks out of the grip, and slower to change.' },
  { id: '5.6mm', name: '5.6mm rounds', kind: 'ammo', w: 1, h: 1, weight: 0.012, value: 3, rarity: 'common', stack: 60, ammo: '5.6mm', text: 'Rifle ammunition for the AR-6. Goes into magazines.' },
  { id: '9mm', name: '9mm rounds', kind: 'ammo', w: 1, h: 1, weight: 0.008, value: 2, rarity: 'common', stack: 60, ammo: '9mm', text: 'Fits Vesk-9 and Tarn P9 magazines.' },
  { id: '12ga', name: '12 gauge shells', kind: 'ammo', w: 1, h: 1, weight: 0.045, value: 7, rarity: 'common', stack: 20, ammo: '12ga', text: 'Buckshot for the Brack 12. Loaded straight from the pouch.' },
  { id: 'bandage', name: 'Bandage', kind: 'medical', w: 1, h: 1, weight: 0.05, value: 35, rarity: 'common', stack: 3, text: 'Stops bleeding. Does not restore health.' },
  { id: 'medkit', name: 'Medkit', kind: 'medical', w: 2, h: 1, weight: 0.6, value: 180, rarity: 'uncommon', stack: 1, text: 'Restores 65 health. Takes a few seconds, so find cover first.' },
  { id: 'dressing', name: 'Pressure dressing', kind: 'medical', w: 1, h: 1, weight: 0.08, value: 80, rarity: 'uncommon', stack: 2, text: 'Stops bleeding in half the time of a bandage and restores 15 health.' },
  { id: 'traumaKit', name: 'Trauma kit', kind: 'medical', w: 2, h: 1, weight: 0.9, value: 460, rarity: 'rare', stack: 1, text: 'Restores full health and stops bleeding. Takes longer than a medkit.' },
  { id: 'ration', name: 'Ration bar', kind: 'food', w: 1, h: 1, weight: 0.1, value: 25, rarity: 'common', stack: 2, food: { time: 2.4, lasts: 150, regen: 1.3, use: 0.85 }, text: 'Civil defence issue. Better stamina for two and a half minutes.' },
  { id: 'peaches', name: 'Tinned peaches', kind: 'food', w: 1, h: 1, weight: 0.45, value: 45, rarity: 'common', stack: 1, food: { time: 3.6, lasts: 300, regen: 1.45, use: 0.75 }, text: 'Heavy, sweet and worth it. Better stamina for five minutes.' },
  { id: 'cola', name: 'Tin of cola', kind: 'food', w: 1, h: 1, weight: 0.35, value: 30, rarity: 'common', stack: 1, food: { time: 1.8, lasts: 100, regen: 1.6, use: 0.8 }, text: 'Quick to drink. Much better stamina for a short while.' },
  { id: 'patrolVest', name: 'Patrol vest', kind: 'armour', w: 3, h: 3, weight: 4, value: 620, rarity: 'uncommon', stack: 1, durability: 90, text: 'Plates front and back. Halves torso damage until it is worn out.' },
  { id: 'plateVest', name: 'Rampart plate carrier', kind: 'armour', w: 3, h: 3, weight: 7.5, value: 1500, rarity: 'rare', stack: 1, durability: 170, text: 'Contractor issue. Lasts nearly twice as long as a patrol vest, and you feel every kilo of it.' },
  { id: 'ridgeHelmet', name: 'Ridge helmet', kind: 'helmet', w: 2, h: 2, weight: 1.3, value: 380, rarity: 'uncommon', stack: 1, durability: 60, text: 'Army shell with the unit marks ground off. Can turn a fatal head hit into a bad one.' },
  { id: 'chestRig', name: 'Chest rig', kind: 'rig', w: 3, h: 2, weight: 0.6, value: 160, rarity: 'common', stack: 1, holds: [5, 2], text: 'Ten pouches across the chest.' },
  { id: 'assaultRig', name: 'Assault rig', kind: 'rig', w: 3, h: 2, weight: 1, value: 420, rarity: 'uncommon', stack: 1, holds: [6, 3], text: 'Eighteen pouches. Made for people who expect a long day.' },
  { id: 'dayPack', name: 'Day pack', kind: 'backpack', w: 3, h: 3, weight: 0.8, value: 190, rarity: 'common', stack: 1, holds: [5, 4], text: 'A school bag, going by the name inked inside.' },
  { id: 'fieldPack', name: 'Field pack', kind: 'backpack', w: 4, h: 4, weight: 1.9, value: 560, rarity: 'uncommon', stack: 1, holds: [6, 6], text: 'Army rucksack. Room for a rifle and a good haul.' },
  { id: 'watch', name: 'Wristwatch', kind: 'valuable', w: 1, h: 1, weight: 0.1, value: 260, rarity: 'uncommon', stack: 1, text: 'Stopped at 02:41, like most watches in the district.' },
  { id: 'necklace', name: 'Gold necklace', kind: 'valuable', w: 1, h: 1, weight: 0.05, value: 340, rarity: 'rare', stack: 1, text: 'Left on a bathroom shelf by somebody in a hurry.' },
  { id: 'coins', name: 'Coin collection', kind: 'valuable', w: 2, h: 1, weight: 0.7, value: 420, rarity: 'rare', stack: 1, text: 'An album of old marks. The new ones buy less every week.' },
  { id: 'lighter', name: 'Silver lighter', kind: 'valuable', w: 1, h: 1, weight: 0.08, value: 95, rarity: 'common', stack: 1, text: 'Engraved: for the late shifts.' },
  { id: 'phone', name: 'Mobile phone', kind: 'valuable', w: 1, h: 1, weight: 0.2, value: 80, rarity: 'common', stack: 1, text: 'No network since the evacuation. The parts still sell.' },
  { id: 'camera', name: 'Camera', kind: 'valuable', w: 2, h: 1, weight: 0.8, value: 230, rarity: 'uncommon', stack: 1, text: 'The film is still in it. Buyers prefer not to ask.' },
  { id: 'laptop', name: 'Laptop', kind: 'valuable', w: 3, h: 2, weight: 2.1, value: 520, rarity: 'uncommon', stack: 1, text: 'Company property, once. Bulky, but it sells well.' },
  { id: 'drive', name: 'Hard drive', kind: 'valuable', w: 1, h: 1, weight: 0.4, value: 310, rarity: 'rare', stack: 1, text: 'Somebody will pay for whatever is on it.' },
  { id: 'copper', name: 'Copper wire', kind: 'valuable', w: 2, h: 2, weight: 5.5, value: 240, rarity: 'common', stack: 1, text: 'A full spool. Very heavy for what it brings.' },
  { id: 'tools', name: 'Tool roll', kind: 'valuable', w: 2, h: 1, weight: 2.4, value: 170, rarity: 'common', stack: 1, text: 'Good steel. Workshops always need more.' },
  { id: 'radio', name: 'Field radio', kind: 'valuable', w: 2, h: 2, weight: 3.2, value: 460, rarity: 'uncommon', stack: 1, text: 'Short range works. Turn the dial any further and there is only a flat, even tone.' },
  { id: 'pills', name: 'Prescription drugs', kind: 'valuable', w: 1, h: 1, weight: 0.15, value: 150, rarity: 'uncommon', stack: 2, text: 'Heart tablets. Clinics outside the cordon have none left.' },
  { id: 'battery', name: 'Battery pack', kind: 'valuable', w: 1, h: 1, weight: 0.9, value: 85, rarity: 'common', stack: 1, text: 'Holds a charge. Rarer than it sounds.' },
  { id: 'silverware', name: 'Silver cutlery', kind: 'valuable', w: 2, h: 1, weight: 1.5, value: 280, rarity: 'uncommon', stack: 1, text: 'A wedding set in its case, one spoon missing.' },
  { id: 'whisky', name: 'Bottle of whisky', kind: 'valuable', w: 1, h: 2, weight: 1.2, value: 140, rarity: 'common', stack: 1, text: 'Twelve years old when it was bottled. Fragile, so nobody stacks it.' },
  { id: 'cash', name: 'Banknotes', kind: 'valuable', w: 1, h: 1, weight: 0.02, value: 12, rarity: 'common', stack: 20, text: 'Old marks, still exchanged at the full rate.' },
  { id: 'dossier', name: 'Document case', kind: 'contract', w: 2, h: 2, weight: 1.4, value: 0, rarity: 'rare', stack: 1, text: 'Sealed. The client wants it back the same way.' },
  { id: 'medCase', name: 'Medical case', kind: 'contract', w: 2, h: 2, weight: 3.4, value: 0, rarity: 'rare', stack: 1, text: 'Insulin and antibiotics, packed in foam. The relief camp is waiting for it.' },
  { id: 'dogTag', name: 'Identity tag', kind: 'contract', w: 1, h: 1, weight: 0.02, value: 0, rarity: 'rare', stack: 1, text: 'Proof for the client. The unit number has been scratched out.' },
  { id: 'keyHollow', name: 'Grate key', kind: 'contract', w: 1, h: 1, weight: 0.05, value: 0, rarity: 'uncommon', stack: 1, text: 'Hollow Road paints its keys yellow. This one opens the culvert behind the relay mast.' },
  { id: 'keyMeridian', name: 'Meridian pass', kind: 'contract', w: 1, h: 1, weight: 0.02, value: 0, rarity: 'uncommon', stack: 1, text: 'Plastic card, no photograph. Opens the barrier at the guarded dock.' },
  ...([
    ['redDot', 'Pinlight red dot', 1, 1, 420, 'uncommon', 'A small tube with a dot in it. Put the dot on the problem.'],
    ['holo', 'Halden holographic sight', 2, 1, 760, 'uncommon', 'Wide window with a ring and dot.'],
    ['scope', 'Tern scope', 2, 1, 1250, 'rare', 'Hunting glass on a service mount. Three times magnification.'],
    ['silencer56', '5.6mm suppressor', 2, 1, 980, 'rare', 'Screws on in place of the flash hider. Still loud, but not from far away.'],
    ['silencer9', '9mm suppressor', 2, 1, 640, 'uncommon', 'Fits the Vesk-9 and the Tarn P9.'],
    ['heavyBarrel', 'Heavy barrel', 3, 1, 1100, 'rare', 'Match barrel for the AR-6 with the maker\'s name filed off.'],
    ['choke', 'Full choke', 1, 1, 420, 'uncommon', 'Threads into the Brack 12 and keeps the shot together for longer.'],
    ['tubeExt', 'Tube extension', 2, 1, 480, 'uncommon', 'Two more shells under the barrel of the Brack 12.'],
    ['foregrip', 'Angled foregrip', 1, 1, 360, 'uncommon', 'Something to pull against. Fits the AR-6.'],
    ['heavyStock', 'Weighted stock', 2, 1, 620, 'uncommon', 'Cheek riser and a lead insert for the AR-6.'],
    ['recoilPad', 'Recoil pad', 1, 1, 260, 'common', 'Thick rubber for the end of the Brack 12.'],
    ['weaponLight', 'Weapon light', 1, 1, 300, 'uncommon', 'Clamps on any weapon. Uses the flashlight key.'],
  ] as const).map(([id, name, w, h, value, rarity, text]): ItemDef => ({ id, name, kind: 'attachment', w, h, weight: PARTS[id].weight, value, rarity, stack: 1, part: id, text })),
];

export const ITEMS = Object.fromEntries(list.map((d) => [d.id, d])) as Record<ItemId, ItemDef>;
export const ITEM_IDS = list.map((d) => d.id);
export const isItemId = (v: unknown): v is ItemId => typeof v === 'string' && Object.hasOwn(ITEMS, v);
export const KIND_LABEL: Record<ItemKind, string> = {
  weapon: 'Weapon', magazine: 'Magazine', ammo: 'Ammunition', medical: 'Medical', food: 'Food', armour: 'Body armour', helmet: 'Helmet', rig: 'Rig', backpack: 'Backpack', valuable: 'Valuable', contract: 'Contract item', attachment: 'Attachment',
};

export type SlotId = 'primary1' | 'primary2' | 'sidearm' | 'helmet' | 'armour' | 'rig' | 'backpack';
export const SLOTS: { id: SlotId; label: string; takes: (d: ItemDef) => boolean }[] = [
  { id: 'primary1', label: 'First primary', takes: (d) => d.kind === 'weapon' && WEAPONS[d.weapon!].slot === 'primary' },
  { id: 'primary2', label: 'Second primary', takes: (d) => d.kind === 'weapon' && WEAPONS[d.weapon!].slot === 'primary' },
  { id: 'sidearm', label: 'Sidearm', takes: (d) => d.kind === 'weapon' && WEAPONS[d.weapon!].slot === 'sidearm' },
  { id: 'helmet', label: 'Helmet', takes: (d) => d.kind === 'helmet' },
  { id: 'armour', label: 'Body armour', takes: (d) => d.kind === 'armour' },
  { id: 'rig', label: 'Rig', takes: (d) => d.kind === 'rig' },
  { id: 'backpack', label: 'Backpack', takes: (d) => d.kind === 'backpack' },
];

/** Pockets are always there. The stash belongs to the hideout. */
export const POCKETS: [number, number] = [6, 2];
export const STASH: [number, number] = [10, 30];

/** What the supplier in the hideout sells, and the share of an item's value paid and charged. `progress.ts` says from which level. */
export const TRADE = {
  buy: 1.35, sell: 0.55,
  stock: ['bandage', 'medkit', '9mm', '5.6mm', '12ga', 'mag:tarnp9', 'mag:vesk9', 'mag:ar6', 'tarnp9', 'brack12', 'vesk9', 'ar6', 'patrolVest', 'ridgeHelmet', 'chestRig', 'assaultRig', 'dayPack', 'fieldPack', 'ration', 'plateVest', 'redDot', 'holo', 'scope', 'silencer9', 'silencer56', 'foregrip', 'heavyStock', 'heavyBarrel', 'recoilPad', 'choke', 'tubeExt', 'weaponLight', 'long:tarnp9', 'long:vesk9', 'long:ar6'] as ItemId[],
  /** Ammunition is sold by the box. */
  bundle: { '9mm': 30, '5.6mm': 30, '12ga': 10 } as Partial<Record<ItemId, number>>,
};
