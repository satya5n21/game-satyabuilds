import { type Fitted, PARTS } from '../data/attachments.ts';
import { PATRON_TEXT, STANDING, unlockLevel } from '../data/progress.ts';
import { STORY } from '../data/story.ts';
import { CLIENTS, type ClientId, DIFFICULTY_LABEL, EXTRACT, LEVELS, TYPE_LABEL, ZONES } from '../data/contracts.ts';
import { PLAYER } from '../data/balance.ts';
import { ITEMS, type ItemId, type ItemKind, KIND_LABEL, SLOTS, type SlotId, TRADE } from '../data/items.ts';
import { CONDITIONS, type ConditionId } from '../data/conditions.ts';
import { DOCUMENTS, DOCUMENT_IDS, type DocumentId } from '../data/documents.ts';
import { FACTIONS } from '../data/factions.ts';
import { ZONE_NAME } from '../levels/district.ts';
import type { EntryDef, LevelDef, ZoneId } from '../levels/types.ts';
import { estimate, loadedRounds } from '../sim/armoury.ts';
import { type Contract, describeGoal } from '../sim/contracts.ts';
import type { GameSim } from '../sim/game.ts';
import { type Carry, Grid, type Holder, type Item, def, move, send, sizeOf, split, stacks, unload, valueOf, partsOf, weightOf } from '../sim/inventory.ts';
import type { Profile, Report } from '../sim/profile.ts';
import type { Settings } from './settings.ts';
import { type Bench, Workshop, clinic, make, marks, upgradePanel } from './stations.ts';
export { marks } from './stations.ts';

export type ScreenKind = 'inventory' | 'stash' | 'supplier' | 'missions' | 'deploy' | 'results' | 'archive' | 'document' | 'workshop' | 'clinic';
export interface ScreenHost {
  sim(): GameSim; profile(): Profile | null; district(): LevelDef; zones(): ZoneId[]; docs(): DocumentId[]; go(kind: ScreenKind): void;
  icons: Record<ItemId, string>;
  /** Something that is saved has changed. */
  changed(): void;
  close(): void; deploy(entry: string, condition: ConditionId): void; picture(item: Item, parts: Fitted): string; /** Calls for new offers, or only puts up what a larger board has room for. */ board(call: boolean): string | null; use(kind: 'bandage' | 'medkit' | 'food', id: ItemId): void;
  sound(kind: 'move' | 'press' | 'item' | 'deny'): void;
}

const kilos = (n: number): string => `${n.toFixed(1)} kg`;
const WEIGHT = PLAYER.weight;
const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' } as const;

interface Drag { it: Item; from: Holder; rot: boolean; ghost: HTMLElement; gx: number; gy: number; x: number; y: number; sx: number; sy: number; on: boolean }

/** Full screens over the running game: inventory, stash, supplier, contracts, deployment and results. */
export class Screens {
  kind: ScreenKind | null = null;
  readonly root: HTMLElement;
  private host: ScreenHost; private s: Settings; private sel: { it: Item; from: Holder } | null = null; private drag: Drag | null = null;
  private holders = new Map<string, Holder>(); private seen = ''; private t = 0; private message = ''; private bad = false; private pick: string | null = null; private entry = ''; private report: Report | null = null; private maps: Record<string, string> = {}; paper: DocumentId | null = null;
  private workshop = new Workshop(); private sky: ConditionId | null = null; private page0: 'crews' | 'history' = 'crews';
  private scroll = 0; private lastDown = { uid: -1, t: 0 };

  constructor(parent: HTMLElement, settings: Settings, host: ScreenHost) {
    this.host = host; this.s = settings; this.root = make('div', 'screen', parent);
    addEventListener('keydown', (e) => {
      if (!this.kind) return;
      const inBox = this.kind === 'inventory' || this.kind === 'stash' || this.kind === 'supplier';
      if (e.code === 'KeyR' && this.drag) { this.turn(); e.preventDefault(); return; }
      if (e.code === 'Escape' && this.drag) { this.endDrag(); e.preventDefault(); return; }
      if (e.code === 'Escape' || (inBox && (e.code === this.s.keys.inventory || e.code === 'Tab' && !this.root.contains(document.activeElement)))) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.host.close(); }
    }, true);
    addEventListener('pointermove', (e) => this.dragMove(e)); addEventListener('pointerup', (e) => this.dragEnd(e)); addEventListener('blur', () => this.endDrag());
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(kind: ScreenKind | null): void {
    this.endDrag(); this.kind = kind; this.sel = null; this.message = ''; this.scroll = 0; this.pick = this.host.profile()?.accepted ?? null;
    this.root.dataset.kind = kind ?? ''; this.render();
    if (kind && kind !== 'inventory') this.root.querySelector<HTMLElement>('button.primary, button')?.focus({ preventScroll: true });
  }
  showResults(r: Report): void { this.report = r; this.show('results'); }

  /** Redraws when the game changed something underneath: a magazine filled up, a body went out of reach. */
  update(dt: number): void {
    if (this.kind !== 'inventory' && this.kind !== 'stash' && this.kind !== 'supplier') return;
    this.t -= dt; if (this.t > 0 || this.drag) return; this.t = 0.15;
    if (this.signature() !== this.seen) this.render();
  }
  private signature(): string {
    const g = this.host.sim(), c = g.player.carry, one = (i: Item | null): string => (i ? `${i.uid}.${i.n}.${i.x}.${i.y}.${i.rot}.${i.mag?.rounds ?? ''}.${i.weapon ? loadedRounds(i.weapon) : ''}.${i.wear ?? ''}` : '-');
    return [...SLOTS.map((s) => one(c.slots[s.id])), ...c.grids().flatMap((q) => ['|', ...q.items.map(one)]), g.open?.id ?? '', ...(g.open?.grid.items.map(one) ?? []), !!g.packing].join();
  }

