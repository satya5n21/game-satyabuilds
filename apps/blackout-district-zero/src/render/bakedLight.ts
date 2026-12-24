import { LinearFilter, NoColorSpace, Texture } from 'three';
import { LightField } from '../sim/light.ts';

/** `lamps` holds coloured lamp light. `sky` holds skylight, first sun and second sun as plain strengths. */
export interface BakedLight { id: string; range: number; lamps: Texture; sky: Texture; field: LightField; props: { finish: string; count: number; lamps: Uint8Array; sky: Uint8Array }[] }

/** Loads what `tools/bake.ts` wrote. */
export async function loadBaked(id: string): Promise<BakedLight> {
  const base = `${import.meta.env.BASE_URL}baked/${id}`;
  const get = async (ext: string): Promise<Response> => { const r = await fetch(`${base}.${ext}`); if (!r.ok) throw new Error(`Missing light data for "${id}" (${r.status}). Run "npm run bake".`); return r; };
  const image = async (ext: string): Promise<Texture> => {
    const t = new Texture(await createImageBitmap(await (await get(ext)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    t.flipY = false; t.colorSpace = NoColorSpace; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.channel = 1; t.needsUpdate = true;
    return t;
  };
  const [meta, bin, lamps, sky] = await Promise.all([get('json').then((r) => r.json()), get('bin').then((r) => r.arrayBuffer()), image('png'), image('sky.png')]);
  const bytes = new Uint8Array(bin), [nx, ny, nz] = meta.probes.n as [number, number, number], n = nx * ny * nz * 6, data = new Float32Array(n);
  for (let i = 0; i < n; i += 6) {
    if (bytes[i] === 255) { data[i] = -1; continue; }
    for (let c = 0; c < 6; c++) { const v = bytes[i + c] / 255; data[i + c] = v * v * meta.range; }
  }
  let at = n;
  const props = (meta.props as { finish: string; count: number }[]).map((p) => {
    // Four bytes per vertex and layer, because graphics cards read aligned data faster.
    const a = new Uint8Array(p.count * 4), b = new Uint8Array(p.count * 4);
    for (let i = 0; i < p.count; i++, at += 6) for (let c = 0; c < 3; c++) { a[i * 4 + c] = bytes[at + c]; b[i * 4 + c] = bytes[at + 3 + c]; }
    return { ...p, lamps: a, sky: b };
  });
  return { id, range: meta.range, lamps, sky, field: new LightField(meta.probes.min, meta.probes.step, [nx, ny, nz], data), props };
}
