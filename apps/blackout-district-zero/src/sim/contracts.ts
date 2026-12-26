import { Rng } from '../core/rng.ts';
import { CONTRACT_TYPES, type ClientId, type ContractType, FIELDWORK, OBJECTIVE_ITEM, type OptionalType, REWARD, TEMPLATES, ZONES } from '../data/contracts.ts';
import type { ItemId } from '../data/items.ts';
import { BOARD, STANDING, standingOf } from '../data/progress.ts';
import { STORY, type StoryDef, type StoryId } from '../data/story.ts';
import { FACTIONS } from '../data/factions.ts';
import type { PlaceDef, ZoneId } from '../levels/types.ts';

export interface OptionalGoal { type: OptionalType; n: number; money: number; xp: number }
export interface Contract {
  id: string;
  /** Set on hand-made contracts, which are done once. */
  story?: StoryId;
  type: ContractType;
  client: ClientId;
  title: string;
  brief: string;
  zone: ZoneId;
  difficulty: 1 | 2 | 3;
  place: string;
  /** Which spots of the place hold the objective items, the things to inspect or the transmitter. */
  spots: number[];
  item?: ItemId;
  /** The officer to eliminate. */
  target?: string;
  optional: OptionalGoal[];
  money: number; xp: number; rep: number;
}

export const recordsOf = (p: PlaceDef): PlaceDef['items'] => p.records ?? p.items;
/** How many spots of the place are used, and out of how many. */
function spotsOf(type: ContractType, d: number, p: PlaceDef): [number, number] {
  switch (type) { case 'intel': return [1, p.items.length]; case 'recover': return [d === 3 ? 3 : 2, p.items.length]; case 'search': return [FIELDWORK.records, recordsOf(p).length]; case 'signal': return [1, p.signals?.length ?? 0]; case 'eliminate': return [0, 0]; }
}
const round = (v: number): number => Math.round(v / 10) * 10;

/** A fresh board: every objective type and every open zone is on it, and at least one contract suits a beginner. Clients offer riskier work, and pay more, once they know the player. */
export function generateContracts(seed: number, rep: Record<ClientId, number>, places: PlaceDef[], keep: Contract | null = null, count = BOARD.offers[0]): Contract[] {
  const rng = new Rng(seed), offers = count, out: Contract[] = keep ? [keep] : [];
  const types = rng.shuffle<ContractType>([...CONTRACT_TYPES]), used = new Set(out.map((c) => c.title)), taken = new Set(out.map((c) => c.place));
  const missing = types.filter((t) => t !== keep?.type), zones = rng.shuffle([...new Set(places.map((p) => p.zone ?? 'downtown'))]);
  // The beginner's contract comes first and goes to a zone that has easy ones.
  zones.sort((a, b) => ZONES[a].difficulty[0] - ZONES[b].difficulty[0]);
  for (let i = 0; out.length < offers; i++) {
    const type = missing[i] ?? rng.pick(types);
    const zone = zones[i] ?? rng.pick(zones), [lo, hi] = ZONES[zone].difficulty;
    // Whoever has offered the least so far goes first, so that every client has work.
    const suits = TEMPLATES.filter((t) => t.type === type && (!t.zones || t.zones.includes(zone))), fresh = suits.filter((t) => !used.has(t.title)), pool0 = fresh.length ? fresh : suits, had = (t: { client: ClientId }): number => out.filter((c) => c.client === t.client).length;
    const least = Math.min(...pool0.map(had)), t = rng.pick(pool0.filter((q) => had(q) === least)), standing = STANDING[standingOf(rep[t.client])];
    const d = (i === 0 && !out.some((c) => c.difficulty === 1) ? lo : rng.int(lo, Math.max(lo, Math.min(hi, standing.risk)))) as 1 | 2 | 3;
    const able = places.filter((p) => (p.zone ?? 'downtown') === zone && (type === 'eliminate' ? !!p.officer : spotsOf(type, d, p)[1] >= spotsOf(type, d, p)[0])), open = able.filter((p) => !taken.has(p.id));
    const place = rng.pick(open.length ? open : able), target = type === 'eliminate' ? rng.pick(FACTIONS[ZONES[zone].faction].officers) : undefined, [count, from] = spotsOf(type, d, place);
    used.add(t.title); taken.add(place.id);
    const money = round(REWARD.money[type][d] * ZONES[zone].pay * standing.pay * rng.range(0.9, 1.15));
    const goals: OptionalGoal[] = [], pool: OptionalType[] = type === 'eliminate' ? ['value', 'healthy', 'containers'] : ['kills', 'value', 'healthy', 'containers'];
    const add = (o: OptionalType): void => { goals.push({ type: o, n: { kills: 2 + d * 2, value: 300 + d * 200, healthy: 60, tag: 1, containers: 3 + d * 2 }[o], money: round(money * REWARD.optional.money), xp: REWARD.optional.xp }); };
    if (type === 'eliminate') add('tag');
    for (const o of rng.shuffle(pool).slice(0, type === 'eliminate' ? 1 : 2)) add(o);
    out.push({
      id: `${seed.toString(36)}-${out.length}`, type, client: t.client, title: t.title, zone, difficulty: d, place: place.id, target, item: OBJECTIVE_ITEM[type],
      brief: t.brief.replaceAll('{place}', place.at).replaceAll('{count}', ['', 'One', 'Two', 'Three'][count]).replaceAll('{name}', target ?? ''),
      spots: rng.shuffle(Array.from({ length: from }, (_, k) => k)).slice(0, count).sort((a, b) => a - b), optional: goals, money, xp: REWARD.xp[d], rep: REWARD.rep[d],
    });
  }
  return out;
}

/** A story contract as the board and the mission use it. */
export function storyContract(s: StoryDef, places: PlaceDef[]): Contract | null {
  const p = places.find((q) => q.id === s.place); if (!p) return null;
  const extra = (type: OptionalType, n: number): OptionalGoal => ({ type, n, money: round(s.money * REWARD.optional.money), xp: REWARD.optional.xp });
  return { id: `story:${s.id}`, story: s.id, type: s.type, client: s.client, title: s.title, brief: s.brief, zone: p.zone ?? 'downtown', difficulty: s.difficulty, place: s.place, spots: s.spots, item: OBJECTIVE_ITEM[s.type], target: s.target, optional: [extra('containers', 3 + s.difficulty * 2), extra('healthy', 60)], money: s.money, xp: s.xp, rep: s.rep };
}
export const storyOf = (id: StoryId | undefined): StoryDef | undefined => STORY.find((s) => s.id === id);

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
  return !!place && CONTRACT_TYPES.includes(c.type) && c.zone === (place.zone ?? 'downtown') && ['halcyon', 'relief', 'desk'].includes(c.client) && [1, 2, 3].includes(c.difficulty)
    && Array.isArray(c.spots) && c.spots.every((s) => Number.isInteger(s) && s >= 0 && s < Math.max(1, spotsOf(c.type, c.difficulty, place)[1])) && (c.type !== 'eliminate' || (!!place.officer && typeof c.target === 'string'))
    && (c.type === 'eliminate' || c.spots.length > 0) && Array.isArray(c.optional) && c.optional.every((o) => ['kills', 'value', 'healthy', 'tag', 'containers'].includes(o.type) && [o.n, o.money, o.xp].every(Number.isFinite))
    && [c.money, c.xp, c.rep].every((n) => Number.isFinite(n) && n >= 0) && c.item === OBJECTIVE_ITEM[c.type];
}
