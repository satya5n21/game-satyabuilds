import { buildItem } from './items.ts';
import { Bone, BufferAttribute, type BufferGeometry, Group, Matrix4, type Object3D, Quaternion, type Scene, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type V3, clamp, clamp01, dirFrom, lerp, ramp, rightOf, smooth } from '../core/math.ts';
import type { FactionId } from '../data/factions.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { Enemy } from '../sim/ai/enemy.ts';
import type { GameSim } from '../sim/game.ts';
import { Kit } from './kit.ts';
import { type Shared, finish } from './materials.ts';
import { type WeaponModel, buildWeapon } from './weapons.ts';

// Joint positions. The same list drives animation and the ragdoll, so a body falls from the pose it died in.
const J = { pelvis: 0, neck: 1, head: 2, shL: 3, elL: 4, haL: 5, shR: 6, elR: 7, haR: 8, hipL: 9, knL: 10, ftL: 11, hipR: 12, knR: 13, ftR: 14 } as const;
const JOINTS = 15;
const LEN = { thigh: 0.45, shin: 0.44, upper: 0.29, fore: 0.26 };

/** Body parts: joints they run between. Geometry is authored along +Y with the front at -Z. */
const PARTS = [
  ['pelvis', J.pelvis, J.neck], ['chest', J.pelvis, J.neck], ['head', J.neck, J.head], ['upL', J.shL, J.elL], ['foL', J.elL, J.haL], ['upR', J.shR, J.elR], ['foR', J.elR, J.haR],
  ['thL', J.hipL, J.knL], ['shL', J.knL, J.ftL], ['thR', J.hipR, J.knR], ['shR', J.knR, J.ftR], ['fL', J.ftL, J.ftL], ['fR', J.ftR, J.ftR],
] as const;
type Part = (typeof PARTS)[number][0];

const STICKS: [number, number][] = [
  [J.pelvis, J.neck], [J.neck, J.head], [J.shL, J.shR], [J.neck, J.shL], [J.neck, J.shR], [J.pelvis, J.shL], [J.pelvis, J.shR], [J.hipL, J.hipR], [J.pelvis, J.hipL], [J.pelvis, J.hipR], [J.neck, J.hipL], [J.neck, J.hipR],
  [J.shL, J.elL], [J.elL, J.haL], [J.shR, J.elR], [J.elR, J.haR], [J.hipL, J.knL], [J.knL, J.ftL], [J.hipR, J.knR], [J.knR, J.ftR],
];
/** Pairs that may not come closer than this, which keeps limbs from folding through the body. */
const APART: [number, number, number][] = [[J.head, J.pelvis, 0.52], [J.knL, J.knR, 0.14], [J.ftL, J.ftR, 0.14], [J.elL, J.pelvis, 0.2], [J.elR, J.pelvis, 0.2], [J.ftL, J.pelvis, 0.42], [J.ftR, J.pelvis, 0.42], [J.head, J.elL, 0.2], [J.head, J.elR, 0.2]];

type Outfit = { helmet: boolean; vest: boolean; variant: number; faction: FactionId; heavy: boolean };

interface Look { cloth: number[]; legs: number[]; gear: number[]; dark: number; scarf: number; mark: number; boots: number }
/** Told apart by outline and colour: patched civilian browns, faded army green with ash marks, and clean grey with a teal band. */
const LOOKS: Record<FactionId, Look> = {
  ashline: { cloth: [0x4b4f43, 0x545246, 0x44494a, 0x3a3f42], legs: [0x3c3f38, 0x46443a, 0x35393a, 0x2f3335], gear: [0x3a3b30, 0x343a3a, 0x413c30, 0x4a3a2c], dark: 0x2b2d2b, scarf: 0x86847b, mark: 0x86847b, boots: 0x1d1b19 },
  hollow: { cloth: [0x6a4a30, 0x7a6a48, 0x3f4d60, 0x5e2f28], legs: [0x3d4552, 0x4a4034, 0x39404a, 0x2e2a28], gear: [0x5a4630, 0x4c4a3c, 0x6b5a3c, 0x3a2f26], dark: 0x33291f, scarf: 0x8a4a2e, mark: 0x7a6a48, boots: 0x3a2a1c },
  meridian: { cloth: [0x7d8486, 0x757c80, 0x848a8a, 0x4a5256], legs: [0x5c6468, 0x565d62, 0x62696b, 0x343a3e], gear: [0x23292d, 0x272d31, 0x20262a, 0x1c2023], dark: 0x191d20, scarf: 0x1d2225, mark: 0x2f9a94, boots: 0x15181a },
};

