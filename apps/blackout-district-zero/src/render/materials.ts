import { Color, DoubleSide, type IUniform, MeshStandardMaterial, type Texture, Vector3 } from 'three';
import type { LevelDef } from '../levels/types.ts';

/** Where a material finds its baked light: a lightmap, one value per vertex, one value per object, or one value per copy of an instanced model. */
export type LightSource = 'map' | 'vertex' | 'object' | 'instance';

/** Values shared by every material in a level. */
export interface Shared {
  uRange: IUniform<number>; uSunDir: IUniform<Vector3>; uFogTint: IUniform<Color>; uFogSun: IUniform<Color>; uFogDensity: IUniform<number>; /** Metres of clear air around the eye, inside buildings. */ uFogClear: IUniform<number>; uMacro: IUniform<Texture | null>; uFlash: IUniform<number>;
  /** Tints for the outdoor layers of the baked light. */ uSkyTint: IUniform<Color>; uSunA: IUniform<Color>; uSunB: IUniform<Color>; /** Brightness of the far skyline. */ uFar: IUniform<number>; /** 0 dry to 1 raining. */ uWet: IUniform<number>; /** Faint light everywhere, so unlit rooms keep their shapes. Only for the eye: enemies do not see by it. */ uFill: IUniform<number>;
}

export function sharedUniforms(level: LevelDef, macro: Texture, range: number): Shared {
  const { sun, fog } = level;
  return {
    uRange: { value: range }, uSunDir: { value: new Vector3(sun.dir.x, sun.dir.y, sun.dir.z) }, uFogTint: { value: new Color(...fog.color) },
    uFogSun: { value: new Color(...sun.color).multiplyScalar(0.95) }, uFogDensity: { value: fog.density }, uFogClear: { value: 0 }, uMacro: { value: macro }, uFlash: { value: 0 },
    uSkyTint: { value: new Color(1, 1, 1) }, uSunA: { value: new Color(1, 1, 1) }, uSunB: { value: new Color(0, 0, 0) }, uFar: { value: 1 }, uWet: { value: 0 }, uFill: { value: 0 },
  };
}

