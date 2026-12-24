import type { LiftDef } from './types.ts';
import { SUNS } from '../data/conditions.ts';
import { FACE, LevelBuilder, type Opening } from './builder.ts';
import { LIFT } from './industrial.ts';
import { E, N, S, W, gap, p, strip } from './parts.ts';
import type { GroupDef, LevelDef, PlaceDef } from './types.ts';
import type { MaterialId } from '../data/surfaces.ts';

const steel = (at: number, w = 1.4, swing = 1.6, open = false): Opening => ({ at, w, y0: 0, y1: 2.4, frame: 'steelDark', door: { mat: 'steel', swing, open } });
const glass = (at: number, w = 2.4): Opening => ({ at, w, y0: 0.95, y1: 2.2, glass: true, frame: 'steelDark' });

/** Underground Facility: the metro station under Mercer Street, and what Meridian built behind it. */
export function buildUnderground(): LevelDef {
  const U = -7.2, D = U - 0.9, b = new LevelBuilder('u', U - 1), T = 0.3;
  const cold: [number, number, number] = [0.8, 0.94, 1], dim: [number, number, number] = [1, 0.82, 0.55], red: [number, number, number] = [1, 0.16, 0.08];
  const room = (x0: number, x1: number, z0: number, z1: number, h: number, floor: MaterialId, roof: MaterialId = 'concreteDark'): void => {
    b.span(x0, x1, z0, z1, U - 0.3, 0.3, floor, { texels: 3, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz | FACE.ny });
    b.span(x0, x1, z0, z1, U + h, T, roof, { texels: 2, skip: FACE.py });
  };

  // ---- Station concourse, at the foot of the stairs from Mercer Street ----
  room(38, 56, 2, 12.85, 3.2, 'tile'); b.wall(37.85, 1.85, 37.85, 13, U, 3.2, T, 'tile'); b.wall(37.7, 12.85, 48.15, 12.85, U, 3.2, T, 'tile'); b.wall(51.9, 12.85, 56, 12.85, U, 3.2, T, 'tile'); b.wall(56.15, 1.85, 56.15, 13, U, 3.2, T, 'tile'); b.wall(37.7, 2, 56, 2, U, 4.4, T, 'tile', [{ at: 5, w: 4, y0: 0, y1: 2.8 }, { at: 14, w: 4, y0: 0, y1: 2.8 }]);
  b.cap(48.15, 51.9, 12.9, 13.2, U, 3.2);
  for (const x of [40, 42.6, 45.2]) b.box(x, U, 6.8, 0.3, 1.05, 1.5, 'steel'); for (const x of [51.6, 54.2]) b.box(x, U, 6.8, 0.3, 1.05, 1.5, 'steel'); b.prop('bench', 39, 11.8, S, { y: U }); b.prop('bench', 44, 12.2, S, { y: U }); b.loot('suitcase', 46.4, 11, 0.6, { y: U }); b.prop('suitcase', 47, 9.6, 1.9, { y: U }); b.prop('suitcase', 42, 9.4, 2.8, { y: U }); b.prop('papers', 50, 9.6, 0.4, { y: U + 0.01 }); b.prop('papers', 44, 5, 1.7, { y: U + 0.01 }); b.loot('locker', 55.7, 10.6, E, { y: U }); b.prop('counter', 41, 3.2, N, { y: U, size: 3 }); b.loot('register', 41.6, 3.2, N, { y: U + 1.02 }); b.prop('barrier', 49.4, 4.4, 1.3, { y: U }); b.prop('sign', 47, 2.18, S, { y: U + 3, text: 'PLATFORM 1  MERCER STREET' });
  strip(b, 43, 8, U + 3.1, 0, dim, true); strip(b, 50, 8, U + 3.1, 6, dim, true);

  // ---- Platform and track ----
  room(20, 56.3, -9.5, 2, 4.4, 'tile', 'concrete'); b.span(20, 56, -14, -9.5, D - 0.2, 0.2, 'gravel', { texels: 2, skip: FACE.ny | FACE.px | FACE.nx | FACE.pz | FACE.nz }); b.span(20, 56, -14, -9.5, U + 4.4, T, 'concrete', { texels: 2, skip: FACE.py }); b.span(20, 56, -9.7, -9.5, D, 0.9, 'concrete', { texels: 2 });
  b.wall(20, 2, 37.7, 2, U, 4.4, T, 'tile'); b.wall(20, -14, 44, -14, D, 5.3, T, 'concrete', [{ at: 20, w: 1.6, y0: 0.9, y1: 3.2, frame: 'steelDark' }], { texels: 2 }); b.wall(44, -14, 56, -14, D, 5.3, T, 'concrete', [], { texels: 2 }); b.wall(19.85, -14.15, 19.85, 2.15, D, 5.3, T, 'concrete', [], { texels: 2 }); b.wall(56.15, -14.15, 56.15, -9.5, D, 5.3, T, 'concrete', [], { texels: 2 }); b.wall(56.15, -9.5, 56.15, 1.85, U, 4.4, T, 'tile', [{ at: 6.5, w: 2.6, y0: 0, y1: 2.7, frame: 'hazard' }]);
  for (const z of [-12.6, -11.2]) b.box(38, D, z, 36, 0.1, 0.08, 'steel', { texels: 1, flags: 0 });
  for (const x of [27, 35, 43, 51]) b.span(x - 0.35, x + 0.35, -4.4, -3.7, U, 4.4, 'tile', { texels: 2 });
  b.stairs(41.2, -10.9, D, U, 1.3, 0.28, S - Math.PI / 2 * 0 + N, 'concrete'); b.stairs(53.6, -10.9, D, U, 1.3, 0.28, N, 'concrete'); b.stairs(40, -12.5, D, U, 1.6, 0.27, S, 'concrete');
  // A stranded metro car, doors open towards the platform
  const c = U + 0.06; b.span(22.4, 36.6, -12.6, -9.72, c - 0.3, 0.3, 'steelDark'); b.wall(22.4, -9.8, 36.6, -9.8, c, 2.5, 0.1, 'steel', [...[3, 11.2].map((at): Opening => ({ at, w: 1.6, y0: 0, y1: 2.1 })), glass(7.1, 3.6), glass(0.9, 1.2), glass(13.4, 1.2)]); b.wall(22.4, -12.55, 36.6, -12.55, c, 2.5, 0.1, 'steel', [glass(3, 3.4), glass(7.1, 3.4), glass(11.2, 3.4)]); b.wall(22.4, -12.5, 22.4, -9.85, c, 2.5, 0.1, 'steel'); b.wall(36.6, -12.5, 36.6, -9.85, c, 2.5, 0.1, 'steel'); b.span(22.3, 36.7, -12.65, -9.7, c + 2.5, 0.16, 'steel');
  b.prop('bench', 26.6, -12.1, N, { y: c }); b.prop('bench', 32, -12.1, N, { y: c }); b.loot('suitcase', 24, -11.4, 0.4, { y: c }); b.loot('duffel', 35.6, -11, 1.3, { y: c }); b.lamp(p(29.5, -11.2, c + 2.3), cold, 3.4, { radius: 0.3 }); b.prop('strip', 29.5, -11.2, E, { y: c + 2.44, size: 1 });
  b.prop('bench', 31, 1.4, S, { y: U }); b.prop('bench', 47, 1.4, S, { y: U }); b.loot('crate', 21.4, 0.6, 0.2, { y: U, size: 1.1 }); b.prop('crate', 22.8, 0.8, 0.4, { y: U, size: 0.9 }); b.prop('sandbags', 45.6, -6.2, E, { y: U, size: 2.4 }); b.prop('sandbags', 38.6, -1.6, 0.2, { y: U, size: 2.4 }); b.loot('ammoBox', 54.8, 0.9, 0, { y: U }); b.prop('table', 34, -1, 0.1, { y: U, size: 1.8 }); b.prop('floodlight', 53.6, -7.4, 1.2, { y: U }); b.prop('rubble', 21.4, -7, 0, { y: U, size: 2 }); b.prop('papers', 30, -5, 0.2, { y: U + 0.01 }); b.prop('cable', 48, -7.6, 1.5, { y: U + 0.01 }); b.prop('drums', 25, 0.8, 0, { y: U });
  for (const [x, k] of [[25, 0], [33, 5], [41, 0], [49, 9]]) strip(b, x, -6.6, U + 4.3, k, dim, true); b.prop('sign', 40, 1.8, N, { y: U + 2.7, text: 'MERCER STREET' });

  // ---- Checkpoint: here the station ends and Meridian begins ----
  room(56.3, 68, -8, 6, 3.2, 'concreteDark', 'panel'); b.wall(56.3, -8, 68, -8, U, 3.2, T, 'panel'); b.wall(56.3, 6, 68, 6, U, 3.2, T, 'panel'); b.wall(68, -7.85, 68, 5.85, U, 3.2, T, 'panel', [steel(4.85, 1.6, -1.6, true), glass(9.6, 2.6)]);
  b.prop('scanner', 60.6, -3, E, { y: U }); b.wall(60.6, -7.85, 60.6, -3.75, U, 1.1, 0.2, 'panel'); b.wall(60.6, -2.25, 60.6, 5.85, U, 3.2, 0.2, 'panel', [gap(5.4, 1.4), glass(2.2, 2)]); b.prop('desk', 65.6, 1.6, W, { y: U }); b.prop('monitor', 65.6, 1.6, W, { y: U + 0.755 }); b.loot('desk', 65.6, 3.4, W, { y: U }); b.loot('locker', 63, 5.5, S, { y: U }); b.loot('locker', 64.4, 5.5, S, { y: U }); b.prop('table', 58.6, 3.4, E, { y: U, size: 1.8 }); b.prop('sandbags', 64.4, -5.6, E, { y: U, size: 2.2 }); b.loot('crate', 57.4, -7, 0.1, { y: U, size: 1 }); b.alarm(66.4, -7.8, N, U); strip(b, 64, -3, U + 3.1, 9, cold); strip(b, 58.6, 0, U + 3.1, 6, cold); b.prop('sign', 56.4, -3 + 3, E, { y: U + 2.95, text: 'MERIDIAN  AUTHORISED ONLY' });

  // ---- Main corridor, and the cross corridor to the goods lift ----
  room(68, 72.8, -34, 13, 3, 'concreteDark', 'concreteDark'); b.wall(68, 6, 68, 13, U, 3, T, 'panel'); b.wall(68, -38, 68, -8, U, 6, T, 'panel', [{ at: 14, w: 3, y0: 0, y1: 2.8, frame: 'hazard' }], { texels: 3 }); b.wall(68, 13, 72.65, 13, U, 3, T, 'panel'); b.wall(68, -34, 72.65, -34, U, 3, T, 'panel');
  b.wall(72.65, -34, 72.65, 13, U, 3.4, T, 'panel', [steel(8.4, 1.6, 1.6), steel(25.6, 1.4, 1.6, true), { at: 33.5, w: 2.7, y0: 0, y1: 2.7, frame: 'steelDark' }, steel(41, 1.4, 1.6)]);
  for (const [z, k, col] of [[-30, 5, cold], [-21, 0, cold], [-12, 7, cold], [-1, 6, cold], [8.6, 3, red]] as const) strip(b, 70.3, z, U + 2.9, k, [...col]); for (const y of [2.5, 2.75]) b.box(72.2, U + y, -10.5, 0.12, 0.12, 46, 'steel', { flags: 0, texels: 1 });
  b.prop('barrel', 71.8, 11.8, 0, { y: U }); b.loot('crate', 69.2, 11.8, 0.2, { y: U, size: 1 }); b.prop('gurney', 69, -15.6, 0.05, { y: U }); b.prop('crate', 71.8, -25.6, 0.1, { y: U, size: 0.9 }); b.prop('papers', 70.4, 3, 0.4, { y: U + 0.01 }); b.prop('hatch', 70.3, -32.4, 0, { y: U }); b.prop('sign', 72.46, -5.6, W, { y: U + 2.5, text: 'LABORATORIES' }); b.prop('sign', 68.18, -20.4, E, { y: U + 2.95, text: 'RING CHAMBER' }); b.prop('sign', 72.46, -23.6, W, { y: U + 2.5, text: 'RECORDS AND CONTROL' });
  room(72.8, 92, -2, 1, 3, 'concreteDark'); strip(b, 78, -0.5, U + 2.9, 6, cold, true); strip(b, 87, -0.5, U + 2.9, 0, cold, true); b.prop('gurney', 82, 0.4, E, { y: U });

  // ---- Workshop and sick bay ----
  room(72.8, 92, 1, 13, 3.2, 'tile', 'panel'); b.wall(72.8, 1, 92, 1, U, 3.2, 0.2, 'panel', [glass(4.4, 2.6), steel(13.4, 1.4, -1.6)]); b.wall(72.65, 13, 92.15, 13, U, 3.2, T, 'panel'); b.wall(82, 1.1, 82, 12.85, U, 3.2, 0.2, 'panel', [gap(5, 1.5)]);
  b.prop('labBench', 77, 12.4, S, { y: U, size: 4 }); b.prop('labBench', 77.6, 6.6, 0, { y: U, size: 3 }); b.loot('toolChest', 73.4, 11, W, { y: U }); b.loot('cabinet', 81.4, 10.6, E, { y: U }); b.loot('crate', 80.8, 2.4, 0.1, { y: U, size: 1.1 }); b.prop('conveyor', 75, 3.6, E, { y: U, size: 3 });
  for (const z of [4.4, 7.4, 10.4]) b.prop('gurney', 90.6, z, E, { y: U }); b.prop('gurney', 84.4, 11.4, 0.1, { y: U }); b.loot('medBox', 91.7, 5.9, E, { y: U + 1.2 }); b.loot('medBox', 91.7, 8.9, E, { y: U + 1.2 }); b.prop('desk', 84, 2, N, { y: U }); b.loot('locker', 87, 12.6, S, { y: U }); b.loot('cabinet', 89.4, 1.5, N, { y: U }); strip(b, 77, 7, U + 3.1, 7, cold); strip(b, 87, 7, U + 3.1, 8, cold);

  // ---- Laboratories ----
  room(72.8, 92, -15, -2, 3.2, 'tile', 'panel'); b.wall(72.8, -2, 92, -2, U, 3.2, 0.2, 'panel', [glass(4, 2.6), steel(9.6, 1.4, 1.6, true), glass(15, 2.6)]); b.wall(72.8, -15, 92, -15, U, 3.4, 0.2, 'panel', [gap(16, 1.6)]); b.wall(82.6, -14.9, 82.6, -6, U, 3.2, 0.14, 'panel', [glass(4.4, 3)]);
  for (const z of [-5, -8, -11.4]) b.prop('labBench', 77.4, z, 0, { y: U, size: 4 }); b.prop('labBench', 91.4, -8, W, { y: U, size: 4.4 }); b.prop('labBench', 86.6, -9.4, 0.02, { y: U, size: 3 }); b.loot('cabinet', 82.2, -13.4, E, { y: U }); b.loot('desk', 84, -14.4, S, { y: U }); b.prop('monitor', 84, -14.4, S, { y: U + 0.755 }); b.loot('locker', 73.3, -13, W, { y: U }); b.loot('safe', 91.5, -13.4, E, { y: U }); b.loot('fridge', 91.4, -3, E, { y: U }); b.prop('papers', 80, -9.6, 0.3, { y: U + 0.01 }); b.prop('rubble', 88, -5, 0.5, { y: U, size: 1.4 }); strip(b, 77.4, -8, U + 3.1, 8, cold); strip(b, 87.6, -8, U + 3.1, 4, red);

  // ---- Records and control ----
  room(72.8, 92, -34, -15, 3.4, 'concreteDark', 'panel'); b.wall(72.65, -34, 92.15, -34, U, 3.4, T, 'panel'); b.wall(84, -33.85, 84, -21, U, 3.4, 0.14, 'panel', [glass(4, 3), gap(9, 1.4)]);
  for (const z of [-31.6, -28.4, -21.4]) for (const x of [76, 77.2, 78.4, 79.6]) b.prop('serverRack', x, z, z > -30 ? N : S, { y: U }); b.prop('desk', 86.6, -30, W, { y: U }); b.loot('desk', 86.6, -27.6, W, { y: U }); b.prop('monitor', 86.6, -30, W, { y: U + 0.755 }); b.prop('monitor', 86.6, -27.6, W, { y: U + 0.755 }); b.loot('cabinet', 91.4, -31, E, { y: U }); b.loot('cabinet', 91.4, -29.9, E, { y: U }); b.loot('safe', 91.5, -25, E, { y: U }); b.prop('table', 88.6, -22, 0, { y: U, size: 2 }); b.loot('locker', 82.4, -33.5, N, { y: U }); b.prop('cable', 82, -26, 0.3, { y: U + 0.01 }); b.prop('generator', 74.4, -17.6, 0, { y: U }); b.alarm(83.82, -19, 0.001 + E * 0, U); strip(b, 78, -25, U + 3.3, 6, cold, true); strip(b, 88, -27, U + 3.3, 8, cold); strip(b, 78, -18, U + 3.3, 0, cold, true);

  // ---- Ring chamber ----
  const H = 6; room(44, 68, -38, -14.15, H, 'concreteDark', 'concreteDark'); b.wall(44, -38, 68, -38, U, H, T, 'concrete', [], { texels: 2 }); b.wall(44, -14.3, 68, -14.3, U, H, T, 'concrete', [], { texels: 2 });
  b.wall(44, -37.85, 44, -14.45, U, H, T, 'concrete', [{ at: 12, w: 6, y0: 0.95, y1: 2.6, glass: true, frame: 'steelDark' }, steel(19.4, 1.6, -1.6, true)], { texels: 2 });
  b.prop('core', 56, -26, 0, { y: U }); for (const [x, z] of [[49, -33], [63, -33], [49, -19], [63, -19]]) b.span(x - 0.4, x + 0.4, z - 0.4, z + 0.4, U, H, 'concrete', { texels: 2 });
  for (const [x, z, y] of [[52, -31.4, 0.7], [60.6, -30.6, -0.7], [60.4, -21, 0.75]] as const) b.prop('barrier', x, z, y, { y: U }); b.prop('serverRack', 46, -36.9, N, { y: U }); b.prop('serverRack', 47.2, -36.9, N, { y: U }); b.prop('sandbags', 64, -26.6, E, { y: U, size: 2.6 }); b.loot('crate', 66.6, -36.6, 0.1, { y: U, size: 1.2 }); b.loot('crate', 65, -36.8, 0.3, { y: U, size: 1 }); b.loot('toolChest', 58, -15, S, { y: U }); b.prop('forklift', 47.6, -17, 0.6, { y: U }); b.prop('drums', 66.4, -16.4, 0, { y: U }); b.prop('table', 52.4, -35.8, 0.1, { y: U, size: 1.8 }); b.prop('cable', 58, -21, 0.4, { y: U + 0.01 }); b.prop('cable', 53, -22, 2, { y: U + 0.01 });
  b.lamp(p(56, -26, U + 5.6), [0.5, 0.75, 1], 12, { radius: 0.6 }); for (const [x, z] of [[49, -26], [63, -23]]) b.lamp(p(x, z, U + 5), [0.7, 0.86, 1], 9, { radius: 0.5 }); for (const [x, z] of [[49, -26], [63, -23]]) b.prop('strip', x, z, S, { y: U + 5.2, size: 1 }); b.alarm(67.8, -28, E, U);

  // ---- Control room overlooking it ----
  room(34, 44, -34, -14.15, 3.2, 'tile', 'panel'); b.wall(33.85, -34.15, 33.85, -14, U, 3.2, T, 'panel'); b.wall(33.7, -34, 44, -34, U, 3.2, T, 'panel'); b.wall(33.7, -14.3, 39.2, -14.3, U, 3.2, T, 'panel'); b.wall(40.8, -14.3, 44, -14.3, U, 3.2, T, 'panel'); b.span(39.2, 40.8, -14.45, -14.15, U + 2.3, 0.9, 'panel');
  for (const z of [-28, -25.8, -23.6]) { b.prop('desk', 42.6, z, E, { y: U }); b.prop('monitor', 42.6, z, E + 0.1, { y: U + 0.755 }); b.prop('chair', 41.6, z, W, { y: U }); } b.loot('desk', 36, -30, W + Math.PI, { y: U }); b.loot('cabinet', 34.4, -24, W, { y: U }); b.loot('cabinet', 34.4, -22.9, W, { y: U }); b.loot('locker', 37, -33.5, N, { y: U }); b.loot('safe', 40, -33.5, N, { y: U }); b.prop('table', 38, -20, 0.1, { y: U, size: 2 }); b.prop('serverRack', 34.6, -17.4, W, { y: U }); strip(b, 39, -26, U + 3.1, 6, cold); strip(b, 39, -18, U + 3.1, 0, cold);

  // ---- Goods lift lobby ----
  const q = 2.05; room(92, 106, -6, 13, 3.6, 'concreteDark'); b.span(LIFT.x - q, LIFT.x + q, LIFT.z - q, LIFT.z + q, U - 0.1, 0.1, 'steelDark'); b.wall(92, -6, 92, 13, U, 3.6, 0.2, 'concrete', [{ at: 5.5, w: 2.8, y0: 0, y1: 2.8, frame: 'hazard' }], { texels: 2 }); b.wall(92, -15, 92, -6, U, 3.6, 0.2, 'concrete'); b.wall(92, -34, 92, -15, U, 3.6, 0.2, 'concrete'); b.wall(92, -6, 106.15, -6, U, 3.6, T, 'concrete', [], { texels: 2 }); b.wall(91.85, 13, 106.15, 13, U, 3.6, T, 'concrete', [], { texels: 2 }); b.wall(106.15, -6, 106.15, 13, U, 3.6, T, 'concrete', [], { texels: 2 });
  b.span(LIFT.x - q - 0.3, LIFT.x + q + 0.3, LIFT.z - q - 0.3, LIFT.z - q, U, 3.6, 'steel'); for (const s of [-1, 1]) b.span(LIFT.x + s * (q + 0.15) - 0.15, LIFT.x + s * (q + 0.15) + 0.15, LIFT.z - q, LIFT.z + q, U, 3.6, 'steel'); b.span(LIFT.x - q, LIFT.x + q, LIFT.z + q, LIFT.z + q + 0.2, U + 2.9, 0.7, 'hazard');
  b.loot('crate', 104.4, 11.4, 0.1, { y: U, size: 1.3 }); b.loot('crate', 102.8, 11.7, 0.3, { y: U, size: 1 }); b.prop('drums', 94, 11.6, 0, { y: U }); b.prop('forklift', 104, -3, 0.8, { y: U }); b.prop('sandbags', 95.4, 8, 0.1, { y: U, size: 2.4 }); b.loot('locker', 105.6, 4, E, { y: U }); b.prop('table', 95, -5, 0, { y: U, size: 1.8 }); b.prop('barrier', 101, 8.6, 1.4, { y: U }); strip(b, 94.4, 1, U + 3.5, 7, cold); strip(b, 100, 9, U + 3.5, 8, cold, true); strip(b, 103.6, 0, U + 3.5, 0, cold);
  // The ceiling slab is open above the shaft.
  const slab = b.boxes.findIndex((x) => x.y > U + 3.5 && Math.abs(x.x - 99) < 0.01 && x.hz > 9); b.boxes.splice(slab, 1);
  for (const [x0, x1, z0, z1] of [[92, LIFT.x - q, -6, 13], [LIFT.x + q, 106, -6, 13], [LIFT.x - q, LIFT.x + q, -6, LIFT.z - q], [LIFT.x - q, LIFT.x + q, LIFT.z + q, 13]]) b.span(x0, x1, z0, z1, U + 3.6, T, 'concreteDark', { texels: 2, skip: FACE.py }); b.cap(LIFT.x - q, LIFT.x + q, LIFT.z - q, LIFT.z + q, U + 3.7, 0.3);

  b.doc('under-brief', 58.5, U + 0.785, 3, 0.4); b.doc('under-log', 42.5, U + 0.755, -25.2, 0.2); b.doc('under-memo', 88.9, U + 0.785, -22, 0.3); b.doc('under-medic', 84.4, U + 0.755, 2, 0.1); b.doc('under-core', 52.7, U + 0.785, -35.8, 0.4);

  const groups: GroupDef[] = [
    { squad: 'platform', members: [{ tier: 'soldier' }, { tier: 'soldier' }], routes: [[p(50, -6, U), p(39, -7.4, U), p(29.4, -7, U)], [p(52, -1.6, U), p(41, 0.4, U), p(43, 5, U)]] },
    { squad: 'checkpoint', members: [{ tier: 'heavy' }, { tier: 'soldier' }], routes: [[p(66, -3, U), p(63, 0.4, U), p(62.4, -4, U)], [p(58.4, -3, U), p(58.4, 1, U), p(53.6, -3, U)]] },
    { squad: 'corridor', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(70.3, -28, U), p(70.3, -10, U), p(70.3, 7, U)], [p(74.6, -0.5, U), p(90, -0.8, U), p(86, -4, U)]] },
    { squad: 'laboratories', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(75, -6.6, U), p(80.6, -12.6, U), p(84.6, -4, U)], [p(80, 5, U), p(86.6, 5, U), p(75.6, 9, U)]] },
    { squad: 'records', members: [{ tier: 'soldier' }, { tier: 'heavy' }], routes: [[p(82, -26, U), p(78, -25, U), p(76, -19.4, U)], [p(88, -24, U), p(88.6, -31, U), p(87, -18, U)]] },
    { squad: 'ring chamber', members: [{ tier: 'heavy' }, { tier: 'soldier' }, { tier: 'soldier' }], routes: [[p(64.6, -23.4, U), p(56, -18, U), p(48, -23.6, U)], [p(51, -34, U), p(61, -34.4, U), p(65.6, -29.6, U)], [p(40, -21.8, U), p(39.4, -31, U), p(37, -26, U)]] },
    { squad: 'lift lobby', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(94, 2, U), p(97, 10, U), p(103, 6.6, U)], [p(100, -3.6, U), p(94, -2.8, U)]] },
  ].map((x) => ({ ...x, faction: 'meridian' }) as GroupDef);
  const places: PlaceDef[] = [
    { id: 'metro', name: 'Mercer Street station', at: 'the Mercer Street metro station', centre: p(40, -3, U), items: [p(34.3, -1, U + 0.79), p(40.4, 3.2, U + 1.03), p(32.6, -10.9, U + 0.08)], signals: [{ pos: p(20.8, -3.4, U), yaw: W }], officer: [[p(50, -6, U), p(37, -7, U)], [p(43, 5, U), p(41, 0.4, U)]] },
    { id: 'labs', name: 'Laboratories', at: 'the laboratories', centre: p(82, -6, U), items: [p(77.4, -5.2, U + 0.95), p(86.4, -9.5, U + 0.95), p(77.9, 6.6, U + 0.95), p(84.4, -14.3, U + 0.76)], signals: [{ pos: p(74, -3.2, U), yaw: S }], officer: [[p(80.6, -12.6, U), p(84.6, -4, U)], [p(80, 5, U), p(86.6, 5, U)]] },
    { id: 'archive', name: 'Records and control', at: 'the records room', centre: p(82, -26, U), items: [p(88.2, -22, U + 0.79), p(86.6, -29.4, U + 0.76), p(82, -30, U + 0.01), p(74.6, -24, U + 0.01)], signals: [{ pos: p(90.8, -16.4, U), yaw: E }], officer: [[p(88, -24, U), p(88.6, -31, U)], [p(82, -26, U), p(76, -19.4, U)]] },
    { id: 'chamber', name: 'Ring chamber', at: 'the ring chamber', centre: p(56, -26, U), items: [p(52, -35.8, U + 0.79), p(38.4, -20, U + 0.79), p(42.6, -28.4, U + 0.76), p(60, -36, U + 0.01)], signals: [{ pos: p(45.2, -31, U), yaw: W }], officer: [[p(64.6, -23.4, U), p(56, -18, U)], [p(39.4, -31, U), p(40, -21.8, U)]] },
  ];
  const lifts: LiftDef[] = [{ id: 'goods', x: LIFT.x, z: LIFT.z, hx: LIFT.half, hz: LIFT.half, low: LIFT.low, high: LIFT.high, buttons: [{ pos: p(LIFT.x + 2.2, LIFT.z + 2.1, 1.3), on: 'high' }, { pos: p(LIFT.x + 2.2, LIFT.z + 2.1, U + 1.3), on: 'low' }, { pos: p(LIFT.x - 1.8, LIFT.z - 0.4, 1.25), on: 'ride' }] }];
  return {
    id: 'underground', name: 'Underground Facility', zone: 'underground', bounds: { minX: 20, maxX: 106, minZ: -38, maxZ: 22 }, floor: U, probeLayers: 5,
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, containers: b.containers, caps: b.caps, docs: b.docs, alarms: b.alarms, weapons: [], stations: [], groups, places, lifts,
    spawn: { pos: p(24, -4, U), yaw: W },
    entries: [{ id: 'tracks', name: 'Metro tunnel', text: 'Along the dead track from the west. Dark, and only one way forward.', pos: p(23, -4, U), yaw: W }],
    extractions: [
      { id: 'tunnel', name: 'Metro tunnel', text: 'The track bed at the west end of the platform.', pos: p(21.6, -12, D), radius: 2.4 },
      { id: 'duct', name: 'Cable duct', text: 'The hatch at the north end of the main corridor.', pos: p(70.3, -31.6, U), radius: 2.4 },
      { id: 'shaft', name: 'Ventilation shaft', text: 'The south end of the main corridor. The fan has to be stopped first.', pos: p(70.3, 10.6, U), radius: 2.4, needs: { kind: 'power', at: p(75.3, -17.6, U + 0.9), label: 'Switch the ventilation over', text: 'Switch the ventilation over at the generator in the records room' } },
    ],
    reinforcements: [p(22, -2.6, U), p(70.3, 11, U), p(70.3, -31, U), p(104.6, 9, U)].map((pos, i) => ({ id: `deep${i}`, pos })),
    sun: { dir: SUNS.a, color: [1, 0.8, 0.62], power: 0 }, sun2: SUNS.b,
    sky: { zenith: [0, 0, 0], horizon: [0, 0, 0], ground: [0, 0, 0], power: 0 },
    fog: { color: [0.014, 0.016, 0.02], density: 0.012 },
  };
}
