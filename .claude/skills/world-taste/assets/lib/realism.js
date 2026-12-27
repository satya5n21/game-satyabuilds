// Rock faces, boulders, snowy ridges, flowers and waterfalls: shapes and textures that work with both
// WebGLRenderer and WebGPURenderer. Materials for the rock and flowers live in realism-webgl.js and
// realism-webgpu.js (same function names, pick the one for your renderer). The waterfall needs neither.
// Recipes, numbers and the "why does it look like a toy?" table: references/realism.md. MIT.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, clamp, createNoise, hashFloat, saturate, smoothstep } from './core.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ noise
function noise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fade = (t) => t * t * (3 - 2 * t);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const at = (i, j, k) => hashFloat(xi + i + seed * 131, yi + j, zi + k);
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
/** Fractal noise in about 0..1, centred on 0.5. */
function fbm3(x, y, z, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3(x, y, z, seed + o * 7);
    norm += amp; amp *= 0.5; x *= 2.03; y *= 2.03; z *= 2.03;
  }
  return sum / norm;
}
/** Sharp creases (0) between rounded ribs (1): the vertical buttresses of a cliff. */
const ribs3 = (x, y, z, seed) => Math.min(1, Math.abs(fbm3(x, y, z, 3, seed) - 0.5) * 5);

/** Fracture blocks: each cell of a jittered grid gets its own offset, with a crease where two cells meet. */
function blocks3(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let near = 9, next = 9, own = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const a = xi + i, b = yi + j, c = zi + k;
    const dx = a + hashFloat(a + seed, b, c) - x, dy = b + hashFloat(a, b + seed + 50, c) - y, dz = c + hashFloat(a, b, c + seed + 90) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < near) { next = near; near = d; own = hashFloat(a + 7, b + seed, c + 3); } else if (d < next) next = d;
  }
  return { offset: own - 0.5, crease: 1 - smoothstep(0, 0.16, Math.sqrt(next) - Math.sqrt(near)) };
}

// ------------------------------------------------------------------ shapes
/**
 * A rock wall or stack: a rounded block pushed in and out by buttresses, ledges and rubble. Its base sits at y = 0
 * and it is closed on top, so sink it a little into the ground.
 * @param notch { x, width, depth, dip }: a gully on the +z face for a waterfall. `dip` lowers the rim there.
 * Carries `aCavity` (0 proud rock, 1 deep crease) for the rock material. With a notch, `userData.fall` holds the lip
 * and how far out the water must land to clear the wall: pass both to createWaterfall().
 */