function outfit(o: Outfit): BufferGeometry {
  const L = LOOKS[o.faction], cloth = L.cloth[o.variant], dark = L.dark, skin = 0x7a5f50, ash = L.scarf, boots = L.boots, gear = L.gear[o.variant], legs = L.legs[o.variant], civil = o.faction === 'hollow';
  const kits = new Map<Part, Kit>(), k = (p: Part): Kit => { if (!kits.has(p)) kits.set(p, new Kit()); return kits.get(p)!; };
  const limb = (p: Part, len: number, r0: number, r1: number, c: number): Kit => {
    const n = 5, q = k(p);
    for (let i = 0; i < n; i++) { const a = i / n, f = 1 + (i % 2 ? 0.05 : -0.02); q.cyl('matte', c, [0, len * (a + 0.5 / n), 0], lerp(r0, r1, a) * f, (len / n) * 1.2, 10, [0, 0, 0], lerp(r0, r1, a + 1 / n) * f); }
    return q.ball('matte', c, [0, 0, 0], r0 * 1.02, [1, 1, 1], 10).ball('matte', c, [0, len, 0], r1 * 1.04, [1, 1, 1], 8);
  };
  // Torso: hips, waist, ribcage
  k('pelvis').ball('matte', cloth, [0, 0.02, 0], 0.155, [1.05, 0.82, 0.78], 12).cyl('matte', dark, [0, 0.1, 0], 0.152, 0.045, 14, [0, 0, 0], 0.15);
  k('pelvis').bevel('matte', gear, [0.15, 0.03, 0.02], [0.05, 0.14, 0.1], 0.012).bevel('matte', gear, [-0.15, 0.04, -0.01], [0.05, 0.12, 0.12], 0.012);
  k('chest').ball('matte', cloth, [0, 0.19, 0.005], 0.15, [1.02, 1.1, 0.74], 12).ball('matte', cloth, [0, 0.36, 0.005], 0.175, [1.08, 0.92, 0.72], 14).cyl('matte', cloth, [0, 0.49, 0.01], 0.075, 0.07, 12, [0, 0, 0], 0.06);
  if (o.vest) {
    k('chest').bevel('matte', gear, [0, 0.3, -0.125], [0.29, 0.34, 0.055], 0.018).bevel('matte', gear, [0, 0.31, 0.13], [0.29, 0.36, 0.05], 0.018);
    for (const s of [-1, 1]) k('chest').box('matte', gear, [s * 0.105, 0.475, 0], [0.055, 0.035, 0.24]).bevel('matte', gear, [s * 0.165, 0.24, 0], [0.035, 0.15, 0.22], 0.01);
    for (let i = 0; i < 3; i++) k('chest').bevel('matte', dark, [-0.085 + i * 0.085, 0.185, -0.172], [0.072, 0.13, 0.05], 0.01);
    k('chest').bevel('matte', dark, [0.08, 0.38, -0.16], [0.08, 0.07, 0.03], 0.008).bevel('matte', gear, [0, 0.27, 0.19], [0.22, 0.26, 0.09], 0.025);
  } else {
    // Open jacket and a chest rig strap
    k('chest').box('matte', dark, [0, 0.3, -0.127], [0.05, 0.36, 0.01]).box('matte', gear, [0.02, 0.3, -0.131], [0.045, 0.46, 0.014], [0, 0, 0.62]).bevel('matte', gear, [0.09, 0.17, -0.135], [0.09, 0.09, 0.05], 0.012);
    k('chest').ball('matte', cloth, [0, 0.47, 0.055], 0.085, [1.25, 0.6, 0.9], 10);
  }
  if (o.heavy) {
    // Plates in front and on the shoulders. The back carries only soft packs in warning orange: that is where to shoot.
    k('chest').bevel('matte', gear, [0, 0.3, -0.175], [0.4, 0.46, 0.09], 0.03).bevel('matte', dark, [0, 0.43, -0.225], [0.3, 0.12, 0.03], 0.012).bevel('matte', L.mark, [0, 0.31, -0.224], [0.2, 0.035, 0.012], 0.004).bevel('matte', gear, [0, 0.51, -0.09], [0.3, 0.09, 0.14], 0.03);
    for (const s of [-1, 1]) k('chest').bevel('matte', gear, [s * 0.215, 0.42, -0.02], [0.12, 0.17, 0.24], 0.035).cyl('matte', 0xc8642a, [s * 0.075, 0.3, 0.185], 0.062, 0.3, 12).cyl('matte', dark, [s * 0.075, 0.46, 0.185], 0.03, 0.04, 8);
    k('chest').box('matte', 0xd98a3a, [0, 0.3, 0.2], [0.24, 0.03, 0.13]); k('pelvis').bevel('matte', gear, [0, -0.05, -0.15], [0.26, 0.24, 0.05], 0.02);
  }
  // Head, scarf and headgear
  const h = k('head');
  h.cyl('matte', skin, [0, 0.03, 0.01], 0.052, 0.09, 10).ball('matte', skin, [0, 0.165, -0.005], 0.098, [0.86, 1.14, 1], 14).box('matte', 0x6c5244, [0, 0.155, -0.101], [0.022, 0.034, 0.024]);
  h.ball('matte', ash, [0, 0.105, -0.012], 0.099, [0.93, 0.72, 1.04], 12).cyl('matte', ash, [0, 0.055, 0.006], 0.082, 0.05, 12, [0, 0, 0], 0.072);
  for (const s of [-1, 1]) h.box('matte', 0x15110f, [s * 0.034, 0.178, -0.09], [0.028, 0.011, 0.014]);
  if (o.heavy) {
    h.ball('matte', gear, [0, 0.19, 0], 0.14, [0.98, 1.05, 1.06], 16).bevel('matte', dark, [0, 0.165, -0.125], [0.19, 0.15, 0.04], 0.02).box('matte', 0x5b7a80, [0, 0.185, -0.147], [0.14, 0.026, 0.008]).bevel('matte', gear, [0, 0.06, -0.08], [0.2, 0.08, 0.13], 0.02);
  } else if (civil && !o.helmet) {
    // Caps, woollen hats and hoods. No two alike, none of them army issue.
    if (o.variant === 0) h.ball('matte', 0x8a3f2a, [0, 0.225, 0.006], 0.108, [0.96, 0.82, 1.06], 14).cyl('matte', 0x6d3222, [0, 0.195, 0.004], 0.108, 0.04, 14).ball('matte', 0xc9b48a, [0, 0.32, 0.01], 0.025, [1, 1, 1], 8);
    else if (o.variant === 1) h.ball('matte', 0x3d4a3a, [0, 0.22, 0.004], 0.106, [0.97, 0.66, 1.06], 14).box('matte', 0x2d382b, [0, 0.212, -0.135], [0.14, 0.012, 0.1], [0.18, 0, 0]);
    else if (o.variant === 2) h.ball('matte', cloth, [0, 0.185, 0.022], 0.127, [1, 1.1, 1.02], 14).ball('matte', 0x14110f, [0, 0.17, -0.03], 0.1, [0.86, 1.02, 0.9], 12).ball('matte', skin, [0, 0.165, -0.045], 0.082, [0.86, 1.1, 0.9], 12);
    else h.cyl('matte', 0x2a211a, [0, 0.235, 0], 0.175, 0.014, 18).cyl('matte', 0x352a20, [0, 0.285, 0], 0.1, 0.1, 16, [0, 0, 0], 0.088).cyl('matte', 0x7a2a1c, [0, 0.25, 0], 0.103, 0.022, 16);
  } else if (o.helmet) {
    h.ball('matte', gear, [0, 0.205, 0.004], 0.122, [0.98, 0.94, 1.1], 16).box('matte', gear, [0, 0.215, -0.118], [0.15, 0.02, 0.05], [0.25, 0, 0]).box('matte', dark, [0, 0.245, -0.122], [0.045, 0.04, 0.025]);
    for (const s of [-1, 1]) h.bevel('matte', dark, [s * 0.106, 0.16, 0.012], [0.035, 0.08, 0.07], 0.012);
  } else if (o.variant === 3) h.ball('matte', 0x7a2a1c, [0.02, 0.215, 0.005], 0.112, [1.1, 0.42, 1.12], 14).cyl('matte', 0x4a1a12, [0, 0.19, 0.004], 0.1, 0.022, 14).box('metal', 0xb8a058, [-0.045, 0.225, -0.095], [0.02, 0.024, 0.006]);
  else if (o.variant === 1) h.ball('matte', dark, [0, 0.215, 0.008], 0.107, [0.96, 0.82, 1.05], 14).cyl('matte', 0x37393a, [0, 0.195, 0.004], 0.106, 0.035, 14);
  else h.ball('matte', 0x3a3d36, [0, 0.22, 0.004], 0.104, [0.97, 0.66, 1.06], 14).box('matte', 0x3a3d36, [0, 0.212, -0.128], [0.13, 0.012, 0.085], [0.18, 0, 0]);
  for (const [u, f, th, s, ft, m] of [['upL', 'foL', 'thL', 'shL', 'fL', -1], ['upR', 'foR', 'thR', 'shR', 'fR', 1]] as const) {
    limb(u, LEN.upper, 0.066, 0.05, cloth); limb(f, LEN.fore - 0.03, 0.05, 0.036, cloth); limb(th, LEN.thigh, 0.09, 0.064, legs); limb(s, LEN.shin - 0.05, 0.062, 0.046, legs);
    k(f).cyl('matte', dark, [0, LEN.fore - 0.03, 0], 0.038, 0.04, 10).ball('matte', dark, [0, LEN.fore + 0.02, -0.005], 0.042, [0.72, 1.25, 1], 10);
    // The deserters paint an ash-grey band over the old unit patch. Meridian wears its own colour on both arms.
    if (!civil && (m < 0 || o.faction === 'meridian')) k(u).cyl('matte', L.mark, [0, 0.12, 0], 0.0665, 0.05, 12, [0, 0, 0], 0.064);
    if (o.vest) k(s).bevel('matte', dark, [0, 0.015, -0.055], [0.1, 0.13, 0.045], 0.018);
    k(s).cyl('matte', boots, [0, LEN.shin - 0.1, 0], 0.053, 0.17, 10, [0, 0, 0], 0.056);
    k(ft).bevel('matte', boots, [0, 0.005, -0.045], [0.092, 0.075, 0.25], 0.02).box('matte', 0x0f0e0d, [0, -0.04, -0.045], [0.096, 0.024, 0.262]);
  }
  const all: BufferGeometry[] = [];
  PARTS.forEach(([name], i) => {
    const g = kits.get(name)?.build().get('matte');
    if (!g) return;
    const n = g.attributes.position.count, idx = new Uint8Array(n * 4), w = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { idx[v * 4] = i; w[v * 4] = 1; }
    g.setAttribute('skinIndex', new BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new BufferAttribute(w, 4));
    all.push(g);
  });
  return mergeGeometries(all, false)!;
}

