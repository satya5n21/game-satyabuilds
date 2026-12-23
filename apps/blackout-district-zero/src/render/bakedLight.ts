import { LinearFilter, NoColorSpace, Texture } from 'three';
import { LightField } from '../sim/light.ts';

export interface BakedLight { range: number; lightmap: Texture; field: LightField; props: { finish: string; count: number; data: Uint8Array }[] }

/** Loads what `tools/bake.ts` wrote. */
export async function loadBaked(id: string): Promise<BakedLight> {
  const base = `${import.meta.env.BASE_URL}baked/${id}`;
  const get = async (ext: string): Promise<Response> => { const r = await fetch(`${base}.${ext}`); if (!r.ok) throw new Error(`Missing light data for "${id}" (${r.status}). Run "npm run bake".`); return r; };
  const [meta, bin, img] = await Promise.all([get('json').then((r) => r.json()), get('bin').then((r) => r.arrayBuffer()), get('png').then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]);
  const lightmap = new Texture(img);
  lightmap.flipY = false; lightmap.colorSpace = NoColorSpace; lightmap.minFilter = lightmap.magFilter = LinearFilter; lightmap.generateMipmaps = false; lightmap.channel = 1; lightmap.needsUpdate = true;
  const bytes = new Uint8Array(bin), [nx, ny, nz] = meta.probes.n as [number, number, number], n = nx * ny * nz * 3, data = new Float32Array(n);
  for (let i = 0; i < n; i += 3) {
    if (bytes[i] === 255) { data[i] = -1; continue; }
    for (let c = 0; c < 3; c++) { const v = bytes[i + c] / 255; data[i + c] = v * v * meta.range; }
  }
  let at = n;
  const props = (meta.props as { finish: string; count: number }[]).map((p) => { const d = bytes.subarray(at, at + p.count * 3); at += p.count * 3; return { ...p, data: d }; });
  return { range: meta.range, lightmap, field: new LightField(meta.probes.min, meta.probes.step, [nx, ny, nz], data), props };
}
