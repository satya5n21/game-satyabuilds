import { AdditiveBlending, type BufferGeometry, CircleGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector2, Vector3 } from 'three';
import { type Fitted, PARTS, type PartId } from '../data/attachments.ts';
import type { WeaponId } from '../data/weapons.ts';
import { type Finish, Kit } from './kit.ts';
import { type Shared, finish } from './materials.ts';

/** The modelled Vesk-9 in the player's hands has other proportions than the one lying about. */
type Body = WeaponId | 'vesk9:hands';
type Vec = [number, number, number];
/** Where parts sit, in weapon space. `optic` is the line of sight through a fitted sight and `drop` its height above the rail. */
interface Mounts { optic: Vec; drop: number; muzzle: Vec; light: Vec; hand?: Vec; stock?: Vec; barrel?: Vec; tube?: Vec }
const MOUNTS: Record<Body, Mounts> = {
  ar6: { optic: [0, 0.121, 0.0], drop: 0.0385, muzzle: [0, 0.044, -0.584], light: [0.036, 0.04, -0.33], hand: [0, 0.006, -0.345], stock: [0, 0.062, 0.21], barrel: [0, 0.044, -0.46] },
  vesk9: { optic: [0, 0.112, -0.04], drop: 0.038, muzzle: [0, 0.038, -0.286], light: [0.032, 0.04, -0.14] },
  'vesk9:hands': { optic: [0.0525, 0.166, -0.27], drop: 0.034, muzzle: [0.0525, 0.09, -0.615], light: [0.09, 0.09, -0.45] },
  brack12: { optic: [0, 0.1, 0.0], drop: 0.036, muzzle: [0, 0.046, -0.57], light: [0.03, 0.03, -0.45], stock: [0, -0.037, 0.35], barrel: [0, 0.046, -0.572], tube: [0, 0.014, -0.515] },
  tarnp9: { optic: [0, 0.07, 0.03], drop: 0.02, muzzle: [0, 0.028, -0.118], light: [0, -0.024, -0.082] },
};
const at: Record<PartId, (m: Mounts) => Vec> = {
  redDot: (m) => m.optic, holo: (m) => m.optic, scope: (m) => m.optic, silencer56: (m) => m.muzzle, silencer9: (m) => m.muzzle, heavyBarrel: (m) => m.barrel!, choke: (m) => m.barrel!, tubeExt: (m) => m.tube!, foregrip: (m) => m.hand!, heavyStock: (m) => m.stock!, recoilPad: (m) => m.stock!, weaponLight: (m) => m.light,
};
const LENGTH: Partial<Record<PartId, number>> = { silencer56: 0.17, silencer9: 0.14, choke: 0.03 };
/** Distance from the eye to a sight when aiming. */
const RELIEF: Partial<Record<PartId, number>> = { redDot: 0.2, holo: 0.2, scope: 0.105 };

const BLACK = 0x17191b, GREY = 0x2b2e31, STEEL = 0x5a5e61, TAN = 0x4d483b;
/** An open tube along Z that can be looked through. `inside` leaves the inner wall out, so nothing narrows the view. */
function pipe(k: Kit, color: number, z: number, r: number, wall: number, l: number, inside = true): void {
  const h = l / 2, o = r + wall, p = [[r, -h], [o, -h], [o, h], [r, h], ...(inside ? [[r, -h]] : [])].map(([x, y]) => new Vector2(x, y));
  k.add(new LatheGeometry(p, 28), 'metal', color, [0, 0, z], [Math.PI / 2, 0, 0]);
}

