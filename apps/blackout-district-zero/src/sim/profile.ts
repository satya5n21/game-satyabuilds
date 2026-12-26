import { CLIENTS, type ClientId, XP, levelOf } from '../data/contracts.ts';
import { PARTS, type PartId, type PartSlot, accepts } from '../data/attachments.ts';
import { ITEMS, type ItemId, STASH, TRADE } from '../data/items.ts';
import { BOARD, PATRON, REPAIR, type Recipe, STANDING, STATIONS, STATION_IDS, type StationId, UNLOCKS, type Upgrade, standingOf, unlockLevel } from '../data/progress.ts';
import { STORY, STORY_IDS, type StoryDef, type StoryId } from '../data/story.ts';
import { CONDITIONS, CONDITION_IDS, type ConditionId } from '../data/conditions.ts';
import { DOCUMENT_IDS, type DocumentId } from '../data/documents.ts';
import { Rng } from '../core/rng.ts';
import type { PlaceDef, ZoneId } from '../levels/types.ts';
import { fit } from './armoury.ts';
import { type Contract, type OptionalGoal, generateContracts, storyContract, storyOf, validContract } from './contracts.ts';
import type { GameSim } from './game.ts';
import { Carry, Grid, type Holder, type Item, type SavedCarry, type SavedItem, def, issuedKit, makeItem, packCarry, packItem, unpackCarry, unpackInto, valueOf } from './inventory.ts';
import type { MissionPlan } from './mission.ts';

/** 2 added documents, unlocked zones and the forecast; 3 the story, stations, history and fitted parts. Older saves load with those empty. */
export const SAVE_VERSION = 3;

export interface SavedProfile {
  version: number;
  xp: number; money: number; rep: Record<ClientId, number>;
  stash: SavedItem[]; carry: SavedCarry;
  contracts: Contract[]; accepted: string | null; seed: number;
  tally: Tally;
  /** Filled while a deployment runs. If it is still there on the next start, the game was closed without warning. */
  running: { entry: string } | null;
  docs: DocumentId[]; unlocked: ZoneId[]; forecast: ConditionId;
  story: StoryId[]; stations: Record<StationId, number>; history: Past[]; called: boolean; second: ConditionId;
}
/** A finished deployment in the contract history. */
export interface Past { title: string; client: ClientId; place: string; outcome: Report['outcome']; money: number }
const HISTORY = 40;
export interface Tally { deployments: number; extracted: number; completed: number; kills: number; earned: number }

export interface Report {
  outcome: 'complete' | 'incomplete' | 'died' | 'abandoned';
  contract: Contract;
  goals: { text: string; done: boolean; optional: boolean }[];
  items: { name: string; n: number; value: number }[];
  kept: boolean;
  itemsValue: number;
  money: number; xp: number; rep: number;
  level: [before: number, after: number];
  kills: number; seconds: number;
  /** Goods the supplier sells from now on, the client's standing when it changed, and what a story contract brought to light. */
  unlocks: ItemId[]; standing: string | null; reveal: string | null; opened: ZoneId | null;
}

/** Everything that lasts between deployments. */
export class Profile {
  xp = 0;
  money = 600;
  rep: Record<ClientId, number> = { halcyon: 0, relief: 0, desk: 0 };
  readonly stash = new Grid(...STASH, 'fixed');
  carry = new Carry();
  contracts: Contract[] = [];
  accepted: string | null = null;
  seed: number;
  tally: Tally = { deployments: 0, extracted: 0, completed: 0, kills: 0, earned: 0 };
  running: { entry: string } | null = null;
  /** Documents read, oldest first. They stay even when the player dies. */
  docs: DocumentId[] = [];
  /** Zones opened besides the first two. */
  unlocked: ZoneId[] = [];
  /** Weather and light of the next deployment. */
  forecast: ConditionId = 'dusk';
  /** The other forecast, once the Operations Room can offer a choice. */
  second: ConditionId = 'dusk';
  /** Story contracts done, in order. */
  story: StoryId[] = [];
  stations: Record<StationId, number> = { operations: 1, intelligence: 1, storage: 1, workshop: 1, medical: 1 };
  /** Latest first. */
  history: Past[] = [];
  /** Whether a new set of contracts was called for since the last deployment. */
  called = false;

  constructor(seed: number) { this.seed = seed >>> 0; }

