import type { V3 } from '../core/math.ts';
import type { Rng } from '../core/rng.ts';
import type { MaterialId } from '../data/surfaces.ts';
import type { LevelBuilder, Opening } from './builder.ts';

/** Shorthand shared by the zone files. */
export const p = (x: number, z: number, y = 0): V3 => ({ x, y, z });
export const win = (at: number, y0 = 1, y1 = 2.5, w = 1.5, glass = true): Opening => ({ at, w, y0, y1, glass, frame: 'steelDark' });
export const gap = (at: number, w = 1.2, y1 = 2.3): Opening => ({ at, w, y0: 0, y1, frame: 'wood' });
export const door = (at: number, mat: 'wood' | 'steel' = 'wood', swing = 1.65, open = false): Opening => ({ at, w: 1.2, y0: 0, y1: 2.3, frame: mat === 'wood' ? 'wood' : 'steelDark', door: { mat, swing, open } });
/** Named for the wall a thing stands against: `N` stands on the north side and faces south. */
export const N = Math.PI, S = 0, E = Math.PI / 2, W = -Math.PI / 2;

/** A building nobody can enter: a solid block with boarded windows and shuttered doors. */
export function sealed(b: LevelBuilder, r: Rng, x0: number, x1: number, z0: number, z1: number, y: number, h: number, mat: MaterialId, sides = 'nsew'): void {
  b.span(x0, x1, z0, z1, y, h, mat, { texels: 2 });
  b.span(x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, y + h, 0.25, 'roof', { texels: 1 });
  for (const s of sides) {
    const along = s === 'n' || s === 's', a0 = along ? x0 : z0, a1 = along ? x1 : z1, n = Math.floor((a1 - a0) / 3.2), step = (a1 - a0) / n, at = s === 'n' ? z0 : s === 's' ? z1 : s === 'w' ? x0 : x1;
    for (let f = 0; f * 3.2 + 2.6 < h; f++) for (let i = 0; i < n; i++) {
      const c = a0 + (i + 0.5) * step, boards = r.chance(0.35), wy = y + f * 3.2 + 1;
      const put = (w: number, hh: number, yy: number, t: number, m: MaterialId): void => (along ? b.box(c, yy, at, w, hh, t, m, { flags: 0, texels: 2 }) : b.box(at, yy, c, t, hh, w, m, { flags: 0, texels: 2 }));
      put(1.5, 1.5, wy, 0.1, 'steelDark');
      if (boards) { put(1.7, 0.24, wy + 0.2, 0.16, 'wood'); put(1.7, 0.24, wy + 0.65, 0.16, 'wood'); put(1.7, 0.24, wy + 1.1, 0.16, 'wood'); } else put(1.7, 0.1, wy - 0.08, 0.26, 'concrete');
    }
  }
}

/** Street lamp with its light, when it still works. */
export function streetLamp(b: LevelBuilder, x: number, z: number, yaw: number, on = true, y = 0): void {
  b.prop('lamp', x, z, yaw, { y, size: on ? 1 : 0 });
  if (on) b.lamp({ x: x - Math.sin(yaw) * 1.1, y: 4.7, z: z - Math.cos(yaw) * 1.1 }, [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 });
}
/** Ceiling strip light. `turn` lays it east to west. */
export function strip(b: LevelBuilder, x: number, z: number, y: number, power: number, color: [number, number, number] = [0.84, 0.95, 0.9], turn = false): void {
  b.prop('strip', x, z, turn ? E : S, { y, size: power > 0 ? 1 : 0 });
  if (power > 0) b.lamp(p(x, z, y - 0.15), color, power, { radius: 0.45 });
}
