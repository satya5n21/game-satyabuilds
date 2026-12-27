import type { V3 } from '../core/math.ts';

export type RGB = [number, number, number];
/** Anything that can say how much ambient light there is at a point (linear RGB). */
export interface LightSampler { sample(p: V3, out?: RGB): RGB }
/** Tints for the outdoor layers of the baked light: open sky, and what bounces from each of the two suns. */
export interface LightMix { sky: RGB; a: RGB; b: RGB }

/** Coarse 3D grid of baked light. Lights moving things and tells enemies how visible the player is. */
export class LightField implements LightSampler {
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly min: V3; readonly step: V3;
  /** Lamp red, green and blue, then sky, first sun and second sun. Negative inside walls. */
  private readonly layers: Float32Array;
  readonly data: Float32Array;
  constructor(min: V3, step: V3, n: [number, number, number], layers: Float32Array) {
    this.min = min; this.step = step; [this.nx, this.ny, this.nz] = n; this.layers = layers; this.data = new Float32Array((layers.length / 6) * 3);
    this.mix({ sky: [1, 1, 1], a: [1, 1, 1], b: [0, 0, 0] });
  }

  mix(m: LightMix): void {
    const L = this.layers, D = this.data;
    for (let i = 0, o = 0; i < L.length; i += 6, o += 3) {
      if (L[i] < 0) { D[o] = -1; continue; }
      for (let c = 0; c < 3; c++) D[o + c] = L[i + c] + L[i + 3] * m.sky[c] + L[i + 4] * m.a[c] + L[i + 5] * m.b[c];
    }
  }

  /** Trilinear sample of ambient light (linear RGB). */
  sample(p: V3, out: RGB = [0, 0, 0]): RGB {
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

/** One field per zone, chosen by where the point is. */
export class ZonedLight implements LightSampler {
  readonly fields = new Map<string, LightField>();
  private readonly pick: (p: V3) => string;
  private readonly first: string;
  constructor(first: string, pick: (p: V3) => string) { this.first = first; this.pick = pick; }
  sample(p: V3, out?: RGB): RGB { return (this.fields.get(this.pick(p)) ?? this.fields.get(this.first)!).sample(p, out); }
}
