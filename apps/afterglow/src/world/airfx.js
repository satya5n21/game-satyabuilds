// What the air looks like: thin streaks racing along every wind stream (so the player can see and follow
// them) and warm motes rising in thermals. Additive, faded by distance and at the tube's ends.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  Points, ShaderMaterial,
} from 'three';
import { mulberry32 } from '../core/rng.js';

const vertexShader = /* glsl */ `
attribute float aAlpha;
attribute float aSize;
uniform float uScale;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = -mv.z;
  vAlpha = aAlpha * exp(-dist * 0.00055) * smoothstep(2.0, 12.0, dist);
  gl_PointSize = clamp(aSize * uScale / max(dist, 1.0), 1.0, 7.0);
  gl_Position = projectionMatrix * mv;
}
`;
const fragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.0, d);
  a *= a;
  gl_FragColor = vec4(uColor * uIntensity * a * vAlpha, 1.0);
}
`;

// Streaks: one camera-facing ribbon per particle, from its tail to its head along the stream.
const streakVertex = /* glsl */ `
attribute vec3 aHead;
attribute vec3 aTail;
attribute float aAlpha;
uniform float uWidth;
varying float vAlpha;
varying vec2 vUv;
void main() {
  vec3 h = (viewMatrix * vec4(aHead, 1.0)).xyz;
  vec3 t = (viewMatrix * vec4(aTail, 1.0)).xyz;
  vec3 p = mix(t, h, position.x);
  vec3 side = normalize(cross(h - t + vec3(1e-4), p));
  float dist = -p.z;
  // Never thinner than about a pixel, so far streaks thin out by fading, not by aliasing.
  float w = max(uWidth, dist * 0.0018);
  p += side * position.y * w;
  vAlpha = aAlpha * exp(-dist * 0.0005) * smoothstep(3.0, 14.0, dist) * sqrt(uWidth / w);
  vUv = position.xy;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;
const streakFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying float vAlpha;
varying vec2 vUv;
void main() {
  float along = vUv.x * vUv.x * smoothstep(1.0, 0.85, vUv.x);  // bright head, long fading tail
  float across = 1.0 - vUv.y * vUv.y;
  gl_FragColor = vec4(uColor * uIntensity * along * across * vAlpha, 1.0);
}
`;

function makeStreaks(count, color) {
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aHead', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aTail', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(count), 1));
  geo.instanceCount = count;
  const mat = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uIntensity: { value: 1.2 }, uWidth: { value: 0.16 } },
    vertexShader: streakVertex, fragmentShader: streakFragment,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  return mesh;
}

function makePoints(count, color) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aAlpha', new BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute('aSize', new BufferAttribute(new Float32Array(count), 1));
  const mat = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uIntensity: { value: 1.4 }, uScale: { value: 600 } },
    vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 15;
  return pts;
}

export class AirFX {
  constructor(air) {
    this.air = air;
    const rand = mulberry32(5);
    this.streamParts = [];
    for (const s of air.streams) {
      const n = Math.round(s.length / 7);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * s.radius * 0.55;
        this.streamParts.push({ s, phase: rand(), ox: Math.cos(a) * r, oy: Math.sin(a) * r * 0.6, speed: 0.8 + rand() * 0.4, len: 5 + rand() * 9 });
      }
    }
    this.thermalParts = [];
    for (const t of air.thermals) {
      for (let i = 0; i < 160; i++) {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * t.radius * 0.8;
        this.thermalParts.push({ t, phase: rand(), ox: Math.cos(a) * r, oz: Math.sin(a) * r, speed: 0.7 + rand() * 0.6, size: 0.5 + rand() * 0.9, swirl: rand() * 6 });
      }
    }
    this.streams = makeStreaks(this.streamParts.length, 0xffe6c0);
    this.thermals = makePoints(this.thermalParts.length, 0xffc890);
    this.thermals.material.uniforms.uIntensity.value = 1.0;
    this.group = [this.streams, this.thermals];
  }

  setScale(px) {
    this.thermals.material.uniforms.uScale.value = px;
  }

  /** brightness: dimmer in full daylight, brighter at dusk so the paths stay readable. */
  update(time, brightness = 1, thermalBrightness = brightness) {
    this.streams.material.uniforms.uIntensity.value = 1.2 * brightness;
    this.thermals.material.uniforms.uIntensity.value = 0.8 * thermalBrightness;
    const geo = this.streams.geometry;
    const H = geo.attributes.aHead.array, T = geo.attributes.aTail.array, A = geo.attributes.aAlpha.array;
    for (let i = 0; i < this.streamParts.length; i++) {
      const q = this.streamParts[i];
      const s = q.s;
      const t = (((q.phase + (time * s.speed * q.speed) / s.length) % 1) + 1) % 1;
      const f = t * (s.pts.length - 1);
      const i0 = Math.floor(f), i1 = Math.min(i0 + 1, s.pts.length - 1), fr = f - i0;
      const a = s.pts[i0], b = s.pts[i1], tan = s.tans[i0];
      // Offset across the tube in a frame built from the tangent.
      const sx = -tan.z, sz = tan.x;
      const len = Math.hypot(sx, sz) || 1;
      const x = a.x + (b.x - a.x) * fr + (sx / len) * q.ox;
      const y = a.y + (b.y - a.y) * fr + q.oy;
      const z = a.z + (b.z - a.z) * fr + (sz / len) * q.ox;
      H[i * 3] = x; H[i * 3 + 1] = y; H[i * 3 + 2] = z;
      T[i * 3] = x - tan.x * q.len; T[i * 3 + 1] = y - tan.y * q.len; T[i * 3 + 2] = z - tan.z * q.len;
      A[i] = Math.min(1, t / 0.06, (1 - t) / 0.06) * 0.9;
    }
    geo.attributes.aHead.needsUpdate = true;
    geo.attributes.aTail.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;

    const TP = this.thermals.geometry.attributes.position.array;
    const TA = this.thermals.geometry.attributes.aAlpha.array;
    const TS = this.thermals.geometry.attributes.aSize.array;
    for (let i = 0; i < this.thermalParts.length; i++) {
      const q = this.thermalParts[i];
      const t = q.t;
      const h = (q.phase + time * 0.012 * q.speed * t.strength) % 1;
      const y = t.base + h * (t.top - t.base);
      const ang = q.swirl + time * 0.15;
      const cx = t.x + (y - t.base) * 0.08, cz = t.z;
      TP[i * 3] = cx + q.ox * Math.cos(ang) - q.oz * Math.sin(ang);
      TP[i * 3 + 1] = y;
      TP[i * 3 + 2] = cz + q.ox * Math.sin(ang) + q.oz * Math.cos(ang);
      TA[i] = Math.sin(Math.PI * h) * 0.55;
      TS[i] = q.size;
    }
    this.thermals.geometry.attributes.position.needsUpdate = true;
    this.thermals.geometry.attributes.aAlpha.needsUpdate = true;
    this.thermals.geometry.attributes.aSize.needsUpdate = true;
  }
}
