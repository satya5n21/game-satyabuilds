// One atmosphere for everything. `t` runs from golden hour (0) to night (1); `storm` lays a thunderstorm
// over it; `inCloud` whites the air out while the camera is inside a cloud. Every frame this blends one
// track of keys into a single set of uniforms that the sky, the clouds, the fog on every material and the
// lights all read, so the sun, the sky, the haze and the shadows always agree.
//
// Keys are sRGB hex sampled from refs/ (see refs/OBSERVATIONS.md), structure from the world-taste kit's
// golden-to-night track.
import { Color, MathUtils, ShaderChunk, Vector3 } from 'three';
import { MOON_AZIMUTH, MOON_ELEVATION, SEA_TOP, SUN_AZIMUTH } from '../config.js';
import { clamp, lerp, smoothstep } from '../core/rng.js';

const COLOR_KEYS = [
  'sunColor', 'skyZenith', 'skyMid', 'skyHorizonSun', 'skyHorizonAway', 'skyGlow',
  'fogSun', 'fogAway', 'hemiSky', 'hemiGround', 'cloudLit', 'cloudShade',
];

// sunElevation in degrees. sunIntensity is the key light (the moon after dusk). Exposure feeds ACES.
export const KEYS = [
  { // Golden hour: blue zenith, gold only in the clouds (obs 1, 2)
    t: 0.0, sunElevation: 11, sunIntensity: 4.6, hemiIntensity: 1.0, exposure: 0.74, glow: 1.0, stars: 0,
    fogDensity: 0.00008, seaDensity: 0.00055, cloudAmount: 0.34, moon: 0,
    sunColor: 0xffc683, skyZenith: 0x2e5489, skyMid: 0x8ba1af, skyHorizonSun: 0xf6cd98, skyHorizonAway: 0xc4c1bf,
    skyGlow: 0xffbd72, fogSun: 0xe9bd8c, fogAway: 0xa7adbc, hemiSky: 0xb3bbd2, hemiGround: 0x9d8f8f,
    cloudLit: 0xffd092, cloudShade: 0x6f7593,
  },
  { // Late golden hour
    t: 0.2, sunElevation: 6, sunIntensity: 4.2, hemiIntensity: 0.95, exposure: 0.8, glow: 1.15, stars: 0,
    fogDensity: 0.00009, seaDensity: 0.0006, cloudAmount: 0.38, moon: 0,
    sunColor: 0xffac5e, skyZenith: 0x34558a, skyMid: 0x949db2, skyHorizonSun: 0xffbd78, skyHorizonAway: 0xb8aab0,
    skyGlow: 0xffa653, fogSun: 0xea9f68, fogAway: 0x9799b0, hemiSky: 0x93a8d2, hemiGround: 0x8c7276,
    cloudLit: 0xffb070, cloudShade: 0x68637f,
  },
  { // Sunset: the air turns pink-violet and the cloud sea goes lavender (obs 3, 4)
    t: 0.42, sunElevation: 1.6, sunIntensity: 2.6, hemiIntensity: 1.5, exposure: 0.95, glow: 1.25, stars: 0,
    fogDensity: 0.0001, seaDensity: 0.0007, cloudAmount: 0.42, moon: 0.05,
    sunColor: 0xff7a34, skyZenith: 0x3d5880, skyMid: 0xb98a8c, skyHorizonSun: 0xff8c44, skyHorizonAway: 0x8a6c8e,
    skyGlow: 0xff7a30, fogSun: 0xc48a72, fogAway: 0x6c6393, hemiSky: 0x8e92c2, hemiGround: 0x6c5c7c,
    cloudLit: 0xff8d58, cloudShade: 0x564e78,
  },
  { // Dusk: sun just under the horizon, clouds still burning from below
    t: 0.58, sunElevation: -1.2, sunIntensity: 0.7, hemiIntensity: 2.1, exposure: 1.22, glow: 0.95, stars: 0.06,
    fogDensity: 0.0001, seaDensity: 0.0012, cloudAmount: 0.5, moon: 0.2,
    sunColor: 0xff6a46, skyZenith: 0x233763, skyMid: 0x51598a, skyHorizonSun: 0xe8784e, skyHorizonAway: 0x5d628c,
    skyGlow: 0xf2663a, fogSun: 0x8c6c7c, fogAway: 0x51587c, hemiSky: 0x6a7ab4, hemiGround: 0x3e3c54,
    cloudLit: 0xe97a6a, cloudShade: 0x353a5c,
  },
  { // Blue hour: deep navy zenith, periwinkle low sky, clouds turn to silhouettes (obs 7)
    t: 0.78, sunElevation: -4.2, sunIntensity: 0.4, hemiIntensity: 2.0, exposure: 1.12, glow: 0.55, stars: 0.4,
    fogDensity: 0.00009, seaDensity: 0.0011, cloudAmount: 0.46, moon: 0.6,
    sunColor: 0x8a8fd0, skyZenith: 0x0c1a3c, skyMid: 0x2e3d6c, skyHorizonSun: 0x9c6270, skyHorizonAway: 0x46518a,
    skyGlow: 0xb05a58, fogSun: 0x584a66, fogAway: 0x2f3b61, hemiSky: 0x4d609c, hemiGround: 0x2a2b42,
    cloudLit: 0x6e5470, cloudShade: 0x1e2140,
  },
  { // Night: navy, never black; moonlight is the key (obs 8)
    t: 1.0, sunElevation: -8, sunIntensity: 0.5, hemiIntensity: 1.6, exposure: 1.08, glow: 0.25, stars: 0.9,
    fogDensity: 0.00008, seaDensity: 0.001, cloudAmount: 0.42, moon: 1,
    sunColor: 0x9fb0e6, skyZenith: 0x0b1634, skyMid: 0x1c2a54, skyHorizonSun: 0x3f3a5c, skyHorizonAway: 0x212e55,
    skyGlow: 0x5c4668, fogSun: 0x2c2f4f, fogAway: 0x1f2a4a, hemiSky: 0x394c86, hemiGround: 0x1b1e32,
    cloudLit: 0x485478, cloudShade: 0x121831,
  },
];

