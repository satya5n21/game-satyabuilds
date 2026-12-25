import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, NoColorSpace, Quaternion, RepeatWrapping, SRGBColorSpace, Texture, Vector3, Euler,
} from 'three';
import { Rng } from '../core/rng.ts';
import type { MaterialId } from '../data/surfaces.ts';
import type { LevelDef, PropDef } from '../levels/types.ts';
import type { LightField } from '../sim/light.ts';
import { type Shared, lit } from './materials.ts';
import type { Surface } from './textures.ts';

/** Photographed surfaces and scanned models. The files are made by `tools/build-assets.ts` and kept in public/assets. */
type SurfacePhoto = [id: MaterialId, metres: number, metal: number, normalOf?: MaterialId];
const SURFACES: SurfacePhoto[] = [
  ['asphalt', 3, 0], ['concreteDark', 1.8, 0], ['brick', 1, 0], ['plasterGreen', 1.85, 0], ['corrugated', 1.8, 0.4],
  ['containerRed', 2.2, 0.2], ['containerBlue', 2.2, 0.2, 'containerRed'], ['containerOchre', 2.2, 0.2, 'containerRed'],
];
interface ModelInfo { min: number[]; max: number[]; vertices: number; indices: number; cut: boolean; pos: number; nor: number; uv: number; idx: number }
interface Model { geometry: BufferGeometry; map: Texture; normal: Texture; cut: boolean }
type ModelId = 'barrier' | 'coveredCar' | 'sedan' | 'crashedCar' | 'barrel' | 'crate' | 'tyre' | 'aircon' | 'shutter' | 'shutterTagged' | 'trashbag' | 'carton' | 'manhole' | 'weeds';
const METAL: Partial<Record<ModelId, number>> = { barrel: 0.35, sedan: 0.25, crashedCar: 0.25, aircon: 0.3, shutter: 0.35, shutterTagged: 0.35, manhole: 0.7 };

export interface Photos { surfaces: Partial<Record<MaterialId, Surface>>; models: Map<string, Model> }

export async function fetchAsset(f: string): Promise<Response> { const r = await fetch(`${import.meta.env.BASE_URL}assets/${f}`); if (!r.ok) throw new Error(`Missing ${f} (${r.status})`); return r; }
export async function loadImage(f: string, srgb: boolean, aniso: number): Promise<Texture> {
  // Alpha holds roughness, so the browser must not multiply it into the colour. Rows run upwards, as the normal maps expect.
  const t = new Texture(await createImageBitmap(await (await fetchAsset(f)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }));
  t.flipY = false; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

export async function loadPhotos(aniso: number): Promise<Photos> {
  const get = fetchAsset, image = (f: string, srgb: boolean): Promise<Texture> => loadImage(f, srgb, aniso);
  const [info, bin] = await Promise.all([get('models.json').then((r) => r.json() as Promise<Record<string, ModelInfo>>), get('models.bin').then((r) => r.arrayBuffer())]);
  const normals = new Map(await Promise.all(SURFACES.filter((s) => !s[3]).map(async ([id]) => [id, await image(`${id}.n.webp`, false)] as const)));
  const surfaces = Object.fromEntries(await Promise.all(SURFACES.map(async ([id, metres, metal, of]) => [id, { map: await image(`${id}.webp`, true), normal: normals.get(of ?? id)!, metres, metal } satisfies Surface])));
  const models = new Map(await Promise.all(Object.entries(info).map(async ([id, m]) => {
    const [map, normal] = await Promise.all([image(`m-${id}.webp`, true), image(`m-${id}.n.webp`, false)]), q = new Uint16Array(bin, m.pos, m.vertices * 4), P = new Float32Array(m.vertices * 3), g = new BufferGeometry();
    for (let i = 0; i < m.vertices; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = m.min[c] + (q[i * 4 + c] / 65535) * (m.max[c] - m.min[c]);
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, m.nor, m.vertices * 4), 4, true)); g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, m.uv, m.vertices * 2), 2)); g.setIndex(new BufferAttribute(new Uint16Array(bin, m.idx, m.indices), 1));
    return [id, { geometry: g, map, normal, cut: m.cut }] as const;
  })));
  return { surfaces, models };
}