const X = new Vector3(), Y = new Vector3(), Z = new Vector3();
/** Matrix at `a` with +Y towards `b` and the front as close to `front` as possible. */
function frame(out: Matrix4, a: Vector3, b: Vector3, front: Vector3): void {
  Y.subVectors(b, a).normalize(); Z.copy(front).negate().addScaledVector(Y, front.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.y, -Y.x, 0.01);
  Z.normalize(); X.crossVectors(Y, Z);
  out.makeBasis(X, Y, Z).setPosition(a);
}
/** Middle joint of a two-part limb. */
function bend(a: Vector3, c: Vector3, l1: number, l2: number, pole: Vector3, out: Vector3): void {
  const d = c.clone().sub(a), l = clamp(d.length(), 0.05, l1 + l2 - 0.003); d.normalize();
  const x = (l * l + l1 * l1 - l2 * l2) / (2 * l), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  out.copy(a).addScaledVector(d, x).addScaledVector(p, y);
}

class Body {
  readonly mesh: SkinnedMesh; readonly gun: WeaponModel; readonly material: ReturnType<typeof finish>;
  readonly joints = Array.from({ length: JOINTS }, () => new Vector3());
  readonly muzzle = new Vector3();
  private bones: Bone[]; private front = new Vector3(0, 0, -1); private aimQ = new Quaternion();
  private old: Vector3[] | null = null; private lengths: number[] = []; private rest = 0; private still = 0; private gait = 0; private hitTime = 0;