/** One part around its own origin. Sights have the line of sight there, everything else its fixing point. */
export function partShape(id: PartId, k: Kit, drop = 0.034, end: 'all' | 'near' | 'far' = 'all'): void {
  const foot = (w: number, l: number, top: number): void => { k.bevel('metal', GREY, [0, -(drop + top) / 2, 0], [w, drop - top, l], 0.002); k.box('metal', BLACK, [0, -drop + 0.004, 0], [w + 0.012, 0.009, l * 0.8]); for (const s of [-1, 1]) k.cyl('metal', STEEL, [s * (w / 2 + 0.007), -drop + 0.005, 0], 0.0045, 0.004, 10, [0, 0, Math.PI / 2]); };
  switch (id) {
    case 'redDot': pipe(k, BLACK, 0, 0.0155, 0.0032, 0.058); pipe(k, GREY, -0.027, 0.0162, 0.0042, 0.008); pipe(k, GREY, 0.027, 0.0162, 0.0042, 0.008); foot(0.02, 0.04, 0.018); k.cyl('metal', GREY, [0.0225, 0.002, 0], 0.0075, 0.011, 14, [0, 0, Math.PI / 2]); k.cyl('metal', GREY, [0, 0.0215, 0], 0.006, 0.006, 12); return;
    case 'holo':
      // A window in a hood, on a flat body.
      for (const s of [-1, 1]) k.box('metal', BLACK, [s * 0.0232, 0.001, -0.006], [0.0045, 0.038, 0.034]); k.box('metal', BLACK, [0, 0.0215, -0.006], [0.051, 0.0045, 0.036]);
      k.bevel('metal', GREY, [0, -(drop + 0.018) / 2, 0.006], [0.044, Math.max(0.006, drop - 0.018), 0.085], 0.003); for (const x of [-0.008, 0.008]) k.cyl('matte', 0x0d0e0f, [x, -0.0215, 0.05], 0.004, 0.004, 10, [Math.PI / 2, 0, 0]); return;
    case 'scope':
      if (end !== 'far') { pipe(k, BLACK, 0, 0.0185, 0.0045, 0.034, false); pipe(k, GREY, 0.0165, 0.0185, 0.0052, 0.004); } if (end === 'near') return;
      pipe(k, BLACK, -0.085, 0.0175, 0.0015, 0.14, false); pipe(k, BLACK, -0.17, 0.0185, 0.0045, 0.04, false);
      k.cyl('metal', GREY, [0, 0.0255, -0.08], 0.0085, 0.014, 16); k.cyl('metal', GREY, [0.0255, 0, -0.08], 0.0085, 0.014, 16, [0, 0, Math.PI / 2]);
      for (const z of [-0.045, -0.125]) k.bevel('metal', GREY, [0, -(drop + 0.02) / 2, z], [0.022, Math.max(0.006, drop - 0.018), 0.018], 0.002); k.box('metal', BLACK, [0, -drop + 0.003, -0.085], [0.028, 0.008, 0.12]); return;
    case 'silencer56': k.tube('metal', BLACK, [0, 0, -0.088], 0.0185, 0.165, 24); k.tube('metal', GREY, [0, 0, -0.012], 0.0165, 0.024, 20); for (let i = 0; i < 4; i++) k.tube('metal', GREY, [0, 0, -0.045 - i * 0.032], 0.0189, 0.003, 24); k.tube('metal', 0x050505, [0, 0, -0.1712], 0.005, 0.001, 12); return;
    case 'silencer9': k.tube('matte', BLACK, [0, 0, -0.074], 0.0165, 0.132, 24); k.tube('metal', GREY, [0, 0, -0.008], 0.013, 0.018, 18); k.tube('metal', 0x050505, [0, 0, -0.1408], 0.0055, 0.001, 12); return;
    case 'heavyBarrel': k.tube('metal', GREY, [0, 0, 0], 0.0125, 0.13, 20); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box('metal', BLACK, [Math.cos(a) * 0.0118, Math.sin(a) * 0.0118, 0], [0.003, 0.003, 0.1], [0, 0, a]); } return;
    case 'choke': k.tube('metal', STEEL, [0, 0, -0.012], 0.0155, 0.036, 22); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.box('metal', GREY, [Math.cos(a) * 0.0156, Math.sin(a) * 0.0156, -0.008], [0.002, 0.002, 0.02], [0, 0, a]); } k.tube('metal', 0x060606, [0, 0, -0.0305], 0.0085, 0.001, 14); return;
    case 'tubeExt': k.tube('metal', GREY, [0, 0, -0.022], 0.0145, 0.06, 18); k.tube('metal', STEEL, [0, 0, -0.055], 0.0152, 0.01, 18); return;
    case 'foregrip': k.side('matte', BLACK, [[-0.034, 0], [0.034, 0], [0.03, -0.012], [-0.012, -0.036], [-0.026, -0.034], [-0.036, -0.012]], 0.026, [0, 0, 0], 0.004, 2); for (let i = 0; i < 4; i++) k.box('matte', GREY, [0, -0.0155 - i * 0.0052, 0.017 - i * 0.0095], [0.0275, 0.0024, 0.006], [0.55, 0, 0]); return;
    case 'heavyStock': k.bevel('matte', TAN, [0, 0.009, 0.01], [0.032, 0.024, 0.13], 0.007); k.box('matte', BLACK, [0, 0.0215, 0.01], [0.022, 0.003, 0.112]); for (const z of [-0.035, 0.05]) for (const s of [-1, 1]) k.cyl('metal', STEEL, [s * 0.0162, 0.004, z], 0.004, 0.003, 10, [0, 0, Math.PI / 2]); return;
    case 'recoilPad': k.bevel('matte', 0x101112, [0, 0, 0.014], [0.042, 0.14, 0.03], 0.007); for (let i = 0; i < 6; i++) k.box('matte', 0x25282a, [0, -0.05 + i * 0.02, 0.0285], [0.034, 0.004, 0.004]); return;
    case 'weaponLight': k.tube('metal', BLACK, [0, 0, 0], 0.0105, 0.062, 18); k.tube('metal', GREY, [0, 0, -0.036], 0.0135, 0.02, 20); k.tube('glow', 0xfff2d8, [0, 0, -0.0465], 0.0108, 0.001, 18); k.bevel('metal', GREY, [0, 0, 0.012], [0.026, 0.016, 0.024], 0.002); return;
  }
}