  static fresh(seed: number, places: PlaceDef[]): Profile {
    const p = new Profile(seed), c = p.carry;
    c.slots.rig = makeItem('chestRig'); c.slots.backpack = makeItem('dayPack');
    c.slots.primary1 = makeItem('vesk9'); c.slots.sidearm = makeItem('tarnp9');
    for (let i = 0; i < 3; i++) c.stow(makeItem('mag:vesk9'));
    for (let i = 0; i < 2; i++) c.stow(makeItem('mag:tarnp9'));
    c.give('bandage', 2);
    for (const it of [makeItem('patrolVest'), makeItem('brack12'), makeItem('12ga', 20), makeItem('9mm', 60), makeItem('medkit'), makeItem('bandage', 3), makeItem('ration', 2)]) p.stash.add(it);
    p.refresh(places); p.foresee();
    return p;
  }

  get level(): number { return levelOf(this.xp); }
  get contract(): Contract | null { return this.offers(this.places).find((c) => c.id === this.accepted) ?? null; }
  private places: PlaceDef[] = [];
  /** Everything on the board: story contracts first. */
  offers(places: PlaceDef[] = this.places): Contract[] { return [...this.storyOpen(places), ...this.contracts]; }
  private storyOpen(places: PlaceDef[]): Contract[] { return STORY.filter((s) => this.storyWaits(s) === null).flatMap((s) => { const c = storyContract(s, places); return c && this.zones().includes(c.zone) ? [c] : []; }); }
  /** What a story contract still waits for, or null when it can be taken. Empty text when it is done or not yet in sight. */
  storyWaits(s: StoryDef): string | null {
    if (this.story.includes(s.id) || !s.after.every((a) => this.story.includes(a))) return '';
    const need = STANDING[s.standing].from - this.rep[s.client];
    return need > 0 ? `${CLIENTS[s.client].name} will call when they know you better: ${need} more reputation.` : null;
  }
  standing(c: ClientId): number { return standingOf(this.rep[c]); }
  /** New offers after every deployment. An unfinished contract stays on the board. */
  refresh(places: PlaceDef[], keep: Contract | null = null): void {
    this.places = places;
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    this.contracts = generateContracts(this.seed, this.rep, places, keep?.story ? null : keep, BOARD.offers[this.stations.operations - 1]);
    this.accepted = keep?.id ?? null;
  }
  private foresee(): void {
    const rng = new Rng(this.seed ^ 0x5bd1e995), draw = (not: ConditionId): ConditionId => { const pool = CONDITION_IDS.filter((c) => c !== not); let left = rng.next() * pool.reduce((n, c) => n + CONDITIONS[c].weight, 0); return pool.find((c) => (left -= CONDITIONS[c].weight) <= 0) ?? 'dusk'; };
    this.forecast = draw(this.forecast); this.second = draw(this.forecast);
  }
  /** A new set of offers between deployments. */
  callBoard(places: PlaceDef[]): string | null {
    if (this.stations.operations < 2) return 'The Operations Room cannot do that yet';
    if (this.called) return 'Already done since the last deployment';
    this.refresh(places, this.contract); this.called = true; return null;
  }
  /** Zones that can be entered. `all` is the test setting that opens every gate. */
  zones(all = false): ZoneId[] { return all ? ['forest', 'downtown', 'industrial', 'underground'] : ['forest', 'downtown', ...this.unlocked]; }
  /** Keeps a document. Returns false when it was known already. */
  learn(id: DocumentId): boolean { if (this.docs.includes(id)) return false; this.docs.push(id); return true; }

  // ---- Trade ----------------------------------------------------------------------------------------------------

  price(id: ItemId): number { const who = PATRON[ITEMS[id].kind]; return Math.ceil(ITEMS[id].value * (TRADE.bundle[id] ?? 1) * TRADE.buy * (1 - (who ? STANDING[this.standing(who)].off : 0))); }
  offer(it: Item): number { return Math.floor(valueOf(it) * (TRADE.sell + BOARD.sellBonus[this.stations.storage - 1])); }
  sellable(it: Item): string | null { return def(it).kind === 'contract' ? 'This belongs to a client' : it.issued ? 'Issued kit cannot be sold' : it.box?.items.length ? 'Empty it first' : null; }

