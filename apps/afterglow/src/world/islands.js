// Floating islands. One generator makes everything from a 6 m boulder to a 150 m landmark: a grassy top
// cap with an uneven rim, and below it a rock body that hangs down and tapers like an upside-down
// sandstone pillar: vertical fissures, horizontal strata and ledges, lobes, and a tip that drifts off
// centre so nothing reads as a cone (OBSERVATIONS 11). Colours are vertex colours, so a whole island is
// one draw call; pines and bushes are instanced across every island by Forest.
import {
  BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Mesh,
  MeshStandardMaterial, Object3D, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, mulberry32, range, smoothstep } from '../core/rng.js';

// --- 3D value noise -------------------------------------------------------------------------------------

function hash3(x, y, z, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}
export function fbm3(x, y, z, oct = 4, s = 0) {
  let f = 0, a = 0.5, fr = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    f += a * noise3(x * fr, y * fr, z * fr, s + i * 17);
    n += a;
    fr *= 2.07;
    a *= 0.5;
  }
  return f / n;
}

// --- palettes (sRGB; Color converts them to linear) ------------------------------------------------------

const C = (hex) => new Color(hex);
export const PALETTE = {
  normal: {
    grass: [C(0x6e8048), C(0x5a6c42), C(0x8a8352)],   // grass, dark grass, dry patches
    rock: [C(0x998b7b), C(0x7a6f64), C(0x5a524b)],     // sunlit tan, mid, fissure shadow
    moss: C(0x56603f),
    under: C(0x5f5852),
  },
  storm: {
    grass: [C(0x55614a), C(0x47523f), C(0x625f48)],
    rock: [C(0x6e6a68), C(0x56524f), C(0x3c3936)],
    moss: C(0x3f4636),
    under: C(0x45413e),
  },
  pale: {  // the beacon island and the gardens: lighter limestone
    grass: [C(0x75864d), C(0x627244), C(0x908a5a)],
    rock: [C(0xb2a593), C(0x8f8476), C(0x675f57)],
    moss: C(0x5d6743),
    under: C(0x6a635c),
  },
};

const KINDS = {
  //            depth/R   taper a, b   lobes  fissure  dome   hills
  plateau: { depth: 1.4, a: 1.35, b: 0.85, lobes: 0.34, fis: 0.07, dome: 0.03, hills: 0.05 },
  pillar: { depth: 3.6, a: 3.0, b: 0.55, lobes: 0.1, fis: 0.09, dome: 0.02, hills: 0.03 },
  spire: { depth: 2.2, a: 1.3, b: 0.8, lobes: 0.12, fis: 0.1, dome: 0.9, hills: 0.12 },   // jagged, peaked top
  rock: { depth: 0.9, a: 1.6, b: 0.7, lobes: 0.15, fis: 0.05, dome: 0.25, hills: 0.1 },    // a floating boulder
};

/**
 * Builds the geometry of one island in local space: the top rim sits around y = 0, the body hangs below.
 * Returns { geometry, topY(x, z), rim(angle), radius, depth, peak }.
 */
