import { ITEMS, type ItemDef, type ItemId, POCKETS, SLOTS, type SlotId } from '../data/items.ts';
import { WEAPONS, type WeaponId } from '../data/weapons.ts';
import { PARTS, type PartId, type PartSlot } from '../data/attachments.ts';
import { type Magazine, type WeaponItem, fit, isLong, makeMag, makeWeapon } from './armoury.ts';

/** One thing in the world, a grid or an equipment slot. */
export interface Item {
  uid: number;
  id: ItemId;
  /** Stack size. */
  n: number;
  x: number; y: number; rot: boolean;
  weapon?: WeaponItem;
  mag?: Magazine;
  /** Durability left on armour and helmets. */
  wear?: number;
  /** Storage inside a rig or backpack. */
  box?: Grid;
  /** Part of the free kit: worth nothing. */
  issued?: boolean;
}

let nextUid = 1;

export function makeItem(id: ItemId, n = 1): Item {
  const d = ITEMS[id], it: Item = { uid: nextUid++, id, n: Math.min(n, d.stack), x: 0, y: 0, rot: false };
  if (d.kind === 'weapon') it.weapon = makeWeapon(d.weapon!);
  if (d.kind === 'magazine') it.mag = makeMag(d.weapon!, d.rounds, d.rounds);
  if (d.durability) it.wear = d.durability;
  if (d.holds) it.box = new Grid(...d.holds, d.kind === 'rig' ? 'pouch' : 'bag');
  return it;
}
export const magItem = (mag: Magazine): Item => ({ uid: nextUid++, id: `${isLong(mag) ? 'long' : 'mag'}:${mag.weapon}` as ItemId, n: 1, x: 0, y: 0, rot: false, mag });
export const weaponItem = (weapon: WeaponItem): Item => ({ uid: nextUid++, id: weapon.def.id, n: 1, x: 0, y: 0, rot: false, weapon });
export const def = (i: Item): ItemDef => ITEMS[i.id];
export const sizeOf = (i: Item, rot = i.rot): [number, number] => (rot ? [def(i).h, def(i).w] : [def(i).w, def(i).h]);

const magId = (m: Magazine): ItemId => `${isLong(m) ? 'long' : 'mag'}:${m.weapon}` as ItemId;
export const partsOf = (w: WeaponItem): PartId[] => Object.values(w.parts);
const ammoWeight = (weapon: WeaponId, n: number): number => ITEMS[WEAPONS[weapon].ammo].weight * n;

export function weightOf(i: Item): number {
  let kg = def(i).weight * i.n;
  if (i.weapon) kg += ammoWeight(i.weapon.def.id, (i.weapon.chambered ? 1 : 0) + (i.weapon.mag ? i.weapon.mag.rounds : i.weapon.tube)) + (i.weapon.mag ? ITEMS[magId(i.weapon.mag)].weight : 0) + partsOf(i.weapon).reduce((n, p) => n + PARTS[p].weight, 0);
  if (i.mag) kg += ammoWeight(i.mag.weapon, i.mag.rounds);
  if (i.box) kg += i.box.weight();
  return kg;
}

/** Worth in marks, contents included. Worn things and issued things are worth less. */
export function valueOf(i: Item): number {
  if (i.issued) return i.box ? i.box.value() : 0;
  const d = def(i);
  let v = d.value * i.n;
  if (i.weapon) v = v * (0.35 + 0.65 * i.weapon.condition) + ammoValue(i.weapon.def.id, i.weapon.mag ? i.weapon.mag.rounds : i.weapon.tube) + partsOf(i.weapon).reduce((n, p) => n + ITEMS[p].value, 0);
  if (i.mag) v += ammoValue(i.mag.weapon, i.mag.rounds);
  if (d.durability) v *= 0.15 + 0.85 * ((i.wear ?? 0) / d.durability);
  if (i.box) v += i.box.value();
  return Math.round(v);
}
const ammoValue = (weapon: WeaponId, n: number): number => ITEMS[WEAPONS[weapon].ammo].value * n;

/** Whether two items can share a stack. */
export const stacks = (a: Item, b: Item): boolean => a.id === b.id && a !== b && def(a).stack > 1 && !!a.issued === !!b.issued;

export interface Spot { x: number; y: number; rot: boolean }

