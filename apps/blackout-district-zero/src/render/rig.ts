import { Bone, BufferAttribute, BufferGeometry, Group, type Material, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, type Texture, Vector3, type WebGLRenderer } from 'three';
import { clamp01, lerp, ramp, smooth } from '../core/math.ts';
import type { WeaponDef } from '../data/weapons.ts';
import type { Handling } from '../sim/handling.ts';
import { ArmsRig } from './arms.ts';
import { type Shared, lit } from './materials.ts';
import { fetchAsset, loadImage } from './photo.ts';
import type { ViewWeapon } from './weapons.ts';

/** The modelled Vesk-9 with gloved arms and its recorded movements. Files are made by `tools/build-hands.ts`. */
interface Track { bone: number; path: 't' | 'r'; frames: number; at: number }
interface Clip { name: string; dur: number; fps: number; frames: number; tracks: Track[] }
interface Part { name: string; min: number[]; max: number[]; vertices: number; indices: number; pos: number; nor: number; uv: number; joints: number; weights: number; idx: number }
interface HandsFile { bones: { name: string; parent: number; t: number[]; r: number[] }[]; inverse: number; meshes: Part[]; clips: Clip[] }
interface HandsData { file: HandsFile; bin: ArrayBuffer; parts: { geometry: BufferGeometry; map: Texture; normal: Texture; surface: Texture }[] }

let data: HandsData | null = null;
export async function prepareHands(renderer: WebGLRenderer): Promise<void> {
  if (data) return;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [file, bin] = await Promise.all([fetchAsset('hands.json').then((r) => r.json() as Promise<HandsFile>), fetchAsset('hands.bin').then((r) => r.arrayBuffer())]);
  const parts = await Promise.all(file.meshes.map(async (m) => {
    const [map, normal, surface] = await Promise.all([loadImage(`h-${m.name}.webp`, true, aniso), loadImage(`h-${m.name}.n.webp`, false, aniso), loadImage(`h-${m.name}.rm.webp`, false, aniso)]);
    const g = new BufferGeometry(), q = new Uint16Array(bin, m.pos, m.vertices * 4), P = new Float32Array(m.vertices * 3);
    for (let i = 0; i < m.vertices; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = m.min[c] + (q[i * 4 + c] / 65535) * (m.max[c] - m.min[c]);
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, m.nor, m.vertices * 4), 4, true)); g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, m.uv, m.vertices * 2), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bin, m.joints, m.vertices * 4), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(bin, m.weights, m.vertices * 4), 4, true)); g.setIndex(new BufferAttribute(new Uint16Array(bin, m.idx, m.indices), 1));
    return { geometry: g, map, normal, surface };
  }));
  data = { file, bin, parts };
}

/** Moments in the reload clips, in seconds: the magazine leaves the gun, is out of sight, comes back, clicks in; the bolt is let go. */
const LEAVES = 0.7, GONE = 1.35, BACK = 2.12, HOVER = 2.46, SEATED = 2.68, SETTLED = 3.45, BOLT = 3.55, EMPTY_SETTLED = 4.2;
/** Places of the gun's own points in the source model, which looks along +Z. */
const PIN = new Quaternion(0, 1, 0, 0);
type Key = [game: number, clip: number];
/** Runs a clip against the game's clock, so that hands arrive exactly when the rules say something happens. */
export function warp(keys: Key[], t: number): number { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [a, b] = [keys[i], keys[i + 1]]; return lerp(a[1], b[1], clamp01((t - a[0]) / Math.max(1e-6, b[0] - a[0]))); }
export function reloadKeys(s: { dur: number; magOut: number; magIn: number; bolt?: number }): Key[] {
  const away = s.magIn - s.magOut, keys: Key[] = [[0, 0], [s.magOut, LEAVES], [s.magOut + away * 0.36, GONE], [s.magOut + away * 0.74, BACK], [s.magOut + away * 0.8, HOVER], [s.magIn, SEATED]];
  if (s.bolt !== undefined) keys.push([s.bolt, BOLT], [s.dur, EMPTY_SETTLED]); else keys.push([s.dur, SETTLED]);
  return keys;
}