  private button(parent: HTMLElement, text: string, run: () => void, cls = ''): HTMLButtonElement {
    const b = make('button', cls, parent, text); b.type = 'button'; b.addEventListener('pointerenter', () => this.host.sound('move')); b.addEventListener('click', () => { this.host.sound('press'); run(); }); return b;
  }
  private say(why: string | null, good = ''): void { this.message = why ?? good; this.bad = !!why; this.host.sound(why ? 'deny' : 'item'); if (!why) this.host.changed(); this.render(); }

  private render(): void {
    this.scroll = this.root.querySelector('.stash .scroll')?.scrollTop ?? this.scroll; const kept = [...this.root.querySelectorAll('.bench .scroll, .stock')].map((e) => e.scrollTop);
    this.root.replaceChildren(); this.holders.clear(); this.seen = this.kind ? this.signature() : '';
    if (this.kind === 'missions') this.missions(); else if (this.kind === 'deploy') this.deploy(); else if (this.kind === 'results') this.results(); else if (this.kind === 'archive') this.archive(); else if (this.kind === 'document') this.reading(); else if (this.kind === 'workshop' || this.kind === 'clinic') this.station(); else if (this.kind) this.items();
    const s = this.root.querySelector('.stash .scroll'); if (s) s.scrollTop = this.scroll; this.root.querySelectorAll('.bench .scroll, .stock').forEach((e, i) => { e.scrollTop = kept[i] ?? 0; });
  }

  private bench(): Bench {
    return { p: this.host.profile()!, root: this.root, icons: this.host.icons, button: (a, b, c, d) => this.button(a, b, c, d), say: (why, good) => this.say(why, good), picture: (i, f) => this.host.picture(i, f), board: () => { this.host.board(false); }, redraw: () => this.render() };
  }
  private kit(p: Profile): void { const loan = p.loan; this.say(p.drawKit(), loan ? 'Pistol and bandage drawn. The supplier lends you a worn Vesk-9 until you are back on your feet' : 'Pistol, two magazines and a bandage drawn'); }
  private station(): void {
    this.header(this.kind === 'workshop' ? 'Weapon Workshop' : 'Medical Station'); if (this.kind === 'workshop') this.workshop.draw(this.bench()); else clinic(this.bench());
    if (this.message) make('p', `message${this.bad ? ' bad' : ''}`, make('footer', '', this.root), this.message);
  }

  private header(title: string, close = 'Close'): HTMLElement {
    const h = make('header', '', this.root), p = this.host.profile(); make('h2', '', h, title);
    if (p) { const i = make('div', 'purse', h); make('span', '', i, marks(p.money)); make('span', 'dim', i, `Level ${p.level}`); }
    if (close) this.button(h, close, () => this.host.close(), 'close'); return h;
  }

  // ---- Inventory, stash and supplier ----------------------------------------------------------------------------

  private items(): void {
    const g = this.host.sim(), p = this.host.profile(), c = g.player.carry, kind = this.kind!, home = kind !== 'inventory' && !!p;
    if (this.sel && !this.alive(this.sel.it, this.sel.from)) this.sel = null;
    this.header(kind === 'supplier' ? 'Supplier' : kind === 'stash' ? 'Stash and loadout' : 'Inventory');
    const m = make('main', 'cols', this.root), left = make('section', 'worn', m), mid = make('section', 'carried', m), right = make('section', home ? 'stash' : 'open', m);
    if (kind === 'supplier' && p) this.stock(left, p); else this.slots(left, c); if (kind === 'stash' && p) upgradePanel(this.bench(), left, 'storage');
    // Carried storage
    const weight = c.weight(), over = Math.min(1, weight / WEIGHT.heavy), w = make('div', 'load', mid); make('span', '', w, `Carried  ${kilos(weight)}`); make('span', 'dim', w, weight <= WEIGHT.free ? 'Light' : weight < (WEIGHT.free + WEIGHT.heavy) / 2 ? 'Slows you a little' : weight < WEIGHT.heavy ? 'Heavy: slower, tires quickly' : 'Overloaded');
    const bar = make('div', 'bar', w), f = make('div', `fill${weight >= (WEIGHT.free + WEIGHT.heavy) / 2 ? ' low' : ''}`, bar); f.style.transform = `scaleX(${over})`;
    const s = c.slots; if (s.rig?.box) this.grid(mid, def(s.rig).name, s.rig.box, 'rig'); this.grid(mid, 'Pockets', c.pockets, 'pockets'); if (s.backpack?.box) this.grid(mid, def(s.backpack).name, s.backpack.box, 'pack');
    if (!s.rig?.box && !s.backpack?.box) make('p', 'dim', mid, 'No rig or backpack: only the pockets hold anything.');
    const tools = make('div', 'tools', mid);
    if (g.packing) make('p', 'dim', tools, 'Filling magazines…');
    else if (home) this.button(tools, 'Load weapons and magazines', () => this.say(g.loadAll(), 'Everything is loaded')); else if (c.mags().length) this.button(tools, 'Fill all magazines', () => this.say(g.fillMags(c.mags()), 'Filling magazines'));
    if (home && p.needsKit()) this.button(tools, 'Draw the free kit', () => this.kit(p));
    // The other side
    if (home) { const h = this.grid(right, 'Stash', p.stash, 'stash', true); void h; }
    else if (g.open) { this.grid(right, g.open.name, g.open.grid, 'open'); if (!g.open.grid.items.length) make('p', 'dim', right, 'Empty.'); else this.button(right, 'Take everything', () => this.takeAll()); }
    else make('p', 'dim', right, 'Search a container or a body to see its contents here.');
    this.details(make('footer', '', this.root));
  }

  private alive(it: Item, from: Holder): boolean { return from instanceof Grid ? from.has(it) : this.host.sim().player.carry.slots[from] === it; }