export function islandGeometry({
  radius = 40, seed = 1, kind = 'plateau', segments, rings, grass = 1, palette = 'normal', depthScale = 1,
} = {}) {
  const K = KINDS[kind];
  const P = PALETTE[palette];
  const rand = mulberry32(seed * 7919 + 13);
  const R = radius;
  const depth = R * K.depth * depthScale * range(rand, 0.85, 1.2);
  const seg = segments ?? Math.round(clamp(R * 0.9, 18, 72));
  const topRings = rings?.[0] ?? Math.round(clamp(R / 8, 3, 10));
  const sideRings = rings?.[1] ?? Math.round(clamp(depth / 5, 8, 40));
  const s0 = seed * 3.17;
  const tipX = range(rand, -0.35, 0.35) * R, tipZ = range(rand, -0.35, 0.35) * R;
  const lobeN = 2 + Math.floor(rand() * 4), lobePhase = rand() * 6.283;
  const strata = range(rand, 9, 22);
  const fisK = Math.max(1.3, R / 13);

  // The rim's radius at each angle: uneven, with a couple of bays and points.
  const rim = (th) => R * (1 + (fbm3(Math.cos(th) * 1.4, Math.sin(th) * 1.4, s0, 3, seed) - 0.5) * 0.34);
  // Height of the top surface at local (x, z).
  const topY = (x, z) => {
    const r = Math.hypot(x, z);
    const th = Math.atan2(z, x);
    const e = clamp(r / rim(th), 0, 1);
    const dome = K.dome * R * (kind === 'spire' ? Math.pow(1 - e, 1.6) : 1 - e * e);
    const hills = (fbm3(x * 0.03, z * 0.03, s0 + 5, 3, seed) - 0.5) * K.hills * R * 2;
    const lip = -smoothstep(0.86, 1, e) * R * 0.025;
    return dome + hills * (1 - e * 0.5) + lip;
  };

  const pos = [], col = [], idx = [];
  const tmp = new Color();
  const grassCol = (x, y, z, e) => {
    const n = fbm3(x * 0.04, z * 0.04, s0 + 9, 3, seed);
    const d = fbm3(x * 0.012 + 3, z * 0.012, s0 + 2, 2, seed);
    tmp.copy(P.grass[0]).lerp(P.grass[1], smoothstep(0.35, 0.7, n)).lerp(P.grass[2], smoothstep(0.55, 0.75, d) * 0.7);
    // The rim turns to bare rock.
    tmp.lerp(P.rock[0], smoothstep(0.84, 0.99, e) * 0.85 + (1 - grass) * 0.9);
    return tmp;
  };

  // Ring 0: the centre of the top.
  pos.push(0, topY(0, 0), 0);
  col.push(...grassCol(0, 0, 0, 0).toArray());
  // Top rings.
  for (let j = 1; j <= topRings; j++) {
    const e = j / topRings;
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const r = rim(th) * e;
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      const y = topY(x, z);
      pos.push(x, y, z);
      col.push(...grassCol(x, y, z, e).toArray());
    }
  }
  // Side rings, from just under the rim to just above the tip.
  for (let j = 1; j <= sideRings; j++) {
    const u = j / (sideRings + 1);
    const yBase = -depth * Math.pow(u, 0.92) - R * 0.03;
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const cx = Math.cos(th), sz = Math.sin(th);
      let r = rim(th) * Math.pow(1 - Math.pow(u, K.a), K.b);
      // Lobes: the body splits into hanging buttresses toward the bottom.
      r *= 1 + K.lobes * u * (Math.cos(lobeN * th + lobePhase + u * 1.5) * 0.6 + (noise3(cx * 2, sz * 2, u * 3, seed) - 0.5));
      // Strata ledges and big lumps.
      const sPhase = (yBase / strata + noise3(cx * 1.5, sz * 1.5, s0, seed) * 0.6) % 1;
      const st = ((sPhase % 1) + 1) % 1;
      r *= 1 + 0.06 * (smoothstep(0.7, 0.92, st) - 0.5) * (1 - u * 0.5);
      r *= 1 + (fbm3(cx * 1.8, sz * 1.8, yBase * 0.02, 3, seed + 1) - 0.5) * 0.3;
      // Vertical fissures: sharp ridged noise around the circumference, stretched vertically.
      const fn = noise3(cx * fisK, sz * fisK, yBase * 0.006, seed + 2);
      const fis = Math.pow(1 - Math.abs(fn * 2 - 1), 5);
      r *= 1 - K.fis * fis * 2;
      const lean = Math.pow(u, 1.8);
      const x = cx * r + tipX * lean;
      const z = sz * r + tipZ * lean;
      const y = yBase + (rand() - 0.5) * 0.01 * R;
      pos.push(x, y, z);
      // Colour: tan rock with darker strata bands, dark fissures, moss under the rim, darker and cooler
      // toward the bottom.
      const band = noise3(0, yBase * 0.08, s0, seed);
      tmp.copy(P.rock[0]).lerp(P.rock[1], smoothstep(0.3, 0.8, band) * 0.8 + u * 0.3);
      tmp.lerp(P.rock[2], clamp(fis * 1.2 + smoothstep(0.85, 1, st) * 0.4, 0, 1));
      tmp.lerp(P.moss, smoothstep(0.16, 0.0, u) * smoothstep(0.45, 0.65, noise3(cx * 3, sz * 3, u * 9, seed + 4)) * 0.8 * grass);
      tmp.lerp(P.under, smoothstep(0.35, 1, u) * 0.75);
      col.push(...tmp.toArray());
    }
  }
  // The tip.
  pos.push(tipX, -depth * 1.02 - R * 0.03, tipZ);
  col.push(...P.under.toArray());

  // Indices: a fan in the middle of the top, quads between rings, a fan to the tip.
  const ringStart = (j) => 1 + (j - 1) * seg; // ring j >= 1
  for (let i = 0; i < seg; i++) idx.push(0, ringStart(1) + ((i + 1) % seg), ringStart(1) + i);
  const totalRings = topRings + sideRings;
  for (let j = 1; j < totalRings; j++) {
    const a = ringStart(j), b = ringStart(j + 1);
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      idx.push(a + i, a + i1, b + i, a + i1, b + i1, b + i);
    }
  }
  const tip = pos.length / 3 - 1;
  const last = ringStart(totalRings);
  for (let i = 0; i < seg; i++) idx.push(last + i, last + ((i + 1) % seg), tip);

  let geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  // Big islands get a few hanging spires off the main body, so the underside never reads as one cone.
  if (R >= 28 && (kind === 'plateau' || kind === 'pillar')) {
    const parts = [geometry];
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const a = lobePhase + (k / n) * Math.PI * 2 + range(rand, -0.4, 0.4);
      const rr = rim(a) * range(rand, 0.42, 0.62);
      const len = depth * range(rand, 0.45, 0.8);
      const top = R * range(rand, 0.12, 0.2);
      parts.push(spireGeometry(Math.cos(a) * rr, -R * 0.06, Math.sin(a) * rr, top, len, seed * 13 + k, P));
    }
    geometry = mergeGeometries(parts);
  }
  geometry.computeBoundingSphere();
  return { geometry, topY, rim, radius: R, depth, peak: topY(0, 0) };
}

