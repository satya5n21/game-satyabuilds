import { type BufferGeometry, Group, Mesh, TorusGeometry, Vector3 } from 'three';
import type { Fitted } from '../data/attachments.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { HoldSpec, Solid } from './arms.ts';
import { buildFittings } from './attachments.ts';
import { type Finish, Kit } from './kit.ts';
import { type Shared, finish } from './materials.ts';

/** Where hands go on a weapon. `mag` is the seated magazine, `bolt` whatever is pulled to chamber a round, `shell` a loose shell pointing along -Z from the origin. */
export interface Holds { right: HoldSpec; left: HoldSpec; mag?: HoldSpec; bolt?: HoldSpec; shell?: HoldSpec }

export interface WeaponModel {
  root: Group;
  parts: Partial<Record<'mag' | 'bolt' | 'slide' | 'pump' | 'handle' | 'shell' | 'irons', Group>>;
  muzzle: Vector3; eject: Vector3;
  /** Point the eye lines up with, and the eye's distance behind it. */
  sight: Vector3; relief: number;
  /** Middle of the grip, the fore-end and the magazine, for the hands of other people. */
  grips: { right: Vector3; left: Vector3; mag: Vector3 };
  /** Missing on the Vesk-9, whose modelled version brings its own arms. */
  holds?: Holds;
  /** Resting place in camera space when fired from the hip. */
  hip: Vector3;
  materials: ReturnType<typeof finish>[];
}

/** What the first-person view needs of a weapon. */
export type ViewWeapon = Omit<WeaponModel, 'grips'>;

const GUN = 0x1b1d1f, GUN2 = 0x26292c, POLY = 0x1d1f20, TAN = 0x4d483b, OLIVE = 0x3b4030, STEEL = 0x55595c, WOOD = 0x402c1e, BRASS = 0xa8843c;

type PartName = 'body' | keyof WeaponModel['parts'];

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

const grips = (right: [number, number, number], left: [number, number, number], mag: [number, number, number]): WeaponModel['grips'] => ({ right: new Vector3(...right), left: new Vector3(...left), mag: new Vector3(...mag) });
const RIFLE_GRIP: Solid = { box: [0, -0.08, 0.073], half: [0.0165, 0.058, 0.022], pitch: -0.3 }, STOCK: Solid = { box: [0, -0.02, 0.125], half: [0.018, 0.075, 0.032], pitch: -0.8 }, PISTOL_GRIP: Solid = { box: [0, -0.058, 0.036], half: [0.0145, 0.056, 0.027], pitch: -0.13 };
/** Where hands press and what their fingers close around, in weapon space. */
export const HOLDS: Partial<Record<WeaponId, Holds>> = {
  ar6: {
    right: { at: [0.0165, -0.074, 0.088], palm: [-1, 0, 0.12], fingers: [0, -0.26, -1], around: [RIFLE_GRIP], thumb: 'along', trigger: [0.003, -0.036, 0.004] },
    left: { at: [-0.012, 0.006, -0.25], palm: [0.42, 0.88, 0.1], fingers: [0.72, -0.2, -0.62], around: [{ box: [0, 0.037, -0.255], half: [0.023, 0.031, 0.13] }], thumb: 'under' },
    mag: { at: [-0.0115, -0.12, -0.068], palm: [0.9, 0, 0.25], fingers: [0.25, 0.22, -0.95], around: [{ box: [0, -0.1, -0.09], half: [0.0125, 0.095, 0.033], pitch: 0.22 }], thumb: 'wrap' },
    bolt: { at: [-0.066, 0.036, -0.03], palm: [0.8, 0.5, -0.3], fingers: [0.25, 0.5, -0.8], around: [{ rod: [new Vector3(-0.05, 0.058, -0.052), new Vector3(-0.02, 0.058, -0.052)], r: 0.01 }], thumb: 'hook' },
  },
  brack12: {
    right: { at: [0.019, -0.045, 0.12], palm: [-1, 0, 0.2], fingers: [-0.2, -0.08, -1], around: [STOCK], thumb: 'wrap', trigger: [0.003, -0.029, 0.017] },
    left: { at: [-0.01, -0.005, -0.255], palm: [0.4, 0.9, 0.1], fingers: [0.74, -0.2, -0.6], around: [{ box: [0, 0.013, -0.26], half: [0.0235, 0.018, 0.08] }, { rod: [new Vector3(0, 0.046, -0.5), new Vector3(0, 0.046, -0.1)], r: 0.0125 }], thumb: 'under' },
    shell: { at: [-0.022, -0.026, 0.03], palm: [0.5, 0.86, 0], fingers: [0.62, -0.2, -0.75], around: [{ rod: [new Vector3(0, 0, -0.035), new Vector3(0, 0, 0.023)], r: 0.0105 }], thumb: 'wrap' },
  },
  tarnp9: {
    right: { at: [0.0145, -0.06, 0.055], palm: [-1, 0, 0.12], fingers: [0, -0.12, -1], around: [PISTOL_GRIP], thumb: 'along', trigger: [0.003, -0.028, -0.02] },
    left: { at: [-0.026, -0.07, 0.036], palm: [0.93, 0.05, 0.3], fingers: [0.36, -0.22, -0.9], around: [{ box: [0.002, -0.06, 0.02], half: [0.03, 0.05, 0.046], pitch: -0.13 }], thumb: 'along' },
    mag: { at: [-0.006, -0.124, 0.05], palm: [0.25, 0.95, 0], fingers: [0.72, -0.1, -0.68], around: [{ box: [0, -0.1, 0.044], half: [0.018, 0.024, 0.032], pitch: -0.13 }], thumb: 'under' },
    bolt: { at: [-0.014, 0.044, 0.078], palm: [0.72, -0.7, 0], fingers: [0.42, 0.42, -0.85], around: [{ box: [0, 0.026, -0.02], half: [0.0135, 0.0165, 0.09] }], thumb: 'wrap' },
  },
};

