/**
 * Turns the source files in assets-raw/ (see tools/fetch-assets.ts) into the small files the game loads from public/assets/.
 * Surfaces become a colour image with roughness in alpha plus a normal map. Models are simplified and packed into one file.
 * `node tools/build-assets.ts`. Needs `sharp`, which another project in this repository brings along; the results are committed, so playing and building never need it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix3, Matrix4, Vector3 } from 'three';
import { openGlb } from './glb.ts';

const ROOT = join(import.meta.dirname, '..'), RAW = join(ROOT, 'assets-raw'), OUT = join(ROOT, 'public/assets'); mkdirSync(OUT, { recursive: true });
const raw = (file: string | Buffer, size: number): Promise<Buffer> => sharp(file).resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer();

interface Grade { /** Shares of the photo's colour to keep, 0 is grey. */ sat?: number; tint?: [number, number, number]; gain?: number; /** Extra roughness. */ rough?: number; normal?: boolean; /** The red channel holds no shading. */ flat?: boolean }
async function image(name: string, files: { diff: string | Buffer; arm: string | Buffer; nor: string | Buffer }, size: number, g: Grade = {}, mask?: string | Buffer): Promise<void> {
  const [d, a] = await Promise.all([raw(files.diff, size), raw(files.arm, size)]), out = Buffer.alloc(size * size * 4), sat = g.sat ?? 1, t = g.tint ?? [1, 1, 1], gain = g.gain ?? 1;
  const cut = mask ? await raw(mask, size) : null; let sum = [0, 0, 0];
  for (let i = 0; i < size * size; i++) {
    const l = d[i * 3] * 0.3 + d[i * 3 + 1] * 0.59 + d[i * 3 + 2] * 0.11, ao = g.flat ? 1 : 0.55 + 0.45 * (a[i * 3] / 255);
    for (let c = 0; c < 3; c++) { const v = Math.min(255, (l + (d[i * 3 + c] - l) * sat) * t[c] * gain * ao); out[i * 4 + c] = v; sum[c] += (v / 255) ** 2.2; }
    // Cut-out leaves are photographed on black.
    out[i * 4 + 3] = cut ? Math.max(0, Math.min(255, (Math.max(cut[i * 3], cut[i * 3 + 1], cut[i * 3 + 2]) - 26) * 12)) : Math.max(12, Math.min(255, a[i * 3 + 1] + (g.rough ?? 0) * 255));
  }
  await sharp(out, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 82, alphaQuality: 80, exact: true } as never).toFile(join(OUT, `${name}.webp`));
  if (g.normal !== false) await sharp(files.nor).resize(size, size).removeAlpha().webp({ quality: 86 }).toFile(join(OUT, `${name}.n.webp`));
  console.log(name.padEnd(16), 'average colour', sum.map((s) => (s / size / size).toFixed(3)).join(' '));
}

const surface = (name: string, id: string, g?: Grade): Promise<void> => image(name, { diff: join(RAW, id, 'Diffuse.jpg'), arm: join(RAW, id, 'arm.jpg'), nor: join(RAW, id, 'nor_gl.jpg') }, 1024, g);
await surface('asphalt', 'asphalt_02'); await surface('concreteDark', 'concrete_pavement_02', { sat: 0.45 });
await surface('brick', 'red_brick_03'); await surface('plasterGreen', 'damaged_plaster', { tint: [0.9, 1, 0.92] }); await surface('corrugated', 'worn_corrugated_iron');
await surface('containerRed', 'rusty_painted_metal'); await surface('containerBlue', 'rusty_painted_metal', { sat: 0.12, tint: [0.62, 0.95, 1.25], normal: false }); await surface('containerOchre', 'rusty_painted_metal', { sat: 0.35, tint: [1.35, 1.05, 0.55], normal: false });

