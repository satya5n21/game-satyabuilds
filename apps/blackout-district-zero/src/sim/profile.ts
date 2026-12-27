import { type ClientId, XP, levelOf } from '../data/contracts.ts';
import { ITEMS, type ItemId, STASH, TRADE } from '../data/items.ts';
import { CONDITIONS, CONDITION_IDS, type ConditionId } from '../data/conditions.ts';
import { DOCUMENT_IDS, type DocumentId } from '../data/documents.ts';
import { Rng } from '../core/rng.ts';
import type { PlaceDef, ZoneId } from '../levels/types.ts';
import { type Contract, type OptionalGoal, generateContracts, validContract } from './contracts.ts';
import type { GameSim } from './game.ts';
import { Carry, Grid, type Holder, type Item, type SavedCarry, type SavedItem, def, issuedKit, makeItem, packCarry, packItem, unpackCarry, unpackInto, valueOf } from './inventory.ts';
import type { MissionPlan } from './mission.ts';

/** 2 added documents, unlocked zones and the forecast. Older saves load with those empty. */
export const SAVE_VERSION = 2;

export interface SavedProfile {
  version: number;
  xp: number; money: number; rep: Record<ClientId, number>;
  stash: SavedItem[]; carry: SavedCarry;
  contracts: Contract[]; accepted: string | null; seed: number;
  tally: Tally;
  /** Filled while a deployment runs. If it is still there on the next start, the game was closed without warning. */
  running: { entry: string } | null;
  docs: DocumentId[]; unlocked: ZoneId[]; forecast: ConditionId;
}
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

  constructor(seed: number) { this.seed = seed >>> 0; }

  static fresh(seed: number, places: PlaceDef[]): Profile {
    const p = new Profile(seed), c = p.carry;
    c.slots.rig = makeItem('chestRig'); c.slots.backpack = makeItem('dayPack');
    c.slots.primary1 = makeItem('vesk9'); c.slots.sidearm = makeItem('tarnp9');
    for (let i = 0; i < 3; i++) c.stow(makeItem('mag:vesk9'));
    for (let i = 0; i < 2; i++) c.stow(makeItem('mag:tarnp9'));
    c.give('bandage', 2);
    for (const it of [makeItem('patrolVest'), makeItem('brack12'), makeItem('12ga', 20), makeItem('9mm', 60), makeItem('medkit'), makeItem('bandage', 3), makeItem('ration', 2)]) p.stash.add(it);
    p.refresh(places);
    return p;
  }

  get level(): number { return levelOf(this.xp); }
  get contract(): Contract | null { return this.contracts.find((c) => c.id === this.accepted) ?? null; }
  /** New offers after every deployment. An unfinished contract stays on the board. */
  refresh(places: PlaceDef[], keep: Contract | null = null): void {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    this.contracts = generateContracts(this.seed, this.level, places, keep);
    this.accepted = keep?.id ?? null;
    const rng = new Rng(this.seed ^ 0x5bd1e995), pool = CONDITION_IDS.filter((c) => c !== this.forecast); let left = rng.next() * pool.reduce((n, c) => n + CONDITIONS[c].weight, 0);
    this.forecast = pool.find((c) => (left -= CONDITIONS[c].weight) <= 0) ?? 'dusk';
  }
  /** Zones that can be entered. `all` is the test setting that opens every gate. */
  zones(all = false): ZoneId[] { return all ? ['forest', 'downtown', 'industrial', 'underground'] : ['forest', 'downtown', ...this.unlocked]; }
  /** Keeps a document. Returns false when it was known already. */
  learn(id: DocumentId): boolean { if (this.docs.includes(id)) return false; this.docs.push(id); return true; }

  // ---- Trade ----------------------------------------------------------------------------------------------------

  price(id: ItemId): number { return Math.ceil(ITEMS[id].value * (TRADE.bundle[id] ?? 1) * TRADE.buy); }
  offer(it: Item): number { return Math.floor(valueOf(it) * TRADE.sell); }
  sellable(it: Item): string | null { return def(it).kind === 'contract' ? 'This belongs to a client' : it.issued ? 'Issued kit cannot be sold' : it.box?.items.length ? 'Empty it first' : null; }

  buy(id: ItemId): string | null {
    const cost = this.price(id);
    if (!TRADE.stock.includes(id)) return 'Not for sale';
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
  drawKit(): string | null {
    if (!this.needsKit()) return 'You already carry a weapon';
    // Old issued pieces go back first, so they never pile up.
    for (const g of [this.stash, ...this.carry.grids()]) for (const i of [...g.items]) if (i.issued) g.remove(i);
    issuedKit(this.carry);
    return null;
  }

  // ---- Deployments ----------------------------------------------------------------------------------------------

  /** Marks the deployment as running. The carried items stay as saved until it ends. */
  deploy(entry: string, zones: ZoneId[] = this.zones()): MissionPlan | null {
    const c = this.contract;
    if (!c) return null;
    this.running = { entry }; this.tally.deployments++;
    return { contract: c, entry, condition: this.forecast, zones };
  }

  /** Books the result of a deployment. `g.player.carry` is what the player had at the end. */
  settle(g: GameSim, places: PlaceDef[], abandoned = false): Report {
    const m = g.mission!, c = m.contract, out = m.outcome === 'extracted' && !abandoned, done = out && m.primaryDone(), before = this.level;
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
    this.refresh(places, done ? null : c);
    return { outcome: abandoned ? 'abandoned' : done ? 'complete' : out ? 'incomplete' : 'died', contract: c, goals: goals.map((q) => ({ ...q, done: q.done && out })), items, kept: out, itemsValue: items.reduce((n, i) => n + i.value, 0), money, xp, rep: done ? c.rep : 0, level: [before, this.level], kills: g.kills, seconds: Math.round(g.time) };
  }

  // ---- Saving ---------------------------------------------------------------------------------------------------

  pack(): SavedProfile {
    return { version: SAVE_VERSION, xp: this.xp, money: this.money, rep: this.rep, stash: this.stash.items.map(packItem), carry: packCarry(this.carry), contracts: this.contracts, accepted: this.accepted, seed: this.seed, tally: this.tally, running: this.running, docs: this.docs, unlocked: this.unlocked, forecast: this.forecast };
  }
  /** Rebuilds a profile. Throws when the data is not a profile at all; repairs what it can otherwise. */
  static unpack(v: unknown, places: PlaceDef[]): Profile {
    const s = v as Partial<SavedProfile> | null, n = (x: unknown, or = 0): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : or);
    if (!s || typeof s !== 'object' || typeof s.version !== 'number' || typeof s.xp !== 'number' || !Array.isArray(s.stash) || !s.carry) throw new Error('Not a save file');
    if (s.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game');
    const p = new Profile(n(s.seed, 1));
    p.xp = n(s.xp); p.money = n(s.money);
    for (const k of Object.keys(p.rep) as ClientId[]) p.rep[k] = n(s.rep?.[k]);
    unpackInto(p.stash, s.stash); p.carry = unpackCarry(s.carry);
    for (const k of Object.keys(p.tally) as (keyof Tally)[]) p.tally[k] = n(s.tally?.[k]);
    p.docs = DOCUMENT_IDS.filter((d) => Array.isArray(s.docs) && s.docs.includes(d)).sort((a, b) => s.docs!.indexOf(a) - s.docs!.indexOf(b)); p.unlocked = (['industrial', 'underground'] as ZoneId[]).filter((z) => Array.isArray(s.unlocked) && s.unlocked.includes(z));
    if (CONDITION_IDS.includes(s.forecast!)) p.forecast = s.forecast!;
    p.contracts = Array.isArray(s.contracts) ? s.contracts.filter((c) => validContract(c, places)) : [];
    if (p.contracts.length < 3) p.refresh(places); else p.accepted = p.contracts.some((c) => c.id === s.accepted) ? s.accepted! : null;
    p.running = s.running ? { entry: String(s.running.entry) } : null;
    return p;
  }
}
