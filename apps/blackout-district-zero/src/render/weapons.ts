import { type BufferGeometry, CapsuleGeometry, CylinderGeometry, Group, Mesh, Quaternion, TorusGeometry, Vector3 } from 'three';
import type { WeaponId } from '../data/weapons.ts';
import { type Finish, Kit } from './kit.ts';
import { type Shared, finish } from './materials.ts';

/** A place on a weapon where a hand goes. Hands grip an axis; see `buildHand`. */
export interface Hold { pos: Vector3; quat: Quaternion }

export interface WeaponModel {
  root: Group;
  parts: Partial<Record<'mag' | 'bolt' | 'slide' | 'pump' | 'handle' | 'shell', Group>>;
  muzzle: Vector3; eject: Vector3;
  /** Point the eye lines up with, and the eye's distance behind it. */
  sight: Vector3; relief: number;
  right: Hold; left: Hold; magHold: Hold; boltHold: Hold;
  /** Resting place in camera space when fired from the hip. */
  hip: Vector3;
  materials: ReturnType<typeof finish>[];
}

const GUN = 0x1b1d1f, GUN2 = 0x26292c, POLY = 0x1d1f20, TAN = 0x4d483b, OLIVE = 0x3b4030, STEEL = 0x55595c, WOOD = 0x402c1e, BRASS = 0xa8843c;

type PartName = 'body' | keyof WeaponModel['parts'];

/** Hand axis along the barrel, palm underneath: the supporting left hand. */
const UNDER = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2).premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2));
const euler = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), x).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), z));
const hold = (x: number, y: number, z: number, quat = new Quaternion()): Hold => ({ pos: new Vector3(x, y, z), quat });

function ring(k: Kit, finishName: Finish, color: number, z: number, y: number, r: number, t: number): void { k.add(new TorusGeometry(r, t, 8, 24), finishName, color, [0, y, z]); }
function rail(k: Kit, y: number, z0: number, z1: number, w = 0.02): void {
  k.box('metal', GUN, [0, y - 0.003, (z0 + z1) / 2], [w * 0.8, 0.006, z1 - z0]);
  for (let z = z0 + 0.005; z < z1; z += 0.0115) k.box('metal', GUN2, [0, y + 0.0012, z], [w, 0.0048, 0.0062]);
}
function screws(k: Kit, list: [number, number][], x: number): void { for (const [y, z] of list) for (const s of [-1, 1]) k.cyl('metal', STEEL, [s * x, y, z], 0.0032, 0.003, 8, [0, 0, Math.PI / 2]); }
function grip(k: Kit, z: number, color: number, tilt = 0.3): void {
  k.push(0, -0.03, z, 0, -tilt);
  k.side('matte', color, [[-0.021, 0.01], [0.02, 0.01], [0.022, -0.03], [0.018, -0.06], [0.023, -0.095], [-0.017, -0.1], [-0.022, -0.05]], 0.031, [0, 0, 0], 0.006, 2);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box('matte', 0x141516, [s * 0.0158, -0.028 - i * 0.009, 0.002], [0.0014, 0.0035, 0.03]);
  k.pop();
}
function guard(k: Kit, z0: number, z1: number, y: number): void {
  k.box('metal', GUN, [0, y, (z0 + z1) / 2], [0.01, 0.0035, z1 - z0]); k.box('metal', GUN, [0, y + 0.012, z0], [0.01, 0.026, 0.0035]);
  k.box('metal', STEEL, [0, y + 0.017, (z0 + z1) / 2 + 0.004], [0.006, 0.026, 0.005], [0.25, 0, 0]);
}