// What a storm pulls the colours toward in daylight (obs 9, 10). Darkened further as night comes on.
const STORM = {
  skyZenith: 0x262b38, skyMid: 0x353c4b, skyHorizonSun: 0x3d4859, skyHorizonAway: 0x37404f,
  fogSun: 0x434c5b, fogAway: 0x3a4352, hemiSky: 0x5d6575, hemiGround: 0x2b2f3a,
  cloudLit: 0x8f96a5, cloudShade: 0x20232c, skyGlow: 0x000000, sunColor: 0xb8c0d0,
};

export const ATMO_UNIFORMS_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uLightDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform float uSunVisible;
uniform vec3 uMoonColor;
uniform float uMoonVisible;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizonSun;
uniform vec3 uHorizonAway;
uniform vec3 uGlow;
uniform float uGlowStrength;
uniform vec3 uFogSun;
uniform vec3 uFogAway;
uniform float uFogDensity;
uniform float uHazeStart;
uniform float uSeaTop;
uniform float uSeaDensity;
uniform float uSeaFalloff;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uHemiSky;
uniform float uCloudAmount;
uniform float uStars;
uniform float uStorm;
uniform float uFlash;
uniform float uTime;
uniform float uAurora;
`;

export const ATMO_FUNCS_GLSL = /* glsl */ `
// Colour of the air looking along rd: warm toward the sun, cool away from it (obs 6).
vec3 atmoHaze(vec3 rd) {
  vec2 fl = normalize(rd.xz + vec2(1e-5, 0.0));
  vec2 sf = normalize(uSunDir.xz + vec2(1e-5, 0.0));
  float toward = max(dot(fl, sf), 0.0);
  vec3 base = mix(uFogAway, uFogSun, pow(toward, 3.0));
  float mu = max(dot(rd, uSunDir), 0.0);
  base += uGlow * (pow(mu, 14.0) * 0.14 + pow(mu, 48.0) * 0.45) * uGlowStrength;
  base += vec3(0.72, 0.74, 1.0) * uFlash * 0.45;
  return base;
}
// Optical depth from the eye along ray (world vector eye -> point): thin distance haze plus the mist
// that pools over the cloud sea, integrated analytically along the ray.
float atmoDepth(vec3 ro, vec3 ray) {
  float dist = length(ray);
  vec3 rd = ray / max(dist, 1e-4);
  float d = uFogDensity * max(dist - uHazeStart, 0.0);
  float k = uSeaFalloff;
  float x = clamp(k * rd.y * dist, -30.0, 30.0);
  float factor = abs(x) < 1e-3 ? 1.0 - 0.5 * x : (1.0 - exp(-x)) / x;
  float atEye = exp(clamp(-k * (ro.y - uSeaTop), -60.0, 3.0));
  d += uSeaDensity * atEye * dist * factor;
  return d;
}
vec3 atmoApply(vec3 col, vec3 ro, vec3 ray) {
  float d = atmoDepth(ro, ray);
  vec3 T = exp(-vec3(0.9, 1.0, 1.16) * d);
  return col * T + atmoHaze(normalize(ray)) * (1.0 - T);
}
// Shared cloud lighting: sun side takes cloudLit, shadow side the violet cloudShade (obs 2),
// thin edges glow when looking toward the sun, the sky fills from above.
vec3 cloudLight(vec3 n, vec3 v, float ao, float thin) {
  float ndl = dot(n, uLightDir);
  float wrap = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
  vec3 col = mix(uCloudShade, uCloudLit, smoothstep(0.08, 0.92, wrap));
  col *= ao;
  float mu = max(dot(-v, uSunDir), 0.0);
  float rim = pow(max(1.0 - abs(dot(n, v)), 0.0), 2.0);
  col += uGlow * uGlowStrength * pow(mu, 7.0) * (0.25 + 0.9 * thin) * (0.35 + rim);
  col += uHemiSky * 0.05 * (n.y * 0.5 + 0.5);
  col += vec3(0.78, 0.8, 1.0) * uFlash * 0.9;
  return col;
}
`;

// Every fogged material in the game uses this fog instead of three's single-colour FogExp2.
ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vFogRay;
  ${ATMO_UNIFORMS_GLSL}
  ${ATMO_FUNCS_GLSL}
#endif`;
ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, cameraPosition, vFogRay);
#endif`;

