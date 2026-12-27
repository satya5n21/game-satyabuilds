import { Bone, type BufferGeometry, Group, type Material, Matrix4, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { DEG, lerp } from '../core/math.ts';

/**
 * The modelled gloved arms, free to hold anything. A hand is told where its palm goes; the fingers close until they touch, the elbow is solved.
 * Everything is worked out for a right hand. Left hands are the same thing in a mirror.
 */
export type Solid = { box: [x: number, y: number, z: number]; half: [x: number, y: number, z: number]; pitch?: number } | { rod: [from: Vector3, to: Vector3]; r: number };
export type ThumbPose = 'along' | 'under' | 'wrap' | 'hook';
export interface HoldSpec {
  /** Point on the surface under the middle of the palm, the way the palm presses, and the way straight fingers would point. */
  at: [x: number, y: number, z: number]; palm: [x: number, y: number, z: number]; fingers: [x: number, y: number, z: number];
  /** What the fingers close around. */
  around: Solid[]; thumb: ThumbPose;
  /** Where the tip of the index finger goes instead. */
  trigger?: [x: number, y: number, z: number];
  /** Bend of each finger joint in degrees, for a hand that holds nothing. */
  loose?: [number, number, number];
}
/** A solved hand: palm centre, turn of the hand, `[spread, bend, bend, bend]` for four fingers, and three thumb turns. */
export interface Grip { pos: Vector3; quat: Quaternion; bends: number[]; thumb: Quaternion[] }
interface Bones { bones: { name: string }[]; inverse: number }

/** The gloves are made for a bigger gun than ours. */
export const SIZE = 0.86;
/** Middle of the palm's surface, in the right hand's own space: fingers along Y, palm towards +X, little finger towards +Z. */
const PALM = new Vector3(0.03, 0.122, 0.004).multiplyScalar(SIZE);
const UPPER = 0.2 * SIZE, FORE = 0.2965 * SIZE;
/** Glove thickness on the palm side of the three finger parts. */
const PAD = [0.018, 0.0165, 0.0145].map((v) => v * SIZE), FULL = [88, 100, 62].map((v) => v * DEG);
const FINGERS = [['005', '006', '007'], ['009', '010', '011'], ['013', '014', '015'], ['017', '018', '019']], TIPS = [0.04, 0.035, 0.033, 0.027], THUMB = ['020', '021', '022'], PALMS = ['004', '008', '012', '016'];
/** Thumb turns away from the modelled rest, taken from the recorded movements. */
const THUMBS: Record<ThumbPose, [number, number, number, number][]> = {
  along: [[0.033, -0.294, 0.207, 0.932], [0.033, -0.294, 0.207, 0.932], [0.033, -0.294, 0.207, 0.932]],
  under: [[-0.066, -0.07, 0.127, 0.987], [-0.021, -0.076, 0.131, 0.988], [-0.233, -0.043, 0.108, 0.965]],
  wrap: [[-0.142, -0.147, 0.133, 0.97], [0.011, -0.167, 0.161, 0.973], [-0.438, -0.096, 0.066, 0.891]],
  hook: [[0.131, 0.002, 0.089, 0.987], [0.202, -0.012, 0.087, 0.975], [0.136, 0, 0.089, 0.987]],
};
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const mirror = (q: Quaternion): Quaternion => q.set(q.x, -q.y, -q.z, q.w);

/** Distance from a point to the nearest of some shapes, negative inside. */
export function clearance(p: Vector3, shapes: Solid[]): number {
  let best = Infinity;
  for (const s of shapes) {
    let d: number;
    if ('rod' in s) { const [a, b] = s.rod, ab = b.clone().sub(a), t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq())); d = p.distanceTo(a.clone().addScaledVector(ab, t)) - s.r; }
    else {
      const q = p.clone().sub(new Vector3(...s.box)); if (s.pitch) q.applyAxisAngle(X, -s.pitch);
      const e = [Math.abs(q.x) - s.half[0], Math.abs(q.y) - s.half[1], Math.abs(q.z) - s.half[2]]; d = Math.hypot(...e.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...e));
    }
    best = Math.min(best, d);
  }
  return best;
}

/** Shape of the hand, read from the model's rest pose. Works without a browser. */
export class HandShape {
  /** Finger roots, bone directions times lengths, and how far each part is already bent in the model. */
  private roots: Vector3[] = []; private parts: Vector3[][] = []; private bent: number[][] = []; private thumbRoot: Vector3; private thumbParts: Vector3[];
  /** Turn of each bone in its own hand's space at rest. */
  readonly rest: { r: Map<string, Quaternion>; l: Map<string, Quaternion> };