  constructor(geo: BufferGeometry, shared: Shared, weapon: WeaponId) {
    this.material = finish('matte', 'object', shared);
    this.mesh = new SkinnedMesh(geo, this.material);
    this.bones = PARTS.map(() => { const b = new Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    this.mesh.bind(new Skeleton(this.bones, PARTS.map(() => new Matrix4())), new Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.boundingSphere = new Sphere(new Vector3(), 1.35);
    this.gun = buildWeapon(weapon, shared, true);
  }

  animate(e: Enemy, dt: number): void {
    const j = this.joints, v = Math.hypot(e.body.vel.x, e.body.vel.z), c = smooth(e.crouch);
    const f = dirFrom(e.yaw, 0), r = rightOf(e.yaw), up = clampTwist(e.aimYaw, e.yaw), uf = dirFrom(up, 0), ur = rightOf(up), P = (o: V3, a: number, b: V3, s: number, t: V3, u: number, y: number, out: Vector3): Vector3 => out.set(o.x + b.x * a + t.x * s, o.y + y + u, o.z + b.z * a + t.z * s);
    this.gait += (clamp01(v / 0.6) - this.gait) * (1 - Math.exp(-10 * dt));
    const ph = e.stride * Math.PI, run = e.running ? 1 : 0, bob = Math.abs(Math.sin(ph)) * 0.035 * this.gait, flinch = smooth(e.flinch), fd = e.flinchDir;
    this.hitTime += dt;
    P(e.pos, -0.02 - c * 0.06, f, Math.sin(ph) * 0.02 * this.gait, r, 0, lerp(0.93, 0.5, c) - bob, j[J.pelvis]);
    const lean = lerp(0.06, 0.3, run) * this.gait + c * 0.2 + e.ready * 0.07, tl = 0.52;
    j[J.neck].copy(j[J.pelvis]).add(new Vector3(uf.x * Math.sin(lean) * tl, Math.cos(lean) * tl, uf.z * Math.sin(lean) * tl));
    j[J.neck].x += fd.x * flinch * 0.13; j[J.neck].z += fd.z * flinch * 0.13; j[J.neck].y -= flinch * 0.03;
    const look = clamp(e.aimPitch, -0.8, 0.8);
    j[J.head].copy(j[J.neck]).add(new Vector3(uf.x * (0.05 - Math.sin(look) * 0.05) + fd.x * flinch * 0.07, 0.19, uf.z * (0.05 - Math.sin(look) * 0.05) + fd.z * flinch * 0.07));
    // Shoulders turn side-on when the weapon is up.
    const blade = e.ready * 0.42, sr = rightOf(up - blade);
    for (const [s, k] of [[-1, J.shL], [1, J.shR]] as const) j[k].copy(j[J.neck]).add(new Vector3(sr.x * 0.185 * s, -0.055, sr.z * 0.185 * s));
    for (const [s, h, kn, ft, o] of [[-1, J.hipL, J.knL, J.ftL, 0], [1, J.hipR, J.knR, J.ftR, 1]] as const) {
      j[h].copy(j[J.pelvis]).add(new Vector3(r.x * 0.095 * s, -0.03, r.z * 0.095 * s));
      const cyc = (((e.stride + o) / 2) % 1 + 1) % 1, half = (0.58 + v * 0.2) * 0.5 * this.gait * lerp(1, 0.6, c), swing = cyc >= 0.5, q = swing ? (cyc - 0.5) * 2 : cyc * 2;
      const along = swing ? lerp(-half, half, smooth(q)) : lerp(half, -half, q), lift = swing ? Math.sin(q * Math.PI) * lerp(0.07, 0.2, clamp01(v / 4)) * this.gait : 0, dx = v > 0.05 ? e.body.vel.x / v : 0, dz = v > 0.05 ? e.body.vel.z / v : 0;
      const kneel = c * (1 - this.gait) * (s < 0 ? 0.3 : -0.28), stance = (1 - this.gait) * e.ready * (s < 0 ? 0.16 : -0.12) * (1 - c);
      j[ft].set(e.pos.x + r.x * 0.105 * s + dx * along + f.x * (kneel + stance), e.pos.y + 0.075 + lift, e.pos.z + r.z * 0.105 * s + dz * along + f.z * (kneel + stance));
      bend(j[h], j[ft], LEN.thigh, LEN.shin, new Vector3(f.x + r.x * 0.12 * s, 0.05, f.z + r.z * 0.12 * s), j[kn]);
    }
    // Weapon: shouldered along the aim, or lowered across the body.
    const dir = dirFrom(e.aimYaw, e.aimPitch), kick = Math.exp(-e.sinceShot * 16) * (e.sinceShot < 0.4 ? 0.045 : 0), rl = e.reloading > 0 ? 1 - e.reloading / e.reloadTotal : 0, busy = e.reloading > 0 ? ramp(rl, 0, 0.12) * (1 - ramp(rl, 0.88, 1)) : 0, pistol = e.def.kind === 'pistol';
    const upGun = j[J.shR].clone().add(new Vector3(dir.x * (pistol ? 0.5 : 0.23) - ur.x * (pistol ? 0.17 : 0.03), 0.075 + dir.y * 0.25 - (pistol ? 0.02 : 0), dir.z * (pistol ? 0.5 : 0.23) - ur.z * (pistol ? 0.17 : 0.03))).add(new Vector3(-dir.x * kick, kick * 0.2, -dir.z * kick));
    const lowGun = j[J.neck].clone().add(new Vector3(uf.x * 0.22 + ur.x * 0.12, -0.33 + Math.sin(ph) * 0.012 * this.gait, uf.z * 0.22 + ur.z * 0.12)), k = smooth(e.ready) * (1 - busy * 0.45);
    const upQ = quatTo(e.aimYaw, e.aimPitch + kick * 0.6, 0), lowQ = quatTo(up + 0.85, -0.55, 0.25);
    this.aimQ.copy(lowQ).slerp(upQ, k); if (busy) this.aimQ.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.45 * busy));
    const G = this.gun.root; G.position.copy(lowGun).lerp(upGun, k); G.quaternion.copy(this.aimQ);
    j[J.haR].copy(this.gun.grips.right).applyQuaternion(this.aimQ).add(G.position); j[J.haL].copy(this.gun.grips.left).applyQuaternion(this.aimQ).add(G.position);
    if (busy) {
      const belt = j[J.pelvis].clone().add(new Vector3(-ur.x * 0.17 + uf.x * 0.1, 0.12, -ur.z * 0.17 + uf.z * 0.1)), mag = this.gun.grips.mag.clone().applyQuaternion(this.aimQ).add(G.position), a = rl < 0.45 ? ramp(rl, 0.18, 0.4) : 1 - ramp(rl, 0.5, 0.72);
      j[J.haL].lerp(mag, busy).lerp(belt, a);
    }
    for (const [sh, el, ha, s] of [[J.shL, J.elL, J.haL, -1], [J.shR, J.elR, J.haR, 1]] as const) {
      const d = j[ha].distanceTo(j[sh]), max = LEN.upper + LEN.fore - 0.01; if (d > max) j[ha].lerp(j[sh], 1 - max / d);
      bend(j[sh], j[ha], LEN.upper, LEN.fore, new Vector3(ur.x * 0.5 * s - uf.x * 0.1, -1, ur.z * 0.5 * s - uf.z * 0.1), j[el]);
    }
    this.front.set(sr.z, 0, -sr.x);
    this.muzzle.copy(this.gun.muzzle).applyQuaternion(this.aimQ).add(G.position);
    this.write(new Vector3(f.x, 0, f.z), new Vector3(dirFrom(e.aimYaw, look).x, dirFrom(e.aimYaw, look).y, dirFrom(e.aimYaw, look).z));
  }

  /** Turns the current pose into a falling body. */
  die(e: Enemy, power: number, dt: number): void {
    const d = e.flinchDir, focus = { head: [J.head, J.neck], torso: [J.neck, J.shL, J.shR, J.pelvis], limb: [J.knL, J.knR, J.ftL, J.pelvis] }[e.flinchZone] as number[];
    this.old = this.joints.map((p, i) => {
      const hit = focus.includes(i) ? power : power * 0.22, side = Math.sin(i * 12.9 + e.look * 40) * 0.35;
      return p.clone().sub(new Vector3(e.body.vel.x * 0.8 + d.x * hit + side * d.z, 0.35 + d.y * hit, e.body.vel.z * 0.8 + d.z * hit - side * d.x).multiplyScalar(dt));
    });
    this.lengths = STICKS.map(([a, b]) => this.joints[a].distanceTo(this.joints[b]));
    this.gun.root.visible = false;
  }

  get fallen(): boolean { return this.old !== null; }

  fall(g: GameSim, dt: number): void {
    if (!this.old || this.rest > 0.6 || this.still > 6) return;
    this.still += dt;
    const p = this.joints, old = this.old, h = Math.min(dt, 1 / 40);
    let motion = 0;
    p.forEach((q, i) => {
      const vx = (q.x - old[i].x) * 0.985, vy = (q.y - old[i].y) * 0.985, vz = (q.z - old[i].z) * 0.985;
      old[i].copy(q); q.x += clamp(vx, -0.25, 0.25); q.y += clamp(vy, -0.3, 0.3) - 9.8 * h * h; q.z += clamp(vz, -0.25, 0.25); motion += Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
    });
    for (let n = 0; n < 9; n++) {
      STICKS.forEach(([a, b], i) => { const d = p[b].clone().sub(p[a]), l = d.length() || 1e-6, k = ((l - this.lengths[i]) / l) * 0.5; p[a].addScaledVector(d, k); p[b].addScaledVector(d, -k); });
      for (const [a, b, min] of APART) { const d = p[b].clone().sub(p[a]), l = d.length() || 1e-6; if (l < min) { const k = ((l - min) / l) * 0.5; p[a].addScaledVector(d, k); p[b].addScaledVector(d, -k); } }
      if (n % 3 !== 2) continue;
      p.forEach((q, i) => {
        const r = i === J.pelvis || i === J.neck ? 0.12 : i === J.head ? 0.07 : 0.055, gr = g.world.ground(q.x, q.z, 0.03, q.y + 0.35);
        if (gr && q.y < gr.y + r) { q.y = gr.y + r; const s = 0.35; q.x += (old[i].x - q.x) * s; q.z += (old[i].z - q.z) * s; }
        g.world.resolve(q, r, q.y - 0.02, q.y + 0.04);
      });
    }
    this.rest = motion < 0.02 ? this.rest + dt : 0;
    const across = p[J.shR].clone().sub(p[J.shL]), spine = p[J.neck].clone().sub(p[J.pelvis]);
    this.front.crossVectors(spine, across).normalize();
    this.write(this.front, this.front.clone());
  }

  private write(feet: Vector3, face: Vector3): void {
    const j = this.joints, hipFront = this.old ? this.front : new Vector3((feet.x + this.front.x) / 2, 0, (feet.z + this.front.z) / 2);
    PARTS.forEach(([name, a, b], i) => {
      const m = this.bones[i].matrixWorld;
      if (name === 'fL' || name === 'fR') { const kn = j[name === 'fL' ? J.knL : J.knR], up = this.old ? kn.clone().sub(j[a]).normalize() : new Vector3(0, 1, 0); frame(m, j[a], j[a].clone().add(up), feet); return; }
      frame(m, j[a], j[b], name === 'head' ? face : name === 'pelvis' ? hipFront : name.startsWith('th') || name.startsWith('sh') ? feet : this.front);
      if (name === 'head') { m.setPosition(j[a]); }
    });
    this.mesh.boundingSphere!.center.copy(j[J.pelvis]);
  }
}

function clampTwist(aim: number, body: number): number { let d = aim - body; d = Math.atan2(Math.sin(d), Math.cos(d)); return body + clamp(d, -1.25, 1.25); }
function quatTo(yaw: number, pitch: number, roll: number): Quaternion {
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll));
}

