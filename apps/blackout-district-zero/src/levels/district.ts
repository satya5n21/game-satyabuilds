import { buildDowntown } from './downtown.ts';
import { buildForest } from './forest.ts';
import { buildIndustrial } from './industrial.ts';
import type { LevelDef, ZoneId } from './types.ts';
import { buildUnderground } from './underground.ts';

/** District Zero: the four zones as one continuous world. `parts` keeps them separate for light and drawing. */
export function buildDistrict(): LevelDef {
  const parts = [buildDowntown(), buildForest(), buildIndustrial(), buildUnderground()], town = parts[0];
  const all = <T>(pick: (l: LevelDef) => T[] | undefined): T[] => parts.flatMap((l) => pick(l) ?? []);
  /** Everything a contract or a rule asks for knows its zone. */
  const zoned = <T extends object>(pick: (l: LevelDef) => T[] | undefined): (T & { zone: ZoneId })[] => parts.flatMap((l) => (pick(l) ?? []).map((q) => ({ ...q, zone: l.zone! })));
  const near = (k: 'minX' | 'maxX' | 'minZ' | 'maxZ'): number => (k.startsWith('min') ? Math.min : Math.max)(...parts.map((l) => l.bounds[k]));
  return {
    ...town, id: 'district', name: 'District Zero', zone: undefined, parts, caps: undefined, bounds: { minX: near('minX'), maxX: near('maxX'), minZ: near('minZ'), maxZ: near('maxZ') },
    boxes: all((l) => l.boxes), props: all((l) => l.props), lamps: all((l) => l.lamps), doors: all((l) => l.doors), panes: all((l) => l.panes), stations: [], weapons: [],
    gates: all((l) => l.gates), lifts: all((l) => l.lifts), groups: zoned((l) => l.groups), containers: all((l) => l.containers), entries: zoned((l) => l.entries), extractions: zoned((l) => l.extractions),
    places: zoned((l) => l.places), alarms: zoned((l) => l.alarms), reinforcements: zoned((l) => l.reinforcements), docs: zoned((l) => l.docs),
  };
}

/** Below this height a point belongs to the Underground Facility. */
export const DEEP = -2;
export function zoneAt(p: { x: number; y: number; z: number }): ZoneId { return p.y < DEEP ? 'underground' : p.x < -56 ? 'forest' : p.x > 56 ? 'industrial' : 'downtown'; }
export const ZONE_NAME: Record<ZoneId, string> = { forest: 'Forest Outskirts', downtown: 'Downtown', industrial: 'Industrial Zone', underground: 'Underground Facility' };
