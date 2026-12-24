import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, type Texture, UnsignedByteType } from 'three';
import { Rng } from '../core/rng.ts';
import type { MaterialId } from '../data/surfaces.ts';

/** Colour in RGB with roughness in alpha, plus a normal map. `metres` is the width one repeat covers. */
export interface Surface { map: Texture; normal: Texture; metres: number; metal: number }

type Px = [r: number, g: number, b: number, rough: number, height: number];

/** Smooth noise that repeats every `period` cells across the texture. */
function noise(size: number, period: number, seed: number): Float32Array {
  const r = new Rng(seed), grid = Float32Array.from({ length: period * period }, () => r.next()), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * period, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), a = (iy % period) * period, b = ((iy + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), p = ix % period, q = (ix + 1) % period;
      const t = grid[a + p] + (grid[a + q] - grid[a + p]) * sx, u = grid[b + p] + (grid[b + q] - grid[b + p]) * sx;
      out[y * size + x] = t + (u - t) * sy;
    }
  }
  return out;
}

function fbm(size: number, period: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) { const n = noise(size, period << o, seed + o * 31); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; total += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const step = (a: number, b: number, v: number): number => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function make(size: number, metres: number, metal: number, bump: number, px: (i: number, u: number, v: number) => Px, aniso: number): Surface {
  const rgba = new Uint8Array(size * size * 4), h = new Float32Array(size * size), nm = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, [r, g, b, a, z] = px(i, x / size, y / size);
    rgba[i * 4] = sat(r) * 255; rgba[i * 4 + 1] = sat(g) * 255; rgba[i * 4 + 2] = sat(b) * 255; rgba[i * 4 + 3] = sat(a) * 255; h[i] = z;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, l = h[y * size + ((x + size - 1) % size)], r = h[y * size + ((x + 1) % size)], d = h[((y + size - 1) % size) * size + x], u = h[((y + 1) % size) * size + x];
    const nx = (l - r) * bump, ny = (d - u) * bump, k = 1 / Math.hypot(nx, ny, 1);
    nm[i * 4] = (nx * k * 0.5 + 0.5) * 255; nm[i * 4 + 1] = (ny * k * 0.5 + 0.5) * 255; nm[i * 4 + 2] = (k * 0.5 + 0.5) * 255; nm[i * 4 + 3] = 255;
  }
  return { map: texture(rgba, size, true, aniso), normal: texture(nm, size, false, aniso), metres, metal };
}

