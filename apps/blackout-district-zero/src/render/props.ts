import type { BufferGeometry } from 'three';
import { Rng } from '../core/rng.ts';
import type { PropDef } from '../levels/types.ts';
import { type Finish, Kit } from './kit.ts';

const CAR_COLORS = [0x6d2320, 0x2c3a46, 0x8b8c88, 0x3a4636, 0xa49a84, 0x23262a];

/** Models every prop. Front is -Z. Sizes agree with the colliders in `levels/builder.ts`. */
export function buildProps(props: PropDef[], each?: (p: PropDef, from: Map<Finish, number>, to: Map<Finish, number>) => void): Map<Finish, BufferGeometry> {
  const k = new Kit();
  let from = k.mark();
  for (const p of props) {
    k.push(p.x, p.y, p.z, p.yaw);
    model(k, p, new Rng(p.seed * 7717));
    k.pop();
    if (each) { const to = k.mark(); each(p, from, to); from = to; }
  }
  return k.build();
}

/** One prop at the origin of a kit, for things that are built while playing. */
export function fillProp(k: Kit, p: PropDef): void { model(k, p, new Rng(p.seed * 7717)); }

function model(k: Kit, p: PropDef, r: Rng): void {
  switch (p.kind) {
    case 'car': car(k, r); break;
    case 'van': van(k, r); break;
    case 'barrier':
      k.push(0, 0, 0, Math.PI / 2);
      k.side('matte', 0x8d8a82, [[-0.3, 0], [0.3, 0], [0.3, 0.12], [0.14, 0.32], [0.09, 0.88], [-0.09, 0.88], [-0.14, 0.32], [-0.3, 0.12]], 2.58, [0, 0, 0], 0.015);
      for (const x of [-0.9, 0, 0.9]) k.box('paint', r.chance(0.5) ? 0x9c4a1c : 0xb9b4a6, [x, 0.6, 0], [0.42, 0.14, 0.25]);
      k.pop(); break;
    case 'barrel': {
      const c = r.pick([0x35503f, 0x5c3420, 0x31424f, 0x6a5a2a]);
      k.cyl('paint', c, [0, 0.44, 0], 0.27, 0.86, 18);
      for (const y of [0.03, 0.3, 0.58, 0.86]) k.cyl('paint', c, [0, y, 0], 0.285, 0.03, 18);
      k.cyl('metal', 0x3a3a38, [0.12, 0.885, 0.05], 0.035, 0.03, 8); break;
    }
    case 'lamp':
      k.cyl('metal', 0x4c5050, [0, 2.45, 0], 0.085, 4.9, 10, [0, 0, 0], 0.05); k.cyl('matte', 0x6b6a64, [0, 0.12, 0], 0.2, 0.24, 10);
      k.box('metal', 0x4c5050, [0, 4.88, -0.55], [0.06, 0.06, 1.2], [0.06, 0, 0]); k.bevel('metal', 0x3c3f40, [0, 4.9, -1.15], [0.24, 0.12, 0.55], 0.03);
      k.box(p.size ? 'glow' : 'matte', p.size ? 0xffb45e : 0x6f6a5c, [0, 4.835, -1.15], [0.17, 0.012, 0.42]); break;
    case 'floodlight':
      k.box('metal', 0xa8761c, [0, 0.45, 0], [0.7, 0.55, 0.8]); k.cyl('metal', 0x4a4a48, [0, 1.9, 0], 0.04, 2.6, 8);
      k.box('metal', 0x4a4a48, [0, 3.2, 0], [1.2, 0.05, 0.05]);
      for (const x of [-0.42, 0.42]) { k.bevel('metal', 0x2f3132, [x, 3.3, -0.06], [0.42, 0.32, 0.16], 0.02, [0.3, 0, 0]); k.box('glow', 0xfff0d2, [x, 3.29, -0.15], [0.35, 0.25, 0.012], [0.3, 0, 0]); }
      for (const x of [-0.32, 0.32]) k.cyl('matte', 0x1b1b1b, [x, 0.17, 0.32], 0.17, 0.1, 12, [0, 0, Math.PI / 2]); break;
    case 'pallet':
      for (let i = 0; i < 5; i++) k.box('matte', shade(0x8a6c46, r, 0.2), [-0.5 + i * 0.25, 0.128, 0], [0.13, 0.022, 1]);
      for (const z of [-0.43, 0, 0.43]) k.box('matte', 0x755a39, [0, 0.07, z], [1.18, 0.09, 0.09]); break;
    case 'sandbags': {
      const w = p.size ?? 2.4, n = Math.round(w / 0.5);
      for (let row = 0; row < 5; row++) for (let i = 0; i < n - (row % 2); i++) {
        const x = -w / 2 + (i + 0.5 + (row % 2) * 0.5) * (w / n);
        k.ball('matte', shade(0x8f7d59, r, 0.22), [x + r.range(-0.02, 0.02), 0.1 + row * 0.185, r.range(-0.03, 0.03)], 0.27, [1.02, 0.42, 0.92], 8);
      }
      break;
    }
    case 'crate': {
      const s = p.size ?? 1, c = shade(0x86663f, r, 0.15), h = s / 2;
      k.box('matte', c, [0, h, 0], [s * 0.94, s * 0.94, s * 0.94]);
      const t = 0.09 * s, e = s - t;
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box('matte', shade(0x9a7850, r, 0.1), [(x * e) / 2, h, (z * e) / 2], [t, s, t]);
      for (const y of [t / 2, s - t / 2]) for (const q of [-1, 1]) { k.box('matte', shade(0x9a7850, r, 0.1), [0, y, (q * e) / 2], [s, t, t]); k.box('matte', shade(0x9a7850, r, 0.1), [(q * e) / 2, y, 0], [t, t, s]); }
      for (const q of [-1, 1]) k.box('matte', shade(0x9a7850, r, 0.1), [0, h, q * (h - 0.018 * s)], [t, s * 1.18, 0.03 * s], [0, 0, 0.7]); break;
    }
    case 'shelf':
      for (const x of [-0.42, 0.42]) for (const z of [-1.32, 1.32]) k.box('metal', 0x3a5570, [x, 1.75, z], [0.06, 3.5, 0.06]);
      for (const y of [0.09, 0.99, 1.99, 2.99]) { k.box('metal', 0xa05c22, [-0.42, y, 0], [0.05, 0.1, 2.62]); k.box('metal', 0xa05c22, [0.42, y, 0], [0.05, 0.1, 2.62]); k.box('matte', 0x6d5b41, [0, y + 0.03, 0], [0.8, 0.02, 2.6]); }
      for (const [y, a, l] of [[0.14, 0.1, 2], [1.03, -0.35, 1.5], [2.03, 0.3, 1.4]] as const) {
        let z = -a - l / 2;
        while (z < -a + l / 2 - 0.2) { const w = r.range(0.32, 0.55), h = r.range(0.3, 0.55); k.box('matte', shade(r.pick([0x9b7a50, 0x8d7048, 0x55604f, 0x6d6f70]), r, 0.15), [r.range(-0.05, 0.05), y + h / 2, z + w / 2], [r.range(0.5, 0.66), h, w - 0.03], [0, r.range(-0.06, 0.06), 0]); z += w; }
      }
      break;
    case 'table': {
      const w = p.size ?? 1.8;
      k.box('matte', 0x5f4c36, [0, 0.755, 0], [w, 0.045, 0.8]);
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-0.33, 0.33]) k.box('metal', 0x2c2e30, [x, 0.36, z], [0.05, 0.73, 0.05]);
      k.box('matte', 0x39412f, [0, 0.782, 0], [w * 0.9, 0.01, 0.6]); break;
    }
    case 'desk':
      k.box('matte', 0x6b5138, [0, 0.735, 0], [1.5, 0.04, 0.75]); k.box('matte', 0x5a432e, [0, 0.4, -0.33], [1.42, 0.62, 0.03]);
      k.box('matte', 0x50535a, [0.52, 0.36, 0.02], [0.4, 0.7, 0.66]); k.box('matte', 0x5a432e, [-0.72, 0.36, 0], [0.04, 0.72, 0.7]);
      for (const y of [0.16, 0.37, 0.58]) k.box('metal', 0x8b8f92, [0.52, y, 0.36], [0.16, 0.02, 0.02]); break;
    case 'chair': {
      const down = r.chance(0.4);
      k.push(0, down ? 0.28 : 0, 0, 0, down ? 1.5 : 0);
      k.bevel('matte', 0x2b3038, [0, 0.46, 0], [0.46, 0.08, 0.46], 0.02); k.bevel('matte', 0x2b3038, [0, 0.82, 0.22], [0.42, 0.44, 0.07], 0.02); k.cyl('metal', 0x2a2a2a, [0, 0.25, 0], 0.03, 0.4, 8);
      for (let i = 0; i < 5; i++) k.box('metal', 0x2a2a2a, [Math.sin(i * 1.256) * 0.14, 0.05, Math.cos(i * 1.256) * 0.14], [0.04, 0.04, 0.3], [0, i * 1.256, 0]);
      k.pop(); break;
    }
    case 'cabinet':
      k.box('paint', 0x5d6662, [0, 0.67, 0], [0.88, 1.33, 0.43]);
      for (let i = 0; i < 4; i++) { k.box('paint', 0x6a7470, [0, 0.19 + i * 0.32, -0.22], [0.82, 0.29, 0.015]); k.box('metal', 0xa0a4a4, [0, 0.27 + i * 0.32, -0.235], [0.14, 0.02, 0.02]); } break;
    case 'locker':
      k.box('paint', 0x47566a, [0, 0.97, 0.01], [1.18, 1.94, 0.46]);
      for (let i = 0; i < 3; i++) { k.box('paint', 0x506178, [-0.39 + i * 0.39, 0.97, -0.232], [0.36, 1.84, 0.015]); for (let j = 0; j < 4; j++) k.box('matte', 0x1f262f, [-0.39 + i * 0.39, 1.6 + j * 0.05, -0.242], [0.2, 0.014, 0.004]); k.box('metal', 0xa0a4a4, [-0.26 + i * 0.39, 1, -0.25], [0.02, 0.1, 0.02]); } break;
    case 'dumpster':
      k.side('paint', 0x2f4a3a, [[-0.55, 0.12], [0.45, 0.12], [0.55, 1.05], [0.5, 1.12], [-0.55, 1.28]], 1.86, [0, 0, 0], 0.02);
      k.box('matte', 0x1e2220, [0, 1.24, 0], [1.88, 0.05, 1.14], [-0.14, 0, 0]); for (const x of [-0.75, -0.25, 0.25, 0.75]) k.box('paint', 0x28402f, [x, 0.65, 0], [0.06, 1, 1.12]); break;
    case 'cone': {
      const down = r.chance(0.35);
      k.push(0, down ? 0.17 : 0, 0, r.next() * 6, down ? 1.35 : 0);
      k.box('matte', 0x33302c, [0, 0.02, 0], [0.36, 0.04, 0.36]); k.cyl('matte', 0xb4501e, [0, 0.36, 0], 0.13, 0.66, 12, [0, 0, 0], 0.025); k.cyl('matte', 0xc9c6bb, [0, 0.42, 0], 0.098, 0.13, 12, [0, 0, 0], 0.078);
      k.pop(); break;
    }
    case 'rubble': {
      const s = p.size ?? 1.6;
      for (let i = 0; i < 22; i++) { const a = r.next() * 6.3, d = Math.sqrt(r.next()) * s * 0.55, q = r.range(0.08, 0.34) * (1 - (d / s) * 0.8); k.box('matte', shade(r.pick([0x8b867c, 0x7a5444, 0x6d6a64]), r, 0.2), [Math.cos(a) * d, q * 0.4 + (1 - d / s) * 0.12, Math.sin(a) * d], [q * 1.5, q, q * 1.2], [r.next() * 3, r.next() * 3, r.next()]); } break;
    }
    case 'tyres': for (let i = 0; i < 4; i++) { k.cyl('matte', 0x17181a, [r.range(-0.03, 0.03), 0.11 + i * 0.205, r.range(-0.03, 0.03)], 0.34, 0.19, 16); k.cyl('matte', 0x0b0b0c, [0, 0.21 + i * 0.205, 0], 0.18, 0.012, 12); } break;
    case 'strip':
      k.box('paint', 0x9a9c98, [0, 0.03, 0], [0.24, 0.06, 1.3]); for (const x of [-0.055, 0.055]) k.cyl(p.size === 0 ? 'matte' : 'glow', p.size === 0 ? 0x777a78 : 0xe9fff4, [x, -0.015, 0], 0.017, 1.2, 8, [Math.PI / 2, 0, 0]); break;
    case 'papers': for (let i = 0; i < 9; i++) k.box('matte', shade(0xb9b4a4, r, 0.2), [r.range(-0.7, 0.7), 0.003 + i * 0.0006, r.range(-0.7, 0.7)], [0.21, 0.002, 0.297], [0, r.next() * 6, 0]); break;
    case 'sign': {
      const w = Math.max(2.2, (p.text ?? '').length * 0.17);
      k.box('paint', 0x23303a, [0, 0, 0.02], [w, 0.52, 0.05]); k.box('metal', 0x7f8484, [0, 0, 0.0], [w + 0.08, 0.6, 0.04]); break;
    }
    case 'bunk':
      for (const x of [-0.44, 0.44]) for (const z of [-0.95, 0.95]) k.box('metal', 0x3b4038, [x, 0.4, z], [0.05, 0.8, 0.05]);
      k.box('metal', 0x3b4038, [0, 0.3, 0], [0.9, 0.05, 1.9]); k.bevel('matte', 0x6a6a55, [0, 0.4, 0], [0.86, 0.14, 1.86], 0.04); k.bevel('matte', 0x9c9886, [0, 0.5, -0.72], [0.5, 0.1, 0.32], 0.04); k.bevel('matte', 0x47503d, [0.02, 0.48, 0.35], [0.9, 0.05, 1.1], 0.02); break;
    case 'ammoBox':
      k.bevel('paint', 0x4a5236, [0, 0.27, 0], [0.98, 0.52, 0.58], 0.02); k.box('metal', 0x31362a, [0, 0.42, 0], [1, 0.03, 0.6]); for (const x of [-0.3, 0.3]) k.box('metal', 0x8a8a7a, [x, 0.4, -0.3], [0.08, 0.12, 0.03]); k.box('matte', 0xb8a24a, [0, 0.24, -0.294], [0.46, 0.08, 0.004]); break;
    case 'medBox': k.bevel('paint', 0xc9c7bd, [0, 0.35, 0], [0.54, 0.7, 0.22], 0.015); k.box('paint', 0x9a2a22, [0, 0.35, -0.114], [0.28, 0.08, 0.008]); k.box('paint', 0x9a2a22, [0, 0.35, -0.114], [0.08, 0.28, 0.008]); break;
    case 'armourRack':
      k.cyl('metal', 0x2f3234, [0, 0.8, 0], 0.03, 1.6, 8); k.box('metal', 0x2f3234, [0, 0.02, 0], [0.56, 0.04, 0.46]); k.box('metal', 0x2f3234, [0, 1.5, 0], [0.5, 0.04, 0.04]);
      k.bevel('matte', 0x3e4636, [0, 1.2, -0.12], [0.42, 0.52, 0.1], 0.03); k.bevel('matte', 0x3e4636, [0, 1.2, 0.12], [0.42, 0.52, 0.08], 0.03); for (const x of [-0.13, 0, 0.13]) k.bevel('matte', 0x343b2d, [x, 1.05, -0.2], [0.1, 0.17, 0.07], 0.012); break;
    case 'board':
      k.box('metal', 0x3a3d40, [0, 1.35, 0.02], [1.5, 1.1, 0.05]); k.box('matte', 0x1d2a26, [0, 1.35, -0.01], [1.38, 0.98, 0.02]); for (const x of [-0.68, 0.68]) k.box('metal', 0x3a3d40, [x, 0.45, 0.02], [0.05, 0.9, 0.05]);
      for (let i = 0; i < 5; i++) k.box('matte', 0x9fb7a4, [-0.35, 1.68 - i * 0.14, -0.022], [r.range(0.25, 0.55), 0.018, 0.003]);
      for (const [x, y, c] of [[0.3, 1.5, 0xb14a32], [0.45, 1.3, 0xb14a32], [0.18, 1.22, 0xb14a32], [0.36, 1.12, 0xc8a03c]] as const) k.cyl('glow', c, [x, y, -0.024], 0.022, 0.006, 10, [Math.PI / 2, 0, 0]);
      k.bevel('metal', 0x7a1f18, [0.52, 0.92, -0.05], [0.14, 0.1, 0.08], 0.01); break;
    case 'target':
      for (const x of [-0.2, 0.2]) k.box('metal', 0x35302a, [x, 0.5, 0.05], [0.05, 1, 0.05]); k.box('metal', 0x35302a, [0, 0.03, 0.05], [0.6, 0.06, 0.5]);
      k.box('paint', 0xb0aca0, [0, 1.24, 0], [0.46, 0.58, 0.03]); k.cyl('paint', 0xb0aca0, [0, 1.6, 0], 0.11, 0.03, 16, [Math.PI / 2, 0, 0]); k.cyl('paint', 0x8f2f22, [0, 1.4, -0.017], 0.1, 0.006, 18, [Math.PI / 2, 0, 0]); break;
    case 'radiator': for (let i = 0; i < 9; i++) k.bevel('paint', 0xa8a697, [-0.48 + i * 0.12, 0.42, 0], [0.09, 0.6, 0.1], 0.015); break;
    case 'monitor':
      k.bevel('matte', 0x202326, [-0.25, 0.25, -0.05], [0.5, 0.34, 0.05], 0.01); k.box('matte', 0x0b0f12, [-0.25, 0.25, -0.022], [0.45, 0.29, 0.005]); k.cyl('matte', 0x202326, [-0.25, 0.05, -0.05], 0.03, 0.12, 8); k.box('matte', 0x202326, [-0.25, 0.01, -0.04], [0.22, 0.02, 0.16]);
      k.box('matte', 0x2d3135, [-0.22, 0.012, 0.2], [0.4, 0.02, 0.14]); k.box('matte', 0xa9a492, [0.26, 0.02, 0.1], [0.22, 0.04, 0.3], [0, 0.3, 0]); break;
    case 'fence': {
      const w = p.size ?? 3;
      for (const x of [-w / 2, 0, w / 2]) k.cyl('metal', 0x7b7f80, [x, 1.05, 0], 0.03, 2.1, 8);
      for (const y of [0.1, 1.05, 2.05]) k.box('metal', 0x7b7f80, [0, y, 0], [w, 0.03, 0.03]); for (let i = 1; i < w * 7; i++) k.box('metal', 0x646869, [-w / 2 + i / 7, 1.07, 0], [0.008, 1.95, 0.008]); break;
    }
    case 'tarp': k.ball('matte', 0x3a4c3c, [0, 0, 0], 0.72, [1.05, 0.14, 0.95], 12); break;
    case 'forklift':
      k.bevel('paint', 0xb07a1c, [0, 0.62, 0.35], [1.05, 0.72, 1.2], 0.06); k.box('matte', 0x23272a, [0, 0.45, -0.5], [1, 0.4, 0.6]); k.bevel('matte', 0x1d2023, [0, 1.06, 0.1], [0.5, 0.12, 0.5], 0.03);
      for (const x of [-0.46, 0.46]) { k.box('metal', 0x2a2c2e, [x, 1.4, -0.55], [0.06, 1.5, 0.06]); k.box('metal', 0x2a2c2e, [x, 1.4, 0.75], [0.06, 1.5, 0.06]); }
      k.box('metal', 0x2a2c2e, [0, 2.14, 0.1], [1, 0.06, 1.4]); for (const x of [-0.3, 0.3]) { k.box('metal', 0x3a3c3e, [x, 1.05, -1], [0.1, 2, 0.12]); k.box('metal', 0x55585a, [x, 0.14, -1.6], [0.12, 0.04, 1.1]); }
      for (const x of [-0.48, 0.48]) for (const z of [-0.6, 0.75]) k.cyl('matte', 0x141517, [x, 0.27, z], 0.27, 0.2, 14, [0, 0, Math.PI / 2]); break;
    case 'generator':
      k.bevel('paint', 0x8d5a1e, [0, 0.74, 0], [1.06, 0.95, 2.05], 0.03); k.box('metal', 0x2b2d2f, [0, 0.14, 0], [1.1, 0.24, 2.1]); for (let i = 0; i < 9; i++) k.box('matte', 0x1b1c1d, [0.535, 0.55 + i * 0.05, 0.4], [0.01, 0.022, 0.8]);
      k.box('metal', 0x35383a, [-0.535, 0.85, -0.5], [0.02, 0.35, 0.5]); k.cyl('metal', 0x4a4038, [0.25, 1.4, 0.7], 0.05, 0.4, 10); k.box('glow', 0x53d068, [-0.55, 0.95, -0.62], [0.01, 0.03, 0.03]); break;
    case 'pipe': k.cyl('metal', 0x6d6f6c, [0, 3.4, 0], 0.07, 6.8, 10); for (const y of [1, 3, 5]) k.box('metal', 0x4b4d4c, [-0.05, y, 0], [0.18, 0.05, 0.2]); break;
    case 'cable': for (let i = 0; i < 9; i++) k.cyl('matte', 0x111213, [Math.sin(i * 0.8) * 0.14, 0.014, -1.6 + i * 0.4], 0.013, 0.44, 6, [Math.PI / 2, Math.cos(i * 0.8) * 0.3, 0]); break;
    case 'weeds': for (let i = 0; i < 26; i++) { const a = r.next() * 6.3, d = r.next() * 0.7, h = r.range(0.15, 0.55); k.box('matte', shade(0x4c5230, r, 0.4), [Math.cos(a) * d, h / 2, Math.sin(a) * d], [0.012, h, 0.03], [r.range(-0.4, 0.4), r.next() * 3, r.range(-0.4, 0.4)]); } break;
    case 'duffel': k.ball('matte', r.pick([0x3b4436, 0x2e3440, 0x4e3b2c]), [0, 0.15, 0], 0.19, [1.95, 0.85, 0.95], 12); for (const x of [-0.2, 0.2]) k.box('matte', 0x1f2122, [x, 0.17, 0], [0.04, 0.3, 0.375]); k.box('matte', 0x1f2122, [0, 0.33, 0], [0.42, 0.02, 0.03]); break;
    case 'safe':
      k.bevel('paint', 0x3b4147, [0, 0.41, 0], [0.62, 0.82, 0.54], 0.015); k.bevel('paint', 0x4a5158, [0, 0.42, -0.275], [0.52, 0.7, 0.03], 0.01); k.cyl('metal', 0xb0b2ae, [-0.12, 0.47, -0.3], 0.055, 0.03, 18, [Math.PI / 2, 0, 0]);
      k.box('metal', 0xb0b2ae, [0.12, 0.47, -0.31], [0.03, 0.17, 0.03]); break;
    case 'register': k.bevel('matte', 0x2c3032, [0, 0.07, 0], [0.42, 0.13, 0.42], 0.012); k.bevel('matte', 0x3a4043, [0, 0.19, 0.04], [0.4, 0.13, 0.28], 0.015, [-0.35, 0, 0]); k.box('matte', 0x7f9a86, [0, 0.31, 0.12], [0.24, 0.08, 0.02]); for (let i = 0; i < 12; i++) k.box('matte', 0xb8b4a6, [-0.12 + (i % 4) * 0.08, 0.235 - Math.floor(i / 4) * 0.03, -0.09 + Math.floor(i / 4) * 0.0 + (Math.floor(i / 4) - 1) * -0.07], [0.05, 0.02, 0.045]); break;
    case 'fridge': k.bevel('paint', 0xb7b8b0, [0, 0.9, 0.01], [0.7, 1.78, 0.64], 0.02); k.box('matte', 0x5d605c, [0, 1.24, -0.32], [0.68, 0.012, 0.01]); for (const [y, h] of [[1.5, 0.22], [0.98, 0.34]] as const) k.box('metal', 0xd0d2ce, [0.28, y, -0.345], [0.025, h, 0.03]); break;
    case 'toolChest': k.bevel('paint', 0x8a2f22, [0, 0.5, 0], [0.84, 0.84, 0.48], 0.012); for (let i = 0; i < 5; i++) { k.box('paint', 0x9c3b2c, [0, 0.2 + i * 0.155, -0.245], [0.76, 0.135, 0.012]); k.box('metal', 0xb8bab4, [0, 0.245 + i * 0.155, -0.258], [0.6, 0.018, 0.018]); } for (const x of [-0.34, 0.34]) k.cyl('matte', 0x191a1a, [x, 0.05, 0.15], 0.05, 0.05, 10, [0, 0, Math.PI / 2]); break;
    case 'dresser': { const c = r.pick([0x6d4e33, 0x7d6444, 0x54402f]); k.box('matte', c, [0, 0.46, 0], [1.14, 0.86, 0.47]); k.box('matte', shade(c, r, 0.15), [0, 0.9, 0], [1.2, 0.035, 0.52]); for (let i = 0; i < 3; i++) for (const x of [-0.28, 0.28]) { k.box('matte', shade(c, r, 0.12), [x, 0.2 + i * 0.27, -0.24], [0.52, 0.235, 0.014]); k.cyl('metal', 0xa08a54, [x, 0.2 + i * 0.27, -0.258], 0.016, 0.022, 8, [Math.PI / 2, 0, 0]); } break; }
    case 'bed': { const c = r.pick([0x59606a, 0x6b5c4e, 0x4e5a50]); k.box('matte', 0x5e452f, [0, 0.2, 0], [1.5, 0.22, 2]); k.box('matte', 0x5e452f, [0, 0.55, -1], [1.54, 0.85, 0.05]); k.bevel('matte', 0xa8a392, [0, 0.4, 0.01], [1.44, 0.2, 1.92], 0.05); k.bevel('matte', c, [r.range(-0.06, 0.06), 0.49, 0.36], [1.52, 0.07, 1.2], 0.03, [0, r.range(-0.08, 0.08), 0]); for (const x of [-0.36, 0.36]) k.bevel('matte', 0xb5b0a0, [x, 0.54, -0.68], [0.58, 0.12, 0.36], 0.05, [0, r.range(-0.3, 0.3), 0]); break; }
    case 'sofa': { const c = r.pick([0x5a4438, 0x3f4a48, 0x6a6046]); k.bevel('matte', c, [0, 0.24, 0], [1.94, 0.34, 0.84], 0.04); k.bevel('matte', c, [0, 0.6, 0.33], [1.94, 0.5, 0.2], 0.05); for (const x of [-0.88, 0.88]) k.bevel('matte', shade(c, r, 0.1), [x, 0.4, 0], [0.18, 0.4, 0.84], 0.05); for (const x of [-0.4, 0.4]) k.bevel('matte', shade(c, r, 0.12), [x, 0.46, -0.06], [0.76, 0.13, 0.66], 0.04, [0, r.range(-0.05, 0.05), 0]); break; }
    case 'stove': k.bevel('paint', 0xaaa99f, [0, 0.45, 0], [0.61, 0.9, 0.6], 0.012); k.box('matte', 0x15171a, [0, 0.42, -0.305], [0.46, 0.36, 0.01]); k.box('metal', 0xc0c2be, [0, 0.66, -0.33], [0.48, 0.02, 0.03]); for (const x of [-0.14, 0.14]) for (const z of [-0.13, 0.14]) k.cyl('matte', 0x1c1d1e, [x, 0.91, z], 0.09, 0.015, 14); for (let i = 0; i < 4; i++) k.cyl('matte', 0x2a2b2b, [-0.2 + i * 0.13, 0.8, -0.31], 0.022, 0.03, 10, [Math.PI / 2, 0, 0]); break;
    case 'counter': { const w = p.size ?? 2.4; k.box('matte', 0x5d4a37, [0, 0.49, 0.02], [w - 0.04, 0.98, 0.54]); k.box('matte', 0x8f8a7c, [0, 1, 0], [w, 0.045, 0.64]); for (let i = 0; i < Math.round(w / 0.6); i++) k.box('matte', 0x6b563f, [-w / 2 + (i + 0.5) * (w / Math.round(w / 0.6)), 0.52, -0.255], [w / Math.round(w / 0.6) - 0.03, 0.82, 0.014]); break; }
    case 'rack': {
      const w = p.size ?? 2.4;
      k.box('metal', 0x8e9290, [0, 0.76, 0], [w, 1.52, 0.03]); for (const x of [-w / 2, w / 2]) k.box('metal', 0x7d817f, [x, 0.76, 0], [0.04, 1.52, 0.6]);
      for (const y of [0.1, 0.5, 0.9, 1.28]) k.box('metal', 0x9da19e, [0, y, 0], [w, 0.025, 0.6]);
      // Mostly emptied: a few tins, boxes and bottles are left.
      for (const y of [0.115, 0.515, 0.915, 1.295]) for (const z of [-0.18, 0.18]) for (let x = -w / 2 + 0.15; x < w / 2 - 0.1; x += 0.17) { if (!r.chance(0.24)) continue; const c = r.pick([0x8c3a2a, 0xb09a5a, 0x3f5d6b, 0x5b6b45, 0xa9a596]); if (r.chance(0.5)) k.cyl('paint', c, [x, y + 0.06, z + r.range(-0.05, 0.05)], 0.038, 0.12, 9); else k.box('matte', c, [x, y + 0.09, z], [0.11, 0.18, 0.06], [0, r.range(-0.3, 0.3), 0]); } break;
    }
    case 'bus': {
      const c = 0x8c8f86, d = 0x7a2d24;
      k.bevel('paint', c, [0, 0.82, 0], [2.48, 0.92, 10.3], 0.05); k.box('paint', d, [0, 1.12, 0], [2.52, 0.16, 10.32]); k.bevel('matte', 0x0f1416, [0, 1.85, 0], [2.4, 1.16, 10.2], 0.04); k.bevel('paint', c, [0, 2.66, 0], [2.48, 0.5, 10.3], 0.08);
      for (const x of [-1.22, 1.22]) for (let i = 0; i < 8; i++) k.box('paint', c, [x, 1.85, -4.9 + i * 1.4], [0.06, 1.2, 0.12]);
      for (const x of [-1.24]) for (const z of [-3.9, 0.7]) { k.box('matte', 0x191c1d, [x, 1.36, z], [0.04, 1.9, 1.1]); k.box('metal', 0x5d6162, [x - 0.01, 1.36, z], [0.04, 1.9, 0.04]); }
      for (const z of [-3.4, 3.1]) for (const x of [-1.08, 1.08]) { k.cyl('matte', 0x121314, [x, 0.46, z], 0.46, 0.3, 18, [0, 0, Math.PI / 2]); k.cyl('metal', 0x64686a, [x + Math.sign(x) * 0.14, 0.46, z], 0.22, 0.04, 12, [0, 0, Math.PI / 2]); }
      k.box('matte', 0x141617, [0, 0.5, -5.17], [2.3, 0.3, 0.06]); for (const x of [-0.95, 0.95]) { k.box('metal', 0xb8bab4, [x, 0.78, -5.16], [0.36, 0.2, 0.05]); k.box('matte', 0x5d1512, [x, 0.78, 5.16], [0.2, 0.3, 0.05]); } k.box('matte', 0x1d2322, [0, 2.66, -5.16], [1.6, 0.26, 0.03]); break;
    }
    case 'trafficLight':
      k.cyl('metal', 0x3e4344, [0, 1.7, 0], 0.07, 3.4, 10); k.box('metal', 0x3e4344, [0, 3.36, -1.1], [0.07, 0.07, 2.2]);
      for (const at of [[0, 2.6, -0.14], [0, 3.1, -2.1]] as const) { k.bevel('matte', 0x1d2021, [at[0], at[1], at[2]], [0.24, 0.74, 0.2], 0.02); for (const [i, c] of [0x4a1512, 0x4d3a12, 0x123a22].entries()) k.cyl('matte', c, [at[0], at[1] + 0.22 - i * 0.22, at[2] - 0.105], 0.075, 0.015, 14, [Math.PI / 2, 0, 0]); } break;
    case 'bench': for (let i = 0; i < 4; i++) k.box('matte', shade(0x7a5f41, r, 0.15), [0, 0.45, -0.18 + i * 0.12], [1.7, 0.035, 0.1]); for (let i = 0; i < 3; i++) k.box('matte', shade(0x7a5f41, r, 0.15), [0, 0.58 + i * 0.13, 0.25 + i * 0.02], [1.7, 0.1, 0.03]); for (const x of [-0.7, 0.7]) { k.box('metal', 0x2d3133, [x, 0.22, 0], [0.06, 0.44, 0.46]); k.box('metal', 0x2d3133, [x, 0.65, 0.27], [0.05, 0.45, 0.04]); } break;
    case 'planter': {
      const w = p.size ?? 1.6; k.bevel('matte', 0x85817a, [0, 0.3, 0], [w, 0.6, 0.8], 0.03); k.box('matte', 0x2e251c, [0, 0.59, 0], [w - 0.16, 0.04, 0.64]);
      for (let i = 0; i < 26; i++) k.box('matte', shade(0x525a34, r, 0.4), [r.range(-w / 2 + 0.12, w / 2 - 0.12), 0.75, r.range(-0.26, 0.26)], [0.012, r.range(0.25, 0.6), 0.04], [r.range(-0.4, 0.4), r.next() * 3, r.range(-0.4, 0.4)]); break;
    }
    case 'awning': { const w = p.size ?? 3; for (let i = 0; i < Math.round(w / 0.5); i++) k.box('matte', i % 2 ? 0xa39c88 : 0x6d3229, [-w / 2 + (i + 0.5) * (w / Math.round(w / 0.5)), 0, -0.6], [w / Math.round(w / 0.5), 0.03, 1.3], [-0.4, 0, 0]); for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box('metal', 0x3d4142, [x, -0.2, -0.55], [0.03, 0.03, 1.15]); break; }
    case 'ramp': {
      const [w, h, l] = p.dims ?? [4, 2, 12], a = Math.atan2(h, l), n = 14, len = Math.hypot(h, l) / n;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; for (const s of [-0.25, 0.25]) k.box('matte', 0x77756f, [s * w, t * h - 0.1, -t * l], [w / 2, 0.2, len + 0.01], [a, 0, 0]); }
      for (let i = 0; i < n * 2; i++) { const t = (i + 0.5) / (n * 2); k.box('matte', 0x5e5c57, [0, t * h + 0.005, -t * l], [w * 0.9, 0.012, 0.05], [a, 0, 0]); } break;
    }
    case 'mapTable':
      k.box('matte', 0x5b4631, [0, 0.88, 0], [2.2, 0.07, 1.2]); for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) k.box('matte', 0x4a3827, [x, 0.42, z], [0.09, 0.85, 0.09]); k.box('matte', 0xa79f86, [0, 0.922, 0], [1.7, 0.006, 0.95], [0, 0.03, 0]);
      for (let i = 0; i < 22; i++) { const a = r.chance(0.5); k.box('matte', r.pick([0x6f6a58, 0x7c5a48, 0x586558]), [r.range(-0.7, 0.7), 0.927, r.range(-0.38, 0.38)], a ? [r.range(0.1, 0.5), 0.002, 0.012] : [0.012, 0.002, r.range(0.1, 0.4)], [0, 0.03, 0]); } for (const [x, z] of [[-0.4, 0.1], [0.3, -0.2], [0.5, 0.25]]) k.cyl('paint', 0xa8392a, [x, 0.95, z], 0.014, 0.05, 8); k.cyl('matte', 0xb9b3a0, [0.9, 0.97, -0.4], 0.04, 0.1, 12); break;
    case 'phone':
      k.bevel('matte', 0x24282a, [0, 0.045, 0], [0.24, 0.08, 0.22], 0.02); k.cyl('matte', 0x9b978a, [0, 0.09, -0.02], 0.06, 0.012, 18); k.bevel('matte', 0x1b1e20, [0, 0.13, 0.06], [0.27, 0.04, 0.05], 0.015); for (const x of [-0.11, 0.11]) k.cyl('matte', 0x1b1e20, [x, 0.115, 0.06], 0.032, 0.04, 12); for (let i = 0; i < 7; i++) k.cyl('matte', 0x1b1e20, [-0.18 - i * 0.05, 0.012, 0.08 + Math.sin(i) * 0.03], 0.01, 0.06, 6, [0, 0, Math.PI / 2]); break;
    case 'stash':
      for (const s of [-1, 0, 1]) { k.bevel('paint', shade(0x47523f, r, 0.08), [s * 0.86, 1.04, 0], [0.84, 2.06, 0.58], 0.012); for (const y of [0.35, 1.04, 1.72]) k.box('paint', shade(0x525e48, r, 0.06), [s * 0.86, y, -0.298], [0.76, 0.62, 0.012]); k.box('metal', 0xb0b2ac, [s * 0.86 + 0.3, 1.04, -0.315], [0.025, 0.16, 0.025]); }
      k.bevel('matte', 0x5a4a36, [-0.7, 2.2, 0], [0.7, 0.24, 0.44], 0.02); k.bevel('matte', 0x3a4a3a, [0.5, 2.19, 0], [0.9, 0.22, 0.4], 0.02); break;
    case 'acUnit': k.bevel('paint', 0x8e918b, [0, 0.52, 0], [1.28, 0.92, 0.86], 0.02); k.cyl('matte', 0x1d2022, [0, 0.985, 0], 0.36, 0.02, 22); for (let i = 0; i < 6; i++) k.box('metal', 0x6d706c, [0, 1, 0], [0.7, 0.012, 0.02], [0, (i * Math.PI) / 6, 0]); for (let i = 0; i < 10; i++) k.box('matte', 0x4a4d4b, [0, 0.2 + i * 0.07, -0.435], [1.1, 0.02, 0.012]); break;
    case 'waterTank': for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) k.box('metal', 0x4b4038, [x, 0.4, z], [0.1, 0.8, 0.1]); k.cyl('metal', 0x7d6a58, [0, 1.65, 0], 0.95, 1.7, 22); for (const y of [0.95, 1.65, 2.35]) k.cyl('metal', 0x5c4d40, [0, y, 0], 0.965, 0.05, 22); k.cyl('metal', 0x6a594a, [0, 2.6, 0], 0.98, 0.25, 22, [0, 0, 0], 0.25); break;
    case 'tent':
      for (const s of [-1, 1]) { k.box('matte', 0x767a68, [s * 1.48, 0.85, 0], [0.03, 1.7, 4]); k.box('matte', 0x7f8370, [s * 0.76, 1.98, 0], [1.62, 0.03, 4.1], [0, 0, -s * 0.4]); } k.box('matte', 0x6c705f, [0, 0.95, 2], [2.96, 1.9, 0.03]);
      for (const x of [-1.46, 0, 1.46]) for (const z of [-1.98, 1.98]) k.cyl('metal', 0x54585a, [x, x ? 0.86 : 1.15, z], 0.025, x ? 1.72 : 2.3, 8); k.box('paint', 0x9a2a22, [0, 1.35, 2.02], [0.5, 0.16, 0.01]); k.box('paint', 0x9a2a22, [0, 1.35, 2.02], [0.16, 0.5, 0.01]); break;
    case 'blastDoor': k.bevel('paint', 0x4a5358, [0, 1.3, 0], [2.3, 2.56, 0.24], 0.03); k.box('metal', 0x31373a, [0, 1.3, 0.02], [2.6, 2.74, 0.12]); for (const y of [0.45, 1.3, 2.15]) k.box('paint', 0x586369, [0, y, -0.13], [2.1, 0.16, 0.06]); k.cyl('metal', 0xa3a5a0, [0.62, 1.3, -0.2], 0.2, 0.03, 20, [Math.PI / 2, 0, 0]); for (let i = 0; i < 4; i++) k.box('metal', 0x8b8d88, [0.62, 1.3, -0.2], [0.42, 0.025, 0.025], [0, 0, (i * Math.PI) / 4]); for (let i = 0; i < 6; i++) k.box('paint', i % 2 ? 0x1c1d1d : 0xb08a24, [-1 + i * 0.4, 0.12, -0.125], [0.4, 0.16, 0.012]); break;
    case 'corkboard': k.box('matte', 0x4d3a28, [0, 0, 0.01], [1.9, 1.2, 0.04]); k.box('matte', 0x8f7248, [0, 0, -0.014], [1.78, 1.08, 0.015]); for (let i = 0; i < 13; i++) { const x = r.range(-0.72, 0.72), y = r.range(-0.4, 0.4); k.box('matte', shade(r.pick([0xb9b4a0, 0x9e9a8a, 0xa8946c]), r, 0.15), [x, y, -0.026 - i * 0.0006], [r.range(0.14, 0.3), r.range(0.14, 0.26), 0.002], [0, 0, r.range(-0.14, 0.14)]); k.cyl('paint', 0xa8392a, [x, y + 0.07, -0.04], 0.009, 0.014, 8, [Math.PI / 2, 0, 0]); } break;
    case 'tree': {
      k.cyl('matte', 0x40362c, [0, 1.6, 0], 0.13, 3.2, 9, [0, 0, 0], 0.08);
      const branch = (x: number, y: number, z: number, yaw: number, pitch: number, len: number, w: number, n: number): void => { const ex = x + Math.sin(yaw) * Math.cos(pitch) * len, ey = y + Math.sin(pitch) * len, ez = z + Math.cos(yaw) * Math.cos(pitch) * len; k.push((x + ex) / 2, (y + ey) / 2, (z + ez) / 2, yaw, Math.PI / 2 - pitch); k.cyl('matte', 0x40362c, [0, 0, 0], w, len, 6, [0, 0, 0], w * 0.6); k.pop(); if (n) for (let i = 0; i < 3; i++) branch(ex, ey, ez, yaw + r.range(-1.1, 1.1), pitch + r.range(-0.3, 0.5), len * r.range(0.5, 0.75), w * 0.55, n - 1); };
      for (let i = 0; i < 6; i++) branch(0, r.range(1.9, 3.1), 0, i * 1.05 + r.range(-0.3, 0.3), r.range(0.4, 0.95), r.range(0.9, 1.5), 0.05, 2); break;
    }
    case 'pine': {
      const h = r.range(8.5, 13), lean = r.range(-0.03, 0.03), low = r.range(1.7, 2.7), n = 7;
      k.push(0, 0, 0, r.next() * 6, lean, lean);
      k.cyl('matte', shade(0x3d2f24, r, 0.15), [0, h * 0.46, 0], 0.2, h * 0.94, 7, [0, 0, 0], 0.05);
      for (let i = 0; i < 4; i++) k.cyl('matte', 0x2c231b, [Math.cos(i * 1.9) * 0.24, low * 0.55 + i * 0.22, Math.sin(i * 1.9) * 0.24], 0.015, 0.5, 4, [0, -i * 1.9, Math.PI / 2 - 0.3]);
      // Layered skirts of needles, open underneath.
      for (let i = 0; i < n; i++) { const t = i / (n - 1), y = low + (h - low) * (t * 0.9 + 0.08), w = (1 - t * 0.86) * h * 0.17 * r.range(0.86, 1.14); k.cyl('matte', shade(i % 2 ? 0x2a3522 : 0x25301f, r, 0.22), [r.range(-0.08, 0.08), y, r.range(-0.08, 0.08)], w, (h - low) * 0.23, 8, [0, r.next() * 3, 0], w * 0.12); }
      k.pop(); break;
    }
    case 'bush': { const s = p.size ?? 1.6; for (let i = 0; i < 9; i++) { const a = i * 0.9 + r.next(), d = i ? s * r.range(0.14, 0.34) : 0; k.ball('matte', shade(r.pick([0x38421f, 0x424a26, 0x4a4524]), r, 0.25), [Math.cos(a) * d, r.range(0.38, 0.92), Math.sin(a) * d], s * r.range(0.22, 0.33), [1, 0.85, 1], 6); } for (let i = 0; i < 22; i++) { const a = r.next() * 6.3, d = s * r.range(0.25, 0.52); k.box('matte', shade(0x4d5228, r, 0.4), [Math.cos(a) * d, r.range(0.5, 1.15), Math.sin(a) * d], [0.02, r.range(0.25, 0.5), 0.07], [r.range(-0.6, 0.6), a, r.range(-0.6, 0.6)]); } break; }
    case 'rock': { const s = p.size ?? 1.6; k.ball('matte', shade(0x6b675e, r, 0.1), [0, s * 0.2, 0], s * 0.52, [1, 0.86, 0.8], 7); for (let i = 0; i < 3; i++) { const a = r.next() * 6.3; k.ball('matte', shade(0x625e55, r, 0.12), [Math.cos(a) * s * 0.36, s * 0.1, Math.sin(a) * s * 0.3], s * r.range(0.18, 0.28), [1.1, 0.8, 1], 6); } k.ball('matte', 0x3c4526, [s * 0.05, s * 0.53, 0], s * 0.22, [1.2, 0.35, 1], 6); break; }
    case 'log': { const w = p.size ?? 3.4; k.cyl('matte', 0x46372a, [0, 0.25, 0], 0.26, w, 10, [0, 0, Math.PI / 2], 0.22); for (const x of [-w / 2 - 0.002, w / 2 + 0.002]) k.cyl('matte', 0x8a6c48, [x, 0.25, 0], 0.2, 0.01, 10, [0, 0, Math.PI / 2]); k.cyl('matte', 0x3a2d22, [w * 0.2, 0.52, 0.08], 0.05, 0.4, 6, [0.4, 0, -0.3]); break; }
    case 'campfire':
      for (let i = 0; i < 9; i++) k.ball('matte', shade(0x5e5a52, r, 0.2), [Math.cos(i * 0.7) * 0.44, 0.07, Math.sin(i * 0.7) * 0.44], 0.12, [1, 0.8, 1], 6);
      for (let i = 0; i < 5; i++) k.cyl('matte', 0x1b1613, [Math.cos(i * 1.26) * 0.13, 0.15, Math.sin(i * 1.26) * 0.13], 0.045, 0.5, 6, [0.9, -i * 1.26 + 1.57, 0]);
      for (let i = 0; i < 7; i++) k.box('glow', r.pick([0xff7a22, 0xff5010, 0xffa040]), [r.range(-0.16, 0.16), 0.07, r.range(-0.16, 0.16)], [0.08, 0.05, 0.08], [r.next(), r.next(), 0]); break;
    case 'alarmPanel':
      k.bevel('paint', 0x9b9d98, [0, 0.2, 0], [0.34, 0.44, 0.12], 0.012); k.box('paint', 0x8c1d16, [0, 0.33, -0.064], [0.3, 0.1, 0.006]); k.cyl('paint', 0xb3261c, [0, 0.17, -0.075], 0.055, 0.04, 16, [Math.PI / 2, 0, 0]); k.cyl('metal', 0xd0b13c, [0, 0.17, -0.062], 0.08, 0.012, 18, [Math.PI / 2, 0, 0]); k.box('glow', 0xff3a26, [0.11, 0.05, -0.063], [0.03, 0.03, 0.006]);
      k.cyl('metal', 0x5d6162, [0, 0.72, 0.02], 0.02, 0.6, 8); k.cyl('paint', 0x8c1d16, [0, 1.08, 0], 0.09, 0.12, 14); break;
    case 'transmitter':
      k.bevel('paint', 0x3f4a42, [0, 0.55, 0], [0.68, 1.08, 0.46], 0.02); k.box('matte', 0x1c211e, [0, 0.82, -0.235], [0.56, 0.36, 0.01]); for (let i = 0; i < 4; i++) k.cyl('metal', 0xa7aaa4, [-0.19 + i * 0.125, 0.52, -0.24], 0.032, 0.03, 12, [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) k.box(i % 2 ? 'glow' : 'matte', i % 2 ? 0x52e08a : 0x2b322d, [-0.2 + i * 0.08, 0.92, -0.243], [0.03, 0.03, 0.004]); k.box('matte', 0xb1aa92, [0.08, 0.74, -0.243], [0.24, 0.1, 0.004]);
      k.cyl('metal', 0x7d817d, [0.22, 1.75, 0.1], 0.012, 1.4, 6); k.cyl('metal', 0x7d817d, [-0.22, 1.5, 0.1], 0.009, 0.9, 6); break;
    case 'mast':
      for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [0, 0.45]] as const) k.cyl('metal', 0x7a4638, [x, 9, z], 0.045, 18, 6);
      for (let i = 0; i < 18; i++) { k.box('metal', i % 6 < 3 ? 0x9a4a38 : 0xb3b1a8, [0, i + 0.5, -0.42], [0.86, 0.04, 0.04], [0, 0, i % 2 ? 0.75 : -0.75]); for (const s of [-1, 1]) k.box('metal', i % 6 < 3 ? 0x9a4a38 : 0xb3b1a8, [s * 0.21, i + 0.5, 0.015], [0.04, 0.04, 0.98], [i % 2 ? 0.7 : -0.7, s * -0.45, 0]); }
      for (const y of [12, 14.5, 17]) for (const s of [-1, 1]) k.cyl('paint', 0xaaa89d, [s * 0.75, y, 0], 0.3, 0.16, 14, [0, 0, Math.PI / 2]); k.box('glow', 0xff2a1a, [0, 18.1, 0], [0.12, 0.16, 0.12]); break;
    case 'press':
      k.bevel('paint', 0x40524a, [0, 0.55, 0], [2.36, 1.1, 1.86], 0.03); k.bevel('paint', 0x3a4a43, [0, 2.1, 0.5], [2.36, 1.9, 0.76], 0.03); k.bevel('paint', 0x4a5e54, [0, 2.75, -0.2], [2, 0.66, 1.1], 0.03); k.cyl('metal', 0xa6a8a2, [0, 1.95, -0.3], 0.17, 1.1, 16); k.box('metal', 0x7e817d, [0, 1.38, -0.3], [1.1, 0.12, 0.8]); k.box('metal', 0x66696a, [0, 1.13, -0.3], [1.4, 0.06, 1]);
      k.box('paint', 0xb0851c, [0, 1.06, -0.94], [2.3, 0.1, 0.02]); k.bevel('paint', 0x8e918b, [1.05, 1.5, -0.7], [0.22, 0.34, 0.14], 0.01); k.cyl('paint', 0xb3261c, [1.05, 1.55, -0.78], 0.035, 0.03, 10, [Math.PI / 2, 0, 0]); break;
    case 'conveyor': {
      const l = p.size ?? 6; for (const s of [-1, 1]) k.box('paint', 0x8f7426, [s * 0.44, 0.78, 0], [0.05, 0.2, l]); k.box('matte', 0x1d1f20, [0, 0.87, 0], [0.82, 0.03, l]);
      for (let z = -l / 2 + 0.2; z < l / 2; z += 0.42) k.cyl('metal', 0x7f8381, [0, 0.82, z], 0.045, 0.84, 8, [0, 0, Math.PI / 2]); for (let z = -l / 2 + 0.3; z < l / 2; z += 1.5) for (const s of [-1, 1]) k.box('metal', 0x4a4d4e, [s * 0.4, 0.36, z], [0.06, 0.72, 0.06]);
      for (let z = -l / 2 + 0.6; z < l / 2 - 0.4; z += r.range(1, 2.2)) { const w = r.range(0.3, 0.5); k.box('matte', shade(0x927349, r, 0.15), [r.range(-0.1, 0.1), 0.89 + w * 0.4, z], [w, w * 0.8, w], [0, r.range(-0.4, 0.4), 0]); } break;
    }
    case 'tank': {
      const s = p.size ?? 4, h = s * 1.1, c = r.pick([0x8f8d82, 0x7c867f, 0x8a7a62]); k.cyl('paint', c, [0, h / 2, 0], s / 2, h, 26); k.cyl('paint', shade(c, r, 0.08), [0, h + s * 0.05, 0], s / 2, s * 0.1, 26, [0, 0, 0], s * 0.16);
      for (const y of [0.03, 0.34, 0.67, 0.98]) k.cyl('metal', 0x6b6d68, [0, h * y, 0], s / 2 + 0.025, 0.06, 26); for (let y = 0.4; y < h; y += 0.34) k.box('metal', 0x5b5e5c, [0, y, -s / 2 - 0.12], [0.42, 0.03, 0.03]); for (const x of [-0.21, 0.21]) k.box('metal', 0x5b5e5c, [x, h / 2 + 0.2, -s / 2 - 0.12], [0.03, h, 0.03]);
      k.cyl('metal', 0x6d6f6c, [s * 0.4, 0.4, s * 0.4], 0.09, 0.8, 10); k.cyl('metal', 0x8a2f22, [s * 0.4, 0.85, s * 0.4], 0.16, 0.03, 14); break;
    }
    case 'drums': for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) { const c = r.pick([0x2f4d5e, 0x5f3a22, 0x6a6a30]); k.cyl('paint', c, [x, 0.58, z], 0.275, 0.86, 16); for (const y of [0.16, 0.45, 0.73, 1]) k.cyl('paint', c, [x, y, z], 0.29, 0.03, 16); } k.box('matte', 0x7f6340, [0, 0.07, 0], [1.2, 0.13, 1.15]); break;
    case 'serverRack':
      k.box('matte', 0x1c1f22, [0, 1.05, 0], [0.78, 2.1, 0.98]); for (let i = 0; i < 13; i++) { k.box('metal', i % 4 === 3 ? 0x2a2d30 : 0x3a3f43, [0, 0.2 + i * 0.145, -0.495], [0.68, 0.125, 0.012]); if (r.chance(0.42)) k.box('glow', r.pick([0x3fd07a, 0x3fd07a, 0xe0a030]), [r.range(-0.28, 0.28), 0.2 + i * 0.145, -0.503], [0.022, 0.014, 0.004]); } break;
    case 'labBench': {
      const w = p.size ?? 2.4; k.box('paint', 0xb9beba, [0, 0.44, 0.03], [w - 0.06, 0.84, 0.68]); k.box('matte', 0x2b3033, [0, 0.9, 0], [w, 0.045, 0.8]); for (let i = 0; i < Math.round(w / 0.6); i++) k.box('metal', 0x7d8280, [-w / 2 + 0.3 + i * 0.6, 0.72, -0.32], [0.18, 0.02, 0.02]);
      for (let i = 0; i < Math.round(w * 2.4); i++) { const x = r.range(-w / 2 + 0.15, w / 2 - 0.15), z = r.range(-0.25, 0.3); if (r.chance(0.5)) k.cyl('paint', r.pick([0x9fb6b4, 0x6e8f86, 0xa88a4a]), [x, 0.985, z], r.range(0.025, 0.05), r.range(0.09, 0.2), 10); else k.bevel('paint', r.pick([0xc4c6c0, 0x59636a]), [x, 0.99, z], [r.range(0.12, 0.3), r.range(0.08, 0.18), r.range(0.12, 0.24)], 0.008); } break;
    }
    case 'gurney': k.bevel('matte', 0x9aa39c, [0, 0.72, 0], [0.66, 0.1, 1.9], 0.03); k.bevel('matte', 0xc4c6bf, [0, 0.8, -0.74], [0.46, 0.09, 0.3], 0.03); for (const s of [-1, 1]) { k.box('metal', 0x9ca09e, [s * 0.35, 0.62, 0], [0.03, 0.03, 1.9]); for (const z of [-0.75, 0.75]) { k.box('metal', 0x7f8381, [s * 0.28, 0.34, z], [0.03, 0.56, 0.03]); k.cyl('matte', 0x191a1b, [s * 0.28, 0.06, z], 0.06, 0.03, 10, [0, 0, Math.PI / 2]); } } for (const z of [-0.3, 0.35]) k.box('matte', 0x40382c, [0, 0.775, z], [0.68, 0.012, 0.06]); break;
    case 'scanner': for (const s of [-1, 1]) { k.bevel('paint', 0xaeb3b0, [s * 0.62, 1.1, 0], [0.18, 2.2, 0.56], 0.02); k.box('glow', 0x4aa8d8, [s * 0.525, 1.2, -0.1], [0.006, 1.4, 0.02]); } k.bevel('paint', 0x9da2a0, [0, 2.2, 0], [1.42, 0.2, 0.56], 0.02); k.box('glow', 0xe0452c, [0, 2.2, -0.285], [0.24, 0.05, 0.006]); break;
    case 'core':
      // The denial system: a dead antenna stack under a cracked cage.
      k.cyl('metal', 0x4a5054, [0, 0.55, 0], 2.3, 1.1, 24); k.cyl('metal', 0x2e3336, [0, 1.16, 0], 2.05, 0.1, 24); k.cyl('paint', 0x23282b, [0, 3.3, 0], 0.85, 4.4, 20);
      for (let i = 0; i < 6; i++) { k.cyl('metal', 0x8e6a3e, [0, 1.7 + i * 0.68, 0], 1.25 - i * 0.05, 0.12, 24); k.cyl('metal', 0x596064, [0, 1.95 + i * 0.68, 0], 1.02, 0.08, 20); } for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.box('metal', 0x5c6468, [Math.cos(a) * 1.62, 3.3, Math.sin(a) * 1.62], [0.09, 4.4, 0.09], [0, -a, i === 2 ? 0.12 : 0]); k.box('glow', i % 3 ? 0x2f8fc0 : 0xd84a2a, [Math.cos(a) * 2.12, 1.0, Math.sin(a) * 2.12], [0.05, 0.08, 0.05], [0, -a, 0]); }
      k.cyl('metal', 0x5c6468, [0, 5.55, 0], 1.72, 0.12, 24); for (let i = 0; i < 5; i++) k.cyl('matte', 0x141516, [Math.cos(i * 1.26) * 1.2, 7.2, Math.sin(i * 1.26) * 1.2], 0.09, 3.4, 8, [Math.sin(i) * 0.1, 0, Math.cos(i) * 0.1]); break;
    case 'fuelPump': k.bevel('paint', 0xa9a79b, [0, 0.85, 0], [0.82, 1.68, 0.46], 0.025); k.box('paint', 0x7c2a20, [0, 1.5, -0.235], [0.78, 0.26, 0.012]); k.box('matte', 0x22282a, [0, 1.14, -0.235], [0.54, 0.28, 0.012]); k.cyl('matte', 0x151617, [0.45, 0.8, 0], 0.025, 1, 8); k.box('matte', 0x202324, [0.46, 1.18, -0.06], [0.06, 0.2, 0.1]); break;
    case 'keypad': k.bevel('paint', 0x4c5559, [0, 0, 0], [0.2, 0.3, 0.07], 0.01); k.box('matte', 0x15191b, [0, 0.07, -0.037], [0.14, 0.07, 0.004]); for (let i = 0; i < 9; i++) k.box('matte', 0xa7a79c, [-0.045 + (i % 3) * 0.045, -0.02 - Math.floor(i / 3) * 0.04, -0.038], [0.03, 0.026, 0.006]); k.box('glow', 0xe0a030, [0.055, 0.125, -0.037], [0.018, 0.018, 0.004]); break;
    case 'lever': k.bevel('paint', 0x8e7a2c, [0, 0, 0], [0.26, 0.4, 0.12], 0.012); k.box('metal', 0x9da09c, [0, 0.12, -0.14], [0.03, 0.03, 0.2], [0.6, 0, 0]); k.ball('paint', 0xb3261c, [0, 0.2, -0.22], 0.045); k.cyl('metal', 0x5d6162, [0, -0.7, 0.02], 0.025, 1, 8); break;
    case 'truck': {
      const c = r.pick([0x4c5543, 0x5a5a4e, 0x3d4a50]); k.push(0, 0, 0, Math.PI);
      k.side('paint', c, ([[-3.95, 0.6], [-2, 0.6], [-2, 2.7], [-3.5, 2.7], [-3.9, 1.7]] as [number, number][]), 2.36, [0, 0, 0], 0.04); k.box('matte', 0x0f1518, [0, 2.1, -3.76], [2, 0.8, 0.06], [-0.36, 0, 0]); for (const s of [-1, 1]) k.box('matte', 0x0f1518, [s * 1.185, 2.05, -2.9], [0.02, 0.7, 0.9]);
      k.box('metal', 0x2c2f30, [0, 0.95, 1.2], [2.3, 0.3, 6.2]); k.bevel('matte', shade(c, r, 0.2), [0, 2.2, 1.3], [2.42, 2, 5.9], 0.05); for (let i = 0; i < 5; i++) k.box('matte', 0x2a2e26, [0, 2.2, -1.3 + i * 1.3], [2.47, 2.04, 0.05]);
      for (const z of [-3, 1.9, 3.1]) for (const s of [-1, 1]) { k.cyl('matte', 0x131415, [s * 1, 0.5, z], 0.5, 0.32, 16, [0, 0, Math.PI / 2]); k.cyl('metal', 0x5f6263, [s * 1.15, 0.5, z], 0.24, 0.05, 10, [0, 0, Math.PI / 2]); } k.box('metal', 0x383b3c, [0, 0.72, -4], [2.3, 0.26, 0.14]); for (const s of [-1, 1]) k.box('metal', 0xb8bab4, [s * 0.85, 1.12, -3.95], [0.3, 0.2, 0.05]); k.pop(); break;
    }
    case 'hatch': k.box('metal', 0x54585a, [0, 0.03, 0], [1.3, 0.07, 1.3]); k.box('metal', 0x3a3d3f, [0, 0.075, 0], [1.1, 0.03, 1.1]); for (let i = 0; i < 6; i++) k.box('metal', 0x6d7173, [0, 0.093, -0.45 + i * 0.18], [1, 0.012, 0.03]); break;
    case 'suitcase': k.bevel('matte', r.pick([0x5a2f28, 0x2c3b4c, 0x4a4232]), [0, 0.12, 0], [0.62, 0.22, 0.42], 0.04); k.box('metal', 0x8b8a84, [0, 0.14, -0.215], [0.12, 0.03, 0.02]); k.box('matte', shade(0x8f8a7a, r, 0.4), [0.42, 0.03, 0.2], [0.3, 0.04, 0.22], [0, r.next() * 3, 0]); break;
  }
}

