import { ACCEPTS, type Fitted, PARTS, PART_SLOT_LABEL, type PartId, type PartSlot, slotsOf, withParts } from '../data/attachments.ts';
import { ITEMS, type ItemId, SLOTS, TRADE } from '../data/items.ts';
import { RECIPES, STATIONS, type StationId, unlockLevel } from '../data/progress.ts';
import { WEAPONS, type WeaponDef } from '../data/weapons.ts';
import { type Item, def } from '../sim/inventory.ts';
import type { Profile } from '../sim/profile.ts';

export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement | null, text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent?.append(e); return e; };
export const marks = (n: number): string => `${Math.round(n).toLocaleString('en-GB')} marks`;

/** What the station screens need from the screen they are drawn in. */
export interface Bench {
  p: Profile; root: HTMLElement; icons: Record<ItemId, string>;
  button(parent: HTMLElement, text: string, run: () => void, cls?: string): HTMLButtonElement;
  /** Shows how something went, saves when it worked, and draws the screen again. */
  say(why: string | null, good: string): void;
  picture(item: Item, parts: Fitted): string;
  /** The operations room grew: put the new offers up. */
  board(): void;
  redraw(): void;
}

const needs = (b: Bench, parent: HTMLElement, list: [ItemId, number][]): void => { for (const [id, n] of list) { const have = b.p.have(id), e = make('span', `need${have < n ? ' short' : ''}`, parent), i = make('img', '', e); i.src = b.icons[id]; i.alt = ''; make('span', '', e, `${ITEMS[id].name}, ${Math.min(have, n)} of ${n}`); } };

/** The level of a station and what the next one takes. */
export function upgradePanel(b: Bench, parent: HTMLElement, id: StationId): void {
  const s = STATIONS[id], at = b.p.stations[id], next = b.p.nextUpgrade(id), e = make('div', 'upgrade', parent);
  make('h3', '', e, `${s.name}, level ${at} of 3`); make('p', 'dim', e, at === 1 ? s.base : s.next[at - 2].gives); if (!next) return;
  make('p', '', e, `Next: ${next.gives}`); needs(b, make('div', 'needs', e), next.parts);
  const why = b.p.upgradeBlocked(id), a = make('div', 'actions', e), go = b.button(a, `Upgrade for ${marks(next.money)}`, () => { const r = b.p.upgrade(id); if (!r && id === 'operations') b.board(); b.say(r, `${s.name} upgraded`); }); go.disabled = !!why; if (why) make('span', 'dim', a, why);
}

// ---- Workshop ------------------------------------------------------------------------------------------------------

/** What a weapon can do, in numbers a player can compare. `more` says whether higher is better. */
const STATS: { name: string; of: (d: WeaponDef) => number; show: (n: number) => string; more: boolean; only?: (d: WeaponDef) => boolean }[] = [
  { name: 'Recoil', of: (d) => d.recoil.pattern.reduce((n, [x, y]) => n + Math.hypot(x, y), 0) / d.recoil.pattern.length, show: (n) => `${n.toFixed(2)}° a shot`, more: false },
  { name: 'Spread, aimed', of: (d) => d.spread.ads + d.spread.pellet, show: (n) => `${n.toFixed(2)}°`, more: false },
  { name: 'Spread, from the hip', of: (d) => d.spread.hip + d.spread.pellet, show: (n) => `${n.toFixed(2)}°`, more: false },
  { name: 'Full damage up to', of: (d) => d.falloff[0], show: (n) => `${Math.round(n)} m`, more: true },
  { name: 'Magnification', of: (d) => d.handling.adsZoom, show: (n) => `${n.toFixed(1)} times`, more: true },
  { name: 'Time to aim', of: (d) => d.handling.ads, show: (n) => `${n.toFixed(2)} s`, more: false },
  { name: 'Time to draw', of: (d) => d.handling.draw, show: (n) => `${n.toFixed(2)} s`, more: false },
  { name: 'Sway', of: (d) => d.handling.sway, show: (n) => `${Math.round(n * 100)}%`, more: false },
  { name: 'Shots heard from', of: (d) => d.noise, show: (n) => `${Math.round(n)} m`, more: false },
  { name: 'Shells', of: (d) => d.capacity, show: (n) => String(n), more: true, only: (d) => d.reload.type === 'tube' },
  { name: 'Weight', of: (d) => d.weight, show: (n) => `${n.toFixed(2)} kg`, more: false },
];

export class Workshop {
  private uid = -1;

  private things(p: Profile): { it: Item; where: string }[] {
    const ok = (i: Item): boolean => !!i.weapon || !!def(i).durability, out: { it: Item; where: string }[] = [];
    for (const s of SLOTS) { const it = p.carry.slots[s.id]; if (it && ok(it)) out.push({ it, where: s.label }); }
    for (const g of p.carry.grids()) for (const it of g.items) if (ok(it)) out.push({ it, where: 'In your bags' });
    for (const it of p.stash.items) if (ok(it)) out.push({ it, where: 'Stash' });
    return out;
  }

