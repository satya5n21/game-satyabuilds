import { copy, dist, dist2d } from '../core/math.ts';
import type { ConditionId } from '../data/conditions.ts';
import { EXTRACT, FIELDWORK, ZONES } from '../data/contracts.ts';
import type { TierId } from '../data/enemies.ts';
import { ITEMS, type ItemId } from '../data/items.ts';
import { ZONE_NAME } from '../levels/district.ts';
import type { EntryDef, ExtractionDef, GroupDef, PlaceDef, ZoneId } from '../levels/types.ts';
import { type Contract, describeGoal, recordsOf } from './contracts.ts';
import type { GameSim } from './game.ts';
import { makeItem } from './inventory.ts';
import type { Machine } from './machines.ts';

export interface MissionPlan { contract: Contract; entry: string; condition?: ConditionId; zones?: ZoneId[]; /** Somebody keeps one more free way out open. */ informant?: boolean }
export interface Goal { text: string; done: boolean; optional: boolean }
/** A way out as the player knows it. */
export interface Way { exit: ExtractionDef; open: boolean; text: string }

/** Living enemies in the whole district at the start. */
const CROWD = 30;

/** One deployment: who is there, where the way out is, and how the contract stands. */
export class Mission {
  readonly contract: Contract;
  readonly entry: EntryDef;
  readonly place: PlaceDef;
  readonly zone: ZoneId;
  /** Ways out that can be used this time, some only after a condition is met. */
  readonly exits: ExtractionDef[];
  private readonly unlocked = new Set<string>();
  /** Counting down at one of them. */
  leaving: { exit: ExtractionDef; t: number } | null = null;
  outcome: 'extracted' | 'died' | null = null;
  heads = 0;
  searched = 0;
  targetDown = false;
  /** Records inspected, and whether the transmitter was recorded. */
  inspected = 0;
  recorded = false;
  readonly transmitter: Machine | null = null;
  private beepT = 1;
  private startValue: number;
  private g: GameSim;
  private wasDone = false;
  private told: string | null = null;

  constructor(g: GameSim, plan: MissionPlan) {
    this.g = g;
    const L = g.level, c = (this.contract = plan.contract);
    this.entry = L.entries!.find((e) => e.id === plan.entry) ?? L.entries![0];
    this.place = L.places!.find((p) => p.id === c.place)!; this.zone = this.place.zone ?? 'downtown';
    this.startValue = g.player.carry.value();
    this.exits = this.chooseExits(L.extractions!, !!plan.informant);
    for (const e of this.exits) if (e.needs) this.addLock(e);
    if (c.item) for (const i of c.spots) g.place(makeItem(c.item), this.place.items[i], g.rng.range(-0.5, 0.5));
    if (c.type === 'search') c.spots.forEach((i, k) => {
      const m: Machine = {
        id: `record:${k}`, look: 'document', pos: copy(recordsOf(this.place)[i]), yaw: g.rng.range(-0.6, 0.6), time: FIELDWORK.inspect, lamp: 'green', label: () => (m.lamp === 'green' ? 'Go through the records' : null),
        use: () => { m.lamp = 'off'; this.inspected++; g.player.mech('rustle', 2); const left = c.spots.length - this.inspected; if (left) g.player.notice(left === 1 ? 'Noted. One more to go through' : `Noted. ${left} more to go through`); },
      };
      g.machines.push(m);
    });
    if (c.type === 'signal') {
      const s = this.place.signals![c.spots[0]];
      const m: Machine = {
        id: 'transmitter', look: 'transmitter', yaw: s.yaw, pos: { x: s.pos.x, y: s.pos.y + 0.8, z: s.pos.z }, time: FIELDWORK.record, lamp: 'red', label: () => (this.recorded ? null : 'Record the signal'),
        use: () => { this.recorded = true; m.lamp = 'off'; g.player.mech('selector', 2); },
      };
      this.transmitter = m; g.machines.push(m);
    }
  }

