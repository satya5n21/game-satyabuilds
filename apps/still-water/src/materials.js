// Shared uniforms and the shader patches that give every surface the same warm, fake-baked light.
import { Color, MeshStandardMaterial, Vector2 } from 'three';
import { WATER } from './config.js';

export const env = {
  uTime: { value: 0 },
  uWater: { value: WATER },
  uWorldMap: { value: null },
  uMapSize: { value: new Vector2(1, 1) },
  uLampColor: { value: new Color() },
  uSkyColor: { value: new Color() },
  uCausticColor: { value: new Color() },
  uStripe: { value: new Color() },
  uWaterTint: { value: new Color() },
  uShallow: { value: new Color() },
  uDeep: { value: new Color() },
  uReflTint: { value: new Color() },
  uGlow: { value: new Color() },
  uPoolLight: { value: new Color() },
  uNight: { value: 0 },
  uCozy: { value: 0 },
};

export const CAUSTIC_GLSL = /* glsl */ `
vec2 swHash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
// Distance between the nearest and second-nearest animated Voronoi points: small near cell edges.
float swVoro(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = swHash2(n + g);
      o = 0.5 + 0.45 * sin(t + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(d2) - sqrt(d1);
}
float swCaustic(vec2 p, float t) {
  p += 0.35 * vec2(sin(p.y * 0.9 + t * 0.6), sin(p.x * 0.8 - t * 0.5));
  float a = swVoro(p * 1.1, t * 0.8);
  float b = swVoro(p * 1.9 + 4.3, t * 1.05);
  float ca = 1.0 - smoothstep(0.0, 0.13, a);
  float cb = 1.0 - smoothstep(0.0, 0.2, b);
  return ca * ca * 0.85 + cb * cb * 0.45;
}
`;

const PARS = /* glsl */ `
uniform float uTime;
uniform float uWater;
uniform sampler2D uWorldMap;
uniform vec2 uMapSize;
uniform vec3 uLampColor;
uniform vec3 uSkyColor;
uniform vec3 uCausticColor;
uniform vec3 uStripe;
uniform vec3 uWaterTint;
uniform float uCozy;
uniform float uNight;
varying vec3 vWPos;
varying vec3 vWN;
${CAUSTIC_GLSL}
`;

const VERT_PARS = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWN;
`;

const VERT_MAIN = /* glsl */ `
{
  vec4 swP = vec4(transformed, 1.0);
  vec3 swN = objectNormal;
  #ifdef USE_INSTANCING
    swP = instanceMatrix * swP;
    swN = mat3(instanceMatrix) * swN;
  #endif
  vWPos = (modelMatrix * swP).xyz;
  vWN = normalize(mat3(modelMatrix) * swN);
}
`;

// Lighting added on top of three's own (hemisphere + environment) lighting.
const LIGHT_MAIN = /* glsl */ `
{
  vec3 nW = normalize(vWN);
  vec4 wm = texture2D(uWorldMap, (vWPos.xz + nW.xz * 0.55) / uMapSize);
  float up = nW.y;
  float lampDir = up > 0.5 ? 0.82 : (up < -0.5 ? 0.38 : 0.78);
  float lampL = wm.g * lampDir * (1.0 + uCozy * 0.25);
  float skyL = wm.a * (up > 0.5 ? 1.0 : (up < -0.5 ? 0.3 : 0.6));
  float ao = 1.0 - wm.b * 0.5;
  vec3 addL = uLampColor * lampL * 1.05 + uSkyColor * skyL * 1.5;
  outgoingLight = (outgoingLight + diffuseColor.rgb * addL) * ao;

  float depthBelow = uWater - vWPos.y;
  #ifdef SW_CAUSTICS
  if (depthBelow > 0.0) {
    vec2 cp = vWPos.xz + vec2(vWPos.y * 0.35);
    float c = swCaustic(cp * 0.9, uTime);
    float lit = 0.4 + lampL + skyL * 1.2 + uNight * 0.3;
    outgoingLight += diffuseColor.rgb * uCausticColor * c * lit * 0.6 * smoothstep(0.0, 0.06, depthBelow);
  } else if (wm.r > 0.02) {
    float h = vWPos.y - uWater;
    float s = up < -0.5 ? 1.0 : (up > 0.5 ? 0.0 : smoothstep(0.15, 1.4, h) * 0.75);
    s *= wm.r * exp(-h * 0.07);
    if (s > 0.002) {
      vec2 cp = up < -0.5 ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y * 1.3);
      float c = swCaustic(cp * 0.55, uTime * 0.8);
      outgoingLight += diffuseColor.rgb * uCausticColor * c * s * (0.35 + lampL * 0.7 + skyL * 1.2) * 0.55;
    }
  }
  #endif
  if (depthBelow > 0.0) {
    float uw = clamp(depthBelow * 0.42 + 0.18, 0.0, 0.8);
    outgoingLight *= mix(vec3(1.0), uWaterTint, uw);
  }
}
`;

// Accent tile bands just above and just below the waterline on vertical faces.
const STRIPE_MAIN = /* glsl */ `
{
  float vertF = step(abs(normalize(vWN).y), 0.5);
  float yy = vWPos.y - uWater;
  float band = step(0.25, yy) * step(yy, 0.5);
  float bandU = step(-0.5, yy) * step(yy, -0.25);
  diffuseColor.rgb *= mix(vec3(1.0), uStripe, vertF * band);
  diffuseColor.rgb *= mix(vec3(1.0), uStripe * 0.8, vertF * bandU);
}
`;

// Small mosaic tiles under water, regular tiles above.
const MAP_MAIN = /* glsl */ `
#ifdef USE_MAP
  float swScale = vWPos.y < uWater - 0.02 ? 2.0 : 1.0;
  vec4 sampledDiffuseColor = texture2D(map, vMapUv * swScale);
  diffuseColor *= sampledDiffuseColor;
#endif
`;

const ROUGH_MAIN = /* glsl */ `
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  float swScaleR = vWPos.y < uWater - 0.02 ? 2.0 : 1.0;
  vec4 texelRoughness = texture2D(roughnessMap, vRoughnessMapUv * swScaleR);
  roughnessFactor *= texelRoughness.g;
#endif
`;

/**
 * Patches a MeshStandardMaterial with the world lighting.
 * opts.tiles: mosaic + stripes (room shell only); opts.caustics: rippling water light.
 */
export function patchWorldMaterial(material, opts = {}) {
  const { tiles = false, caustics = false } = opts;
  material.onBeforeCompile = (shader) => {
    for (const k of Object.keys(env)) shader.uniforms[k] = env[k];
    if (caustics) shader.defines = { ...(shader.defines || {}), SW_CAUSTICS: '' };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_MAIN}`);

    let fs = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <opaque_fragment>', `${LIGHT_MAIN}\n#include <opaque_fragment>`);
    if (tiles) {
      fs = fs
        .replace('#include <map_fragment>', MAP_MAIN)
        .replace('#include <roughnessmap_fragment>', ROUGH_MAIN)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${STRIPE_MAIN}`);
    }
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => `sw-${tiles ? 1 : 0}${caustics ? 1 : 0}`;
  return material;
}

export function makeShellMaterial(tex) {
  const m = new MeshStandardMaterial({
    map: tex.map,
    roughnessMap: tex.roughnessMap,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.4,
  });
  return patchWorldMaterial(m, { tiles: true, caustics: true });
}

export function litMaterial(params, caustics = true) {
  return patchWorldMaterial(new MeshStandardMaterial(params), { caustics });
}