  buy(id: ItemId): string | null {
    const cost = this.price(id);
    if (!TRADE.stock.includes(id)) return 'Not for sale';
    if (this.level < unlockLevel(id)) return `Sold from level ${unlockLevel(id)}`;
    if (this.money < cost) return 'Not enough money';
    const it = makeItem(id, TRADE.bundle[id] ?? 1), probe = this.stash.find(it);
    if (!probe) return 'The stash is full';
    // Magazines are sold empty, weapons unloaded.
    if (it.mag) it.mag.rounds = 0;
    if (it.weapon) { it.weapon.chambered = false; it.weapon.tube = 0; if (it.weapon.mag) it.weapon.mag.rounds = 0; }
    this.stash.add(it); this.money -= cost;
    return null;
  }
  sell(it: Item, from: Holder): string | null {
    const why = this.sellable(it);
    if (why) return why;
    this.money += this.offer(it);
    if (from instanceof Grid) from.remove(it); else this.carry.slots[from] = null;
    return null;
  }

  /** Whether the free kit may be drawn: only without any weapon in the slots. */
  needsKit(): boolean { const s = this.carry.slots; return !s.primary1 && !s.primary2 && !s.sidearm; }
  /** After two losses in a row, with no other long gun left, the supplier lends one with the free kit. */
  get loan(): boolean {
    const [a, b] = this.history, lost = (h?: Past): boolean => h?.outcome === 'died' || h?.outcome === 'abandoned';
    return lost(a) && lost(b) && !this.stash.items.some((i) => !i.issued && i.weapon?.def.slot === 'primary');
  }
  drawKit(): string | null {
    if (!this.needsKit()) return 'You already carry a weapon';
    // Old issued pieces go back first, so they never pile up.
    for (const g of [this.stash, ...this.carry.grids()]) for (const i of [...g.items]) if (i.issued && !i.box?.items.length) g.remove(i);
    issuedKit(this.carry, this.loan);
    return null;
  }

  /** Whether what the contract asks for still fits into what is worn. */
  roomForGoal(): boolean {
    const c = this.contract; if (!c?.item) return true;
    const put: [Grid, Item][] = []; let ok = true;
    for (let i = 0; i < c.spots.length && ok; i++) { const it = makeItem(c.item), g = this.carry.grids().find((q) => q.add(it)); if (g) put.push([g, it]); else ok = false; }
    for (const [g, it] of put) g.remove(it);
    return ok;
  }

  // ---- Stations -------------------------------------------------------------------------------------------------

  /** How many of something are in the shelter: in the stash, the bags and the pockets. */
  have(id: ItemId): number { return [this.stash, ...this.carry.grids()].reduce((n, g) => n + g.items.reduce((m, i) => m + (i.id === id && !i.issued && !i.box?.items.length ? i.n : 0), 0), 0); }
  private use(id: ItemId, n: number): void {
    for (const g of [this.stash, ...this.carry.grids()]) for (const i of [...g.items]) if (n > 0 && i.id === id && !i.issued) { const k = Math.min(n, i.n); i.n -= k; n -= k; if (i.n <= 0) g.remove(i); }
  }
  /** The next level of a station, or null at the highest. */
  nextUpgrade(id: StationId): Upgrade | null { return STATIONS[id].next[this.stations[id] - 1] ?? null; }
  /** Why it cannot be done now, or null. */
  upgradeBlocked(id: StationId): string | null {
    const u = this.nextUpgrade(id); if (!u) return 'Fully upgraded';
    if (u.parts.some(([p, n]) => this.have(p) < n)) return 'Materials are missing';
    return this.money < u.money ? 'Not enough money' : null;
  }
  upgrade(id: StationId): string | null {
    const why = this.upgradeBlocked(id), u = this.nextUpgrade(id); if (why || !u) return why;
    this.money -= u.money; for (const [p, n] of u.parts) this.use(p, n); this.stations[id]++;
    if (id === 'storage') this.stash.h = BOARD.rows[this.stations.storage - 1];
    return null;
  }