  /** Several ways out in the contract's zone, one in every open zone beside it and one where the player came in. At least one is free. */
  private chooseExits(all: ExtractionDef[], informant: boolean): ExtractionDef[] {
    const { rng, zones } = this.g, away = (e: ExtractionDef): boolean => dist2d(e.pos, this.entry.pos) > 24, out: ExtractionDef[] = [], add = (e: ExtractionDef | undefined): void => { if (e && !out.includes(e)) out.push(e); };
    const of = (z: ZoneId, hard: boolean): ExtractionDef[] => rng.shuffle(all.filter((e) => (e.zone ?? 'downtown') === z && !!e.needs === hard && away(e)));
    const free = of(this.zone, false); add(free[0]); if (rng.chance(0.45)) add(free[1]);
    add(of(this.zone, true)[0]);
    for (const z of new Set<ZoneId>([this.entry.zone ?? this.zone, ...ZONES[this.zone].next])) if (z !== this.zone && zones.includes(z)) add(of(z, rng.chance(0.3))[0]);
    if (out.length < 2) add(free[1]);
    if (informant) add(free.find((e) => !out.includes(e)));
    return out;
  }

  private addLock(e: ExtractionDef): void {
    const g = this.g, n = e.needs!;
    const m: Machine = {
      id: `exit:${e.id}`, look: n.kind === 'power' ? 'lever' : 'keypad', pos: copy(n.at), yaw: g.facing(n.at), time: n.kind === 'power' ? 2 : 0.8, lamp: 'red', label: () => (this.unlocked.has(e.id) ? null : n.kind === 'fee' ? `Leave ${n.notes} notes` : n.label),
      use: () => {
        if (n.kind === 'key' && !g.player.carry.count(n.item)) { g.player.notice(`Locked. ${n.text}`); return; }
        if (n.kind === 'fee') { const have = g.player.carry.count('cash'); if (have < n.notes) { g.player.notice(`You carry ${have} of ${n.notes} notes`); return; } g.player.carry.spend('cash', n.notes); }
        this.unlocked.add(e.id); m.lamp = 'green';
        g.emit({ type: 'machine', kind: n.kind === 'power' ? 'generator' : 'lock', on: true, pos: copy(n.at), noise: n.kind === 'power' ? 38 : 6 }); g.player.notice(`${e.name} is open`);
      },
    };
    g.machines.push(m);
  }
  isOpen(e: ExtractionDef): boolean { return !e.needs || this.unlocked.has(e.id); }
  ways(): Way[] {
    const p = this.g.player.pos;
    return [...this.exits].sort((a, b) => dist(a.pos, p) - dist(b.pos, p)).map((exit) => ({ exit, open: this.isOpen(exit), text: `${exit.name}, ${ZONE_NAME[exit.zone ?? 'downtown']}${this.isOpen(exit) ? '' : `. ${exit.needs!.text}`}` }));
  }

  /** Squads for this deployment. Whoever holds the objective is always home; nobody waits at the entry. */
  groups(): GroupDef[] {
    const { rng, zones } = this.g, d = this.contract.difficulty, near = (q: GroupDef, p: { x: number; z: number }): number => Math.min(...q.routes.flat().map((r) => Math.hypot(r.x - p.x, r.z - p.z)));
    const open = this.g.level.groups.filter((q) => zones.includes(q.zone ?? 'downtown') && near(q, this.entry.pos) > 24), here = open.filter((q) => (q.zone ?? 'downtown') === this.zone), home = [...here].sort((a, b) => near(a, this.place.centre) - near(b, this.place.centre))[0];
    const picked = [home, ...rng.shuffle(here.filter((q) => q !== home))].slice(0, d === 1 ? 2 : d === 2 ? 4 : this.zone === 'forest' || this.zone === 'underground' ? 5 : 6);
    const tier = (t: TierId): TierId => (t === 'soldier' && rng.chance(d === 1 ? 0.85 : ZONES[this.zone].green / d ** 1.4) && (d === 1 || this.zone === 'forest') ? 'guard' : d === 3 && t === 'guard' && rng.chance(0.5) ? 'soldier' : t);
    const out: GroupDef[] = picked.map((q) => ({ ...q, members: q.members.map((m) => ({ ...m, tier: tier(m.tier), weapon: undefined })) }));
    if (this.contract.type === 'eliminate') out.push({ squad: 'officer', zone: this.zone, faction: ZONES[this.zone].faction, members: [{ tier: 'soldier', weapon: this.zone === 'forest' ? 'vesk9' : 'ar6', name: this.contract.target }, { tier: d > 1 ? 'soldier' : 'guard' }], routes: this.place.officer! });
    // The other zones are inhabited too, most of all beside this one.
    let crowd = out.reduce((n, q) => n + q.members.length, 0);
    for (const z of zones) if (z !== this.zone) for (const q of rng.shuffle(open.filter((x) => (x.zone ?? 'downtown') === z)).slice(0, d > 1 && (ZONES[this.zone].next.includes(z) || z === this.entry.zone) ? d : 1)) if (crowd + q.members.length <= CROWD) { out.push(q); crowd += q.members.length; }
    return out;
  }
  /** One member of every squad in a zone carries what its locked way out needs. */
  handKeys(): void {
    for (const e of this.exits) if (e.needs?.kind === 'key') { const key: ItemId = e.needs.item; for (const s of this.g.squads) if (s.zone === e.zone && s.members.length) this.g.rng.pick(s.members).key = key; }
  }

