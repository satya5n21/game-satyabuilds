import { type V3, norm } from '../core/math.ts';

export type ConditionId = 'dusk' | 'morning' | 'overcast' | 'rain' | 'fog' | 'night';
export type RGB = [number, number, number];

/** Weather and time of day, chosen when a deployment starts and fixed until it ends. */
export interface ConditionDef {
  id: ConditionId;
  name: string;
  /** What it means for the player, shown before deploying. */
  text: string;
  /** Which baked sun position it uses. `null` hides the sun behind clouds. */
  sun: 'a' | 'b' | null;
  /** Colour and strength of direct light, and how much of the baked bounce it brings along. */
  direct: { color: RGB; power: number; bounce: number };
  /** Multiplies the baked skylight. */
  ambient: RGB;
  sky: { zenith: RGB; horizon: RGB; power: number; clouds: number };
  fog: { color: RGB; density: number };
  /** Brightness of the far skyline. */
  backdrop: number;
  rain: number;
  wind: number;
  /** How far enemies see and hear, compared with a clear day. */
  sight: number;
  hearing: number;
  weight: number;
}

/** Low in the west, and mid-morning from the south-east. */
export const SUNS: Record<'a' | 'b', V3> = { a: norm({ x: -0.62, y: -0.52, z: 0.58 }), b: norm({ x: 0.5, y: -0.72, z: -0.46 }) };

export const CONDITIONS: Record<ConditionId, ConditionDef> = {
  dusk: {
    id: 'dusk', name: 'Clear, late afternoon', text: 'Good light and long shadows. Everyone sees as well as you do.', sun: 'a', direct: { color: [1, 0.8, 0.62], power: 2.7, bounce: 1 }, ambient: [0.92, 0.99, 1.12],
    sky: { zenith: [0.14, 0.2, 0.29], horizon: [0.5, 0.5, 0.5], power: 0.95, clouds: 1 }, fog: { color: [0.3, 0.32, 0.345], density: 0.0125 }, backdrop: 1, rain: 0, wind: 0.5, sight: 1, hearing: 1, weight: 3,
  },
  morning: {
    id: 'morning', name: 'Clear morning', text: 'Bright, still and quiet. Sound carries a long way.', sun: 'b', direct: { color: [1, 0.93, 0.82], power: 2.9, bounce: 1 }, ambient: [1, 1.08, 1.2],
    sky: { zenith: [0.17, 0.27, 0.42], horizon: [0.52, 0.58, 0.64], power: 1, clouds: 0.7 }, fog: { color: [0.4, 0.45, 0.5], density: 0.0095 }, backdrop: 1.15, rain: 0, wind: 0.25, sight: 1.05, hearing: 1.12, weight: 2.4,
  },
  overcast: {
    id: 'overcast', name: 'Overcast', text: 'Flat grey light with few shadows to hide in.', sun: null, direct: { color: [0.8, 0.86, 0.95], power: 0, bounce: 0 }, ambient: [0.98, 1.03, 1.1],
    sky: { zenith: [0.3, 0.33, 0.37], horizon: [0.48, 0.5, 0.52], power: 0.85, clouds: 1.5 }, fog: { color: [0.33, 0.35, 0.375], density: 0.014 }, backdrop: 0.85, rain: 0, wind: 0.8, sight: 0.95, hearing: 0.95, weight: 2,
  },
  rain: {
    id: 'rain', name: 'Heavy rain', text: 'Rain drowns footsteps and shortens every sightline.', sun: null, direct: { color: [0.7, 0.78, 0.9], power: 0, bounce: 0 }, ambient: [0.62, 0.67, 0.74],
    sky: { zenith: [0.17, 0.19, 0.22], horizon: [0.27, 0.29, 0.31], power: 0.75, clouds: 1.6 }, fog: { color: [0.19, 0.205, 0.225], density: 0.021 }, backdrop: 0.5, rain: 1, wind: 1, sight: 0.78, hearing: 0.62, weight: 2,
  },
  fog: {
    id: 'fog', name: 'Thick fog', text: 'Nobody sees past forty metres. Listen instead.', sun: null, direct: { color: [0.8, 0.86, 0.95], power: 0, bounce: 0 }, ambient: [0.9, 0.94, 0.98],
    sky: { zenith: [0.4, 0.42, 0.44], horizon: [0.42, 0.44, 0.46], power: 0.8, clouds: 0 }, fog: { color: [0.32, 0.335, 0.35], density: 0.036 }, backdrop: 0.8, rain: 0, wind: 0.1, sight: 0.6, hearing: 1.1, weight: 1.6,
  },
  night: {
    id: 'night', name: 'Night', text: 'Enemies see poorly, unless you stand in light or switch on your own.', sun: 'b', direct: { color: [0.55, 0.7, 1], power: 0.34, bounce: 0.12 }, ambient: [0.1, 0.13, 0.19],
    sky: { zenith: [0.018, 0.026, 0.05], horizon: [0.05, 0.062, 0.09], power: 0.9, clouds: 0.8 }, fog: { color: [0.032, 0.04, 0.058], density: 0.015 }, backdrop: 0.14, rain: 0, wind: 0.4, sight: 0.8, hearing: 1.08, weight: 1.8,
  },
};
export const CONDITION_IDS = Object.keys(CONDITIONS) as ConditionId[];

/** How the baked outdoor light is tinted under these conditions. */
export function lightMix(c: ConditionDef): { sky: RGB; a: RGB; b: RGB } {
  const k = (c.direct.power / 2.7) * c.direct.bounce, sun = c.direct.color.map((v) => v * k) as RGB, none: RGB = [0, 0, 0];
  return { sky: c.ambient, a: c.sun === 'a' ? sun : none, b: c.sun === 'b' ? sun : none };
}