// A hanging rock spire: a narrowing, fissured column that drops from (x, y, z), coloured like the body.
function spireGeometry(x, y, z, radius, length, seed, P) {
  const g = new CylinderGeometry(radius, radius * 0.05, length, 12, Math.max(4, Math.round(length / 6)));
  g.translate(0, -length / 2, 0);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const u = -py / length;
    const th = Math.atan2(pz, px);
    const fis = Math.pow(1 - Math.abs(noise3(Math.cos(th) * 2, Math.sin(th) * 2, py * 0.02, seed) * 2 - 1), 5);
    const k = (1 + (fbm3(px * 0.08, py * 0.04, pz * 0.08, 3, seed) - 0.5) * 0.5) * (1 - fis * 0.18);
    const bend = u * u * radius * 0.6;
    p.setXYZ(i, x + px * k + bend * Math.cos(seed), y + py, z + pz * k + bend * Math.sin(seed));
    c.copy(P.rock[1]).lerp(P.rock[2], fis * 0.9).lerp(P.under, smoothstep(0.1, 0.8, u) * 0.8);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

let sharedMaterial = null;
export function islandMaterial(atmo) {
  if (!sharedMaterial) {
    sharedMaterial = atmo.patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 }));
  }
  return sharedMaterial;
}

/** A placed island: mesh + what the rest of the game needs to know about it. */
export function makeIsland(atmo, opts, at) {
  const shape = islandGeometry(opts);
  // alignTop: put the middle of the top surface at the given height instead of the rim.
  const position = at.clone();
  if (opts.alignTop) position.y -= shape.topY(0, 0);
  const mesh = new Mesh(shape.geometry, islandMaterial(atmo));
  mesh.position.copy(position);
  mesh.rotation.y = opts.rotation ?? 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.updateMatrixWorld();
  const cos = Math.cos(mesh.rotation.y), sin = Math.sin(mesh.rotation.y);
  return {
    ...shape,
    mesh,
    position: position.clone(),
    rotation: mesh.rotation.y,
    kind: opts.kind ?? 'plateau',
    // World-space height of the top at world (x, z), or null off the island.
    surface(x, z) {
      const dx = x - position.x, dz = z - position.z;
      const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos; // inverse of the Y rotation
      const r = Math.hypot(lx, lz);
      if (r > shape.rim(Math.atan2(lz, lx)) * 0.98) return null;
      return position.y + shape.topY(lx, lz);
    },
    // Local (x, z) -> world position on the top surface.
    toWorld(lx, lz, out = new Vector3()) {
      const x = lx * cos + lz * sin, z = -lx * sin + lz * cos;
      return out.set(position.x + x, position.y + shape.topY(lx, lz), position.z + z);
    },
  };
}

// --- pines and bushes -------------------------------------------------------------------------------------

function paint(geo, hex) {
  const c = new Color(hex);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new BufferAttribute(a, 3));
  return geo;
}