export class HandsRig {
  readonly model: ViewWeapon;
  /** Follows the gun through every movement. What hangs on it is placed in weapon space. */
  readonly mount = new Group();
  private group = new Group(); private bones: Bone[] = []; private clips = new Map<string, Clip>(); private file: HandsFile; private bin: ArrayBuffer;
  private T: Float32Array; private R: Float32Array; private T2: Float32Array; private R2: Float32Array; private fromT: Float32Array; private fromR: Float32Array;
  private carrier = new Group();
  private clip = ''; private fade = 0; private fadeTime = 0.1; private hadMag = true;
  private body: number; private mag: number; private bolt: number; private bodyInverse: Matrix4; private atRest = new Matrix4();

  /** The arms alone, for every other weapon. They share the shape and pictures. */
  static arms(material: Material): ArmsRig { return new ArmsRig(data!.file, data!.bin, data!.parts[0].geometry, material); }
  constructor(shared: Shared) {
    const { file, bin, parts } = data!; this.file = file; this.bin = bin; const n = file.bones.length;
    this.T = new Float32Array(n * 3); this.T2 = new Float32Array(n * 3); this.fromT = new Float32Array(n * 3); this.R = new Float32Array(n * 4); this.R2 = new Float32Array(n * 4); this.fromR = new Float32Array(n * 4);
    for (const c of file.clips) this.clips.set(c.name, c);
    for (const b of file.bones) { const o = new Bone(); this.bones.push(o); if (b.parent < 0) this.group.add(o); else this.bones[b.parent].add(o); }
    const I = new Float32Array(bin, file.inverse, n * 16), skeleton = new Skeleton(this.bones, this.bones.map((_, i) => new Matrix4().fromArray(I, i * 16)));
    const materials = parts.map((p) => lit(new MeshStandardMaterial({ map: p.map, normalMap: p.normal, roughnessMap: p.surface, metalnessMap: p.surface, roughness: 1, metalness: 1 }), { light: 'object', shared, fog: false }));
    parts.forEach((p, i) => { const m = new SkinnedMesh(p.geometry, materials[i]); m.frustumCulled = false; m.bind(skeleton, new Matrix4()); this.group.add(m); });
    const find = (name: string): number => file.bones.findIndex((b) => b.name === name); this.body = find('PBody'); this.mag = find('Pmag'); this.bolt = find('Rif'); this.bodyInverse = skeleton.boneInverses[this.body];
    this.sample('idle', 0, this.T, this.R); this.apply(this.T, this.R); this.atRest.copy(this.frame());
    const held = new Group(); held.quaternion.copy(PIN); held.add(this.mount); this.carrier.matrixAutoUpdate = false; this.carrier.add(held); this.carrier.matrix.copy(this.atRest); this.group.add(this.carrier);
    const root = new Group(); root.add(this.group); const at = (x: number, y: number, z: number): Vector3 => new Vector3(-x, y, -z);
    this.model = {
      root, parts: {}, materials,
      muzzle: at(-0.0525, 0.09, 0.625), eject: at(-0.075, 0.09, 0.3), sight: at(-0.0525, 0.1385, 0.175), relief: 0.25, hip: new Vector3(0.022, -0.186, -0.01),
    };
  }

  private sample(name: string, time: number, T: Float32Array, R: Float32Array): void {
    this.file.bones.forEach((b, i) => { T.set(b.t, i * 3); R.set(b.r, i * 4); });
    const c = this.clips.get(name)!, f = Math.max(0, Math.min(c.frames - 1.001, time * c.fps)), k = Math.floor(f), u = f - k;
    for (const t of c.tracks) {
      const w = t.path === 't' ? 3 : 4, a = new Int16Array(this.bin, t.at, t.frames * w), out = t.path === 't' ? T : R, s = t.path === 't' ? 1 / 16000 : 1 / 32767, p = t.frames === 1 ? 0 : k * w, q = t.frames === 1 ? 0 : p + w;
      for (let i = 0; i < w; i++) out[t.bone * w + i] = (a[p + i] * (1 - u) + a[q + i] * u) * s;
    }
  }
  /** Mixes a pose towards another one. */
  private mix(T: Float32Array, R: Float32Array, T2: Float32Array, R2: Float32Array, k: number): void {
    for (let i = 0; i < T.length; i++) T[i] += (T2[i] - T[i]) * k;
    for (let i = 0; i < R.length; i += 4) { const s = R[i] * R2[i] + R[i + 1] * R2[i + 1] + R[i + 2] * R2[i + 2] + R[i + 3] * R2[i + 3] < 0 ? -1 : 1; for (let c = 0; c < 4; c++) R[i + c] += (R2[i + c] * s - R[i + c]) * k; }
  }
  private apply(T: Float32Array, R: Float32Array): void { this.bones.forEach((b, i) => { b.position.set(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); b.quaternion.set(R[i * 4], R[i * 4 + 1], R[i * 4 + 2], R[i * 4 + 3]).normalize(); b.updateMatrix(); }); }
  /** Where the gun is, as a move from its modelled place. */
  private frame(): Matrix4 { const m = new Matrix4().copy(this.bodyInverse); for (let i = this.body; i >= 0; i = this.file.bones[i].parent) m.premultiply(this.bones[i].matrix); return m; }

