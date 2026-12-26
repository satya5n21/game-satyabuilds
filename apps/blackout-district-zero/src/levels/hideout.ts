import type { V3 } from '../core/math.ts';
import { LevelBuilder, type Opening } from './builder.ts';
import type { LevelDef } from './types.ts';

const p = (x: number, z: number, y = 0): V3 => ({ x, y, z });
const gap = (at: number, w: number, y1 = 2.35): Opening => ({ at, w, y0: 0, y1, frame: 'steelDark' });

/** The old civil defence shelter the player works from: an operations room, a store and a bunk corner. */
export function buildHideout(): LevelDef {
  const b = new LevelBuilder(), H = 3, warm: [number, number, number] = [1, 0.74, 0.46], cold: [number, number, number] = [0.84, 0.95, 0.9], E = Math.PI / 2;
  b.span(-10.2, 10.2, -6.2, 7.2, -0.3, 0.3, 'concreteDark', { texels: 5 }); b.span(-10.2, 10.2, -6.2, 7.2, H, 0.3, 'concreteDark', { texels: 4 });
  b.wall(-10, -6, 10, -6, 0, H, 0.3, 'concrete'); b.wall(-10, 7, 10, 7, 0, H, 0.3, 'concrete'); b.wall(-10, -5.85, -10, 6.85, 0, H, 0.3, 'concrete'); b.wall(10, -5.85, 10, 6.85, 0, H, 0.3, 'concrete');
  // Store on the east side, bunk corner in the south-west
  b.wall(3.2, -5.85, 3.2, 6.85, 0, H, 0.2, 'plasterGreen', [gap(5.4, 1.8, 2.45)]); b.wall(-9.85, 2.6, -3.4, 2.6, 0, H, 0.16, 'plaster', [gap(4.8, 1.3)]);
  for (const x of [-6.6, -0.2, 6.4]) b.box(x, H - 0.24, 0.5, 0.24, 0.24, 12.6, 'steelDark', { flags: 0 });
  for (const z of [-5.5, 6.5]) b.box(0, H - 0.5, z, 19.6, 0.14, 0.14, 'steel', { flags: 0 });
  // Operations room
  b.prop('board', -3, -5.6, Math.PI); b.prop('corkboard', -6.6, -5.82, Math.PI, { y: 1.55 }); b.prop('mapTable', -4.6, -1.4, 0.04);
  b.prop('desk', -0.4, -5.2, Math.PI); b.prop('phone', -0.7, -5.1, Math.PI, { y: 0.755 }); b.prop('monitor', 0.1, -5.2, Math.PI, { y: 0.755 }); b.prop('chair', -0.4, -4.2, 3.4);
  b.prop('cabinet', -9.6, -3.2, -E); b.prop('cabinet', -9.6, -2.2, -E); b.prop('papers', -5.2, -3.4, 0.4, { y: 0.006 }); b.prop('cable', -1.6, -3, 0.8, { y: 0.004 });
  b.prop('blastDoor', -9.75, 0.6, -E); b.prop('barrel', -9.4, -4.9); b.prop('crate', -9.3, -5.2, 0.1, { size: 0.8, y: 0.9, solid: false });
  b.prop('sofa', 1.2, 6.4, 0); b.prop('table', 0.9, 4.8, 0.05, { size: 1.4 }); b.prop('radiator', -1.6, 6.7, 0); b.prop('crate', -2.6, 6.2, 0.3, { size: 0.8 });
  // Bunk corner
  b.prop('bunk', -9.1, 5.6, 0); b.prop('bunk', -7.2, 5.6, 0); b.prop('medBox', -9.8, 3.6, -E, { y: 1.1 }); b.prop('locker', -5.2, 6.5, 0); b.prop('suitcase', -6.2, 4, 0.7);
  // Store
  b.prop('stash', 9.5, -2.6, -E + Math.PI); b.prop('stash', 9.5, 0.3, E); b.prop('desk', 6.6, 6.2, 0);
  b.prop('monitor', 6.6, 6.2, 0.1, { y: 0.755 }); b.prop('phone', 6.1, 6.1, 0.2, { y: 0.755 }); b.prop('ammoBox', 4.2, -5.3, 0.05); b.prop('ammoBox', 5.4, -5.3, -0.04); b.prop('armourRack', 7, -5.2, Math.PI); b.prop('shelf', 9.3, 4.8, 0); b.prop('toolChest', 3.8, 3.4, -E); b.prop('desk', 3.85, 2.05, -E); b.prop('crate', 4, 5.8, 0.2, { size: 0.9 }); b.prop('crate', 3.9, 5.9, 0.5, { y: 0.9, size: 0.6 }); b.prop('pallet', 6.4, 2.6, 0.2); b.prop('duffel', 6.3, 2.6, 0.6, { y: 0.14 });
  for (const [x, z, c, k] of [[-4.6, -1.4, warm, 11], [-0.6, -4.6, warm, 6], [0.8, 4.6, warm, 6.5], [6.6, -2, cold, 11], [6.6, 4.2, cold, 8], [-7.4, 4.8, warm, 5]] as const) { b.prop('strip', x, z, x < 3 ? E : 0, { y: H - 0.3, size: 1 }); b.lamp(p(x, z, H - 0.45), [...c], k, { radius: 0.45 }); }
  b.lamp(p(-9.2, 0.6, 2.7), [1, 0.22, 0.1], 1.7); b.prop('sign', -9.82, 0.6, E, { y: 2.8, text: 'SHELTER 9' });
  return {
    id: 'hideout', name: 'Shelter 9', bounds: { minX: -10, maxX: 10, minZ: -6, maxZ: 7 }, safe: true, probeLayers: 3,
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, weapons: [], groups: [],
    stations: [
      { id: 'missions', kind: 'missions', pos: p(-3, -5.5, 1.35) }, { id: 'missions2', kind: 'missions', pos: p(-0.7, -5, 0.9) }, { id: 'deploy', kind: 'deploy', pos: p(-9.55, 0.6, 1.3) },
      { id: 'stash', kind: 'stash', pos: p(9.1, -2.6, 1.2) }, { id: 'stash2', kind: 'stash', pos: p(9.1, 0.3, 1.2) }, { id: 'supplier', kind: 'supplier', pos: p(6.4, 5.9, 0.95) }, { id: 'range', kind: 'range', pos: p(7, -4.88, 1.2) },
      { id: 'archive', kind: 'archive', pos: p(-4.6, -1.4, 0.95) }, { id: 'archive2', kind: 'archive', pos: p(-9.3, -2.7, 1.1) }, { id: 'workshop', kind: 'workshop', pos: p(4, 2.2, 0.95) }, { id: 'clinic', kind: 'clinic', pos: p(-9.55, 3.6, 1.3) },
    ],
    spawn: { pos: p(-6.4, 0.9), yaw: -0.9 },
    sun: { dir: { x: 0, y: -1, z: 0 }, color: [1, 1, 1], power: 0 },
    sky: { zenith: [0, 0, 0], horizon: [0.02, 0.02, 0.02], ground: [0, 0, 0], power: 0.4 },
    fog: { color: [0.02, 0.02, 0.02], density: 0.004 },
  };
}
