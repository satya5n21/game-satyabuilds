// Bakes a small RGBA texture, one texel per grid cell, that the shaders use as cheap global lighting:
//   R = closeness to water (drives the rippling light on ceilings and walls)
//   G = light from ceiling lamps (with simple line-of-sight so walls block it)
//   B = closeness to walls (soft ambient occlusion)
//   A = skylight in the Atrium (pools of warm light where the sun shafts land)
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, ClampToEdgeWrapping } from 'three';
import { WATER } from './config.js';

function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const span = 2 * r + 1;
  for (let z = 0; z < H; z++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[z * W + Math.min(W - 1, Math.max(0, x + k))];
      tmp[z * W + x] = s / span;
    }
  }
  for (let z = 0; z < H; z++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.min(H - 1, Math.max(0, z + k)) * W + x];
      out[z * W + x] = s / span;
    }
  }
  return out;
}

function lineOfSight(g, x0, z0, x1, z1) {
  let dx = Math.abs(x1 - x0);
  let dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1;
  const sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;
  let x = x0;
  let z = z0;
  while (x !== x1 || z !== z1) {
    const e2 = 2 * err;
    if (e2 > -dz) {
      err -= dz;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      z += sz;
    }
    if ((x !== x1 || z !== z1) && g.isSolid(x, z)) return false;
  }
  return true;
}

export const SUN_OFFSET = { x: 3.7, z: 1.6 }; // where a skylight's shaft lands on the floor

export function buildLightMap(L) {
  const g = L.grid;
  const { W, H } = g;
  const n = W * H;
  const water = new Float32Array(n);
  const solid = new Float32Array(n);
  const lamp = new Float32Array(n);
  const sky = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    solid[i] = g.solid[i];
    water[i] = !g.solid[i] && g.floor[i] < WATER - 0.01 ? 1 : 0;
  }

  for (const l of L.lamps) {
    const cx = Math.floor(l.x);
    const cz = Math.floor(l.z);
    const height = Math.max(2.4, l.y || 2.7);
    const sigma = 1.75 + (height - 2.7) * 0.35;
    const strength = (l.strength ?? 1) * (l.w === 0 ? 1 : 1.0);
    const R = Math.ceil(sigma * 3);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        if (g.isSolid(x, z)) continue;
        const d2 = (x + 0.5 - l.x) ** 2 + (z + 0.5 - l.z) ** 2;
        if (d2 > R * R) continue;
        if (!lineOfSight(g, cx, cz, x, z)) continue;
        lamp[g.i(x, z)] += strength * Math.exp(-d2 / (2 * sigma * sigma));
      }
    }
  }

  for (let i = 0; i < n; i++) if (g.zone[i] === 3 && !g.solid[i]) sky[i] = 0.2;
  for (const s of L.skylights) {
    const tx = s.x + SUN_OFFSET.x;
    const tz = s.z + SUN_OFFSET.z;
    for (let dz = -7; dz <= 7; dz++) {
      for (let dx = -7; dx <= 7; dx++) {
        const x = Math.floor(tx) + dx;
        const z = Math.floor(tz) + dz;
        if (g.isSolid(x, z) || g.zone[g.i(x, z)] !== 3) continue;
        const d2 = (x + 0.5 - tx) ** 2 + (z + 0.5 - tz) ** 2;
        sky[g.i(x, z)] += 0.85 * Math.exp(-d2 / (2 * 2.0 * 2.0));
      }
    }
  }

  const waterBlur = boxBlur(boxBlur(water, W, H, 2), W, H, 2);
  const solidBlur = boxBlur(boxBlur(solid, W, H, 1), W, H, 1);
  const lampBlur = boxBlur(lamp, W, H, 1);

  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = Math.round(Math.min(1, waterBlur[i] * 1.6) * 255);
    data[i * 4 + 1] = Math.round((1 - Math.exp(-lampBlur[i] * 1.3)) * 255);
    data[i * 4 + 2] = Math.round(Math.min(1, solidBlur[i]) * 255);
    data[i * 4 + 3] = Math.round(Math.min(1, sky[i]) * 255);
  }

  const tex = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