function shade(color: number, r: Rng, amount: number): number {
  const k = 1 + r.range(-amount, amount), c = (s: number): number => Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * k)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

function wheel(k: Kit, x: number, z: number, flat: boolean): void {
  k.cyl('matte', 0x141517, [x, flat ? 0.27 : 0.32, z], 0.32, 0.21, 18, [0, 0, Math.PI / 2]); k.cyl('metal', 0x6d7072, [x + Math.sign(x) * 0.1, flat ? 0.27 : 0.32, z], 0.18, 0.03, 12, [0, 0, Math.PI / 2]);
}

function car(k: Kit, r: Rng): void {
  const c = r.pick(CAR_COLORS), burnt = r.chance(0.25), paint = burnt ? 0x2a211c : c, fin: Finish = burnt ? 'matte' : 'paint';
  k.side(fin, paint, [[-2.12, 0.34], [-2.02, 0.3], [2.05, 0.3], [2.14, 0.42], [2.1, 0.78], [1.45, 0.9], [-0.95, 0.94], [-2, 0.84], [-2.14, 0.7]].map(([z, y]) => [z, y] as [number, number]), 1.72, [0, 0, 0], 0.05, 2);
  // Cabin: dark glass with painted pillars and roof.
  k.side('matte', burnt ? 0x0c0b0a : 0x0f1518, [[-1.02, 0.9], [1.42, 0.88], [0.72, 1.4], [-0.55, 1.42]].map(([z, y]) => [z - 0.35, y] as [number, number]), 1.42, [0, 0, 0], 0.03);
  k.side(fin, paint, [[-0.6, 1.4], [0.76, 1.38], [0.7, 1.46], [-0.52, 1.48]].map(([z, y]) => [z - 0.35, y] as [number, number]), 1.4, [0, 0, 0], 0.03);
  for (const x of [-0.7, 0.7]) { k.box(fin, paint, [x, 1.15, -0.2], [0.05, 0.52, 0.09]); k.box(fin, paint, [x, 1.16, -1.135], [0.05, 0.68, 0.06], [0.735, 0, 0]); k.box(fin, paint, [x, 1.14, 0.72], [0.05, 0.82, 0.08], [-0.93, 0, 0]); }
  for (const x of [-0.62, 0.62]) { k.box(burnt ? 'matte' : 'metal', burnt ? 0x151311 : 0xb8bab4, [x, 0.66, -2.14], [0.34, 0.13, 0.05]); k.box('matte', 0x5d1512, [x, 0.7, 2.11], [0.34, 0.12, 0.05]); }
  k.box('matte', 0x141617, [0, 0.52, -2.15], [0.8, 0.14, 0.05]); k.box('matte', 0x1b1d1e, [0, 0.38, -2.14], [1.7, 0.14, 0.09]); k.box('matte', 0x1b1d1e, [0, 0.38, 2.14], [1.7, 0.14, 0.09]);
  for (const s of [-1, 1]) for (const z of [-1.32, 1.3]) wheel(k, s * 0.8, z, r.chance(0.4));
}