function direction(azimuth, elevationDeg, out) {
  const el = MathUtils.degToRad(elevationDeg);
  return out.set(Math.sin(azimuth) * Math.cos(el), Math.sin(el), Math.cos(azimuth) * Math.cos(el));
}

export class Atmosphere {
  constructor() {
    this.t = 0;
    this.storm = 0;
    this.inCloud = 0;
    this.flash = 0;
    this.aurora = 0;
    this.time = 0;

    this.numberKeys = Object.keys(KEYS[0]).filter((k) => k !== 't' && !COLOR_KEYS.includes(k));
    this.keys = KEYS.map((k) => {
      const out = { ...k };
      for (const name of COLOR_KEYS) out[name] = new Color(k[name]);
      return out;
    });
    this.stormColors = {};
    for (const [k, v] of Object.entries(STORM)) this.stormColors[k] = new Color(v);

    this.p = {};
    for (const name of COLOR_KEYS) this.p[name] = new Color();
    this.moonDir = direction(MOON_AZIMUTH, MOON_ELEVATION, new Vector3());

    const v3 = () => ({ value: new Vector3() });
    const c = () => ({ value: new Color() });
    const f = (x = 0) => ({ value: x });
    this.uniforms = {
      uSunDir: v3(), uLightDir: v3(), uMoonDir: { value: this.moonDir.clone() },
      uSunColor: c(), uSunVisible: f(1), uMoonColor: { value: new Color(0xdfe6ff) }, uMoonVisible: f(0),
      uZenith: c(), uMid: c(), uHorizonSun: c(), uHorizonAway: c(), uGlow: c(), uGlowStrength: f(1),
      uFogSun: c(), uFogAway: c(), uFogDensity: f(0.0001), uHazeStart: f(140),
      uSeaTop: f(SEA_TOP + 30), uSeaDensity: f(0.001), uSeaFalloff: f(1 / 70),
      uCloudLit: c(), uCloudShade: c(), uHemiSky: c(), uCloudAmount: f(0.45),
      uStars: f(0), uStorm: f(0), uFlash: f(0), uTime: f(0), uAurora: f(0),
    };
    this.lightDir = new Vector3();
    this.sunDir = new Vector3();
    this._tmp = new Color();
    this.update(0);
  }