  private slots(parent: HTMLElement, c: Carry): void {
    for (const s of SLOTS) {
      const e = make('div', `slot ${s.id}`, parent), it = c.slots[s.id]; e.dataset.holder = s.id; this.holders.set(s.id, s.id); make('span', 'label', e, s.label);
      if (it) this.tile(e, it, s.id, true);
    }
  }

  private grid(parent: HTMLElement, label: string, g: Grid, id: string, scroll = false): HTMLElement {
    make('h3', '', parent, label); const box = scroll ? make('div', 'scroll', parent) : parent, e = make('div', 'grid', box); e.dataset.holder = id; this.holders.set(id, g);
    e.style.setProperty('--w', String(g.w)); e.style.setProperty('--h', String(g.h)); for (const it of g.items) this.tile(e, it, g, false); return e;
  }

  private tile(parent: HTMLElement, it: Item, from: Holder, slot: boolean): void {
    const d = def(it), b = make('button', `item ${d.rarity}${this.sel?.it === it ? ' sel' : ''}`, parent); b.type = 'button'; b.dataset.uid = String(it.uid); b.dataset.id = it.id; b.setAttribute('aria-label', `${d.name}${it.n > 1 ? `, ${it.n}` : ''}`);
    const rot = !slot && it.rot, [w, h] = sizeOf(it, rot), i = make('img', '', b); i.src = it.weapon && partsOf(it.weapon).length ? this.host.picture(it, it.weapon.parts) : this.host.icons[it.id]; i.alt = ''; i.draggable = false; i.style.setProperty('--iw', String(d.w)); i.style.setProperty('--ih', String(d.h)); if (rot) i.classList.add('rot');
    b.style.setProperty('--w', String(w)); b.style.setProperty('--h', String(h)); if (!slot) { b.style.setProperty('--x', String(it.x)); b.style.setProperty('--y', String(it.y)); }
    if (w * h > 1 || slot) make('span', 'name', b, d.name);
    if (it.n > 1) make('span', 'n', b, String(it.n));
    const part = it.mag ? it.mag.rounds / it.mag.capacity : it.wear !== undefined && d.durability ? it.wear / d.durability : -1;
    if (part >= 0) { const q = make('span', `level${part < 0.34 ? ' low' : ''}`, b); q.style.setProperty('--p', String(part)); }
    b.addEventListener('pointerdown', (e) => this.dragStart(e, b, it, from));
    // Enter and Space select without a mouse.
    b.addEventListener('click', (e) => { if (e.detail === 0) { this.sel = { it, from }; this.host.sound('move'); this.render(); this.root.querySelector<HTMLElement>('footer button')?.focus(); } });
  }

  private exact(): boolean { return this.s.exactAmmo || !!this.host.sim().level.safe; }

  private details(f: HTMLElement): void {
    if (this.message) make('p', `message${this.bad ? ' bad' : ''}`, f, this.message);
    const s = this.sel;
    if (!s) { if (!this.message) make('p', 'dim', f, 'Drag to move, R turns the item you hold. Double-click or Ctrl-click sends it across. Click once for details.'); return; }
    const { it, from } = s, d = def(it), t = make('div', 'about', f), facts = [KIND_LABEL[d.kind], RARITY[d.rarity], kilos(weightOf(it)), d.kind === 'contract' ? 'Not for sale' : it.issued ? 'Issued, no value' : `Worth ${marks(valueOf(it))}`];
    if (it.mag) facts.push(this.exact() ? `${it.mag.rounds} of ${it.mag.capacity} rounds` : estimate(it.mag.rounds, it.mag.capacity)); if (it.weapon) facts.push(`Condition ${Math.round(it.weapon.condition * 100)}%`, loadedRounds(it.weapon) ? (this.exact() ? `${loadedRounds(it.weapon)} rounds loaded` : 'Loaded') : 'Not loaded'); if (it.wear !== undefined && d.durability) facts.push(`${Math.ceil(it.wear)} of ${d.durability} protection`); if (it.weapon) for (const q of partsOf(it.weapon)) facts.push(ITEMS[q].name); if (d.part) facts.push(PARTS[d.part].good, PARTS[d.part].bad); if (d.holds) facts.push(`Holds ${d.holds[0]} by ${d.holds[1]}`);
    make('strong', '', t, d.name + (it.n > 1 ? `  ${it.n}` : '')); make('span', 'dim', t, facts.join('   ')); make('p', '', t, d.text);
    const a = make('div', 'actions', f), g = this.host.sim(), c = g.player.carry, p = this.host.profile(), home = this.kind !== 'inventory' && !!p, carried = !(from instanceof Grid) || c.grids().includes(from);
    const other = home ? 'Send to the stash' : g.open ? `Put in ${g.open.name.toLowerCase()}` : !(from instanceof Grid) ? 'Take off' : '';
    if (!carried) this.button(a, 'Take', () => this.across(it, from)); else if (other) this.button(a, other, () => this.across(it, from));
    if (from instanceof Grid) { const fit = SLOTS.filter((q) => q.takes(d)); if (fit.length && (carried || c.freeSlot(it) === null)) this.button(a, 'Equip', () => this.say(move(c, it, from, { slot: (fit.find((q) => !c.slots[q.id]) ?? fit[0]).id }), `${d.name} equipped`)); }
    if (!home && carried && from instanceof Grid && (d.kind === 'medical' || d.kind === 'food')) this.button(a, d.kind === 'food' ? 'Eat' : 'Use', () => this.host.use(d.kind === 'food' ? 'food' : it.id === 'medkit' || it.id === 'traumaKit' ? 'medkit' : 'bandage', it.id));
    if (it.mag && it.mag.rounds < it.mag.capacity && (carried || home)) this.button(a, 'Fill', () => this.say(g.fillMags([it]), 'Filling'));
    if (it.weapon && loadedRounds(it.weapon) + (it.weapon.mag ? 1 : 0) > 0 && (carried || home) && from !== this.held(g)) this.button(a, 'Unload', () => this.say(unload(it, (i) => (home && !carried ? p.stash.add(i) : c.stow(i) || (home && p.stash.add(i)))), 'Unloaded'));
    if (it.n > 1 && from instanceof Grid) this.button(a, 'Split', () => this.say(split(it, from), 'Split in two'));
    if (this.kind === 'supplier' && p) { const why = p.sellable(it); if (why) make('span', 'dim', a, why); else this.button(a, `Sell for ${marks(p.offer(it))}`, () => { const n = p.offer(it); this.say(p.sell(it, from), `${d.name} sold for ${marks(n)}`); }, 'sell'); }
    if (!home && carried) this.button(a, 'Drop', () => this.dropOut(it, from));
  }
  /** The slot of the weapon in the player's hands, which only a reload may empty. */
  private held(g: GameSim): SlotId | null { const h = g.player.hands; return h.slung ? null : (['primary1', 'primary2', 'sidearm'] as const)[h.active]; }