const BUILD: Record<WeaponId, (k: (p: PartName) => Kit) => Omit<WeaponModel, 'root' | 'parts' | 'materials' | 'holds'>> = {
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
    const i = k('irons');
    for (const s of [-1, 1]) { i.box('metal', GUN, [s * 0.0135, 0.104, 0.052], [0.003, 0.034, 0.012]); i.box('metal', GUN, [s * 0.0135, 0.104, -0.366], [0.003, 0.036, 0.012]); }
    i.box('metal', GUN, [0, 0.0885, 0.052], [0.03, 0.007, 0.016]); ring(i, 'metal', GUN, 0.052, 0.118, 0.0092, 0.0019); i.box('metal', GUN, [0, 0.1, 0.052], [0.0045, 0.018, 0.003]);
    i.box('metal', GUN, [0, 0.0885, -0.366], [0.03, 0.007, 0.016]); i.box('metal', GUN2, [0, 0.105, -0.366], [0.0026, 0.026, 0.003]);
    b.box('paint', 0xb9b4a4, [-0.0166, 0.008, -0.068], [0.0006, 0.005, 0.034]);
    const bolt = k('bolt'); bolt.box('metal', 0x6b6f70, [0.0186, 0.048, -0.025], [0.002, 0.015, 0.058]);
    const handle = k('handle'); handle.box('metal', GUN2, [-0.03, 0.058, -0.052], [0.026, 0.009, 0.012]); handle.bevel('metal', STEEL, [-0.043, 0.058, -0.052], [0.009, 0.015, 0.02], 0.003);
    magazine(k('mag'), [[-0.102, -0.02], [-0.04, -0.02], [-0.044, -0.085], [-0.058, -0.145], [-0.08, -0.2], [-0.14, -0.178], [-0.12, -0.13], [-0.105, -0.075]], 0.023, OLIVE);
    return { muzzle: new Vector3(0, 0.044, -0.59), eject: new Vector3(0.024, 0.048, -0.02), sight: new Vector3(0, 0.118, 0.052), relief: 0.15, hip: new Vector3(0.1, -0.14, -0.365), grips: grips([0, -0.072, 0.07], [0, 0.026, -0.255], [0, -0.12, -0.083]) };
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
    const i = k('irons');
    i.box('metal', GUN, [0, 0.079, 0.055], [0.024, 0.008, 0.014]); ring(i, 'metal', GUN, 0.055, 0.1, 0.0108, 0.0024); i.box('metal', GUN, [0, 0.086, 0.055], [0.005, 0.01, 0.004]);
    ring(i, 'metal', GUN, -0.15, 0.1, 0.0135, 0.0022); i.box('metal', GUN, [0, 0.08, -0.15], [0.022, 0.012, 0.012]); i.box('metal', GUN2, [0, 0.092, -0.15], [0.0024, 0.0165, 0.003]);
    const bolt = k('bolt'); bolt.box('metal', 0x74787a, [0.0207, 0.042, -0.03], [0.002, 0.013, 0.046]);
    const handle = k('handle'); handle.box('metal', GUN, [-0.028, 0.05, -0.125], [0.02, 0.008, 0.01]); handle.ball('metal', STEEL, [-0.04, 0.05, -0.125], 0.0085);
    magazine(k('mag'), [[-0.098, -0.02], [-0.062, -0.02], [-0.063, -0.12], [-0.072, -0.215], [-0.108, -0.21], [-0.1, -0.12]], 0.022, 0x26282a);
    return { muzzle: new Vector3(0, 0.038, -0.292), eject: new Vector3(0.025, 0.042, -0.03), sight: new Vector3(0, 0.1, 0.055), relief: 0.17, hip: new Vector3(0.095, -0.13, -0.345), grips: grips([0, -0.07, 0.068], [0, -0.022, -0.139], [0, -0.135, -0.083]) };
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
    const i = k('irons'); ring(i, 'metal', GUN, 0.05, 0.087, 0.0112, 0.0021); i.box('metal', GUN, [0, 0.071, 0.05], [0.02, 0.012, 0.014]); i.box('metal', GUN, [0, 0.064, -0.55], [0.007, 0.02, 0.02]); i.ball('paint', 0xc9c3ae, [0, 0.0795, -0.545], 0.0036);
    const bolt = k('bolt'); bolt.box('metal', 0x7c8082, [0.021, 0.038, -0.02], [0.002, 0.018, 0.07]);
    const pump = k('pump'); pump.side('matte', WOOD, [[-0.335, -0.004], [-0.185, -0.004], [-0.18, 0.03], [-0.34, 0.03]], 0.044, [0, 0, 0], 0.01, 3); for (let i = 0; i < 9; i++) pump.box('matte', 0x3f2716, [0, 0.013, -0.325 + i * 0.0165], [0.0465, 0.026, 0.006]);
    const shell = k('shell'); shell.tube('matte', 0x7c1f19, [0, 0, -0.012], 0.0098, 0.046, 12); shell.tube('metal', BRASS, [0, 0, 0.017], 0.0101, 0.012, 12);
    return { muzzle: new Vector3(0, 0.046, -0.575), eject: new Vector3(0.026, 0.038, -0.02), sight: new Vector3(0, 0.087, 0.05), relief: 0.17, hip: new Vector3(0.105, -0.135, -0.385), grips: grips([0, -0.052, 0.105], [0, 0.004, -0.26], [0, -0.045, -0.03]) };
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
    return { muzzle: new Vector3(0, 0.028, -0.122), eject: new Vector3(0.016, 0.038, -0.03), sight: new Vector3(0, 0.0515, 0.054), relief: 0.4, hip: new Vector3(0.082, -0.108, -0.44), grips: grips([0.001, -0.052, 0.04], [-0.008, -0.06, 0.03], [0, -0.13, 0.045]) };
  },
};