const BUILD: Record<WeaponId, (k: (p: PartName) => Kit) => Omit<WeaponModel, 'root' | 'parts' | 'materials'>> = {
  ar6(k) {
    const b = k('body');
    b.side('metal', GUN2, [[-0.125, 0.018], [0.105, 0.018], [0.105, 0.05], [0.092, 0.073], [-0.125, 0.073]], 0.037, [0, 0, 0], 0.004, 2);
    b.side('metal', GUN, [[-0.112, 0.02], [0.1, 0.02], [0.1, -0.002], [0.07, -0.03], [0.022, -0.032], [-0.03, -0.03], [-0.034, -0.07], [-0.108, -0.07]], 0.033, [0, 0, 0], 0.004, 2);
    rail(b, 0.079, -0.385, 0.095);
    // Handguard with cooling slots
    b.side('matte', TAN, [[-0.385, 0.012], [-0.125, 0.006], [-0.125, 0.068], [-0.385, 0.068]], 0.046, [0, 0, 0], 0.008, 2);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { b.box('matte', 0x0c0d0e, [s * 0.0232, 0.05, -0.155 - i * 0.038], [0.002, 0.009, 0.026]); b.box('matte', 0x0c0d0e, [s * 0.0232, 0.026, -0.155 - i * 0.038], [0.002, 0.007, 0.026]); }
    b.tube('metal', GUN, [0, 0.044, -0.455], 0.0082, 0.15); b.tube('metal', GUN2, [0, 0.044, -0.553], 0.0128, 0.062, 16); b.tube('metal', 0x0a0a0a, [0, 0.044, -0.5845], 0.006, 0.002, 12);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box('matte', 0x090909, [s * 0.0118, 0.046, -0.54 - i * 0.014], [0.004, 0.009, 0.006]);
    b.box('metal', GUN2, [0, 0.055, -0.41], [0.018, 0.03, 0.022]);
    // Stock
    b.tube('metal', GUN2, [0, 0.042, 0.17], 0.0145, 0.14);
    b.side('matte', TAN, [[0.135, 0.058], [0.3, 0.062], [0.305, -0.055], [0.285, -0.06], [0.24, 0.002], [0.15, 0.014]], 0.034, [0, 0, 0], 0.006, 2); b.bevel('matte', POLY, [0, 0.003, 0.306], [0.036, 0.122, 0.014], 0.004);
    grip(b, 0.058, POLY); guard(b, -0.03, 0.035, -0.052); screws(b, [[0.012, 0.075], [0.004, -0.02], [0.012, -0.095]], 0.0175);
    // Selector, magazine release, ejection port
    b.cyl('metal', STEEL, [-0.019, 0.006, 0.055], 0.006, 0.004, 12, [0, 0, Math.PI / 2]); b.box('metal', STEEL, [-0.0215, 0.006, 0.049], [0.003, 0.0045, 0.016]); b.box('metal', STEEL, [0.0185, -0.008, -0.022], [0.004, 0.012, 0.009]);
    b.box('matte', 0x08090a, [0.0184, 0.047, -0.025], [0.002, 0.02, 0.062]); b.bevel('metal', GUN2, [0.022, 0.048, 0.02], [0.007, 0.018, 0.016], 0.002);
    // Sights
    for (const s of [-1, 1]) { b.box('metal', GUN, [s * 0.0135, 0.104, 0.052], [0.003, 0.034, 0.012]); b.box('metal', GUN, [s * 0.0135, 0.104, -0.366], [0.003, 0.036, 0.012]); }
    b.box('metal', GUN, [0, 0.0885, 0.052], [0.03, 0.007, 0.016]); ring(b, 'metal', GUN, 0.052, 0.118, 0.0092, 0.0019); b.box('metal', GUN, [0, 0.1, 0.052], [0.0045, 0.018, 0.003]);
    b.box('metal', GUN, [0, 0.0885, -0.366], [0.03, 0.007, 0.016]); b.box('metal', GUN2, [0, 0.105, -0.366], [0.0026, 0.026, 0.003]);
    b.box('paint', 0xb9b4a4, [-0.0166, 0.008, -0.068], [0.0006, 0.005, 0.034]);
    const bolt = k('bolt'); bolt.box('metal', 0x6b6f70, [0.0186, 0.048, -0.025], [0.002, 0.015, 0.058]);
    const handle = k('handle'); handle.box('metal', GUN2, [-0.03, 0.058, -0.052], [0.026, 0.009, 0.012]); handle.bevel('metal', STEEL, [-0.043, 0.058, -0.052], [0.009, 0.015, 0.02], 0.003);
    magazine(k('mag'), [[-0.102, -0.02], [-0.04, -0.02], [-0.044, -0.085], [-0.058, -0.145], [-0.08, -0.2], [-0.14, -0.178], [-0.12, -0.13], [-0.105, -0.075]], 0.023, OLIVE);
    return { muzzle: new Vector3(0, 0.044, -0.59), eject: new Vector3(0.024, 0.048, -0.02), sight: new Vector3(0, 0.118, 0.052), relief: 0.15, right: hold(0, -0.072, 0.07, euler(-0.3, 0, 0)), left: hold(0, 0.026, -0.255, UNDER),
      magHold: hold(0, -0.12, -0.083, euler(0.32, 0, 0)), boltHold: hold(-0.05, 0.05, -0.05, euler(0.2, 0.2, 0.9)), hip: new Vector3(0.1, -0.14, -0.365) };
  },
  vesk9(k) {
    const b = k('body');
    b.side('metal', GUN2, [[-0.17, 0.012], [0.105, 0.012], [0.105, 0.055], [0.095, 0.066], [-0.17, 0.066]], 0.04, [0, 0, 0], 0.007, 3);
    b.side('matte', POLY, [[-0.1, 0.015], [0.095, 0.015], [0.095, -0.012], [0.03, -0.028], [-0.055, -0.026], [-0.058, -0.062], [-0.103, -0.062]], 0.035, [0, 0, 0], 0.005, 2);
    rail(b, 0.071, -0.16, 0.09, 0.018);
    b.tube('metal', GUN, [0, 0.038, -0.215], 0.0165, 0.095, 18); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.box('matte', 0x08090a, [s * 0.0155, 0.038, -0.19 - i * 0.022], [0.005, 0.012, 0.011]);
    b.tube('metal', GUN2, [0, 0.038, -0.272], 0.0095, 0.03); b.tube('metal', 0x080808, [0, 0.038, -0.2875], 0.0052, 0.002, 10);
    // Stubby foregrip and folded-steel stock
    b.side('matte', POLY, [[-0.165, 0.014], [-0.112, 0.014], [-0.118, -0.03], [-0.128, -0.052], [-0.152, -0.052], [-0.162, -0.02]], 0.03, [0, 0, 0], 0.007, 2);
    for (const y of [0.048, 0.006]) for (const s of [-1, 1]) b.tube('metal', STEEL, [s * 0.013, y, 0.175], 0.0036, 0.15, 8);
    b.bevel('matte', POLY, [0, 0.018, 0.255], [0.034, 0.098, 0.013], 0.004); b.box('metal', GUN, [0, 0.03, 0.108], [0.034, 0.054, 0.012]);
    grip(b, 0.06, POLY, 0.22); guard(b, -0.052, 0.036, -0.048); screws(b, [[0, 0.07], [0.002, -0.02], [0.03, 0.085]], 0.02);
    b.cyl('metal', STEEL, [-0.02, 0.002, 0.045], 0.0055, 0.004, 12, [0, 0, Math.PI / 2]); b.box('matte', 0x08090a, [0.0204, 0.042, -0.03], [0.002, 0.017, 0.05]);
    b.box('metal', GUN, [0, 0.079, 0.055], [0.024, 0.008, 0.014]); ring(b, 'metal', GUN, 0.055, 0.1, 0.0108, 0.0024); b.box('metal', GUN, [0, 0.086, 0.055], [0.005, 0.01, 0.004]);
    ring(b, 'metal', GUN, -0.15, 0.1, 0.0135, 0.0022); b.box('metal', GUN, [0, 0.08, -0.15], [0.022, 0.012, 0.012]); b.box('metal', GUN2, [0, 0.092, -0.15], [0.0024, 0.0165, 0.003]);
    const bolt = k('bolt'); bolt.box('metal', 0x74787a, [0.0207, 0.042, -0.03], [0.002, 0.013, 0.046]);
    const handle = k('handle'); handle.box('metal', GUN, [-0.028, 0.05, -0.125], [0.02, 0.008, 0.01]); handle.ball('metal', STEEL, [-0.04, 0.05, -0.125], 0.0085);
    magazine(k('mag'), [[-0.098, -0.02], [-0.062, -0.02], [-0.063, -0.12], [-0.072, -0.215], [-0.108, -0.21], [-0.1, -0.12]], 0.022, 0x26282a);
    return { muzzle: new Vector3(0, 0.038, -0.292), eject: new Vector3(0.025, 0.042, -0.03), sight: new Vector3(0, 0.1, 0.055), relief: 0.17, right: hold(0, -0.07, 0.068, euler(-0.22, 0, 0)), left: hold(0, -0.022, -0.139, euler(-0.08, 0, 0)),
      magHold: hold(0, -0.135, -0.083, euler(0.12, 0, 0)), boltHold: hold(-0.05, 0.042, -0.125, euler(0.2, 0.2, 0.9)), hip: new Vector3(0.095, -0.13, -0.345) };
  },
  brack12(k) {
    const b = k('body');
    b.side('metal', GUN2, [[-0.115, -0.008], [0.09, -0.02], [0.112, 0.012], [0.1, 0.055], [0.075, 0.064], [-0.115, 0.064]], 0.041, [0, 0, 0], 0.006, 3);
    b.tube('metal', GUN, [0, 0.046, -0.34], 0.0122, 0.46, 18); b.tube('metal', 0x070707, [0, 0.046, -0.5705], 0.0092, 0.002, 14); b.tube('metal', GUN2, [0, 0.014, -0.31], 0.0128, 0.4, 16); b.tube('metal', STEEL, [0, 0.014, -0.514], 0.0142, 0.014, 16);
    b.box('metal', GUN2, [0, 0.03, -0.485], [0.018, 0.045, 0.016]);
    b.side('matte', WOOD, [[0.085, 0.045], [0.14, 0.03], [0.33, 0.028], [0.335, -0.1], [0.31, -0.105], [0.17, -0.045], [0.12, -0.075], [0.085, -0.07], [0.072, -0.012]], 0.036, [0, 0, 0], 0.009, 3); b.bevel('matte', 0x111111, [0, -0.037, 0.341], [0.038, 0.136, 0.017], 0.005);
    guard(b, -0.025, 0.055, -0.045); b.box('matte', 0x08090a, [0.0208, 0.038, -0.02], [0.002, 0.022, 0.075]); b.box('matte', 0x0a0b0c, [0, -0.0135, -0.03], [0.026, 0.004, 0.085]); screws(b, [[0.008, 0.06], [0.01, -0.07]], 0.0215);
    // Shells in a side saddle
    b.box('matte', POLY, [-0.0235, 0.026, -0.015], [0.005, 0.03, 0.125]);
    for (let i = 0; i < 5; i++) { b.cyl('matte', 0x7c1f19, [-0.034, 0.03, -0.065 + i * 0.025], 0.0098, 0.046, 12); b.cyl('metal', BRASS, [-0.034, 0.001, -0.065 + i * 0.025], 0.0101, 0.012, 12); }
    ring(b, 'metal', GUN, 0.05, 0.087, 0.0112, 0.0021); b.box('metal', GUN, [0, 0.071, 0.05], [0.02, 0.012, 0.014]); b.box('metal', GUN, [0, 0.064, -0.55], [0.007, 0.02, 0.02]); b.ball('paint', 0xc9c3ae, [0, 0.0795, -0.545], 0.0036);
    const bolt = k('bolt'); bolt.box('metal', 0x7c8082, [0.021, 0.038, -0.02], [0.002, 0.018, 0.07]);
    const pump = k('pump'); pump.side('matte', WOOD, [[-0.335, -0.004], [-0.185, -0.004], [-0.18, 0.03], [-0.34, 0.03]], 0.044, [0, 0, 0], 0.01, 3); for (let i = 0; i < 9; i++) pump.box('matte', 0x3f2716, [0, 0.013, -0.325 + i * 0.0165], [0.0465, 0.026, 0.006]);
    const shell = k('shell'); shell.tube('matte', 0x7c1f19, [0, 0, -0.012], 0.0098, 0.046, 12); shell.tube('metal', BRASS, [0, 0, 0.017], 0.0101, 0.012, 12);
    return { muzzle: new Vector3(0, 0.046, -0.575), eject: new Vector3(0.026, 0.038, -0.02), sight: new Vector3(0, 0.087, 0.05), relief: 0.17, right: hold(0, -0.052, 0.105, euler(-0.75, 0, 0)), left: hold(0, 0.004, -0.26, UNDER),
      magHold: hold(0, -0.045, -0.03, UNDER), boltHold: hold(0, 0.004, -0.26, UNDER), hip: new Vector3(0.105, -0.135, -0.385) };
  },
  tarnp9(k) {
    const b = k('body');
    b.side('matte', POLY, [[-0.108, 0.008], [0.058, 0.008], [0.066, 0.002], [0.058, -0.016], [0.072, -0.1], [0.066, -0.112], [0.018, -0.106], [0.012, -0.06], [0.002, -0.024], [-0.04, -0.018], [-0.108, -0.012]], 0.027, [0, 0, 0], 0.005, 2);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.box('matte', 0x101112, [s * 0.0138, -0.035 - i * 0.0095, 0.036 + i * 0.0016], [0.0014, 0.0045, 0.034]);
    guard(b, -0.05, 0.004, -0.045); b.box('metal', STEEL, [-0.0145, 0.002, -0.005], [0.003, 0.006, 0.022]); b.tube('metal', STEEL, [0, 0.028, -0.09], 0.0068, 0.06, 12);
    const s = k('slide');
    s.side('metal', GUN2, [[-0.118, 0.01], [0.066, 0.01], [0.066, 0.036], [0.06, 0.042], [-0.112, 0.042], [-0.118, 0.034]], 0.0255, [0, 0, 0], 0.003, 2);
    for (let i = 0; i < 6; i++) for (const x of [-1, 1]) s.box('metal', 0x0e0f10, [x * 0.0128, 0.026, 0.026 + i * 0.0062], [0.0014, 0.024, 0.0026]);
    s.box('matte', 0x08090a, [0.0128, 0.034, -0.03], [0.002, 0.012, 0.036]); s.box('metal', 0x7c8082, [0.0124, 0.033, -0.03], [0.002, 0.01, 0.034]); s.tube('metal', 0x060606, [0, 0.028, -0.1185], 0.0058, 0.002, 12);
    for (const x of [-1, 1]) s.box('metal', 0x0c0d0e, [x * 0.0068, 0.0475, 0.054], [0.0062, 0.0085, 0.007]); s.box('metal', 0x0c0d0e, [0, 0.0445, 0.054], [0.02, 0.003, 0.007]); s.box('metal', 0x0c0d0e, [0, 0.0475, -0.106], [0.0036, 0.0085, 0.006]); s.box('paint', 0xd8d2bd, [0, 0.0482, -0.1027], [0.0018, 0.0022, 0.0006]);
    for (const x of [-1, 1]) s.box('paint', 0xd8d2bd, [x * 0.0065, 0.0482, 0.0578], [0.0018, 0.0022, 0.0006]);
    magazine(k('mag'), [[0.022, -0.02], [0.055, -0.02], [0.07, -0.118], [0.074, -0.124], [0.014, -0.118], [0.016, -0.108]], 0.019, 0x2a2c2e);
    return { muzzle: new Vector3(0, 0.028, -0.122), eject: new Vector3(0.016, 0.038, -0.03), sight: new Vector3(0, 0.0515, 0.054), relief: 0.4, right: hold(0.001, -0.052, 0.04, euler(-0.14, 0, 0)), left: hold(-0.008, -0.06, 0.03, euler(-0.14, -0.35, 0)),
      magHold: hold(0, -0.13, 0.045, euler(-0.14, 0, 0)), boltHold: hold(0, 0.03, 0.04, euler(1.2, 0, 1.5)), hip: new Vector3(0.082, -0.108, -0.44) };
  },
};

