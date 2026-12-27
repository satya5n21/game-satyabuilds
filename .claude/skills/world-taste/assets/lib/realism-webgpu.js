// Rock and flower materials for THREE.WebGPURenderer (the kit's renderer.js). Same names and options as
// realism-webgl.js; keep the two in step. Recipes: references/realism.md. MIT.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cameraViewMatrix, clamp, dot, float, mix, normalWorldGeometry, positionLocal, positionWorld, sin, smoothstep,
  texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { createRockTexture } from './realism.js';
import { ROCK } from './realism-defaults.js';
import { ThinMaterial } from './shading.js';

/** Rock that never stretches: the detail is projected from three sides. Snow, moss and a wet band are optional. */
export function createRockMaterial(options = {}) {
  const o = { ...ROCK, ...options };
  const map = createRockTexture(), color = (hex) => uniform(new THREE.Color(hex));
  const u = {
    scale: uniform(o.scale), bump: uniform(o.bump), sun: uniform(o.sunDir.clone().normalize()),
    light: color(o.light), dark: color(o.dark), warm: color(o.warm), snowColor: color(o.snowColor), mossColor: color(o.mossColor),
    snow: uniform(new THREE.Vector4(o.snow ? 1 : 0, o.snow?.line ?? 0, o.snow?.soft ?? 1, o.snow?.steep ?? 0.5)),
    moss: uniform(new THREE.Vector2(o.moss?.amount ?? 0, o.moss?.top ?? 1e6)), wet: uniform(new THREE.Vector2(o.wet?.line ?? -1e6, o.wet?.height ?? 1)),
  };
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  m.userData.uniforms = u;
  const cav = attribute('aCavity', 'float'), read = (at) => texture(map, at);
  const rN = normalWorldGeometry.normalize(), weight = rN.abs().pow(4), rW = weight.div(weight.x.add(weight.y).add(weight.z));
  // xyz: surface slope in world space, w: height. Each side reads the texture along its own two axes.
  const rockAt = (p) => {
    const x = read(p.zy), y = read(p.xz), z = read(p.xy), s = (t) => t.rg.mul(2).sub(1);
    return vec4(vec3(0, s(x).y, s(x).x).mul(rW.x).add(vec3(s(y).x, 0, s(y).y).mul(rW.y)).add(vec3(s(z).x, s(z).y, 0).mul(rW.z)), dot(vec3(x.b, y.b, z.b), rW));
  };
  // A plain graph of shared nodes: the builder works each one out once, however many outputs read it.
  const one = float(1), y = positionWorld.y, rP = positionWorld.div(u.scale);
  const big = rockAt(rP), small = rockAt(rP.mul(4.7).add(0.31)), slope = big.xyz.add(small.xyz.mul(0.6));
  const rB = rN.sub(slope.sub(rN.mul(dot(slope, rN))).mul(u.bump)).normalize();
  const patchy = dot(vec3(read(rP.zy.mul(0.17)).a, read(rP.xz.mul(0.17)).a, read(rP.xy.mul(0.17)).a), rW);
  const bed = read(vec2(0.37, rP.y.mul(0.23).add(patchy.mul(0.12)))).a;
  const grain = mix(u.dark, u.light, clamp(big.w.mul(0.75).add(small.w.mul(0.45)).sub(0.08), 0, 1));
  const bedded = mix(grain, grain.mul(u.warm).mul(2), smoothstep(0.35, 0.75, patchy).mul(0.65)).mul(bed.mul(0.44).add(0.78));
  const wet = one.sub(smoothstep(u.wet.x.add(u.wet.y.mul(0.25)), u.wet.x.add(u.wet.y), y.add(patchy.sub(0.5).mul(u.wet.y).mul(1.4))));
  const stone = bedded.mul(mix(one, float(0.42), cav)).mul(mix(one, float(0.45), wet));
  // Moss likes level ground, creases, shade and damp, and stops at moss.y.
  const damp = rB.y.mul(0.75).add(cav.mul(0.35)).sub(dot(rN, u.sun).mul(0.3)).add(patchy.sub(0.5).mul(1.1)).add(wet.mul(0.15));
  const moss = u.moss.x.mul(smoothstep(0.32, 0.72, damp.add(small.w.mul(0.25)))).mul(one.sub(smoothstep(u.moss.y.mul(0.6), u.moss.y, y)));
  const mossy = mix(stone, u.mossColor.mul(small.w.mul(0.9).add(0.45)).mul(mix(one, float(0.6), cav)), moss);
  // Snow lies where the ground is level enough, above a ragged line, and buries the grain under it.
  const snow = u.snow.x.mul(smoothstep(u.snow.y.sub(u.snow.z), u.snow.y.add(u.snow.z), y.add(patchy.sub(0.5).mul(u.snow.z).mul(2.4))))
    .mul(smoothstep(u.snow.w.sub(0.1), u.snow.w.add(0.1), mix(rN.y, rB.y, 0.45).add(big.w.sub(0.5).mul(0.18))));
  m.colorNode = mix(mossy, u.snowColor, snow);
  m.roughnessNode = mix(mix(mix(float(0.94), float(0.42), wet), one, moss), float(0.7), snow);
  m.normalNode = cameraViewMatrix.mul(vec4(mix(rB, rN, snow.mul(0.75)), 0)).xyz.normalize();
  return m;
}

/** Petals and leaves that light up when the sun is behind them. Shadows still switch the glow off. */
export function createFlowerMaterial({ glow = 1.1, wind = new THREE.Vector2(0.86, 0.51), sway = 0.09 } = {}) {
  const time = uniform(0), dir = uniform(new THREE.Vector3(wind.x, 0, wind.y).normalize().multiplyScalar(sway));
  const m = new ThinMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  m.userData.update = (t) => { time.value = t; };
  const part = attribute('aFlower', 'vec2'), base = attribute('aCol', 'vec3');
  const tone = varying(mix(base, base.mul(attribute('aTint', 'vec3')), part.x));
  m.colorNode = tone;
  // Inside an instanced mesh positionLocal is already moved by the instance, so the wind is added in world axes.
  m.positionNode = Fn(() => {
    const at = positionLocal;
    const gust = sin(dot(at.xz, dir.xz).mul(4).sub(time.mul(1.3))).mul(0.6).add(sin(time.mul(2.9).add(at.x.mul(3.1)).add(at.z.mul(1.7))).mul(0.4));
    return at.add(dir.mul(gust.add(0.5)).mul(part.y).mul(part.y));
  })();
  m.thin = { transmit: tone.mul(glow * 1.6 / Math.PI), wrap: 0.45, specular: 0.5 };
  return m;
}