function magazine(k: Kit, outline: [number, number][], w: number, color: number): void {
  k.side('matte', color, outline, w, [0, 0, 0], 0.003, 2);
  const zs = outline.map((p) => p[0]), top = Math.max(...outline.map((p) => p[1])), z = (Math.max(zs[0], zs[1]) + Math.min(zs[0], zs[1])) / 2;
  k.tube('metal', BRASS, [0, top + 0.003, z], 0.0042, 0.03, 8);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box('matte', 0x15171a, [s * (w / 2 - 0.0003), top - 0.07 - i * 0.022, z - (top < 0 ? i * 0.004 : 0)], [0.0014, 0.0045, 0.022]);
}

type Built = { geo: [PartName, Map<Finish, BufferGeometry>][]; info: Omit<WeaponModel, 'root' | 'parts' | 'materials' | 'holds'> };
const built = new Map<string, Built>();

/** Assembles a weapon. The world copy (`fog` on) is merged into one piece to save draw calls. */
export function buildWeapon(id: WeaponId, shared: Shared, fog: boolean, fitted: Fitted = {}): WeaponModel {
  // Shapes are shared by every copy, so a dropped weapon costs nothing to show.
  const bare = fog && !!fitted.sight, key = `${id}:${fog}:${bare}`; let b = built.get(key);
  if (!b) built.set(key, (b = shape(id, fog, bare)));
  const { geo: shapes, info } = b, root = new Group(), parts: WeaponModel['parts'] = {}, mats = new Map<Finish, ReturnType<typeof finish>>();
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
  const more = fog && Object.keys(fitted).length ? buildFittings(id, fitted, shared, false) : null; if (more) root.add(more.root);
  return { root, parts, ...info, holds: HOLDS[id], materials: [...mats.values(), ...(more?.materials ?? [])] };
}

/** `bare` leaves the iron sights off, under another sight. */
function shape(id: WeaponId, fog: boolean, bare: boolean): Built {
  const kits = new Map<PartName, Kit>();
  const spare = new Kit(), info = BUILD[id]((name) => { if ((fog && name === 'shell') || (bare && name === 'irons')) return spare; const p = fog ? 'body' : name; if (!kits.has(p)) kits.set(p, new Kit()); return kits.get(p)!; });
  return { geo: [...kits].map(([n, k]) => [n, k.build()]), info };
}