function magazine(k: Kit, outline: [number, number][], w: number, color: number): void {
  k.side('matte', color, outline, w, [0, 0, 0], 0.003, 2);
  const zs = outline.map((p) => p[0]), top = Math.max(...outline.map((p) => p[1])), z = (Math.max(zs[0], zs[1]) + Math.min(zs[0], zs[1])) / 2;
  k.tube('metal', BRASS, [0, top + 0.003, z], 0.0042, 0.03, 8);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box('matte', 0x15171a, [s * (w / 2 - 0.0003), top - 0.07 - i * 0.022, z - (top < 0 ? i * 0.004 : 0)], [0.0014, 0.0045, 0.022]);
}

type Built = { geo: [PartName, Map<Finish, BufferGeometry>][]; info: Omit<WeaponModel, 'root' | 'parts' | 'materials'> };
const built = new Map<string, Built>();

/** Assembles a weapon. The world copy (`fog` on) is merged into one piece to save draw calls. */
export function buildWeapon(id: WeaponId, shared: Shared, fog: boolean): WeaponModel {
  // Shapes are shared by every copy, so a dropped weapon costs nothing to show.
  const key = `${id}:${fog}`; let b = built.get(key);
  if (!b) built.set(key, (b = shape(id, fog)));
  const { geo: shapes, info } = b, root = new Group(), parts: WeaponModel['parts'] = {}, mats = new Map<Finish, ReturnType<typeof finish>>();
  const clone = (h: Hold): Hold => ({ pos: h.pos.clone(), quat: h.quat.clone() });
  for (const [name, list] of shapes) {
    const g = new Group();
    for (const [f, geo] of list) {
      if (!mats.has(f)) mats.set(f, finish(f, 'object', shared, fog));
      const m = new Mesh(geo, mats.get(f)); m.castShadow = fog; m.frustumCulled = fog; g.add(m);
    }
    root.add(g);
    if (name !== 'body') parts[name] = g;
  }
  if (parts.shell) parts.shell.visible = false;
  return { root, parts, ...info, right: clone(info.right), left: clone(info.left), magHold: clone(info.magHold), boltHold: clone(info.boltHold), materials: [...mats.values()] };
}