function van(k: Kit, r: Rng): void {
  const c = r.pick([0xa3a093, 0x4a5a5c, 0x7b6a45]);
  k.side('paint', c, ([[-2.5, 0.4], [2.3, 0.4], [2.35, 2.2], [-1.35, 2.25], [-2.05, 1.35], [-2.5, 1.1]] as [number, number][]), 1.96, [0, 0, 0], 0.05, 2);
  k.side('matte', 0x0f1518, ([[-1.99, 1.34], [-1.4, 2.05], [-1.36, 2.05], [-1.95, 1.34]] as [number, number][]), 1.7, [0, 0.02, -0.06], 0.01);
  for (const x of [-0.99, 0.99]) { k.box('matte', 0x0f1518, [x, 1.62, -1.12], [0.03, 0.5, 0.8]); k.box('matte', 0x2a2d2e, [x, 1.2, 0.2], [0.03, 0.03, 2.4]); }
  k.box('matte', 0x1b1d1e, [0, 0.5, -2.53], [1.9, 0.22, 0.1]); for (const x of [-0.7, 0.7]) k.box('metal', 0xb8bab4, [x, 0.85, -2.53], [0.35, 0.2, 0.05]);
  for (const s of [-1, 1]) for (const z of [-1.65, 1.5]) wheel(k, s * 0.9, z, r.chance(0.3));
}