// ---- Models ----
interface Part { node: string; at?: [number, number, number]; scale?: number; turn?: number }
interface ModelDef { id: string; name: string; parts: Part[]; /** Triangles to aim for, all parts together. */ aim: number; size: number; mat?: number; cut?: boolean; grade?: Grade; /** A single-file model with nested parts, brought to this length in metres and stood on the ground. */ glb?: { file: string; length: number; /** Node whose own axes become the model's. */ body: string; /** Doors, bonnet and boot to close, as the car's collision boxes have no room for open ones. Doors on the other side are mirrored. */ shut?: Record<string, 1 | -1> } }
const MODELS: ModelDef[] = [
  { id: 'concrete_road_barrier_02', name: 'barrier', parts: [{ node: 'concrete_road_barrier_02' }], aim: 1500, size: 1024 },
  { id: 'covered_car', name: 'coveredCar', parts: ['covered_car', 'covered_car_wheel_01', 'covered_car_wheel_02', 'covered_car_wheel_03', 'covered_car_wheel_04'].map((node) => ({ node })), aim: 6000, size: 1024, grade: { gain: 1.9 } },
  { id: 'Barrel_02', name: 'barrel', parts: [{ node: 'Barrel_02' }], aim: 1300, size: 512, grade: { sat: 0.5, gain: 0.85 } },
  { id: 'wooden_crate_02', name: 'crate', parts: [{ node: 'wooden_crate_02_crate' }, { node: 'wooden_crate_02_lid' }], aim: 1600, size: 512 },
  { id: 'old_tyre', name: 'tyre', parts: [{ node: 'old_tyre' }], aim: 900, size: 512 },
  { id: 'exterior_aircon_unit', name: 'aircon', parts: [{ node: 'exterior_aircon_unit_rusted' }], aim: 2600, size: 1024, mat: 2 },
  { id: 'rollershutter_door', name: 'shutter', parts: [{ node: 'rollershutter_door' }], aim: 552, size: 1024, mat: 0, grade: { gain: 0.72, tint: [1, 0.97, 0.9] } },
  { id: 'rollershutter_door', name: 'shutterTagged', parts: [{ node: 'rollershutter_door_graffiti' }], aim: 552, size: 1024, mat: 1, grade: { gain: 0.76, sat: 0.8, tint: [1, 0.97, 0.9] } },
  { id: 'trashbag', name: 'trashbag', parts: [{ node: 'trashbag' }], aim: 1200, size: 512 },
  { id: 'cardboard_box_01', name: 'carton', parts: [{ node: 'cardboard_box_01' }], aim: 1400, size: 512 },
  { id: 'water_manhole_cover', name: 'manhole', parts: [{ node: 'water_manhole_cover_frame' }, { node: 'water_manhole_cover' }], aim: 900, size: 512 },
  { id: 'sedan', name: 'sedan', parts: [], aim: 7000, size: 1024, grade: { gain: 1.5, sat: 0.5, flat: true }, glb: { file: 'abandoned_generic_sedan_1_-_game_ready.glb', length: 4.4, body: 'KUZA_0', shut: { 'ON QAPI_2': 1, 'ARXA QAPI_3': 1, 'ON QAPI.001_12': -1, KAPOT_1: 1, BAQAJ_4: 1 } } },
  { id: 'crashed', name: 'crashedCar', parts: [], aim: 7000, size: 2048, grade: { gain: 1.5, sat: 0.7, flat: true }, glb: { file: 'crashed_abandoned_car_-_game_ready.glb', length: 4.6, body: 'KUZA_1' } },
  { id: 'weed_plant_02', name: 'weeds', parts: [{ node: 'weed_plant_02_a_LOD0' }, { node: 'weed_plant_02_b_LOD0', at: [0.16, 0, 0.1] }, { node: 'weed_plant_02_c_LOD0', at: [-0.14, 0, 0.12] }], aim: 2600, size: 512, cut: true },
];
await MeshoptSimplifier.ready; (MeshoptSimplifier as { useExperimentalFeatures?: boolean }).useExperimentalFeatures = true;
const blobs: Buffer[] = [], index: Record<string, object> = {}; let at = 0;
const put = (a: Uint8Array | Int16Array | Uint16Array | Int8Array): number => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4), here = at; blobs.push(b, pad); at += b.length + pad.length; return here; };
for (const m of MODELS) {
  const one = m.glb ? openGlb(join(RAW, m.glb.file)) : null, dir = join(RAW, m.id), g = one?.json ?? JSON.parse(readFileSync(join(dir, `${m.id}.gltf`), 'utf8')), bin = one ? [] : g.buffers.map((b: { uri: string }) => readFileSync(join(dir, b.uri)));
  const read = one?.read ?? ((i: number): number[] => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type], w = ({ 5121: 1, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[a.componentType], B: Buffer = bin[v.buffer], step = v.byteStride ?? n * w, o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out: number[] = [];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const p = o + k * step + c * w; out.push(a.componentType === 5126 ? B.readFloatLE(p) : w === 4 ? B.readUInt32LE(p) : w === 2 ? B.readUInt16LE(p) : B[p]); }
    return out;
  });
  const pos: number[] = [], nor: number[] = [], uv: number[] = []; let idx: number[] = [], mat = 0;
  for (const part of m.parts) {
    const n = g.nodes.find((q: { name: string }) => q.name === part.node); if (!n) throw new Error(`no ${part.node}`); const t = m.parts.length > 1 && !m.cut ? n.translation ?? [0, 0, 0] : part.at ?? [0, 0, 0];
    const q = g.meshes[n.mesh].primitives.find((p: { material: number }) => m.mat === undefined || p.material === m.mat)!; mat = q.material;
    const base = pos.length / 3, P = read(q.attributes.POSITION); for (let i = 0; i < P.length; i += 3) pos.push(P[i] + t[0], P[i + 1] + t[1], P[i + 2] + t[2]);
    nor.push(...read(q.attributes.NORMAL)); uv.push(...read(q.attributes.TEXCOORD_0)); idx.push(...read(q.indices).map((i) => i + base));
  }
  if (one) {
    const level = (e: number[]): Matrix4 => new Matrix4().makeRotationY(-Math.atan2(-e[2], e[0])), own: number[] = g.nodes.find((n: { name: string }) => n.name === m.glb!.body).matrix;
    const walk = (i: number, up: Matrix4): void => {
      const n = g.nodes[i], M = up.clone(); if (n.matrix) { const e = [...n.matrix], side = m.glb!.shut?.[n.name]; if (side) for (let c = 0; c < 12; c++) e[c] = own[c] * (c < 3 ? side : 1); M.multiply(new Matrix4().fromArray(e)); }
      if (n.mesh !== undefined) for (const q of g.meshes[n.mesh].primitives) {
        const base = pos.length / 3, P = read(q.attributes.POSITION), N = read(q.attributes.NORMAL), turn = new Matrix3().getNormalMatrix(M); mat = q.material;
        for (let k = 0; k < P.length; k += 3) { pos.push(...new Vector3(P[k], P[k + 1], P[k + 2]).applyMatrix4(M)); nor.push(...new Vector3(N[k], N[k + 1], N[k + 2]).applyMatrix3(turn).normalize()); }
        uv.push(...read(q.attributes.TEXCOORD_0)); for (const k of read(q.indices)) idx.push(k + base);
      }
      for (const c of n.children ?? []) walk(c, M);
    };
    for (const i of g.scenes[g.scene ?? 0].nodes) walk(i, level(own));
    const box = [0, 1, 2].map((c) => { let a = Infinity, b = -Infinity; for (let i = c; i < pos.length; i += 3) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } return [a, b]; }), s = m.glb!.length / Math.max(...box.map(([a, b]) => b - a));
    for (let i = 0; i < pos.length; i++) { const [a, b] = box[i % 3]; pos[i] = (pos[i] - (i % 3 === 1 ? a : (a + b) / 2)) * s; }
  }
  const was = idx.length / 3;
  if (was > m.aim) { const P = new Float32Array(pos), at2 = new Float32Array(pos.length / 3 * 5); for (let i = 0; i < pos.length / 3; i++) at2.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5); idx = [...MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(idx), P, 3, at2, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, m.aim * 3, 0.06)[0]]; }
  // Only the points still in use, as whole numbers inside the model's own box.
  const map = new Map<number, number>(), keep: number[] = []; idx = idx.map((i) => { let k = map.get(i); if (k === undefined) { map.set(i, (k = keep.length)); keep.push(i); } return k; });
  const min = [0, 1, 2].map((c) => Math.min(...keep.map((i) => pos[i * 3 + c]))), max = [0, 1, 2].map((c) => Math.max(...keep.map((i) => pos[i * 3 + c])));
  index[m.name] = {
    min, max, vertices: keep.length, indices: idx.length, cut: !!m.cut, pos: put(new Uint16Array(keep.flatMap((i) => [0, 1, 2].map((c) => Math.round(((pos[i * 3 + c] - min[c]) / (max[c] - min[c])) * 65535)).concat(0)))),
    nor: put(new Int8Array(keep.flatMap((i) => [0, 1, 2].map((c) => Math.round(nor[i * 3 + c] * 127)).concat(0)))), uv: put(new Uint8Array(new Float32Array(keep.flatMap((i) => [uv[i * 2], 1 - uv[i * 2 + 1]])).buffer)), idx: put(new Uint16Array(idx)),
  };
  const M = g.materials[mat], file = (i: number): string | Buffer => one?.image(g.textures[i].source) ?? join(dir, g.images[g.textures[i].source].uri), diff = file(M.pbrMetallicRoughness.baseColorTexture.index);
  await image(`m-${m.name}`, { diff, arm: file(M.pbrMetallicRoughness.metallicRoughnessTexture.index), nor: file(M.normalTexture.index) }, m.size, m.grade, m.cut ? diff : undefined);
  console.log(`   ${was} to ${idx.length / 3} triangles, ${keep.length} points, size ${max.map((v, c) => (v - min[c]).toFixed(2)).join(' x ')}`);
}
writeFileSync(join(OUT, 'models.bin'), Buffer.concat(blobs)); writeFileSync(join(OUT, 'models.json'), JSON.stringify(index));