/** Height-aware fog that glows towards the sun. Shared by materials, sky backdrop and effects. */
export const FOG_GLSL = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uFogTint; uniform vec3 uFogSun; uniform float uFogDensity; uniform float uFogClear;
vec3 districtFog(vec3 color, vec3 world) {
  vec3 ray = world - cameraPosition; float d = length(ray); vec3 dir = ray / max(d, 1e-4);
  float low = exp(-max(0.0, (world.y + cameraPosition.y) * 0.5) * 0.09);
  float f = 1.0 - exp(-pow(max(0.0, d - uFogClear) * uFogDensity * (0.5 + 0.8 * low), 1.4));
  float s = pow(max(0.0, -dot(dir, uSunDir)), 5.0);
  return mix(color, mix(uFogTint, uFogSun, s * 0.62), f);
}`;

interface Options { light: LightSource; shared: Shared; /** Outdoor layers that belong to the light map. */ sky?: Texture; puddles?: boolean; macro?: boolean; /** Roughness is in the alpha of the colour image. */ packed?: boolean; detail?: boolean; fog?: boolean }

/** Extends the standard material with baked light, light-aware reflections, wear and fog. */
export function lit(mat: MeshStandardMaterial, o: Options): MeshStandardMaterial & { baked: IUniform<Color> } {
  const baked: IUniform<Color> = { value: new Color(0.3, 0.3, 0.3) };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.shared, { uBaked: baked }, o.sky ? { uSkyMap: { value: o.sky } } : {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN;${o.detail ? ' varying vec3 vSpot; varying vec3 vSpotN;' : ''}${o.light === 'vertex' ? '\nattribute vec3 aBaked; attribute vec3 aSky; varying vec3 vBaked; uniform float uRange; uniform vec3 uSkyTint, uSunA, uSunB;' : ''}${o.light === 'instance' ? '\nattribute vec3 aLight; varying vec3 vBaked;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_INSTANCING
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        vWorldN = inverseTransformDirection(transformedNormal, viewMatrix);
        ${o.light === 'instance' ? 'vBaked = aLight * mix(0.4, 1.0, smoothstep(0.0, 0.4, vWorld.y - instanceMatrix[3].y));' : ''}
        ${o.light === 'vertex' ? 'vec3 outer = aSky * aSky; vBaked = (aBaked * aBaked + outer.x * uSkyTint + outer.y * uSunA + outer.z * uSunB) * uRange;' : ''}
        ${o.detail ? (o.light === 'object' ? `vSpot = position * ${o.fog === false ? '5.5' : '2.4'}; vSpotN = normal;` : 'vSpot = vWorld * 0.9; vSpotN = vWorldN;') : ''}`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld; varying vec3 vWorldN; uniform float uRange; uniform sampler2D uMacro; uniform vec3 uBaked; uniform float uWet; uniform float uFill;
        ${o.light === 'map' ? 'uniform sampler2D uSkyMap; uniform vec3 uSkyTint, uSunA, uSunB;' : ''}
        ${o.light === 'vertex' || o.light === 'instance' ? 'varying vec3 vBaked;' : ''}
        ${o.detail ? 'varying vec3 vSpot; varying vec3 vSpotN;' : ''}
        ${FOG_GLSL}
        float puddle = 0.0;`)
      .replace('#include <lights_fragment_maps>', /* glsl */ `
        ${o.light === 'map' ? 'vec3 light = texture2D(lightMap, vLightMapUv).rgb, outer = texture2D(uSkyMap, vLightMapUv).rgb; outer *= outer; light = (light * light + outer.x * uSkyTint + outer.y * uSunA + outer.z * uSunB) * uRange;'
    : o.light === 'vertex' ? 'vec3 light = vBaked;' : o.light === 'instance' ? 'vec3 light = vBaked * mix(0.55, 1.35, vWorldN.y * 0.5 + 0.5);'
      : 'vec3 light = uBaked * mix(0.62, 1.3, vWorldN.y * 0.5 + 0.5);'}
        // Bumps shade ambient light a little, which flat baked light cannot do by itself.
        light *= mix(0.72, 1.08, clamp(dot(geometryNormal, normalize(vNormal)) * 2.0 - 1.0, 0.0, 1.0));
        light += uFill * vec3(0.92, 1.0, 1.12) * mix(0.6, 1.25, vWorldN.y * 0.5 + 0.5);
        irradiance += light * PI;
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * min(1.4, dot(light, vec3(0.3, 0.6, 0.1)) * 1.7);
        #endif`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${o.fog === false ? 'gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 40.0);' : 'gl_FragColor.rgb = districtFog(clamp(gl_FragColor.rgb, 0.0, 40.0), vWorld);'}\nif (!(dot(gl_FragColor.rgb, vec3(1.0)) < 1000.0)) gl_FragColor.rgb = vec3(0.0);`);
    if (o.macro) f = f.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        vec2 flat1 = abs(vWorldN.y) > 0.5 ? vWorld.xz : vec2(vWorld.x + vWorld.z, vWorld.y);
        vec3 big = texture2D(uMacro, flat1 * 0.043).rgb;
        diffuseColor.rgb *= 0.72 + big.r * 0.56;
        // Rain leaves long dark runs down every wall, and dirt splashes up from the ground.
        float wall = 1.0 - smoothstep(0.3, 0.7, abs(vWorldN.y));
        float run = texture2D(uMacro, vec2(flat1.x * 0.83, flat1.y * 0.019 + big.b * 0.02)).g * 0.6 + texture2D(uMacro, vec2(flat1.x * 1.7, flat1.y * 0.05)).b * 0.4;
        diffuseColor.rgb *= 1.0 - wall * (smoothstep(0.44, 0.7, run) * 0.32 + (1.0 - smoothstep(0.0, 0.9, vWorld.y - big.g * 0.7)) * step(-0.2, vWorld.y) * 0.3);
        ${o.puddles ? 'puddle = smoothstep(0.565 - uWet * 0.09, 0.64 - uWet * 0.05, texture2D(uMacro, vWorld.xz * 0.021 + 0.31).r + (big.g - 0.5) * 0.12) * step(0.5, vWorldN.y); diffuseColor.rgb *= mix(1.0 - uWet * 0.3, 0.36, puddle);' : ''}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * sampledDiffuseColor.a;\n${o.puddles ? 'roughnessFactor = mix(roughnessFactor * (0.92 - uWet * 0.38), 0.07, puddle);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.puddles ? 'normal = normalize(mix(normal, normalize(vNormal), puddle * 0.97));' : ''}`);
    if (o.packed) f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * sampledDiffuseColor.a;');
    if (o.detail) f = f.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 w = abs(vSpotN); w /= (w.x + w.y + w.z + 1e-4);
        vec3 grime = texture2D(uMacro, vSpot.zy).rgb * w.x + texture2D(uMacro, vSpot.xz).rgb * w.y + texture2D(uMacro, vSpot.xy).rgb * w.z;
        diffuseColor.rgb *= 0.62 + grime.g * 0.5 + grime.b * 0.28;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (grime.g - 0.5) * 0.4, 0.05, 1.0);');
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `lit:${o.light}:${!!o.puddles}:${!!o.macro}:${!!o.detail}:${!!o.packed}:${o.fog !== false}`;
  return Object.assign(mat, { baked });
}

/** Material for modelled things whose colour comes from the vertices. */
export function finish(kind: 'matte' | 'paint' | 'metal' | 'glow', light: LightSource, shared: Shared, fog = true): ReturnType<typeof lit> {
  const m = new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, shadowSide: DoubleSide,
    roughness: { matte: 0.88, paint: 0.48, metal: 0.5, glow: 1 }[kind], metalness: { matte: 0, paint: 0.15, metal: 0.72, glow: 0 }[kind],
  });
  if (kind === 'glow') { m.emissive = new Color(1, 1, 1); m.emissiveIntensity = 2.6; }
  const l = lit(m, { light, shared, detail: kind !== 'glow', fog });
  if (kind === 'glow') {
    // Glow takes its colour from the vertices.
    const base = l.onBeforeCompile;
    l.onBeforeCompile = (s, r) => { base.call(l, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); };
    l.customProgramCacheKey = () => `glow:${light}:${fog}`;
  }
  return l;
}
