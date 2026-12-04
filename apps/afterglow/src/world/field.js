// The Thousand Isles: hundreds of small floating islands below the reveal deck and around the beacon,
// instanced from a handful of generated shapes. Some carry an old lantern, so at night the field is
// pricked with warm points of light.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedMesh, Object3D, Points, ShaderMaterial, Vector3, Vector4 } from 'three';
import { mulberry32, range } from '../core/rng.js';
import { islandGeometry, islandMaterial } from './islands.js';

const VARIANTS = [
  { radius: 20, seed: 501, kind: 'plateau' },
  { radius: 16, seed: 502, kind: 'pillar' },
  { radius: 16, seed: 503, kind: 'pillar' },
  { radius: 12, seed: 504, kind: 'rock', grass: 0.5 },
  { radius: 18, seed: 505, kind: 'plateau', palette: 'pale' },
];

const lanternVertex = /* glsl */ `
attribute float aPhase;
uniform float uTime;
uniform float uScale;
uniform float uLevel;
uniform vec4 uRing;      // finale ring: centre x, z, radius, width (radius < 0: no ring)
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z;
  // Behind the passing ring a lantern is lit; right at the front it flares.
  float lit = 0.0, flare = 0.0;
  if (uRing.z >= 0.0) {
    float x = length(position.xz - uRing.xy) - uRing.z;
    lit = 1.0 - smoothstep(-uRing.w, 0.0, x);
    flare = exp(-x * x / (uRing.w * uRing.w)) * 2.5;
  }
  float level = max(uLevel, lit * 1.6) + flare;
  vA = (0.75 + 0.25 * sin(uTime * 1.7 + aPhase * 6.28)) * smoothstep(8.0, 40.0, d) * level;
  gl_PointSize = clamp(uScale * 3.0 / max(d, 1.0), 2.0, 14.0) * (1.0 + flare * 0.6 + lit * 0.5);
  gl_Position = projectionMatrix * mv;
}
`;
const lanternFragment = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor * (a * a * 1.6 + smoothstep(0.12, 0.0, d) * 3.0) * vA, 1.0);
}
`;

export class ThousandIsles {
  constructor(atmo, region, { avoid = [], forest = null, seed = 7, scale = 1 } = {}) {
    const rand = mulberry32(seed);
    const shapes = VARIANTS.map((v) => islandGeometry(v));
    const count = Math.round(region.count * scale);
    const placed = [];
    let tries = 0;
    while (placed.length < count && tries++ < count * 30) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const x = region.x + Math.cos(a) * r * region.ax;
      const z = region.z + Math.sin(a) * r * region.az;
      const size = 8 + 58 * Math.pow(rand(), 2.3);
      const y = range(rand, region.yMin, region.yMax) - size * 0.4;
      if (avoid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + size && (o.y == null || Math.abs(o.y - y) < (o.h ?? 200)))) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < (p.size + size) * 1.1 && Math.abs(p.y - y) < (p.size + size) * 1.6)) continue;
      placed.push({ x, y, z, size, variant: Math.floor(rand() * shapes.length), rot: rand() * 6.28 });
    }
    this.colliders = placed.map((p) => ({ x: p.x, z: p.z, y: p.y, r: p.size, depth: p.size * 1.5 }));

    const material = islandMaterial(atmo);
    const o = new Object3D();
    this.meshes = shapes.map((shape, vi) => {
      const list = placed.filter((p) => p.variant === vi);
      const m = new InstancedMesh(shape.geometry, material, Math.max(1, list.length));
      m.count = list.length;
      list.forEach((p, i) => {
        const k = p.size / VARIANTS[vi].radius;
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(0, p.rot, 0);
        o.scale.set(k, k * range(rand, 0.85, 1.15), k);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        // Pines on the bigger isles.
        if (forest && p.size > 11 && (VARIANTS[vi].grass ?? 1) > 0.8) {
          const n = Math.round(p.size / 5 + rand() * 3);
          for (let t = 0; t < n; t++) {
            const aa = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 0.75 * VARIANTS[vi].radius;
            const lx = Math.cos(aa) * rr, lz = Math.sin(aa) * rr;
            const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
            const wx = (lx * cos + lz * sin) * k, wz = (-lx * sin + lz * cos) * k;
            forest.pines.push({
              p: new Vector3(p.x + wx, p.y + shape.topY(lx, lz) * k, p.z + wz),
              h: range(rand, 5, 11) * Math.min(1, p.size / 20), w: range(rand, 0.8, 1.2), rot: rand() * 6.28, lean: (rand() - 0.5) * 0.08,
            });
          }
        }
      });
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      return m;
    });

    // Lanterns on about a third of the isles, standing on the top near the rim.
    const lit = placed.filter(() => rand() < 0.34);
    const pos = new Float32Array(lit.length * 3), phase = new Float32Array(lit.length);
    lit.forEach((p, i) => {
      const shape = shapes[p.variant];
      const k = p.size / VARIANTS[p.variant].radius;
      const aa = rand() * Math.PI * 2, rr = 0.55 * VARIANTS[p.variant].radius;
      const lx = Math.cos(aa) * rr, lz = Math.sin(aa) * rr;
      const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
      pos.set([p.x + (lx * cos + lz * sin) * k, p.y + shape.topY(lx, lz) * k + 2.2, p.z + (-lx * sin + lz * cos) * k], i * 3);
      phase[i] = rand();
    });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new BufferAttribute(phase, 1));
    this.lanterns = new Points(geo, new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uColor: { value: new Color(1.0, 0.62, 0.28) }, uLevel: { value: 0 }, uRing: { value: new Vector4(0, 0, -1, 1) } },
      vertexShader: lanternVertex, fragmentShader: lanternFragment,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }));
    this.lanterns.frustumCulled = false;
    this.lanterns.renderOrder = 16;
    this.group = [...this.meshes, this.lanterns];
  }

  setScale(px) { this.lanterns.material.uniforms.uScale.value = px; }

  /** level: 0 by day, rising after sunset. ring: the finale's ring of light {x, z, r, w}, or null. */
  update(time, level, ring = null) {
    const u = this.lanterns.material.uniforms;
    u.uTime.value = time;
    u.uLevel.value = level;
    if (ring) u.uRing.value.set(ring.x, ring.z, ring.r, ring.w);
    else u.uRing.value.z = -1;
  }
}
