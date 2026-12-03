// Clouds in two kinds:
//   CloudSea   one huge displaced sheet under everything, dense near the camera and stretching to the
//              horizon, with rounded cauliflower tops, violet shadows and gold sun-side rims (obs 2-4).
//   CloudPuffs clusters of soft camera-facing puffs (cumulus, towers, storm walls, banks), each lit as
//              one volume around its cluster centre so the whole cloud agrees with the sun.
import {
  DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry,
  ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { ATMO_FUNCS_GLSL, ATMO_UNIFORMS_GLSL } from './atmosphere.js';
import { NOISE_GLSL } from '../core/glsl.js';
import { SEA_AMPLITUDE, SEA_TOP } from '../config.js';
import { mulberry32, range, smoothstep } from '../core/rng.js';

// ---------------------------------------------------------------------------------------------------------
// Cloud sea

const SEA_HEIGHT_GLSL = /* glsl */ `
uniform float uSeaAmp;
uniform vec2 uSeaDrift;
uniform vec4 uHole;        // xz centre, radius, strength: a gap that opens in the sea (the finale reveal)
float seaHeight(vec2 p) {
  vec2 q = p + uSeaDrift;
  float macro = fbm3(q * 0.00038);
  float mask = smoothstep(0.2, 0.78, macro);
  float big = max(1.0 - worley(q * 0.0024), 0.0);   // worley can pass 1: never pow() a negative
  float mid = max(1.0 - worley(q * 0.0065 + 3.7), 0.0);
  float small = vnoise(q * 0.02);
  float h = (pow(big, 1.8) * 0.68 + pow(mid, 2.2) * 0.26 + small * 0.06) * (0.3 + 0.7 * mask);
  float gap = smoothstep(uHole.z, uHole.z * 0.55, length(p - uHole.xy)) * uHole.w;
  return uSeaAmp * h - gap * uSeaAmp * 2.4;
}
`;

const seaVertex = /* glsl */ `
${NOISE_GLSL}
${SEA_HEIGHT_GLSL}
varying vec3 vWorld;
varying vec3 vNormal2;
varying float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float e = 6.0 + length(w.xz - cameraPosition.xz) * 0.004;
  float h = seaHeight(w.xz);
  float hx = seaHeight(w.xz + vec2(e, 0.0));
  float hz = seaHeight(w.xz + vec2(0.0, e));
  w.y += h;
  vNormal2 = normalize(vec3(h - hx, e, h - hz));
  vH = h / uSeaAmp;
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const seaFragment = /* glsl */ `
${ATMO_UNIFORMS_GLSL}
${ATMO_FUNCS_GLSL}
${NOISE_GLSL}
varying vec3 vWorld;
varying vec3 vNormal2;
varying float vH;
void main() {
  vec3 ray = vWorld - cameraPosition;
  float dist = length(ray);
  vec3 v = -ray / max(dist, 1e-4);
  // Fine billows near the camera only, faded with distance so far tops stay smooth.
  float near = 1.0 - smoothstep(300.0, 2500.0, dist);
  vec2 g = vec2(vnoise(vWorld.xz * 0.025) - vnoise(vWorld.xz * 0.025 + vec2(0.7, 0.0)),
                vnoise(vWorld.xz * 0.025) - vnoise(vWorld.xz * 0.025 + vec2(0.0, 0.7)));
  vec3 n = normalize(vNormal2 + vec3(g.x, 0.0, g.y) * 0.35 * near);
  float ao = mix(0.4, 1.0, smoothstep(0.0, 0.85, vH));
  float thin = 1.0 - smoothstep(0.0, 0.6, vH);
  // Steeper light falloff than the puffs so every dome shows a lit side and a violet side.
  vec3 nl = normalize(vec3(n.x * 1.8, n.y, n.z * 1.8));
  vec3 col = cloudLight(nl, v, ao, thin * 0.6);
  col = atmoApply(col, cameraPosition, ray);
  gl_FragColor = vec4(col, 1.0);
}
`;

function warpedGrid(segments, radius) {
  const geo = new PlaneGeometry(2, 2, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const a = 0.05;
  const warp = (x) => Math.sign(x) * (a * Math.abs(x) + (1 - a) * Math.abs(x) ** 3) * radius;
  for (let i = 0; i < p.count; i++) {
    p.setX(i, warp(p.getX(i)));
    p.setZ(i, warp(p.getZ(i)));
  }
  geo.computeBoundingSphere();
  return geo;
}

export class CloudSea {
  constructor(atmo, { segments = 224, radius = 16000 } = {}) {
    this.uniforms = {
      ...atmo.uniforms,
      uSeaAmp: { value: SEA_AMPLITUDE },
      uSeaDrift: { value: new Vector2() },
      uHole: { value: new Vector4(0, 0, 1, 0) },
    };
    this.material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: seaVertex,
      fragmentShader: seaFragment,
    });
    this.mesh = new Mesh(warpedGrid(segments, radius), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.position.y = SEA_TOP;
    this.mesh.name = 'cloud-sea';
    this.snap = 8;
  }

  setHole(x, z, radius, strength) {
    this.uniforms.uHole.value.set(x, z, radius, strength);
  }

  update(dt, camera) {
    this.mesh.position.x = Math.round(camera.position.x / this.snap) * this.snap;
    this.mesh.position.z = Math.round(camera.position.z / this.snap) * this.snap;
    const d = this.uniforms.uSeaDrift.value;
    d.x += dt * 2.2;
    d.y += dt * 0.9;
  }
}

// ---------------------------------------------------------------------------------------------------------
// The reveal deck: a cloud layer trailing out of the storm with one opening in it. A slab made of the same
// billows as the sea: a domed top and a hanging underside, both thinning to nothing at the ragged outer
// edge and around the opening, so it reads as a layer from above, from below and from the side.

const DECK_GLSL = /* glsl */ `
uniform vec4 uDeck;       // centre xz, half extents xz
uniform vec4 uDeckHole;   // centre xz, radius, base height
uniform vec2 uDeckDrift;
float deckMask(vec2 p) {
  vec2 d = (p - uDeck.xy) / uDeck.zw;
  float e = length(d) + (fbm3(p * 0.0032) - 0.5) * 0.55;
  float outer = smoothstep(1.0, 0.72, e);
  float dh = length(p - uDeckHole.xy) + (fbm3(p * 0.009 + 4.0) - 0.5) * 120.0;
  float inner = smoothstep(uDeckHole.z - 30.0, uDeckHole.z + 110.0, dh);
  return outer * inner;
}
float deckTop(vec2 p) {
  vec2 q = p + uDeckDrift;
  float big = max(1.0 - worley(q * 0.0048), 0.0);
  float mid = max(1.0 - worley(q * 0.011 + 3.7), 0.0);
  float small = max(1.0 - worley(q * 0.03 + 7.3), 0.0);
  return (10.0 + pow(big, 1.6) * 32.0 + pow(mid, 2.0) * 12.0 + pow(small, 2.2) * 6.0 + vnoise(q * 0.06) * 2.0) * deckMask(p);
}
float deckBottom(vec2 p) {
  vec2 q = p - uDeckDrift * 0.7;
  float big = max(1.0 - worley(q * 0.006 + 9.1), 0.0);
  return (8.0 + pow(big, 2.0) * 16.0 + vnoise(q * 0.03) * 3.0) * deckMask(p);
}
`;

const deckVertex = /* glsl */ `
${NOISE_GLSL}
${DECK_GLSL}
uniform float uSide;      // +1 top, -1 underside
varying vec3 vWorld;
varying vec3 vNormal2;
varying float vH;
varying float vMask;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float e = 5.0;
  float h, hx, hz;
  if (uSide > 0.0) { h = deckTop(w.xz); hx = deckTop(w.xz + vec2(e, 0.0)); hz = deckTop(w.xz + vec2(0.0, e)); }
  else { h = deckBottom(w.xz); hx = deckBottom(w.xz + vec2(e, 0.0)); hz = deckBottom(w.xz + vec2(0.0, e)); }
  w.y = uDeckHole.w + uSide * h;
  vNormal2 = normalize(vec3(h - hx, e, h - hz) * vec3(1.0, uSide, 1.0));
  vMask = deckMask(w.xz);
  vH = h / (uSide > 0.0 ? 56.0 : 27.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const deckFragment = /* glsl */ `
${ATMO_UNIFORMS_GLSL}
${ATMO_FUNCS_GLSL}
${NOISE_GLSL}
uniform float uSide;
uniform float uOpacity;
varying vec3 vWorld;
varying vec3 vNormal2;
varying float vH;
varying float vMask;
void main() {
  float a = smoothstep(0.03, 0.4, vMask) * uOpacity;
  if (a < 0.02) discard;
  vec3 ray = vWorld - cameraPosition;
  float dist = length(ray);
  vec3 v = -ray / max(dist, 1e-4);
  float near = 1.0 - smoothstep(200.0, 1600.0, dist);
  vec2 g = vec2(vnoise(vWorld.xz * 0.03) - vnoise(vWorld.xz * 0.03 + vec2(0.7, 0.0)),
                vnoise(vWorld.xz * 0.03) - vnoise(vWorld.xz * 0.03 + vec2(0.0, 0.7)));
  vec3 n = normalize(vNormal2 + vec3(g.x, 0.0, g.y) * 0.5 * near);
  // The underside is in its own shadow; the top is lit like the sea.
  float ao = uSide > 0.0 ? mix(0.45, 1.0, smoothstep(0.0, 0.8, vH)) : mix(0.3, 0.55, vH);
  float thin = (1.0 - smoothstep(0.1, 0.6, vMask)) * 0.8;
  vec3 nl = normalize(vec3(n.x * 1.6, n.y, n.z * 1.6));
  vec3 col = cloudLight(nl, v, ao, thin);
  col = atmoApply(col, cameraPosition, ray);
  gl_FragColor = vec4(col, a);
}
`;

export class CloudDeck {
  constructor(atmo, deck, { segments = 1 } = {}) {
    this.deck = deck;
    const uniforms = {
      ...atmo.uniforms,
      uDeck: { value: new Vector4(deck.x, deck.z, deck.ax, deck.az) },
      uDeckHole: { value: new Vector4(deck.hole.x, deck.hole.z, deck.hole.r, deck.y) },
      uDeckDrift: { value: new Vector2() },
      uOpacity: { value: 1 },
    };
    this.uniforms = uniforms;
    const w = deck.ax * 2.2, d = deck.az * 2.2;
    const geo = new PlaneGeometry(w, d, Math.round(w / 9 * segments), Math.round(d / 9 * segments));
    geo.rotateX(-Math.PI / 2);
    geo.translate(deck.x, 0, deck.z);
    const make = (side) => {
      const m = new Mesh(geo, new ShaderMaterial({
        uniforms: { ...uniforms, uSide: { value: side } },
        vertexShader: deckVertex, fragmentShader: deckFragment,
        transparent: true, depthWrite: true, side: side > 0 ? 0 : 1,
      }));
      // The shared uniform objects keep both halves in step.
      for (const k of Object.keys(uniforms)) m.material.uniforms[k] = uniforms[k];
      m.frustumCulled = false;
      m.renderOrder = 9;
      return m;
    };
    this.top = make(1);
    this.bottom = make(-1);
    this.group = [this.top, this.bottom];
  }

  /** How deep inside the deck a point is, 0..1 (rough, for the in-cloud fog). */
  inside(pos) {
    const D = this.deck;
    const e = Math.hypot((pos.x - D.x) / D.ax, (pos.z - D.z) / D.az);
    const outer = smoothstep(0.95, 0.75, e);
    const inner = smoothstep(D.hole.r, D.hole.r + 100, Math.hypot(pos.x - D.hole.x, pos.z - D.hole.z));
    const m = outer * inner;
    if (m <= 0) return 0;
    const top = D.y + (10 + 22) * m, bottom = D.y - (8 + 8) * m;
    if (pos.y > top + 10 || pos.y < bottom - 10) return 0;
    return m * smoothstep(top + 10, top - 12, pos.y) * smoothstep(bottom - 10, bottom + 8, pos.y);
  }

  update(dt) {
    const d = this.uniforms.uDeckDrift.value;
    d.x += dt * 1.1;
    d.y -= dt * 0.6;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Puffs

const puffVertex = /* glsl */ `
attribute vec4 aPuff;     // centre xyz, radius
attribute vec4 aNorm;     // direction from the cluster's centre (lighting), w = seed
attribute vec2 aShade;    // ambient occlusion, edge thinness
varying vec2 vUv;
varying vec3 vCenter;
varying vec3 vClusterN;
varying float vSeed;
varying vec2 vShade;
varying float vRadius;
varying vec3 vWorld;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = aPuff.xyz + (right * position.x + up * position.y) * aPuff.w;
  vUv = position.xy;
  vCenter = aPuff.xyz;
  vClusterN = aNorm.xyz;
  vSeed = aNorm.w;
  vShade = aShade;
  vRadius = aPuff.w;
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const puffFragment = /* glsl */ `
${ATMO_UNIFORMS_GLSL}
${ATMO_FUNCS_GLSL}
${NOISE_GLSL}
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vCenter;
varying vec3 vClusterN;
varying float vSeed;
varying vec2 vShade;
varying float vRadius;
varying vec3 vWorld;
void main() {
  vec2 uv = vUv;
  float r = length(uv);
  vec2 s = vec2(vSeed * 13.7, vSeed * 7.3);
  float n = vnoise(uv * 2.2 + s) * 0.5 + vnoise(uv * 5.3 + s * 1.7) * 0.3 + vnoise(uv * 12.0 - s) * 0.2;
  float d = r + (n - 0.5) * 0.7;
  // Crisp cauliflower edge with a thin soft rim, the way cumulus read against the sky.
  float a = smoothstep(0.98, 0.74, d);
  if (a < 0.004) discard;

  vec3 toCam = cameraPosition - vCenter;
  float camDist = length(toCam);
  vec3 f = toCam / max(camDist, 1e-3);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float z = sqrt(max(1.0 - min(r * r, 1.0), 0.0));
  vec3 nLocal = normalize(right * uv.x + up * uv.y + f * (z * 1.3 + 0.1));
  vec3 nrm = normalize(vClusterN * 0.85 + nLocal * 0.9);

  float edge = smoothstep(0.35, 1.0, d);
  float ao = vShade.x * mix(1.0, 0.86, n);
  vec3 col = cloudLight(nrm, f, ao, vShade.y * 0.5 + edge * 0.7);

  // Fade out puffs that come close, so flying into a cloud turns into mist, not into a wall of cards.
  a *= smoothstep(vRadius * 0.25, vRadius * 1.1, camDist);
  a *= uOpacity;

  col = atmoApply(col, cameraPosition, vWorld - cameraPosition);
  gl_FragColor = vec4(col, a);
}
`;

/**
 * Cluster kinds. Cumulus have flat bases and lumpy tops; towers are tall; storm walls are huge and
 * dark-based; banks are long, low and flat.
 */
export function buildPuffs(clusters, seed = 7, scale = 1) {
  const rand = mulberry32(seed);
  const puffs = [];
  const bounds = [];
  for (const c of clusters) {
    const count = Math.max(4, Math.round(c.count * scale));
    const cy = c.y + c.ry * 0.42;
    bounds.push({ x: c.x, y: cy, z: c.z, rx: c.rx * 0.95, ry: c.ry * 0.62, rz: c.rz * 0.95, kind: c.kind });
    for (let i = 0; i < count; i++) {
      // Height inside the cloud, 0 at the flat base, 1 at the top. More puffs low and wide, fewer high.
      const hN = c.kind === 'bank' || c.kind === 'deck' ? rand() * 0.5 : Math.pow(rand(), c.kind === 'tower' || c.kind === 'storm' ? 0.85 : 1.25);
      const width = c.kind === 'tower' || c.kind === 'storm' ? 1 - hN * 0.45 : Math.sqrt(Math.max(0.05, 1 - hN * hN * 0.8));
      const ang = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * width;
      const x = c.x + Math.cos(ang) * rr * c.rx;
      const z = c.z + Math.sin(ang) * rr * c.rz;
      const radius = range(rand, 0.45, 0.72) * Math.min(c.rx, c.rz) * (1 - hN * 0.35) * (c.puffSize || 1);
      const y = c.y + hN * c.ry + radius * 0.35;
      const nx = (x - c.x) / c.rx, ny = (y - cy) / c.ry, nz = (z - c.z) / c.rz;
      const len = Math.hypot(nx, ny * 1.2, nz) || 1;
      let nY = (ny * 1.2) / len;
      if (hN < 0.12) nY = Math.min(nY, -0.6); // flat, shaded base
      const n = new Vector3(nx / len, nY, nz / len).normalize();
      const ao = c.kind === 'storm' ? 0.35 + 0.65 * hN : 0.72 + 0.28 * smoothstep(0, 0.8, hN);
      const thin = 1 - rr;
      puffs.push({ x, y, z, radius, n, seed: rand(), ao, thin });
    }
  }
  return { puffs, bounds };
}

export class CloudPuffs {
  constructor(atmo, clusters, { scale = 1, seed = 7 } = {}) {
    const { puffs, bounds } = buildPuffs(clusters, seed, scale);
    this.puffs = puffs;
    this.bounds = bounds;
    const count = puffs.length;
    const quad = new PlaneGeometry(2, 2);
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    this.aPuff = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.aNorm = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.aShade = new InstancedBufferAttribute(new Float32Array(count * 2), 2);
    geo.setAttribute('aPuff', this.aPuff);
    geo.setAttribute('aNorm', this.aNorm);
    geo.setAttribute('aShade', this.aShade);
    geo.instanceCount = count;
    this.geometry = geo;
    this.order = new Uint32Array(count).map((_, i) => i);
    this.dist = new Float32Array(count);
    this.material = new ShaderMaterial({
      uniforms: { ...atmo.uniforms, uOpacity: { value: 1 } },
      vertexShader: puffVertex,
      fragmentShader: puffFragment,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      side: DoubleSide,
    });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.name = 'cloud-puffs';
    this.sortTimer = 0;
    this.lastSort = new Vector3(1e9, 0, 0);
    this.write();
  }

  write() {
    const { puffs, order } = this;
    const P = this.aPuff.array, N = this.aNorm.array, S = this.aShade.array;
    for (let k = 0; k < order.length; k++) {
      const p = puffs[order[k]];
      P[k * 4] = p.x; P[k * 4 + 1] = p.y; P[k * 4 + 2] = p.z; P[k * 4 + 3] = p.radius;
      N[k * 4] = p.n.x; N[k * 4 + 1] = p.n.y; N[k * 4 + 2] = p.n.z; N[k * 4 + 3] = p.seed;
      S[k * 2] = p.ao; S[k * 2 + 1] = p.thin;
    }
    this.aPuff.needsUpdate = true;
    this.aNorm.needsUpdate = true;
    this.aShade.needsUpdate = true;
  }

  /** Back-to-front order, refreshed when the camera has moved or every half second. */
  sort(camera) {
    const c = camera.position;
    const { puffs, order, dist } = this;
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      dist[i] = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2;
    }
    order.sort((a, b) => dist[b] - dist[a]);
    this.write();
    this.lastSort.copy(c);
  }

  /** 0 outside every cloud, 1 deep inside one. */
  inside(pos) {
    let best = 0;
    for (const b of this.bounds) {
      const dx = (pos.x - b.x) / b.rx, dy = (pos.y - b.y) / b.ry, dz = (pos.z - b.z) / b.rz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1.15) best = Math.max(best, smoothstep(1.15, 0.6, d));
    }
    return best;
  }

  update(dt, camera) {
    this.sortTimer += dt;
    if (this.sortTimer > 0.5 || this.lastSort.distanceToSquared(camera.position) > 400) {
      this.sortTimer = 0;
      this.sort(camera);
    }
  }
}
