// The moment it is all for. The fragments settle into their sockets, the sockets catch, the beacon burns
// up to full, a shaft of light goes up from the lantern, and a ring of light runs out across the
// Thousand Isles lighting every lantern it passes. The night deepens and the aurora comes out.
import { AdditiveBlending, Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { smoothstep } from '../core/rng.js';
import { FIELD } from '../world/layout.js';
import { Fragment, lightPillar } from './props.js';

const ringVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const ringFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uCentre;
uniform float uR;
uniform float uW;
uniform float uOpacity;
varying vec3 vWorld;
void main() {
  float d = length(vWorld.xz - uCentre);
  float x = (d - uR) / uW;
  float a = exp(-x * x) * uOpacity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

export const FINALE_LENGTH = 30;

export class Finale {
  constructor({ atmo, world, weather, glowSprite }) {
    this.atmo = atmo;
    this.world = world;
    this.weather = weather;
    this.glowSprite = glowSprite;
    this.light = world.sites.light.clone();
    const size = 15000;
    this.ring = new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color(1.0, 0.7, 0.36) }, uCentre: { value: [this.light.x, this.light.z] },
        uR: { value: 0 }, uW: { value: 40 }, uOpacity: { value: 0 },
      },
      vertexShader: ringVertex, fragmentShader: ringFragment,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    }));
    // Across the middle height of the Thousand Isles, so it sweeps through them.
    this.ring.position.set(this.light.x, (FIELD.yMin + FIELD.yMax) / 2 + 40, this.light.z);
    this.ring.renderOrder = 31;
    this.ring.frustumCulled = false;
    this.ring.visible = false;
    this.pillar = lightPillar(2400, 2.6, 0xffc070, 0);
    this.pillar.position.copy(this.light).add(new Vector3(0, 1200, 0));
    this.pillar.visible = false;
    this.group = [this.ring, this.pillar];
    this.gems = [];
    this._ring = { x: this.light.x, z: this.light.z, r: -1, w: 40 };
    this.t = -1;
  }

  get running() { return this.t >= 0 && this.t < FINALE_LENGTH; }

  /** Starts the sequence; scene is where the socket gems go. */
  start(scene) {
    this.t = 0;
    const sockets = this.world.beacon.sockets;
    this.gems = sockets.map((s) => {
      const p = s.getWorldPosition(new Vector3()).add(new Vector3(0, 0.55, 0));
      const f = new Fragment(this.atmo, this.glowSprite, p, { size: 0.32, pillar: 0 });
      f.group.scale.setScalar(0.01);
      scene.add(f.group);
      return f;
    });
    this.ring.visible = true;
    this.pillar.visible = true;
  }

  /** Jumps straight to the end state (continuing a finished game). */
  restore(scene) {
    this.start(scene);
    this.t = FINALE_LENGTH;
    this.apply(FINALE_LENGTH, 0, 0);
  }

  update(dt, time) {
    if (this.t < 0) return;
    if (this.t < FINALE_LENGTH) this.t += dt;
    this.apply(this.t, dt, time);
  }

  apply(t, dt, time) {
    const M = this.world.M;
    for (const [i, g] of this.gems.entries()) {
      g.update(dt, time);
      g.group.scale.setScalar(Math.max(0.01, smoothstep(0.2 + i * 0.35, 0.9 + i * 0.35, t)));
    }
    M.socket.color.copy(M.socket.userData.base).multiplyScalar(1 + 14 * smoothstep(0.3, 1.8, t));
    // The beacon burns up; the isles' lanterns light as the ring passes through them.
    const k = Math.min(1, Math.max(0, (t - 3.2) / 11));
    const R = 5200 * (1 - Math.pow(1 - k, 2.2));
    this._ring.r = t < 3.2 ? -1 : R;
    this._ring.w = 30 + R * 0.05;
    this.world.setFinale(smoothstep(1.2, 4.2, t), smoothstep(4.5, 10, t), t < 3.2 ? null : this._ring);
    const pillar = smoothstep(2.6, 3.3, t) * (1 - smoothstep(5, 12, t)) * 0.9 + smoothstep(5, 12, t) * 0.14;
    this.pillar.material.uniforms.uOpacity.value = pillar;
    const u = this.ring.material.uniforms;
    u.uR.value = R;
    u.uW.value = 30 + R * 0.05;
    u.uOpacity.value = smoothstep(3.2, 3.9, t) * (1 - smoothstep(10, 15, t)) * 1.3;
    this.ring.visible = u.uOpacity.value > 0.001;
    this.atmo.aurora = Math.max(this.atmo.aurora, smoothstep(5, 15, t));
    this.weather.skyTarget = Math.max(this.weather.skyTarget, 0.97 * smoothstep(2, 6, t));
  }
}
