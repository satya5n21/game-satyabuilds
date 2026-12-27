// Rock and flower materials for THREE.WebGLRenderer. The WebGPU versions, with the same names and options, are in
// realism-webgpu.js. Recipes: references/realism.md. MIT.
import * as THREE from 'three';
import { createRockTexture } from './realism.js';
import { ROCK } from './realism-defaults.js';

/** Rock that never stretches: the detail is projected from three sides. Snow, moss and a wet band are optional. */
export function createRockMaterial(options = {}) {
  const o = { ...ROCK, ...options };
  const color = (hex) => ({ value: new THREE.Color(hex) });
  const uniforms = {
    uRock: { value: createRockTexture() }, uScale: { value: o.scale }, uBump: { value: o.bump }, uSun: { value: o.sunDir.clone().normalize() },
    uLight: color(o.light), uDark: color(o.dark), uWarm: color(o.warm), uSnowCol: color(o.snowColor), uMossCol: color(o.mossColor),
    uSnow: { value: new THREE.Vector4(o.snow ? 1 : 0, o.snow?.line ?? 0, o.snow?.soft ?? 1, o.snow?.steep ?? 0.5) },
    uMoss: { value: new THREE.Vector2(o.moss?.amount ?? 0, o.moss?.top ?? 1e6) }, uWet: { value: new THREE.Vector2(o.wet?.line ?? -1e6, o.wet?.height ?? 1) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCavity; varying float vCav; varying vec3 vRP; varying vec3 vRN;')
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 rw = vec4(transformed, 1.0); vec3 rn = objectNormal;
        #ifdef USE_INSTANCING
          rw = instanceMatrix * rw; rn = mat3(instanceMatrix) * rn;
        #endif
        vRP = (modelMatrix * rw).xyz; vRN = mat3(modelMatrix) * rn; vCav = aCavity;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        uniform sampler2D uRock; uniform float uScale, uBump; uniform vec3 uSun, uLight, uDark, uWarm, uSnowCol, uMossCol; uniform vec4 uSnow; uniform vec2 uMoss, uWet;
        varying float vCav; varying vec3 vRP; varying vec3 vRN;
        // xyz: surface slope in world space, w: height. Each side reads the texture along its own two axes.
        vec4 rockAt(vec3 p, vec3 w) {
          vec3 x = texture2D(uRock, p.zy).rgb, y = texture2D(uRock, p.xz).rgb, z = texture2D(uRock, p.xy).rgb;
          x.xy = x.xy * 2.0 - 1.0; y.xy = y.xy * 2.0 - 1.0; z.xy = z.xy * 2.0 - 1.0;
          return vec4(vec3(0.0, x.y, x.x) * w.x + vec3(y.x, 0.0, y.y) * w.y + vec3(z.x, z.y, 0.0) * w.z, dot(vec3(x.z, y.z, z.z), w));
        }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        vec3 rN = normalize(vRN), rW = pow(abs(rN), vec3(4.0)); rW /= rW.x + rW.y + rW.z;
        vec3 rP = vRP / uScale;
        vec4 big = rockAt(rP, rW), small = rockAt(rP * 4.7 + 0.31, rW);
        vec3 slope = big.xyz + small.xyz * 0.6;
        vec3 rB = normalize(rN - uBump * (slope - dot(slope, rN) * rN));
        float patchy = dot(vec3(texture2D(uRock, rP.zy * 0.17).a, texture2D(uRock, rP.xz * 0.17).a, texture2D(uRock, rP.xy * 0.17).a), rW);
        float bed = texture2D(uRock, vec2(0.37, rP.y * 0.23 + patchy * 0.12)).a;
        vec3 rock = mix(uDark, uLight, clamp(big.w * 0.75 + small.w * 0.45 - 0.08, 0.0, 1.0));
        rock = mix(rock, rock * uWarm * 2.0, smoothstep(0.35, 0.75, patchy) * 0.65) * (0.78 + 0.44 * bed);
        rock *= mix(1.0, 0.42, vCav);
        float rough = 0.94;
        float wet = smoothstep(uWet.x + uWet.y, uWet.x + uWet.y * 0.25, vRP.y + (patchy - 0.5) * uWet.y * 1.4);
        rock *= mix(1.0, 0.45, wet); rough = mix(rough, 0.42, wet);
        // Moss likes level ground, creases, shade and damp, and stops at uMoss.y.
        float damp = rB.y * 0.75 + vCav * 0.35 - dot(rN, uSun) * 0.3 + (patchy - 0.5) * 1.1 + wet * 0.15;
        float moss = uMoss.x * smoothstep(0.32, 0.72, damp + small.w * 0.25) * smoothstep(uMoss.y, uMoss.y * 0.6, vRP.y);
        rock = mix(rock, uMossCol * (0.45 + 0.9 * small.w) * mix(1.0, 0.6, vCav), moss); rough = mix(rough, 1.0, moss);
        // Snow lies where the ground is level enough, above a ragged line, and buries the grain under it.
        float snow = uSnow.x * smoothstep(uSnow.y - uSnow.z, uSnow.y + uSnow.z, vRP.y + (patchy - 0.5) * uSnow.z * 2.4)
          * smoothstep(uSnow.w - 0.1, uSnow.w + 0.1, mix(rN.y, rB.y, 0.45) + (big.w - 0.5) * 0.18);
        rock = mix(rock, uSnowCol, snow); rough = mix(rough, 0.7, snow);
        rB = normalize(mix(rB, rN, snow * 0.75));
        diffuseColor.rgb = rock;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(rB, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'world-taste-rock';
  return m;
}

/** Petals and leaves that light up when the sun is behind them. Shadows still switch the glow off. */
export function createFlowerMaterial({ glow = 1.1, wind = new THREE.Vector2(0.86, 0.51), sway = 0.09 } = {}) {
  const uniforms = { uTime: { value: 0 }, uGlow: { value: glow }, uWind: { value: new THREE.Vector3(wind.x, 0, wind.y).normalize().multiplyScalar(sway) } };
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  m.userData.update = (time) => { uniforms.uTime.value = time; };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCol; attribute vec3 aTint; attribute vec2 aFlower; uniform float uTime; uniform vec3 uWind; varying vec3 vFlowerCol;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vFlowerCol = mix(aCol, aCol * aTint, aFlower.x);
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float gust = sin(dot(root.xz, uWind.xz) * 4.0 - uTime * 1.3) * 0.6 + sin(uTime * 2.9 + root.x * 3.1 + root.z * 1.7) * 0.4;
          // The wind has one direction in the world, so turn it into each plant's own space.
          transformed += (vec4(uWind, 0.0) * instanceMatrix).xyz / dot(instanceMatrix[0], instanceMatrix[0]) * (gust + 0.5) * aFlower.y * aFlower.y;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow; varying vec3 vFlowerCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vFlowerCol;')
      .replace('#include <lights_physical_pars_fragment>', /* glsl */`#include <lights_physical_pars_fragment>
        void RE_Direct_Thin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          float through = pow(saturate(dot(geometryViewDir, -directLight.direction)), 3.0);          // looking toward the sun
          float back = saturate(0.3 - 0.7 * dot(geometryNormal, directLight.direction));             // and the side facing away from it
          reflectedLight.directDiffuse += directLight.color * vFlowerCol * uGlow * RECIPROCAL_PI * (through * 1.6 + back * 0.7);
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Thin`);
  };
  m.customProgramCacheKey = () => 'world-taste-flower';
  return m;
}
