import { Rng } from '../core/rng.ts';
import { norm } from '../core/math.ts';
import { SUNS } from '../data/conditions.ts';
import { FACE, LevelBuilder, type Opening } from './builder.ts';
import { E, N, S, W, door, gap, p, sealed, streetLamp, strip, win } from './parts.ts';
import type { GroupDef, LevelDef, PlaceDef } from './types.ts';

/** Goods lift between the lift house and the facility below. Shared with the Underground file. */
export const LIFT = { x: 98, z: 2, half: 1.9, low: -7.14, high: 0.06 };
const gate = (at: number, w = 4, h = 4): Opening => ({ at, w, y0: 0, y1: h, frame: 'steelDark' });

/** Industrial Zone: Meridian's works east of Downtown. Warehouse and press hall in the north, tanks and docks in the south. */
export function buildIndustrial(): LevelDef {
  const b = new LevelBuilder('i'), r = new Rng(522), X0 = 56, X1 = 156, cold: [number, number, number] = [0.84, 0.95, 1];

  // ---- Ground, with a hole for the lift shaft ----
  const g = { texels: 2, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz | FACE.ny }, h0 = LIFT.x - 2.05, h1 = LIFT.x + 2.05, k0 = LIFT.z - 2.05, k1 = LIFT.z + 2.05;
  for (const [x0, x1, z0, z1] of [[X0, h0, -49, 49], [h1, X1 + 1, -49, 49], [h0, h1, -49, k0], [h0, h1, k1, 49]]) b.span(x0, x1, z0, z1, -1, 1, 'asphalt', g);
  b.wall(X1, -48, X1, 48, 0, 4.4, 0.4, 'concrete', [], { texels: 1.5 }); b.wall(X0, -48.2, X1, -48.2, 0, 4.4, 0.4, 'concrete', [], { texels: 1.5 }); b.wall(X0, 48.2, X1, 48.2, 0, 4.4, 0.4, 'concrete', [], { texels: 1.5 });
  for (const [x0, x1, z0, z1] of [[60, 92, -46, -14.6], [102, 148, -46, -12.6]]) b.span(x0, x1, z0, z1, 0, 0.06, 'concreteDark', { texels: 2, skip: FACE.ny });
  const F = 0.06;

  // ---- Northgate warehouse ----
  const A = { x0: 62, x1: 90, z0: -44, z1: -16 }, ah = 7;
  b.wall(A.x0, A.z1, A.x1, A.z1, F, ah, 0.3, 'corrugated', [gate(7), gate(20)], { texels: 2 }); b.wall(A.x0, A.z0, A.x1, A.z0, F, ah, 0.3, 'corrugated', [door(22, 'steel', 1.6)], { texels: 2 }); b.wall(A.x0, A.z0 + 0.15, A.x0, A.z1 - 0.15, F, ah, 0.3, 'corrugated', [door(23, 'steel', 1.6), { at: 10, w: 6, y0: 4.6, y1: 5.8 }], { texels: 2 }); b.wall(A.x1, A.z0 + 0.15, A.x1, A.z1 - 0.15, F, ah, 0.3, 'corrugated', [gate(12, 3, 3), { at: 21, w: 6, y0: 4.6, y1: 5.8 }], { texels: 2 });
  b.span(A.x0 - 0.3, A.x1 + 0.3, A.z0 - 0.3, A.z1 + 0.3, F + ah, 0.3, 'corrugated', { texels: 1.5 }); for (const x of [70, 82]) b.box(x, F + ah - 0.5, -30, 0.3, 0.5, 27.6, 'steelDark', { flags: 0 });
  // Office on a mezzanine in the north-west corner
  const m = F + 3.2; b.span(62.15, 71, -43.85, -34, m - 0.25, 0.25, 'steel', { texels: 3 }); b.wall(71, -43.85, 71, -34, m, 2.7, 0.14, 'panel', [win(3, 0.9, 2.1, 2.2), gap(8.4, 1.2, 2.2)]); b.wall(62.15, -34, 71, -34, m, 2.7, 0.14, 'panel', [win(3, 0.9, 2.1, 2.2), win(6.4, 0.9, 2.1, 1.6)]); b.span(62.15, 71.2, -43.85, -33.8, m + 2.7, 0.14, 'panel'); b.span(71, 73.2, -37, -34, m - 0.25, 0.25, 'steel'); b.wall(71, -37, 73.2, -37, m, 1, 0.06, 'steelDark', [], { flags: 5 }); b.wall(73.2, -37, 73.2, -34, m, 1, 0.06, 'steelDark', [], { flags: 5 }); b.stairs(72.1, -28.9, F, m, 1.8, 0.283, S, 'steel');
  for (const [x, z] of [[62.6, -34.2], [70.8, -34.2]]) b.box(x, F, z, 0.24, 3, 0.24, 'steelDark');
  b.loot('desk', 65, -38, 0.1, { y: m }); b.prop('monitor', 65, -38, 0.2, { y: m + 0.755 }); b.prop('chair', 65, -36.9, 2.8, { y: m }); b.loot('safe', 62.6, -43.3, W, { y: m }); b.loot('cabinet', 66, -43.5, N, { y: m }); b.loot('cabinet', 67, -43.5, N, { y: m }); b.prop('table', 69.4, -40.6, E, { y: m, size: 1.8 }); strip(b, 66.6, -39, m + 2.6, 7, cold);
  for (const z of [-41, -37.6, -30.4, -27]) for (const x of [76, 80.4, 84.8]) if (!(x === 80.4 && z === -30.4)) b.prop('shelf', x, z, 0, { y: F });
  for (const [x, z] of [[66, -30.6], [66, -27.4]]) b.prop('shelf', x, z, 0, { y: F });
  b.loot('crate', 88.4, -42.4, 0.1, { y: F, size: 1.3 }); b.loot('crate', 88.2, -40.8, 0.2, { y: F, size: 1 }); b.loot('crate', 80.6, -30.6, 0.3, { y: F, size: 1.2 }); b.loot('crate', 64, -21, 0.1, { y: F, size: 1.2 }); b.prop('crate', 64.1, -22.4, 0.2, { y: F, size: 1 }); b.loot('ammoBox', 74.4, -43.2, 0, { y: F }); b.loot('locker', 62.7, -24.6, W, { y: F }); b.prop('forklift', 74, -21, 2.3, { y: F }); b.prop('pallet', 79, -21, 0.1, { y: F }); b.prop('crate', 79, -21, 0.1, { y: F + 0.14, size: 0.9 }); b.prop('table', 87.6, -20, E, { y: F, size: 1.8 }); b.loot('toolChest', 89.4, -24.4, E, { y: F });
  for (const [x, z, k] of [[69, -20, 14], [82, -20, 14], [78, -34, 14], [86.6, -35, 0], [67, -29, 7]]) strip(b, x, z, F + ah - 0.55, k, cold, true);
  b.prop('sign', 75.5, -15.8, S, { y: 5.2, text: 'NORTHGATE WAREHOUSE' });

  // ---- Press hall ----
  const B = { x0: 104, x1: 146, z0: -44, z1: -14 }, bh = 8, c = F + 3.6;
  b.wall(B.x0, B.z1, B.x1, B.z1, F, bh, 0.3, 'brick', [gate(8), door(21, 'steel', -1.6), gate(33), ...[14, 27, 38.5].map((at): Opening => ({ at, w: 3, y0: 4.8, y1: 6.6, frame: 'steelDark' }))], { texels: 2 }); b.wall(B.x0, B.z0, B.x1, B.z0, F, bh, 0.3, 'brick', [door(38, 'steel', 1.6)], { texels: 2 }); b.wall(B.x0, B.z0 + 0.15, B.x0, B.z1 - 0.15, F, bh, 0.3, 'brick', [gate(20, 3, 3), { at: 9, w: 4, y0: 4.8, y1: 6.6, frame: 'steelDark' }], { texels: 2 }); b.wall(B.x1, B.z0 + 0.15, B.x1, B.z1 - 0.15, F, bh, 0.3, 'brick', [door(18, 'steel', 1.6)], { texels: 2 });
  b.span(B.x0 - 0.3, B.x1 + 0.3, B.z0 - 0.3, B.z1 + 0.3, F + bh, 0.3, 'corrugated', { texels: 1.5 }); for (const x of [112, 122, 132, 140]) { b.box(x, F + bh - 0.6, -29, 0.36, 0.6, 29.6, 'steelDark', { flags: 0 }); b.box(x, F, -28, 0.4, bh - 0.6, 0.4, 'steelDark', { texels: 2 }); }
  // Catwalk along the north side with the control cabin on it
  b.span(106, 145.85, -43.85, -41, c - 0.2, 0.2, 'steel', { texels: 2 }); b.span(121, 131, -41, -37, c - 0.2, 0.2, 'steel', { texels: 2 });
  b.wall(106, -41, 121, -41, c, 1, 0.06, 'steelDark', [], { flags: 5 }); b.wall(131, -41, 143.4, -41, c, 1, 0.06, 'steelDark', [], { flags: 5 }); b.wall(106, -43.85, 106, -41, c, 1, 0.06, 'steelDark', [{ at: 1.4, w: 2, y0: 0, y1: 1 }], { flags: 5 });
  b.wall(121, -37, 131, -37, c, 2.7, 0.14, 'panel', [win(2.6, 0.9, 2.1, 2.6), win(7, 0.9, 2.1, 2.6)]); b.wall(121, -40.9, 121, -37.07, c, 2.7, 0.14, 'panel'); b.wall(131, -40.9, 131, -37.07, c, 2.7, 0.14, 'panel'); b.wall(121, -41, 131, -41, c, 2.7, 0.14, 'panel', [gap(3, 1.3, 2.2), win(7.4, 0.9, 2.1, 2)]); b.span(120.8, 131.2, -41.2, -36.8, c + 2.7, 0.14, 'panel');
  b.stairs(144.6, -35.2, F, c, 1.9, 0.29, S, 'steel'); b.span(143.65, 145.85, -41, -40.9, c - 0.2, 0.2, 'steel'); b.span(104.15, 106, -43.85, -41, c - 0.2, 0.2, 'steel'); b.stairs(105.1, -35.2, F, c, 1.8, 0.29, S, 'steel');
  for (const x of [109, 115, 136, 141.6]) b.box(x, F, -41.2, 0.2, 3.4, 0.2, 'steelDark');
  b.loot('desk', 124, -37.7, S, { y: c }); b.prop('monitor', 124, -37.7, 0.1, { y: c + 0.755 }); b.prop('desk', 127.4, -37.7, S, { y: c }); b.prop('monitor', 127.2, -37.7, -0.1, { y: c + 0.755 }); b.loot('locker', 130.5, -39.2, E, { y: c }); b.loot('cabinet', 121.6, -39, W, { y: c }); strip(b, 126, -39, c + 2.6, 7, cold);
  for (const [x, z, y] of [[110, -34, 0], [117, -34, 0], [127, -32, N], [136.6, -32, N], [110, -23, 0], [118, -21, 0]] as const) b.prop('press', x, z, y, { y: F });
  b.prop('conveyor', 114, -28.4, E, { y: F, size: 9 }); b.prop('conveyor', 127, -27, E, { y: F, size: 8 }); b.prop('conveyor', 136, -22, S, { y: F, size: 7 }); b.prop('tank', 141.6, -20, 0, { y: F, size: 3 }); b.prop('drums', 131, -17, 0.1, { y: F }); b.prop('drums', 129.4, -17.4, 0.3, { y: F }); b.prop('forklift', 124, -19.6, 0.4, { y: F });
  b.loot('toolChest', 104.7, -29, W, { y: F }); b.loot('toolChest', 122, -31.6, 0, { y: F }); b.loot('crate', 143.6, -30, 0.2, { y: F, size: 1.2 }); b.loot('crate', 131, -24.4, 0.1, { y: F, size: 1.1 }); b.loot('locker', 114.6, -14.6, S, { y: F }); b.loot('locker', 116, -14.6, S, { y: F }); b.prop('table', 121.6, -24.2, 0, { y: F, size: 1.8 }); b.prop('table', 106, -17.4, E, { y: F, size: 1.8 }); b.loot('duffel', 143, -39.6, 0.4, { y: F }); b.prop('rubble', 133, -36, 0, { y: F, size: 1.6 });
  for (const [x, z, k] of [[113, -20, 14], [113, -31, 0], [127, -21.6, 14], [138, -28, 14], [126, -33.4, 7]]) strip(b, x, z, F + bh - 0.65, k, [0.95, 0.96, 0.88], true);
  b.prop('sign', 125, -13.82, S, { y: 4.4, text: 'PRESS HALL' });

  // ---- Goods lift house ----
  const D = { x0: 89, x1: 107, z0: -6, z1: 10 }, dh = 5;
  b.wall(D.x0, D.z0, D.x1, D.z0, 0, dh, 0.3, 'concrete', [{ at: 4, w: 2, y0: 2.6, y1: 3.8 }, { at: 14, w: 2, y0: 2.6, y1: 3.8 }], { texels: 2 }); b.wall(D.x0, D.z1, D.x1, D.z1, 0, dh, 0.3, 'concrete', [door(3, 'steel', -1.6)], { texels: 2 }); b.wall(D.x0, D.z0 + 0.15, D.x0, D.z1 - 0.15, 0, dh, 0.3, 'concrete', [gate(6, 3.6, 3.4)], { texels: 2 }); b.wall(D.x1, D.z0 + 0.15, D.x1, D.z1 - 0.15, 0, dh, 0.3, 'concrete', [gate(9, 3.6, 3.4)], { texels: 2 });
  b.span(D.x0 - 0.2, D.x1 + 0.2, D.z0 - 0.2, D.z1 + 0.2, dh, 0.35, 'roof', { texels: 2 });
  // The shaft: open towards the south, where the platform is boarded.
  const sx = 2.05; b.wall(LIFT.x - sx - 0.15, LIFT.z - sx - 0.15, LIFT.x + sx + 0.15, LIFT.z - sx - 0.15, 0, dh, 0.3, 'steel'); for (const s of [-1, 1]) b.span(LIFT.x + s * (sx + 0.15) - 0.15, LIFT.x + s * (sx + 0.15) + 0.15, LIFT.z - sx, LIFT.z + sx, 0, dh, 'steel'); b.span(LIFT.x - sx, LIFT.x + sx, LIFT.z + sx, LIFT.z + sx + 0.2, 3, dh - 3, 'hazard');
  for (const [x0, x1, z0, z1] of [[h0 - 0.25, h0, k0, k1], [h1, h1 + 0.25, k0, k1], [h0 - 0.25, h1 + 0.25, k0 - 0.25, k0], [h0 - 0.25, h1 + 0.25, k1, k1 + 0.25]]) b.span(x0, x1, z0, z1, -4, 4, 'concrete', { texels: 2 });
  b.cap(h0, h1, k0, k1, -4.4, 0.3); b.lamp(p(LIFT.x, LIFT.z - 1.4, 4.4), [1, 0.9, 0.7], 8, { radius: 0.3 }); b.prop('strip', LIFT.x, LIFT.z - 1.8, E, { y: 4.6, size: 1 });
  b.prop('desk', 92, 8.2, S); b.prop('chair', 92, 7.2, 0.2); b.loot('cabinet', 90, 8, W); b.loot('locker', 106.4, -3, E); b.loot('crate', 104.6, 8.6, 0.1, { size: 1.2 }); b.prop('crate', 103.2, 8.8, 0.3, { size: 0.9 }); b.loot('crate', 90.6, -4.8, 0.2, { size: 1.1 }); b.prop('drums', 105.6, 5.8, 0); b.prop('table', 103.6, -4.6, 0, { size: 1.8 }); strip(b, 92.4, 2, 4.85, 9, cold); strip(b, 104, 2, 4.85, 9, cold); b.prop('sign', 88.82, 0, W, { y: 4.1, text: 'GOODS LIFT  9 TONNES' });

  // ---- Tank farm ----
  for (const [x, z, s] of [[67, 20, 6], [67, 30, 6], [77, 20, 6], [77, 30, 6]]) b.prop('tank', x, z, x + z, { size: s });
  for (const [x1, z1, x2, z2, at] of [[61, 14.6, 83, 14.6, 5], [83, 14.6, 83, 35.4, 10.4], [83, 35.4, 61, 35.4, 11], [61, 35.4, 61, 14.6, 10.4]]) b.wall(x1, z1, x2, z2, 0, 0.9, 0.3, 'concrete', [{ at, w: 2, y0: 0, y1: 0.9 }], { texels: 2 });
  for (const z of [20, 30]) b.box(72, 3.4, z, 5, 0.3, 0.3, 'steel', { flags: 0 }); b.box(72, 3.4, 25, 0.3, 0.3, 10, 'steel', { flags: 0 });
  b.wall(63, 39, 75, 39, 0, 3.2, 0.26, 'brick', [win(2.4, 1, 2.1), door(6, 'steel', 1.6), win(9.4, 1, 2.1)]); b.wall(63, 46, 75, 46, 0, 3.2, 0.26, 'brick'); b.wall(63, 39.13, 63, 45.87, 0, 3.2, 0.26, 'brick'); b.wall(75, 39.13, 75, 45.87, 0, 3.2, 0.26, 'brick', [door(3.6, 'steel', 1.6)]); b.span(62.7, 75.3, 38.7, 46.3, 3.2, 0.26, 'roof'); b.span(63.1, 74.9, 39.1, 45.9, 0, 0.04, 'tile');
  b.prop('generator', 65, 44, E); b.prop('press', 72, 44.4, N); b.loot('toolChest', 68.6, 45.4, S); b.loot('locker', 63.5, 41.6, W); b.prop('table', 70, 41.4, 0.1, { size: 1.8 }); b.prop('desk', 66, 40, N); strip(b, 69, 42.4, 3.05, 8, cold); b.prop('sign', 69, 38.84, N, { y: 2.85, text: 'PUMP HOUSE' });
  b.loot('crate', 86, 18.4, 0.3, { size: 1.1 }); b.prop('drums', 72, 16.4, 0); b.prop('drums', 80.8, 25, 0.2); b.loot('duffel', 72.2, 25, 0.4); b.prop('pipe', 62, 15.6); b.lootCar(86.4, 31, 0.1); b.prop('van', 86.6, 39, 0.1);

  // ---- Loading docks: a shed on a raised platform ----
  const K = { x0: 114, x1: 148, z0: 28, z1: 42 }, q = 1.05;
  b.span(K.x0, K.x1, K.z0 - 4, K.z1, 0, q, 'concrete', { texels: 2 }); b.wall(K.x0, K.z0, K.x1, K.z0, q, 4.6, 0.3, 'corrugated', [gate(6, 3.4, 3), gate(17, 3.4, 3), gate(28, 3.4, 3)], { texels: 2 }); b.wall(K.x0, K.z1, K.x1, K.z1, q, 4.6, 0.3, 'corrugated', [], { texels: 2 }); b.wall(K.x0, K.z0 + 0.15, K.x0, K.z1 - 0.15, q, 4.6, 0.3, 'corrugated', [door(7, 'steel', 1.6)], { texels: 2 }); b.wall(K.x1, K.z0 + 0.15, K.x1, K.z1 - 0.15, q, 4.6, 0.3, 'corrugated', [door(7, 'steel', -1.6)], { texels: 2 }); b.span(K.x0 - 0.3, K.x1 + 0.3, K.z0 - 4.4, K.z1 + 0.3, q + 4.6, 0.3, 'corrugated', { texels: 1.5 });
  b.stairs(112.6, 34, 0, q, 1.6, 0.3, W, 'concrete'); b.stairs(114 - 1.8, 26, 0, q, 2, 0.3, W, 'concrete'); b.stairs(149.8, 35, 0, q, 1.6, 0.3, E, 'concrete'); b.stairs(131, 22.2, 0, q, 2.4, 0.3, N, 'concrete'); b.span(112.2 + 1.79, 114, 25, 27, 0, q, 'concrete'); b.span(148, 148.02, 34, 36, 0, q, 'concrete');
  b.prop('truck', 120, 19.2, 0.02); b.prop('truck', 142, 19.4, -0.03); b.prop('truck', 135.6, 10.6, 1.4);
  for (const x of [125.4, 136.6]) b.wall(x, 28.15, x, 41.85, q, 4.6, 0.14, 'panel', [gap(9.5, 2, 2.6)]);
  for (const [x, z] of [[118, 38], [122, 38], [129, 37], [133, 37]]) b.prop('shelf', x, z, 0, { y: q }); b.loot('crate', 116.4, 31, 0.1, { y: q, size: 1.3 }); b.loot('crate', 128, 31.4, 0.2, { y: q, size: 1.2 }); b.loot('crate', 134.6, 30.4, 0.3, { y: q, size: 1 }); b.loot('desk', 140, 41.2, S, { y: q }); b.prop('monitor', 140, 41.2, 0.1, { y: q + 0.755 }); b.loot('cabinet', 142, 41.5, S, { y: q }); b.loot('safe', 147.4, 40.6, E, { y: q }); b.loot('locker', 137.2, 38, W, { y: q }); b.prop('table', 143, 33, 0.1, { y: q, size: 2 }); b.prop('table', 122.6, 31.6, E, { y: q, size: 1.8 }); b.loot('medBox', 147.7, 31.6, E, { y: q + 1.1 }); b.prop('pallet', 119.6, 32, 0.4, { y: q }); b.prop('forklift', 131.6, 33, 0.9, { y: q });
  for (const [x, z, k] of [[120, 34, 11], [131, 34, 0], [142, 35.6, 11], [120, 26, 6], [142, 26, 0]]) strip(b, x, z, q + 4.45, k, cold, true); b.prop('sign', 131, 27.82, N, { y: 4.7, text: 'LOADING DOCKS' });

  // ---- Container yard and roads ----
  for (const [x, z, y, l, mat, up] of [[62.5, -8.8, 0.02, 12, 'containerRed', 1], [73, 8.4, 0, 12, 'containerBlue', 1], [80, -7.6, 1.55, 6, 'containerOchre', 0], [116, -6.8, 0, 12, 'containerBlue', 1], [131, -6.4, 0.03, 12, 'containerRed', 0], [116.6, 3.6, 0, 12, 'containerOchre', 0], [131.4, 3.4, -0.02, 6, 'containerBlue', 1], [143, -4.4, 1.57, 12, 'containerOchre', 0], [148, 8, 1.5, 6, 'containerRed', 0], [110.6, 14, 1.57, 6, 'containerRed', 0], [97.6, 24, 0.04, 12, 'containerBlue', 1], [97.8, 33, 0, 12, 'containerRed', 0], [106, 40, 1.57, 6, 'containerOchre', 0]] as const) { b.container(x, z, y, l, mat); if (up) b.container(x + 0.3, z + 0.1, y + 0.03, l, r.pick(['containerOchre', 'containerBlue', 'containerRed'] as const), 2.6); }
  b.openContainer(124.4, 8.6, 0.04, 'containerBlue'); b.openContainer(92, 16.6, 1.5, 'containerOchre');
  b.prop('truck', 69.4, 1.4, 1.75); b.prop('barrier', 61, -2.2, 0.1); b.prop('barrier', 61.2, 2.6, 0); b.prop('sandbags', 78.4, 2.2, E, { size: 2.6 }); b.prop('sandbags', 97.6, 13.6, 0.1, { size: 2.6 }); b.prop('sandbags', 112, -10.6, 0.05, { size: 2.6 }); b.prop('barrier', 110.4, 8.8, 1.2); b.prop('barrier', 152, 0, 0); b.prop('barrier', 98, -10, 1.5); b.prop('drums', 124, -10, 0.3); b.prop('drums', 104, 20, 0); b.prop('forklift', 105.4, 27.6, 1.2); b.loot('crate', 125.6, -2.6, 0.2, { size: 1.1 }); b.loot('crate', 104.4, 34.6, 0.4, { size: 1 }); b.loot('toolChest', 86.6, -9.6, 0.3); b.lootCar(84.6, 4.6, 0.6); b.prop('dumpster', 99.6, -17, E); b.prop('dumpster', 99.6, -24, E); b.prop('tyres', 100.4, -30); b.prop('barrel', 94, -30); b.prop('barrel', 94.5, -31); b.loot('duffel', 95.6, -41.6, 0.5); b.prop('generator', 100.6, -44.4, E); b.prop('floodlight', 96.6, -44.4, 0.4 + N); b.lamp(p(96.6, -43.8, 3.3), [1, 0.95, 0.85], 24, { dir: norm({ x: 0.1, y: -0.4, z: 0.9 }), cone: 0.75, radius: 0.2, cookie: true });
  sealed(b, r, 149, 155.8, -33, -14, 0, 9, 'brick', 'wsn'); sealed(b, r, 56.4, 60, 6, 13.6, 0, 7, 'concrete', 'ens');
  for (const [x, z, y, on] of [[64, 6.4, S, 1], [78, -11.4, S, 1], [87, 12, N, 1], [111, -10.4, S, 1], [138.6, -10.4, S, 1], [152.6, 14, E, 1], [109, 22, E, 1], [90, 44.8, S, 1], [126, 14.6, N, 0], [148, 46, S, 1], [59, -30, W, 1]] as const) streetLamp(b, x, z, y, !!on);
  for (const [x, z] of [[68, -4], [88, 24], [108, -2], [130, 16], [101, 44]] as const) b.prop('papers', x, z, z, { y: 0.008 }); for (const [x, z] of [[57, 46], [155, -47], [60, -46], [154, 46], [100, -47]] as const) b.prop('weeds', x, z);
  b.alarm(75, -15.8, N, 0); b.alarm(129.5, -13.8, N, 0); b.alarm(126, 27.8, S, q); b.alarm(88.8, 5.6, E);

  b.doc('works-freight', 92.3, 0.755, 8.2, 0.2); b.doc('works-foreman', 121.9, F + 0.785, -24.1, 0.6); b.doc('works-invoice', 142.6, q + 0.785, 33, 0.3); b.doc('works-cleaners', 69.4, m + 0.785, -41.2, 1.3); b.doc('works-insurer', 69.6, 0.785, 41.4, 0.4);

  const groups: GroupDef[] = [
    { squad: 'gate', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(66, -4.6), p(76, -2.4), p(86, 0.6), p(75, 4.6)], [p(64, 3.6), p(80, 11.6), p(88, 9.6)]] },
    { squad: 'warehouse', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'heavy' }], routes: [[p(72, -24, F), p(86.8, -24, F), p(78.2, -33.8, F)], [p(67, -36.4, m), p(68, -41, m), p(72.1, -35.4, m)], [p(82, -13), p(69, -12.6), p(92, -20), p(92, -33)]] },
    { squad: 'press hall', members: [{ tier: 'soldier' }, { tier: 'soldier' }, { tier: 'guard' }], routes: [[p(112, -42.4, c), p(126, -42.4, c), p(140, -42.4, c)], [p(108, -26, F), p(122, -29, F), p(121, -16.6, F)], [p(138.4, -26, F), p(131.6, -29.4, F), p(137, -36.4, F)]] },
    { squad: 'lift house', members: [{ tier: 'heavy' }, { tier: 'soldier' }], routes: [[p(98, 7.6), p(92, 4), p(104.4, 2)], [p(102, -8.4), p(86.8, -6), p(109, 6)]] },
    { squad: 'tanks', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(72, 21), p(72, 33.6), p(84.6, 25), p(72, 12.6)], [p(68, 42.4), p(69, 37), p(80, 42)]] },
    { squad: 'docks', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'soldier' }], routes: [[p(120, 26, q), p(131, 26, q), p(145, 26, q)], [p(120, 34.6, q), p(131, 35.4, q), p(141, 36, q)], [p(116, 16), p(130, 17), p(148, 14)]] },
    { squad: 'container yard', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(110, -1.6), p(124, -1.4), p(138, 0.6)], [p(150, -9), p(139, 7.6), p(119, 11.6)]] },
    { squad: 'south yard', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(92, 29), p(104, 30.6), p(90.6, 38)], [p(100, 40), p(110, 36), p(107, 24)]] },
  ].map((x) => ({ ...x, faction: 'meridian' }) as GroupDef);
  const places: PlaceDef[] = [
    { id: 'warehouse', name: 'Northgate warehouse', at: 'the Northgate warehouse', centre: p(76, -30, F), items: [p(69.4, -40.2, m + 0.79), p(87.6, -20.3, F + 0.79), p(65.5, -38, m + 0.76), p(78.4, -39.4, F + 0.01)], signals: [{ pos: p(89.3, -28.6, F), yaw: E }], officer: [[p(68, -37, m), p(67, -41, m)], [p(74, -30, F), p(78.2, -34, F), p(82.8, -24, F)]] },
    { id: 'presshall', name: 'Press hall', at: 'the press hall', centre: p(125, -30, F), items: [p(121.3, -24.3, F + 0.79), p(106, -17.7, F + 0.79), p(127.9, -37.8, c + 0.76), p(138.8, -34.4, F + 0.01)], signals: [{ pos: p(105, -39.4, F), yaw: W }], officer: [[p(124, -39.4, c), p(118, -42.4, c)], [p(122, -29, F), p(131.6, -29.4, F)]] },
    { id: 'lifthouse', name: 'Goods lift house', at: 'the goods lift house', centre: p(98, 7), items: [p(91.6, 8.2, 0.76), p(103.6, -4.6, 0.79), p(94, -4.4, 0.02)], signals: [{ pos: p(106.2, -5.2), yaw: E }], officer: [[p(98, 7.6), p(92, 4)], [p(104.4, 2), p(101.8, 7.6)]] },
    { id: 'tanks', name: 'Tank farm', at: 'the tank farm', centre: p(72, 32), items: [p(70, 41.4, 0.79), p(66.3, 40.1, 0.76), p(72, 22, 0.02)], signals: [{ pos: p(82.2, 34.4), yaw: E }], officer: [[p(68, 42.4), p(69, 37)], [p(72, 21), p(72, 33.6)]] },
    { id: 'docks', name: 'Loading docks', at: 'the loading docks', centre: p(131, 34, q), items: [p(143.3, 33, q + 0.79), p(122.6, 31.4, q + 0.79), p(139.6, 41.1, q + 0.76), p(146, 36.6, q + 0.01)], signals: [{ pos: p(115, 41, q), yaw: W }], officer: [[p(141, 36, q), p(139, 31, q), p(131, 35.4, q)], [p(131, 26, q), p(120, 34.6, q)]] },
  ];
  return {
    id: 'industrial', name: 'Industrial Zone', zone: 'industrial', bounds: { minX: X0, maxX: X1, minZ: -48, maxZ: 48 }, probeLayers: 7, skyline: true,
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, containers: b.containers, caps: b.caps, docs: b.docs, alarms: b.alarms, weapons: [], stations: [], groups, places,
    spawn: { pos: p(152, -4), yaw: E },
    entries: [
      { id: 'railgate', name: 'Rail gate', text: 'From the east, straight into the container yard.', pos: p(152.6, -4.6), yaw: E },
      { id: 'outfall', name: 'Outfall fence', text: 'Over the southern wall, between the pump house and the docks.', pos: p(94, 44.6), yaw: 0 },
    ],
    extractions: [
      { id: 'spur', name: 'Rail spur', text: 'The gap by the east wall, north of the docks.', pos: p(152.4, 4), radius: 3 },
      { id: 'southwall', name: 'Outfall fence', text: 'The ladder at the southern wall, east of the pump house.', pos: p(82, 45), radius: 3 },
      { id: 'yardgate', name: 'North yard gate', text: 'Between the two halls. The motor needs power.', pos: p(97, -45.4), radius: 3, needs: { kind: 'power', at: p(100.6, -43.3, 0.9), label: 'Start the gate motor', text: 'Start the generator beside the north yard gate' } },
      { id: 'guarddock', name: 'Guarded dock', text: 'South-east corner. The barrier opens to a Meridian pass.', pos: p(152.4, 44), radius: 3, needs: { kind: 'key', at: p(152.4, 45.6, 1.2), item: 'keyMeridian', label: 'Use the pass', text: 'Take a pass from a Meridian operator' } },
    ],
    reinforcements: [p(152.6, -9), p(94, 45), p(98, -45), p(152, 44), p(59, -44), p(58.6, 44)].map((pos, i) => ({ id: `works${i}`, pos })),
    sun: { dir: SUNS.a, color: [1, 0.8, 0.62], power: 2.7 }, sun2: SUNS.b,
    sky: { zenith: [0.14, 0.2, 0.29], horizon: [0.5, 0.5, 0.5], ground: [0.05, 0.05, 0.05], power: 0.95 },
    fog: { color: [0.3, 0.32, 0.345], density: 0.0125 },
  };
}
