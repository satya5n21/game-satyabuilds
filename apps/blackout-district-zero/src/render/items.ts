import { AmbientLight, type BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, LinearSRGBColorSpace, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, type Texture, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { type Fitted, PARTS, type PartId } from '../data/attachments.ts';
import type { WeaponId } from '../data/weapons.ts';
import { ITEMS, ITEM_IDS, type ItemId } from '../data/items.ts';
import { partShape } from './attachments.ts';
import { type Finish, Kit } from './kit.ts';
import { type Shared, finish } from './materials.ts';
import { buildWeapon } from './weapons.ts';

type Vec = [number, number, number];
const LIE: Vec = [0, 0, Math.PI / 2];

/** Models of everything that is not a weapon, lying on the ground at the origin. Front is +Z. */
function model(id: ItemId, k: Kit): void {
  if (Object.hasOwn(PARTS, id)) { k.push(0, 0.022, 0, id === 'recoilPad' ? 0 : Math.PI / 2); partShape(id as PartId, k); k.pop(); return; }
  switch (id) {
    case 'long:ar6': for (let i = 0; i < 6; i++) k.box('matte', 0x2f3329, [0.004 * i * i * 0.5, 0.012, 0.115 - i * 0.046], [0.062, 0.024, 0.05], [0, -0.05 * i, 0]); k.cyl('metal', 0xb08a48, [0, 0.013, 0.143], 0.0055, 0.05, 10, LIE); break;
    case 'long:vesk9': k.box('matte', 0x26292a, [0, 0.013, 0], [0.036, 0.024, 0.3]); k.box('matte', 0x6a5d3c, [0, 0.013, -0.156], [0.044, 0.03, 0.02]); k.cyl('metal', 0xb08a48, [0, 0.014, 0.156], 0.005, 0.03, 10, LIE); break;
    case 'long:tarnp9': k.box('metal', 0x3a3d3f, [0, 0.012, 0], [0.034, 0.022, 0.15]); k.box('matte', 0x191b1c, [0, 0.012, -0.075], [0.046, 0.028, 0.05]); k.cyl('metal', 0xb08a48, [0, 0.013, 0.078], 0.005, 0.026, 10, LIE); break;
    case 'dressing': k.bevel('matte', 0x5d6a4c, [0, 0.016, 0], [0.1, 0.03, 0.08], 0.006); k.box('matte', 0xd6d1c4, [0, 0.0315, 0], [0.055, 0.001, 0.016]); k.box('matte', 0xd6d1c4, [0, 0.0315, 0], [0.016, 0.001, 0.05]); break;
    case 'traumaKit': k.bevel('matte', 0x2f3a33, [0, 0.055, 0], [0.27, 0.11, 0.17], 0.016); k.box('matte', 0xd6d1c4, [0, 0.1105, 0], [0.08, 0.002, 0.024]); k.box('matte', 0xd6d1c4, [0, 0.1105, 0], [0.024, 0.002, 0.08]); for (const x of [-0.09, 0.09]) k.box('matte', 0x171a18, [x, 0.056, 0], [0.024, 0.114, 0.176]); break;
    case 'mag:ar6': k.push(0, 0.012, 0); for (let i = 0; i < 4; i++) k.box('matte', 0x2a2d2b, [0.006 * i * i * 0.5, 0, 0.07 - i * 0.046], [0.062, 0.024, 0.05], [0, -0.07 * i, 0]); k.box('matte', 0x202322, [0.03, 0, -0.095], [0.07, 0.028, 0.012], [0, -0.25, 0]); k.box('metal', 0xb08a48, [0, 0.002, 0.099], [0.045, 0.012, 0.012]); k.pop(); break;
    case 'mag:vesk9': k.box('matte', 0x26292a, [0, 0.013, 0], [0.036, 0.024, 0.2]); k.box('matte', 0x1b1d1e, [0, 0.013, -0.104], [0.042, 0.028, 0.012]); k.cyl('metal', 0xb08a48, [0, 0.014, 0.106], 0.005, 0.022, 8, LIE); for (let i = 0; i < 4; i++) k.box('matte', 0x101112, [0, 0.0255, -0.06 + i * 0.04], [0.006, 0.001, 0.012]); break;
    case 'mag:tarnp9': k.box('metal', 0x3a3d3f, [0, 0.012, 0], [0.034, 0.022, 0.1], [0, 0.1, 0]); k.box('matte', 0x191b1c, [-0.005, 0.012, -0.053], [0.044, 0.026, 0.01], [0, 0.1, 0]); k.cyl('metal', 0xb08a48, [0.005, 0.014, 0.054], 0.005, 0.02, 8, LIE); break;
    case '5.6mm': case '9mm': case '12ga': {
      const [c, l, r] = id === '12ga' ? [0x8a2a22, 0.05, 0.0095] : id === '9mm' ? [0xb08a48, 0.02, 0.0052] : [0xb08a48, 0.042, 0.005];
      k.bevel('matte', id === '12ga' ? 0x6d3a2c : id === '9mm' ? 0x59614a : 0x4a5a48, [0, 0.03, -0.012], [0.11, 0.06, 0.075], 0.004); k.box('matte', 0xb9b29a, [0, 0.0605, -0.012], [0.07, 0.001, 0.04]);
      for (let i = 0; i < 5; i++) { const x = -0.045 + i * 0.022, z = 0.05 + (i % 2) * 0.012; k.cyl(id === '12ga' ? 'matte' : 'metal', c, [x, r, z], r, l, 10, [Math.PI / 2, 0, (i - 2) * 0.12]); k.cyl('metal', id === '12ga' ? 0xb08a48 : 0x9a6a48, [x, r, z + l * 0.5], r * 0.8, l * 0.25, 8, [Math.PI / 2, 0, (i - 2) * 0.12], r * 0.3); }
      break;
    }
    case 'bandage': k.cyl('matte', 0xcfcabb, [0, 0.03, 0], 0.03, 0.055, 18, LIE); k.cyl('matte', 0x9e2a22, [0, 0.03, 0], 0.0305, 0.012, 18, LIE); k.box('matte', 0xc4bfae, [0, 0.002, 0.04], [0.055, 0.003, 0.05]); break;
    case 'medkit': k.bevel('matte', 0x7d2a22, [0, 0.045, 0], [0.24, 0.09, 0.15], 0.015); k.box('matte', 0xd6d1c4, [0, 0.0905, 0], [0.07, 0.002, 0.022]); k.box('matte', 0xd6d1c4, [0, 0.0905, 0], [0.022, 0.002, 0.07]); k.box('matte', 0x2a1614, [0, 0.05, 0.077], [0.2, 0.006, 0.004]); k.box('matte', 0x241f1d, [0, 0.055, -0.08], [0.09, 0.02, 0.02]); break;
    case 'ration': k.bevel('paint', 0x6f6a42, [0, 0.012, 0], [0.06, 0.022, 0.13], 0.006); k.box('matte', 0xc9c2a4, [0, 0.0235, 0], [0.045, 0.001, 0.07]); for (const z of [-0.068, 0.068]) k.box('paint', 0x8a8454, [0, 0.012, z], [0.062, 0.004, 0.012]); break;
    case 'peaches': k.cyl('metal', 0xa9aba6, [0, 0.055, 0], 0.042, 0.11, 22); k.cyl('matte', 0xc07a34, [0, 0.055, 0], 0.0425, 0.085, 22); k.box('matte', 0xe0c890, [0, 0.055, 0.0425], [0.045, 0.045, 0.002]); break;
    case 'cola': k.cyl('paint', 0x8a2420, [0, 0.055, 0], 0.031, 0.1, 22); k.cyl('metal', 0xb8bab6, [0, 0.109, 0], 0.031, 0.01, 22, [0, 0, 0], 0.026); k.box('matte', 0xd6d1c4, [0, 0.055, 0.0312], [0.018, 0.075, 0.001]); break;
    case 'plateVest':
      k.bevel('matte', 0x5b5f62, [0, 0.055, 0.02], [0.46, 0.1, 0.44], 0.03); k.bevel('matte', 0x3c4043, [0, 0.115, 0.03], [0.3, 0.03, 0.32], 0.01); for (const x of [-0.14, 0.14]) k.bevel('matte', 0x4c5053, [x, 0.055, -0.24], [0.1, 0.06, 0.16], 0.015); for (const x of [-0.26, 0.26]) k.bevel('matte', 0x4c5053, [x, 0.055, 0.06], [0.07, 0.08, 0.26], 0.012);
      for (let i = 0; i < 5; i++) k.box('matte', 0x2c2f31, [0, 0.131, -0.07 + i * 0.05], [0.26, 0.003, 0.018]); break;
    case 'patrolVest':
      k.bevel('matte', 0x3f4637, [0, 0.05, 0.02], [0.44, 0.09, 0.42], 0.035); for (const x of [-0.13, 0.13]) k.bevel('matte', 0x363c30, [x, 0.05, -0.23], [0.09, 0.05, 0.16], 0.015); for (let i = 0; i < 4; i++) k.box('matte', 0x2a2f26, [0, 0.097, -0.06 + i * 0.055], [0.36, 0.004, 0.022]);
      for (const x of [-0.12, 0, 0.12]) k.bevel('matte', 0x474e3d, [x, 0.108, 0.17], [0.1, 0.05, 0.12], 0.012); break;
    case 'ridgeHelmet': k.ball('matte', 0x464c3c, [0, 0.08, 0], 0.145, [0.9, 0.95, 1.08], 18); k.cyl('matte', 0x3a4032, [0, 0.055, 0.02], 0.142, 0.03, 20, [0.06, 0, 0]); k.box('matte', 0x33382d, [0, 0.2, 0], [0.03, 0.03, 0.24], [0, 0, 0]); k.box('matte', 0x1f211d, [0, 0.03, 0.12], [0.2, 0.018, 0.02]); break;
    case 'chestRig': case 'assaultRig': {
      const big = id === 'assaultRig', c = big ? 0x4c4a3a : 0x5a5038, n = big ? 5 : 4;
      k.box('matte', c, [0, 0.02, 0.05], [0.44, 0.03, 0.2]); for (const x of [-0.14, 0.14]) k.box('matte', c, [x, 0.015, -0.12], [0.05, 0.02, 0.24], [0, x > 0 ? 0.2 : -0.2, 0]);
      for (let i = 0; i < n; i++) { const x = -0.18 + (i * 0.36) / (n - 1); k.bevel('matte', big ? 0x565443 : 0x665b40, [x, 0.05, 0.07], [0.36 / n, 0.05, 0.13], 0.01); k.box('matte', 0x25231b, [x, 0.077, 0.03], [0.02, 0.003, 0.05]); }
      if (big) for (const x of [-0.12, 0.12]) k.bevel('matte', 0x4a4839, [x, 0.045, -0.06], [0.1, 0.05, 0.07], 0.01); break;
    }
    case 'dayPack': case 'fieldPack': {
      const big = id === 'fieldPack', c = big ? 0x434a38 : 0x2f3f50, s = big ? 1.25 : 1;
      k.bevel('matte', c, [0, 0.09 * s, 0], [0.32 * s, 0.17 * s, 0.42 * s], 0.05); k.bevel('matte', big ? 0x4e563f : 0x384a5d, [0, 0.18 * s, 0.08 * s], [0.24 * s, 0.06, 0.2 * s], 0.02); k.box('matte', 0x16181a, [0, 0.212 * s, 0.0], [0.2 * s, 0.004, 0.012]); k.box('matte', 0x1c1f21, [0, 0.12 * s, -0.225 * s], [0.08, 0.02, 0.03]);
      if (big) { k.cyl('matte', 0x6b6248, [0, 0.13, -0.29], 0.07, 0.4, 14, LIE); for (const x of [-0.09, 0.09]) k.box('matte', 0x23261e, [x, 0.235, 0.02], [0.025, 0.006, 0.48]); }
      break;
    }
    case 'watch': k.cyl('metal', 0xb9a468, [0, 0.008, 0], 0.021, 0.012, 22); k.cyl('matte', 0xe2ddcf, [0, 0.0145, 0], 0.017, 0.001, 22); k.box('matte', 0x1a1a1a, [0.003, 0.0155, -0.003], [0.002, 0.001, 0.012], [0, -0.7, 0]); k.box('matte', 0x1a1a1a, [-0.004, 0.0155, 0.002], [0.002, 0.001, 0.009], [0, 1.1, 0]); for (const z of [-0.043, 0.043]) k.box('matte', 0x3d2a1c, [0, 0.005, z], [0.02, 0.005, 0.05]); break;
    case 'necklace': for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; k.ball('metal', 0xd0a848, [Math.cos(a) * 0.048 * (1 + 0.16 * Math.sin(a * 2)), 0.004, Math.sin(a) * 0.055], 0.0042, [1, 1, 1], 6); } k.ball('metal', 0xd0a848, [0, 0.007, 0.071], 0.012, [1, 0.6, 1.25], 12); k.ball('paint', 0x7a1f2a, [0, 0.013, 0.071], 0.006, [1, 0.6, 1.2], 10); break;
    case 'coins': k.bevel('matte', 0x4a2a24, [0, 0.012, 0], [0.26, 0.022, 0.14], 0.005); k.box('matte', 0xb7ad92, [0, 0.0245, 0], [0.235, 0.003, 0.12]); for (let i = 0; i < 8; i++) k.cyl('metal', i % 3 ? 0xb8b9b4 : 0xc09a4a, [-0.087 + (i % 4) * 0.058, 0.028, i < 4 ? -0.029 : 0.029], 0.021, 0.004, 18); break;
    case 'lighter': k.bevel('metal', 0xc4c6c4, [0, 0.028, 0], [0.038, 0.056, 0.013], 0.003); k.box('metal', 0x7f8280, [0, 0.04, 0.0068], [0.038, 0.0012, 0.001]); k.box('metal', 0x8f7a48, [0.004, 0.02, 0.0068], [0.02, 0.003, 0.001]); break;
    case 'phone': k.bevel('matte', 0x1c1e20, [0, 0.008, 0], [0.066, 0.013, 0.135], 0.005); k.box('paint', 0x2b3c44, [0, 0.015, -0.006], [0.056, 0.001, 0.1]); k.box('matte', 0x77807f, [0, 0.0152, 0.055], [0.016, 0.001, 0.007]); break;
    case 'camera': k.bevel('matte', 0x232526, [0, 0.045, 0], [0.14, 0.085, 0.045], 0.008); k.box('metal', 0xa9aba6, [0, 0.092, 0], [0.13, 0.014, 0.042]); k.tube('matte', 0x17191a, [0, 0.045, 0.045], 0.031, 0.05, 20); k.tube('metal', 0x8e908c, [0, 0.045, 0.068], 0.032, 0.006, 20); k.tube('paint', 0x26323c, [0, 0.045, 0.0725], 0.023, 0.002, 18); k.bevel('matte', 0x232526, [0, 0.107, 0], [0.045, 0.025, 0.035], 0.005); k.cyl('metal', 0xa9aba6, [0.05, 0.104, 0], 0.009, 0.012, 12); break;
    case 'laptop': k.bevel('matte', 0x3b3f42, [0, 0.01, 0.03], [0.34, 0.018, 0.23], 0.005); k.box('matte', 0x17191a, [0, 0.0195, 0.0], [0.29, 0.002, 0.1]); k.box('matte', 0x2c2f31, [0, 0.0195, 0.095], [0.09, 0.002, 0.055]); k.push(0, 0.02, -0.085, 0, -0.45); k.box('matte', 0x3b3f42, [0, 0.11, 0], [0.34, 0.22, 0.01]); k.box('paint', 0x1f2f38, [0, 0.112, 0.0056], [0.31, 0.185, 0.001]); k.pop(); for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) k.box('matte', 0x34383a, [-0.128 + i * 0.0232, 0.0215, -0.036 + r * 0.024], [0.018, 0.002, 0.018]); break;
    case 'drive': k.bevel('metal', 0xa2a5a4, [0, 0.013, 0], [0.1, 0.024, 0.145], 0.003); k.box('matte', 0xc7c2ae, [0, 0.0256, 0.012], [0.08, 0.001, 0.08]); k.box('matte', 0x2f4a5c, [0, 0.0262, -0.014], [0.08, 0.001, 0.02]); for (const x of [-0.043, 0.043]) for (const z of [-0.065, 0.065]) k.cyl('metal', 0x606361, [x, 0.0255, z], 0.004, 0.002, 8); break;
    case 'copper': k.cyl('matte', 0x6a543a, [0, 0.01, 0], 0.13, 0.018, 24); k.cyl('metal', 0xb0632e, [0, 0.07, 0], 0.095, 0.11, 26); for (let i = 0; i < 8; i++) k.cyl('metal', 0x8e4c22, [0, 0.024 + i * 0.0135, 0], 0.0965, 0.0035, 26); k.cyl('matte', 0x6a543a, [0, 0.13, 0], 0.13, 0.018, 24); k.cyl('matte', 0x1b1815, [0, 0.14, 0], 0.03, 0.002, 16); break;
    case 'tools': k.box('matte', 0x5c4a32, [0, 0.004, 0], [0.34, 0.008, 0.19]); for (let i = 0; i < 6; i++) { const x = -0.135 + i * 0.054; k.box('matte', 0x6d5a3e, [x, 0.013, 0.05], [0.044, 0.01, 0.08]); if (i % 2) { k.tube('paint', i === 1 ? 0xa03a26 : 0xb08a2a, [x, 0.022, 0.03], 0.01, 0.07, 10); k.tube('metal', 0xb0b3b1, [x, 0.022, -0.045], 0.0035, 0.08, 8); } else { k.box('metal', 0x9a9d9b, [x, 0.02, -0.01], [0.015, 0.007, 0.13]); k.cyl('metal', 0x9a9d9b, [x, 0.02, -0.078], 0.014, 0.008, 6); } } break;
    case 'radio': k.bevel('matte', 0x47503c, [0, 0.13, 0], [0.24, 0.25, 0.09], 0.012); k.box('matte', 0x23261f, [-0.05, 0.1, 0.047], [0.1, 0.11, 0.004]); for (let i = 0; i < 5; i++) k.box('matte', 0x3b4132, [-0.05, 0.06 + i * 0.02, 0.05], [0.09, 0.005, 0.003]); k.box('paint', 0x9aa888, [0.04, 0.2, 0.047], [0.1, 0.03, 0.004]); for (const y of [0.07, 0.13]) k.tube('matte', 0x1b1d1a, [0.065, y, 0.053], 0.018, 0.018, 16); k.cyl('metal', 0x5a5e58, [0.095, 0.36, -0.02], 0.005, 0.22, 8); k.box('matte', 0x2f3529, [0, 0.265, 0], [0.12, 0.02, 0.03]); break;
    case 'pills': for (const [x, z, h, s] of [[-0.016, 0, 0.075, 1], [0.03, 0.014, 0.06, 0.85]] as const) { k.cyl('paint', 0xb0642a, [x, h / 2, z], 0.021 * s, h, 18); k.cyl('matte', 0xe2ded2, [x, h + 0.008, z], 0.023 * s, 0.017, 18); k.box('matte', 0xddd8ca, [x, h * 0.5, z + 0.0208 * s], [0.026, h * 0.55, 0.002]); } break;
    case 'battery': k.bevel('matte', 0x26292b, [0, 0.045, 0], [0.12, 0.08, 0.07], 0.005); k.box('paint', 0xb08a24, [0, 0.05, 0.0355], [0.1, 0.03, 0.002]); for (const x of [-0.035, 0.035]) k.cyl('metal', x > 0 ? 0xa03a2a : 0x8a8d8b, [x, 0.092, 0], 0.009, 0.016, 12); break;
    case 'silverware': k.bevel('matte', 0x33231c, [0, 0.014, 0], [0.3, 0.026, 0.17], 0.006); k.box('matte', 0x5a1f28, [0, 0.028, 0], [0.275, 0.002, 0.145]); for (let i = 0; i < 7; i++) { const x = -0.108 + i * 0.036; k.box('metal', 0xd2d4d0, [x, 0.032, 0.02], [0.007, 0.004, 0.08]); k.ball('metal', 0xd2d4d0, [x, 0.033, -0.035], 0.012, i % 2 ? [1, 0.3, 1.6] : [0.7, 0.3, 2], 10); } break;
    case 'whisky': k.cyl('paint', 0x5e3412, [0, 0.09, 0], 0.041, 0.17, 20); k.cyl('paint', 0x5e3412, [0, 0.195, 0], 0.041, 0.04, 20, [0, 0, 0], 0.015); k.cyl('paint', 0x5e3412, [0, 0.235, 0], 0.014, 0.06, 14); k.cyl('matte', 0x1c1815, [0, 0.272, 0], 0.016, 0.03, 14); k.box('matte', 0xcbbf9a, [0, 0.095, 0.0395], [0.055, 0.075, 0.006]); k.box('matte', 0x7a2a20, [0, 0.112, 0.0432], [0.04, 0.012, 0.001]); break;
    case 'cash': for (let i = 0; i < 3; i++) k.box('matte', [0x74846a, 0x7f8f72, 0x6c7c66][i], [i * 0.004 - 0.004, 0.006 + i * 0.011, i * 0.003], [0.075, 0.01, 0.13], [0, i * 0.16 - 0.16, 0]); k.box('matte', 0xb5ad92, [0.004, 0.0345, 0.006], [0.077, 0.003, 0.022], [0, 0.16, 0]); k.cyl('matte', 0x55644e, [0.004, 0.0338, -0.028], 0.014, 0.001, 14); break;
    case 'dossier': k.bevel('matte', 0x5a3a24, [0, 0.045, 0], [0.36, 0.085, 0.27], 0.012); k.box('matte', 0x3a2416, [0, 0.045, 0.136], [0.35, 0.006, 0.004]); for (const x of [-0.1, 0.1]) k.box('metal', 0xb09a5a, [x, 0.05, 0.139], [0.035, 0.028, 0.006]); k.box('matte', 0x2f1d12, [0, 0.05, 0.158], [0.11, 0.02, 0.02]); k.box('matte', 0xb03a2a, [0.02, 0.0885, 0.02], [0.14, 0.001, 0.05], [0, 0.12, 0]); break;
    case 'medCase': k.bevel('paint', 0xc9c6b8, [0, 0.09, 0], [0.36, 0.17, 0.25], 0.015); k.box('paint', 0x9a2a22, [0, 0.176, 0], [0.11, 0.002, 0.035]); k.box('paint', 0x9a2a22, [0, 0.176, 0], [0.035, 0.002, 0.11]); k.box('matte', 0x55584f, [0, 0.105, 0.126], [0.35, 0.008, 0.004]); for (const x of [-0.12, 0.12]) k.box('metal', 0x8e918d, [x, 0.105, 0.13], [0.035, 0.04, 0.008]); k.box('matte', 0x2a2c2a, [0, 0.12, 0.142], [0.12, 0.02, 0.02]); break;
    case 'keyHollow': k.cyl('paint', 0xb89a2a, [0, 0.003, -0.022], 0.014, 0.004, 14); k.box('metal', 0xaeb1ae, [0, 0.003, 0.014], [0.007, 0.004, 0.056]); k.box('metal', 0xaeb1ae, [0.007, 0.003, 0.034], [0.009, 0.004, 0.006]); k.box('metal', 0xaeb1ae, [0.006, 0.003, 0.022], [0.007, 0.004, 0.005]); break;
    case 'keyMeridian': k.bevel('paint', 0xc9ccc8, [0, 0.003, 0], [0.056, 0.003, 0.088], 0.001); k.box('paint', 0x2f6f8f, [0, 0.0047, -0.03], [0.054, 0.0006, 0.018]); k.box('matte', 0x22282b, [0, 0.0047, 0.022], [0.04, 0.0006, 0.008]); break;
    case 'dogTag': for (const [x, a] of [[-0.008, 0.2], [0.012, -0.25]] as const) k.bevel('metal', 0xaeb1ae, [x, 0.003 + (x > 0 ? 0.003 : 0), 0.015], [0.027, 0.002, 0.048], 0.0008, [0, a, 0]); for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2; k.ball('metal', 0x8e918e, [Math.sin(a) * 0.03, 0.003, -0.045 + Math.cos(a) * 0.035], 0.0022, [1, 1, 1], 5); } break;
  }
}

