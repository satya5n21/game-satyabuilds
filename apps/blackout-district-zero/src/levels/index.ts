import { buildDowntown } from './downtown.ts';
import { buildHideout } from './hideout.ts';
import type { LevelDef } from './types.ts';
import { buildYard } from './yard.ts';

export type LevelId = 'hideout' | 'downtown' | 'yard';
export const LEVELS: Record<LevelId, () => LevelDef> = { hideout: buildHideout, downtown: buildDowntown, yard: buildYard };
