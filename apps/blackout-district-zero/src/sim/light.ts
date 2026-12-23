import type { V3 } from '../core/math.ts';

/** Coarse 3D grid of baked light. Lights moving things and tells enemies how visible the player is. */
export class LightField {
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly min: V3; readonly step: V3;
  readonly data: Float32Array;
  constructor(min: V3, step: V3, n: [number, number, number], data: Float32Array) {
    this.min = min; this.step = step; [this.nx, this.ny, this.nz] = n; this.data = data;
  }

  /** Trilinear sample of ambient light (linear RGB). */
  sample(p: V3, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
    const f = (v: number, m: number, s: number, n: number): [number, number, number] => {
      const q = Math.min(Math.max((v - m) / s, 0), n - 1), i = Math.min(Math.floor(q), Math.max(0, n - 2));
      return [i, Math.min(i + 1, n - 1), q - i];
    };
    const [x0, x1, fx] = f(p.x, this.min.x, this.step.x, this.nx);
    const [y0, y1, fy] = f(p.y, this.min.y, this.step.y, this.ny);
    const [z0, z1, fz] = f(p.z, this.min.z, this.step.z, this.nz);
    out[0] = out[1] = out[2] = 0;
    let total = 0;
    for (let c = 0; c < 8; c++) {
      const i = (((c & 2 ? y1 : y0) * this.nz + (c & 4 ? z1 : z0)) * this.nx + (c & 1 ? x1 : x0)) * 3;
      // Probes inside walls are stored as negative and skipped.
      if (this.data[i] < 0) continue;
      const w = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz);
      out[0] += this.data[i] * w; out[1] += this.data[i + 1] * w; out[2] += this.data[i + 2] * w;
      total += w;
    }
    if (total > 1e-4) { out[0] /= total; out[1] /= total; out[2] /= total; }
    return out;
  }
}