const cache = new Map<ItemId, Map<Finish, BufferGeometry>>();
function shapes(id: ItemId): Map<Finish, BufferGeometry> { let g = cache.get(id); if (!g) { const k = new Kit(); model(id, k); cache.set(id, (g = k.build())); } return g; }

/** An item lying in the world. */
export function buildItem(id: ItemId, shared: Shared): { root: Group; materials: ReturnType<typeof finish>[] } {
  const root = new Group(), materials: ReturnType<typeof finish>[] = [];
  for (const [kind, geo] of shapes(id)) { const m = finish(kind, 'object', shared), mesh = new Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; materials.push(m); root.add(mesh); }
  return { root, materials };
}

/** Seen from the front instead of from above. */
const STANDING = new Set<ItemId>(['peaches', 'cola', 'lighter', 'camera', 'radio', 'pills', 'battery', 'whisky', 'copper', 'laptop', 'ridgeHelmet']);

/** Draws a picture of every item for the inventory. Returns image addresses by item. */
export const drawIcons = (renderer: WebGLRenderer, environment: Texture, shared: Shared): Record<ItemId, string> => draw(renderer, environment, shared, ITEM_IDS, 64, {});
/** One weapon with what is fitted to it, larger. */
export const drawWeapon = (renderer: WebGLRenderer, environment: Texture, shared: Shared, id: WeaponId, parts: Fitted): string => draw(renderer, environment, shared, [id], ITEMS[id].w > 3 ? 150 : 190, parts)[id];

