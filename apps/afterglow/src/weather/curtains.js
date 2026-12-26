// Rain shafts over the downdrafts: tall open cylinders of falling streaks, dark slate against the
// storm's lighter air (OBSERVATIONS 10), so the player can see the sinking air and steer around it.
// Densest through the middle of the column and soft at the sides, heaviest near the sea, ragged at the top.
import { Color, CylinderGeometry, DoubleSide, Mesh, ShaderMaterial, Vector2 } from 'three';
import { NOISE_GLSL } from '../core/glsl.js';

const vertexShader = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const fragmentShader = /* glsl */ `
${NOISE_GLSL}
uniform vec3 uColor;
uniform float uStrength;
uniform float uTime;
uniform float uFlash;
uniform float uTop;
uniform vec2 uCentre;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  // Real shafts thin out toward their sides: a soft density profile, so no hard silhouette.
  float facing = abs(dot(normalize(vNormalW), v));
  float edge = pow(facing, 2.2);
  // Pattern coordinates across the shaft as the camera sees it (no seam around the cylinder), with the
  // streaks slanted by the wind and fine enough to blend into a grain at a distance.
  vec2 toCam = normalize(cameraPosition.xz - uCentre + vec2(1e-3));
  float across = dot(vWorld.xz - uCentre, vec2(-toCam.y, toCam.x));
  float slant = across + vWorld.y * 0.22;
  float fall = vWorld.y * 0.02 + uTime * 1.6;
  float streaks = vnoise(vec2(slant * 0.35, fall)) * 0.5 + vnoise(vec2(slant * 0.9, fall * 2.1)) * 0.5;
  // Denser and lighter patches drifting down the column, round rather than in columns.
  float clumps = vnoise(vec2(across * 0.025, vWorld.y * 0.009 + uTime * 0.06));
  // Heaviest near the bottom, ragged where it rises into the cloud base.
  float top = uTop - 360.0 + clumps * 200.0;
  float h = smoothstep(0.0, 140.0, vWorld.y) * (1.0 - smoothstep(top - 200.0, top, vWorld.y)) * (1.0 - vWorld.y / uTop * 0.4);
  float camNear = smoothstep(4.0, 40.0, length(cameraPosition - vWorld));
  float a = uStrength * edge * h * camNear * (0.6 + 0.3 * streaks) * (0.35 + 0.9 * clumps);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor + vec3(0.6, 0.58, 0.75) * uFlash * 0.4, clamp(a, 0.0, 0.45));
}
`;

export class Curtains {
  constructor(downdrafts, { top = 860 } = {}) {
    this.meshes = downdrafts.map((d) => {
      const geo = new CylinderGeometry(d.radius * 0.85, d.radius * 1.05, top, 40, 1, true);
      geo.translate(0, top / 2, 0);
      const m = new Mesh(geo, new ShaderMaterial({
        uniforms: {
          uColor: { value: new Color() }, uStrength: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
          uTop: { value: top }, uCentre: { value: new Vector2(d.x, d.z) },
        },
        vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide,
      }));
      m.position.set(d.x, 0, d.z);
      m.renderOrder = 11;
      m.frustumCulled = false;
      m.visible = false;
      return m;
    });
    this.group = this.meshes;
  }

  update(time, weight, color, flash) {
    for (const m of this.meshes) {
      const u = m.material.uniforms;
      u.uTime.value = time;
      u.uStrength.value = weight * 0.7;
      u.uColor.value.copy(color);
      u.uFlash.value = flash;
      m.visible = weight > 0.02;
    }
  }
}