/** Rectangular storage. Items never overlap and never stick out. */
export class Grid {
  readonly w: number; h: number;
  readonly items: Item[] = [];
  /** Storage that never travels, so it may hold packed bags. */
  readonly fixed: boolean;
  /** Pouches: nothing longer than two cells goes in. */
  readonly pouch: boolean;
  constructor(w: number, h: number, kind: 'bag' | 'pouch' | 'fixed' = 'bag') { this.w = w; this.h = h; this.fixed = kind === 'fixed'; this.pouch = kind === 'pouch'; }

  weight(): number { return this.items.reduce((n, i) => n + weightOf(i), 0); }
  value(): number { return this.items.reduce((n, i) => n + valueOf(i), 0); }
  has(i: Item): boolean { return this.items.includes(i); }

  at(x: number, y: number): Item | null {
    return this.items.find((i) => { const [w, h] = sizeOf(i); return x >= i.x && x < i.x + w && y >= i.y && y < i.y + h; }) ?? null;
  }

  /** Room for `it` at a cell, ignoring the items in `skip`. */
  fits(it: Item, x: number, y: number, rot: boolean, skip: Item[] = []): boolean {
    const [w, h] = sizeOf(it, rot);
    if (x < 0 || y < 0 || x + w > this.w || y + h > this.h) return false;
    return !this.items.some((o) => {
      if (o === it || skip.includes(o)) return false;
      const [a, b] = sizeOf(o);
      return x < o.x + a && x + w > o.x && y < o.y + b && y + h > o.y;
    });
  }

  find(it: Item, skip: Item[] = []): Spot | null {
    const turns = def(it).w === def(it).h ? [it.rot] : [it.rot, !it.rot];
    // Pouches fill up column by column, which leaves square gaps instead of a thin strip.
    const [m, n] = this.pouch ? [this.w, this.h] : [this.h, this.w];
    for (const rot of turns) for (let a = 0; a < m; a++) for (let b = 0; b < n; b++) { const [x, y] = this.pouch ? [a, b] : [b, a]; if (this.fits(it, x, y, rot, skip)) return { x, y, rot }; }
    return null;
  }

  /** Whether this kind of thing may go in here at all. */
  allows(it: Item): boolean { return this.refuses(it) === null; }
  refuses(it: Item): string | null {
    if (this.pouch && Math.max(def(it).w, def(it).h) > 2) return 'Too big for pouches';
    if (it.box && it.box === this) return 'Cannot hold itself';
    return it.box && !this.fixed && it.box.items.length ? 'Empty it first' : null;
  }

  put(it: Item, s: Spot): boolean {
    if (!this.allows(it) || !this.fits(it, s.x, s.y, s.rot)) return false;
    it.x = s.x; it.y = s.y; it.rot = s.rot;
    if (!this.has(it)) this.items.push(it);
    return true;
  }

  /** Tops up matching stacks, then looks for free space. Returns false when some of it is left over. */
  add(it: Item): boolean {
    if (!this.allows(it)) return false;
    for (const o of this.items) if (stacks(it, o)) pour(it, o);
    if (it.n <= 0) return true;
    const s = this.find(it);
    return s !== null && this.put(it, s);
  }
  remove(it: Item): void { const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); }
}

/** Moves as much of one stack onto another as fits. */
export function pour(from: Item, to: Item): number {
  const n = Math.min(from.n, def(to).stack - to.n);
  from.n -= n; to.n += n;
  return n;
}

export type Holder = Grid | SlotId;

/** Everything the player has on them: equipment slots, pockets, and the storage in the rig and backpack. */
export class Carry {
  readonly slots: Record<SlotId, Item | null> = { primary1: null, primary2: null, sidearm: null, helmet: null, armour: null, rig: null, backpack: null };
  readonly pockets = new Grid(...POCKETS, 'pouch');

  /** Open storage in the order hands reach for it. */
  grids(): Grid[] { return [this.slots.rig?.box, this.pockets, this.slots.backpack?.box].filter((g): g is Grid => !!g); }
  /** Every item, contents of worn bags included. */
  all(): Item[] { return [...SLOTS.flatMap((s) => this.slots[s.id] ?? []), ...this.grids().flatMap((g) => g.items)]; }
  weight(): number { return this.pockets.weight() + SLOTS.reduce((n, s) => n + (this.slots[s.id] ? weightOf(this.slots[s.id]!) : 0), 0); }
  value(): number { return this.pockets.value() + SLOTS.reduce((n, s) => n + (this.slots[s.id] ? valueOf(this.slots[s.id]!) : 0), 0); }
  empty(): boolean { return this.all().length === 0; }