  primaryDone(): boolean {
    const c = this.contract;
    switch (c.type) {
      case 'eliminate': return this.targetDown;
      case 'search': return this.inspected >= c.spots.length;
      case 'signal': return this.recorded;
      default: return this.g.player.carry.count(c.item!) >= c.spots.length;
    }
  }

  private met(i: number): boolean {
    const o = this.contract.optional[i], { player, kills } = this.g;
    switch (o.type) {
      case 'kills': return kills >= o.n;
      case 'value': return player.carry.value() - this.startValue >= o.n;
      case 'healthy': return player.health >= o.n;
      case 'tag': return player.carry.count('dogTag') > 0;
      case 'containers': return this.searched >= o.n;
    }
  }

  goals(): Goal[] {
    const c = this.contract, n = c.spots.length, at = this.place.at, have = c.item ? this.g.player.carry.count(c.item) : 0;
    const text = c.type === 'eliminate' ? `Eliminate ${c.target} at ${at}` : c.type === 'search' ? `Go through the records at ${at} (${this.inspected} of ${n})` : c.type === 'signal' ? `Find and record the transmitter near ${at}`
      : `Find the ${ITEMS[c.item!].name.toLowerCase()}${n > 1 ? `s (${have} of ${n})` : ''} at ${at}`;
    return [{ text, done: this.primaryDone(), optional: false }, ...c.optional.map((o, i) => ({ text: describeGoal(o), done: this.met(i), optional: true }))];
  }
  optionalMet(): boolean[] { return this.contract.optional.map((_, i) => this.met(i)); }

  /** What the receiver shows: 0 nothing to 1 right beside it. Null when no receiver is carried. */
  signal(): number | null {
    if (!this.transmitter || this.recorded) return null;
    const t = this.transmitter.pos, p = this.g.player.pos, d = Math.hypot(t.x - p.x, (t.y - p.y - 1) * 1.6, t.z - p.z);
    return Math.max(0, 1 - d / FIELDWORK.hears);
  }

  step(dt: number): void {
    if (this.outcome) return;
    const g = this.g, p = g.player;
    if (p.dead) { this.outcome = 'died'; return; }
    const strength = this.signal();
    if (strength && (this.beepT -= dt) <= 0) { this.beepT = 1.7 - strength * 1.45; g.emit({ type: 'beep', strength }); }
    const done = this.primaryDone();
    if (done !== this.wasDone) { this.wasDone = done; g.emit({ type: 'objective', text: done ? 'Objective complete. Reach a way out' : 'Objective item dropped', done }); }
    const here = this.exits.find((e) => dist2d(e.pos, p.pos) < e.radius && Math.abs(e.pos.y - p.pos.y) < 2.2), at = here && this.isOpen(here) ? here : undefined;
    if (here && !at) { if (this.told !== here.id) { this.told = here.id; p.notice(`${here.name} is closed. ${here.needs!.text}`); } } else if (!here) this.told = null;
    if (this.leaving && at !== this.leaving.exit) { g.emit({ type: 'extract', phase: 'left', name: this.leaving.exit.name, left: EXTRACT.seconds }); this.leaving = null; }
    if (!at) return;
    if (!this.leaving) { this.leaving = { exit: at, t: 0 }; g.emit({ type: 'extract', phase: 'start', name: at.name, left: EXTRACT.seconds }); if (at.needs?.kind === 'power') g.emit({ type: 'machine', kind: 'generator', on: true, pos: copy(at.pos), noise: 32 }); }
    const before = Math.floor(this.leaving.t);
    this.leaving.t += dt;
    if (this.leaving.t >= EXTRACT.seconds) { this.outcome = 'extracted'; g.emit({ type: 'extract', phase: 'done', name: at.name, left: 0 }); }
    else if (Math.floor(this.leaving.t) !== before) g.emit({ type: 'extract', phase: 'tick', name: at.name, left: EXTRACT.seconds - Math.floor(this.leaving.t) });
  }
}
