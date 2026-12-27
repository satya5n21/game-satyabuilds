import { norm } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import type { MaterialId } from '../data/surfaces.ts';
import { FACE, LevelBuilder, type Opening } from './builder.ts';
import { SUNS } from '../data/conditions.ts';
import { E, N, S, W, door, gap, p, sealed as block, win } from './parts.ts';
import type { GroupDef, LevelDef, PlaceDef } from './types.ts';

/** Sidewalk height, which is also the ground floor of most buildings. */
const G = 0.12;

/** Downtown: Ashline's part of District Zero. North is -Z. Harrow Street runs east to west, Canal Street north to south. */
export function buildDowntown(): LevelDef {
  const b = new LevelBuilder(), r = new Rng(77), U = -7.2;

  // ---- Ground, pavements and the edge of the map ----
  // The ground has a hole where the metro stairs go down.
  for (const [x0, x1, z0, z1] of [[-56, 43.8, -48.4, 48.4], [43.8, 52.2, -48.4, 13], [43.8, 52.2, 21.5, 48.4], [52.2, 56, -48.4, 48.4]]) b.span(x0, x1, z0, z1, -1, 1, 'asphalt', { texels: 2, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz | FACE.ny });
  b.span(-56, -4, -26.4, -4, 0, G, 'concreteDark', { texels: 2 }); b.span(4, 56, -10.4, -4, 0, G, 'concreteDark', { texels: 2 });
  b.span(-56, -4, 4, 20.2, 0, G, 'concreteDark', { texels: 2 }); for (const [x0, x1, z0, z1] of [[4, 43.8, 4, 33], [43.8, 52.2, 4, 13], [43.8, 52.2, 21.5, 33], [52.2, 56, 4, 33]]) b.span(x0, x1, z0, z1, 0, G, 'concreteDark', { texels: 2 });
  b.span(4, 6.4, -48, -10.4, 0, G, 'concreteDark', { texels: 2 }); b.span(-6.4, -4, -48, -26.4, 0, G, 'concreteDark', { texels: 2 }); b.span(-6.4, -4, 20.2, 48, 0, G, 'concreteDark', { texels: 2 });
  // Harrow Street leaves through a gap in the west and a gate in the east.
  const edge = (x1: number, z1: number, x2: number, z2: number, gate = false): void => b.wall(x1, z1, x2, z2, 0, 4.4, 0.4, 'concrete', gate ? [{ at: 47.8, w: 9, y0: 0, y1: 4.4 }] : [], { texels: 2 });
  edge(-56, 48, 56, 48); edge(56, -48, -56, -48); edge(-56, -47.8, -56, 47.8, true); edge(56, 47.8, 56, -47.8, true);
  for (const z of [-4.75, 4.75]) for (const x of [-56, 56]) b.box(x, 0, z, 0.7, 4.8, 0.5, 'concreteDark', { texels: 2 });
  b.prop('sign', -55.7, -7.6, E, { y: 2.6, text: 'LOW WOOD  FERRY ROAD' }); b.prop('sign', 55.7, -7.2, W, { y: 2.6, text: 'INDUSTRIAL WORKS' }); b.box(56, 4.4, 0, 0.5, 0.5, 9.6, 'steelDark');

  const sealed = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, mat: MaterialId, sides = 'nsew'): void => block(b, r, x0, x1, z0, z1, y, h, mat, sides);

  // ---- Kestrel Court: three floors of flats and a roof ----
  const K = { x0: -44, x1: -16, z0: -26, z1: -6.2 }, H = 3.2, kf = [G, G + H, G + H * 2], roof = G + H * 3;
  const flights = -30.98, cut = { x0: -31.95, x1: -30, z0: -23.6, z1: -18.5 };
  kf.forEach((y, f) => {
    const up = f > 0, broken = (i: number): boolean => (i * 7 + f * 3) % 5 !== 0;
    b.wall(K.x0, K.z1, K.x1, K.z1, y, H, 0.3, 'brick', [...[2.5, 6, 9.5, 18.5, 22, 25.5].map((a, i) => win(a, 0.95, 2.4, 1.5, broken(i))), up ? win(14, 0.95, 2.4, 1.5) : { at: 14, w: 2, y0: 0, y1: 2.5, frame: 'steelDark' }]);
    b.wall(K.x0, K.z0, K.x1, K.z0, y, H, 0.3, 'brick', [...[2.5, 6, 9.5, 18.5, 22, 25.5].map((a, i) => win(a, 0.95, 2.4, 1.5, broken(i + 3))), up ? win(13.2, 1.1, 2.3, 1) : door(15.2, 'steel', -1.65)]);
    b.wall(K.x0, K.z0 + 0.15, K.x0, K.z1 - 0.15, y, H, 0.3, 'brick', [win(4.6, 0.95, 2.4, 1.5, broken(1)), up ? win(9.85, 0.95, 2.4, 1.2) : door(9.85, 'steel'), win(15, 0.95, 2.4, 1.5, broken(2))]);
    b.wall(K.x1, K.z0 + 0.15, K.x1, K.z1 - 0.15, y, H, 0.3, 'brick', [win(4.6, 0.95, 2.4, 1.5, broken(4)), win(9.85, 0.95, 2.4, 1.2), win(15, 0.95, 2.4, 1.5, broken(5))]);
    const h = H - 0.25, wall = f === 1 ? 'plaster' : 'plasterGreen';
    b.wall(K.x0 + 0.15, -17, K.x1 - 0.15, -17, y, h, 0.14, wall, [door(9, 'wood', 1.65, f === 1), gap(13.85, 3.4, 2.5), door(19, 'wood', 1.65)]);
    b.wall(K.x0 + 0.15, -15, K.x1 - 0.15, -15, y, h, 0.14, wall, [door(9, 'wood', -1.65), f ? door(13.85, 'wood', -1.65) : gap(13.85, 2, 2.5), f === 2 ? gap(19) : door(19, 'wood', -1.65)]);
    for (const x of [-32, -28]) { b.wall(x, K.z0 + 0.15, x, -17.07, y, h, 0.14, 'plaster'); b.wall(x, -14.93, x, K.z1 - 0.15, y, h, 0.14, 'plaster'); }
    for (const x of [-38, -22]) { b.wall(x, K.z0 + 0.15, x, -17.07, y, h, 0.12, 'plaster', [gap(6.6)]); b.wall(x, -14.93, x, K.z1 - 0.15, y, h, 0.12, 'plaster', [gap(2.4)]); }
    // Floor above, with the stairwell cut out
    const slab = (x0: number, x1: number, z0: number, z1: number): void => { b.span(x0, x1, z0, z1, y + h, 0.2, 'plaster', { surface: 'concrete', texels: 3 }); b.span(x0, x1, z0, z1, y + h + 0.2, 0.05, f === 2 ? 'roof' : 'wood', { texels: 3, skip: FACE.ny }); };
    slab(K.x0 + 0.15, cut.x0, K.z0 + 0.15, K.z1 - 0.15); slab(cut.x1, K.x1 - 0.15, K.z0 + 0.15, K.z1 - 0.15); slab(cut.x0, cut.x1, K.z0 + 0.15, cut.z0); slab(cut.x0, cut.x1, cut.z1, K.z1 - 0.15);
    b.stairs(flights, cut.z1, y, y + H, 1.9, 0.283, S, 'concrete');
    if (f < 3) b.box(-29.97, y + H, (cut.z0 + cut.z1) / 2, 0.06, 1, cut.z1 - cut.z0, 'steelDark', { flags: 5 });
    // Flats: north-west, south-west, south-east, north-east
    const t = y + 0.755;
    b.loot('dresser', -43.5, -21.5, W, { y }); b.prop('bed', -40.6, -24.6, N, { y }); b.prop('papers', -40, -20.4, 1, { y: y + 0.01 });
    b.prop('table', -35, -22.6, 0.1, { y, size: 1.6 }); b.prop('chair', -35.6, -21.6, 0.4, { y }); b.prop('stove', -37.55, -25.3, N, { y }); b.loot('fridge', -36.7, -25.45, N, { y }); b.prop('sofa', -33.2, -19.6, E, { y });
    b.prop('sofa', -41, -7, S, { y }); b.prop('table', -41, -9.4, 0.06, { y, size: 1.4 }); b.prop('radiator', -38.4, -6.45, 0, { y }); b.loot('dresser', -43.4, -13, W, { y });
    b.prop('bed', -33.1, -7.5, S, { y }); b.loot('suitcase', -35.8, -8, 0.7, { y }); b.prop('rubble', -36.7, -13.6, 0.4, { y, size: 1 });
    b.prop('bed', -26.6, -7.5, S, { y }); b.loot('dresser', -22.45, -9, E, { y }); b.prop('papers', -25, -11, 2, { y: y + 0.01 });
    b.prop('table', -18.6, -9, 0, { y, size: 1.8 }); b.prop('chair', -18.2, -10.2, 2, { y }); b.loot('fridge', -16.6, -13.9, E, { y }); b.prop('stove', -16.6, -13, E, { y });
    b.prop('sofa', -18.8, -25.2, N, { y }); b.loot('desk', -16.7, -21, W, { y }); b.prop('monitor', -16.7, -21, W, { y: t - 0.005 }); b.prop('table', -19.4, -22.6, 0.2, { y, size: 1.4 });
    b.prop('bed', -26.7, -24.7, N, { y }); if (f !== 1) b.loot('duffel', -24, -24.8, 0.3, { y }); else b.loot('safe', -22.5, -25.4, N, { y });
    if (f) { b.loot('locker', -31.5, -7, W, { y }); b.prop('crate', -28.8, -7.4, 0.2, { y, size: 0.8 }); b.prop('crate', -29.8, -7.1, 0.5, { y, size: 0.6 }); }
    // A few lamps still run off a generator on the roof.
    for (const [x, z, on] of [[-40, -16, f !== 1], [-30, -16, true], [-20, -16, f === 1], [-41, -11, f !== 0], [-19, -11, f !== 1], [-35, -21.8, f !== 1], [-19.6, -21, f !== 0]] as [number, number, boolean][]) { b.prop('strip', x, z, z === -16 ? E : S, { y: y + h - 0.05, size: on ? 1 : 0 }); if (on) b.lamp(p(x, z, y + h - 0.2), [1, 0.82, 0.6], 6.5, { radius: 0.4 }); }
    b.lamp(p(-29, -24.8, y + h - 0.3), [1, 0.5, 0.24], 2.4);
  });
  b.prop('bench', -31.4, -11, W, { y: G }); b.loot('cabinet', -28.4, -8.4, E, { y: G }); b.prop('papers', -30, -9, 0.3, { y: G + 0.01 });
  // Roof with a stair house
  b.wall(K.x0 + 0.1, K.z1, K.x1 - 0.1, K.z1, roof, 0.95, 0.24, 'brick'); b.wall(K.x0 + 0.1, K.z0, K.x1 - 0.1, K.z0, roof, 0.95, 0.24, 'brick'); b.wall(K.x0, K.z0, K.x0, K.z1, roof, 0.95, 0.24, 'brick'); b.wall(K.x1, K.z0, K.x1, K.z1, roof, 0.95, 0.24, 'brick');
  b.wall(-32.1, -25.6, -32.1, -17.4, roof, 2.5, 0.2, 'brick'); b.wall(-27.9, -25.6, -27.9, -17.4, roof, 2.5, 0.2, 'brick', [door(1.4, 'steel', 1.65, true)]); b.wall(-32, -25.6, -28, -25.6, roof, 2.5, 0.2, 'brick'); b.wall(-32, -17.4, -28, -17.4, roof, 2.5, 0.2, 'brick'); b.span(-32.4, -27.6, -25.9, -17.1, roof + 2.5, 0.2, 'roof');
  b.lamp(p(-29.2, -21, roof + 2.2), [1, 0.5, 0.24], 2.4);
  b.prop('waterTank', -40.5, -22, 0.2, { y: roof }); b.prop('acUnit', -36, -11, 0, { y: roof }); b.prop('acUnit', -22, -20.6, E, { y: roof }); b.prop('acUnit', -19.6, -20.6, E, { y: roof }); b.prop('generator', -24.6, -12, 0.1, { y: roof }); b.prop('cable', -25.6, -14, 0.3, { y: roof + 0.01 });
  b.prop('sandbags', -30, -7, S, { y: roof, size: 2.6 }); b.prop('sandbags', -19, -7.1, 0.05, { y: roof, size: 2.4 }); b.prop('bunk', -40.6, -9.4, 0.1, { y: roof }); b.loot('ammoBox', -38.6, -8, 0.2, { y: roof }); b.loot('crate', -26, -8, 0.3, { y: roof, size: 0.9 }); b.prop('table', -41, -14, E, { y: roof, size: 1.6 });

  // ---- Mercer Street garage: two decks and an open top ----
  const P = { x0: 12, x1: 44, z0: -38, z1: -10 }, pf = [0.06, 3.2, 6.4];
  b.span(P.x0, P.x1, P.z0, P.z1, 0, 0.06, 'concreteDark', { texels: 2 });
  for (const top of [pf[1], pf[2]]) {
    const d = (x0: number, x1: number, z0: number, z1: number): void => b.span(x0, x1, z0, z1, top - 0.3, 0.3, 'concreteDark', { texels: 2 });
    d(12, 12.3, -38, -10); d(12.3, 14.2, -38, -25.3); d(12.3, 14.2, -20, -10); d(14.2, 38.2, -38, -10); d(38.2, 43.7, -38, -31); d(38.2, 43.7, -14, -10); d(43.7, 44, -38, -10);
    b.wall(12.1, -37.8, 12.1, -10.2, top, 1.05, 0.2, 'concrete', [], { texels: 2 }); b.wall(43.9, -37.8, 43.9, -10.2, top, 1.05, 0.2, 'concrete', [], { texels: 2 }); b.wall(12, -10.1, 44, -10.1, top, 1.05, 0.2, 'concrete', [], { texels: 2 }); b.wall(12, -37.9, 44, -37.9, top, 1.05, 0.2, 'concrete', [], { texels: 2 });
    b.wall(38.1, -31, 38.1, -14, top, 1, 0.2, 'concrete', [], { texels: 2 }); b.box(14.24, top, -22.65, 0.06, 1, 5.3, 'steelDark', { flags: 5 });
  }
  b.ramp(40.95, -14, pf[0], pf[1], 5.4, 17); b.ramp(40.95, -14, pf[1], pf[2], 5.4, 17);
  b.stairs(13.25, -20, pf[0], pf[1], 1.8, 0.29, S, 'concrete'); b.stairs(13.25, -20, pf[1], pf[2], 1.8, 0.29, S, 'concrete');
  for (const x of [15, 22.5, 30, 37.6]) for (const z of [-11, -19, -27, -37]) { b.span(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0.06, 2.84, 'concrete', { texels: 2 }); b.span(x - 0.25, x + 0.25, z - 0.25, z + 0.25, pf[1], 2.9, 'concrete', { texels: 2 }); }
  b.wall(12.1, -37.8, 12.1, -10.2, 0.06, 0.95, 0.2, 'concrete', [{ at: 14, w: 3, y0: 0, y1: 0.95 }], { texels: 2 }); b.wall(43.9, -37.8, 43.9, -10.2, 0.06, 2.84, 0.2, 'concrete', [{ at: 4, w: 2, y0: 0, y1: 2.3 }], { texels: 2 });
  b.wall(12, -37.9, 44, -37.9, 0.06, 0.95, 0.2, 'concrete', [{ at: 14, w: 3, y0: 0, y1: 0.95 }], { texels: 2 }); b.wall(12, -10.1, 44, -10.1, 0.06, 0.95, 0.2, 'concrete', [{ at: 3.4, w: 2.4, y0: 0, y1: 0.95 }, { at: 21, w: 8, y0: 0, y1: 0.95 }], { texels: 2 });
  for (const [x, z, yaw, y] of [[18.6, -14, 0.04, pf[0]], [26, -23.4, 3.1, pf[0]], [33.6, -32, 0.1, pf[0]], [19, -31.6, 3.2, pf[0]], [18.6, -33, 0, pf[1]], [26.4, -14.4, 3.2, pf[1]], [33.8, -23, 0.05, pf[1]], [26, -33.4, 0.1, pf[2]], [18.4, -15, 3.05, pf[2]], [34, -14.6, 0.5, pf[2]]] as const) b.lootCar(x, z, yaw, y);
  b.prop('van', 33.6, -15, 0.1, { y: pf[0] }); b.prop('van', 34, -33.4, 3.1, { y: pf[1] }); b.prop('sandbags', 24, -11.4, S, { y: pf[2], size: 2.8 }); b.prop('sandbags', 13.4, -14, E, { y: pf[2], size: 2.4 }); b.prop('sandbags', 30, -20.6, 0.2, { y: pf[2], size: 2.4 }); b.prop('sandbags', 22, -22, 0.1, { y: pf[1], size: 2.4 });
  b.loot('ammoBox', 27, -17.2, 0.3, { y: pf[2] }); b.loot('duffel', 20.4, -26, 0.8, { y: pf[2] }); b.loot('toolChest', 36.9, -20.4, E, { y: pf[0] }); b.loot('crate', 22.6, -36, 0.2, { y: pf[0], size: 1.1 }); b.loot('crate', 29.2, -35.8, 0.4, { y: pf[1], size: 1 }); b.loot('duffel', 15.4, -12.4, 1, { y: pf[1] }); b.prop('table', 24.6, -26, 0.1, { y: pf[2], size: 1.6 }); b.prop('table', 21, -17, E, { y: pf[1], size: 1.6 }); b.prop('floodlight', 36.4, -36, 2.6, { y: pf[2] });
  b.lamp(p(36.2, -35.5, pf[2] + 3.2), [1, 0.93, 0.8], 26, { dir: norm({ x: -0.8, y: -0.4, z: 0.6 }), cone: 0.65, radius: 0.2, cookie: true });
  for (const y of [pf[0], pf[1]]) for (const [x, z, on] of [[18.7, -23, 1], [26.2, -15, 0], [33.8, -27, 1], [26.2, -31, y > 1 ? 0 : 1]] as const) { b.prop('strip', x, z, E, { y: y + 2.8, size: on }); if (on) b.lamp(p(x, z, y + 2.65), [0.82, 0.94, 0.9], 8, { radius: 0.5 }); }
  for (const [x, z, y] of [[22, -13, pf[0]], [30, -29, pf[0]], [16.6, -27, pf[1]], [31, -17, pf[1]]] as const) b.prop('cone', x, z, x, { y });
  b.prop('sign', 28, -9.95, S, { y: 2.55, text: 'MERCER STREET GARAGE' }); b.prop('barrel', 36.8, -11.2, 0, { y: pf[0] }); b.prop('tyres', 36.8, -24, 0, { y: pf[0] }); b.prop('tyres', 36.7, -24.9, 0, { y: pf[0] });

  // ---- Harrow Street shops ----
  const front = (x0: number, x1: number, doorAt: number, wins: [number, number][]): void => b.wall(x0, 6.2, x1, 6.2, G, 3.9, 0.3, 'plaster', [...wins.map(([a, w]): Opening => ({ at: a, w, y0: 0.55, y1: 2.8, glass: true, frame: 'steelDark' })), { at: doorAt, w: 1.4, y0: 0, y1: 2.5, frame: 'steelDark', door: { mat: 'wood', swing: -1.6, open: doorAt < 9 } }]);
  front(-52, -40, 6, [[2.6, 3], [9.4, 3]]); front(-40, -22, 9, [[3.4, 4], [14.6, 4]]); front(-22, -6.2, 8, [[3.4, 4], [12.2, 4]]);
  b.wall(-52, 20, -6.2, 20, G, 3.9, 0.3, 'brick', [door(9.6, 'steel', 1.65), win(4, 1.6, 2.5, 1.2), door(26, 'steel', 1.65, true), win(18, 1.6, 2.5, 1.2), door(40.8, 'steel', 1.65), win(35, 1.6, 2.5, 1.2)]);
  b.wall(-52, 6.35, -52, 19.85, G, 3.9, 0.3, 'brick'); b.wall(-6.2, 6.35, -6.2, 19.85, G, 3.9, 0.3, 'brick', [{ at: 4, w: 3.4, y0: 0.55, y1: 2.8, glass: true, frame: 'steelDark' }]);
  for (const x of [-40, -22]) b.wall(x, 6.35, x, 19.85, G, 3.9, 0.2, 'plaster', x === -22 ? [gap(12, 1.3)] : []);
  sealed(-52.15, -6.05, 6.05, 20.15, G + 3.9, 7, 'brick', 'nse');
  b.span(-51.9, -6.3, 6.3, 19.9, G - 0.02, 0.04, 'tile', { texels: 3 });
  b.span(-51.9, -6.3, 6.3, 19.9, G + 3.84, 0.06, 'plaster', { texels: 3, surface: 'concrete' });
  // Pharmacy
  b.wall(-51.85, 15, -40.1, 15, G, 3.9, 0.14, 'plasterGreen', [door(8.2, 'wood', 1.65)]);
  b.prop('counter', -46.6, 13, N, { y: G, size: 4.6 }); b.loot('register', -47.6, 13, S, { y: G + 1.02 }); for (const [x, z] of [[-49.4, 9.4], [-46, 9.6], [-42.6, 9.6]]) b.prop('rack', x, z, E, { y: G, size: 2.6 });
  b.loot('medBox', -51.7, 12, W, { y: G + 1.2 }); b.loot('medBox', -46, 19.7, S, { y: G + 1.2 }); b.loot('cabinet', -50.8, 15.4, N, { y: G }); b.loot('cabinet', -49.7, 15.4, N, { y: G }); b.prop('table', -48.8, 18.8, 0, { y: G, size: 1.8 }); b.loot('locker', -40.7, 18.4, E, { y: G }); b.prop('papers', -45, 11.4, 0.6, { y: G + 0.02 });
  // Corner market
  b.wall(-39.9, 15.4, -22.1, 15.4, G, 3.9, 0.14, 'plaster', [gap(4, 1.4), door(14, 'wood', -1.65)]); b.wall(-31.4, 15.47, -31.4, 19.85, G, 3.9, 0.14, 'plaster', [gap(2.3, 1.2)]);
  for (const x of [-37.4, -34.6, -31.8]) { b.prop('rack', x, 11.6, E, { y: G, size: 4.2 }); } b.prop('counter', -26.4, 9.4, E, { y: G, size: 3 }); b.loot('register', -26.4, 8.9, W, { y: G + 1.02 }); b.prop('rack', -23, 11.6, E, { y: G, size: 3.6 });
  b.loot('fridge', -39.4, 14.6, W, { y: G }); b.loot('fridge', -39.4, 13.8, W, { y: G }); b.prop('fridge', -39.4, 13, W, { y: G }); b.loot('crate', -38.6, 18.9, 0.1, { y: G, size: 1 }); b.prop('crate', -37.5, 19, 0.3, { y: G, size: 0.8 }); b.loot('safe', -22.7, 19.1, E, { y: G }); b.prop('desk', -24.4, 16.2, N, { y: G }); b.prop('table', -29.6, 18.9, 0, { y: G, size: 1.8 }); b.prop('pallet', -34.4, 18.4, 0.2, { y: G });
  // Canteen
  b.wall(-21.9, 15.4, -6.35, 15.4, G, 3.9, 0.14, 'plasterGreen', [gap(8, 1.6)]);
  for (const [x, z] of [[-19.4, 9], [-19.2, 12.4], [-15.4, 9.2], [-9.2, 9], [-9, 12.6]]) { b.prop('table', x, z, r.range(-0.1, 0.1), { y: G, size: 1.4 }); b.prop('chair', x - 0.9, z + 0.2, 1.4, { y: G }); b.prop('chair', x + 0.9, z - 0.1, -1.7, { y: G }); }
  b.prop('counter', -13.4, 13.6, S, { y: G, size: 4 }); b.loot('register', -14.6, 13.6, N, { y: G + 1.02 }); b.prop('stove', -20.8, 19.4, S, { y: G }); b.prop('stove', -20.1, 19.4, S, { y: G }); b.loot('fridge', -19.2, 19.4, S, { y: G }); b.loot('fridge', -18.4, 19.4, S, { y: G }); b.prop('counter', -10, 16.2, N, { y: G, size: 3 }); b.loot('duffel', -7.2, 18.8, 1.2, { y: G });
  for (const [x, z, on] of [[-46, 10, 1], [-46, 17.4, 0], [-36, 10.6, 0], [-27, 11, 1], [-27, 17.6, 1], [-17, 10.4, 0], [-10, 10.6, 1], [-14, 17.6, 1]] as const) { b.prop('strip', x, z, E, { y: G + 3.8, size: on }); if (on) b.lamp(p(x, z, G + 3.55), [0.95, 0.95, 0.82], 9, { radius: 0.5 }); }
  b.prop('awning', -46, 6.05, S, { y: 3.4, size: 11 }); b.prop('awning', -31, 6.05, S, { y: 3.4, size: 16 }); b.prop('sign', -46, 5.98, N, { y: 3.75, text: 'HARROW PHARMACY' }); b.prop('sign', -31, 5.98, N, { y: 3.75, text: 'CORNER MARKET' }); b.prop('sign', -14, 5.98, N, { y: 3.3, text: 'CANAL CANTEEN' });
  sealed(-56, -52.2, 6.2, 20, G, 11, 'concrete', 'n');

  // Back alley and the relief lot
  sealed(-56, -24, 26, 47.8, 0, 13, 'brick', 'ne');
  b.prop('dumpster', -44, 21.3, N); b.prop('dumpster', -30, 21.3, 3.2); b.loot('crate', -48.6, 25, 0.2, { size: 1 }); b.prop('crate', -47.5, 25.2, 0.5, { size: 0.8 }); b.prop('pallet', -37, 24.9, 0.1); b.prop('barrel', -35, 25.2); b.prop('tyres', -21.4, 21.4, 0); b.prop('van', -36.6, 22.6, E); b.prop('lamp', -28, 25.6, S, { size: 1 }); b.lamp(p(-28, 24.4, 4.7), [1, 0.6, 0.24], 15, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 }); b.prop('fence', -54.4, 23, E, { size: 3.4 }); b.prop('fence', -54.4, 21, E, { size: 2 });
  b.prop('tent', -20.6, 30, W); b.prop('tent', -20.6, 35, W); b.prop('tent', -10.4, 33.6, E); b.prop('table', -20.4, 30.6, E, { size: 1.6 }); b.prop('table', -20.4, 34.6, E, { size: 1.6 }); b.prop('table', -10.6, 33.4, E, { size: 1.6 }); b.loot('medBox', -22.1, 34.2, W); b.loot('crate', -21.4, 38.8, 0.1, { size: 1.2 }); b.loot('crate', -20, 38.9, 0.3, { size: 1 }); b.prop('crate', -20.6, 38.8, 0.2, { y: 1.2, size: 0.7 }); b.prop('bunk', -9.4, 32.2, E); b.loot('duffel', -9.6, 35, 0.4); b.prop('generator', -14.6, 27.6, E); b.prop('floodlight', -16.8, 27.6, N); b.lamp(p(-16.8, 28.2, 3.3), [1, 0.93, 0.8], 26, { dir: norm({ x: 0.1, y: -0.4, z: 0.9 }), cone: 0.8, radius: 0.2, cookie: true });
  b.wall(-7, 26, -7, 47.8, 0, 1.1, 0.3, 'brick', [{ at: 6, w: 4, y0: 0, y1: 1.1 }]); b.prop('sandbags', -11.4, 29.4, 0.1, { size: 2.4 }); b.prop('hatch', -14, 43.6, 0); b.prop('barrier', -11, 41, 0.5); b.prop('rubble', -18, 44, 0.4, { size: 2 }); b.loot('suitcase', -13.4, 36.6, 0.5); b.prop('suitcase', -14.4, 37, 2.1); b.prop('sign', -6.83, 26.6, E, { y: 1.9, text: 'CROSSING RELIEF' }); b.prop('pipe', -23.9, 27, 0); b.prop('tree', -13, 46.4, 0); b.prop('tree', -22, 45, 1);

  // ---- District Records Office ----
  const R = { x0: 12, x1: 38, z0: 10, z1: 32 }, r1 = G + 3.7;
  b.span(R.x0 + 0.1, R.x1 - 0.1, R.z0 + 0.1, R.z1 - 0.1, G - 0.02, 0.04, 'tile', { texels: 3 });
  for (const [y, h, up] of [[G, 3.7, 0], [r1, 3.3, 1]] as const) {
    const w = (n: number[]): Opening[] => n.map((a, i) => win(a, 0.95, 2.6, 1.6, (i + up) % 4 !== 2));
    b.wall(R.x0, R.z0, R.x1, R.z0, y, h, 0.3, 'concrete', [...w([2.4, 5.8, 9.2, 16.8, 20.2, 23.6]), up ? win(13, 0.95, 2.6, 1.6) : { at: 13, w: 2.4, y0: 0, y1: 2.7, frame: 'steelDark' }]);
    b.wall(R.x0, R.z1, R.x1, R.z1, y, h, 0.3, 'concrete', w([3, 7, 13, 18.6, 22.6]));
    b.wall(R.x0, R.z0 + 0.15, R.x0, R.z1 - 0.15, y, h, 0.3, 'concrete', [...w([3.5, 12.5, 17.5]), up ? win(7.85, 0.95, 2.6, 1.2) : door(7.85, 'steel')]);
    b.wall(R.x1, R.z0 + 0.15, R.x1, R.z1 - 0.15, y, h, 0.3, 'concrete', [...w([3.5, 12.5]), up ? win(7.85, 0.95, 2.6, 1.2) : door(18.4, 'steel', -1.65)]);
    const i = h - 0.3;
    b.wall(R.x0 + 0.15, 17, R.x1 - 0.15, 17, y, i, 0.14, 'plasterGreen', [door(4.4), gap(12.85, 3, 2.7), door(21.4, 'wood', -1.65)]); b.wall(R.x0 + 0.15, 19.2, R.x1 - 0.15, 19.2, y, i, 0.14, 'plasterGreen', [gap(5.6, 1.4), gap(12.85, 3.6, 2.7), door(20.4)]);
    for (const x of [20, 30]) b.wall(x, 10.15, x, 16.93, y, i, 0.14, 'plaster', up && x === 20 ? [gap(3.4)] : []);
    for (const x of [23, 27]) b.wall(x, 19.27, x, 31.85, y, i, 0.14, 'plaster', [gap(10.8, 1.4)]);
    b.wall(32, 19.27, 32, 31.85, y, i, 0.12, 'plaster', [gap(3), gap(9.4)]);
  }
  const sl = (x0: number, x1: number, z0: number, z1: number): void => b.span(x0, x1, z0, z1, r1 - 0.3, 0.3, 'concreteDark', { texels: 3 });
  sl(12.15, 23.05, 10.15, 31.85); sl(25, 37.85, 10.15, 31.85); sl(23.05, 25, 10.15, 20.5); sl(23.05, 25, 26.2, 31.85);
  b.stairs(24.02, 20.5, G, r1, 1.9, 0.283, N, 'concrete'); b.box(25.03, r1, 23.35, 0.06, 1, 5.7, 'steelDark', { flags: 5 }); b.box(24, r1, 20.46, 1.95, 1, 0.06, 'steelDark', { flags: 5 });
  b.span(11.85, 38.15, 9.85, 32.15, r1 + 3.3, 0.3, 'roof', { texels: 2 }); b.wall(11.9, 9.95, 38.1, 9.95, r1 + 3.6, 0.7, 0.24, 'concrete', [], { texels: 2 }); b.wall(11.95, 10, 11.95, 32, r1 + 3.6, 0.7, 0.24, 'concrete', [], { texels: 2 }); b.wall(38.05, 10, 38.05, 32, r1 + 3.6, 0.7, 0.24, 'concrete', [], { texels: 2 });
  b.prop('counter', 25, 14.4, N, { y: G, size: 3.6 }); b.prop('bench', 21, 12, W, { y: G }); b.prop('bench', 29, 12, E, { y: G }); b.prop('papers', 26, 12, 0, { y: G + 0.02 }); b.prop('papers', 24, 18, 2, { y: G + 0.02 });
  for (const z of [22, 25.6, 29.2]) for (const x of [14.4, 18.4]) b.prop('shelf', x, z, 0, { y: G }); b.loot('cabinet', 21.6, 19.7, N, { y: G }); b.loot('cabinet', 20.6, 19.7, N, { y: G }); b.loot('cabinet', 12.6, 20.4, W, { y: G }); b.prop('table', 21.2, 26, E, { y: G, size: 1.8 });
  for (const [x, z, yaw, y] of [[15, 12.4, 0.05, G], [33.6, 13, 0, G], [35, 22.4, W, G], [29.4, 23, E, G], [35.2, 29, 0.1, G], [15.4, 12.6, 0.1, r1], [17, 25.6, E, r1], [14.6, 29.4, 0, r1], [29.6, 22.4, E, r1], [35, 23, W, r1], [35, 28.6, 0, r1]] as const) { b.loot('desk', x, z, yaw, { y }); b.prop('monitor', x, z, yaw + 0.15, { y: y + 0.755 }); b.prop('chair', x + Math.sin(yaw) * 0.95, z + Math.cos(yaw) * 0.95, yaw + 2.7, { y }); }
  b.prop('table', 34, 12.6, 0, { y: r1, size: 2.4 }); b.loot('safe', 37.3, 15.8, E, { y: r1 }); b.loot('cabinet', 30.5, 15.6, W, { y: r1 }); b.loot('cabinet', 22.6, 20.2, E, { y: r1 }); b.loot('locker', 28, 31.5, S, { y: r1 }); b.prop('sofa', 21.2, 11, W, { y: r1 }); b.prop('table', 25, 13, 0, { y: r1, size: 2 }); b.prop('papers', 25, 15, 1, { y: r1 + 0.01 }); b.prop('papers', 16, 22, 1.7, { y: r1 + 0.01 }); b.loot('suitcase', 21.6, 30.6, 0.6, { y: r1 }); b.prop('rubble', 13.6, 20.6, 0.2, { y: r1, size: 1.4 }); b.prop('table', 21.4, 26.4, E, { y: r1, size: 1.6 });
  for (const [x, z, y, on] of [[25, 12.6, G, 1], [16, 13.4, G, 0], [34, 13.4, G, 1], [18, 18.1, G, 1], [32, 18.1, G, 0], [16.4, 24, G, 0], [20.6, 28, G, 1], [29.5, 27, G, 1], [35, 25, G, 0], [25, 12.6, r1, 0], [34, 13.4, r1, 1], [18, 18.1, r1, 0], [31, 18.1, r1, 1], [17, 25, r1, 1], [30, 27, r1, 0], [35, 25, r1, 1]] as const) { b.prop('strip', x, z, z === 18.1 ? E : S, { y: y + (y > 1 ? 2.95 : 3.35), size: on }); if (on) b.lamp(p(x, z, y + (y > 1 ? 2.8 : 3.2)), [0.84, 0.95, 0.88], 7.5, { radius: 0.45 }); }
  b.lamp(p(26, 29, G + 2.9), [1, 0.4, 0.2], 2.2); b.prop('sign', 25, 9.8, N, { y: 3.1, text: 'DISTRICT RECORDS OFFICE' });
  for (const x of [15.4, 34.6]) b.prop('planter', x, 8.4, 0, { y: G, size: 3 }); b.prop('tree', 9.4, 14, 0, { y: G }); b.prop('tree', 9.4, 22, 2, { y: G }); b.prop('bench', 9.6, 18, E, { y: G });

  // ---- Metro entrance, closed by a steel shutter, and the canal bank ----
  sealed(43, 55.8, 22, 33, G, 9.5, 'brick', 'nw');
  b.wall(43.8, 10.8, 52.2, 10.8, G, 3, 0.3, 'concrete', [{ at: 4.2, w: 3.4, y0: 0, y1: 2.6 }]); b.wall(43.95, 10.95, 43.95, 21.35, G, 3, 0.3, 'tile'); b.wall(52.05, 10.95, 52.05, 21.35, G, 3, 0.3, 'tile'); b.wall(43.8, 21.5, 52.2, 21.5, G, 3, 0.3, 'tile'); b.span(43.5, 52.5, 10.5, 21.8, G + 3, 0.3, 'roof');
  // Two flights of stairs with a landing between them, down to the concourse.
  b.wall(43.95, 12.85, 43.95, 21.35, U, -U, 0.3, 'tile'); b.wall(52.05, 12.85, 52.05, 21.35, U, -U, 0.3, 'tile'); b.wall(43.8, 21.5, 52.2, 21.5, U, -U, 0.3, 'tile'); b.wall(44.1, 12.85, 48.15, 12.85, U, -U, 0.3, 'tile'); b.wall(48.15, 12.85, 51.9, 12.85, U + 3.2, -U - 3.2, 0.3, 'tile');
  b.span(47.85, 48.15, 13, 19, U, -U + G + 1, 'tile'); b.wall(48.15, 13.04, 51.9, 13.04, G, 1.05, 0.08, 'steelDark');
  b.stairs(45.97, 19, U / 2, G, 3.74, 0.3, S, 'concrete'); b.span(44.1, 51.9, 19, 21.35, U / 2 - 0.3, 0.3, 'concrete'); b.stairs(50.02, 13, U, U / 2, 3.74, 0.3, N, 'concrete'); b.cap(48.15, 51.9, 12.3, 12.6, U, 3.3); b.span(48.15, 51.9, 12.7, 13, U - 0.3, 0.3, 'concrete');
  b.lamp(p(48, 20.6, -1.2), [0.95, 0.92, 0.75], 6, { radius: 0.4 }); b.prop('strip', 48, 21.2, E, { y: -1.05, size: 1 }); b.prop('papers', 46, 11.9, 0, { y: G + 0.01 }); b.prop('suitcase', 50.6, 12.2, 0.8, { y: G });
  for (const x of [45.9, 50.1]) b.box(x, G, 10.62, 0.3, 2.7, 0.3, 'hazard', { flags: 0 }); b.prop('sign', 48, 10.62, N, { y: 2.98, text: 'METRO  MERCER STREET' }); b.prop('barrier', 46.4, 9.4, E, { y: G }); b.prop('barrier', 49.6, 9.3, 1.5, { y: G }); b.prop('papers', 48, 8, 0, { y: G + 0.01 });
  b.wall(6.4, 46.2, 55.8, 46.2, 0, 1, 0.24, 'concrete', [], { texels: 2 }); for (let x = 12; x < 54; x += 8) b.prop('lamp', x, 45.4, S, { size: x % 16 === 12 ? 1 : 0 }); for (const x of [12, 28, 44]) b.lamp(p(x, 44.3, 4.7), [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 });
  b.container(18, 38, 0.05, 6, 'containerBlue'); b.container(37, 40.6, 1.5, 6, 'containerRed'); b.loot('crate', 22.6, 37.4, 0.2, { size: 1.1 }); b.prop('crate', 23.8, 37.9, 0.4, { size: 0.9 }); b.lootCar(12, 41.4, 1.7); b.prop('bench', 26, 44.6, S); b.prop('sandbags', 30, 36.4, 0.1, { size: 2.6 }); b.prop('barrier', 42, 37, 0.3); b.loot('toolChest', 41.6, 32.4, S); b.prop('tree', 48, 43, 0); b.prop('tree', 21, 43.6, 1.3); b.prop('dumpster', 40.8, 26, W, { y: G }); b.loot('suitcase', 27.4, 44.4, 1.8); b.prop('weeds', 52, 40, 0); b.prop('weeds', 15, 45, 0);

  // ---- Courtyard behind the flats and the lane behind the garage ----
  sealed(-56, -47, -26, -6.2, G, 11, 'brick', 'es'); sealed(-15.8, -6.4, -26, -6.4, G, 14, 'concrete', 'nse'); sealed(-36, -20, -47.8, -40, 0, 7, 'brick', 'sew'); sealed(6.6, 11.8, -48, -38.4, 0, 12, 'brick', 'swe'); sealed(47, 55.8, -34, -10.4, G, 13, 'concrete', 'wns');
  b.box(-54, 0, -30.4, 3.6, 2.6, 8, 'corrugated'); b.box(-54, 2.6, -30.4, 3.9, 0.16, 8.3, 'roof'); b.lootCar(-48.6, -34, 1.2); b.prop('car', -42, -29.4, 1.5); b.prop('dumpster', -38, -27.4, N); b.prop('dumpster', -18, -27.6, 3.2); b.loot('crate', -20.4, -28, 0.2, { size: 1 }); b.prop('bench', -30, -33, 0.2); b.prop('bench', -26, -33.4, 2.9); b.prop('tree', -33, -35.4, 0); b.prop('tree', -23.4, -35.8, 2); b.prop('tree', -44, -40, 1); b.prop('sandbags', -26.6, -30.4, 0.1, { size: 2.4 }); b.prop('barrier', -12, -31, 1.5); b.prop('barrier', -9.4, -31.2, 1.7); b.prop('table', -40.4, -37.6, 0.2, { size: 1.8 }); b.loot('toolChest', -52, -38.4, W); b.loot('duffel', -38.6, -38, 1); b.prop('van', -11.6, -41, 0.2); b.prop('lamp', -28, -38.4, S, { size: 1 }); b.lamp(p(-28, -39.6, 4.7), [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 }); b.prop('fence', -50, -40.4, 0.1, { size: 3.4 }); b.prop('pipe', -30, -26.2, 0); b.prop('weeds', -46, -45, 0); b.prop('weeds', -39, -31, 1); b.prop('crate', -14.8, -44, 0.3, { size: 1.2 });
  b.container(20, -44, 0, 12, 'containerOchre'); b.container(38, -44.6, 0.04, 6, 'containerRed'); b.prop('barrel', 29, -41); b.prop('barrel', 29.6, -41.6); b.loot('crate', 31, -45.6, 0.3, { size: 1.1 }); b.prop('forklift', 45.6, -39.6, 0.8); b.prop('pallet', 33, -41, 0.3); b.prop('lamp', 46, -46.6, N, { size: 1 }); b.lamp(p(46, -45.4, 4.7), [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 }); b.prop('barrier', 45.4, -36, 0.1); b.loot('locker', 46.6, -30, E, { y: G });

  // ---- Streets ----
  b.prop('bus', 7, -1.4, 1.36); b.prop('barrier', -52.6, -2.6, 0); b.prop('barrier', -52.8, 3, 0.05); b.prop('barrier', 52.4, -3, 0.1); b.prop('barrier', 52.8, 3, -0.05); b.prop('barrier', -2.4, 45.6, E); b.prop('barrier', 1.4, 45.8, 1.5); b.prop('barrier', -2, -45.4, 1.6); b.prop('barrier', 1.6, -45.2, 1.5);
  for (const [x, z, yaw] of [[-40, -2.6, 1.6], [-26.4, 2.4, -1.5], [27, 2.6, 1.7], [41, -2.4, -1.35], [-2.2, -17, 0.1], [2.4, 21, 3], [-2.3, 33, 0.15]] as const) b.lootCar(x, z, yaw);
  b.prop('car', -15.6, -2.3, 1.2); b.prop('van', 18.6, -2.4, 1.5); b.prop('van', 1.9, -32, 0.1); b.prop('car', 47.6, 5.4, 0.7);
  for (const [x, z, yaw, w] of [[-33, 0.4, 1.5, 2.6], [-20, 0.6, 1.62, 2.6], [33.6, 0, 1.5, 2.8], [0, -9.6, 0.1, 3], [0.4, 12.4, 0, 3], [-46.4, -2.2, 1.55, 2.4]] as const) b.prop('sandbags', x, z, yaw, { size: w });
  for (const [x, z, yaw] of [[-10, 2.6, 0.6], [13, 3.2, 1.3], [-0.6, 27, 1.5], [22.6, -3.2, 0.2], [2.8, -24.6, 0.2], [-44.5, 3, 1.4]] as const) b.prop('barrier', x, z, yaw);
  for (const [x, z, yaw] of [[-5, -5, N], [5, 5, S], [-5, 5, E], [5, -5, W]] as const) b.prop('trafficLight', x, z, yaw, { y: G });
  for (const [x, z, yaw, on] of [[-46, -4.6, N, 1], [-34, 4.6, S, 0], [-22, -4.6, N, 1], [-12, 4.6, S, 1], [14, -4.6, N, 0], [24, 4.6, S, 1], [38, -4.6, N, 1], [50, 4.6, S, 0], [-4.6, -20, W, 1], [4.6, -30, E, 0], [-4.6, 24, W, 1], [4.6, 34, E, 1], [4.6, -42, E, 1]] as const) { b.prop('lamp', x, z, yaw, { y: G, size: on }); if (on) b.lamp({ x: x - Math.sin(yaw) * 1.1, y: 4.8, z: z - Math.cos(yaw) * 1.1 }, [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 }); }
  for (const [x, z, s] of [[-12.4, -4.6, 2], [10, 9, 1.4], [-8.4, -30, 1.8], [40.6, 6.8, 2], [30, -7.6, 1.6]] as const) b.prop('rubble', x, z, x, { y: x === -8.4 ? 0 : G, size: s });
  for (const [x, z] of [[-42, 1.6], [-29, -1], [-7, 3], [12, 0.6], [25, -0.6], [44, 1.4], [0.6, -20], [-1, 18], [1, 38], [-30, 23.4], [22, 34.6]] as const) b.prop('papers', x, z, z, { y: 0.008 });
  for (const [x, z] of [[-6, 0.6], [16, 5], [-19, 5.2], [36, 5]] as const) b.prop('suitcase', x, z, x, { y: Math.abs(z) > 4 ? G : 0 });
  for (const [x, z] of [[-3, 6], [3, -7], [31, 1.2], [-36, 1.8]] as const) b.prop('cone', x, z, x);
  for (const [x, z] of [[-55, -45], [-8, -46], [10, 35], [54, 36], [-55, 24], [45, -20]] as const) b.prop('weeds', x, z, x, { y: x === 45 ? G : 0 });
  b.prop('planter', -36, -5.2, 0, { y: G, size: 2.6 }); b.prop('planter', -24, -5.2, 0, { y: G, size: 2.6 }); b.prop('bench', -20, -5.5, S, { y: G });

  // Alarm panels, and what people left behind to read.
  b.alarm(30.5, 9.79, S, G); b.alarm(-27.7, -5.99, N, G); b.alarm(22.5, -10.68, N, 0.06); b.prop('crate', 47.6, -46, 0.1, { size: 0.8 });
  b.doc('town-notice', -9.5, G + 0.785, 9.1, 0.3); b.doc('town-exchange', 17.1, r1 + 0.755, 25.1, 1.2); b.doc('town-stringer', -40.5, kf[2] + 0.785, -9.3, 0.5); b.doc('town-orders', 25.2, pf[2] + 0.785, -25.9, 0.2); b.doc('town-gas', 21.3, G + 0.785, 26.7, 1.4);

  const f1 = kf[1], f2 = kf[2];
  const groups: GroupDef[] = [
    { faction: 'ashline', squad: 'harrow west', members: [{ tier: 'guard' }, { tier: 'guard' }], routes: [[p(-36, -1), p(-24, -0.6), p(-14, 1.6), p(-30, 2)], [p(-42, 0.6), p(-37, 5, G), p(-24, 5, G), p(-34, -3)]] },
    { faction: 'ashline', squad: 'harrow east', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(31, -1.6), p(23, 0.6), p(38, 1), p(44, -0.4)], [p(19, 6, G), p(29, 6.2, G), p(41, 5, G), p(30, 2)]] },
    { faction: 'ashline', squad: 'flats', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(-40, -16, f1), p(-20, -16, f1), p(-34.8, -10.6, f1)], [p(-20, -16, G), p(-30, -10, G), p(-40, -16, G)]] },
    { faction: 'ashline', squad: 'flats roof', members: [{ tier: 'soldier', weapon: 'ar6' }, { tier: 'soldier', weapon: 'ar6' }], routes: [[p(-32.6, -7.8, roof), p(-21.4, -8, roof), p(-25.6, -16, roof)], [p(-20, -16, f2), p(-36, -16, f2), p(-34.6, -10.4, f2)]] },
    { faction: 'ashline', squad: 'garage', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'guard' }], routes: [[p(20, -20, pf[1]), p(30, -24, pf[1]), p(24, -30, pf[1])], [p(22, -18, pf[0]), p(30, -18, pf[0]), p(24, -30, pf[0]), p(16, -24, pf[0])], [p(30, -39.6), p(14, -40), p(8.6, -30), p(9, -20)]] },
    { faction: 'ashline', squad: 'garage roof', members: [{ tier: 'soldier', weapon: 'ar6' }, { tier: 'soldier' }], routes: [[p(24, -12.8, pf[2]), p(15.6, -13, pf[2]), p(16, -28, pf[2])], [p(30, -28, pf[2]), p(36, -26, pf[2]), p(28, -14, pf[2])]] },
    { faction: 'ashline', squad: 'shops', members: [{ tier: 'guard' }, { tier: 'guard' }], routes: [[p(-29.4, 12, G), p(-36, 8.2, G), p(-29, 16.8, G)], [p(-42, 23), p(-26, 23), p(-14, 23)]] },
    { faction: 'ashline', squad: 'records', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'soldier' }], routes: [[p(18, 18, G), p(34, 18, G), p(25, 12, G)], [p(17, 18, r1), p(34, 18, r1), p(26, 15.4, r1)], [p(40, 14, G), p(40, 24, G), p(30, 34.4), p(16, 34.6)]] },
    { faction: 'ashline', squad: 'courtyard', members: [{ tier: 'guard' }, { tier: 'guard' }], routes: [[p(-40, -32), p(-28, -32), p(-16, -34), p(-28, -37)], [p(-46, -38), p(-46, -28), p(-34, -29)]] },
    { faction: 'ashline', squad: 'canal', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(16, 43), p(32, 43), p(33, 36), p(22, 35)], [p(-17, 32.6), p(-14, 40), p(-9.6, 28), p(0, 30)]] },
  ];
  const places: PlaceDef[] = [
    { signals: [{ pos: p(-43, -10.4, roof), yaw: W }], id: 'kestrel', name: 'Kestrel Court', at: 'Kestrel Court', centre: p(-30, -16, f1), items: [p(-35, -22.6, f1 + 0.79), p(-41, -9.4, f1 + 0.79), p(-18.6, -9, f2 + 0.79), p(-19.4, -22.6, f2 + 0.79), p(-41, -9.4, f2 + 0.79)], officer: [[p(-36, -16, f1), p(-24, -16, f1), p(-25, -12, f1)], [p(-22, -16, f1), p(-40, -16, f1)]] },
    { signals: [{ pos: p(37.4, -35, pf[1]), yaw: E }], id: 'garage', name: 'Mercer Street garage', at: 'the Mercer Street garage', centre: p(26, -22, pf[1]), items: [p(24.6, -26, pf[2] + 0.79), p(21, -17, pf[1] + 0.79), p(24.4, -34.6, pf[0] + 0.05)], officer: [[p(24, -24, pf[2]), p(30, -16, pf[2]), p(18, -20, pf[2])], [p(22, -28, pf[2]), p(32, -26, pf[2])]] },
    { signals: [{ pos: p(-7.1, 16.8, G), yaw: E }], id: 'shops', name: 'Harrow Street shops', at: 'the shops on Harrow Street', centre: p(-30, 12, G), items: [p(-48.8, 18.8, G + 0.79), p(-29.6, 18.9, G + 0.79), p(-45.2, 13, G + 1.03), p(-12.2, 13.6, G + 1.03)], officer: [[p(-29.4, 12.6, G), p(-29, 17, G), p(-28, 8, G)], [p(-24.6, 13.6, G), p(-28.6, 8, G)]] },
    { signals: [{ pos: p(13, 27.4, r1), yaw: W }], id: 'records', name: 'District Records Office', at: 'the District Records Office', centre: p(25, 20, G), items: [p(21.2, 26, G + 0.79), p(25.8, 14.4, G + 1.03), p(34, 12.6, r1 + 0.79), p(25, 13, r1 + 0.79), p(21.4, 26.4, r1 + 0.79)], officer: [[p(34, 14.4, r1), p(28, 18, r1), p(34.4, 25.6, r1)], [p(20, 18, r1), p(32, 18, r1)]] },
    { signals: [{ pos: p(-22.8, 41.4), yaw: W }], id: 'relief', name: 'Relief lot', at: 'the relief lot behind the shops', centre: p(-15, 34), items: [p(-20.4, 30.6, 0.79), p(-20.4, 34.6, 0.79), p(-10.6, 33.4, 0.79)], officer: [[p(-15, 31), p(-15, 38), p(-10, 38)], [p(-17, 40), p(-13, 29)]] },
    { signals: [{ pos: p(-54.9, -41.6), yaw: W }], id: 'courtyard', name: 'Kestrel courtyard', at: 'the courtyard behind Kestrel Court', centre: p(-34, -34), items: [p(-40.4, -37.6, 0.79), p(-51, -33, 0.05), p(-30, -30, 0.05)], officer: [[p(-36, -33), p(-24, -31), p(-40, -35)], [p(-30, -36), p(-42, -33)]] },
  ];

  return {
    id: 'downtown', name: 'Downtown', bounds: { minX: -56, maxX: 56, minZ: -48, maxZ: 48 }, probeLayers: 9, skyline: true,
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, containers: b.containers, weapons: [], stations: [], groups, places,
    spawn: { pos: p(-50, 0), yaw: -Math.PI / 2 }, zone: 'downtown', caps: b.caps, docs: b.docs, alarms: b.alarms, sun2: SUNS.b,
    reinforcements: [p(-50, -45), p(52, -45.6), p(-2, 46), p(1, -46), p(-52, 23), p(52, 40)].map((pos, i) => ({ id: `town${i}`, pos })),
    gates: [{ id: 'harrow', locks: 'industrial', x: 56, y: 2.2, z: 0, hx: 0.14, hy: 2.2, hz: 4.5, yaw: 0, open: p(0, 8.9), name: 'Harrow Gate' }, { id: 'metro', locks: 'underground', x: 48, y: G + 1.3, z: 10.8, hx: 1.7, hy: 1.3, hz: 0.05, yaw: 0, open: p(0, 0, 2.52), name: 'Metro shutter' }],
    entries: [
      { id: 'north', name: 'Canal Street north', text: 'Between the garage and the flats, straight into the middle of Downtown.', pos: p(0.4, -43), yaw: Math.PI },
      { id: 'canal', name: 'Canal bridge', text: 'In from the south. The relief lot is on the left, the Records Office on the right.', pos: p(0, 43), yaw: 0 },
      { id: 'freight', name: 'Freight lane', text: 'Behind the garage. Quiet, but the decks look down on it.', pos: p(50, -41), yaw: 1.2 },
    ],
    extractions: [
      { id: 'gate', name: 'Courtyard gate', text: 'North-west corner, behind the flats.', pos: p(-51.5, -44), radius: 3 },
      { id: 'drain', name: 'Storm drain', text: 'The hatch in the relief lot. The drain is flooded until the pump runs.', pos: p(-14, 43.6), radius: 2.6, needs: { kind: 'power', at: p(-14.6, 28.4, 0.9), label: 'Start the drain pump', text: 'Start the pump at the generator in the relief lot' } },
      { id: 'lane', name: 'Freight lane', text: 'A driver waits north-east of the garage, for money.', pos: p(52, -44), radius: 3, needs: { kind: 'fee', at: p(47.6, -45.9, 0.9), notes: 40, label: 'Leave 40 banknotes for the driver', text: 'Leave 40 banknotes in the box by the lamp' } },
      { id: 'steps', name: 'Canal steps', text: 'On the bank south of the Records Office.', pos: p(33, 44), radius: 3 },
    ],
    sun: { dir: SUNS.a, color: [1, 0.8, 0.62], power: 2.7 },
    sky: { zenith: [0.14, 0.2, 0.29], horizon: [0.5, 0.5, 0.5], ground: [0.05, 0.05, 0.05], power: 0.95 },
    fog: { color: [0.3, 0.32, 0.345], density: 0.0125 },
  };
}