export function cliffGeometry({ width = 60, height = 40, depth = 30, seed = 1, columns = 320, rows = 150, rough = 1, notch = null } = {}) {
  const topRows = Math.round(rows * 0.3), all = rows + topRows;
  const pos = new Float32Array(columns * (all + 1) * 3), cavity = new Float32Array(columns * (all + 1));
  let lipY = -Infinity; const inNotch = [];
  const S = height * 0.3;                                     // size of the biggest forms
  const block = (a) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return (c ** 3.4 + s ** 3.4) ** (-1 / 3.4); };
  for (let c = 0; c < columns; c++) {
    const a = (c / columns) * TAU, r = block(a);
    const bx = Math.cos(a) * r * width / 2, bz = Math.sin(a) * r * depth / 2;
    const nl = Math.hypot(bx / (width * width), bz / (depth * depth));
    const nx = bx / (width * width) / nl, nz = bz / (depth * depth) / nl;
    const gully = notch && bz > 0 ? Math.exp(-(((bx - notch.x) / (notch.width * 0.5)) ** 2)) : 0;
    const rim = height * (0.88 + 0.24 * fbm3(bx / S, 3.7, bz / S, 3, seed + 40)) - gully * (notch?.dip ?? 0);
    for (let k = 0; k <= all; k++) {
      const i = c + k * columns;
      const h = Math.min(1, k / rows), y = h * rim;
      const inward = k > rows ? (k - rows) / topRows : 0;     // rows past the rim close the top
      // Buttresses run up the face: stretched vertically, so creases read as falling lines.
      const rib = ribs3(bx / S, y / (S * 5), bz / S, seed) - 0.55;
      // Ledges: a slow step outward then a quick cut back, warped so no line runs level round the whole rock.
      const bed = y / (height * 0.17) + fbm3(bx / S, y / S, bz / S, 2, seed + 9) * 2.4;
      const f = bed - Math.floor(bed);
      const ledge = smoothstep(0, 0.75, f) * (1 - smoothstep(0.82, 1, f)) - 0.5;
      const chunk = fbm3(bx / (S * 0.28), y / (S * 0.34), bz / (S * 0.28), 4, seed + 17) - 0.5;
      const big = blocks3(bx / (S * 0.42), y / (S * 0.6), bz / (S * 0.42), seed + 61), small = blocks3(bx / (S * 0.15), y / (S * 0.2), bz / (S * 0.15), seed + 77);
      const broken = big.offset * 0.3 + small.offset * 0.1 - big.crease * 0.07 - small.crease * 0.025;
      // Behind falling water the wall is worn smoother.
      const push = (rib * S * 0.4 + ledge * S * 0.12 + chunk * S * 0.16 + broken * S) * rough * (1 - gully * 0.72);
      const foot = smoothstep(0.22, 0, h) * S * 0.35 * (1 - gully);         // broken rock gathers at the bottom
      const lean = 1 - 0.1 * h;
      const out = (push + foot) * (1 - inward) - gully * (notch?.depth ?? 0) * (1 - inward * 0.6);
      const keep = 1 - inward;
      const px = (bx * lean + nx * out) * keep, pz = (bz * lean + nz * out) * keep;
      const mound = inward * (S * 0.22 + (fbm3(px / S, 9.1, pz / S, 4, seed + 23) - 0.5) * S * 1.1);
      pos.set([px, y + mound, pz], i * 3);
      cavity[i] = saturate(0.3 - rib * 0.7 - chunk * 0.8 - big.offset * 0.5 + big.crease * 0.45 + small.crease * 0.3) * (1 - inward);
      if (notch && bz > 0 && k <= rows && Math.abs(px - notch.x) < notch.width * 0.3) {
        inNotch.push([y, pz]);
        if (k === rows && y > lipY) lipY = y;
      }
    }
  }
  const idx = [];
  for (let k = 0; k < all; k++) for (let c = 0; c < columns; c++) {
    const n = (c + 1) % columns, a = c + k * columns, b = n + k * columns, d = a + columns, e = b + columns;
    idx.push(a, d, b, b, d, e);
  }
  const geo = finish(pos, idx, { aCavity: [cavity, 1] });
  if (notch) {
    const lipZ = Math.max(...inNotch.filter(([y]) => y > lipY - height * 0.06).map(([, z]) => z)), wall = Math.max(...inNotch.map(([, z]) => z));
    geo.userData.fall = { top: new THREE.Vector3(notch.x, lipY - height * 0.004, lipZ - height * 0.01), reach: wall - lipZ + height * 0.05 };
  }
  return geo;
}

