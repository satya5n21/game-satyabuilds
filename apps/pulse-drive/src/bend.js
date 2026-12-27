// Bends flat-packed geometry along the tube. Everything is modelled in the tube's cross-section
// (x across, y up from the centreline, z towards the ship's tail) and carries its distance along the
// song. The vertex shader looks that distance up in a texture of the path, so a whole looping
// station is static buffers and the frame only moves an origin.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LANES } from './chart.js';

export const R = 5; // centre to the flat of each pane
export const ANGLE = (Math.PI * 2) / LANES;
export const FACET = R * Math.tan(ANGLE / 2); // half a pane's width
const ROUND = 1.2; // radius of the corners between panes
export const CORNER = (R - ROUND) / Math.cos(ANGLE / 2) + ROUND; // centre to the middle of a corner

const ROW = 1024;

export const PATH_GLSL = /* glsl */ `
  uniform highp sampler2D uPath;
  uniform vec3 uOrigin;
  uniform vec3 uPathInfo; // samples, step, distance of the first one
  uniform float uDist, uTime, uKick, uBeat, uWave, uLane, uFlash, uRide;
  uniform vec3 uGlow;
  void pathAt(float d, out vec3 p, out vec4 q) {
    float f = clamp((d - uPathInfo.z) / uPathInfo.y, 0.0, uPathInfo.x - 1.001);
    int i = int(f);
    int j = i + 1;
    float u = f - float(i);
    ivec2 a = ivec2(i % ${ROW}, (i / ${ROW}) * 2);
    ivec2 b = ivec2(j % ${ROW}, (j / ${ROW}) * 2);
    p = mix(texelFetch(uPath, a, 0).xyz - uOrigin, texelFetch(uPath, b, 0).xyz - uOrigin, u);
    q = normalize(mix(texelFetch(uPath, a + ivec2(0, 1), 0), texelFetch(uPath, b + ivec2(0, 1), 0), u));
  }
  vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec2 spin(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  // Follows the curve.
  void bend(inout vec3 p, inout vec3 n, float d) {
    vec3 o; vec4 q;
    pathAt(d - p.z, o, q);
    p = o + turn(q, vec3(p.xy, 0.0));
    n = turn(q, n);
  }
  // Stays rigid, placed on the curve at one point.
  void carry(inout vec3 p, inout vec3 n, float d) {
    vec3 o; vec4 q;
    pathAt(d, o, q);
    p = o + turn(q, p);
    n = turn(q, n);
  }
`;

const LIVE_GLSL = /* glsl */ `
  uniform float uDist, uTime, uKick, uBeat, uWave, uLane, uFlash, uRide;
  uniform vec3 uGlow;
  float hash1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float hash2(vec2 x) { return fract(sin(dot(x, vec2(127.1, 311.7))) * 43758.5453); }
  float wave(float ahead) { return smoothstep(7.0, 0.0, abs(ahead - uWave)); }
`;

export function makeShared() {
  return {
    uPath: { value: null }, uOrigin: { value: new THREE.Vector3() }, uPathInfo: { value: new THREE.Vector3(2, 1, 0) },
    uDist: { value: 0 }, uTime: { value: 0 }, uKick: { value: 0 }, uBeat: { value: 0 }, uWave: { value: -50 },
    uLane: { value: 0 }, uFlash: { value: 0 }, uRide: { value: 0 }, uGlow: { value: new THREE.Color() },
  };
}

export function uploadPath(shared, path) {
  shared.uPath.value?.dispose();
  const rows = Math.ceil(path.n / ROW) * 2;
  const data = new Float32Array(ROW * rows * 4);
  for (let i = 0; i < path.n; i++) {
    const at = (Math.floor(i / ROW) * 2 * ROW + (i % ROW)) * 4;
    data.set(path.pos.subarray(i * 3, i * 3 + 3), at);
    data.set(path.quat.subarray(i * 4, i * 4 + 4), at + ROW * 4);
  }
  const tex = new THREE.DataTexture(data, ROW, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  shared.uPath.value = tex;
  shared.uPathInfo.value.set(path.n, path.step, path.start);
}

/**
 * A lit three.js material whose vertices are placed by `vertex`: GLSL that edits p and n (position
 * and normal) and must call bend or carry. The other snippets drop into the standard shader:
 * color edits diffuseColor, surface edits roughnessFactor / metalnessFactor, relief edits normal,
 * glow adds to totalEmissiveRadiance, and out replaces the final write.
 */
export function bentMaterial(shared, { type = THREE.MeshStandardMaterial, params = {}, uniforms = {}, pars = '', vars = '', vertex, color = '', surface = '', relief = '', glow = '', out }) {
  const place = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PATH_GLSL}\nvarying float vAhead;\n${vars}\n${pars}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = bentPosition;');
    const body = `vec3 p = position; vec3 n = normal;\n${vertex}\nvec3 bentPosition = p;`;
    return body;
  };
  const m = new type(params);
  m.onBeforeCompile = (s) => {
    const body = place(s);
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${body}\nvec3 objectNormal = n;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIVE_GLSL}\nvarying float vAhead;\n${vars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${surface}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${relief}`)
      // The light strips fill the tube: cheap bounce light in the section's colour.
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.09 + 0.07 * uKick);\n${glow}`);
    if (out) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', out);
  };
  m.customProgramCacheKey = () => [vars, pars, vertex, color, surface, relief, glow, out].join('|');
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: params.side ?? THREE.FrontSide });
  depth.onBeforeCompile = (s) => {
    const body = place(s);
    // The depth shader only computes normals when it displaces, so the body goes in up front.
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n${body}`);
  };
  depth.customProgramCacheKey = () => `depth|${[vars, pars, vertex].join('|')}`;
  m.userData.depth = depth;
  return m;
}

/** An unlit material placed the same way, for light, glass and effects. */
export function bentGlow(shared, { vars = '', pars = '', vertex, fragment, uniforms = {}, ...params }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: `${PATH_GLSL}\nvarying float vAhead;\n${vars}\n${pars}\nvoid main() { vec3 p = position; vec3 n = vec3(0.0, 1.0, 0.0);\n${vertex}\ngl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${LIVE_GLSL}\nvarying float vAhead;\n${vars}\n${fragment}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    ...params,
  });
}