  constructor(file: Bones, bin: ArrayBuffer) {
    const I = new Float32Array(bin, file.inverse, file.bones.length * 16), bind = (n: string): Matrix4 => new Matrix4().fromArray(I, file.bones.findIndex((b) => b.name === n) * 16).invert();
    const turns = (side: 'R' | 'L'): Map<string, Quaternion> => {
      const m = new Map<string, Quaternion>(), hand = bind(`Hand_${side}`).invert();
      for (const b of file.bones) if (b.name.startsWith(`Bone_${side}.`) && !b.name.endsWith('_end')) { const q = new Quaternion(); hand.clone().multiply(bind(b.name)).decompose(new Vector3(), q, new Vector3()); m.set(b.name.slice(7), q); }
      return m;
    };
    this.rest = { r: turns('R'), l: turns('L') };
    const hand = bind('Hand_R').invert(), at = (k: string): Vector3 => new Vector3().setFromMatrixPosition(hand.clone().multiply(bind(`Bone_R.${k}`))), along = (k: string): Vector3 => Y.clone().applyQuaternion(this.rest.r.get(k)!);
    FINGERS.forEach((f, i) => { const p = f.map(at); this.roots.push(p[0].multiplyScalar(SIZE)); const q = f.map(at); this.parts.push([q[1].clone().sub(q[0]), q[2].clone().sub(q[1]), along(f[2]).multiplyScalar(TIPS[i])].map((v) => v.multiplyScalar(SIZE))); this.bent.push(this.parts[i].map((v) => Math.atan2(v.x, v.y))); });
    const t = THUMB.map(at); this.thumbRoot = t[0].clone().multiplyScalar(SIZE); this.thumbParts = [t[1].clone().sub(t[0]), t[2].clone().sub(t[1]), along('022').multiplyScalar(0.043)].map((v) => v.multiplyScalar(SIZE));
  }

  /** Joints of finger `i` in the right hand's space: turns away from rest, and the points where its parts meet. */
  finger(i: number, b: number[]): { turns: Quaternion[]; points: Vector3[] } {
    const [spread, ...bend] = b.slice(i * 4, i * 4 + 4), turns: Quaternion[] = [], points = [this.roots[i].clone()]; let sum = 0;
    const lean = new Quaternion().setFromAxisAngle(X, spread);
    for (let k = 0; k < 3; k++) { sum += bend[k]; const q = lean.clone().multiply(new Quaternion().setFromAxisAngle(Z, this.bent[i][k] - sum)); turns.push(q); points.push(points[k].clone().add(this.parts[i][k].clone().applyQuaternion(q))); }
    return { turns, points };
  }
  thumb(turns: Quaternion[]): Vector3[] { const p = [this.thumbRoot.clone()]; turns.forEach((q, k) => p.push(p[k].clone().add(this.thumbParts[k].clone().applyQuaternion(q)))); return p; }