  /** Give a material the shared fog uniforms (needed by every material with fog: true). */
  patch(material) {
    const uniforms = this.uniforms;
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      Object.assign(shader.uniforms, uniforms);
      if (previous) previous.call(material, shader, renderer);
    };
    return material;
  }

  evaluate(t) {
    const keys = this.keys;
    const v = clamp(t, 0, 1);
    let i = 0;
    while (i < keys.length - 2 && v > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1];
    const f = clamp((v - a.t) / (b.t - a.t), 0, 1);
    const e = lerp(f, smoothstep(0, 1, f), 0.35);
    for (const name of this.numberKeys) this.p[name] = lerp(a[name], b[name], e);
    for (const name of COLOR_KEYS) this.p[name].copy(a[name]).lerp(b[name], e);
  }

  update(dt) {
    this.time += dt;
    const p = this.p;
    this.evaluate(this.t);

    // Storm: pull toward slate, dimmer still at night.
    const s = clamp(this.storm, 0, 1);
    if (s > 0) {
      const night = smoothstep(0.45, 1.0, this.t);
      const dim = lerp(1.0, 0.28, night);
      for (const [name, col] of Object.entries(this.stormColors)) {
        this._tmp.copy(col).multiplyScalar(dim);
        p[name].lerp(this._tmp, s * 0.95);
      }
      p.fogDensity += s * 0.00135;
      p.seaDensity += s * 0.002;
      p.sunIntensity *= 1 - 0.75 * s;
      p.hemiIntensity *= 1 + 0.35 * s;   // storm light is diffuse: the sky fills in what the sun lost
      p.glow *= 1 - 0.92 * s;
      p.stars *= 1 - s;
      p.moon *= 1 - s;
      p.exposure += 0.12 * s;
    }

    // Inside a cloud: the air turns to bright mist of the cloud's own colour.
    const ic = clamp(this.inCloud, 0, 1);
    const u = this.uniforms;
    u.uFogDensity.value = lerp(p.fogDensity, 0.011, ic);
    u.uHazeStart.value = lerp(140, 0, ic);
    if (ic > 0) {
      this._tmp.copy(p.cloudLit).lerp(p.cloudShade, 0.35);
      p.fogSun.lerp(this._tmp, ic);
      p.fogAway.lerp(this._tmp, ic);
    }

    direction(SUN_AZIMUTH, p.sunElevation, this.sunDir);
    // The key light: the sun, never below 2 degrees, handing over to the moon after dusk.
    const night = smoothstep(0.55, 0.95, this.t);
    direction(SUN_AZIMUTH, Math.max(p.sunElevation, 2), this.lightDir).lerp(this.moonDir, night).normalize();

    u.uSunDir.value.copy(this.sunDir);
    u.uLightDir.value.copy(this.lightDir);
    u.uSunColor.value.copy(p.sunColor);
    u.uSunVisible.value = clamp((p.sunElevation + 1) / 2, 0, 1) * (1 - s);
    u.uMoonVisible.value = p.moon;
    u.uZenith.value.copy(p.skyZenith);
    u.uMid.value.copy(p.skyMid);
    u.uHorizonSun.value.copy(p.skyHorizonSun).multiplyScalar(1.1);
    u.uHorizonAway.value.copy(p.skyHorizonAway);
    u.uGlow.value.copy(p.skyGlow);
    u.uGlowStrength.value = p.glow;
    u.uFogSun.value.copy(p.fogSun);
    u.uFogAway.value.copy(p.fogAway);
    u.uSeaDensity.value = p.seaDensity;
    u.uCloudLit.value.copy(p.cloudLit);
    u.uCloudShade.value.copy(p.cloudShade);
    u.uHemiSky.value.copy(p.hemiSky);
    u.uCloudAmount.value = p.cloudAmount;
    u.uStars.value = p.stars;
    u.uStorm.value = s;
    u.uFlash.value = this.flash;
    u.uTime.value = this.time;
    u.uAurora.value = this.aurora;
  }
}