  /** Sends an item to the other side: container or stash to the player, or back. */
  private across(it: Item, from: Holder): void { this.say(this.sendAcross(it, from)); }
  private sendAcross(it: Item, from: Holder): string | null {
    const g = this.host.sim(), c = g.player.carry, p = this.host.profile(), home = this.kind !== 'inventory' && !!p, carried = !(from instanceof Grid) || c.grids().includes(from);
    if (carried) { if (home) return send(c, it, from, [p.stash]); if (g.open) return send(c, it, from, [g.open.grid]); return from instanceof Grid ? 'Nothing is open to put it in' : send(c, it, from, c.grids()); }
    const slot = c.freeSlot(it); if (slot) return move(c, it, from, { slot });
    const k = def(it).kind, bag = c.slots.backpack?.box, all = c.grids(); return send(c, it, from, k === 'magazine' || k === 'ammo' || k === 'medical' || k === 'food' || !bag ? all : [bag, ...all.filter((x) => x !== bag)]);
  }
  private takeAll(): void {
    const o = this.host.sim().open; if (!o) return; let left = 0, why: string | null = null;
    for (const it of [...o.grid.items].sort((a, b) => valueOf(b) - valueOf(a))) { const r = this.sendAcross(it, o.grid); if (r) { left++; why = r; } }
    this.say(left ? `${why}: ${left} item${left === 1 ? '' : 's'} left` : null, 'Took everything');
  }
  private dropOut(it: Item, from: Holder): void {
    const g = this.host.sim(); if (from instanceof Grid) from.remove(it); else g.player.carry.slots[from] = null;
    g.drop(it); this.sel = null; this.say(null, `${def(it).name} dropped`);
  }

  private stock(parent: HTMLElement, p: Profile): void {
    make('h3', '', parent, 'For sale'); const l = make('div', 'stock scroll', parent);
    const groups: [string, ItemKind[]][] = [['Medical and food', ['medical', 'food']], ['Ammunition and magazines', ['ammo', 'magazine']], ['Weapons', ['weapon']], ['Attachments', ['attachment']], ['Armour and bags', ['armour', 'helmet', 'rig', 'backpack']]];
    for (const [title, kinds] of groups) for (const [n0, id] of TRADE.stock.filter((q) => kinds.includes(ITEMS[q].kind)).sort((a, b) => unlockLevel(a) - unlockLevel(b)).entries()) {
      if (!n0) make('h4', '', l, title);
      const d = ITEMS[id], n = TRADE.bundle[id] ?? 1, cost = p.price(id), r = make('div', 'ware', l), i = make('img', '', r); i.src = this.host.icons[id]; i.alt = '';
      const t = make('div', '', r); make('span', '', t, n > 1 ? `${d.name}, box of ${n}` : d.name); make('span', 'dim', t, d.text);
      if (p.level < unlockLevel(id)) { r.classList.add('shut'); make('span', 'dim', r, `From level ${unlockLevel(id)}`); continue; }
      const b = this.button(r, marks(cost), () => this.say(p.buy(id), `${d.name} is in the stash`)); b.disabled = p.money < cost; b.setAttribute('aria-label', `Buy ${d.name} for ${marks(cost)}`);
    }
  }

  // ---- Dragging -------------------------------------------------------------------------------------------------

  private cell(): number { const g = this.root.querySelector<HTMLElement>('.grid'); return g ? g.getBoundingClientRect().width / Number(g.style.getPropertyValue('--w')) : 40; }