interface Spot { model: ModelId; at: Matrix4; /** Multiplies the colour of this copy. */ tint?: [number, number, number] }
const E = new Euler(), Q = new Quaternion();
const pose = (x: number, y: number, z: number, yaw = 0, s: number | [number, number, number] = 1, pitch = 0): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), Q.setFromEuler(E.set(pitch, yaw, 0, 'YXZ')), typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s));

/** The wreck is blue-grey; these shift it to other faded colours. */
const PAINT: [number, number, number][] = [[1, 1, 1], [1.45, 1.05, 0.8], [1.25, 1.2, 1.1], [0.75, 0.8, 0.8], [1.1, 1.2, 0.85]];

/** Scanned models that take the place of a simple one. Sizes follow the colliders in `levels/builder.ts`. Null keeps the simple model. */
function replace(p: PropDef, level: LevelDef): Spot[] | null {
  const r = new Rng(p.seed * 31 + 7), root = pose(p.x, p.y, p.z, p.yaw), add = (model: ModelId, ...a: Parameters<typeof pose>): Spot => ({ model, at: root.clone().multiply(pose(...a)) });
  switch (p.kind) {
    // Two blocks end to end.
    case 'barrier': return [-0.655, 0.655].map((z) => add('barrier', r.range(-0.015, 0.015), 0, z, Math.PI / 2 + (r.chance(0.5) ? Math.PI : 0) + r.range(-0.02, 0.02), [0.82, 0.82, 1]));
    case 'barrel': return [add('barrel', 0, 0, 0, r.range(0, 6), [1.07, 1, 1.07])];
    case 'crate': { const s = p.size ?? 1; return [0, 1].flatMap((y) => [-0.25, 0.25].map((x) => add('crate', x * s, (y * 0.5 + 0.01) * s, 0, r.chance(0.5) ? Math.PI : 0, [0.92 * s, 1.07 * s, 0.85 * s]))); }
    case 'tyres': return [0, 1, 2, 3].map((i) => add('tyre', r.range(-0.03, 0.03), 0.1 + i * 0.205, r.range(-0.03, 0.03), r.range(0, 6), 1.22, Math.PI / 2));
    case 'acUnit': return [add('aircon', 0, 0.02, 0, Math.PI, 1.5)];
    case 'weeds': return Array.from({ length: 6 }, (_, i) => { const a = i * 1.05 + r.next(), d = r.range(0.05, 0.6); return add('weeds', Math.cos(a) * d, 0, Math.sin(a) * d, r.range(0, 6), r.range(1.6, 2.8)); });
    // Cars that can be searched are open wrecks. Of the others, those on the main street have crashed and the rest are under covers.
    case 'car': {
      if (level.containers?.some((c) => c.kind === 'car' && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 1.6 && Math.abs(c.pos.y - p.y) < 2)) return [{ ...add('sedan', 0, 0, 0, Math.PI), tint: r.pick(PAINT) }];
      return [Math.abs(p.z) < 8 ? add('crashedCar', 0, 0, 0, Math.PI) : add('coveredCar', 0, 0, 0)];
    }
    default: return null;
  }
}