  /** Turns a description of a hold into a hand whose fingers rest on the thing it holds. */
  solve(h: HoldSpec, left: boolean): Grip {
    const flip = (v: [number, number, number]): Vector3 => new Vector3(left ? -v[0] : v[0], v[1], v[2]);
    // In the mirror when left: from here on it is a right hand.
    const px = flip(h.palm).normalize(), py = flip(h.fingers), pz = new Vector3(); py.addScaledVector(px, -py.dot(px)).normalize(); pz.crossVectors(px, py);
    const quat = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(px, py, pz)), at = flip(h.at), wrist = at.clone().sub(PALM.clone().applyQuaternion(quat));
    const shapes: Solid[] = h.around.map((s) => ('rod' in s ? { rod: [flip(s.rod[0].toArray()), flip(s.rod[1].toArray())], r: s.r } : { ...s, box: flip(s.box).toArray() }));
    const out = (p: Vector3): Vector3 => p.clone().applyQuaternion(quat).add(wrist), bends = new Array<number>(16).fill(0), inward = new Vector3();
    /** Room left between one part of a finger and the shapes. */
    const room = (a: Vector3, b: Vector3, part: number): number => { let r = Infinity; for (const u of part === 2 ? [0.25, 0.55, 0.85] : [0.4, 0.7, 1]) r = Math.min(r, clearance(out(inward.lerpVectors(a, b, u)), shapes) - PAD[part]); return r; };
    for (let i = 0; i < 4; i++) {
      if (h.loose) { for (let k = 0; k < 3; k++) bends[i * 4 + 1 + k] = h.loose[k] * DEG * (1 + i * 0.08); continue; }
      for (let k = 0; k < 3; k++) {
        // The knuckle starts bent back a little, so a finger never begins inside something.
        const j = i * 4 + 1 + k; let free = true; if (k === 0) bends[j] = -16 * DEG;
        // A joint bends until its own part, or anything further out, meets something.
        while (free && bends[j] < FULL[k]) { bends[j] += 1.5 * DEG; const { points: p } = this.finger(i, bends); for (let n = k; n < 3 && free; n++) if (room(p[n], p[n + 1], n) < 0) free = false; }
        if (!free) bends[j] -= 1.5 * DEG;
        // A finger lying on something still curls a little at its ends.
        if (k > 0) bends[j] = Math.max(bends[j], 6 * DEG);
      }
    }
    if (h.trigger) this.reach(bends, flip(h.trigger).sub(wrist).applyQuaternion(quat.clone().invert()));
    const thumb = THUMBS[h.thumb].map((q) => new Quaternion(...q));
    if (!h.loose) this.closeThumb(thumb, (p) => clearance(out(p), shapes));
    if (left) { mirror(quat); at.x *= -1; }
    return { pos: at, quat, bends, thumb };
  }

  /** Puts the pad of the index finger on a point. */
  private reach(b: number[], target: Vector3): void {
    const cost = (v: number[]): number => { const { points: p, turns: t } = this.finger(0, v), pad = p[2].clone().lerp(p[3], 0.6).add(new Vector3(0.012 * SIZE, 0, 0).applyQuaternion(t[2])); return pad.distanceTo(target) + Math.abs(v[2] - 0.7) * 0.004 + Math.abs(v[3] - 0.45) * 0.004; };
    b[0] = 0; b[1] = 0.2; b[2] = 0.7; b[3] = 0.45; const lo = [-0.45, -0.25, 0, 0], hi = [0.3, 1.3, 1.6, 1];
    for (let step = 0.3; step > 0.002; step *= 0.7) for (let k = 0; k < 4; k++) for (const s of [-step, step]) { const n = [...b]; n[k] = Math.min(hi[k], Math.max(lo[k], n[k] + s)); if (cost(n) < cost(b)) b[k] = n[k]; }
  }
  /** Opens or closes the outer two thumb joints until the thumb just touches. */
  private closeThumb(turns: Quaternion[], far: (p: Vector3) => number): void {
    const from = turns.map((q) => q.clone()), axis = [1, 2].map((k) => Z.clone().applyQuaternion(this.rest.r.get(THUMB[k])!).applyQuaternion(from[k]));
    const set = (a: number): number => {
      turns[1].copy(from[1]).premultiply(new Quaternion().setFromAxisAngle(axis[0], -a)); turns[2].copy(from[2]).premultiply(new Quaternion().setFromAxisAngle(axis[0], -a)).premultiply(new Quaternion().setFromAxisAngle(axis[1], -a * 0.8));
      const p = this.thumb(turns); let r = Infinity; for (let k = 1; k < 3; k++) for (const u of [0.4, 0.7, 0.95]) r = Math.min(r, far(new Vector3().lerpVectors(p[k], p[k + 1], u)) - PAD[k] * 1.05); return r;
    };
    let a = -40 * DEG; while (a < 42 * DEG && set(a) > 0) a += 2 * DEG; set(a);
  }
}

/** Between two hands. In the middle of a move the fingers open by `open`. */
export function mixGrip(a: Grip, b: Grip, k: number, open = 0): Grip {
  const o = open * Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
  return { pos: a.pos.clone().lerp(b.pos, k), quat: a.quat.clone().slerp(b.quat, k), bends: a.bends.map((v, i) => lerp(v, b.bends[i], k) * (i % 4 ? 1 - o : 1)), thumb: a.thumb.map((q, i) => q.clone().slerp(b.thumb[i], k)) };
}
/** The same hand after what it holds has moved. */
export const moveGrip = (g: Grip, pos: Vector3, quat: Quaternion): Grip => ({ ...g, pos: g.pos.clone().applyQuaternion(quat).add(pos), quat: quat.clone().multiply(g.quat) });

/** Resting shoulders in camera space, and where elbows point. */
const SHOULDER = { r: new Vector3(0.2, -0.27, 0.12), l: new Vector3(-0.19, -0.28, 0.06) }, POLE = { r: new Vector3(0.6, -1, 0.25), l: new Vector3(-0.55, -1, 0.25) };
/** Rest directions in the right hand's space: upper arm, forearm, and the hinge between them. */
const UP0 = new Vector3(-0.151, 0.341, 0.928).normalize(), FORE0 = new Vector3(-0.035, 0.999, -0.035).normalize(), HINGE0 = UP0.clone().cross(FORE0).normalize();
const frame = (y: Vector3, hinge: Vector3): Quaternion => { const x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y))); };
const UPFRAME = frame(UP0, HINGE0).invert(), FOREFRAME = frame(FORE0, HINGE0).invert();