  private dragStart(e: PointerEvent, b: HTMLElement, it: Item, from: Holder): void {
    if (e.button !== 0) return; e.preventDefault();
    const now = performance.now(), twice = this.lastDown.uid === it.uid && now - this.lastDown.t < 350; this.lastDown = { uid: it.uid, t: now };
    if (twice || e.ctrlKey || e.shiftKey) { this.lastDown.uid = -1; this.across(it, from); return; }
    const c = this.cell(), r = b.getBoundingClientRect(), [w, h] = sizeOf(it), ghost = make('div', 'ghost', null), i = make('img', '', ghost); i.src = this.host.icons[it.id]; i.alt = '';
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    this.drag = { it, from, rot: it.rot, ghost, gx: fx * w * c, gy: fy * h * c, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, on: false };
  }
  private turn(): void { const d = this.drag!; if (def(d.it).w === def(d.it).h) return; const c = this.cell(), [w, h] = sizeOf(d.it, d.rot); d.rot = !d.rot; const fx = d.gx / (w * c), fy = d.gy / (h * c), [nw, nh] = sizeOf(d.it, d.rot); d.gx = fx * nw * c; d.gy = fy * nh * c; this.placeGhost(); }
  private dragMove(e: PointerEvent): void {
    const d = this.drag; if (!d) return; d.x = e.clientX; d.y = e.clientY;
    if (!d.on) { if (Math.hypot(d.x - d.sx, d.y - d.sy) < 5) return; d.on = true; this.root.append(d.ghost); this.root.querySelector(`[data-uid="${d.it.uid}"]`)?.classList.add('lifted'); }
    this.placeGhost();
  }
  private placeGhost(): void {
    const d = this.drag!, c = this.cell(), [w, h] = sizeOf(d.it, d.rot), D = def(d.it), i = d.ghost.firstElementChild as HTMLElement; if (!d.on) return;
    d.ghost.style.cssText = `width:${w * c}px;height:${h * c}px;transform:translate(${d.x - d.gx}px,${d.y - d.gy}px)`; i.style.cssText = `width:${D.w * c}px;height:${D.h * c}px`; i.classList.toggle('rot', d.rot);
    for (const x of this.root.querySelectorAll('.drop')) x.remove(); for (const x of this.root.querySelectorAll('.slot.can, .slot.cannot')) x.classList.remove('can', 'cannot');
    const t = this.under(); if (!t) return;
    if (t.slot) { t.el.classList.add(SLOTS.find((q) => q.id === t.slot)!.takes(D) ? 'can' : 'cannot'); return; }
    const m = make('div', `drop ${this.wouldFit(d, t.grid!, t.x, t.y) ? 'can' : 'cannot'}`, t.el); for (const [k, v] of [['--x', t.x], ['--y', t.y], ['--w', w], ['--h', h]] as const) m.style.setProperty(k, String(v));
  }
  private wouldFit(d: Drag, g: Grid, x: number, y: number): boolean {
    if (!g.allows(d.it) || (d.it.box && d.it.box === g)) return false; if (g.fits(d.it, x, y, d.rot)) return true;
    const [w, h] = sizeOf(d.it, d.rot), over = new Set<Item>(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = g.at(x + i, y + j); if (o && o !== d.it) over.add(o); }
    if (over.size !== 1) return false; const o = [...over][0]; return (stacks(d.it, o) && o.n < def(o).stack) || (!!o.mag && def(d.it).ammo === o.mag.ammo && o.mag.rounds < o.mag.capacity);
  }
  private under(): { el: HTMLElement; slot?: SlotId; grid?: Grid; x: number; y: number } | null {
    const d = this.drag!, c = this.cell(), el = (document.elementFromPoint(d.x, d.y) as HTMLElement | null)?.closest<HTMLElement>('[data-holder]'); if (!el) return null;
    const h = this.holders.get(el.dataset.holder!)!; if (!(h instanceof Grid)) return { el, slot: h, x: 0, y: 0 };
    const r = el.getBoundingClientRect(), [w, hh] = sizeOf(d.it, d.rot), at = (v: number, n: number): number => Math.max(0, Math.min(n, Math.round(v / c)));
    return { el, grid: h, x: at(d.x - d.gx - r.left, h.w - w), y: at(d.y - d.gy - r.top, h.h - hh) };
  }
  private dragEnd(e: PointerEvent): void {
    const d = this.drag; if (!d) return; d.x = e.clientX; d.y = e.clientY;
    if (!d.on) { this.drag = null; this.sel = { it: d.it, from: d.from }; this.message = ''; this.host.sound('move'); this.render(); return; }
    d.ghost.style.display = 'none'; const t = this.under(), c = this.host.sim().player.carry, outside = !t && !(document.elementFromPoint(d.x, d.y) as HTMLElement | null)?.closest('section, header, footer');
    this.endDrag(); this.sel = null;
    if (t) { const why = move(c, d.it, d.from, t.slot ? { slot: t.slot } : { grid: t.grid!, x: t.x, y: t.y, rot: d.rot }); this.say(why); }
    else if (outside && this.kind === 'inventory' && (!(d.from instanceof Grid) || c.grids().includes(d.from))) this.dropOut(d.it, d.from); else this.render();
  }
  private endDrag(): void { this.drag?.ghost.remove(); this.drag = null; for (const x of this.root.querySelectorAll('.drop')) x.remove(); for (const x of this.root.querySelectorAll('.lifted')) x.classList.remove('lifted'); }

  // ---- Contracts ------------------------------------------------------------------------------------------------

  private place(c: Contract): string { return this.host.district().places!.find((p) => p.id === c.place)?.name ?? ''; }
  private goalText(c: Contract): string { return c.type === 'search' ? `Go through ${c.spots.length} sets of records and extract` : c.type === 'signal' ? 'Find the transmitter with the receiver, record it and extract' : c.type === 'eliminate' ? `Eliminate ${c.target}` : `Find ${c.spots.length > 1 ? `${c.spots.length} ` : 'the '}${ITEMS[c.item!].name.toLowerCase()}${c.spots.length > 1 ? 's' : ''} and extract`; }

