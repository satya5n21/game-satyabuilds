import { Rng } from '../core/rng.ts';
import { norm } from '../core/math.ts';
import { SUNS } from '../data/conditions.ts';
import { FACE, LevelBuilder } from './builder.ts';
import { E, N, S, W, door, gap, p, strip, win } from './parts.ts';
import type { GroupDef, LevelDef, PlaceDef } from './types.ts';

/** Forest Outskirts: Hollow Road's woods west of Downtown. Ferry Road runs from the gate to the river checkpoint. */
export function buildForest(): LevelDef {
  const b = new LevelBuilder('f'), r = new Rng(311), X0 = -156, X1 = -56, warm: [number, number, number] = [1, 0.72, 0.42];

  // ---- Ground, road and tracks ----
  b.span(X0 - 2, X1, -49, 49, -1, 1, 'grass', { texels: 1.5, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz | FACE.ny });
  const flat = { texels: 2, skip: FACE.px | FACE.nx | FACE.pz | FACE.nz };
  b.span(-92, X1, -3.8, 3.8, 0, 0.03, 'asphalt', flat); b.box(-99.6, 0, 8, 24.6, 0.026, 7.6, 'asphalt', { ...flat, yaw: Math.atan2(-16, -17) + Math.PI }); b.span(X0, -107, 12.2, 19.8, 0, 0.03, 'asphalt', flat);
  b.span(-104, -86, -26, -4, 0, 0.022, 'gravel', flat); b.span(-92, -70, 14, 22, 0, 0.018, 'gravel', flat); b.span(-84, -78, 3.4, 15, 0, 0.018, 'dirt', flat); b.span(-137, -132, -25, 12.4, 0, 0.018, 'dirt', flat); b.span(-140, -128, 19.6, 44, 0, 0.018, 'dirt', flat); b.span(-124, -104, 24, 42, 0, 0.018, 'dirt', flat); b.span(-117, -112, 19.6, 24.4, 0, 0.018, 'dirt', flat);

  // Rock walls around the valley
  const cliff = (x: number, z: number, along: boolean): void => { const h = r.range(3.2, 5.4); b.box(x, -0.2, z, along ? 6.6 : r.range(2.6, 4), h, along ? r.range(2.6, 4) : 6.6, 'rock', { yaw: r.range(-0.22, 0.22), texels: 1 }); };
  for (let x = X0; x <= X1 - 2; x += 5) { cliff(x, -49, true); cliff(x, 49, true); }
  for (let z = -46; z <= 47; z += 5) if (z < 9 || z > 22) cliff(X0 - 1, z, false);
  b.collider(X0 - 1.2, 0, 16, 0.4, 6, 14, 'steel', 0, 1);

  // ---- Cordon post 3, where Ferry Road meets the city ----
  b.wall(-72, 5.4, -67.6, 5.4, 0, 2.6, 0.16, 'plaster', [{ at: 2.2, w: 2.6, y0: 1, y1: 2.1, glass: true, frame: 'steelDark' }]); b.wall(-72, 9.6, -67.6, 9.6, 0, 2.6, 0.16, 'plaster'); b.wall(-72, 5.48, -72, 9.52, 0, 2.6, 0.16, 'plaster', [win(2, 1, 2.1, 1.4)]); b.wall(-67.6, 5.48, -67.6, 9.52, 0, 2.6, 0.16, 'plaster', [door(2.1, 'steel', -1.6, true)]);
  b.span(-72.4, -67.2, 5, 10, 2.6, 0.18, 'roof', { texels: 3 }); b.span(-71.9, -67.7, 5.5, 9.5, 0, 0.05, 'tile'); b.loot('desk', -70, 6.1, S, { y: 0.05 }); b.loot('locker', -71.5, 8.7, W, { y: 0.05 }); strip(b, -69.8, 7.5, 2.45, 5);
  for (const [x, z, y] of [[-64.6, -2.4, 0], [-68.2, 2.4, 0.1], [-73, -2.2, 0.05], [-76.4, 2.6, 0]] as const) b.prop('barrier', x, z, y);
  b.prop('sandbags', -74.4, -5.2, E, { size: 2.6 }); b.prop('sandbags', -63, 5, 0.1, { size: 2.6 }); b.prop('floodlight', -66.4, 6.2, 0.8); b.lamp(p(-66.4, 5.6, 3.3), [1, 0.93, 0.8], 24, { dir: norm({ x: -0.75, y: -0.42, z: -0.5 }), cone: 0.75, radius: 0.2, cookie: true }); b.loot('ammoBox', -65.4, 8.6, 0.2); b.prop('tent', -62.6, 11, 0.1); b.loot('duffel', -62.4, 11.4, 0.6); b.prop('truck', -80.2, -1.6, 1.3); b.prop('sign', -68.6, 4.66, N, { y: 2.3, text: 'CORDON POST 3' }); b.prop('table', -64, 13.6, 0.2, { size: 1.6 });
  b.lootCar(-86.4, 2, 1.7); b.prop('car', -61, 1.6, 1.4);

  // ---- Low Road Fuel ----
  for (const x of [-101, -91]) for (const z of [-13.4, -6.8]) b.box(x, 0, z, 0.36, 4.3, 0.36, 'steel', { texels: 2 });
  b.span(-103, -89, -15, -5.4, 4.3, 0.5, 'corrugated', { texels: 2 }); for (const x of [-99, -93]) { b.box(x, 0, -10, 1.2, 0.16, 4.6, 'concrete', { texels: 2 }); b.prop('fuelPump', x, -11.2, E, { y: 0.16 }); b.prop('fuelPump', x, -8.8, E, { y: 0.16 }); }
  for (const x of [-98.6, -93.4]) { b.prop('strip', x, -10, S, { y: 4.26, size: x < -95 ? 1 : 0 }); } b.lamp(p(-98.6, -10, 4), [0.9, 0.97, 0.9], 13, { radius: 0.4 });
  const T = { x0: -102, x1: -88, z0: -27, z1: -17.6 };
  b.wall(T.x0, T.z1, T.x1, T.z1, 0, 3.3, 0.26, 'brick', [{ at: 3.4, w: 4, y0: 0.6, y1: 2.6, glass: true, frame: 'steelDark' }, { at: 7.4, w: 1.4, y0: 0, y1: 2.4, frame: 'steelDark', door: { mat: 'wood', swing: -1.6, open: true } }, { at: 11, w: 3.4, y0: 0.6, y1: 2.6, glass: true, frame: 'steelDark' }]);
  b.wall(T.x0, T.z0, T.x1, T.z0, 0, 3.3, 0.26, 'brick', [door(11.6, 'steel', 1.6)]); b.wall(T.x0, T.z0 + 0.13, T.x0, T.z1 - 0.13, 0, 3.3, 0.26, 'brick', [win(4.6, 1.4, 2.4, 1.2)]); b.wall(T.x1, T.z0 + 0.13, T.x1, T.z1 - 0.13, 0, 3.3, 0.26, 'brick', [win(6.6, 1.2, 2.4, 1.4)]);
  b.wall(T.x0 + 0.13, -23, T.x1 - 0.13, -23, 0, 3.3, 0.14, 'plaster', [gap(9.4, 1.3)]); b.wall(-94.4, -26.87, -94.4, -23.07, 0, 3.3, 0.14, 'plaster', [gap(2, 1.2)]);
  b.span(T.x0 - 0.3, T.x1 + 0.3, T.z0 - 0.3, T.z1 + 0.3, 3.3, 0.3, 'roof', { texels: 2 }); b.span(T.x0 + 0.1, T.x1 - 0.1, T.z0 + 0.1, T.z1 - 0.1, 0, 0.04, 'tile', { texels: 3 });
  b.prop('counter', -90.2, -20.4, E, { size: 3 }); b.loot('register', -90.2, -20.8, W, { y: 1.02 }); for (const x of [-100, -97.4]) b.prop('rack', x, -20.4, E, { size: 3 }); b.loot('fridge', -101.4, -22.5, W); b.prop('fridge', -88.6, -22.4, E); b.loot('safe', -101.4, -26.4, N); b.prop('desk', -99, -26.4, N); b.loot('crate', -96, -26, 0.2, { size: 1 }); b.loot('toolChest', -89, -24, E); b.prop('table', -92.6, -26.2, 0, { size: 1.6 }); strip(b, -96, -20.4, 3.2, 8); strip(b, -98, -25, 3.2, 0); strip(b, -91, -25, 3.2, 5, warm);
  b.prop('sign', -95, -17.35, S + Math.PI * 0, { y: 2.95, text: 'LOW ROAD FUEL' }); b.lootCar(-96.2, -8.6, 0.05); b.prop('van', -104.4, -13, 0.3); b.prop('drums', -103.4, -24, 0); b.prop('tyres', -87, -18.6); b.prop('tyres', -86.6, -19.5); b.prop('dumpster', -86.8, -24.6, E); b.prop('barrel', -87, -9);

  // ---- Low Wood lodge ----
  const L = { x0: -142, x1: -129, z0: -36, z1: -26 };
  b.wall(L.x0, L.z1, L.x1, L.z1, 0.2, 2.9, 0.28, 'logs', [win(3, 0.9, 2.1), door(6.6, 'wood', -1.6), win(10.4, 0.9, 2.1)]); b.wall(L.x0, L.z0, L.x1, L.z0, 0.2, 2.9, 0.28, 'logs', [win(3.4, 0.9, 2.1), door(10.6, 'wood', 1.6)]); b.wall(L.x0, L.z0 + 0.14, L.x0, L.z1 - 0.14, 0.2, 2.9, 0.28, 'logs', [win(5, 0.9, 2.1)]); b.wall(L.x1, L.z0 + 0.14, L.x1, L.z1 - 0.14, 0.2, 2.9, 0.28, 'logs', [win(6.6, 0.9, 2.1)]);
  b.wall(-134.4, L.z0 + 0.14, -134.4, L.z1 - 0.14, 0.2, 2.9, 0.16, 'wood', [gap(6.4, 1.3)]); b.span(L.x0 - 0.2, L.x1 + 0.2, L.z0 - 0.2, L.z1 + 3, 0, 0.2, 'wood', { texels: 3 });
  for (let i = 0; i < 5; i++) b.span(L.x0 - 0.7, L.x1 + 0.7, L.z0 - 0.8 + i * 1.15, L.z1 + 0.8 - i * 1.15, 3.1 + i * 0.36, 0.36, 'roof', { texels: 2, skip: i ? FACE.ny : 0 }); b.span(L.x0 - 0.7, L.x1 + 0.7, L.z1 + 0.8, L.z1 + 3.3, 2.96, 0.14, 'wood', { texels: 2 }); for (const x of [-142, -137.6, -133.4, -129]) b.box(x, 0.2, L.z1 + 2.8, 0.2, 2.8, 0.2, 'wood');
  const l = 0.2; b.prop('bench', -139.4, L.z1 + 0.6, N, { y: l }); b.prop('table', -138.6, -31, 0.1, { y: l, size: 1.8 }); b.prop('chair', -137.6, -30.2, 2, { y: l }); b.prop('stove', -141.4, -33, W, { y: l }); b.loot('fridge', -141.4, -34.8, W, { y: l }); b.prop('sofa', -139.4, -26.8, S, { y: l }); b.loot('cabinet', -135, -34.9, E, { y: l }); b.loot('dresser', -129.6, -34, E, { y: l }); b.prop('bunk', -130, -28, S, { y: l }); b.prop('bunk', -131.8, -28, S, { y: l }); b.prop('desk', -133.9, -32.8, W, { y: l }); b.loot('locker', -133.6, -35.6, N, { y: l }); b.loot('medBox', -141.8, -28.6, W, { y: l + 1.1 });
  b.lamp(p(-138, -31, 2.7), warm, 7, { radius: 0.3 }); b.prop('strip', -138, -31, S, { y: 2.9, size: 1 }); b.lamp(p(-131.6, -31, 2.7), warm, 3.4, { radius: 0.3 }); b.prop('log', -126, -30, 0.4); b.prop('log', -125.6, -28.9, 0.5, { size: 2.6 }); b.loot('crate', -127.4, -35, 0.3, { size: 0.9 }); b.lootCar(-134.6, -20.4, 0.2); b.prop('sign', -135.4, L.z1 + 0.18, S + 0, { y: 2.72, text: 'LOW WOOD LODGE' });

  // ---- Hale farm ----
  const F = { x0: -90, x1: -76, z0: 23, z1: 39 };
  b.wall(F.x0, F.z0, F.x1, F.z0, 0, 5.4, 0.2, 'wood', [{ at: 7, w: 3.6, y0: 0, y1: 3.2, frame: 'wood' }], { texels: 3 }); b.wall(F.x0, F.z1, F.x1, F.z1, 0, 5.4, 0.2, 'wood', [{ at: 4, w: 2.4, y0: 0, y1: 2.8, frame: 'wood' }, { at: 10, w: 1.6, y0: 3.6, y1: 4.8 }], { texels: 3 }); b.wall(F.x0, F.z0 + 0.1, F.x0, F.z1 - 0.1, 0, 5.4, 0.2, 'wood', [{ at: 5, w: 1.4, y0: 1.2, y1: 2.2 }, { at: 12, w: 1.2, y0: 3.6, y1: 4.6 }], { texels: 3 }); b.wall(F.x1, F.z0 + 0.1, F.x1, F.z1 - 0.1, 0, 5.4, 0.2, 'wood', [door(9, 'wood', 1.6)], { texels: 3 });
  for (let i = 0; i < 6; i++) b.span(F.x0 - 0.6 + i * 1.35, F.x1 + 0.6 - i * 1.35, F.z0 - 0.6, F.z1 + 0.6, 5.4 + i * 0.42, 0.42, 'corrugated', { texels: 1.5, skip: i ? FACE.ny : 0 });
  b.span(F.x0 + 0.1, F.x1 - 0.1, F.z0 + 0.1, F.z1 - 0.1, 0, 0.03, 'dirt', { texels: 3 }); b.span(-89.9, -76.1, 32, 38.9, 2.7, 0.18, 'wood', { texels: 3 }); b.wall(-86.4, 32.05, -76.1, 32.05, 2.88, 0.9, 0.08, 'wood'); for (const x of [-86, -80]) b.box(x, 0, 32.2, 0.24, 2.7, 0.24, 'wood');
  b.stairs(-88.6, 27.6, 0, 2.88, 1.7, 0.275, N, 'wood');
  for (const [x, z, y, s, a] of [[-78, 25, 0, 1.3, 0.1], [-78.1, 26.4, 0, 1.2, 0.3], [-77.9, 25.6, 1.3, 1, 0.2], [-84.6, 37.4, 0, 1.3, 0.1], [-79, 37.6, 2.88, 1.2, 0.2], [-80.4, 37.7, 2.88, 1.1, 0]] as const) b.prop('crate', x, z, a, { y, size: s });
  b.loot('crate', -77.4, 34.4, 0.2, { size: 1.1 }); b.loot('toolChest', -89.4, 36, W); b.loot('duffel', -84, 36.6, 0.7, { y: 2.88 }); b.prop('table', -82, 34.4, 0, { y: 2.88, size: 1.8 }); b.prop('bunk', -87.6, 37.6, S, { y: 2.88 }); b.prop('generator', -86.8, 25, E); b.prop('cable', -85, 27, 1); b.prop('pallet', -82, 29, 0.2); b.lamp(p(-83, 28, 4.6), warm, 9, { radius: 0.3 }); b.lamp(p(-83, 36, 2.4), warm, 4, { radius: 0.3 }); b.prop('forklift', -79, 29.6, 2.4);
  const H = { x0: -72, x1: -60, z0: 30, z1: 40 };
  b.wall(H.x0, H.z0, H.x1, H.z0, 0.15, 2.9, 0.26, 'plaster', [win(2.6, 0.9, 2.1), door(5.4, 'wood', 1.6), win(9, 0.9, 2.1)]); b.wall(H.x0, H.z1, H.x1, H.z1, 0.15, 2.9, 0.26, 'plaster', [win(3, 0.9, 2.1), door(9.4, 'wood', -1.6)]); b.wall(H.x0, H.z0 + 0.13, H.x0, H.z1 - 0.13, 0.15, 2.9, 0.26, 'plaster', [win(5, 0.9, 2.1)]); b.wall(H.x1, H.z0 + 0.13, H.x1, H.z1 - 0.13, 0.15, 2.9, 0.26, 'plaster', [win(4, 0.9, 2.1)]);
  b.wall(-65.4, H.z0 + 0.13, -65.4, H.z1 - 0.13, 0.15, 2.9, 0.14, 'plasterGreen', [gap(7, 1.2)]); b.span(H.x0 - 0.1, H.x1 + 0.1, H.z0 - 0.1, H.z1 + 0.1, 0, 0.15, 'wood', { texels: 3 }); for (let i = 0; i < 5; i++) b.span(H.x0 - 0.6, H.x1 + 0.6, H.z0 - 0.7 + i * 1.15, H.z1 + 0.7 - i * 1.15, 3.05 + i * 0.38, 0.38, 'roof', { texels: 2, skip: i ? FACE.ny : 0 });
  const h = 0.15; b.prop('table', -69.4, 34.6, 0.1, { y: h, size: 1.6 }); b.prop('chair', -70.4, 34, 1, { y: h }); b.prop('stove', -71.4, 38.4, W, { y: h }); b.loot('fridge', -71.4, 37.4, W, { y: h }); b.prop('sofa', -66.4, 38, E, { y: h }); b.loot('dresser', -60.6, 36.6, E, { y: h }); b.prop('bed', -61.4, 32, S + N, { y: h }); b.loot('dresser', -64.9, 32, W, { y: h }); b.loot('suitcase', -63.4, 34.4, 0.4, { y: h }); b.lamp(p(-69, 35, 2.7), warm, 6, { radius: 0.3 }); b.prop('strip', -69, 35, S, { y: 2.95, size: 1 });
  b.prop('fence', -74.6, 41.5, E, { size: 4 }); b.prop('fence', -66, 27.6, 0.02, { size: 5 }); b.prop('waterTank', -73.8, 27.4, 0.2); b.prop('van', -70.6, 24.4, 1.2); b.prop('sign', -83, 22.85, N, { y: 3.5, text: 'HALE FARM' });

  // ---- Relay mast 7 ----
  b.prop('mast', -145.6, 33, 0.3); b.wall(-137.6, 37, -131.6, 37, 0, 2.7, 0.24, 'brick', [door(1.6, 'steel', 1.6), win(4.2, 1.2, 2.1, 1.2)]); b.wall(-137.6, 42.4, -131.6, 42.4, 0, 2.7, 0.24, 'brick'); b.wall(-137.6, 37.12, -137.6, 42.28, 0, 2.7, 0.24, 'brick', [win(2.7, 1.2, 2.1, 1.2)]); b.wall(-131.6, 37.12, -131.6, 42.28, 0, 2.7, 0.24, 'brick'); b.span(-137.9, -131.3, 36.7, 42.7, 2.7, 0.24, 'roof'); b.span(-137.5, -131.7, 37.1, 42.3, 0, 0.04, 'tile');
  b.prop('desk', -134.6, 41.7, S); b.prop('monitor', -134.2, 41.7, S, { y: 0.755 }); b.loot('locker', -132.1, 39, E); b.loot('cabinet', -137, 41.4, W); b.prop('serverRack', -132.2, 41.6, E); b.prop('generator', -140.4, 41, 0); strip(b, -134.6, 39.7, 2.55, 6);
  for (const [x, z, y, s] of [[-149, 28.4, 0, 5], [-143.6, 28.4, 0, 4], [-151, 31, E, 5], [-151, 37, E, 5], [-147, 40.4, 0, 6]] as const) b.prop('fence', x, z, y, { size: s }); b.prop('table', -142.4, 36.6, 0.3, { size: 1.6 }); b.loot('crate', -140.2, 30.4, 0.3, { size: 1 }); b.prop('drums', -148.6, 36.6, 0.2); b.prop('sign', -134.6, 36.85, N, { y: 2.45, text: 'RELAY MAST 7' });

  // ---- Hollow Road camp ----
  b.prop('campfire', -114, 33); b.lamp(p(-114, 33, 0.7), [1, 0.45, 0.14], 7, { radius: 0.35 }); b.prop('log', -114, 35.2, 0.1); b.prop('log', -116.2, 32.4, 1.4, { size: 2.6 }); b.prop('log', -111.8, 32.2, 1.8, { size: 2.6 }); b.prop('tent', -121.4, 30, W); b.prop('tent', -121, 36.6, W + 0.2); b.prop('tent', -108.4, 38.8, 2.6); b.prop('truck', -106.6, 29.6, 0.25); b.prop('van', -119.6, 24.6, 1.4);
  b.prop('bunk', -121.8, 30, S); b.loot('duffel', -120.6, 36.6, 0.8); b.loot('crate', -110.4, 41.2, 0.1, { size: 1.2 }); b.loot('crate', -111.8, 41.4, 0.4, { size: 0.9 }); b.loot('ammoBox', -104, 34.4, E); b.prop('table', -117.6, 38.8, 0.1, { size: 1.8 }); b.prop('table', -109.6, 34.8, 1.4, { size: 1.6 }); b.loot('suitcase', -106.4, 36.4, 1.2); b.loot('suitcase', -118.8, 41, 2); b.prop('tarp', -104.2, 37.2, 0.3); b.prop('drums', -103.6, 26.2, 0.2); b.prop('sandbags', -113.6, 24.8, 0.1, { size: 2.6 }); b.prop('sandbags', -123.4, 33.4, E, { size: 2.4 });

  // ---- Ferry Road and the river checkpoint ----
  b.prop('bus', -118, 14.4, 1.75); b.lootCar(-128.6, 17.6, 1.4); b.prop('car', -110.6, 17.8, -1.2); b.lootCar(-101, 10.6, 2.5); b.prop('van', -141, 14.6, 1.6); b.prop('barrier', -147, 13.6, 0.1); b.prop('barrier', -147.2, 18.2, 0); b.prop('barrier', -154.6, 13.6, 0); b.prop('barrier', -154.6, 16.4, 0); b.prop('barrier', -154.7, 19, 0); b.prop('truck', -153, 22.4, 1.6, { solid: true }); b.prop('sandbags', -143.6, 11.2, 0.1, { size: 2.4 }); b.prop('cone', -146, 15.6); b.prop('cone', -106, 14.4); b.loot('suitcase', -124, 13.2, 0.4); b.prop('suitcase', -123, 12.8, 1.4); b.prop('papers', -121, 17.6, 0.4, { y: 0.036 }); b.prop('sign', -148.4, 10.6, E, { y: 1.9, text: 'FERRY CLOSED' }); b.prop('fence', -148.6, 9.2, 0, { size: 3 });
  // Logging camp in the north
  b.prop('log', -112, -36, 0.05, { size: 4.4 }); b.prop('log', -112, -35.3, 0.05, { size: 4.4 }); b.prop('log', -112.1, -35.65, 0.05, { size: 4.2, y: 0.46 }); b.prop('truck', -117.4, -33.6, 0.4); b.loot('toolChest', -108.6, -37.6, 0.2); b.prop('table', -110, -31.6, 0.3, { size: 1.6 }); b.loot('crate', -120.6, -38.4, 0.5, { size: 1 }); b.prop('generator', -72.4, -38.6, 0.4); b.loot('duffel', -70, -36.4, 1); b.prop('tent', -76, -35.6, 0.6); b.prop('campfire', -73, -34);

  // ---- Trees, rocks and bushes, kept away from everything built ----
  const clear: [number, number, number, number][] = [
    [-92, -56, -6, 6], [-112, -88, -3, 19], [-156, -106, 10, 22], [-106, -84, -29, 0], [-145, -126, -39, -20], [-137.4, -131.6, -20, 12], [-93, -58, 20, 43], [-85.6, -76.4, 2, 24], [-153, -129, 20, 44], [-125, -102, 21, 43], [-74, -60, 3, 16], [-122, -106, -41, -29], [-79, -67, -41, -31],
    [-65, -56, -49, -38], [-116, -108, -49, -40], [-155, -146, 40, 48], [-68, -60, 42, 49], [-93, -83, -49, -42],
  ];
  const free = (x: number, z: number, m: number): boolean => clear.every(([a, c, d, e]) => x < a - m || x > c + m || z < d - m || z > e + m), taken: [number, number][] = [];
  const scatter = (n: number, space: number, m: number, put: (x: number, z: number) => void): void => { for (let i = 0, t = 0; i < n && t < 6000; t++) { const x = r.range(X0 + 3, X1 - 3), z = r.range(-46, 46); if (!free(x, z, m) || taken.some(([a, c]) => Math.hypot(a - x, c - z) < space)) continue; taken.push([x, z]); put(x, z); i++; } };
  scatter(26, 3.4, 0.4, (x, z) => b.prop('rock', x, z, r.range(0, 6), { size: r.range(1.3, 2.9) }));
  scatter(118, 2.9, -0.4, (x, z) => b.prop('pine', x, z, r.range(0, 6)));
  scatter(46, 1.9, -0.8, (x, z) => b.prop('bush', x, z, r.range(0, 6), { size: r.range(1.4, 2.3) }));
  scatter(10, 3, 0.4, (x, z) => b.prop('log', x, z, r.range(0, 3), { size: r.range(2.4, 4) }));
  scatter(26, 1.4, -1, (x, z) => b.prop('weeds', x, z, 0));

  b.doc('forest-roadblock', -70.4, 0.805, 6.1, 0.2); b.doc('forest-ranger', -138.2, l + 0.785, -31.1, 0.4); b.doc('forest-mast', -135, 0.755, 41.6, 0.1); b.doc('forest-ledger', -117.2, 0.785, 38.8, 0.5); b.doc('forest-letter', -69, h + 0.785, 34.6, 1.1);

  const groups: GroupDef[] = [
    { squad: 'cordon post', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(-66, 0.4), p(-76, 0.2), p(-83, 5), p(-70.6, 3)], [p(-74, -8), p(-65.6, -7), p(-65.6, 3.2)]] },
    { squad: 'fuel station', members: [{ tier: 'guard' }, { tier: 'soldier' }, { tier: 'guard' }], routes: [[p(-96, -15.8), p(-90.6, -10), p(-101.8, -9), p(-94.6, -5)], [p(-94.6, -21), p(-98.7, -19), p(-93, -25)], [p(-86, -13), p(-86, -28.4), p(-103, -28.6), p(-105, -18)]] },
    { squad: 'lodge', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(-139, -29, 0.2), p(-136, -32.6, 0.2), p(-131.4, -31, 0.2)], [p(-127, -24), p(-137, -21), p(-145, -28), p(-134.6, -17)]] },
    { squad: 'farm', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'guard' }], routes: [[p(-83, 30), p(-83, 20.6), p(-79.6, 32.8), p(-86, 34)], [p(-83, 34, 2.88), p(-87.6, 35.4, 2.88)], [p(-74.4, 32), p(-68, 28.6), p(-58.6, 34), p(-68, 41.8)]] },
    { squad: 'camp', members: [{ tier: 'soldier' }, { tier: 'guard' }, { tier: 'soldier' }], routes: [[p(-114, 30.6), p(-118.6, 33.6), p(-112, 37)], [p(-108.6, 25), p(-115, 22.6), p(-122, 26.8)], [p(-108, 36.8), p(-114, 40), p(-119, 39.9)]] },
    { squad: 'mast', members: [{ tier: 'guard' }, { tier: 'soldier' }], routes: [[p(-142, 31.6), p(-142.4, 38.6), p(-147.4, 38.4)], [p(-135, 35), p(-129.8, 39), p(-134, 30)]] },
    { squad: 'ferry road', members: [{ tier: 'guard' }, { tier: 'guard' }], routes: [[p(-124, 16), p(-138, 17.6), p(-108, 12.6), p(-98, 5.6)], [p(-134.6, 4), p(-134.6, -10), p(-126, 10.6)]] },
    { squad: 'loggers', members: [{ tier: 'soldier' }, { tier: 'guard' }], routes: [[p(-110, -33.4), p(-119, -30), p(-106, -31)], [p(-76, -32), p(-70, -33.6), p(-80, -28)]] },
  ].map((g) => ({ ...g, faction: 'hollow' }) as GroupDef);
  const places: PlaceDef[] = [
    { id: 'post', name: 'Cordon post 3', at: 'cordon post 3', centre: p(-69, 3), items: [p(-69.6, 6.1, 0.82), p(-64, 13.6, 0.79), p(-73.6, -7.4, 0.02)], signals: [{ pos: p(-59.4, 14.6), yaw: E }], officer: [[p(-70.6, 2.6), p(-66, 0), p(-75, 0)], [p(-65.6, 4), p(-74, -7)]] },
    { id: 'fuel', name: 'Low Road Fuel', at: 'the Low Road fuel station', centre: p(-95, -20), items: [p(-92.6, -26.2, 0.79), p(-90.2, -19.4, 1.03), p(-99, -26.4, 0.76), p(-98.8, -19, 0.05)], signals: [{ pos: p(-101.2, -28), yaw: S }], officer: [[p(-94.6, -21), p(-94.6, -15.8), p(-90.4, -8)], [p(-98.7, -19), p(-93, -25)]] },
    { id: 'lodge', name: 'Low Wood lodge', at: 'the Low Wood lodge', centre: p(-136, -31, 0.2), items: [p(-138.9, -30.9, 0.99), p(-133.9, -32.8, 0.96), p(-136.8, -34.6, 0.21)], signals: [{ pos: p(-143.4, -34), yaw: E }], officer: [[p(-139, -29, 0.2), p(-136, -33, 0.2)], [p(-131.6, -31, 0.2), p(-139, -28.4, 0.2)]] },
    { id: 'farm', name: 'Hale farm', at: 'Hale farm', centre: p(-83, 32), items: [p(-82, 34.4, 3.67), p(-69.8, 34.5, 0.94), p(-82, 29, 0.17), p(-88, 34.6, 0.04)], signals: [{ pos: p(-74.8, 38.4), yaw: E }], officer: [[p(-83, 28), p(-80, 33.4), p(-86, 33.6)], [p(-83, 34, 2.88), p(-87.6, 35.4, 2.88)]] },
    { id: 'camp', name: 'Hollow Road camp', at: 'the camp off Ferry Road', centre: p(-114, 33), items: [p(-117.9, 38.8, 0.79), p(-109.6, 34.8, 0.79), p(-121.4, 39.6, 0.03)], signals: [{ pos: p(-103, 40.4), yaw: W + Math.PI }], officer: [[p(-114, 30.6), p(-111, 36.8), p(-118.6, 33.6)], [p(-109.6, 30.6), p(-116, 40.2)]] },
    { id: 'mast', name: 'Relay mast 7', at: 'relay mast 7', centre: p(-138, 37), items: [p(-134.8, 41.6, 0.76), p(-142.4, 36.6, 0.79), p(-140.2, 38.4, 0.03)], signals: [{ pos: p(-149.6, 34.4), yaw: W }], officer: [[p(-142, 32), p(-142.4, 38.6)], [p(-135, 35.2), p(-134.6, 40)]] },
  ];
  return {
    id: 'forest', name: 'Forest Outskirts', zone: 'forest', bounds: { minX: X0, maxX: X1, minZ: -48, maxZ: 48 }, probeLayers: 6, skyline: true,
    boxes: b.boxes, props: b.props, lamps: b.lamps, doors: b.doors, panes: b.panes, containers: b.containers, caps: b.caps, docs: b.docs, alarms: b.alarms, weapons: [], stations: [], groups, places,
    spawn: { pos: p(-150, 16), yaw: W },
    entries: [
      { id: 'ferry', name: 'River checkpoint', text: 'Ferry Road from the west. Open ground first, then the camp on the right.', pos: p(-150.4, 16), yaw: W },
      { id: 'logging', name: 'Logging track', text: 'Over the northern ridge. Trees all the way to the fuel station.', pos: p(-112, -43.4), yaw: N },
      { id: 'farmtrack', name: 'Farm track', text: 'From the south, behind the farmhouse. Close to the city gate.', pos: p(-64.4, 45), yaw: 0.3 },
    ],
    extractions: [
      { id: 'river', name: 'River checkpoint', text: 'The barriers at the west end of Ferry Road.', pos: p(-151.6, 16), radius: 3 },
      { id: 'trail', name: 'Deer trail', text: 'North-east corner, where the rocks meet the city wall.', pos: p(-60, -43), radius: 3 },
      { id: 'ridge', name: 'Northern ridge', text: 'The logging track over the ridge.', pos: p(-112, -44), radius: 3 },
      { id: 'farmgate', name: 'Farm gate', text: 'South of the farmhouse. The electric gate needs power from the barn.', pos: p(-64, 44.4), radius: 3, needs: { kind: 'power', at: p(-86.8, 26.1, 0.9), label: 'Start the barn generator', text: 'Start the generator in the Hale farm barn' } },
      { id: 'culvert', name: 'Culvert', text: 'South-west corner behind the mast. Hollow Road keeps the grate locked.', pos: p(-150.4, 44), radius: 3, needs: { kind: 'key', at: p(-150.4, 45.4, 1), item: 'keyHollow', label: 'Unlock the grate', text: 'Take the grate key from a Hollow Road gunman' } },
    ],
    reinforcements: [p(-151, 16), p(-112, -44), p(-61, -42), p(-65, 44), p(-151, 43)].map((pos, i) => ({ id: `wood${i}`, pos })),
    sun: { dir: SUNS.a, color: [1, 0.8, 0.62], power: 2.7 }, sun2: SUNS.b,
    sky: { zenith: [0.14, 0.2, 0.29], horizon: [0.5, 0.5, 0.5], ground: [0.05, 0.05, 0.05], power: 0.95 },
    fog: { color: [0.3, 0.32, 0.345], density: 0.0125 },
  };
}
