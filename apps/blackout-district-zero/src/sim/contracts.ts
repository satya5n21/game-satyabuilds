import { Rng } from '../core/rng.ts';
import { type ClientId, type ContractType, OBJECTIVE_ITEM, OFFICERS, type OptionalType, REWARD, TEMPLATES, maxDifficulty } from '../data/contracts.ts';
import type { ItemId } from '../data/items.ts';
import type { PlaceDef } from '../levels/types.ts';

export interface OptionalGoal { type: OptionalType; n: number; money: number; xp: number }
export interface Contract {
  id: string;
  type: ContractType;
  client: ClientId;
  title: string;
  brief: string;
  zone: 'downtown';
  difficulty: 1 | 2 | 3;
  place: string;
  /** Which spots of the place hold the objective items. */
  spots: number[];
  item?: ItemId;
  /** The officer to eliminate. */
  target?: string;
  optional: OptionalGoal[];
  money: number; xp: number; rep: number;
}

const COUNT = 5;
const round = (v: number): number => Math.round(v / 10) * 10;

/** A fresh board: every objective type is on it, and at least one contract suits a beginner. */
export function generateContracts(seed: number, level: number, places: PlaceDef[], keep: Contract | null = null): Contract[] {
  const rng = new Rng(seed), top = maxDifficulty(level), out: Contract[] = keep ? [keep] : [];
  const types = rng.shuffle<ContractType>(['intel', 'recover', 'eliminate']), used = new Set(out.map((c) => c.title)), taken = new Set(out.map((c) => c.place));
  const missing = types.filter((t) => t !== keep?.type);
  for (let i = 0; out.length < COUNT; i++) {
    const type = missing[i] ?? rng.pick(types);
    const d = (i === 0 && !out.some((c) => c.difficulty === 1) ? 1 : rng.int(1, top)) as 1 | 2 | 3;
    const fresh = TEMPLATES.filter((t) => t.type === type && !used.has(t.title)), t = rng.pick(fresh.length ? fresh : TEMPLATES.filter((q) => q.type === type));
    const count = type === 'intel' ? 1 : type === 'recover' ? (d === 3 ? 3 : 2) : 0;
    const able = places.filter((p) => (type === 'eliminate' ? !!p.officer : p.items.length >= count)), open = able.filter((p) => !taken.has(p.id));
    const place = rng.pick(open.length ? open : able), target = type === 'eliminate' ? rng.pick(OFFICERS) : undefined;
    used.add(t.title); taken.add(place.id);
    const money = round(REWARD.money[type][d] * rng.range(0.9, 1.15));
    const goals: OptionalGoal[] = [], pool: OptionalType[] = type === 'eliminate' ? ['value', 'healthy', 'containers'] : ['kills', 'value', 'healthy', 'containers'];
    const add = (o: OptionalType): void => { goals.push({ type: o, n: { kills: 2 + d * 2, value: 300 + d * 200, healthy: 60, tag: 1, containers: 3 + d * 2 }[o], money: round(money * REWARD.optional.money), xp: REWARD.optional.xp }); };
    if (type === 'eliminate') add('tag');
    for (const o of rng.shuffle(pool).slice(0, type === 'eliminate' ? 1 : 2)) add(o);
    out.push({
      id: `${seed.toString(36)}-${out.length}`, type, client: t.client, title: t.title, zone: 'downtown', difficulty: d, place: place.id, target, item: OBJECTIVE_ITEM[type],
      brief: t.brief.replaceAll('{place}', place.at).replaceAll('{count}', ['', 'One', 'Two', 'Three'][count]).replaceAll('{name}', target ?? ''),
      spots: rng.shuffle(place.items.map((_, k) => k)).slice(0, count).sort((a, b) => a - b), optional: goals, money, xp: REWARD.xp[d], rep: REWARD.rep[d],
    });
  }
  return out;
}

export function describeGoal(g: OptionalGoal): string {
  switch (g.type) {
    case 'kills': return `Take down ${g.n} hostiles`;
    case 'value': return `Bring out loot worth ${g.n} marks`;
    case 'healthy': return `Extract with at least ${g.n} health`;
    case 'tag': return 'Bring back the officer\'s identity tag';
    case 'containers': return `Search ${g.n} containers`;
  }
}

/** Checks a saved contract against the level as it is now. */
export function validContract(v: unknown, places: PlaceDef[]): v is Contract {
  const c = v as Contract | null;
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || typeof c.title !== 'string' || typeof c.brief !== 'string') return false;
  const place = places.find((p) => p.id === c.place);
  return !!place && ['intel', 'recover', 'eliminate'].includes(c.type) && ['halcyon', 'relief', 'desk'].includes(c.client) && [1, 2, 3].includes(c.difficulty)
    && Array.isArray(c.spots) && c.spots.every((s) => Number.isInteger(s) && s >= 0 && s < place.items.length) && (c.type !== 'eliminate' || (!!place.officer && typeof c.target === 'string'))
    && (c.type === 'eliminate' || c.spots.length > 0) && Array.isArray(c.optional) && c.optional.every((o) => ['kills', 'value', 'healthy', 'tag', 'containers'].includes(o.type) && [o.n, o.money, o.xp].every(Number.isFinite))
    && [c.money, c.xp, c.rep].every((n) => Number.isFinite(n) && n >= 0) && (c.type === 'eliminate' || c.item === OBJECTIVE_ITEM[c.type]);
}
