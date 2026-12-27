// Lightning. Zones sit across the storm's flight paths; each one idles, then warns for about two
// seconds (the storm ceiling above it glows from inside and flickers), then strikes: a branching bolt
// from the ceiling to the sea or an island, a flash over the whole sky, and a soft lilac bloom in the
// cloud around the bolt's root (OBSERVATIONS 9). Being inside a zone when it strikes jolts the glider
// and drains some motor charge, but never ends the flight. Far, harmless strikes keep the storm alive.
import {
  AdditiveBlending, BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial,
  Vector3,
} from 'three';
import { mulberry32, range } from '../core/rng.js';

const MAX_SEGMENTS = 900;
const CEILING = 880;

const boltVertex = /* glsl */ `
attribute vec3 aA;
attribute vec3 aB;
attribute float aW;
uniform float uScale;
varying vec2 vUv;
varying float vW;
void main() {
  vec3 a = (viewMatrix * vec4(aA, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(aB, 1.0)).xyz;
  vec3 p = mix(a, b, position.x);
  vec3 side = normalize(cross(b - a + vec3(1e-4), p));
  float dist = -p.z;
  // Real width near, never thinner than ~1.5 px far away so the bolt holds together.
  float w = max(aW * uScale, dist * 0.0016 * (0.4 + aW));
  p += side * position.y * w * 3.0;   // the quad is wider than the core: the outer part is the glow
  vUv = position.xy;
  vW = aW * uScale / w;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;
const boltFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying vec2 vUv;
varying float vW;
void main() {
  float y = abs(vUv.y);
  float core = smoothstep(0.34, 0.0, y);
  float glow = exp(-y * 4.0) * 0.35;
  vec3 c = uColor * (core * 3.0 + glow) * uIntensity * clamp(vW * 2.0 + 0.3, 0.3, 1.0);
  gl_FragColor = vec4(c, 1.0);
}
`;

// Midpoint displacement: a jagged channel from a to b.
function channel(a, b, rough, depth, rand, out) {
  if (depth === 0) { out.push([a, b]); return; }
  const mid = a.clone().lerp(b, 0.5 + (rand() - 0.5) * 0.1);
  const len = a.distanceTo(b);
  mid.x += (rand() - 0.5) * len * rough;
  mid.z += (rand() - 0.5) * len * rough;
  mid.y += (rand() - 0.5) * len * rough * 0.3;
  channel(a, mid, rough, depth - 1, rand, out);
  channel(mid, b, rough, depth - 1, rand, out);
}

