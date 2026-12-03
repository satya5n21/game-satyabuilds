// Turns the grid into two merged meshes: the tiled room shell and the water surface.
import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute, Vector3 } from 'three';
import { WATER } from './config.js';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
    this.a = new Vector3();
    this.b = new Vector3();
  }

  // Adds a quad a-b-c-d, flipping the winding if needed so it faces along n.
  quad(p, n, uvs, c) {
    this.a.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]);
    this.b.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
    const cr = this.a.cross(this.b);
    const flip = cr.x * n[0] + cr.y * n[1] + cr.z * n[2] < 0;
    const order = flip ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const base = this.pos.length / 3;
    for (const k of order) {
      this.pos.push(p[k][0], p[k][1], p[k][2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[k][0], uvs[k][1]);
      this.col.push(c[0], c[1], c[2]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  geometry() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    geo.setIndex(new Uint32BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

// Vertical face on the edge of cell (x, z) in direction (dx, dz), from y0 to y1, facing n.
function wallFace(B, x, z, dx, dz, y0, y1, n, c) {
  let p;
  let u0;
  let u1;
  if (dx !== 0) {
    const ex = dx > 0 ? x + 1 : x;
    p = [
      [ex, y0, z],
      [ex, y0, z + 1],
      [ex, y1, z + 1],
      [ex, y1, z],
    ];
    u0 = z;
    u1 = z + 1;
  } else {
    const ez = dz > 0 ? z + 1 : z;
    p = [
      [x, y0, ez],
      [x + 1, y0, ez],
      [x + 1, y1, ez],
      [x, y1, ez],
    ];
    u0 = x;
    u1 = x + 1;
  }
  const uvs = [
    [u0, y0],
    [u1, y0],
    [u1, y1],
    [u0, y1],
  ];
  B.quad(p, n, uvs, c);
}

export function buildShellGeometry(g) {
  const B = new Builder();
  const ceilTint = [0.99, 0.98, 0.96];
  for (let z = 0; z < g.H; z++) {
    for (let x = 0; x < g.W; x++) {
      if (g.isSolid(x, z)) continue;
      const i = g.i(x, z);
      const f = g.floor[i];
      const c = g.ceil[i];
      const tint = [g.tint[i * 3], g.tint[i * 3 + 1], g.tint[i * 3 + 2]];
      const wallTint = f < WATER - 0.6 ? [0.97, 0.97, 0.95] : tint;

      B.quad(
        [
          [x, f, z],
          [x, f, z + 1],
          [x + 1, f, z + 1],
          [x + 1, f, z],
        ],
        [0, 1, 0],
        [
          [x, z],
          [x, z + 1],
          [x + 1, z + 1],
          [x + 1, z],
        ],
        tint,
      );
      B.quad(
        [
          [x, c, z],
          [x + 1, c, z],
          [x + 1, c, z + 1],
          [x, c, z + 1],
        ],
        [0, -1, 0],
        [
          [x, z],
          [x + 1, z],
          [x + 1, z + 1],
          [x, z + 1],
        ],
        ceilTint,
      );

      for (const [dx, dz] of DIRS) {
        const nx = x + dx;
        const nz = z + dz;
        if (g.isSolid(nx, nz)) {
          wallFace(B, x, z, dx, dz, f, c, [-dx, 0, -dz], tint);
          continue;
        }
        const j = g.i(nx, nz);
        if (g.floor[j] < f - 0.001) wallFace(B, x, z, dx, dz, g.floor[j], f, [dx, 0, dz], wallTint);
        if (g.ceil[j] > c + 0.001) wallFace(B, x, z, dx, dz, c, g.ceil[j], [dx, 0, dz], ceilTint);
      }
    }
  }
  return B.geometry();
}

// The water surface: one quad per wet cell at y = WATER, with per-vertex depth averaged from the
// four cells around each corner so the colour fades smoothly at pool edges.
export function buildWaterGeometry(g) {
  const pos = [];
  const depth = [];
  const calm = [];
  const idx = [];
  const depthAtCorner = (vx, vz) => {
    let s = 0;
    let k = 0;
    for (const [ox, oz] of [
      [-1, -1],
      [0, -1],
      [-1, 0],
      [0, 0],
    ]) {
      const x = vx + ox;
      const z = vz + oz;
      if (g.isSolid(x, z)) continue;
      s += Math.max(0, WATER - g.floor[g.i(x, z)]);
      k++;
    }
    return k ? s / k : 0;
  };
  for (let z = 0; z < g.H; z++) {
    for (let x = 0; x < g.W; x++) {
      if (!g.isWater(x, z)) continue;
      const cm = g.calm[g.i(x, z)];
      const base = pos.length / 3;
      for (const [vx, vz] of [
        [x, z],
        [x, z + 1],
        [x + 1, z + 1],
        [x + 1, z],
      ]) {
        pos.push(vx, WATER, vz);
        depth.push(depthAtCorner(vx, vz));
        calm.push(cm);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new Float32BufferAttribute(depth, 1));
  geo.setAttribute('aCalm', new Float32BufferAttribute(calm, 1));
  geo.setIndex(new Uint32BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}