// ---------------------------------------------------------------- geometry

/** The tube's outline: an octagon with rounded corners, as corner centres and outward normals. */
export function outline(steps = 4) {
  const pts = [];
  const far = (R - ROUND) / Math.cos(ANGLE / 2);
  for (let k = 0; k < LANES; k++) {
    const mid = (k + 0.5) * ANGLE;
    for (let s = 0; s <= steps; s++) {
      const a = k * ANGLE + (ANGLE * s) / steps;
      pts.push({ cx: Math.sin(mid) * far, cy: -Math.cos(mid) * far, nx: Math.sin(a), ny: -Math.cos(a) });
    }
  }
  return pts;
}

/** Collects quads, working out the winding from the normal so nothing ends up inside out. */
export class Quads {
  constructor(extra = 0) {
    this.pos = [];
    this.nor = [];
    this.extra = extra ? [] : null;
  }

  /** @param ps four corners in order @param ns one normal, or four @param e value for the extra attribute */
  add(ps, ns, e = 0) {
    const n = Array.isArray(ns[0]) ? ns : [ns, ns, ns, ns];
    const [a, b, c] = ps;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const face = (u[1] * v[2] - u[2] * v[1]) * n[0][0] + (u[2] * v[0] - u[0] * v[2]) * n[0][1] + (u[0] * v[1] - u[1] * v[0]) * n[0][2];
    for (const i of face >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...ps[i]);
      this.nor.push(...n[i]);
      this.extra?.push(e);
    }
  }

  geometry(name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.extra) g.setAttribute(name, new THREE.Float32BufferAttribute(this.extra, 1));
    return g;
  }
}

/** A hoop round the tube. Profile points are [height above the glass outwards, z, extra]. */
export function hoop(profile, name = 'aLed', round = 3) {
  const pts = round ? outline(round) : outline(1).filter((_, i) => i % 2 === 0).map((o, k) => ({ ...o, nx: Math.sin((k + 0.5) * ANGLE), ny: -Math.cos((k + 0.5) * ANGLE) }));
  const q = new Quads(1);
  const at = (o, [h, z]) => [o.cx + o.nx * (ROUND + h), o.cy + o.ny * (ROUND + h), z];
  profile.forEach((a, i) => {
    const b = profile[(i + 1) % profile.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nh = (b[1] - a[1]) / len;
    const nz = -(b[0] - a[0]) / len;
    pts.forEach((o, k) => {
      const w = pts[(k + 1) % pts.length];
      q.add([at(o, a), at(w, a), at(w, b), at(o, b)], [o, w, w, o].map((x) => [x.nx * nh, x.ny * nh, nz]), a[2] ?? 0);
    });
  });
  return q.geometry(name);
}

/** A closed shape run along the tube for one unit of z, cut into `cuts` so it can bend. */
export function extrude(shape, cuts, name = 'aLed') {
  const q = new Quads(1);
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len, 0];
    for (let k = 0; k < cuts; k++) {
      const z0 = -k / cuts;
      const z1 = -(k + 1) / cuts;
      q.add([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], n, a[2] ?? 0);
    }
  });
  return q.geometry(name);
}

const tint = new THREE.Color();
/** One painted piece of a model: colour, and how rough, metallic and bright it is. */
export function part(geometry, color, { rough = 0.4, metal = 0, glow = 0, wave = 0, at, turn, scale } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(at ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0]))),
    Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3().setScalar(scale ?? 1),
  );
  g.applyMatrix4(m);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const mat = new Float32Array(n * 4);
  tint.set(color);
  for (let i = 0; i < n; i++) {
    tint.toArray(col, i * 3);
    mat.set([rough, metal, glow, wave], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
  return g;
}
export const model = (...parts) => mergeGeometries(parts.flat());

/** One draw call: the base geometry repeated with per-instance attributes { name: [array, size, dynamic] }. */
export function instanced(base, attrs, count, material) {
  const g = new THREE.InstancedBufferGeometry();
  for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
  if (base.index) g.setIndex(base.index);
  for (const [k, [arr, size, dynamic]] of Object.entries(attrs)) {
    const a = new THREE.InstancedBufferAttribute(arr, size);
    if (dynamic) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(k, a);
  }
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.customDepthMaterial = material.userData.depth;
  return mesh;
}