/** Things that only dress the street and never block the way. */
function dressing(level: LevelDef): Spot[] {
  const out: Spot[] = [], add = (model: ModelId, ...a: Parameters<typeof pose>): void => { out.push({ model, at: pose(...a) }); };
  for (const p of level.props) if (p.kind === 'dumpster') {
    // Bags lean against the ends of the container, out of the way of feet.
    const r = new Rng(p.seed * 13 + 5), c = Math.cos(p.yaw), s = Math.sin(p.yaw), at = (x: number, z: number): [number, number, number] => [p.x + x * c + z * s, p.y, p.z - x * s + z * c];
    for (const e of [-1, 1]) for (let i = 0; i < 2; i++) add('trashbag', ...at(e * (1.2 + r.range(0, 0.12)), -0.25 + i * 0.5 + r.range(-0.06, 0.06)), r.range(0, 6), r.range(0.8, 1.08));
    add('carton', p.x - s * 0.75 + c * 0.3, p.y + 0.18, p.z - c * 0.75 - s * 0.3, p.yaw + r.range(-0.5, 0.5), 1.05);
  }
  for (const [x, z] of [[-30, -1.2], [-6.5, 1.4], [10, 1.8], [34, -0.9], [1.6, -14], [-1.2, 22]]) add('manhole', x, -0.012, z, x);
  // The shed by the park and the closed front beside Kestrel Court.
  for (let i = 0; i < 6; i++) add(i === 1 || i === 4 ? 'shutterTagged' : 'shutter', -52.2, 0.02, -33.4 + i * 1.2, Math.PI / 2);
  add('shutter', -11.68, 0.12, -6.4); add('shutterTagged', -10.52, 0.12, -6.4);
  return out;
}

/** Scanned models of one zone, grouped so that only what is near gets drawn. Light comes from the light field, one value per copy. */
export class PhotoProps {
  readonly meshes: { mesh: InstancedMesh; centre: Vector3; radius: number }[] = [];
  readonly replaced = new Set<PropDef>();
  private lights: { attribute: InstancedBufferAttribute; at: Vector3[] }[] = []; private field: LightField;

  constructor(level: LevelDef, photos: Photos, shared: Shared, field: LightField) {
    this.field = field; const spots = dressing(level), cells = new Map<string, Spot[]>();
    for (const p of level.props) { const s = replace(p, level); if (s) { this.replaced.add(p); spots.push(...s); } }
    for (const s of spots) { const e = s.at.elements, key = `${s.model},${Math.floor(e[12] / 34)},${Math.floor(e[14] / 34)}`, l = cells.get(key); if (l) l.push(s); else cells.set(key, [s]); }
    const mats = new Map<ModelId, MeshStandardMaterial>();
    for (const list of cells.values()) {
      const id = list[0].model, m = photos.models.get(id)!; let mat = mats.get(id);
      if (!mat) mats.set(id, (mat = lit(new MeshStandardMaterial({ map: m.map, normalMap: m.normal, roughness: m.cut ? 0.8 : 1, metalness: METAL[id] ?? 0, ...(m.cut ? { alphaTest: 0.5, side: DoubleSide } : {}) }), { light: 'instance', shared, packed: !m.cut })));
      const g = new BufferGeometry(); for (const k of Object.keys(m.geometry.attributes)) g.setAttribute(k, m.geometry.attributes[k]); g.setIndex(m.geometry.index);
      const light = new InstancedBufferAttribute(new Float32Array(list.length * 3), 3); g.setAttribute('aLight', light);
      const mesh = new InstancedMesh(g, mat, list.length); list.forEach((s, i) => { mesh.setMatrixAt(i, s.at); if (id === 'sedan') mesh.setColorAt(i, new Color(...(s.tint ?? [1, 1, 1]))); }); mesh.computeBoundingSphere(); mesh.castShadow = id !== 'manhole' && id !== 'weeds'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.lights.push({ attribute: light, at: list.map((s) => new Vector3(0, 0, 0).applyMatrix4(s.at).add(new Vector3(id.startsWith('shutter') ? Math.sin(Math.atan2(s.at.elements[8], s.at.elements[10])) * 0.6 : 0, 0.7, id.startsWith('shutter') ? Math.cos(Math.atan2(s.at.elements[8], s.at.elements[10])) * 0.6 : 0))) });
      this.meshes.push({ mesh, centre: mesh.boundingSphere!.center, radius: mesh.boundingSphere!.radius });
    }
  }
  relight(): void { for (const l of this.lights) { l.at.forEach((p, i) => { const [r, g, b] = this.field.sample(p); l.attribute.setXYZ(i, r, g, b); }); l.attribute.needsUpdate = true; } }
}
