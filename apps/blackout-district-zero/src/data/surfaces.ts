/** How each surface treats bullets and feet. `resist` is the share of a rifle round's energy lost per metre. */
export type SurfaceId =
  | 'concrete' | 'brick' | 'asphalt' | 'steel' | 'sheet' | 'wood' | 'plaster' | 'glass' | 'dirt' | 'gravel' | 'fabric' | 'tile';

export interface SurfaceDef {
  /** Infinity stops every round. */
  resist: number;
  /** Footstep family. */
  step: 'hard' | 'metal' | 'wood' | 'soft' | 'gravel';
  /** Multiplies footstep noise. */
  stepNoise: number;
  /** Dust colour and spark chance on impact. */
  dust: number;
  sparks: number;
  /** Bullet hole look. */
  hole: 'stone' | 'metal' | 'wood' | 'glass' | 'none';
}

export const SURFACES: Record<SurfaceId, SurfaceDef> = {
  concrete: { resist: Infinity, step: 'hard', stepNoise: 1, dust: 0x9a968e, sparks: 0.25, hole: 'stone' },
  brick: { resist: Infinity, step: 'hard', stepNoise: 1, dust: 0x8a5a48, sparks: 0.1, hole: 'stone' },
  asphalt: { resist: Infinity, step: 'hard', stepNoise: 0.95, dust: 0x5a5854, sparks: 0.3, hole: 'stone' },
  steel: { resist: Infinity, step: 'metal', stepNoise: 1.35, dust: 0x6a6a6a, sparks: 1, hole: 'metal' },
  sheet: { resist: 6, step: 'metal', stepNoise: 1.35, dust: 0x77736c, sparks: 0.9, hole: 'metal' },
  wood: { resist: 3.6, step: 'wood', stepNoise: 1.1, dust: 0xa07c50, sparks: 0, hole: 'wood' },
  plaster: { resist: 2.4, step: 'hard', stepNoise: 1, dust: 0xd5d0c4, sparks: 0, hole: 'stone' },
  glass: { resist: 3, step: 'hard', stepNoise: 1.2, dust: 0xcfe0e4, sparks: 0, hole: 'glass' },
  dirt: { resist: Infinity, step: 'soft', stepNoise: 0.7, dust: 0x5b4a38, sparks: 0, hole: 'none' },
  gravel: { resist: Infinity, step: 'gravel', stepNoise: 1.25, dust: 0x7a756c, sparks: 0.1, hole: 'none' },
  fabric: { resist: 5, step: 'soft', stepNoise: 0.6, dust: 0x8c7d5e, sparks: 0, hole: 'none' },
  tile: { resist: Infinity, step: 'hard', stepNoise: 1.05, dust: 0xc4c6c2, sparks: 0.05, hole: 'stone' },
};

/** Visual material of a box. Each one maps to a surface unless the box says otherwise. */
export type MaterialId =
  | 'asphalt' | 'concrete' | 'concreteDark' | 'brick' | 'plaster' | 'plasterGreen' | 'corrugated' | 'containerRed'
  | 'containerBlue' | 'containerOchre' | 'steel' | 'steelDark' | 'wood' | 'tile' | 'roof' | 'dirt' | 'hazard' | 'sandbag' | 'glass' | 'grass' | 'gravel' | 'panel' | 'rock' | 'logs';

export const MATERIAL_SURFACE: Record<MaterialId, SurfaceId> = {
  asphalt: 'asphalt', concrete: 'concrete', concreteDark: 'concrete', brick: 'brick', plaster: 'plaster',
  plasterGreen: 'plaster', corrugated: 'sheet', containerRed: 'steel', containerBlue: 'steel', containerOchre: 'steel',
  steel: 'steel', steelDark: 'steel', wood: 'wood', tile: 'tile', roof: 'concrete', dirt: 'dirt', hazard: 'steel',
  sandbag: 'dirt', glass: 'glass', grass: 'dirt', gravel: 'gravel', panel: 'plaster', rock: 'concrete', logs: 'wood',
};

/** Average colours (linear), used by the light bake for bounce light. */
export const MATERIAL_ALBEDO: Record<MaterialId, [number, number, number]> = {
  asphalt: [0.07, 0.07, 0.072], concrete: [0.27, 0.26, 0.24], concreteDark: [0.13, 0.13, 0.13], brick: [0.21, 0.1, 0.07],
  plaster: [0.45, 0.42, 0.35], plasterGreen: [0.22, 0.28, 0.23], corrugated: [0.2, 0.21, 0.21], containerRed: [0.25, 0.06, 0.04],
  containerBlue: [0.05, 0.1, 0.17], containerOchre: [0.33, 0.19, 0.05], steel: [0.22, 0.23, 0.24], steelDark: [0.07, 0.07, 0.08],
  wood: [0.26, 0.17, 0.09], tile: [0.3, 0.3, 0.27], roof: [0.09, 0.09, 0.09], dirt: [0.13, 0.1, 0.07], hazard: [0.3, 0.22, 0.04],
  sandbag: [0.28, 0.23, 0.15], glass: [0.05, 0.06, 0.06], grass: [0.09, 0.09, 0.045], gravel: [0.17, 0.16, 0.14], panel: [0.5, 0.52, 0.53], rock: [0.15, 0.145, 0.135], logs: [0.17, 0.11, 0.065],
};