function shape(id: WeaponId, fog: boolean): Built {
  const kits = new Map<PartName, Kit>();
  const spare = new Kit(), info = BUILD[id]((name) => { if (fog && name === 'shell') return spare; const p = fog ? 'body' : name; if (!kits.has(p)) kits.set(p, new Kit()); return kits.get(p)!; });
  return { geo: [...kits].map(([n, k]) => [n, k.build()]), info };
}

/** Close to the leather and cloth of the modelled arms in `rig.ts`. */
const GLOVE = 0x33291d, GLOVE2 = 0x403424, SLEEVE = 0x4a4230;

/**
 * A gloved hand gripping a vertical axis of radius `r` through the origin. For the right hand the palm is at
 * +X, fingers wrap around the front (-Z) to the left, and the index finger is on top. The left is a mirror.
 */
export function buildHand(left: boolean, r: number, trigger: boolean): Map<Finish, BufferGeometry> {
  const k = new Kit(), m = left ? -1 : 1;
  const at = (deg: number, rad: number, y: number): Vector3 => new Vector3(Math.cos((deg * Math.PI) / 180) * rad * m, y, -Math.sin((deg * Math.PI) / 180) * rad);
  const bone = (a: Vector3, b: Vector3, rad: number, c: number): void => {
    const d = b.clone().sub(a), g = new CapsuleGeometry(rad, d.length(), 3, 8), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()), p = a.clone().add(b).multiplyScalar(0.5);
    g.applyQuaternion(q); k.add(g, 'matte', c, [p.x, p.y, p.z]);
  };
  const R = r + 0.008;
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.0205, f = [0.0092, 0.0095, 0.0092, 0.0082][i], tip = [178, 192, 186, 172][i];
    if (i === 0 && trigger) { bone(at(38, R + 0.005, y + 0.006), new Vector3(0.016 * m, y + 0.012, -0.055), f, GLOVE); bone(new Vector3(0.016 * m, y + 0.012, -0.055), new Vector3(0.004 * m, y + 0.013, -0.062), f * 0.92, GLOVE); continue; }
    const p = [at(28, R + 0.007, y), at(86, R + 0.003, y), at(138, R, y), at(tip, R - 0.001, y)];
    bone(p[0], p[1], f, GLOVE); bone(p[1], p[2], f * 0.97, GLOVE); bone(p[2], p[3], f * 0.9, GLOVE2);
    k.ball('matte', GLOVE2, [p[0].x, p[0].y, p[0].z], f * 1.22, [1, 1, 1], 8);
  }
  // Palm, heel and thumb
  k.ball('matte', GLOVE, [(R + 0.007) * m, 0, 0.008], 0.024, [0.72, 1.85, 1.4], 12); k.ball('matte', GLOVE, [(R - 0.002) * m, -0.012, 0.036], 0.023, [0.85, 1.35, 1.25], 12);
  const t = [at(-52, R + 0.012, 0.022), at(-100, R + 0.006, 0.036), at(-158, R + 0.002, 0.043)];
  bone(t[0], t[1], 0.0115, GLOVE); bone(t[1], t[2], 0.0102, GLOVE2);
  // Cuff at the wrist
  const w = wristOffset(left, r);
  k.push(w.x, w.y, w.z); k.add(new CylinderGeometry(0.031, 0.027, 0.03, 14), 'matte', GLOVE2, [0, 0, 0], [Math.PI / 2, 0, 0]); k.pop();
  return k.build();
}

/** Where the forearm meets the hand, in hand space. */
export const wristOffset = (left: boolean, r: number): Vector3 => new Vector3((r + 0.004) * (left ? -1 : 1), -0.018, 0.068);

/** Forearm or upper arm along -Z, starting at the origin. */
export function buildArm(length: number, r0: number, r1: number): Map<Finish, BufferGeometry> {
  const k = new Kit(), rings = 7;
  for (let i = 0; i < rings; i++) {
    // Overlapping folds read as cloth.
    const a = i / rings, r = r0 + (r1 - r0) * a, fold = 1 + (i % 2 ? 0.045 : -0.02);
    k.tube('matte', i % 3 === 1 ? 0x443c2b : SLEEVE, [0, 0, -length * (a + 0.5 / rings)], r * fold, (length / rings) * 1.22, 14, (r + (r1 - r0) / rings) * fold);
  }
  k.ball('matte', SLEEVE, [0, 0, 0], r0 * 1.02, [1, 1, 1], 12);
  return k.build();
}
