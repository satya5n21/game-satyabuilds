import { type V3, norm } from '../core/math.ts';
import { FACE, LevelBuilder, type Opening } from './builder.ts';
import type { LevelDef, WeaponSpot, StationDef } from './types.ts';

const p = (x: number, z: number, y = 0): V3 => ({ x, y, z });
const win = (at: number, y0: number, y1: number, w = 1.7, glass = true): Opening => ({ at, w, y0, y1, glass, frame: 'steelDark' });
const gap = (at: number, w: number, y1 = 2.35): Opening => ({ at, w, y0: 0, y1, frame: 'wood' });

/** Ashline's checkpoint yard: the Milestone 1 and 2 test level. North is -Z. */
export function buildYard(): LevelDef {
  const b = new LevelBuilder();
  const F1 = 3.7;

  // ---- Ground and perimeter ----
  b.box(0, -1, 0, 84, 1, 72, 'asphalt', { texels: 3, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz | FACE.ny });
  b.wall(-38, 32, 38, 32, 0, 4, 0.3, 'concrete', [], { texels: 3 });
  b.wall(38, -32, -38, -32, 0, 4, 0.3, 'concrete', [], { texels: 3 });
  b.wall(-38, -31.85, -38, 31.85, 0, 4, 0.3, 'concrete', [], { texels: 3 });
  b.wall(38, 31.85, 38, -31.85, 0, 4, 0.3, 'concrete', [], { texels: 3 });
  // The two road gates are blocked with concrete slabs.
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box(s * 37.2, 0, -2 + i * 2.1, 0.7, 2.4 + (i % 2) * 0.25, 1.9, 'concreteDark', { yaw: (i - 1.5) * 0.04 });

  // ---- Armoury (start) ----
  const lane = { x0: -37.85, x1: -30 };
  b.span(-37.85, -27, 18, 31.85, 0, 0.05, 'concreteDark');
  b.wall(-37.85, 18, -27, 18, 0, 3.2, 0.3, 'concrete', [{ at: 3.9, w: 5, y0: 0, y1: 2.6, frame: 'steelDark' }]);
  b.wall(-27, 31.85, -27, 18.15, 0, 3.2, 0.3, 'concrete', [{ at: 8.6, w: 1.25, y0: 0.05, y1: 2.35, frame: 'steelDark', door: { mat: 'steel', swing: -1.7 } }]);
  b.span(-37.85, -26.85, 17.85, 31.85, 3.2, 0.25, 'roof');
  b.prop('table', -30.6, 30.6, 0, { size: 2.6 });
  b.prop('table', -34.1, 30.6, 0, { size: 2.6 });
  b.prop('ammoBox', -36.9, 27.6, Math.PI / 2);
  b.prop('medBox', -37.6, 24.6, -Math.PI / 2, { y: 1.1 });
  b.prop('armourRack', -37.4, 22.2, -Math.PI / 2);
  b.prop('board', -28.2, 30.9, 0);
  b.prop('locker', -36.9, 31.4, 0);
  b.prop('bunk', -28, 19.6, 0); b.prop('hatch', -36.4, 19.4, 0, { y: 0.05 });
  b.prop('strip', -32.4, 25, Math.PI / 2, { y: 3.12, size: 1 });
  b.prop('strip', -32.4, 21, Math.PI / 2, { y: 3.12, size: 1 });
  b.prop('cable', -29, 28, 0, { y: 0.06 });
  b.prop('papers', -30, 24, 0.4, { y: 0.06 });
  b.lamp(p(-32.4, 25, 2.95), [1, 0.86, 0.68], 17, { radius: 0.5 });
  b.lamp(p(-32.4, 21, 2.95), [1, 0.86, 0.68], 11, { radius: 0.5 });

  // ---- Firing lane ----
  b.wall(lane.x1, 17.85, lane.x1, -12, 0, 3, 0.3, 'concrete', [], { texels: 3 });
  b.span(lane.x0, lane.x1 + 0.15, -13.2, -12, 0, 3.6, 'concreteDark');
  b.prop('sandbags', -36, -11.4, 0, { size: 3 }); b.prop('sandbags', -32.6, -11.4, 0, { size: 3 });
  b.span(-37.4, -30.6, 17.1, 17.5, 0, 1.02, 'wood');
  const targets: [number, number][] = [[-36.2, 9], [-32, 5], [-34.4, -1], [-36.6, -7.5], [-31.8, -9.5]];
  targets.forEach(([x, z]) => b.prop('target', x, z, 0));
  b.prop('barrel', -30.7, 12.4); b.prop('barrel', -30.75, 11.7);

  // ---- Registry: two-storey office building ----
  const rx0 = -14, rx1 = 12, rz0 = -30, rz1 = -10;
  b.span(rx0, rx1, rz0, rz1, 0, 0.1, 'tile');
  b.span(rx0 - 0.4, rx1 + 0.4, rz1, rz1 + 1.8, 0, 0.12, 'concrete');
  const ground: Opening[] = [win(3, 1, 2.5), win(7, 1, 2.5), { at: 13, w: 2, y0: 0, y1: 2.6, frame: 'steelDark' }, win(18.6, 1, 2.5, 1.7, false), win(22.6, 1, 2.5)];
  const upper = (n: number, off: number, step: number, broken: number): Opening[] => Array.from({ length: n }, (_, i) => win(off + i * step, 0.9, 2.45, 1.6, i % broken !== 1));
  b.wall(rx0, rz1, rx1, rz1, 0, F1, 0.3, 'brick', ground);
  b.wall(rx0, rz1, rx1, rz1, F1, 3.2, 0.3, 'brick', upper(6, 3, 4, 3));
  b.wall(rx1, rz1 - 0.15, rx1, rz0 + 0.15, 0, F1, 0.3, 'brick', [{ at: 5.5, w: 1.25, y0: 0.1, y1: 2.4, frame: 'steelDark', door: { mat: 'steel' } }, win(13, 1, 2.5)]);
  b.wall(rx1, rz1 - 0.15, rx1, rz0 + 0.15, F1, 3.2, 0.3, 'brick', upper(4, 3, 4.4, 4));
  b.wall(rx0, rz0 + 0.15, rx0, rz1 - 0.15, 0, F1, 0.3, 'brick', [win(4.5, 1, 2.5), { at: 10.1, w: 1.6, y0: 0, y1: 2.4, frame: 'steelDark' }, win(15.5, 1, 2.5, 1.7, false)]);
  b.wall(rx0, rz0 + 0.15, rx0, rz1 - 0.15, F1, 3.2, 0.3, 'brick', upper(4, 3, 4.4, 3));
  b.wall(rx1, rz0, rx0, rz0, 0, F1 + 3.2, 0.3, 'brick', []);
  // Ground floor rooms
  b.wall(rx0 + 0.15, -18.6, rx1 - 0.15, -18.6, 0.1, 3.3, 0.14, 'plasterGreen', [gap(3.85, 1.2), gap(12.85, 2, 2.5), { ...gap(20.85, 1.2), door: { mat: 'wood', swing: 1.7 } }]);
  b.wall(rx0 + 0.15, -21.2, rx1 - 0.15, -21.2, 0.1, 3.3, 0.14, 'plasterGreen', [{ ...gap(4.85, 1.2), door: { mat: 'wood', swing: 1.7 } }, gap(12.1, 2.6, 2.7), gap(20.85, 1.2)]);
  b.wall(-5, -18.53, -5, rz1 - 0.15, 0.1, 3.3, 0.14, 'plaster', [gap(5.6, 1.25)]);
  b.wall(3, -18.53, 3, rz1 - 0.15, 0.1, 3.3, 0.14, 'plaster', [gap(3.2, 1.25)]);
  b.wall(-4, rz0 + 0.15, -4, -21.27, 0.1, 3.3, 0.14, 'plaster', []);
  b.wall(2, rz0 + 0.15, 2, -21.27, 0.1, 3.3, 0.14, 'plaster', []);
  // First floor slab with the stairwell cut out
  const slab = (x0: number, x1: number, z0: number, z1: number): void => b.span(x0, x1, z0, z1, F1 - 0.3, 0.3, 'concreteDark');
  slab(rx0 + 0.15, rx1 - 0.15, -21.3, rz1 - 0.15); slab(rx0 + 0.15, -4, rz0 + 0.15, -21.3); slab(-1.1, rx1 - 0.15, rz0 + 0.15, -21.3); slab(-4, -1.1, rz0 + 0.15, -28);
  b.stairs(-2.55, -22, 0.1, F1, 2.75, 0.3, 0, 'concrete');
  b.box(-1.06, F1, -24.6, 0.06, 1, 6.6, 'steelDark', { flags: 5 }); b.box(-2.55, F1, -21.33, 2.9, 1, 0.06, 'steelDark', { flags: 5 });
  // First floor rooms
  b.wall(3, -21.13, 3, rz1 - 0.15, F1, 3.2, 0.14, 'plaster', [gap(7.4, 1.4)]);
  b.wall(rx0 + 0.15, -21.2, -4, -21.2, F1, 3.2, 0.14, 'plasterGreen', [gap(6, 1.25)]);
  b.wall(2, -21.2, rx1 - 0.15, -21.2, F1, 3.2, 0.14, 'plasterGreen', [{ ...gap(7, 1.25), door: { mat: 'wood', swing: -1.7 } }]);
  b.wall(2, rz0 + 0.15, 2, -21.27, F1, 3.2, 0.14, 'plaster', [gap(3, 1.25)]);
  b.wall(-6, -18, -6, rz1 - 0.15, F1, 3.2, 0.14, 'plaster', [gap(4, 1.4)]);
  // Roof and parapet
  b.span(rx0 - 0.15, rx1 + 0.15, rz0 - 0.15, rz1 + 0.15, F1 + 3.2, 0.3, 'roof');
  b.wall(rx0 - 0.15, rz1 + 0.05, rx1 + 0.15, rz1 + 0.05, F1 + 3.5, 0.7, 0.22, 'brick'); b.wall(rx0 - 0.05, rz0, rx0 - 0.05, rz1 - 0.06, F1 + 3.5, 0.7, 0.22, 'brick'); b.wall(rx1 + 0.05, rz0, rx1 + 0.05, rz1 - 0.06, F1 + 3.5, 0.7, 0.22, 'brick');
  // Furniture
  for (const [x, z, y, yaw] of [[-11.5, -13, 0.1, 0.1], [-8, -15.6, 0.1, 1.6], [6.5, -12.6, 0.1, 0], [9.5, -15.5, 0.1, 1.5], [-11, -14, F1, 0], [-9, -17.6, F1, 1.55], [-1.5, -13, F1, 0.1], [0.6, -16.5, F1, 1.6], [6, -13, F1, 0], [9.4, -16, F1, 0.2]] as const) {
    b.prop('desk', x, z, yaw, { y }); b.prop('monitor', x, z, yaw + 0.2, { y: y + 0.75 }); b.prop('chair', x + Math.sin(yaw) * 0.85, z + Math.cos(yaw) * 0.85, yaw + 2.6, { y });
  }
  b.prop('desk', 0.6, -13.6, 0, { y: 0.1 }); b.prop('desk', -0.9, -13.6, 0, { y: 0.1 });
  for (const [x, z, y, yaw] of [[-13.5, -11.4, 0.1, 1.57], [-5.4, -17.4, 0.1, -1.57], [11.5, -11.5, 0.1, -1.57], [3.5, -11, 0.1, 1.57], [-13.5, -20, F1, 1.57], [2.6, -20, F1, -1.57], [11.4, -18.4, F1, -1.57]] as const) b.prop('cabinet', x, z, yaw, { y });
  for (const [x, z, y] of [[-12, -28, 0.1], [-12, -24.5, 0.1], [-6, -28, 0.1], [5, -28, 0.1], [9.5, -26, 0.1]] as const) b.prop('shelf', x, z, 0, { y });
  b.prop('crate', -8.5, -23.5, 0.3, { y: 0.1, size: 1 }); b.prop('crate', 7, -23.3, 0.1, { y: 0.1, size: 0.8 }); b.prop('locker', -10, -29.5, Math.PI, { y: F1 }); b.prop('locker', -8.6, -29.5, Math.PI, { y: F1 });
  b.prop('bunk', 5, -28.4, 0, { y: F1 }); b.prop('bunk', 7.2, -28.4, 0, { y: F1 }); b.prop('bunk', 9.4, -28.4, 0, { y: F1 }); b.prop('crate', 10.8, -23, 0.2, { y: F1, size: 0.7 });
  for (const [x, z, y] of [[-3, -11.8, 0.1], [1.4, -17.2, 0.1], [-9, -19.8, 0.1], [7, -20, 0.1], [-3, -15, F1], [8, -14, F1], [-10, -12, F1]] as const) b.prop('papers', x, z, x, { y: y + 0.01 });
  b.prop('suitcase', 1.9, -11.6, 0.6, { y: 0.1 }); b.prop('suitcase', -3.9, -14.4, 2, { y: 0.1 }); b.prop('suitcase', -4.3, -13.8, 0.4, { y: 0.1 });
  b.prop('radiator', -11, -10.35, 0, { y: 0.1 }); b.prop('radiator', 8.6, -10.35, 0, { y: 0.1 });
  for (const [x, z, y, on] of [[-1, -14.5, 3.3, 1], [-8, -19.9, 3.3, 1], [6, -19.9, 3.3, 0], [-9.5, -14.5, 3.3, 0], [7.5, -14.5, 3.3, 1], [-2.5, -29, 3.3, 0], [-1.5, -14.5, 6.8, 0], [7.5, -15.5, 6.8, 1], [-10, -15, 6.8, 1], [-9, -25.5, 3.3, 1], [7, -25.5, 3.3, 0], [0.4, -25, 6.8, 1]] as const) {
    b.prop('strip', x, z, 0, { y, size: on });
    if (on) b.lamp(p(x, z, y - 0.15), [0.84, 0.95, 0.88], 7.5, { radius: 0.45 });
  }
  b.lamp(p(-2.5, -28.8, 2.9), [1, 0.16, 0.08], 2.2);
  b.lamp(p(7, -25.5, 2.9), [1, 0.62, 0.3], 1.6);

  // ---- Depot: steel warehouse with a mezzanine ----
  const wx0 = 18, wx1 = 37, wz0 = -28, wz1 = 4, wh = 7;
  b.span(wx0, wx1, wz0, wz1, 0, 0.05, 'concreteDark');
  const side = (x1: number, z1: number, x2: number, z2: number, doors: Opening[], high: Opening[]): void => {
    b.wall(x1, z1, x2, z2, 0, 1.15, 0.26, 'concrete', doors.map((d) => ({ ...d, y1: 1.15, frame: undefined, door: undefined })));
    b.wall(x1, z1, x2, z2, 1.15, wh - 1.15, 0.09, 'corrugated', [...doors.map((d) => ({ ...d, y0: 0, y1: d.y1 - 1.15, frame: undefined, door: undefined })), ...high.map((h) => ({ ...h, y0: h.y0 - 1.15, y1: h.y1 - 1.15 }))]);
  };
  const vent = (at: number): Opening => ({ at, w: 3, y0: 5, y1: 6.2 });
  side(wx0, wz1 - 0.13, wx0, wz0 + 0.13, [{ at: 7.8, w: 4.6, y0: 0, y1: 4 }, { at: 24, w: 1.4, y0: 0, y1: 2.35 }], [vent(14), vent(19)]);
  side(wx0, wz1, wx1, wz1, [{ at: 9.5, w: 5, y0: 0, y1: 4.2 }], [vent(3.2), vent(15.8)]);
  side(wx1, wz1 - 0.13, wx1, wz0 + 0.13, [], []); side(wx1, wz0, wx0, wz0, [], []);
  let z0 = wz0 - 0.2;
  for (const s of [-21, -13, -5, wz1 + 0.2]) {
    const last = s > 0;
    b.span(wx0 - 0.2, wx1 + 0.2, z0, last ? s : s - 0.8, wh, 0.16, 'roof');
    if (!last) { b.span(wx0 - 0.2, 23, s - 0.8, s + 0.8, wh, 0.16, 'roof'); b.span(31, wx1 + 0.2, s - 0.8, s + 0.8, wh, 0.16, 'roof'); }
    z0 = s + 0.8;
  }
  for (let z = -24; z <= 0; z += 8) for (const x of [18.3, 31.9]) b.box(x, 0, z, 0.24, wh, 0.24, 'steelDark');
  for (let z = -24; z <= 0; z += 8) b.box(27.5, wh - 0.45, z, 19, 0.4, 0.16, 'steelDark', { flags: 0 });
  // Mezzanine
  b.span(32, wx1 - 0.13, wz0 + 0.13, -10, 3, 0.2, 'steel', { surface: 'sheet' });
  b.stairs(35.6, -4.6, 0.05, 3.2, 1.6, 0.3, 0, 'steelDark');
  b.box(32.04, 3.2, -19.6, 0.06, 1.05, 14.4, 'steelDark', { flags: 5 }); b.box(33.4, 3.2, -10.05, 2.75, 1.05, 0.06, 'steelDark', { flags: 5 });
  b.prop('sandbags', 32.6, -15, Math.PI / 2, { y: 3.2, size: 2 }); b.prop('crate', 36, -20, 0.1, { y: 3.2, size: 1.1 }); b.prop('desk', 36, -25.5, Math.PI / 2, { y: 3.2 }); b.prop('monitor', 36, -25.5, Math.PI / 2, { y: 3.95 });
  b.wall(32, -18, wx1 - 0.13, -18, 0.05, 2.95, 0.14, 'plaster', [gap(1.4, 1.25)]);
  // Contents
  for (const [x, z] of [[22, -23], [22, -19.6], [22, -16.2], [26, -23], [26, -19.6], [29.4, -21], [29.4, -17.6]] as const) b.prop('shelf', x, z, 0, { y: 0.05 });
  for (const [x, z, s, yaw] of [[21, -10, 1.2, 0.1], [22.3, -10.2, 1, 0.3], [26, -11.5, 1.2, 0], [27.3, -11.4, 1.2, 0.05], [29.8, -5.2, 1.1, 0.4], [23.6, -4.4, 1.2, 0.12], [23.7, -3, 0.9, 0.5], [34, -14, 1.1, 0], [33.8, -24, 1.2, 0.2], [20, 1.6, 1.1, 0.2]] as const) b.prop('crate', x, z, yaw, { y: 0.05, size: s });
  b.prop('crate', 26.6, -11.4, 0.3, { y: 1.25, size: 0.8 }); b.prop('forklift', 30.2, -9.4, 0.6, { y: 0.05 }); b.prop('pallet', 25, -7.4, 0.2, { y: 0.05 }); b.prop('pallet', 21.4, -13.4, 1.4, { y: 0.05 });
  b.prop('barrel', 19, -14.2, 0, { y: 0.05 }); b.prop('barrel', 19.1, -13.5, 0, { y: 0.05 }); b.prop('barrel', 31, 2.6, 0, { y: 0.05 }); b.prop('tarp', 22.3, -10.2, 0.3, { y: 1.06 });
  for (const [x, z] of [[27, -20], [27, -8], [27, 0]] as const) { b.prop('strip', x, z, 0, { y: 6.2, size: 1 }); b.lamp(p(x, z, 6), [0.86, 0.94, 1], 22, { radius: 0.5 }); }
  b.prop('strip', 34.6, -21, Math.PI / 2, { y: 2.95, size: 1 }); b.lamp(p(34.6, -21, 2.8), [1, 0.78, 0.5], 3.6, { radius: 0.4 });

  // ---- Checkpoint street ----
  b.box(6, 0, 0, 3.4, 0.14, 3.6, 'concrete');
  b.wall(4.4, 1.7, 7.6, 1.7, 0.14, 2.6, 0.12, 'corrugated', [{ at: 1.6, w: 1.8, y0: 1, y1: 2, frame: 'steelDark' }]);
  b.wall(7.6, -1.7, 4.4, -1.7, 0.14, 2.6, 0.12, 'corrugated', [{ at: 1.6, w: 1.8, y0: 1, y1: 2, frame: 'steelDark' }]);
  b.wall(4.4, -1.64, 4.4, 1.64, 0.14, 2.6, 0.12, 'corrugated', [{ at: 1.64, w: 1.9, y0: 1, y1: 2, frame: 'steelDark' }]);
  b.wall(7.6, 1.64, 7.6, -1.64, 0.14, 2.6, 0.12, 'corrugated', [{ at: 1.64, w: 1.3, y0: 0, y1: 2.2, frame: 'steelDark' }]);
  b.box(6, 2.74, 0, 3.9, 0.14, 4.1, 'roof'); b.prop('desk', 5.1, 0, -Math.PI / 2, { y: 0.14 });
  for (const [x, z, yaw] of [[1.5, -3.6, 0.05], [1.4, -0.8, -0.06], [-3.6, 2.6, 0.1], [-3.4, 5.4, -0.04], [11, -3.4, 0.2], [11.2, 3.4, -0.1], [-9.5, -5, 1.5], [-12.2, -5.2, 1.6], [-1.2, 9.6, 1.45], [14.6, 2, 0.05]] as const) b.prop('barrier', x, z, yaw);
  b.prop('car', -17, -2.4, 0.5); b.prop('car', -6.2, 6.8, 1.9); b.prop('car', 11.4, 8.2, -1.25); b.prop('van', 14.6, -8, 0.16); b.prop('car', -25, 9, -0.2);
  b.prop('sandbags', -9, -7.6, 0.02, { size: 2.6 }); b.prop('sandbags', 4.2, -7.4, 0.05, { size: 2.6 }); b.prop('sandbags', -20, 4.6, 1.5, { size: 2.6 }); b.prop('sandbags', 8.4, 4.2, 0.3, { size: 2.2 });
  for (const [x, z] of [[-1.8, -6], [0.4, 3.4], [-14, 1.8], [9.2, -1.8]] as const) b.prop('cone', x, z, x);
  b.prop('sign', -0.4, -9.2, 0, { y: 2.75, text: 'DISTRICT REGISTRY' }); b.prop('sign', 17.9, -4, -Math.PI / 2, { y: 4.35, text: 'DEPOT 4' }); b.prop('sign', 6, 1.95, Math.PI, { y: 2.3, text: 'CHECKPOINT  ALL VEHICLES STOP' });

  // ---- West lot ----
  b.span(-27.5, -20.5, -30.4, -23.5, 0, 3.6, 'brick'); b.span(-27.8, -20.2, -30.7, -23.2, 3.6, 0.22, 'roof');
  b.prop('dumpster', -19, -24, 0.1); b.prop('dumpster', -16.2, -27, 1.5); b.prop('tyres', -22, -21.8, 0); b.prop('tyres', -21.2, -21.7, 0.5); b.prop('rubble', -26, -20, 0.6, { size: 2.2 }); b.prop('rubble', -18, -18, 0.2, { size: 1.6 });
  b.container(-24.5, -14.6, 0.06, 6, 'containerBlue'); b.prop('crate', -20.4, -14.2, 0.2, { size: 1.1 }); b.prop('crate', -20.3, -15.4, 0.5, { size: 0.9 }); b.prop('pallet', -18, -11.6, 0.4);
  b.prop('fence', -28.4, -8.6, 0, { size: 3 }); b.prop('fence', -25.3, -8.6, 0, { size: 3 }); b.prop('barrel', -23, -8, 0); b.prop('barrel', -22.4, -8.4, 0);

  // ---- Trailer and generator in the south-west yard ----
  b.box(-19, 1.05, 13, 12.19, 2.59, 2.44, 'containerOchre', { yaw: 0.07 }); b.box(-19, 0.85, 13, 11.6, 0.2, 1.4, 'steelDark', { yaw: 0.07 });
  for (const s of [-4.6, -3.4, 4.4]) b.box(-19 + s, 0, 13 - s * 0.07, 0.95, 0.9, 2.3, 'steelDark', { yaw: 0.07, surface: 'fabric' });
  b.prop('generator', -8.6, 15.4, 0.1); b.prop('floodlight', -5.8, 14, 2.4); b.prop('cable', -7.4, 14.8, 0.4, { y: 0.01 }); b.lamp(p(-5.8, 14, 3.3), [1, 0.93, 0.8], 30, { dir: norm({ x: 0.75, y: -0.35, z: -0.85 }), cone: 0.62, radius: 0.2, cookie: true });
  for (const [x, z, s, yaw] of [[-12, 19, 1.2, 0.1], [-10.7, 19.2, 1, 0.4], [-14, 24, 1.2, 0], [-22, 20, 1.1, 0.2], [-5, 21, 1.2, 0.3], [-3.8, 21.2, 0.9, 0.1], [-19, 27, 1.2, 0.1], [-6, 28, 1.1, 0.6]] as const) b.prop('crate', x, z, yaw, { size: s });
  b.prop('crate', -11.6, 19.1, 0.25, { y: 1.2, size: 0.8 }); b.prop('barrier', -16.6, 20.6, 0.4); b.prop('barrier', -9.4, 24.6, 1.5); b.prop('sandbags', -23.6, 16.6, 0, { size: 2.4 }); b.prop('tarp', -14, 24, 0, { y: 1.21 }); b.prop('barrel', -24.8, 26.6); b.prop('barrel', -24.2, 27.1);

  // ---- Container lot ----
  b.container(6, 14.6, 0, 12, 'containerRed'); b.container(4, 14.7, 0.03, 6, 'containerBlue', 2.59); b.container(17.2, 13.4, Math.PI / 2, 6, 'containerOchre'); b.container(26.4, 11.4, 0, 12, 'containerBlue');
  b.container(11.4, 21, Math.PI / 2 + 0.04, 6, 'containerRed'); b.openContainer(19.4, 21, 0.02, 'containerOchre'); b.container(30, 20.6, Math.PI / 2, 12, 'containerRed'); b.container(30, 23.4, Math.PI / 2, 6, 'containerBlue', 2.59);
  b.container(3, 28.4, 0, 12, 'containerBlue'); b.container(21, 28.4, 0.05, 6, 'containerRed'); b.container(34.8, 14.4, Math.PI / 2, 6, 'containerOchre');
  for (const [x, z, s, yaw] of [[14, 17.4, 1.1, 0.2], [23.6, 17.4, 1.2, 0.1], [24.8, 17.6, 1, 0.5], [15, 26, 1.2, 0], [25.6, 25, 1.1, 0.3], [6.4, 19.2, 1.2, 0.1], [33.6, 28.4, 1.2, 0.2]] as const) b.prop('crate', x, z, yaw, { size: s });
  b.prop('barrier', 0.4, 20.4, 0.1); b.prop('barrier', 13.6, 10, 1.5); b.prop('pallet', 7.8, 24.4, 0.4); b.prop('pallet', 7.8, 24.4, 0.6, { y: 0.14 }); b.prop('barrel', 26.4, 21); b.prop('barrel', 26.9, 21.6); b.prop('barrel', 14.4, 23.4); b.prop('tyres', 9.4, 25.2);

  // ---- Street lamps: a few still run off the generator ----
  for (const [x, z, yaw, on] of [[-22, 6.6, 0, 1], [0, 11.4, 0, 0], [15.4, 5.8, 0, 1], [-15, -8.6, Math.PI, 0], [14.8, -15, Math.PI / 2, 1], [24, 15.2, 0, 1], [-1, 23.6, Math.PI, 1]] as const) {
    b.prop('lamp', x, z, yaw, { size: on });
    if (on) b.lamp({ x: x - Math.sin(yaw) * 1.1, y: 4.7, z: z - Math.cos(yaw) * 1.1 }, [1, 0.6, 0.24], 17, { dir: p(0, 0, -1), cone: 1.25, radius: 0.2 });
  }
  for (const [x, z] of [[-29, -16], [-15.4, -30.6], [13.4, -20], [16.4, -26], [-26, 30.4], [-1, 30.8], [36, 8], [13, 31], [-10, 30.8], [-29.2, 4], [13.2, -28]] as const) b.prop('weeds', x, z, x);
  for (const [x, z] of [[-12, 0], [3, 7], [-2, -7.6], [12, 14], [22, 7.4], [-17, 8]] as const) b.prop('papers', x, z, z, { y: 0.008 });
  b.prop('suitcase', -5, -8.6, 0.3); b.prop('suitcase', 2.4, 5.2, 1.4); b.prop('pipe', 12.4, -24, 0, { y: 0 });

  const weapons: WeaponSpot[] = [
    { weapon: 'ar6', pos: p(-34.5, 30.6, 0.86), yaw: 1.62, spareMags: 4 }, { weapon: 'vesk9', pos: p(-33.4, 30.6, 0.86), yaw: 1.5, spareMags: 4 },
    { weapon: 'brack12', pos: p(-31, 30.6, 0.86), yaw: 1.55, spareMags: 18 }, { weapon: 'tarnp9', pos: p(-29.9, 30.6, 0.84), yaw: 1.8, spareMags: 1 },
  ];
  const stations: StationDef[] = [
    { id: 'ammo', kind: 'ammo', pos: p(-36.9, 27.6, 0.55) }, { id: 'medical', kind: 'medical', pos: p(-37.4, 24.6, 1.45) },
    { id: 'armour', kind: 'armour', pos: p(-37.2, 22.2, 1.2) }, { id: 'board', kind: 'board', pos: p(-28.2, 30.8, 1.4) }, { id: 'leave', kind: 'leave', pos: p(-36.4, 19.4, 0.3) },
  ];

  return {
    id: 'yard', name: 'Checkpoint yard', bounds: { minX: -38, maxX: 38, minZ: -32, maxZ: 32 },
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, weapons, stations,
    spawn: { pos: p(-31.5, 26, 0.05), yaw: Math.PI },
    groups: [
      { squad: 'street', members: [{ tier: 'guard' }, { tier: 'guard' }, { tier: 'guard' }], routes: [
        [p(-10.6, 3.4), p(-1, 0.6), p(9.4, -5.4), p(-6, -8)], [p(14, 11), p(1, 9.6), p(-12, 9.4), p(-13, 5)], [p(-21, -10), p(-23, 2), p(-13.6, 7.6)], [p(-14, 17), p(-4, 17.4), p(-6, 24.4), p(-17, 23)],
      ] },
      { squad: 'registry', members: [{ tier: 'soldier' }, { tier: 'soldier' }], routes: [
        [p(-1, -11.4, 0.1), p(-9.6, -19.9, 0.1), p(8, -19.9, 0.1)], [p(-9, -12, F1), p(0.6, -11.6, F1), p(8.4, -12, F1)], [p(-1, -8.4), p(12.6, -8.6), p(14.6, -18), p(13.6, -9)],
      ] },
      { squad: 'depot', members: [{ tier: 'soldier' }, { tier: 'soldier' }, { tier: 'guard' }], routes: [
        [p(20.4, -4.4, 0.05), p(27.6, 1.8, 0.05), p(28, -13.4, 0.05), p(20.2, -21, 0.05)], [p(33.4, -13, 3.2), p(33.6, -25, 3.2)], [p(14.6, 20.4), p(22.6, 24.6), p(27, 15), p(14, 12.4)], [p(27.4, 7), p(33, 9), p(21.4, 8.4)],
      ] },
    ],
    sun: { dir: norm({ x: 0.74, y: -0.4, z: -0.5 }), color: [1, 0.6, 0.34], power: 3.4 },
    sky: { zenith: [0.1, 0.17, 0.3], horizon: [0.52, 0.44, 0.4], ground: [0.05, 0.05, 0.05], power: 0.85 },
    fog: { color: [0.25, 0.25, 0.275], density: 0.0118 },
  };
}