  holderOf(it: Item): Holder | null {
    for (const s of SLOTS) if (this.slots[s.id] === it) return s.id;
    return this.grids().find((g) => g.has(it)) ?? null;
  }
  detach(it: Item): void { const h = this.holderOf(it); if (h instanceof Grid) h.remove(it); else if (h) this.slots[h] = null; }

  /** Stows an item where it is quickest to reach. Loot goes to the backpack first. */
  stow(it: Item): boolean {
    const k = def(it).kind, quick = k === 'magazine' || k === 'ammo' || k === 'medical' || k === 'food', g = this.grids();
    const bag = this.slots.backpack?.box, order = quick || !bag ? g : [bag, ...g.filter((x) => x !== bag)];
    for (const q of order) for (const o of q.items) if (stacks(it, o)) pour(it, o);
    return it.n <= 0 || order.some((q) => q.add(it));
  }

  /** First free matching slot, or null. */
  freeSlot(it: Item): SlotId | null { return SLOTS.find((s) => s.takes(def(it)) && !this.slots[s.id])?.id ?? null; }

  /** Wears it, holds it or stows it. */
  take(it: Item): boolean {
    const s = this.freeSlot(it);
    if (s) { this.slots[s] = it; return true; }
    return this.stow(it);
  }

  // ---- What the hands need --------------------------------------------------------------------------------------

  mags(weapon?: WeaponId): Item[] { return this.grids().flatMap((g) => g.items.filter((i) => i.mag && (!weapon || i.mag.weapon === weapon))); }
  count(id: ItemId): number { return this.grids().reduce((n, g) => n + g.items.reduce((m, i) => m + (i.id === id ? i.n : 0), 0), 0); }
  /** Uses up one, from the smallest stack. */
  spend(id: ItemId, n = 1): number {
    let left = n;
    const found = this.grids().flatMap((g) => g.items.filter((i) => i.id === id).map((i) => ({ g, i }))).sort((a, b) => a.i.n - b.i.n);
    for (const { g, i } of found) { const k = Math.min(left, i.n); i.n -= k; left -= k; if (i.n <= 0) g.remove(i); if (!left) break; }
    return n - left;
  }
  give(id: ItemId, n = 1): boolean {
    while (n > 0) { const it = makeItem(id, n), took = it.n; if (!this.stow(it)) return false; n -= took; }
    return true;
  }
  /** What to eat next, when the player picked something. */
  meal: ItemId | null = null;
  /** The dressing or kit picked on the inventory screen, for the next use. */
  aid: ItemId | null = null;
  /** What a healing key uses: the picked one, else the quick dressing first, and a trauma kit only when a medkit would not be enough. */
  remedy(kind: 'bandage' | 'medkit', health: number): ItemId | null {
    const both: ItemId[] = kind === 'bandage' ? ['dressing', 'bandage'] : health < 35 ? ['traumaKit', 'medkit'] : ['medkit', 'traumaKit'];
    return (this.aid && both.includes(this.aid) && this.count(this.aid) ? this.aid : both.find((i) => this.count(i))) ?? null;
  }
  food(): Item | null { const all = this.grids().flatMap((g) => g.items).filter((i) => def(i).kind === 'food'); return all.find((i) => i.id === this.meal) ?? all[0] ?? null; }
}

/** Pushes loose rounds from a stack into a magazine. Returns how many went in. */
export function loadRounds(stack: Item, mag: Magazine, limit = Infinity): number {
  if (def(stack).ammo !== mag.ammo) return 0;
  const n = Math.min(stack.n, mag.capacity - mag.rounds, limit);
  stack.n -= n; mag.rounds += n;
  return n;
}

export type Target = { slot: SlotId } | ({ grid: Grid } & Spot);

/**
 * The one way items change place by hand. Returns null when it worked, or the reason it did not.
 * `from` is where the item is now; `null` means it lies in the open.
 */