const shapes = new Map<string, Map<Finish, BufferGeometry>>();
const glass = new MeshBasicMaterial({ color: 0x6fa0a8, transparent: true, opacity: 0.07, depthWrite: false }), red = new MeshBasicMaterial({ color: 0xff3a1c, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), ink = new MeshBasicMaterial({ color: 0x050505 });
red.color.multiplyScalar(5);

/** What is drawn inside a sight, facing the eye: glass, and a dot, a ring with a dot, or a cross. */
function reticle(id: PartId): Group {
  const g = new Group(), add = (geo: BufferGeometry, m: MeshBasicMaterial, x = 0, y = 0, z = 0): void => { const q = new Mesh(geo, m); q.position.set(x, y, z); q.frustumCulled = false; q.renderOrder = m === glass ? 1 : 2; g.add(q); };
  if (id === 'holo') { add(new PlaneGeometry(0.042, 0.036), glass, 0, 0.001, -0.02); add(new RingGeometry(0.0033, 0.0038, 32), red); add(new CircleGeometry(0.0005, 12), red); for (const a of [0, 1, 2, 3]) add(new PlaneGeometry(a % 2 ? 0.0011 : 0.0004, a % 2 ? 0.0004 : 0.0011), red, [0, 0.0042, 0, -0.0042][a], [0.0042, 0, -0.0042, 0][a]); }
  else if (id === 'redDot') { add(new CircleGeometry(0.0155, 28), glass, 0, 0, -0.02); add(new CircleGeometry(0.0006, 14), red); }
  else { add(new CircleGeometry(0.0185, 32), glass, 0, 0, 0.004); add(new PlaneGeometry(0.00026, 0.037), ink); add(new PlaneGeometry(0.037, 0.00026), ink); for (let i = 1; i < 4; i++) add(new PlaneGeometry(0.0022, 0.0002), ink, 0, -0.0028 * i); add(new CircleGeometry(0.0004, 10), red, 0, 0, 0.0002); }
  return g;
}

export interface Fittings { root: Group; materials: ReturnType<typeof finish>[]; /** The sight's own line, when one is fitted. */ sight?: Vector3; relief?: number; muzzle?: Vector3; /** The far end of a scope, hidden behind the near one while looking through it. */ far?: Group }

/** Models for everything fitted to a weapon, in weapon space. `close` adds what is only seen by the eye behind it. */
export function buildFittings(body: Body, parts: Fitted, shared: Shared, close: boolean): Fittings {
  const out: Fittings = { root: new Group(), materials: [] }, M = MOUNTS[body];
  for (const id of Object.values(parts) as PartId[]) {
    const p = at[id](M), sight = PARTS[id].slot === 'sight', g = new Group(); g.position.set(...p); out.root.add(g);
    for (const end of close && id === 'scope' ? (['near', 'far'] as const) : (['all'] as const)) {
      const key = `${id}:${sight ? M.drop : ''}:${end}`, into = end === 'far' ? (out.far = new Group()) : g; if (into !== g) g.add(into); let s = shapes.get(key);
      if (!s) { const k = new Kit(); partShape(id, k, M.drop, end); shapes.set(key, (s = k.build())); }
      for (const [f, geo] of s) { const m = finish(f, 'object', shared, !close), mesh = new Mesh(geo, m); mesh.castShadow = !close; mesh.frustumCulled = !close; out.materials.push(m); into.add(mesh); }
    }
    if (sight) { out.sight = new Vector3(...p); out.relief = RELIEF[id]; if (close) g.add(reticle(id)); }
    if (LENGTH[id]) out.muzzle = new Vector3(p[0], p[1], p[2] - LENGTH[id]!);
  }
  return out;
}