  private missions(): void {
    const p = this.host.profile()!, h = this.header('Operations Room'), docs = this.host.docs().length, go = this.button(h, `Intelligence Room, ${docs} of ${DOCUMENT_IDS.length} papers`, () => this.host.go('archive')); h.insertBefore(go, h.lastElementChild);
    const m = make('main', 'board', this.root), list = make('nav', 'offers', m), offers = p.offers(), c = offers.find((x) => x.id === this.pick) ?? p.contract ?? offers[0];
    for (const x of offers) { const b = this.button(list, '', () => { this.pick = x.id; this.render(); }, x === c ? 'on' : ''); make('strong', '', b, x.title); make('span', 'dim', b, `${ZONE_NAME[x.zone]}   ${DIFFICULTY_LABEL[x.difficulty]} risk`); if (x.story) make('span', 'mark story', b, 'Story'); if (x.id === p.accepted) make('span', 'mark', b, 'Accepted'); }
    if (p.stations.operations >= 2) { const b = this.button(list, p.called ? 'New offers come after the next deployment' : 'Call for new offers', () => this.say(this.host.board(true), 'The board is new')); b.disabled = p.called; }
    const d = make('article', '', m); make('h3', '', d, c.title); make('p', 'dim', d, `${CLIENTS[c.client].name}   ${TYPE_LABEL[c.type]}`); make('p', 'brief', d, c.brief);
    const t = make('dl', '', d), row = (a: string, b: string): void => { make('dt', '', t, a); make('dd', '', t, b); };
    row('Objective', this.goalText(c)); row('Where', `${this.place(c)}, ${ZONE_NAME[c.zone]}`); row('Held by', FACTIONS[ZONES[c.zone].faction].name); row('Risk', DIFFICULTY_LABEL[c.difficulty]); row('Pay', marks(c.money)); row('Experience', String(c.xp));
    for (const o of c.optional) row('Extra', `${describeGoal(o)}: ${marks(o.money)}`);
    const a = make('div', 'actions', d);
    if (c.id === p.accepted) { make('span', '', a, 'Accepted. Leave through the blast door when you are ready.'); this.button(a, 'Hand it back', () => { p.accepted = null; this.host.changed(); this.render(); }); }
    else this.button(a, p.accepted ? 'Take this one instead' : 'Accept', () => { p.accepted = c.id; this.host.changed(); this.render(); }, 'primary');
    const shut = (Object.keys(ZONE_NAME) as ZoneId[]).filter((z) => !this.host.zones().includes(z));
    if (shut.length) make('p', 'dim', d, shut.includes('industrial') ? 'The Industrial Zone is behind the Harrow Gate. The story contracts lead there. Nobody has found a way into the Underground Facility yet.' : 'The Industrial Zone is open. The way down into the Underground Facility is still shut, and that part of the story is not in the game yet.');
    const side = make('aside', 'scroll', m), next = LEVELS[p.level], base = LEVELS[p.level - 1]; make('h3', '', side, `Level ${p.level}`);
    const bar = make('div', 'bar', side); make('div', 'fill', bar).style.transform = `scaleX(${next ? (p.xp - base) / (next - base) : 1})`; make('p', 'dim', side, next ? `${next - p.xp} experience to level ${p.level + 1}.${this.coming(p.level + 1)}` : 'Highest level reached.');
    for (const s of STORY) { const w = p.storyWaits(s); if (w) { make('h3', '', side, 'Story'); make('p', 'dim', side, w); break; } }
    upgradePanel(this.bench(), side, 'operations');
    make('h3', '', side, 'Clients'); for (const id of Object.keys(CLIENTS) as ClientId[]) { const q = make('div', 'client', side); make('span', '', q, CLIENTS[id].name); const k = p.standing(id), S = STANDING[k], up = STANDING[k + 1]; make('span', '', q, S.name); const line = make('div', 'bar', q); make('div', 'fill', line).style.transform = `scaleX(${up ? (p.rep[id] - S.from) / (up.from - S.from) : 1})`; make('p', 'dim', q, `${CLIENTS[id].about}${up ? ` ${up.from - p.rep[id]} more reputation to ${up.name}: ${up.risk > S.risk ? 'riskier contracts, ' : ''}better pay and lower prices for ${PATRON_TEXT[id]}.` : ''}`); }
    make('p', 'dim', side, `${p.tally.deployments} deployments, ${p.tally.extracted} extracted, ${p.tally.completed} contracts completed.`);
  }
  /** What the supplier adds at a level. */
  private coming(level: number): string { const l = TRADE.stock.filter((i) => unlockLevel(i) === level).map((i) => ITEMS[i].name); return l.length ? ` The supplier then sells: ${l.join(', ')}.` : ''; }

  // ---- Deployment -----------------------------------------------------------------------------------------------