  draw(b: Bench): void {
    const m = make('main', 'bench', b.root), all = this.things(b.p), list = make('nav', 'offers scroll', m), it = (all.find((q) => q.it.uid === this.uid) ?? all[0])?.it;
    if (!it) { make('p', '', m, 'Nothing here to work on. Weapons, vests and helmets you carry or keep in the stash show up here.'); upgradePanel(b, make('aside', 'scroll', m), 'workshop'); return; }
    const state = (q: Item): number => (q.weapon ? q.weapon.condition : (q.wear ?? 0) / def(q).durability!);
    for (const q of all) { const e = b.button(list, '', () => { this.uid = q.it.uid; b.redraw(); }, q.it === it ? 'on' : ''); make('strong', '', e, def(q.it).name); make('span', 'dim', e, `${q.where}   ${Math.round(state(q.it) * 100)}%`); }
    const worn = all.filter((q) => q.where !== 'Stash' && b.p.repairBlocked(q.it) !== 'Nothing to repair' && !q.it.issued && b.p.repairCost(q.it) > 0 && state(q.it) < b.p.repairLimit - 0.004), sum = worn.reduce((n, q) => n + b.p.repairCost(q.it), 0);
    if (worn.length > 1) { const e = b.button(list, `Repair everything you carry for ${marks(sum)}`, () => { let why: string | null = null; for (const q of worn) why = b.p.repair(q.it) ?? why; b.say(why, 'Everything you carry is repaired'); }); e.disabled = b.p.money < sum; }

    const mid = make('section', 'scroll work', m); make('h3', 'big', mid, def(it).name);
    const w = it.weapon, img = make('img', 'preview', mid); img.alt = def(it).name; img.src = w ? b.picture(it, w.parts) : b.icons[it.id];
    const fix = make('div', 'actions', mid), why = b.p.repairBlocked(it), cost = b.p.repairCost(it); make('span', '', fix, `Condition ${Math.round(state(it) * 100)}%`);
    if (!why || why === 'Not enough money') { const e = b.button(fix, `Repair to ${Math.round(b.p.repairLimit * 100)}% for ${marks(cost)}`, () => b.say(b.p.repair(it), `${def(it).name} repaired`)); e.disabled = !!why; } if (why) make('span', 'dim', fix, why);

    const side = make('aside', 'scroll', m); if (!w) { upgradePanel(b, side, 'workshop'); return; }
    make('h3', '', side, 'How it handles'); const t = make('dl', 'stats', side); make('p', 'dim', side, 'Point at a part to compare.');
    const compare = (parts: Fitted): void => {
      const now = w.def, then = withParts(WEAPONS[w.def.id], parts); t.replaceChildren();
      for (const s of STATS) { if (s.only && !s.only(now)) continue; const a = s.of(now), z = s.of(then), same = s.show(a) === s.show(z); make('dt', '', t, s.name); const dd = make('dd', '', t); make('span', '', dd, s.show(a)); if (!same) make('span', z > a === s.more ? 'better' : 'worse', dd, `${s.show(z)}, ${z > a === s.more ? 'better' : 'worse'}`); }
      img.src = b.picture(it, parts);
    };
    compare(w.parts); upgradePanel(b, side, 'workshop');
    if (it.issued) { make('p', 'dim', mid, 'Issued weapons stay as they are.'); return; }
    for (const slot of slotsOf(w.def.id)) {
      make('h4', '', mid, PART_SLOT_LABEL[slot]);
      for (const id of ACCEPTS[w.def.id].filter((q) => PARTS[q].slot === slot)) this.part(b, mid, it, slot, id, compare);
    }
  }

  private part(b: Bench, parent: HTMLElement, it: Item, slot: PartSlot, id: PartId, compare: (f: Fitted) => void): void {
    const w = it.weapon!, on = w.parts[slot] === id, d = ITEMS[id], P = PARTS[id], r = make('div', `ware part${on ? ' on' : ''}`, parent), i = make('img', '', r); i.src = b.icons[id]; i.alt = '';
    const t = make('div', '', r); make('span', '', t, d.name); make('span', 'dim', t, `${P.good}. ${P.bad}.`);
    const other: Fitted = { ...w.parts }; if (on) delete other[slot]; else other[slot] = id;
    for (const e of ['pointerenter', 'focusin'] as const) r.addEventListener(e, () => compare(other)); for (const e of ['pointerleave', 'focusout'] as const) r.addEventListener(e, () => compare(w.parts));
    if (on) { b.button(r, 'Take off', () => b.say(b.p.removePart(it, slot), `${d.name} is in the stash`)); return; }
    const have = b.p.have(id), level = unlockLevel(id), price = b.p.price(id);
    if (have) { b.button(r, have > 1 ? `Fit, you have ${have}` : 'Fit', () => b.say(b.p.fitPart(it, id), `${d.name} fitted`)); return; }
    if (b.p.level < level || !TRADE.stock.includes(id)) { make('span', 'dim', r, `Sold from level ${level}`); return; }
    const buy = b.button(r, `Buy and fit, ${marks(price)}`, () => b.say(b.p.buy(id) ?? b.p.fitPart(it, id), `${d.name} fitted`)); buy.disabled = b.p.money < price;
  }
}

// ---- Medical station -----------------------------------------------------------------------------------------------

export function clinic(b: Bench): void {
  const m = make('main', 'bench clinic', b.root), l = make('section', 'scroll', m); make('p', 'dim', l, 'You are patched up here for free after every deployment. What you take along you have to make, find or buy.');
  for (const r of RECIPES) {
    const d = ITEMS[r.id], e = make('div', 'ware recipe', l), i = make('img', '', e); i.src = b.icons[r.id]; i.alt = '';
    const t = make('div', '', e); make('span', '', t, r.n > 1 ? `${d.name}, ${r.n}` : d.name); make('span', 'dim', t, `${d.text} You have ${b.p.have(r.id)}.`); needs(b, make('div', 'needs', t), r.from);
    const why = b.p.craftBlocked(r); if (b.p.stations.medical < r.level) { make('span', 'dim', e, `Station level ${r.level}`); continue; }
    const go = b.button(e, 'Make', () => b.say(b.p.craft(r), `${d.name} is in the stash`)); go.disabled = !!why; go.setAttribute('aria-label', `Make ${d.name}${why ? `. ${why}` : ''}`);
  }
  upgradePanel(b, make('aside', 'scroll', m), 'medical');
}
