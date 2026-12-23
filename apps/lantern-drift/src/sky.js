// A star-filled night dome with a low moon. The same colour function is reused by the water shader
// so the moon and stars appear reflected in the river.
import { Mesh, ShaderMaterial, SphereGeometry, BackSide } from 'three';

export const SKY_GLSL = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 skyColor(vec3 d, float t, vec3 moonDir) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 horizon = vec3(0.030, 0.050, 0.090);
  vec3 mid = vec3(0.008, 0.016, 0.040);
  vec3 zen = vec3(0.002, 0.005, 0.016);
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.3, h));
  c = mix(c, zen, smoothstep(0.25, 0.95, h));
  float m = max(dot(d, moonDir), 0.0);
  c += vec3(0.45, 0.55, 0.8) * pow(m, 8.0) * 0.10;
  c += vec3(0.7, 0.8, 1.0) * pow(m, 64.0) * 0.25;
  c += vec3(1.6, 1.7, 1.9) * smoothstep(0.9988, 0.9993, m);
  vec3 q = d * 90.0;
  float r = hash13(floor(q));
  float star = step(0.9965, r) * smoothstep(0.55, 0.0, length(fract(q) - 0.5));
  star *= 0.5 + 0.5 * sin(t * 1.5 + r * 200.0);
  c += vec3(0.8, 0.85, 1.0) * star * smoothstep(0.05, 0.4, h) * 1.2;
  return c;
}
`;

export class Sky {
  constructor(field) {
    this.mesh = new Mesh(
      new SphereGeometry(900, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: field.uTime, uMoonDir: field.uMoonDir },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uMoonDir;
          varying vec3 vDir;
          ${SKY_GLSL}
          void main() { gl_FragColor = vec4(skyColor(normalize(vDir), uTime, uMoonDir), 1.0); }
        `,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  follow(camera) {
    this.mesh.position.copy(camera.position);
  }
}
