// The river is described by its centre line x(z). It flows toward -z, passes under three bridges
// and spills into a wide lake. Everything else (terrain, boat limits, lanterns) derives from this.

export const WORLD_W = 440;
export const WORLD_MIN_Z = -1060;
export const WORLD_MAX_Z = 60;
export const LAKE_Z = -830; // the boat counts as "arrived" a little past this
export const END_Z = -1030; // soft wall at the far shore
export const START_Z = 0;

export const BRIDGES = [-170, -390, -610];
export const DECK_Y = 4.6;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function riverCenter(z) {
  const calm = 1 - smooth(-740, -860, z);
  return (34 * Math.sin(z * 0.01) + 10 * Math.sin(z * 0.028 + 1.3)) * calm;
}

/** Half the water width at z (the lake is much wider than the river). */
export function riverHalfWidth(z) {
  const lake = smooth(-760, -850, z);
  const river = 6.5 + 1.8 * Math.sin(z * 0.017 + 0.5) + 1.2 * Math.sin(z * 0.053);
  return river * (1 - lake) + 52 * lake;
}

/** Slope dx/dz of the centre line. */
export function centerSlope(z) {
  return riverCenter(z + 0.5) - riverCenter(z - 0.5);
}

/** Unit direction (x, z) the current flows in at z. */
export function riverTangent(z) {
  const s = centerSlope(z);
  const len = Math.hypot(s, 1);
  return { x: -s / len, z: -1 / len };
}

/** Signed distance from the centre line, measured across the river (positive to +x). */
export function signedLateral(x, z) {
  const s = centerSlope(z);
  return (x - riverCenter(z)) / Math.sqrt(1 + s * s);
}

/** How strongly the current pulls at z. It fades out in the lake. */
export function riverFlow(z) {
  return 0.85 * (1 - 0.9 * smooth(-800, -870, z));
}

/** Ground height, with the water surface at y = 0. */
export function terrainHeight(x, z) {
  const lat = Math.abs(signedLateral(x, z));
  const w = riverHalfWidth(z);
  const d = lat - w;
  const out = Math.max(0, d);

  const t = smooth(-1.2, 1.8, d);
  const bed = -0.3 - 2.4 * (1 - Math.min(1, (lat / w) * (lat / w)));
  const n1 = vnoise(x * 0.02, z * 0.02) * 2 - 1;
  const n2 = vnoise(x * 0.07, z * 0.07) * 2 - 1;
  const n3 = vnoise(x * 0.008, z * 0.008);
  const hill = 0.3 + out * 0.12 + n1 * (0.6 + out * 0.1) + n2 * 0.35 + smooth(25, 95, d) * (6 + 12 * n3);
  let h = bed * (1 - t) + hill * t;

  // Land closes off the far ends of the world.
  h += 7 * smooth(-985, -1040, z) + 7 * smooth(12, 50, z);

  // Raised causeways lead up to each bridge deck.
  for (const zb of BRIDGES) {
    const dz = Math.abs(z - zb);
    if (dz > 5) continue;
    const emb = (1 - smooth(1.8, 4.8, dz)) * smooth(w + 0.2, w + 2.4, lat) * (1 - smooth(w + 11, w + 16, lat));
    if (emb > 0) h = h * (1 - emb) + (DECK_Y - 0.3) * emb;
  }
  return h;
}
