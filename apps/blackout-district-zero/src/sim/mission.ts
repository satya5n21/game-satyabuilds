import { dist2d } from '../core/math.ts';
import { EXTRACT } from '../data/contracts.ts';
import type { TierId } from '../data/enemies.ts';
import { ITEMS } from '../data/items.ts';
import type { EntryDef, ExtractionDef, GroupDef, PlaceDef } from '../levels/types.ts';
import { type Contract, describeGoal } from './contracts.ts';
import type { GameSim } from './game.ts';
import { makeItem } from './inventory.ts';

export interface MissionPlan { contract: Contract; entry: string }
export interface Goal { text: string; done: boolean; optional: boolean }

/** One deployment: who is there, where the way out is, and how the contract stands. */
export class Mission {
  readonly contract: Contract;
  readonly entry: EntryDef;
  readonly place: PlaceDef;
  /** Ways out that are open this time. */
  readonly exits: ExtractionDef[];
  /** Counting down at one of them. */
  leaving: { exit: ExtractionDef; t: number } | null = null;
  outcome: 'extracted' | 'died' | null = null;
  heads = 0;
  searched = 0;
  targetDown = false;
  private startValue: number;
  private g: GameSim;
  private wasDone = false;

  constructor(g: GameSim, plan: MissionPlan) {
    this.g = g;
    const L = g.level;
    this.contract = plan.contract;
    this.entry = L.entries!.find((e) => e.id === plan.entry) ?? L.entries![0];
    this.place = L.places!.find((p) => p.id === plan.contract.place)!;
    this.startValue = g.player.carry.value();
    // Ways out near the entry stay shut, so every deployment crosses the map.
    const all = [...L.extractions!].sort((a, b) => dist2d(b.pos, this.entry.pos) - dist2d(a.pos, this.entry.pos)), far = all.slice(0, Math.max(EXTRACT.active, all.length - 1));
    this.exits = g.rng.shuffle(far).slice(0, EXTRACT.active);
    for (const i of plan.contract.spots) if (plan.contract.item) g.place(makeItem(plan.contract.item), this.place.items[i], g.rng.range(-0.5, 0.5));
  }

  /** Squads for this deployment. Whoever holds the objective is always home; nobody waits at the entry. */
  groups(): GroupDef[] {
    const { rng } = this.g, d = this.contract.difficulty, near = (q: GroupDef, p: { x: number; z: number }): number => Math.min(...q.routes.flat().map((r) => Math.hypot(r.x - p.x, r.z - p.z)));
    const open = this.g.level.groups.filter((q) => near(q, this.entry.pos) > 24), home = [...open].sort((a, b) => near(a, this.place.centre) - near(b, this.place.centre))[0];
    const picked = [home, ...rng.shuffle(open.filter((q) => q !== home))].slice(0, d + 2);
    const tier = (t: TierId): TierId => (d === 1 && t === 'soldier' && rng.chance(0.45) ? 'guard' : d === 3 && t === 'guard' && rng.chance(0.5) ? 'soldier' : t);
    const out: GroupDef[] = picked.map((q) => ({ ...q, members: q.members.map((m) => ({ ...m, tier: tier(m.tier), weapon: undefined })) }));
    if (this.contract.type === 'eliminate') out.push({ squad: 'officer', members: [{ tier: 'soldier', weapon: 'ar6', name: this.contract.target }, { tier: d > 1 ? 'soldier' : 'guard' }], routes: this.place.officer! });
    return out;
  }

  primaryDone(): boolean {
    const c = this.contract;
    return c.item ? this.g.player.carry.count(c.item) >= c.spots.length : this.targetDown;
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
    const c = this.contract, have = c.item ? this.g.player.carry.count(c.item) : 0, n = c.spots.length;
    const text = c.type === 'eliminate' ? `Eliminate ${c.target} at ${this.place.at}` : `Find the ${ITEMS[c.item!].name.toLowerCase()}${n > 1 ? `s (${have} of ${n})` : ''} at ${this.place.at}`;
    return [{ text, done: this.primaryDone(), optional: false }, ...c.optional.map((o, i) => ({ text: describeGoal(o), done: this.met(i), optional: true }))];
  }
  optionalMet(): boolean[] { return this.contract.optional.map((_, i) => this.met(i)); }

  step(dt: number): void {
    if (this.outcome) return;
    const g = this.g, p = g.player;
    if (p.dead) { this.outcome = 'died'; return; }
    const done = this.primaryDone();
    if (done !== this.wasDone) { this.wasDone = done; g.emit({ type: 'objective', text: done ? 'Objective complete. Reach a way out' : 'Objective item dropped', done }); }
    const at = this.exits.find((e) => dist2d(e.pos, p.pos) < e.radius && Math.abs(e.pos.y - p.pos.y) < 2.2);
    if (this.leaving && at !== this.leaving.exit) { g.emit({ type: 'extract', phase: 'left', name: this.leaving.exit.name, left: EXTRACT.seconds }); this.leaving = null; }
    if (!at) return;
    if (!this.leaving) { this.leaving = { exit: at, t: 0 }; g.emit({ type: 'extract', phase: 'start', name: at.name, left: EXTRACT.seconds }); }
    const before = Math.floor(this.leaving.t);
    this.leaving.t += dt;
    if (this.leaving.t >= EXTRACT.seconds) { this.outcome = 'extracted'; g.emit({ type: 'extract', phase: 'done', name: at.name, left: 0 }); }
    else if (Math.floor(this.leaving.t) !== before) g.emit({ type: 'extract', phase: 'tick', name: at.name, left: EXTRACT.seconds - Math.floor(this.leaving.t) });
  }
}
