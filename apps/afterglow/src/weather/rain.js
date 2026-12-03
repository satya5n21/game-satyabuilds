// Rain: thin streaks in a box that travels with the camera. Each drop is fixed in the world and wraps
// around the box, so flying forward you rush through the rain instead of dragging it along. A streak is
// drawn along the drop's velocity relative to the camera, so at speed the rain slants toward you.
// Drops under the shelter's overhang are faded out, so you can sit dry and watch it fall.
import { BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { mulberry32 } from '../core/rng.js';

const vertexShader = /* glsl */ `
attribute vec3 aSeed;
uniform vec3 uOrigin;
uniform float uBox;
uniform vec3 uFall;       // drop velocity in the world, m/s
uniform vec3 uRel;        // drop velocity relative to the camera, m/s
uniform float uTime;
uniform float uWidth;
uniform vec4 uShelter;    // xz centre, radius, top height
varying float vAlpha;
varying vec2 vUv;
void main() {
  // World-fixed drop, wrapped into a box around the camera.
  vec3 cell = aSeed * uBox + uFall * uTime;
  vec3 head = uOrigin + (fract((cell - uOrigin) / uBox) - 0.5) * uBox;
  float len = clamp(length(uRel) * 0.032, 0.35, 3.2);
  vec3 tail = head - normalize(uRel + vec3(0.0, -0.01, 0.0)) * len;
  vec3 h = (viewMatrix * vec4(head, 1.0)).xyz;
  vec3 t = (viewMatrix * vec4(tail, 1.0)).xyz;
  vec3 p = mix(t, h, position.x);
  vec3 side = normalize(cross(h - t + vec3(1e-4), p));
  float dist = -p.z;
  float w = max(uWidth, dist * 0.0011);
  p += side * position.y * w;
  float edge = 1.0 - smoothstep(0.32, 0.5, max(abs(head.x - uOrigin.x), max(abs(head.y - uOrigin.y), abs(head.z - uOrigin.z))) / uBox);
  float sheltered = (1.0 - smoothstep(uShelter.z * 0.8, uShelter.z, length(head.xz - uShelter.xy))) * step(head.y, uShelter.w);
  vAlpha = edge * smoothstep(1.2, 4.0, dist) * (1.0 - sheltered) * (uWidth / w);
  vUv = position.xy;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying float vAlpha;
varying vec2 vUv;
void main() {
  float along = smoothstep(0.0, 0.6, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
  float across = 1.0 - vUv.y * vUv.y;
  float a = along * across * vAlpha * uIntensity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

export class Rain {
  constructor({ count = 9000, box = 80 } = {}) {
    const rand = mulberry32(17);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 3));
    geo.instanceCount = 0;
    this.max = count;
    this.geometry = geo;
    this.uniforms = {
      uOrigin: { value: new Vector3() }, uBox: { value: box }, uFall: { value: new Vector3(0, -11, 0) },
      uRel: { value: new Vector3(0, -11, 0) }, uTime: { value: 0 }, uWidth: { value: 0.012 },
      uShelter: { value: new Vector4(0, 0, 0, -1e5) },
      uColor: { value: new Color() }, uIntensity: { value: 0 },
    };
    this.mesh = new Mesh(geo, new ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 18;
    this.mesh.visible = false;
    this.camVel = new Vector3();
    this.lastCam = null;
    this.time = 0;
  }

  setShelter(x, z, radius, top) { this.uniforms.uShelter.value.set(x, z, radius, top); }

  /** amount 0..1; wind: the air's velocity where the camera is; color: lit rain colour. */
  update(dt, camera, amount, wind, color) {
    this.time += dt;
    const u = this.uniforms;
    if (this.lastCam && dt > 0) {
      const v = camera.position.clone().sub(this.lastCam).divideScalar(Math.max(dt, 1e-3));
      if (v.lengthSq() < 200 * 200) this.camVel.lerp(v, 1 - Math.exp(-dt * 8));
    }
    this.lastCam = (this.lastCam ?? new Vector3()).copy(camera.position);
    u.uOrigin.value.copy(camera.position);
    u.uFall.value.set(wind.x * 0.8, -11 + Math.min(wind.y, 0) * 0.3, wind.z * 0.8);
    u.uRel.value.copy(u.uFall.value).sub(this.camVel);
    u.uTime.value = this.time;
    u.uIntensity.value = Math.min(1, amount * 1.3) * 0.55;
    u.uColor.value.copy(color);
    this.geometry.instanceCount = Math.round(this.max * Math.min(1, amount));
    this.mesh.visible = amount > 0.01;
  }
}