  /** How far the workshop can bring something back, from 0 to 1. */
  get repairLimit(): number { return REPAIR.limit[this.stations.workshop - 1]; }
  private shape(it: Item): number { return it.weapon ? it.weapon.condition : (it.wear ?? 0) / (def(it).durability ?? 1); }
  repairCost(it: Item): number { return Math.ceil(def(it).value * (it.weapon ? REPAIR.weapon : REPAIR.armour) * Math.max(0, this.repairLimit - this.shape(it)) * REPAIR.price[this.stations.workshop - 1]); }
  repairBlocked(it: Item): string | null {
    if (!it.weapon && !def(it).durability) return 'Nothing to repair';
    if (it.issued) return 'Issued kit is replaced, not repaired';
    if (this.shape(it) >= this.repairLimit - 0.004) return this.shape(it) > 0.995 ? 'As good as new' : 'As good as this workshop can make it';
    return this.money < this.repairCost(it) ? 'Not enough money' : null;
  }
  repair(it: Item): string | null {
    const why = this.repairBlocked(it); if (why) return why;
    this.money -= this.repairCost(it);
    if (it.weapon) it.weapon.condition = this.repairLimit; else it.wear = def(it).durability! * this.repairLimit;
    return null;
  }

  /** Fits a part from the stash or the bags. What was there before goes to the stash. */
  fitPart(it: Item, part: PartId): string | null {
    const w = it.weapon; if (!w || !accepts(w.def.id, part)) return 'Does not fit this weapon';
    if (it.issued) return 'Issued weapons stay as they are';
    if (!this.have(part)) return 'You do not have one';
    const slot = PARTS[part].slot, old = w.parts[slot]; if (old === part) return 'Already fitted';
    this.use(part, 1);
    if (old && !this.stash.add(makeItem(old))) { if (!this.stash.add(makeItem(part))) this.carry.stow(makeItem(part)); return 'The stash is full'; }
    this.keep(fit(w, slot, part).spare); return null;
  }
  removePart(it: Item, slot: PartSlot): string | null {
    const old = it.weapon?.parts[slot]; if (!old) return 'Nothing there';
    if (!this.stash.add(makeItem(old))) return 'The stash is full';
    this.keep(fit(it.weapon!, slot, null).spare); return null;
  }
  private keep(shells: number): void { if (shells) { const s = makeItem('12ga', shells); if (!this.stash.add(s)) this.carry.stow(s); } }

  craftBlocked(r: Recipe): string | null { return this.stations.medical < r.level ? `Needs level ${r.level}` : r.from.some(([i, n]) => this.have(i) < n) ? 'Materials are missing' : null; }
  craft(r: Recipe): string | null {
    const why = this.craftBlocked(r); if (why) return why;
    if (!this.stash.find(makeItem(r.id, r.n))) return 'The stash is full';
    for (const [i, n] of r.from) this.use(i, n);
    this.stash.add(makeItem(r.id, r.n)); return null;
  }

  // ---- Deployments ----------------------------------------------------------------------------------------------

  /** Marks the deployment as running. The carried items stay as saved until it ends. */
  deploy(entry: string, zones: ZoneId[] = this.zones(), condition: ConditionId = this.forecast): MissionPlan | null {
    const c = this.contract;
    if (!c) return null;
    this.running = { entry }; this.tally.deployments++;
    return { contract: c, entry, condition, zones, informant: this.stations.intelligence >= 3 };
  }

  /** Books the result of a deployment. `g.player.carry` is what the player had at the end. */
  settle(g: GameSim, places: PlaceDef[], abandoned = false): Report {
    const m = g.mission!, c = m.contract, out = m.outcome === 'extracted' && !abandoned, done = out && m.primaryDone(), before = this.level, known = this.standing(c.client), story = done ? storyOf(c.story) : undefined;
    const goals = m.goals(), met = m.optionalMet(), carried = g.player.carry;
    let money = 0, xp = g.kills * XP.kill + m.heads * XP.head + m.searched * XP.container;
    if (out) xp += XP.extract;
    if (done) {
      money = c.money; xp += c.xp;
      c.optional.forEach((o: OptionalGoal, i) => { if (met[i]) { money += o.money; xp += o.xp; } });
    } else xp = Math.round(xp * XP.partial);
    const list = new Map<string, { name: string; n: number; value: number }>();
    for (const it of carried.all()) {
      if (def(it).kind === 'contract') continue;
      const name = ITEMS[it.id].name, e = list.get(name) ?? { name, n: 0, value: 0 }, own = valueOf(it) - (it.box ? it.box.value() : 0);
      e.n += it.n; e.value += own; list.set(name, e);
    }
    const items = [...list.values()].sort((a, b) => b.value - a.value);
    if (out) { for (const it of carried.all()) if (def(it).kind === 'contract') carried.detach(it); this.carry = carried; this.tally.extracted++; } else this.carry = new Carry();
    this.running = null; this.money += money; this.xp += xp;
    if (done) { this.rep[c.client] += c.rep; this.tally.completed++; }
    this.tally.kills += g.kills; this.tally.earned += money;
    if (story) { this.story.push(story.id); if (story.opens && !this.unlocked.includes(story.opens)) this.unlocked.push(story.opens); }
    const outcome = abandoned ? 'abandoned' : done ? 'complete' : out ? 'incomplete' : 'died';
    this.history.unshift({ title: c.title, client: c.client, place: m.place.name, outcome, money }); this.history.length = Math.min(this.history.length, HISTORY);
    this.called = false; this.refresh(places, done ? null : c); this.foresee();
    const now = this.standing(c.client);
    return { outcome, unlocks: TRADE.stock.filter((i) => UNLOCKS[i] && UNLOCKS[i]! > before && UNLOCKS[i]! <= this.level), standing: now > known ? STANDING[now].name : null, reveal: story?.reveal ?? null, opened: story?.opens ?? null, contract: c, goals: goals.map((q) => ({ ...q, done: q.done && out })), items, kept: out, itemsValue: items.reduce((n, i) => n + i.value, 0), money, xp, rep: done ? c.rep : 0, level: [before, this.level], kills: g.kills, seconds: Math.round(g.time) };
  }