function pineGeometry() {
  // Unit height. A thin trunk and six tiers of ragged, drooping boughs: each tier's skirt is star-shaped
  // and sags at the tips, darker underneath and lighter at the top where the light catches it.
  const parts = [paint(new CylinderGeometry(0.02, 0.04, 0.4, 6).translate(0, 0.2, 0), 0x5a4636)];
  const dark = new Color(0x2c4236), mid = new Color(0x41604c), tip = new Color(0x5a7a5a);
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1);
    const r = 0.33 - k * 0.24, h = 0.3 - k * 0.1, y = 0.2 + k * 0.62;
    const g = new ConeGeometry(r, h, 12, 2, true).translate(0, y + h / 2, 0);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
      const rr = Math.hypot(x, z);
      const ring = rr / r; // 1 at the skirt, 0 at the top
      const a = Math.atan2(z, x);
      // Star-shaped skirt (boughs) that droops at the tips.
      const bough = 1 + 0.22 * Math.cos(a * 6 + t * 1.7) * ring + noise3(x * 30, yy * 30, z * 30, t) * 0.12 * ring;
      p.setXYZ(i, x * bough, yy - ring * ring * 0.05 * (bough - 0.8), z * bough);
      c.copy(dark).lerp(mid, 1 - ring * 0.8).lerp(tip, smoothstep(0.6, 1, 1 - ring) * 0.6 + k * 0.15);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    parts.push(g);
    // The underside of each tier, so it is never see-through from below.
    parts.push(paint(new CylinderGeometry(r * 0.95, r * 0.95, 0.002, 12, 1).translate(0, y + 0.004, 0), 0x22352b));
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

function bushGeometry() {
  const g = paint(new IcosahedronGeometry(0.5, 1).scale(1, 0.62, 1).translate(0, 0.22, 0), 0x46603f);
  // Jitter the vertices so bushes are lumpy, not balls.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (noise3(p.getX(i) * 4, p.getY(i) * 4, p.getZ(i) * 4, 3) - 0.5) * 0.5;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export class Forest {
  constructor(atmo) {
    this.atmo = atmo;
    this.pines = [];
    this.bushes = [];
    this._o = new Object3D();
  }

  /** Groves of pines on an island's top, denser in noise-picked patches, thinner near the rim. */
  plant(island, { pines = 20, bushes = 10, seed = 1, keepOut = [] } = {}) {
    const rand = mulberry32(seed * 131 + 7);
    const R = island.radius;
    const blocked = (lx, lz) => keepOut.some((k) => Math.hypot(lx - k.x, lz - k.z) < k.r);
    let placed = 0, tries = 0;
    while (placed < pines && tries++ < pines * 12) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.88;
      const lx = Math.cos(a) * r * R, lz = Math.sin(a) * r * R;
      if (r * R > island.rim(a) * 0.86 || blocked(lx, lz)) continue;
      const grove = noise3(lx * 0.035, lz * 0.035, seed, seed);
      if (grove < 0.42 && rand() > 0.15) continue;
      const p = island.toWorld(lx, lz);
      const h = range(rand, 7, 15) * (0.75 + grove * 0.5) * clamp(R / 30, 0.45, 1);
      this.pines.push({ p, h, w: range(rand, 0.8, 1.2), rot: rand() * 6.28, lean: (rand() - 0.5) * 0.08 });
      placed++;
    }
    placed = 0; tries = 0;
    while (placed < bushes && tries++ < bushes * 10) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.95;
      const lx = Math.cos(a) * r * R, lz = Math.sin(a) * r * R;
      if (r * R > island.rim(a) * 0.93 || blocked(lx, lz)) continue;
      const p = island.toWorld(lx, lz);
      this.bushes.push({ p, s: range(rand, 1.5, 4) * clamp(R / 30, 0.5, 1), rot: rand() * 6.28 });
      placed++;
    }
  }

  build() {
    const mat = this.atmo.patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    const out = [];
    const o = this._o;
    if (this.pines.length) {
      const m = new InstancedMesh(pineGeometry(), mat, this.pines.length);
      this.pines.forEach((t, i) => {
        o.position.copy(t.p).y -= 0.3;
        o.rotation.set(t.lean, t.rot, t.lean * 0.7);
        o.scale.set(t.h * t.w * 0.9, t.h, t.h * t.w * 0.9);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      out.push(m);
    }
    if (this.bushes.length) {
      const m = new InstancedMesh(bushGeometry(), mat, this.bushes.length);
      this.bushes.forEach((b, i) => {
        o.position.copy(b.p).y -= 0.15;
        o.rotation.set(0, b.rot, 0);
        o.scale.setScalar(b.s);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      out.push(m);
    }
    return out;
  }
}