  /** Poses arms and weapon for what the hands are doing. `run` and `ads` are shares from 0 to 1, `steps` counts footsteps. */
  update(h: Handling, time: number, run: number, steps: number, ads: number, dt: number): void {
    const w = h.weapon, idle = this.clips.get('idle')!, t = h.t; if (!w) return;
    const r = w.def.reload as Extract<WeaponDef['reload'], { type: 'magazine' }>;
    let clip = 'idle', at = time % idle.dur, fade = 0.12, pin = ads;
    if (h.state === 'draw') { clip = 'draw'; at = (t / h.dur) * this.clips.get('draw')!.dur; fade = 0; }
    else if (h.state === 'holster') { clip = 'holster'; at = (1 - t / h.dur) * this.clips.get('draw')!.dur; fade = 0.08; }
    else if (h.state === 'reload' && h.seq) { clip = h.seq.bolt !== undefined ? 'reloadEmpty' : 'reload'; at = warp(reloadKeys(h.seq), t); }
    else if (h.state === 'chamber') { clip = 'reloadEmpty'; at = warp([[0, 3.0], [h.dur * 0.45, BOLT], [h.dur, 3.95]], t); fade = Math.min(0.16, r.chamber * 0.28); }
    else if (h.state === 'inspect') { clip = 'inspect'; at = (t / h.dur) * this.clips.get('inspect')!.dur; }
    // Checking the magazine is the start of a reload and back again.
    else if (h.state === 'check') { clip = 'reload'; at = Math.min(ramp(t, 0, h.dur * 0.42), 1 - ramp(t, h.dur * 0.6, h.dur)) * 0.86; }
    else if (h.sinceShot < 0.3) { clip = 'shot'; at = h.sinceShot; fade = 0; pin = 1; }
    if (clip !== this.clip) { if (fade > 0) { this.fromT.set(this.T); this.fromR.set(this.R); } this.fade = this.fadeTime = fade; this.clip = clip; }
    this.sample(clip === 'holster' ? 'draw' : clip, at, this.T, this.R);
    if (run > 0.002) { const c = this.clips.get('run')!; this.sample('run', ((steps / 2) % 1) * c.dur, this.T2, this.R2); this.mix(this.T, this.R, this.T2, this.R2, run); }
    if (this.fade > 0) { this.fade -= dt; this.mix(this.T, this.R, this.fromT, this.fromR, 1 - smooth(clamp01(1 - this.fade / this.fadeTime))); }

    // The bolt stays back on an empty weapon until it is let go.
    if (h.state !== 'reload' || (h.seq && t < h.seq.magOut)) this.hadMag = !!w.mag;
    const loose = h.state === 'reload' && h.seq?.bolt !== undefined ? t < h.seq.bolt : !(w.mag && w.mag.rounds > 0) && h.state !== 'chamber', rest = this.file.bones[this.bolt].t[2];
    if (!w.chambered && loose) this.T[this.bolt * 3 + 2] = Math.min(this.T[this.bolt * 3 + 2], rest - 0.06);
    this.apply(this.T, this.R);
    const inHand = h.state === 'reload' && (at > GONE || this.hadMag); this.bones[this.mag].scale.setScalar(w.mag || inHand ? 1 : 0.0001); this.bones[this.mag].updateMatrix();

    this.carrier.matrix.copy(this.frame()); this.carrier.matrixWorldNeedsUpdate = true;
    // Keeps the gun itself still while aiming and firing; the kick comes from the view model's own springs.
    const turn = new Quaternion(), pos = new Vector3(), s = new Vector3(), fixed = new Quaternion(), fpos = new Vector3(); new Matrix4().copy(this.atRest).invert().decompose(fpos, fixed, s);
    new Matrix4().copy(this.frame()).invert().decompose(pos, turn, s); turn.slerp(fixed, 1 - pin); pos.lerp(fpos, 1 - pin);
    this.group.quaternion.copy(PIN).multiply(turn); this.group.position.copy(pos).applyQuaternion(PIN);
  }
}