/** Draws every enemy and every weapon lying in the world. */
export class Cast {
  private bodies = new Map<number, Body>(); private items = new Map<number, Object3D>(); private outfits = new Map<string, BufferGeometry>();
  private group = new Group(); private shared: Shared;
  constructor(scene: Scene, shared: Shared, factions: FactionId[]) {
    this.shared = shared; scene.add(this.group);
    // Built up front, so the first enemy does not cause a hitch.
    for (const faction of factions) {
      for (const vest of [false, true]) for (const helmet of vest && faction !== 'hollow' ? [false, true] : [false]) for (let variant = 0; variant < 3; variant++) this.geometry({ helmet, vest, variant, faction, heavy: false });
      this.geometry({ helmet: false, vest: true, variant: 3, faction, heavy: false }); if (factions.length > 1) this.geometry({ helmet: true, vest: true, variant: 0, faction, heavy: true });
    }
  }
  private geometry(o: Outfit): BufferGeometry { const key = `${o.faction}${o.heavy}${o.helmet}${o.vest}${o.variant}`; let g = this.outfits.get(key); if (!g) this.outfits.set(key, (g = outfit(o))); return g; }

  private kept: Body | null = null;
  /** Frees a body. The first one's material stays, because its compiled shader is shared by all later bodies. */
  private drop(b: Body): void {
    this.group.remove(b.mesh, b.gun.root); b.mesh.skeleton.dispose();
    if (!this.kept) this.kept = b; else b.material.dispose();
  }