export function move(carry: Carry, it: Item, from: Holder | null, to: Target): string | null {
  const lift = (): void => { if (from instanceof Grid) from.remove(it); else if (from) carry.slots[from] = null; };
  if ('slot' in to) {
    const slot = SLOTS.find((s) => s.id === to.slot)!;
    if (from === to.slot) return null;
    if (!slot.takes(def(it))) return `Does not go in the ${slot.label.toLowerCase()} slot`;
    const old = carry.slots[to.slot];
    if (!old) { lift(); carry.slots[to.slot] = it; return null; }
    // Swap: the old one takes the place of the new one, or any free place next to it.
    if (from instanceof Grid) {
      const no = from.refuses(old);
      if (no) return no === 'Empty it first' ? `Empty the ${def(old).name.toLowerCase()} first` : no;
      const s = from.fits(old, it.x, it.y, old.rot, [it]) ? { x: it.x, y: it.y, rot: old.rot } : from.find(old, [it]);
      if (!s) return 'No room to swap';
      lift(); carry.slots[to.slot] = it; from.put(old, s);
      return null;
    }
    if (from) { carry.slots[from] = old; carry.slots[to.slot] = it; return null; }
    return 'Slot is taken';
  }
  const { grid } = to;
  if (it.box && holds(it.box, grid)) return 'Cannot hold itself';
  const no = grid.refuses(it);
  if (no) return no;
  const [w, h] = sizeOf(it, to.rot), over = new Set<Item>();
  for (let y = to.y; y < to.y + h; y++) for (let x = to.x; x < to.x + w; x++) { const o = grid.at(x, y); if (o && o !== it) over.add(o); }
  if (over.size === 1) {
    const o = [...over][0];
    if (stacks(it, o) && o.n < def(o).stack) { pour(it, o); if (it.n <= 0) lift(); return null; }
    if (o.mag && def(it).ammo === o.mag.ammo) { if (!loadRounds(it, o.mag)) return 'Magazine is full'; if (it.n <= 0) lift(); return null; }
  }
  if (over.size) return 'No room there';
  if (!grid.fits(it, to.x, to.y, to.rot)) return 'No room there';
  lift(); grid.put(it, to);
  return null;
}
const holds = (outer: Grid, g: Grid): boolean => outer === g || outer.items.some((i) => i.box && holds(i.box, g));

/** Sends an item to the first place it fits in a list of grids. */
export function send(carry: Carry, it: Item, from: Holder | null, to: Grid[]): string | null {
  const targets = to.filter((g) => g !== from && !(it.box && holds(it.box, g)));
  if (targets.length && targets.every((g) => !g.allows(it))) return targets[0].refuses(it);
  for (const g of targets) if (g.allows(it)) for (const o of g.items) if (stacks(it, o)) pour(it, o);
  const lift = (): void => { if (from instanceof Grid) from.remove(it); else if (from) carry.slots[from] = null; };
  if (it.n <= 0) { lift(); return null; }
  for (const g of targets) { if (!g.allows(it)) continue; const s = g.find(it); if (s) { lift(); g.put(it, s); return null; } }
  return 'No room';
}

/** Breaks a stack in two, if there is room for the second half. */
export function split(it: Item, grid: Grid): string | null {
  if (it.n < 2) return 'Nothing to split';
  const half: Item = { ...it, uid: nextUid++, n: Math.floor(it.n / 2) }, s = grid.find(half);
  if (!s) return 'No room';
  it.n -= half.n; grid.put(half, s);
  return null;
}

/** Takes the magazine or shells out of a weapon that is not in the hands. */
export function unload(it: Item, into: (i: Item) => boolean): string | null {
  const w = it.weapon;
  if (!w) return null;
  if (w.def.reload.type === 'tube') {
    const n = w.tube + (w.chambered ? 1 : 0);
    if (!n) return 'Already empty';
    const shells = makeItem(w.def.ammo, n);
    if (!into(shells)) { w.tube = shells.n; w.chambered = false; return 'No room'; }
    w.tube = 0; w.chambered = false;
    return null;
  }
  if (w.mag) { const m = magItem(w.mag); if (w.chambered && w.mag.rounds < w.mag.capacity) { w.mag.rounds++; w.chambered = false; } if (!into(m)) return 'No room'; w.mag = null; return null; }
  if (w.chambered) { if (!into(makeItem(w.def.ammo, 1))) return 'No room'; w.chambered = false; return null; }
  return 'Already empty';
}

/** The kit every operative can fall back on. Never worth anything. */
/** `loan` adds a worn submachine gun with one spare magazine, for someone who keeps losing. */
export function issuedKit(carry: Carry, loan = false): void {
  const mark = (i: Item): Item => { i.issued = true; return i; };
  carry.slots.sidearm = mark(makeItem('tarnp9'));
  // Without a pack the cases some contracts ask for would not fit anywhere.
  carry.slots.backpack ??= mark(makeItem('dayPack'));
  for (let i = 0; i < 2; i++) carry.stow(mark(makeItem('mag:tarnp9')));
  carry.stow(mark(makeItem('bandage')));
  if (loan) { const g = mark(makeItem('vesk9')); g.weapon!.condition = 0.5; carry.slots.primary1 = g; carry.stow(mark(makeItem('mag:vesk9'))); }
}

