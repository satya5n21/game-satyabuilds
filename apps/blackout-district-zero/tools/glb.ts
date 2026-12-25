import { readFileSync } from 'node:fs';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Just enough of a reader for the single-file models in assets-raw/. */
export interface Glb { json: any; read(accessor: number): number[]; image(index: number): Buffer }

export function openGlb(file: string): Glb {
  const b = readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n).toString('utf8')), start = 28 + n;
  return {
    json,
    read(i) {
      const a = json.accessors[i], v = json.bufferViews[a.bufferView], c = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>)[a.type], w = ({ 5121: 1, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[a.componentType];
      const step = v.byteStride ?? c * w, o = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out: number[] = new Array(a.count * c);
      for (let k = 0; k < a.count; k++) for (let j = 0; j < c; j++) { const p = o + k * step + j * w; out[k * c + j] = a.componentType === 5126 ? b.readFloatLE(p) : w === 4 ? b.readUInt32LE(p) : w === 2 ? b.readUInt16LE(p) : b[p]; }
      return out;
    },
    image(i) { const v = json.bufferViews[json.images[i].bufferView], o = start + (v.byteOffset ?? 0); return b.subarray(o, o + v.byteLength); },
  };
}