  /** Walls from above, for the surface or for the facility below it. */
  private plan(deep: boolean): string {
    const key = String(deep); if (this.maps[key]) return this.maps[key];
    let d = '';
    for (const l of this.host.district().parts!) {
      if ((l.floor !== undefined) !== deep) continue;
      for (const b of l.boxes) {
        const base = b.y - b.hy - (l.floor ?? 0); if (!b.visible || base > 0.6 || base < -1.2 || b.hy < 0.9 || b.mat === 'asphalt' || b.mat === 'grass') continue; const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), pt = (x: number, z: number): string => `${(b.x + cs * x + sn * z).toFixed(1)} ${(b.z - sn * x + cs * z).toFixed(1)}`;
        d += `M${pt(-b.hx, -b.hz)}L${pt(b.hx, -b.hz)}L${pt(b.hx, b.hz)}L${pt(-b.hx, b.hz)}Z`;
      }
    }
    return (this.maps[key] = `<path class="walls" d="${d}"/>`);
  }

  private deploy(): void {
    const p = this.host.profile()!, L = this.host.district(), c = p.contract; this.header(c ? `Leave for the ${ZONE_NAME[c.zone]}`.replace('the Downtown', 'Downtown') : 'Leave the shelter');
    const m = make('main', 'leave', this.root);
    if (!c) { make('p', '', m, 'You need a contract first. They hang on the board in this room.'); return; }
    // Ways in: the contract's own zone, and the open ones beside it.
    const near = [c.zone, ...ZONES[c.zone].next].filter((z) => this.host.zones().includes(z)), ins: EntryDef[] = near.flatMap((z) => L.entries!.filter((e) => e.zone === z));
    if (!ins.some((e) => e.id === this.entry)) this.entry = ins[0].id;
    const at = L.places!.find((q) => q.id === c.place)!, map = make('div', 'map', m), way = ins.find((e) => e.id === this.entry)!, part = L.parts!.find((l) => l.zone === c.zone)!, deep = part.floor !== undefined;
    // The map shows the contract's zone, and reaches out to the chosen way in.
    const B = part.bounds, x0 = Math.min(B.minX, way.pos.x - 8) - 3, x1 = Math.max(B.maxX, way.pos.x + 8) + 3, z0 = Math.min(B.minZ, way.pos.z - 6) - 3, z1 = Math.max(B.maxZ, way.pos.z + 6) + 3, u = Math.max(x1 - x0, (z1 - z0) * 1.15) / 118;
    const inside = (e: EntryDef): boolean => e.pos.x > x0 && e.pos.x < x1 && e.pos.z > z0 && e.pos.z < z1;
    const dot = (x: number, z: number, cls: string, r: number, text: string, up = -3): string => `<circle class="${cls}" cx="${x}" cy="${z}" r="${r * u}"/><text class="${cls}" x="${Math.max(x0 + 15 * u, Math.min(x1 - 15 * u, x))}" y="${Math.max(z0 + 4 * u, z + up * u)}"${text ? '' : ' display="none"'} style="font-size:${(3.4 * u).toFixed(2)}px;stroke-width:${u.toFixed(2)}px">${text}</text>`;
    map.innerHTML = `<svg viewBox="${x0} ${z0} ${x1 - x0} ${z1 - z0}" role="img" aria-label="Plan of the ${ZONE_NAME[c.zone]}">${this.plan(deep)}${dot(at.centre.x, at.centre.z, 'goal', 7, at.name, -8.5)}${ins.filter(inside).map((e) => dot(e.pos.x, e.pos.z, e.id === this.entry ? 'entry on' : 'entry', 1.8, e.name)).join('')}${p.stations.intelligence >= 2 ? (L.docs ?? []).filter((q) => DOCUMENTS[q.doc].zone === c.zone && !p.docs.includes(q.doc)).map((q) => dot(q.pos.x, q.pos.z, 'paper-spot', 1.3, '')).join('') : ''}</svg>`;
    const d = make('div', 'choice-side', m); make('h3', '', d, c.title); make('p', '', d, c.type === 'eliminate' ? `Eliminate ${c.target} at ${at.at}, then extract.` : c.type === 'search' ? `Go through ${c.spots.length} sets of records at ${at.at}, then extract.` : c.type === 'signal' ? `Find the transmitter near ${at.at}. Your receiver beeps faster the closer you are. Record it, then extract.` : `${this.goalText(c).replace(' and extract', '')} at ${at.at}, then extract.`);
    const skies = p.stations.operations >= 3 ? [p.forecast, p.second] : [p.forecast]; if (!this.sky || !skies.includes(this.sky)) this.sky = p.forecast;
    if (skies.length > 1) { make('h3', '', d, 'When to go'); const q = make('nav', 'offers', d); for (const s of skies) { const b = this.button(q, '', () => { this.sky = s; this.render(); }, s === this.sky ? 'on' : ''); make('strong', '', b, CONDITIONS[s].name); make('span', 'dim', b, CONDITIONS[s].text); b.setAttribute('aria-pressed', String(s === this.sky)); } }
    else { const w0 = CONDITIONS[p.forecast]; make('h3', '', d, w0.name); make('p', '', d, w0.text); }
    if (p.stations.intelligence >= 2) make('p', 'dim', d, 'Pale dots mark papers you have not read.'); make('h3', '', d, 'Way in'); const n = make('nav', 'offers', d);
    for (const e of ins) { const b = this.button(n, '', () => { this.entry = e.id; this.render(); }, e.id === this.entry ? 'on' : ''); make('strong', '', b, e.zone === c.zone ? e.name : `${e.name}, ${ZONE_NAME[e.zone!]}`); make('span', 'dim', b, e.text); b.setAttribute('aria-pressed', String(e.id === this.entry)); }
    make('p', 'dim', d, `${p.stations.intelligence >= 3 ? 'Your informant keeps one more way out open. ' : ''}Ways out differ each time. At least one is open from the start; others need power, a key or money first. You learn which on arrival. Stay at one for ${EXTRACT.seconds} seconds to leave.`);
    const k = p.carry, warn: string[] = [], guns = (['primary1', 'primary2', 'sidearm'] as const).flatMap((s) => k.slots[s] ?? []), rounds = guns.reduce((q, i) => q + loadedRounds(i.weapon!), 0);
    if (!guns.length) warn.push('You carry no weapon.'); else if (!rounds && !k.mags().some((i) => i.mag!.rounds)) warn.push('None of your weapons is loaded.'); if (!k.count('bandage')) warn.push('You carry no bandage. Bleeding does not stop by itself.'); if (!k.slots.armour) warn.push('You wear no vest.');
    const w = make('div', 'warn', d); for (const x of warn) make('p', '', w, x); make('p', 'dim', w, `You carry ${kilos(k.weight())} worth ${marks(k.value())}. If you die or abandon the deployment, all of it is lost.`);
    if (!p.roomForGoal()) { const w = make('div', 'warn', d); make('p', '', w, `There is no room for the ${ITEMS[c.item!].name.toLowerCase()}${c.spots.length > 1 ? ` (${c.spots.length})` : ''}. Wear a pack or leave something in the stash.`); }
    const a = make('div', 'actions', d); if (p.needsKit()) this.button(a, 'Draw the free kit', () => this.kit(p)); this.button(a, 'Deploy', () => this.host.deploy(this.entry, this.sky!), 'primary');
  }

  // ---- Results --------------------------------------------------------------------------------------------------

  private results(): void {
    const r = this.report!, title = { complete: 'Contract complete', incomplete: 'Extracted, contract unfinished', died: `Killed in ${ZONE_NAME[r.contract.zone] === 'Downtown' ? '' : 'the '}${ZONE_NAME[r.contract.zone]}`, abandoned: 'Deployment abandoned' }[r.outcome]; this.header(title, '');
    const m = make('main', 'results', this.root), a = make('section', '', m); make('h3', '', a, r.contract.title);
    for (const g of r.goals) { const l = make('p', g.done ? 'goal done' : 'goal', a); make('span', '', l, g.done ? 'Done' : 'Not done'); make('span', '', l, `${g.text}${g.optional ? ' (extra)' : ''}`); }
    if (r.outcome !== 'complete') make('p', 'dim', a, 'The contract stays on the board. You can try it again.');
    const t = make('dl', '', a), row = (x: string, y: string): void => { make('dt', '', t, x); make('dd', '', t, y); };
    row('Pay', marks(r.money)); row('Experience', `${r.xp}`); if (r.level[1] > r.level[0]) row('Level', `${r.level[0]} to ${r.level[1]}`); if (r.rep) row(CLIENTS[r.contract.client].name, `Reputation +${r.rep}${r.standing ? `. You are now ${r.standing}` : ''}`); row('Hostiles down', String(r.kills)); row('Time', `${Math.floor(r.seconds / 60)} min ${r.seconds % 60} s`);
    if (r.reveal) { make('h3', '', a, 'The call afterwards'); make('p', 'reveal', a, r.reveal); } if (r.opened) make('p', 'opened', a, `The ${ZONE_NAME[r.opened]} is open.`);
    if (r.unlocks.length) { make('h3', '', a, 'The supplier now sells'); make('p', '', a, r.unlocks.map((i) => ITEMS[i].name).join(', ')); }
    const p = this.host.profile(); if (p) { const next = LEVELS[p.level]; if (next) { make('p', 'dim', a, `${next - p.xp} experience to level ${p.level + 1}.${this.coming(p.level + 1)}`); const q = make('div', 'bar', a); make('div', 'fill', q).style.transform = `scaleX(${(p.xp - LEVELS[p.level - 1]) / (next - LEVELS[p.level - 1])})`; } }
    const b = make('section', '', m); make('h3', '', b, r.kept ? `Brought back, worth ${marks(r.itemsValue)}` : `Lost, worth ${marks(r.itemsValue)}`); const l = make('ul', r.kept ? 'scroll' : 'scroll lost', b);
    for (const i of r.items) { const e = make('li', '', l); make('span', '', e, i.n > 1 ? `${i.name}, ${i.n}` : i.name); make('span', 'dim', e, i.value ? marks(i.value) : ''); } if (!r.items.length) make('li', 'dim', l, 'Nothing');
    if (!r.kept) make('p', 'dim', b, 'The stash, your money and your reputation are untouched. A free kit is waiting in the stash.');
    const f = make('footer', '', this.root); this.button(f, 'Back to the hideout', () => this.host.close(), 'primary');
  }

  // ---- Documents ------------------------------------------------------------------------------------------------

  private page(parent: HTMLElement, id: DocumentId): void {
    const D = DOCUMENTS[id], a = make('article', 'paper', parent); make('h3', '', a, D.title); make('p', 'from', a, `${D.from}. ${D.date}`); for (const t of D.text) make('p', '', a, t);
  }
  private reading(): void {
    this.header('Document', 'Put it away'); const m = make('main', 'reading', this.root); this.page(m, this.paper!);
    make('footer', 'dim', this.root, 'Kept in the Intelligence Room, whatever happens to you. The game keeps running while you read.');
  }
  private archive(): void {
    const h = this.header('Intelligence Room'), have = this.host.docs(); h.insertBefore(this.button(h, 'Contracts', () => this.host.go('missions')), h.lastElementChild);
    const m = make('main', 'archive', this.root), n = make('nav', 'offers', m), open = this.paper && have.includes(this.paper) ? this.paper : null;
    const past = this.host.profile()?.history ?? [];
    this.button(n, 'Who holds what', () => { this.paper = null; this.page0 = 'crews'; this.render(); }, !open && this.page0 === 'crews' ? 'on' : ''); this.button(n, 'Contract history', () => { this.paper = null; this.page0 = 'history'; this.render(); }, !open && this.page0 === 'history' ? 'on' : '');
    for (const z of Object.keys(ZONE_NAME) as ZoneId[]) {
      const all = DOCUMENT_IDS.filter((d) => DOCUMENTS[d].zone === z), got = all.filter((d) => have.includes(d)); make('h3', '', n, `${ZONE_NAME[z]}  ${got.length} of ${all.length}`);
      for (const d of got) { const b = this.button(n, '', () => { this.paper = d; this.render(); }, d === open ? 'on' : ''); make('strong', '', b, DOCUMENTS[d].title); make('span', 'dim', b, DOCUMENTS[d].from); }
    }
    if (open) { this.page(m, open); return; }
    const c = make('div', 'crews scroll', m); if (this.page0 === 'history') { this.past(c, past); return; } if (this.host.profile()) upgradePanel(this.bench(), c, 'intelligence'); if (!have.length) make('p', 'dim', c, 'Papers you find in the district are kept here, even when you do not make it back.');
    for (const z of Object.keys(ZONE_NAME) as ZoneId[]) { const f = FACTIONS[ZONES[z].faction], q = make('div', '', c); make('h3', '', q, ZONE_NAME[z]); make('p', 'dim', q, `${ZONES[z].danger} danger. Held by ${f.name}.`); make('p', '', q, z === 'underground' ? 'Nobody admits there is anything under the district. Meridian guards it more closely than anything above ground.' : f.about); }
  }
  private past(c: HTMLElement, list: Profile['history']): void {
    const p = this.host.profile(), done = p ? p.story.map((id) => STORY.find((s) => s.id === id)!) : [];
    if (done.length) { make('h3', '', c, 'What you know so far'); for (const s of done) { make('strong', '', c, s.title); make('p', '', c, s.reveal); } }
    make('h3', '', c, 'Deployments'); if (!list.length) make('p', 'dim', c, 'None yet.');
    const l = make('ul', 'past', c); for (const h of list) { const e = make('li', '', l); make('span', '', e, h.title); make('span', 'dim', e, `${CLIENTS[h.client].name}, ${h.place}`); make('span', h.outcome === 'complete' ? '' : 'dim', e, { complete: 'Completed', incomplete: 'Not finished', died: 'Killed', abandoned: 'Abandoned' }[h.outcome]); make('span', 'dim', e, h.money ? marks(h.money) : ''); }
  }
}
