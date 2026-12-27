import { buildDistrict } from './district.ts';
import { buildHideout } from './hideout.ts';
import type { LevelDef } from './types.ts';
import { buildYard } from './yard.ts';

export type LevelId = 'hideout' | 'district' | 'yard';
/** Each of these has its own light data. The district is drawn zone by zone. */
export function litLevels(): LevelDef[] { return [buildHideout(), ...buildDistrict().parts!, buildYard()]; }
export const LEVELS: Record<LevelId, () => LevelDef> = { hideout: buildHideout, district: buildDistrict, yard: buildYard };