export class Lightning {
  constructor({ zones = [], station = null, glowSprite }) {
    this.rand = mulberry32(99);
    this.zones = zones.map((z, i) => ({ ...z, state: 'idle', timer: 3 + i * 2.3, flicker: 0 }));
    this.station = station;
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.aA = new InstancedBufferAttribute(new Float32Array(MAX_SEGMENTS * 3), 3);
    this.aB = new InstancedBufferAttribute(new Float32Array(MAX_SEGMENTS * 3), 3);
    this.aW = new InstancedBufferAttribute(new Float32Array(MAX_SEGMENTS), 1);
    geo.setAttribute('aA', this.aA);
    geo.setAttribute('aB', this.aB);
    geo.setAttribute('aW', this.aW);
    geo.instanceCount = 0;
    this.geometry = geo;
    this.material = new ShaderMaterial({
      uniforms: { uColor: { value: new Color(0.86, 0.8, 1.0) }, uIntensity: { value: 0 }, uScale: { value: 1 } },
      vertexShader: boltVertex, fragmentShader: boltFragment,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;   // before the clouds, so cloud puffs in front hide the bolt's root
    this.mesh.visible = false;
    // Glow in the ceiling: one per zone for the warning, one for the strike.
    this.warnGlows = this.zones.map((z) => {
      const s = glowSprite(0xb59cff, z.radius * 3.4, 0);
      s.position.set(z.x, CEILING - 60, z.z);
      return s;
    });
    this.strikeGlow = glowSprite(0xc8b4ff, 700, 0);
    this.group = [this.mesh, ...this.warnGlows, this.strikeGlow];
    this.bolt = { life: 0, total: 0, flick: 0, at: new Vector3() };
    this.ambientTimer = 4;
    this.listeners = [];
    this._v = new Vector3();
  }

  onStrike(fn) { this.listeners.push(fn); }

  /** Builds a new bolt from the ceiling at (x, z) down to `to`. */
  strike(top, to, power = 1) {
    const rand = this.rand;
    const segs = [];
    channel(top, to, 0.28, 7, rand, segs);
    const widths = segs.map(() => 1);
    // Branches fork off the upper two thirds, downward and sideways.
    const nb = 3 + Math.floor(rand() * 4);
    for (let b = 0; b < nb; b++) {
      const k = Math.floor(rand() * segs.length * 0.66);
      const from = segs[k][0];
      const len = top.distanceTo(to) * range(rand, 0.12, 0.3);
      const dir = new Vector3(rand() - 0.5, -range(rand, 0.5, 1.1), rand() - 0.5).normalize();
      const end = from.clone().addScaledVector(dir, len);
      const before = segs.length;
      channel(from, end, 0.35, 5, rand, segs);
      for (let i = before; i < segs.length; i++) widths.push(0.35 * (1 - (i - before) / (segs.length - before)) + 0.1);
    }
    const n = Math.min(segs.length, MAX_SEGMENTS);
    for (let i = 0; i < n; i++) {
      this.aA.setXYZ(i, segs[i][0].x, segs[i][0].y, segs[i][0].z);
      this.aB.setXYZ(i, segs[i][1].x, segs[i][1].y, segs[i][1].z);
      this.aW.setX(i, widths[i] * 0.9);
    }
    this.aA.needsUpdate = this.aB.needsUpdate = this.aW.needsUpdate = true;
    this.geometry.instanceCount = n;
    this.bolt.life = 0;
    this.bolt.total = range(rand, 0.32, 0.5);
    this.bolt.power = power;
    this.bolt.at.copy(top);
    this.strikeGlow.position.copy(top).y -= 40;
    this.mesh.visible = true;
  }

  /** Where a bolt from (x, z) ends: the lightning rod if it is close, else down into the sea. */
  target(x, z, island) {
    if (this.station && Math.hypot(this.station.x - x, this.station.z - z) < 180 && this.rand() < 0.6) return this.station.clone();
    const y = island ? island(x, z) : null;
    return new Vector3(x + range(this.rand, -20, 20), y ?? 40, z + range(this.rand, -20, 20));
  }

  /**
   * weight: storm weight 0..1; pos: the glider; island(x, z): island top height or null.
   * Returns { flash, jolt } for this frame.
   */
  update(dt, weight, pos, stormCentre, island) {
    let flash = 0, jolt = 0;
    const active = weight > 0.35;
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const glow = this.warnGlows[i];
      z.timer -= dt;
      if (z.state === 'idle') {
        glow.material.opacity = Math.max(0, glow.material.opacity - dt * 2);
        if (z.timer <= 0 && active) { z.state = 'warn'; z.timer = 2.1; }
        else if (z.timer <= 0) z.timer = 2;
      } else if (z.state === 'warn') {
        // The ceiling above the zone brightens, with quick flickers toward the end.
        const k = 1 - z.timer / 2.1;
        const flick = k > 0.55 && Math.sin(z.timer * 47) > 0.6 ? 0.5 : 0;
        glow.material.opacity = (0.12 + k * 0.5 + flick) * weight;
        if (z.timer <= 0) {
          z.state = 'idle';
          z.timer = range(this.rand, 4.5, 9);
          const top = new Vector3(z.x + range(this.rand, -30, 30), CEILING, z.z + range(this.rand, -30, 30));
          this.strike(top, this.target(z.x, z.z, island), 1);
          const d = Math.hypot(pos.x - z.x, pos.z - z.z);
          if (d < z.radius) jolt = 1 - (d / z.radius) * 0.5;
          this.emit(top, pos, true, d < z.radius);
          glow.material.opacity = 0;
        }
      }
    }
    // Far strikes for atmosphere.
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = range(this.rand, 3.5, 9) / Math.max(weight, 0.3);
      if (weight > 0.2) {
        const a = this.rand() * Math.PI * 2, r = range(this.rand, 250, 900);
        const x = stormCentre.x + Math.cos(a) * r, z = stormCentre.z + Math.sin(a) * r;
        if (Math.hypot(pos.x - x, pos.z - z) > 260) {
          const top = new Vector3(x, CEILING + range(this.rand, -60, 60), z);
          this.strike(top, this.target(x, z, island), 0.7);
          this.emit(top, pos, false, false);
        }
      }
    }
    // The current bolt: a bright first stroke, a dimmer return stroke or two, then gone.
    const b = this.bolt;
    if (this.mesh.visible) {
      b.life += dt;
      const t = b.life / b.total;
      const strokes = (t < 0.25 ? 1 : t < 0.4 ? 0.25 : t < 0.6 ? 0.8 : 0.3 * (1 - t));
      const k = Math.max(0, strokes) * b.power;
      this.material.uniforms.uIntensity.value = k * 2.2;
      this.strikeGlow.material.opacity = Math.min(1, k * 0.9);
      const d = this._v.copy(b.at).sub(pos).length();
      flash = k * Math.min(1, Math.max(0.12, 1.25 - d / 1400));
      if (b.life >= b.total) {
        this.mesh.visible = false;
        this.strikeGlow.material.opacity = 0;
      }
    }
    return { flash, jolt };
  }

  emit(top, pos, zone, hit) {
    const distance = Math.hypot(top.x - pos.x, top.z - pos.z, (top.y - pos.y) * 0.5);
    for (const fn of this.listeners) fn({ distance, zone, hit, position: top });
  }
}