export class ArmsRig {
  readonly group = new Group(); readonly shape: HandShape;
  private bones = new Map<string, Bone>(); private arm: { r: Quaternion[]; l: Quaternion[] };

  constructor(file: Bones, bin: ArrayBuffer, geometry: BufferGeometry, material: Material) {
    this.shape = new HandShape(file, bin); const I = new Float32Array(bin, file.inverse, file.bones.length * 16), inverse = file.bones.map((_, i) => new Matrix4().fromArray(I, i * 16));
    const bones = file.bones.map((b) => { const o = new Bone(); o.matrixAutoUpdate = false; this.bones.set(b.name, o); this.group.add(o); return o; });
    const turn = (side: string, n: string): Quaternion => { const q = new Quaternion(), of = (k: string): Matrix4 => inverse[file.bones.findIndex((b) => b.name === k)]; of(`Hand_${side}`).clone().multiply(of(n + side).clone().invert()).decompose(new Vector3(), q, new Vector3()); return q; };
    this.arm = { r: ['UpArm_', 'BoneTwist_03.'].map((n) => turn('R', n)), l: ['UpArm_', 'BoneTwist_03.'].map((n) => turn('L', n)) };
    const m = new SkinnedMesh(geometry, material); m.frustumCulled = false; m.bind(new Skeleton(bones, inverse), new Matrix4()); this.group.add(m);
  }

  /** Puts a hand somewhere in camera space and returns its elbow and wrist. */
  place(left: boolean, g: Grip): { elbow: Vector3; wrist: Vector3 } {
    // Everything on the left is worked out in the mirror.
    const side = left ? 'L' : 'R', key = left ? 'l' : 'r', flip = (v: Vector3): Vector3 => { const o = v.clone(); if (left) o.x *= -1; return o; }, size = new Vector3(SIZE, SIZE, SIZE);
    const quat = g.quat.clone(); if (left) mirror(quat); const wrist = flip(g.pos).sub(PALM.clone().applyQuaternion(quat));
    const put = (name: string, at: Vector3, turn: Quaternion, rest: Quaternion): void => { const q = turn.clone(), p = at.clone(); if (left) { mirror(q); p.x *= -1; } this.bones.get(name)!.matrix.compose(p, q.multiply(rest), size); };
    put(`Hand_${side}`, wrist, quat, new Quaternion());
    const inHand = (name: string, at: Vector3, turn: Quaternion): void => { put(`Bone_${side}.${name}`, at.clone().applyQuaternion(quat).add(wrist), quat.clone().multiply(turn), this.shape.rest[key].get(name)!); }, still = new Quaternion();
    for (const n of PALMS) inHand(n, new Vector3(), still);
    FINGERS.forEach((f, i) => { const { turns, points } = this.shape.finger(i, g.bends); f.forEach((n, k) => { inHand(n, points[k], turns[k]); }); });
    const thumb = this.shape.thumb(g.thumb); THUMB.forEach((n, k) => { inHand(n, thumb[k], g.thumb[k]); });

    // When the reach is too long the shoulder follows, which nobody sees.
    const d = wrist.clone().sub(flip(SHOULDER[key])), l = Math.min(d.length(), (UPPER + FORE) * 0.985), dir = d.normalize(), base = wrist.clone().addScaledVector(dir, -l), x = (l * l + UPPER * UPPER - FORE * FORE) / (2 * l), y = Math.sqrt(Math.max(0, UPPER * UPPER - x * x));
    const pole = flip(POLE[key]); pole.addScaledVector(dir, -pole.dot(dir)).normalize(); const elbow = base.clone().addScaledVector(dir, x).addScaledVector(pole, y);
    const up = elbow.clone().sub(base).normalize(), fore = wrist.clone().sub(elbow).normalize(), hinge = up.clone().cross(fore).normalize();
    const upper = frame(up, hinge).multiply(UPFRAME), atElbow = frame(fore, hinge).multiply(FOREFRAME);
    // The sleeve follows the elbow at one end and the hand at the other.
    const natural = quat.clone(), atHand = new Quaternion().setFromUnitVectors(FORE0.clone().applyQuaternion(natural), fore).multiply(natural);
    put(`UpArm_${side}`, base, upper, this.arm[key][0]);
    [['BoneTwist_03.', 0, 0.12], ['BoneTwist_02.', 1 / 3, 0.5], ['BoneTwist_01.', 2 / 3, 0.88]].forEach(([n, along, k]) => { put(`${n as string}${side}`, elbow.clone().lerp(wrist, along as number), atElbow.clone().slerp(atHand, k as number), this.arm[key][1]); });
    return { elbow: flip(elbow), wrist: flip(wrist) };
  }
}
