import { AdditiveBlending, BufferAttribute, DataTexture, DoubleSide, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RedFormat, type Scene, ShaderMaterial, Vector3, Vector4 } from 'three';
import { Rng } from '../core/rng.ts';
import type { LevelDef } from '../levels/types.ts';
import type { Shared } from './materials.ts';

const STEP = 0.5, AREA = 26, HEIGHT = 13;

/** Height of whatever the rain hits first, on a half-metre grid. */
function roofs(level: LevelDef): { map: DataTexture; rect: Vector4 } {
  const B = level.bounds, w = Math.ceil((B.maxX - B.minX) / STEP), h = Math.ceil((B.maxZ - B.minZ) / STEP), top = new Float32Array(w * h);
  for (const b of level.boxes) {
    if (!b.visible || b.y + b.hy < 0.05) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), ex = Math.abs(c) * b.hx + Math.abs(s) * b.hz, ez = Math.abs(s) * b.hx + Math.abs(c) * b.hz, y = b.y + b.hy;
    const x0 = Math.max(0, Math.floor((b.x - ex - B.minX) / STEP)), x1 = Math.min(w - 1, Math.floor((b.x + ex - B.minX) / STEP)), z0 = Math.max(0, Math.floor((b.z - ez - B.minZ) / STEP)), z1 = Math.min(h - 1, Math.floor((b.z + ez - B.minZ) / STEP));
    for (let k = z0; k <= z1; k++) for (let i = x0; i <= x1; i++) {
      const dx = B.minX + (i + 0.5) * STEP - b.x, dz = B.minZ + (k + 0.5) * STEP - b.z;
      if (Math.abs(c * dx - s * dz) <= b.hx + STEP * 0.3 && Math.abs(s * dx + c * dz) <= b.hz + STEP * 0.3 && y > top[k * w + i]) top[k * w + i] = y;
    }
  }
  const map = new DataTexture(top, w, h, RedFormat, FloatType); map.minFilter = map.magFilter = NearestFilter; map.needsUpdate = true;
  return { map, rect: new Vector4(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ) };
}

/** Falling streaks and splashes around the camera. Roofs keep it out, because every drop knows where it lands. */
export class Rain {
  private parts: Mesh[] = []; private u: { uTime: { value: number }; uEye: { value: Vector3 }; uLight: { value: number } };
  private readonly full = [5200, 900]; private geos: InstancedBufferGeometry[] = [];

  constructor(scene: Scene, level: LevelDef, shared: Shared) {
    const { map, rect } = roofs(level), r = new Rng(9);
    this.u = { uTime: { value: 0 }, uEye: { value: new Vector3() }, uLight: { value: 1 } };
    const uniforms = { ...this.u, uRoof: { value: map }, uRect: { value: rect }, uFogTint: shared.uFogTint };
    const common = /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uEye; uniform sampler2D uRoof; uniform vec4 uRect; varying vec2 vQ; varying float vA;
      float roofAt(vec2 p) { return texture2D(uRoof, (p - uRect.xy) / uRect.zw).r; }
      vec2 around(vec2 p) { return uEye.xz + mod(p - uEye.xz, ${AREA.toFixed(1)}) - ${(AREA / 2).toFixed(1)}; }`;
    const make = (n: number, vertexShader: string, fragmentShader: string): void => {
      const g = new InstancedBufferGeometry(), seed = new Float32Array(n * 4); for (let i = 0; i < seed.length; i++) seed[i] = r.next();
      g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = 0;
      const m = new Mesh(g, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, vertexShader: common + vertexShader, fragmentShader })); m.frustumCulled = false; m.renderOrder = 7;
      this.geos.push(g); this.parts.push(m); scene.add(m);
    };
    make(this.full[0], /* glsl */ `void main() {
        vQ = position.xy; vec2 at = around(aSeed.xz * ${AREA.toFixed(1)} + vec2(uTime * 1.1, uTime * 0.5));
        float y = uEye.y - 4.0 + mod(aSeed.y * ${HEIGHT.toFixed(1)} - uTime * (11.0 + aSeed.w * 3.0), ${HEIGHT.toFixed(1)});
        vec3 p = vec3(at.x, y, at.y), fall = normalize(vec3(0.09, -1.0, 0.04)); float d = distance(p, uEye);
        vA = step(roofAt(at), y) * smoothstep(0.6, 2.0, d) * (1.0 - smoothstep(9.0, 13.0, d)) * step(-0.1, y);
        vec3 side = normalize(cross(fall, p - cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * vec4(p - fall * position.y * (0.34 + aSeed.w * 0.2) + side * position.x * 0.0035 * (1.0 + d * 0.1), 1.0); if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`, 'varying vec2 vQ; varying float vA; uniform vec3 uFogTint; uniform float uLight; void main() { gl_FragColor = vec4((uFogTint * 1.5 + 0.02) * vA * (1.0 - abs(vQ.x)) * sin(vQ.y * 3.1416) * 0.55 * uLight, 1.0); }');
    make(this.full[1], /* glsl */ `void main() {
        vQ = vec2(position.x, position.y * 2.0 - 1.0); float t = uTime * 2.6 + aSeed.y * 40.0, turn = floor(t), age = fract(t);
        vec2 at = around((aSeed.xz + fract(vec2(turn * 0.618, turn * 0.414))) * ${AREA.toFixed(1)}); float y = max(roofAt(at), 0.0) + 0.02; vec3 p = vec3(at.x, y, at.y); float d = distance(p, uEye);
        vA = (1.0 - age) * (1.0 - smoothstep(7.0, 12.0, d)) * step(abs(y - uEye.y), 5.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + vec3(vQ.x, 0.0, vQ.y) * (0.015 + age * 0.055), 1.0); if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`, 'varying vec2 vQ; varying float vA; uniform vec3 uFogTint; uniform float uLight; void main() { float r = length(vQ); gl_FragColor = vec4((uFogTint * 1.5 + 0.02) * vA * smoothstep(0.55, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r)) * uLight, 1.0); }');
  }

  set(amount: number): void { this.geos.forEach((g, i) => { g.instanceCount = Math.round(this.full[i] * amount); this.parts[i].visible = amount > 0; }); }
  /** Compiles during loading even when it is dry. */
  showAll(on: boolean, amount: number): void { if (on) this.set(0.01); else this.set(amount); }
  update(eye: Vector3, time: number, deep: number): void { this.u.uTime.value = time % 1000; this.u.uEye.value.copy(eye); this.u.uLight.value = 1 - deep; }
}