function texture(data: Uint8Array, size: number, srgb: boolean, aniso: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

/** Grey noise used to break up repeats and place puddles, and by the sky. */
export function macroNoise(): Texture {
  const s = 256, a = fbm(s, 4, 5, 5), b = fbm(s, 8, 4, 77), c = fbm(s, 32, 3, 501), d = new Uint8Array(s * s * 4);
  for (let i = 0; i < s * s; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = 255; }
  return texture(d, s, false, 4);
}

/** Builds every surface that has no photograph. */
export function buildSurfaces(size: number, aniso: number, photos: Partial<Record<MaterialId, Surface>> = {}): Record<MaterialId, Surface> {
  const S = size, N = (p: number, o: number, s: number): Float32Array => fbm(S, p, o, s);
  const low = N(3, 4, 1), mid = N(8, 5, 2), fine = N(48, 3, 3), grit = noise(S, S / 2, 4), streak = new Float32Array(S * S);
  { const n = noise(S, 64, 9), m = N(4, 3, 10); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) streak[y * S + x] = n[x] * 0.65 + n[((y >> 5) % S) * S + x] * 0.1 + m[y * S + x] * 0.25; }
  const M = (metres: number, metal: number, bump: number, px: (i: number, u: number, v: number) => Px): Surface => make(S, metres, metal, bump, px, aniso);
  const crack = (i: number, w: number): number => 1 - step(0, w, Math.abs(mid[i] - 0.5));

  const concrete = (tone: number, warm: number, rain: number): Surface => M(3, 0, 2.2, (i, u, v) => {
    // Cast panels with tie holes and rain streaks.
    const seam = Math.min(Math.abs(((v * 2) % 1) - 0.5), Math.abs(u - 0.5)) < 0.0035 ? 1 : 0;
    const hu = ((u * 2) % 1) - 0.5, hv = ((v * 2) % 1) - 0.25, hole = 1 - step(0.018, 0.026, Math.hypot(hu, hv));
    const t = tone * (0.72 + low[i] * 0.4 + (fine[i] - 0.5) * 0.28 + (grit[i] - 0.5) * 0.12) * (1 - step(0.55, 0.8, streak[i]) * rain) * (1 - seam * 0.45) * (1 - hole * 0.6);
    return [t * (1 + warm), t, t * (1 - warm * 1.3), 0.86 + fine[i] * 0.12, fine[i] * 0.5 + grit[i] * 0.2 - seam * 1.2 - hole * 1.4 - crack(i, 0.004) * 0.4];
  });
  const corrugated = (r: number, g: number, b: number, ribs: number, rust: number, metal: number): Surface => M(2, metal, 3, (i, u) => {
    const w = (u * ribs) % 1, prof = step(0.05, 0.22, w) - step(0.55, 0.72, w);
    const k = step(0.62 - rust * 0.25, 0.75, low[i] * 0.6 + streak[i] * 0.5), t = 0.78 + mid[i] * 0.3 + prof * 0.06 + (grit[i] - 0.5) * 0.06;
    return [mix(r * t, 0.29 * (0.6 + fine[i] * 0.6), k), mix(g * t, 0.19 * (0.6 + fine[i] * 0.5), k), mix(b * t, 0.13 * (0.6 + fine[i] * 0.4), k), mix(0.5 + fine[i] * 0.2, 0.92, k), prof * 2.2 + fine[i] * (0.05 + k * 0.4)];
  });
  const plaster = (r: number, g: number, b: number): Surface => M(3, 0, 1.3, (i, _u, v) => {
    const chip = step(0.66, 0.7, mid[i] * 0.7 + low[i] * 0.3), t = 0.8 + low[i] * 0.25 + (fine[i] - 0.5) * 0.08 - step(0.62, 0.95, streak[i]) * 0.09 - (v < 0.04 ? 0.1 : 0);
    return [mix(r * t, 0.46, chip), mix(g * t, 0.42, chip), mix(b * t, 0.37, chip), 0.9, fine[i] * 0.25 - chip * 1.4 - crack(i, 0.006) * 0.5];
  });
  const metalPlate = (t0: number, rust: number, rough: number): Surface => M(2, 0.75, 1.4, (i, u, v) => {
    const k = step(0.66 - rust * 0.2, 0.8, low[i] * 0.7 + mid[i] * 0.4), t = t0 * (0.8 + mid[i] * 0.3 + (streak[i] - 0.5) * 0.2), seam = u < 0.004 || v < 0.004 ? 1 : 0;
    return [mix(t, 0.33 * (0.6 + fine[i] * 0.6), k), mix(t * 1.01, 0.19 * (0.6 + fine[i] * 0.6), k), mix(t * 1.03, 0.11, k), mix(rough + mid[i] * 0.2, 0.93, k), fine[i] * 0.2 + k * fine[i] * 0.6 - seam];
  });

  const asphalt = photos.asphalt ?? M(4, 0, 1.25, (i) => {
    const stone = step(0.52, 0.8, grit[i]) * 0.09, c = crack(i, 0.0055) * step(0.42, 0.6, low[i]), t = 0.235 + low[i] * 0.09 + stone + (fine[i] - 0.5) * 0.07 - c * 0.13;
    return [t * 1.01, t, t * 0.985, 0.9 - stone, grit[i] * 0.55 + fine[i] * 0.5 - c * 1.6];
  });
  const brick = photos.brick ?? M(2, 0, 2.4, (i, u, v) => {
    const rows = 26, y = v * rows, row = Math.floor(y), x = u * 8 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, fy = y - row;
    const mortar = 1 - step(0.02, 0.05, Math.min(fx, 1 - fx)) * step(0.07, 0.17, Math.min(fy, 1 - fy));
    const id = ((((col % 8) * 73 + row * 151) * 2654435761) >>> 0) / 4294967296, t = 0.72 + id * 0.42 + (fine[i] - 0.5) * 0.35, dirt = step(0.5, 0.85, streak[i]) * 0.2;
    return [mix(0.35 * t, 0.37, mortar) - dirt * 0.4, mix(0.215 * t, 0.345, mortar) - dirt * 0.3, mix(0.175 * t, 0.31, mortar) - dirt * 0.25, 0.92, (1 - mortar) * 1.2 + fine[i] * 0.5];
  });
  const wood = M(2, 0, 2.2, (_i, u, v) => {
    const plank = u * 10, id = ((Math.floor(plank) * 2654435761) >>> 0) / 4294967296, edge = step(0, 0.05, Math.min(plank % 1, 1 - (plank % 1)));
    const y = Math.floor(v * S), x = Math.floor(u * S), g = streak[((y >> 3) * 7 % S) * S + x] * 0.5 + fine[(Math.floor(v * S * 0.12) % S) * S + x] * 0.5, t = (0.6 + id * 0.35 + (g - 0.5) * 0.7) * (0.45 + edge * 0.55);
    return [0.56 * t, 0.42 * t, 0.28 * t, 0.84, edge * 1.1 + g * 0.6];
  });
  const tile = M(1.6, 0, 2, (i, u, v) => {
    const x = (u * 4) % 1, y = (v * 4) % 1, grout = 1 - step(0.012, 0.03, Math.min(x, 1 - x, y, 1 - y)), id = (((Math.floor(u * 4) * 31 + Math.floor(v * 4) * 57) * 2654435761) >>> 0) / 4294967296;
    const worn = step(0.4, 0.75, low[i]), t = 0.5 + id * 0.06 - worn * 0.16 + (fine[i] - 0.5) * 0.07;
    return [mix(t * 1.02, 0.2, grout), mix(t, 0.19, grout), mix(t * 0.93, 0.17, grout), 0.42 + worn * 0.4 + grout * 0.2, (1 - grout) * 0.9 + fine[i] * 0.1];
  });
  const roof = M(3, 0, 1.8, (i) => { const t = 0.27 + mid[i] * 0.12 + (grit[i] - 0.5) * 0.1; return [t, t, t * 0.98, 0.95, grit[i] * 0.7]; });
  const dirt = M(3, 0, 3, (i) => { const t = 0.5 + mid[i] * 0.4 + (grit[i] - 0.5) * 0.25; return [0.42 * t, 0.36 * t, 0.28 * t, 0.97, mid[i] * 1.4 + grit[i] * 0.7]; });
  const hazard = M(1, 0.2, 1, (i, u, v) => { const s = (u * 2 + v * 2) % 1 < 0.5, w = step(0.62, 0.72, mid[i]); return s ? [mix(0.62, 0.3, w), mix(0.45, 0.24, w), 0.1, 0.7, fine[i] * 0.3] : [0.09, 0.09, 0.09, 0.8, fine[i] * 0.3]; });
  const grass = M(4, 0, 3.4, (i, u, v) => {
    // Pine needles and moss over dark soil.
    const needle = streak[((Math.floor(v * S) * 5) % S) * S + ((Math.floor(u * S) * 3 + Math.floor(mid[i] * 40)) % S)], moss = step(0.46, 0.62, low[i] * 0.6 + mid[i] * 0.4), t = 0.45 + mid[i] * 0.45 + (grit[i] - 0.5) * 0.5 + (needle - 0.5) * 0.35;
    return [mix(0.36, 0.235, moss) * t, mix(0.265, 0.285, moss) * t, mix(0.17, 0.12, moss) * t, 0.97, mid[i] * 1.2 + grit[i] * 0.8 + needle * 0.5];
  });
  const gravel = M(2.4, 0, 3.2, (i) => { const s = step(0.4, 0.75, grit[i] * 0.55 + fine[i] * 0.45), t = 0.3 + s * 0.24 + low[i] * 0.12; return [t * 1.03, t, t * 0.94, 0.95, s * 1.5 + fine[i] * 0.4]; });
  const panel = M(2.4, 0, 1.4, (i, u, v) => {
    // Clean enamelled wall panels with a coloured band at hand height.
    const seam = Math.min(u, 1 - u) < 0.004 || Math.min(v, 1 - v) < 0.004 ? 1 : 0, worn = step(0.6, 0.85, low[i] * 0.6 + streak[i] * 0.45), t = 0.74 + low[i] * 0.05 - worn * 0.14 - seam * 0.4;
    return [t * 0.97, t, t * 1.01, 0.42 + worn * 0.3, -seam * 1.4 + fine[i] * 0.05];
  });
  const rock = M(4, 0, 4, (i) => { const c = crack(i, 0.01), t = 0.36 + mid[i] * 0.3 + (fine[i] - 0.5) * 0.25 - c * 0.12, moss = step(0.6, 0.72, low[i]); return [mix(t, 0.24, moss * 0.6), mix(t * 0.98, 0.27, moss * 0.6), mix(t * 0.93, 0.15, moss * 0.6), 0.95, mid[i] * 2 + fine[i] * 0.7 - c]; });
  const logs = M(2, 0, 3.4, (i, _u, v) => { const r = (v * 8) % 1, round = Math.sin(r * Math.PI), id = ((Math.floor(v * 8) * 2654435761) >>> 0) / 4294967296, t = (0.45 + id * 0.25 + fine[i] * 0.3) * (0.35 + round * 0.75); return [0.5 * t, 0.36 * t, 0.24 * t, 0.9, round * 2.2 + fine[i] * 0.4]; });
  const steel = metalPlate(0.5, 0.35, 0.42), steelDark = metalPlate(0.24, 0.3, 0.5);

  return {
    asphalt, concrete: concrete(0.62, 0.02, 0.2), concreteDark: photos.concreteDark ?? concrete(0.44, 0, 0), brick, plaster: plaster(0.68, 0.65, 0.57), plasterGreen: photos.plasterGreen ?? plaster(0.47, 0.56, 0.5),
    corrugated: photos.corrugated ?? corrugated(0.5, 0.52, 0.52, 10, 0.55, 0.45), containerRed: photos.containerRed ?? corrugated(0.42, 0.17, 0.13, 7, 0.45, 0.25), containerBlue: photos.containerBlue ?? corrugated(0.17, 0.29, 0.39, 7, 0.35, 0.25),
    containerOchre: photos.containerOchre ?? corrugated(0.5, 0.4, 0.23, 7, 0.4, 0.25), steel, steelDark, wood, tile, roof, dirt, hazard, sandbag: dirt, glass: steel, grass, gravel, panel, rock, logs,
  };
}