  clear(): void {
    for (const b of this.bodies.values()) this.drop(b);
    for (const o of this.items.values()) this.group.remove(o);
    this.bodies.clear(); this.items.clear();
  }
  muzzleOf(id: number): Vector3 | null { return this.bodies.get(id)?.muzzle ?? null; }
  /** Position of the chest, for effects. */
  chestOf(id: number): Vector3 | null { return this.bodies.get(id)?.joints[J.neck] ?? null; }

  update(g: GameSim, dt: number): void {
    const live = new Set(g.enemies.map((e) => e.id));
    for (const [id, b] of this.bodies) if (!live.has(id)) { this.drop(b); this.bodies.delete(id); }
    for (const e of g.enemies) {
      let b = this.bodies.get(e.id);
      if (!b) { b = new Body(this.geometry({ vest: e.tier.vest > 0, helmet: e.helmet > 0, variant: e.title ? 3 : e.tier.plate ? 0 : Math.floor(e.look * 2.999), faction: e.faction.id, heavy: !!e.tier.plate }), this.shared, e.def.id); this.bodies.set(e.id, b); this.group.add(b.mesh, b.gun.root); }
      if (!e.dead) b.animate(e, dt);
      else { if (!b.fallen) b.die(e, e.def.kind === 'shotgun' ? 2.6 : 2.4, Math.max(dt, 1 / 120)); b.fall(g, dt); }
      if (g.light) { const [r, gg, bl] = g.light.sample({ x: e.pos.x, y: b.joints[J.neck].y - 0.3, z: e.pos.z }); b.material.baked.value.setRGB(r, gg, bl); for (const m of b.gun.materials) m.baked.value.setRGB(r, gg, bl); }
    }
    const there = new Set(g.pickups.map((p) => p.id));
    for (const [id, o] of this.items) if (!there.has(id)) { this.group.remove(o); this.items.delete(id); }
    for (const p of g.pickups) {
      if (this.items.has(p.id)) continue;
      const m = p.item.weapon ? buildWeapon(p.item.weapon.def.id, this.shared, true, p.item.weapon.parts) : buildItem(p.item.id, this.shared);
      m.root.position.set(p.pos.x, p.pos.y, p.pos.z); m.root.rotation.set(0, p.yaw, p.item.weapon ? Math.PI / 2 : 0, 'YXZ');
      if (g.light) { const [r, gg, b] = g.light.sample(p.pos); for (const x of m.materials) x.baked.value.setRGB(r, gg, b); }
      this.group.add(m.root); this.items.set(p.id, m.root);
    }
  }
}
