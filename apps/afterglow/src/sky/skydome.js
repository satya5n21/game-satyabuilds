// The sky: a gradient keyed to the sun's bearing, a wide soft glare (no hard disc, obs 4), high cirrus and
// altocumulus that burn gold at sunset and keep glowing after it (the afterglow, hero refs), long low bars
// lit from below, a moon, stars of different brightness with a faint milky band (obs 8), and a soft
// aurora-like curtain the finale turns on.
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ATMO_FUNCS_GLSL, ATMO_UNIFORMS_GLSL } from './atmosphere.js';
import { NOISE_GLSL } from '../core/glsl.js';

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * vec4((viewMatrix * vec4(position, 0.0)).xyz, 1.0);
  gl_Position = clip.xyww;
}
`;

const fragmentShader = /* glsl */ `
${ATMO_UNIFORMS_GLSL}
${ATMO_FUNCS_GLSL}
${NOISE_GLSL}
varying vec3 vDir;

vec3 skyColor(vec3 rd) {
  float el = rd.y;
  float up = max(el, 0.0);
  vec2 fl = normalize(rd.xz + vec2(1e-5, 0.0));
  vec2 sf = normalize(uSunDir.xz + vec2(1e-5, 0.0));
  float side = pow(max(dot(fl, sf) * 0.5 + 0.5, 0.0), 3.2);
  vec3 horizon = mix(uHorizonAway, uHorizonSun, side);
  vec3 col = mix(horizon, uMid, smoothstep(0.0, 0.24, up));
  col = mix(col, uZenith, smoothstep(0.08, 0.78, up));

  float mu = max(dot(rd, uSunDir), 0.0);
  float glare = pow(mu, 5.0) * 0.2 + pow(mu, 28.0) * 0.42 + pow(mu, 240.0) * 1.1;
  col += uGlow * glare * uGlowStrength;
  col += uGlow * exp(-up * 13.0) * side * 0.22 * uGlowStrength;

  // High cloud layer: altocumulus and cirrus, projected on a far plane.
  vec2 proj = rd.xz / (up + 0.09);
  vec2 drift = vec2(uTime * 0.0016, uTime * 0.0007);
  vec2 p = proj * 0.42 + drift;
  float d0 = fbm5(p * vec2(1.0, 2.2));
  float d1 = fbm5(p * vec2(1.0, 2.2) + sf * 0.05);
  float cover = uCloudAmount;
  float body = smoothstep(0.7 - cover * 0.3, 0.9 - cover * 0.2, d0) * (1.0 - uStorm);
  float lit = clamp((d0 - d1) * 6.0 + 0.5, 0.0, 1.0);
  float thin = body * (1.0 - body) * 4.0;
  vec3 alto = mix(uCloudShade, uCloudLit * 1.12, lit);
  // Lit from below once the sun is low: the undersides keep burning after sunset.
  alto += uGlow * uGlowStrength * (pow(mu, 3.0) * 0.55 + pow(mu, 12.0) * 0.9) * (0.4 + thin);
  float fade = smoothstep(0.015, 0.22, up);
  col = mix(col, alto, body * fade * 0.9);

  vec2 q = proj * vec2(0.06, 0.2) + drift * 0.6 + vec2(0.37, 0.13);
  float streak = fbm3(q * 4.0) * 0.7 + vnoise(q * 15.0) * 0.3;
  float veil = smoothstep(0.62, 0.9, streak) * smoothstep(0.08, 0.4, up) * 0.3 * (1.0 - body) * (1.0 - uStorm);
  col = mix(col, uCloudLit * 1.05 + uGlow * pow(mu, 4.0) * 0.4 * uGlowStrength, veil);

  // Long low bars across the sun's bearing, gold toward the sun, dull away from it.
  float reach = up + 0.085;
  float along = dot(rd.xz, sf) / reach;
  float across = (rd.x * sf.y - rd.z * sf.x) / reach;
  float field = fbm3(vec2(across * 0.35, along * 1.6) + drift * 3.0) * 0.7
              + vnoise(vec2(across * 1.2, along * 5.0) + drift * 5.0) * 0.3;
  float barBody = smoothstep(0.56, 0.72, field);
  float band = smoothstep(0.025, 0.08, up) * smoothstep(0.32, 0.12, up);
  vec3 burning = uCloudLit * 1.1 + uGlow * (pow(mu, 3.0) * 0.45 + pow(mu, 16.0) * 0.8) * uGlowStrength;
  vec3 bar = mix(mix(col, uCloudShade, 0.45), burning, smoothstep(0.62, 0.78, field));
  col = mix(col, bar, barBody * band * 0.75);

  // Storm: a low, heavy ceiling of slate cloud with darker rolls, hiding the high layers (obs 10).
  if (uStorm > 0.001) {
    float roll = fbm5(proj * 0.9 + drift * 6.0);
    vec3 ceiling = mix(uCloudShade, mix(uCloudShade, uCloudLit, 0.55), smoothstep(0.35, 0.75, roll));
    col = mix(col, ceiling, uStorm * smoothstep(-0.01, 0.12, up));
  }

  // Meet the haze exactly at the horizon so there is never a seam.
  col = mix(atmoHaze(rd), col, smoothstep(0.0, 0.07, up));
  if (el < 0.0) col = atmoHaze(rd) * mix(1.0, 0.82, smoothstep(0.0, 0.3, -el));

  // Sun: a white-hot core melting into a wide halo.
  float ang = length(rd - uSunDir);
  float core = exp(-ang * ang / (0.0085 * 0.0085)) * 26.0;
  float halo = exp(-ang / 0.02) * 2.4 + exp(-ang / 0.08) * 0.4;
  vec3 tint = mix(uSunColor, vec3(1.0, 0.93, 0.82), exp(-ang * 70.0) * 0.55);
  col += tint * (core + halo) * uSunVisible * smoothstep(-0.004, 0.006, el) * (1.0 - body * fade * 0.7);

  // Moon: a small pale disc with a cool halo.
  float mang = length(rd - uMoonDir);
  float moonDisc = smoothstep(0.0125, 0.0105, mang);
  float moonShade = 0.82 + 0.18 * vnoise(rd.xz * 900.0);
  col += uMoonColor * (moonDisc * 2.6 * moonShade + exp(-mang / 0.06) * 0.12) * uMoonVisible * (1.0 - uStorm);

  // Stars: many faint, a few bright, all twinkling a little; a faint band across the sky.
  vec3 cell = rd * 420.0;
  float h = hash13(floor(cell));
  float mag = hash13(floor(cell) + 7.31);
  float dotShape = smoothstep(0.42, 0.0, length(fract(cell) - 0.5));
  float twinkle = sin(uTime * 2.1 + h * 400.0) * 0.25 + 0.75;
  float starOn = smoothstep(0.9955, 1.0, h);
  vec3 starCol = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.9, 0.78), step(0.7, mag));
  vec3 bandN = normalize(vec3(0.35, 0.55, -0.76));
  float bandD = abs(dot(rd, bandN));
  float milky = smoothstep(0.32, 0.0, bandD) * (0.55 + 0.45 * fbm3(rd.xz * 9.0 + rd.y * 3.0));
  float starsVis = uStars * smoothstep(0.03, 0.3, up) * (1.0 - body * fade);
  col += starCol * starOn * dotShape * twinkle * (0.6 + pow(mag, 4.0) * 5.0) * starsVis * 1.4;
  col += vec3(0.42, 0.46, 0.62) * milky * 0.09 * starsVis;
  float extra = smoothstep(0.985, 1.0, hash13(floor(rd * 900.0))) * smoothstep(0.4, 0.0, length(fract(rd * 900.0) - 0.5));
  col += vec3(0.8, 0.85, 1.0) * extra * milky * starsVis * 0.9;

  // Aurora-like curtain for the finale: soft gold-green ribbons low in the sky.
  if (uAurora > 0.001) {
    float a = rd.x * 2.4 + rd.z * 1.3;
    float ribbon = fbm3(vec2(a * 3.0 + uTime * 0.03, uTime * 0.02)) ;
    float curtain = smoothstep(0.05, 0.18, up) * smoothstep(0.55, 0.2, up);
    float folds = smoothstep(0.45, 0.75, ribbon) * (0.6 + 0.4 * sin(a * 40.0 + uTime * 0.4));
    vec3 auroraCol = mix(vec3(1.0, 0.72, 0.36), vec3(0.45, 0.95, 0.7), smoothstep(0.08, 0.4, up));
    col += auroraCol * curtain * folds * uAurora * 0.55;
  }

  col += vec3(0.7, 0.72, 0.95) * uFlash * 0.35 * smoothstep(-0.1, 0.4, el);
  return col;
}

void main() {
  vec3 rd = normalize(vDir);
  gl_FragColor = vec4(skyColor(rd), 1.0);
}
`;

export class SkyDome {
  constructor(atmo) {
    this.material = new ShaderMaterial({
      uniforms: atmo.uniforms,
      vertexShader,
      fragmentShader,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new Mesh(new SphereGeometry(1, 64, 32), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
  }
}