function draw(renderer: WebGLRenderer, environment: Texture, shared: Shared, ids: ItemId[], CELL: number, parts: Fitted): Record<ItemId, string> {
  const scene = new Scene(), cam = new OrthographicCamera(), out = {} as Record<ItemId, string>, key = new DirectionalLight(0xfff2de, 3.1), rim = new DirectionalLight(0xa8c4e0, 1.5);
  scene.environment = environment; scene.environmentIntensity = 0.7;
  key.position.set(-2, 4, 3); rim.position.set(3, 2, -3); scene.add(key, rim, new AmbientLight(0xffffff, 0.5), new HemisphereLight(0xffffff, 0x404040, 0.6));
  const plain = (kind: string): MeshStandardMaterial => new MeshStandardMaterial({ vertexColors: true, roughness: kind === 'metal' ? 0.42 : kind === 'paint' ? 0.5 : 0.85, metalness: kind === 'metal' ? 0.6 : 0 });
  const materials = { matte: plain('matte'), paint: plain('paint'), metal: plain('metal'), glow: plain('glow') }, canvas = document.createElement('canvas'), c2d = canvas.getContext('2d')!;
  const was = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), space: renderer.outputColorSpace, auto: renderer.shadowMap.enabled };
  renderer.setClearColor(0x000000, 0); renderer.outputColorSpace = LinearSRGBColorSpace;
  for (const id of ids) {
    const d = ITEMS[id], root = new Group(), w = d.w * CELL, h = d.h * CELL, dir = d.weapon && d.kind === 'weapon' ? new Vector3(1, 0.12, 0.05) : STANDING.has(id) ? new Vector3(0.42, 0.5, 1) : new Vector3(0.12, 1, 0.42);
    if (d.kind === 'weapon') { const m = buildWeapon(d.weapon!, shared, true, parts); m.root.traverse((o) => { if (o instanceof Mesh) { const metal = (o.material as MeshStandardMaterial).metalness > 0.4; o.material = metal ? materials.metal : materials.matte; } }); root.add(m.root); }
    else for (const [kind, geo] of shapes(id)) root.add(new Mesh(geo, materials[kind]));
    scene.add(root); root.updateMatrixWorld(true);
    // Fit the view to the shape as seen from here.
    cam.position.copy(dir.normalize().multiplyScalar(5)); cam.up.set(0, STANDING.has(id) || d.kind === 'weapon' ? 1 : 0, STANDING.has(id) || d.kind === 'weapon' ? 0 : -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert(), v = new Vector3(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    root.traverse((o) => { if (!(o instanceof Mesh)) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
    const k = Math.max((x1 - x0) / w, (y1 - y0) / h) * (d.w + d.h > 4 ? 1.08 : 1.24), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    cam.left = cx - (w / 2) * k; cam.right = cx + (w / 2) * k; cam.top = cy + (h / 2) * k; cam.bottom = cy - (h / 2) * k; cam.near = 0.1; cam.far = 20; cam.updateProjectionMatrix();
    const rt = new WebGLRenderTarget(w, h, { samples: 4 }), px = new Uint8Array(w * h * 4); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); rt.dispose();
    canvas.width = w; canvas.height = h; const img = c2d.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, t = (y * w + x) * 4, a = px[s + 3] / 255; for (let c = 0; c < 3; c++) { const l = a ? Math.min(1, (px[s + c] / 255 / a) * (d.kind === 'weapon' || d.kind === 'magazine' ? 3.4 : 1.35)) : 0; img.data[t + c] = 255 * Math.min(1, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055); } img.data[t + 3] = px[s + 3]; }
    c2d.putImageData(img, 0, 0); out[id] = canvas.toDataURL(); scene.remove(root);
  }
  renderer.setRenderTarget(was.target); renderer.setClearColor(was.color, was.alpha); renderer.outputColorSpace = was.space;
  for (const m of Object.values(materials)) m.dispose();
  return out;
}