  // ---- Saving ---------------------------------------------------------------------------------------------------

  pack(): SavedProfile {
    return { version: SAVE_VERSION, xp: this.xp, money: this.money, rep: this.rep, stash: this.stash.items.map(packItem), carry: packCarry(this.carry), contracts: this.contracts, accepted: this.accepted, seed: this.seed, tally: this.tally, running: this.running, docs: this.docs, unlocked: this.unlocked, forecast: this.forecast, story: this.story, stations: this.stations, history: this.history, called: this.called, second: this.second };
  }
  /** Rebuilds a profile. Throws when the data is not a profile at all; repairs what it can otherwise. */
  static unpack(v: unknown, places: PlaceDef[]): Profile {
    const s = v as Partial<SavedProfile> | null, n = (x: unknown, or = 0): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : or);
    if (!s || typeof s !== 'object' || typeof s.version !== 'number' || typeof s.xp !== 'number' || !Array.isArray(s.stash) || !s.carry) throw new Error('Not a save file');
    if (s.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game');
    const p = new Profile(n(s.seed, 1));
    p.xp = n(s.xp); p.money = n(s.money);
    for (const k of Object.keys(p.rep) as ClientId[]) p.rep[k] = n(s.rep?.[k]);
    for (const k of STATION_IDS) p.stations[k] = Math.min(3, Math.max(1, n(s.stations?.[k], 1)));
    p.stash.h = BOARD.rows[p.stations.storage - 1]; p.places = places; p.called = s.called === true;
    if (Array.isArray(s.story)) p.story = [...new Set(s.story)].filter((k) => STORY_IDS.includes(k));
    if (Array.isArray(s.history)) p.history = s.history.filter((h) => h && typeof h.title === 'string' && typeof h.place === 'string' && Object.hasOwn(CLIENTS, h.client) && ['complete', 'incomplete', 'died', 'abandoned'].includes(h.outcome)).slice(0, HISTORY).map((h) => ({ title: h.title, client: h.client, place: h.place, outcome: h.outcome, money: n(h.money) }));
    unpackInto(p.stash, s.stash); p.carry = unpackCarry(s.carry);
    for (const k of Object.keys(p.tally) as (keyof Tally)[]) p.tally[k] = n(s.tally?.[k]);
    p.docs = DOCUMENT_IDS.filter((d) => Array.isArray(s.docs) && s.docs.includes(d)).sort((a, b) => s.docs!.indexOf(a) - s.docs!.indexOf(b)); p.unlocked = (['industrial', 'underground'] as ZoneId[]).filter((z) => Array.isArray(s.unlocked) && s.unlocked.includes(z));
    if (CONDITION_IDS.includes(s.forecast!)) p.forecast = s.forecast!; if (CONDITION_IDS.includes(s.second!)) p.second = s.second!;
    p.contracts = Array.isArray(s.contracts) ? s.contracts.filter((c) => validContract(c, places)) : [];
    if (p.contracts.length < 3) p.refresh(places); else p.accepted = p.offers().some((c) => c.id === s.accepted) ? s.accepted! : null;
    p.running = s.running ? { entry: String(s.running.entry) } : null;
    return p;
  }
}