/** A boulder about 2 units across: flat broken faces first, then grain. Scale, turn and sink every copy. */
export function boulderGeometry({ seed = 1, detail = 14, faces = 11, squash = 0.72 } = {}) {
  let geo = new THREE.IcosahedronGeometry(1, detail);
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);
  const rng = new Rng(seed * 977 + 5), p = geo.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: faces }, () => ({
    n: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)).normalize(), d: rng.range(0.6, 0.86),
  }));
  const cavity = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.93); }
    const lump = fbm3(v.x * 1.7 + 9, v.y * 1.7, v.z * 1.7, 2, seed) - 0.5;
    const grain = fbm3(v.x * 6 + 9, v.y * 6, v.z * 6, 3, seed + 3) - 0.5;
    v.multiplyScalar(1 + lump * 0.3 + grain * 0.13);
    p.setXYZ(i, v.x, v.y * squash, v.z);
    cavity[i] = saturate(0.35 - grain * 2);
  }
  geo.setAttribute('aCavity', new THREE.BufferAttribute(cavity, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * A mountain range for the far distance, falling to nothing at its edges. Keep `feature` (the spacing of the ridges)
 * at 1.5 to 2 times the height: closer than that and the slopes turn into spikes.
 */
export function mountainGeometry({ width = 1600, depth = 700, height = 380, seed = 4, columns = 420, rows = 200, feature = height * 1.7 } = {}) {
  const n = createNoise(seed), pos = new Float32Array((columns + 1) * (rows + 1) * 3), idx = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) {
    const x = (c / columns - 0.5) * width, z = (r / rows - 0.5) * depth;
    const wx = x + n.fbm(x / feature, z / feature, 3) * feature * 0.22, wz = z + n.fbm(x / feature + 5, z / feature, 3) * feature * 0.22;
    const edge = smoothstep(0.5, 0.3, Math.abs(x / width)) * smoothstep(0.5, 0.12, Math.abs(z / depth));
    // A broad massif carries the height; ridges only cut into it. Ridges alone give a row of needles.
    let crest = 0, amp = 0.5, f = 1 / feature, sum = 0;
    for (let o = 0; o < 7; o++) { const v = n.noise2(wx * f + o * 31.7, wz * f + o * 3.3); crest += amp * (1.08 - Math.sqrt(v * v + 0.0064));   // a rounded crest: a knife edge turns to saw teeth on the grid
      sum += amp; amp *= 0.4; f *= 2.07; }
    crest = Math.pow(crest / sum, 1.7);
    const mass = saturate(0.55 + n.fbm(x / (feature * 1.5) + 3, z / (feature * 1.5), 2) * 0.9);
    pos.set([x, height * edge * mass * (0.3 + 0.95 * crest), z], (c + r * (columns + 1)) * 3);
    if (r < rows && c < columns) { const a = c + r * (columns + 1), d = a + columns + 1; idx.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  return finish(pos, idx, { aCavity: [new Float32Array(pos.length / 3), 1] });
}

function finish(pos, idx, extra = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const [name, [array, size]] of Object.entries(extra)) geo.setAttribute(name, new THREE.BufferAttribute(array, size));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ------------------------------------------------------------------ textures, made once
function dataTexture(size, height, fill, srgb = false) {
  const data = new Uint8Array(size * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    const px = fill(x / size, y / height, x, y);
    for (let c = 0; c < 4; c++) data[(y * size + x) * 4 + c] = clamp(Math.round(px[c] * 255), 0, 255);
  }
  const t = new THREE.DataTexture(data, size, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Tileable value noise: `cx` by `cy` cells across one tile. */
function tile(u, v, cx, cy, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const nx = cx << o, ny = cy << o, x = u * nx, y = v * ny, xi = Math.floor(x), yi = Math.floor(y);
    const f = (t) => t * t * (3 - 2 * t), a = f(x - xi), b = f(y - yi);
    const h = (i, j) => hashFloat((xi + i) % nx, (yi + j) % ny, seed + o * 13);
    sum += amp * ((h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b);
    norm += amp; amp *= 0.55;
  }
  return sum / norm;
}

let rockTexture;
/** Tileable rock detail. RG: slope of the surface, B: its height (dark in cracks), A: broad patches. */
export function createRockTexture() {
  if (rockTexture) return rockTexture;
  const N = 512, H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const crack = Math.min(1, Math.abs(tile(u, v, 5, 4, 4, 3) - 0.5) * 9);     // thin dark lines where noise crosses its middle
    const grain = tile(u, v, 24, 24, 4, 11), lump = tile(u, v, 6, 6, 4, 29);
    H[y * N + x] = 0.42 * lump + 0.33 * grain + 0.25 * Math.pow(crack, 0.6);
  }
  const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  rockTexture = dataTexture(N, N, (u, v, x, y) => [
    0.5 + (at(x + 1, y) - at(x - 1, y)) * 3.2, 0.5 + (at(x, y + 1) - at(x, y - 1)) * 3.2,
    saturate((at(x, y) - 0.25) * 1.9), saturate((tile(u, v, 3, 3, 4, 47) - 0.25) * 2),
  ]);
  return rockTexture;
}

// ------------------------------------------------------------------ flowers
/**
 * One flower plant, 1 unit tall. kind: 'lupine' (a tall spike) or 'daisy' (a flat head).
 * Attributes: aCol base colour, aFlower.x = 1 on petals (takes the plant's own tint), aFlower.y = height 0..1.
 */
export function flowerGeometry(kind = 'lupine', { seed = 1 } = {}) {
  const pos = [], nor = [], col = [], fl = [], idx = [], rng = new Rng(seed * 31 + 7);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const vert = (p, n, c, petal) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(...c); fl.push(petal, clamp(p.y, 0, 1)); return pos.length / 3 - 1; };
  const stemGreen = [0.075, 0.17, 0.045], leafGreen = [0.07, 0.2, 0.05];
  // A leaf or petal: a kite folded slightly along its middle, so the two halves catch different light.
  const kite = (from, to, side, wide, fold, up, c0, c1, petal) => {
    const mid = from.clone().lerp(to, 0.55), n = up.clone().normalize();
    const a = vert(from, n, c0, petal), t = vert(to, n, c1, petal), m = vert(mid.clone().addScaledVector(n, -fold), n, c0, petal);
    const l = vert(mid.clone().addScaledVector(side, wide), n.clone().addScaledVector(side, -0.5).normalize(), c1, petal);
    const r = vert(mid.clone().addScaledVector(side, -wide), n.clone().addScaledVector(side, 0.5).normalize(), c1, petal);
    idx.push(a, l, m, m, l, t, a, m, r, m, t, r);
  };
  const stem = (top, radius) => {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU, b = ((k + 1) / 3) * TAU, na = V(Math.cos(a), 0, Math.sin(a)), nb = V(Math.cos(b), 0, Math.sin(b));
      const q = [[na, 0], [nb, 0], [na, top], [nb, top]].map(([n, y]) => vert(V(n.x * radius, y, n.z * radius), n, stemGreen, 0));
      idx.push(q[0], q[2], q[1], q[1], q[2], q[3]);
    }
  };
  if (kind === 'lupine') {
    stem(0.97, 0.007);
    // Florets climb in a tight spiral and overlap, so the stem never shows: plump and deep low down, pale at the tip.
    const florets = 185;
    for (let i = 0; i < florets; i++) {
      const t = i / (florets - 1), y = 0.46 + 0.5 * t ** 0.92 + rng.range(-0.008, 0.008), a = i * 2.39996 + rng.range(-0.35, 0.35);
      const size = 0.062 * (1 - t ** 1.8 * 0.72) * rng.range(0.78, 1.15), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, rng.range(-0.35, 0.35), out.x).normalize();
      const from = out.clone().multiplyScalar(0.004).setY(y), to = out.clone().multiplyScalar(size * rng.range(0.85, 1.1)).setY(y + size * (rng.range(-0.05, 0.4) + t * 0.6));
      const deep = 0.38 + 0.3 * rng.next(), young = smoothstep(0.7, 1, t), pale = rng.range(0.95, 1.5);
      const base = [deep, deep, deep], lip = [pale + young * 0.6, pale + young * 1.1, pale + young * 0.2];
      kite(from, to, side, size * 0.4, -size * 0.3, V(out.x * 0.9, 0.5, out.z * 0.9), base, lip, 1);
    }
    for (let l = 0; l < 5; l++) {                                    // palmate leaves, like open hands
      const a = (l / 5) * TAU + rng.range(-0.3, 0.3), y = rng.range(0.1, 0.34), hub = V(Math.cos(a) * 0.13, y + 0.04, Math.sin(a) * 0.13);
      kite(V(0, y - 0.05, 0), hub, V(-Math.sin(a), 0, Math.cos(a)), 0.004, 0, V(0, 1, 0), stemGreen, stemGreen, 0);
      for (let f = 0; f < 7; f++) {
        const b = a + (f - 3) * 0.62, d = V(Math.cos(b), 0.22, Math.sin(b));
        kite(hub, hub.clone().addScaledVector(d, 0.155), V(-Math.sin(b), 0, Math.cos(b)), 0.02, 0.007, V(0, 1, 0), leafGreen, [0.12, 0.28, 0.07], 0);
      }
    }
  } else if (kind === 'daisy') {
    stem(0.96, 0.012);
    const tilt = V(0.22, 1, 0.1).normalize(), x = V(1, -0.22, 0).normalize(), z = new THREE.Vector3().crossVectors(x, tilt), hub = V(0, 0.96, 0);
    for (let k = 0; k < 15; k++) {
      const a = (k / 15) * TAU + rng.range(-0.06, 0.06), d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
      const side = new THREE.Vector3().crossVectors(d, tilt), len = rng.range(0.15, 0.18);
      kite(hub.clone().addScaledVector(d, 0.035), hub.clone().addScaledVector(d, len).addScaledVector(tilt, rng.range(-0.03, 0.012)), side, 0.022, 0.006, tilt, [0.8, 0.8, 0.8], [1, 1, 1], 1);
    }
    const top = vert(hub.clone().addScaledVector(tilt, 0.035), tilt, [0.85, 0.5, 0.03], 0), ring = [];
    for (let k = 0; k < 9; k++) { const d = x.clone().multiplyScalar(Math.cos((k / 9) * TAU)).addScaledVector(z, Math.sin((k / 9) * TAU)); ring.push(vert(hub.clone().addScaledVector(d, 0.05), d.clone().add(tilt).normalize(), [0.6, 0.3, 0.02], 0)); }
    ring.forEach((r, k) => idx.push(top, ring[(k + 1) % 9], r));
    for (let l = 0; l < 4; l++) { const a = l * 1.9, d = V(Math.cos(a), 0.55, Math.sin(a)); kite(V(0, 0.03, 0), d.multiplyScalar(0.3), V(-Math.sin(a), 0, Math.cos(a)), 0.03, 0.01, V(0, 1, 0), leafGreen, leafGreen, 0); }
  } else throw new Error(`unknown flower kind ${kind}`);
  const geo = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', pos, 3], ['normal', nor, 3], ['aCol', col, 3], ['aFlower', fl, 2]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  geo.setIndex(idx);
  return geo;
}

/**
 * Flowers in drifts: tight clumps of mostly one colour with a few strays, never an even sprinkle.
 * @param material from createFlowerMaterial() in realism-webgl.js or realism-webgpu.js
 * @param drifts   [{ x, z, radius, count, tints?: [hex, ...] }]
 * @param accept   (x, z) => false to skip a spot (water, paths)
 */
export function createFlowers({ material, heightAt, drifts, kind = 'lupine', height = [0.7, 1.15], tints = [0x5a3fd0, 0x7b4bd6, 0xc45ac8, 0xe58ac0], accept = () => true, seed = 1 }) {
  const rng = new Rng(seed * 7919), list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  for (const d of drifts) {
    const own = d.tints ?? tints, main = rng.pick(own);
    const clumps = Array.from({ length: Math.max(1, Math.round(d.count / 9)) }, () => { const a = rng.range(0, TAU), r = d.radius * Math.sqrt(rng.next()); return [d.x + Math.cos(a) * r, d.z + Math.sin(a) * r]; });
    for (let i = 0; i < d.count; i++) {
      const [cx, cz] = rng.pick(clumps), a = rng.range(0, TAU), r = d.radius * 0.22 * rng.next() * (rng.chance(0.12) ? 4 : 1);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (accept(x, z)) list.push([x, z, rng.chance(0.78) ? main : rng.pick(own)]);
    }
  }
  const geo = flowerGeometry(kind, { seed }), tint = new Float32Array(list.length * 3);
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
  mesh.count = list.length;
  list.forEach(([x, z, hex], i) => {
    const h = rng.range(...height);
    q.setFromEuler(e.set(rng.range(-0.13, 0.13), rng.range(0, TAU), rng.range(-0.13, 0.13)));
    mesh.setMatrixAt(i, m.compose(p.set(x, heightAt(x, z) - 0.02, z), q, s.setScalar(h)));
    c.set(hex).offsetHSL(rng.range(-0.015, 0.015), 0, rng.range(-0.05, 0.05)).toArray(tint, i * 3);
  });
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// ------------------------------------------------------------------ waterfall
/**
 * Falling water, spray and foam. Works in either renderer: it only scrolls textures.
 * The sheet's v coordinate is the time a drop takes to fall that far (the square root of the distance), so the
 * streaks stretch and speed up on the way down, as real water does. Constant-speed streaks look like a conveyor belt.
 * @param top    lip of the fall (Vector3)   @param base  y of the pool   @param facing  angle from +z, in radians
 * @param light  colour of the light on the spray: about the sun colour in sun, the sky colour in shade
 */
export function createWaterfall({ top, base = 0, width = 5, spread = 1.35, reach = 1.6, facing = 0, light = 0xffffff, spray = 1, pool = 3.2, seed = 1 }) {
  const H = top.y - base, group = new THREE.Group(), fallTime = Math.sqrt((2 * H) / 9.8), layers = [], sheets = [];
  group.name = 'waterfall'; group.position.copy(top); group.rotation.y = facing;
  const streaks = (s, cover) => dataTexture(256, 512, (u, v) => {
    const strand = tile(u, v, 14, 2, 4, s), rope = tile(u, v, 5, 1, 3, s + 5), fine = tile(u, v, 48, 5, 2, s + 9);
    const d = saturate((strand * 0.5 + rope * 0.35 + fine * 0.15 - (1 - cover) * 0.62) * 3.4), tone = 0.62 + 0.38 * smoothstep(0.35, 0.65, strand * 0.6 + fine * 0.4);
    return [tone * 0.96, tone * 0.985, tone, d];
  }, true);
  const sheet = (map, push, wide, alpha, order) => {
    const nx = 28, ny = 60, pos = [], uv = [], col = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const down = j / ny, side = (i / nx) * 2 - 1, w = (width / 2) * wide * (1 + (spread - 1) * down ** 0.7);
      const edge = side * w * (1 + 0.1 * (noise3(down * 6, side > 0 ? 3 : 8, 0.5, seed) - 0.5) * 2 * Math.abs(side));
      pos.push(edge, -H * down, reach * Math.sqrt(down) + push + (1 - side * side) * width * 0.09);
      uv.push((edge / width) * 0.9, -Math.sqrt(down) * fallTime * 0.55);
      const frayed = smoothstep(1, 0.7, Math.abs(side) + 0.22 * noise3(side * 9, down * 9, 2, seed));
      col.push(1, 1, 1, alpha * frayed * smoothstep(0, 0.03, down));
      if (j < ny && i < nx) { const a = i + j * (nx + 1), d = a + nx + 1; idx.push(a, d, a + 1, a + 1, d, d + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.55,
      emissive: light, emissiveMap: map, emissiveIntensity: 0.18 }));   // white water scatters light, so shadows on it stay soft
    mesh.renderOrder = order; mesh.receiveShadow = true; group.add(mesh); sheets.push(mesh.material);
    return map;
  };
  layers.push([sheet(streaks(seed * 3 + 1, 0.72), 0, 1, 1, 3), 0.55], [sheet(streaks(seed * 3 + 2, 0.42), width * 0.06, 1.06, 0.85, 4), 0.62]);

  // Foam pushed outward across the pool, broken into arcs that thin with distance.
  const foamMap = dataTexture(512, 256, (u, v) => {
    const a = tile(u, v, 30, 9, 3, seed + 60), b = tile(u, v, 9, 4, 3, seed + 66);
    return [0.93, 0.965, 0.97, saturate((a * 0.6 + b * 0.4 - 0.45) * 7)];
  }, true);
  const R = width * pool, rings = 26, seg = 72, fp = [], fu = [], fc = [], fi = [];
  for (let r = 0; r <= rings; r++) for (let k = 0; k <= seg; k++) {
    const t = r / rings, a = (k / seg) * TAU, d = 0.12 * width + t * R;
    fp.push(Math.cos(a) * d * 1.15, 0, Math.sin(a) * d); fu.push(k / seg, -Math.sqrt(t) * 2.2); fc.push(1, 1, 1, Math.pow(1 - t, 1.15));
    if (r < rings && k < seg) { const i = k + r * (seg + 1), j = i + seg + 1; fi.push(i, i + 1, j, i + 1, j + 1, j); }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 4));
  fg.setIndex(fi); fg.computeVertexNormals();
  const foam = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: foamMap, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.9 }));
  foam.position.set(0, -H + 0.04, reach); foam.renderOrder = 2; foam.receiveShadow = true; group.add(foam);
  layers.push([foamMap, 0.2]);

  // Spray: a few large soft puffs that swell, drift and fade. Many small ones look like cotton.
  const puffMap = dataTexture(128, 128, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    return [1, 1, 1, smoothstep(1, 0.05, d) * (0.45 + 0.55 * tile(u, v, 5, 5, 3, seed + 80))];
  });
  const rng = new Rng(seed + 400);
  const puffs = Array.from({ length: Math.round(24 * spray) }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap, color: light, transparent: true, depthWrite: false, opacity: 0, rotation: rng.range(0, TAU) }));
    s.renderOrder = 5; group.add(s);
    return { s, x: rng.range(-0.55, 0.55) * width * spread, z: rng.range(0, 1.1), life: rng.range(3.5, 6), at: rng.next(), size: rng.range(0.7, 1.25), turn: rng.range(-0.12, 0.12) };
  });
  const update = (time) => {
    for (const [map, speed] of layers) map.offset.y = (time * speed) % 1;
    for (const f of puffs) {
      const t = (time / f.life + f.at) % 1, size = width * f.size * (0.55 + t * 1.1);
      f.s.position.set(f.x * (1 + t * 0.5), -H + size * 0.22 + t * H * 0.13, reach + f.z * width * (0.2 + t * 0.5));
      f.s.scale.setScalar(size); f.s.material.opacity = 0.17 * Math.sin(Math.PI * t) ** 1.2; f.s.material.rotation += f.turn * 0.01;
    }
  };
  /** Spray has no light of its own: give it the colour that reaches the foot of the fall (call it as the hour changes). */
  const setLight = (color) => { for (const f of puffs) f.s.material.color.set(color); for (const m of sheets) m.emissive.set(color); };
  update(0);
  return { group, update, setLight };
}