// ---- Saving -------------------------------------------------------------------------------------------------------

export interface SavedItem { id: string; n?: number; x: number; y: number; r?: 1; w?: { c: 0 | 1; m: number | null; t: number; f: number; k: number; /** Fitted parts, and 1 with a long magazine in. */ p?: string[]; l?: 1 }; m?: number; d?: number; b?: SavedItem[]; i?: 1 }
export interface SavedCarry { slots: Partial<Record<SlotId, SavedItem>>; pockets: SavedItem[] }

export function packItem(i: Item): SavedItem {
  const s: SavedItem = { id: i.id, x: i.x, y: i.y };
  if (i.n !== 1) s.n = i.n;
  if (i.rot) s.r = 1;
  if (i.weapon) s.w = { c: i.weapon.chambered ? 1 : 0, m: i.weapon.mag ? i.weapon.mag.rounds : null, t: i.weapon.tube, f: i.weapon.mode, k: Math.round(i.weapon.condition * 1e4) / 1e4, ...(partsOf(i.weapon).length && { p: partsOf(i.weapon) }), ...(i.weapon.mag && isLong(i.weapon.mag) && { l: 1 as const }) };
  if (i.mag) s.m = i.mag.rounds;
  if (i.wear !== undefined) s.d = Math.round(i.wear * 10) / 10;
  if (i.box) s.b = i.box.items.map(packItem);
  if (i.issued) s.i = 1;
  return s;
}

const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const int = (v: unknown, lo: number, hi: number, or: number): number => Math.floor(num(v, lo, hi, or));

/** Rebuilds an item from saved data. Unknown items are left out and every number is kept within its limits. */
export function unpackItem(v: unknown): Item | null {
  const s = v as SavedItem | null;
  if (!s || typeof s !== 'object' || !Object.hasOwn(ITEMS, s.id)) return null;
  const it = makeItem(s.id as ItemId), d = def(it);
  it.n = int(s.n, 1, d.stack, 1); it.x = int(s.x, 0, 99, 0); it.y = int(s.y, 0, 99, 0); it.rot = s.r === 1;
  if (it.weapon) {
    const w = it.weapon, q = s.w;
    if (Array.isArray(q?.p)) for (const id of q.p) if (Object.hasOwn(PARTS, id)) fit(w, PARTS[id as PartId].slot as PartSlot, id as PartId);
    w.chambered = q?.c === 1; w.condition = num(q?.k, 0, 1, 1); w.mode = int(q?.f, 0, w.def.modes.length - 1, 0);
    if (w.def.reload.type === 'tube') w.tube = int(q?.t, 0, w.def.capacity, 0);
    else if (typeof q?.m === 'number') { const n = q.l === 1 ? ITEMS[`long:${w.def.id}` as ItemId].rounds! : w.def.capacity; w.mag = makeMag(w.def.id, int(q.m, 0, n, 0), n); } else w.mag = null;
  }
  if (it.mag) it.mag.rounds = int(s.m, 0, it.mag.capacity, 0);
  if (d.durability) it.wear = num(s.d, 0, d.durability, d.durability);
  if (it.box) unpackInto(it.box, s.b);
  if (s.i === 1) it.issued = true;
  return it;
}

/** Fills a grid from saved items. Anything that no longer fits where it was is moved, never dropped silently. */
export function unpackInto(g: Grid, v: unknown): Item[] {
  const left: Item[] = [];
  if (!Array.isArray(v)) return left;
  for (const s of v) { const it = unpackItem(s); if (it && !g.put(it, it) && !g.add(it)) left.push(it); }
  return left;
}
export function packCarry(c: Carry): SavedCarry {
  const slots: SavedCarry['slots'] = {};
  for (const s of SLOTS) if (c.slots[s.id]) slots[s.id] = packItem(c.slots[s.id]!);
  return { slots, pockets: c.pockets.items.map(packItem) };
}
export function unpackCarry(v: unknown): Carry {
  const c = new Carry(), s = v as SavedCarry | null;
  if (!s || typeof s !== 'object') return c;
  for (const q of SLOTS) { const it = unpackItem(s.slots?.[q.id]); if (it && q.takes(def(it))) { it.x = it.y = 0; c.slots[q.id] = it; } }
  unpackInto(c.pockets, s.pockets);
  return c;
}
