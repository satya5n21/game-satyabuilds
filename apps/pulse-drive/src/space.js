// Everything outside the glass that never gets closer: nebula, stars, the sun, and one planet per
// song. The nebula and planet surfaces are painted once on the GPU when a song loads, so the
// expensive noise is not paid for every frame.

import * as THREE from 'three';
import { NOISE_GLSL } from './noise.js';

const c = (hex) => new THREE.Color(hex);

/** One sky per song. Directions are in the space the tube starts out in, flying towards -z. */
export const SKIES = {
  // A ringed gas giant at sunrise.
  giant: {
    kind: 0,
    colors: ['#f6d2a8', '#e8926a', '#fff0d8', '#b5563f'].map(c),
    air: c('#ffc58f'), sun: c('#ffe3bd'), sunPower: 4.6,
    planetDir: [-0.5, -0.3, -0.81], planetSize: 1500, tilt: [0.45, 0, 0.42], rings: true,
    sunDir: [0.72, 0.42, -0.1],
    nebula: ['#20103c', '#a8465f', '#ff9d6b'].map(c),
    moons: [[[0.35, 0.36, -0.86], 130, '#cdb9a6'], [[-0.9, 0.42, 0.1], 80, '#b8a0a0']],
  },
  // A rust world, cratered and dusty, with lava showing on its night side.
  rust: {
    kind: 1,
    colors: ['#c2552c', '#7c2c1a', '#eba56a', '#ff5a14'].map(c),
    air: c('#ff8a56'), sun: c('#fff0dd'), sunPower: 4.8,
    planetDir: [0.46, -0.42, -0.78], planetSize: 1750, tilt: [0.2, 0.6, -0.3], rings: false,
    sunDir: [-0.74, 0.36, -0.34],
    nebula: ['#160609', '#7a1e18', '#e0672e'].map(c),
    moons: [[[-0.45, 0.3, -0.84], 190, '#8b6a5c']],
  },
  // An ocean world: reefs, small islands and big swirls of cloud.
  ocean: {
    kind: 2,
    colors: ['#0c3f9e', '#27c4c8', '#e9dcae', '#4fae6a'].map(c),
    air: c('#7fd0ff'), sun: c('#fff6e8'), sunPower: 4.8,
    planetDir: [-0.34, -0.5, -0.8], planetSize: 1800, tilt: [0.5, 0.2, 0.3], rings: false,
    sunDir: [0.5, 0.62, -0.42],
    nebula: ['#050b2e', '#3140a8', '#e06aa8'].map(c),
    moons: [[[0.5, 0.22, -0.84], 210, '#d8dde8'], [[0.82, 0.5, 0.2], 90, '#9fc4d8']],
  },
};

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Alpha carries what the surface shader needs later: bump height, or lava, or how watery it is.
const SURFACE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uCol[4];
  ${NOISE_GLSL}
  float craters(vec3 p, float s) {
    float h = 0.0;
    for (int i = 0; i < 3; i++) {
      vec3 q = p * s;
      vec3 id = floor(q);
      float best = 9.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        vec3 g = id + vec3(x, y, z);
        vec3 r = fract(sin(vec3(dot(g, vec3(127.1, 311.7, 74.7)), dot(g, vec3(269.5, 183.3, 246.1)), dot(g, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        best = min(best, length(g + r - q) / (0.28 + 0.45 * r.x));
      }
      h += (smoothstep(0.7, 1.0, best) - smoothstep(1.0, 1.35, best) * 0.55 - 0.45) / float(i + 1);
      s *= 2.3;
    }
    return h;
  }
  void main() {
    float a = vUv.x * 6.2831853;
    float b = (1.0 - vUv.y) * 3.14159265;
    vec3 p = vec3(-cos(a) * sin(b), cos(b), sin(a) * sin(b));
    vec3 col; float aux;
    #if KIND == 0
      // Bands stretched around the axis, folded by turbulence, with a few long-lived storms.
      vec3 w = vec3(fbm5(p * vec3(2.2, 5.0, 2.2)), fbm3(p * 3.0 + 9.0), 0.0);
      float lat = p.y + 0.055 * w.x + 0.02 * w.y;
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        vec3 s = normalize(vec3(sin(fi * 2.4 + 0.6), 0.32 - 0.31 * fi, cos(fi * 2.4 + 0.6)));
        vec3 dlt = (p - s) * vec3(1.0, 2.1, 1.0);
        float r = length(dlt);
        lat += 0.13 * exp(-r * r * 42.0) * sin(r * 34.0);
      }
      float bands = sin(lat * 21.0) * 0.5 + 0.5;
      float fine = sin(lat * 74.0 + w.x * 5.0) * 0.5 + 0.5;
      float streak = fbm5(p * vec3(3.0, 34.0, 3.0) + w.x * 1.4) * 0.5 + 0.5;
      col = mix(uCol[1], uCol[0], smoothstep(0.15, 0.75, bands));
      col = mix(col, uCol[2], smoothstep(0.55, 0.95, bands * 0.6 + fine * 0.35 + streak * 0.25) * 0.75);
      col = mix(col, uCol[3], smoothstep(0.62, 0.2, bands + streak * 0.5) * 0.6);
      col *= 0.86 + 0.28 * streak;
      aux = 0.5;
    #elif KIND == 1
      float land = fbm7(p * 1.7 + 4.0);
      float rough = fbm5(p * 9.0);
      float pits = craters(p, 5.0);
      float ridge = 1.0 - abs(snoise(p * 2.6 + 0.5 * fbm3(p * 4.0)));
      float canyon = smoothstep(0.93, 1.0, ridge) * smoothstep(-0.1, 0.2, land);
      float h = land * 0.55 + rough * 0.14 + pits * 0.2 - canyon * 0.4;
      col = mix(uCol[1], uCol[0], smoothstep(-0.35, 0.15, land + rough * 0.3));
      col = mix(col, uCol[2], smoothstep(0.1, 0.6, land + rough * 0.45) * 0.75);
      col *= 0.8 + 0.4 * smoothstep(-0.3, 0.3, pits);
      col = mix(col, vec3(0.95, 0.88, 0.84), smoothstep(0.88, 0.94, abs(p.y) + rough * 0.05));
      col = mix(col, uCol[3], canyon * 0.8);
      aux = canyon > 0.35 ? 1.0 : clamp(0.4 + h * 0.45, 0.02, 0.9);
    #else
      float land = fbm7(p * 2.6 + 1.3);
      float isle = smoothstep(0.26, 0.31, land);
      float reef = smoothstep(0.08, 0.27, land);
      col = mix(uCol[0] * (0.75 + 0.35 * fbm3(p * 5.0)), uCol[1], reef * reef);
      col = mix(col, uCol[2], isle);
      col = mix(col, uCol[3], smoothstep(0.33, 0.42, land + 0.1 * fbm3(p * 20.0)));
      vec3 q = p * 1.9 + 0.55 * vec3(snoise(p * 1.5), snoise(p * 1.5 + 5.0), snoise(p * 1.5 - 3.0));
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec3 s = normalize(vec3(cos(fi * 1.9), 0.5 * sin(fi * 2.7), sin(fi * 1.9)));
        float r = length(p - s);
        float t = 5.0 * exp(-r * r * 16.0);
        q += cross(s, p) * t * 0.55;
      }
      float cloud = smoothstep(0.02, 0.5, fbm7(q) + 0.18 * fbm3(p * 14.0));
      col = mix(col, vec3(1.0), cloud * 0.93);
      aux = (1.0 - cloud) * (1.0 - isle);
    #endif
    gl_FragColor = vec4(col, aux);
  }`;

const SPACE_VERT = /* glsl */ `
  varying vec3 vN, vW, vO; varying vec2 vUv;
  void main() {
    vUv = uv; vO = position; vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const PLANET_FRAG = /* glsl */ `
  varying vec3 vN, vW, vO; varying vec2 vUv;
  uniform sampler2D uMap; uniform vec3 uSun, uSunCol, uAir, uLava, uRingN, uCentre; uniform int uKind; uniform float uRadius, uTime;
  void main() {
    vec2 uv = vec2(vUv.x + uTime * (uKind == 0 ? 0.0009 : 0.0004), vUv.y);
    vec4 s = texture2D(uMap, uv);
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    if (uKind == 1 && s.a < 0.95) {
      vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n) + 1e-4), bt = cross(n, t);
      vec2 e = vec2(1.0 / 1500.0, 0.0);
      float hx = texture2D(uMap, uv + e.xy).a - texture2D(uMap, uv - e.xy).a;
      float hy = texture2D(uMap, uv + e.yx).a - texture2D(uMap, uv - e.yx).a;
      n = normalize(n - (t * hx + bt * hy) * 1.9);
    }
    float l = dot(n, uSun), g = dot(normalize(vN), uSun);
    float day = smoothstep(-0.12, 0.3, g);
    vec3 dusk = mix(vec3(1.0, 0.42, 0.2), vec3(1.0), smoothstep(-0.05, 0.4, g));
    vec3 col = s.rgb * s.rgb * max(l, 0.0) * uSunCol * dusk * 2.1;
    col += s.rgb * s.rgb * uAir * 0.02;
    if (uKind == 2) {
      vec3 h = normalize(uSun + v);
      col += s.a * uSunCol * (pow(max(dot(n, h), 0.0), 90.0) * 1.6 + pow(max(dot(n, h), 0.0), 12.0) * 0.1) * day;
    }
    if (uKind == 1) col += uLava * step(0.95, s.a) * (1.0 - day) * 2.4;
    if (uKind == 0) {
      // The rings' shadow: follow the sun ray back to the ring plane.
      float k = dot(uCentre - vW, uRingN) / dot(uSun, uRingN);
      float r = length(vW + uSun * k - uCentre) / uRadius;
      float band = smoothstep(1.38, 1.44, r) * smoothstep(2.24, 2.18, r) * step(0.0, k);
      col *= 1.0 - band * (0.35 + 0.3 * sin(r * 46.0) * sin(r * 17.0));
    }
    float rim = pow(1.0 - max(dot(normalize(vN), v), 0.0), 3.0);
    col += uAir * rim * smoothstep(-0.25, 0.4, g) * 1.15;
    gl_FragColor = vec4(col, 1.0);
  }`;

const AIR_FRAG = /* glsl */ `
  varying vec3 vN, vW, vO; varying vec2 vUv;
  uniform vec3 uSun, uAir, uCentre; uniform float uRadius;
  void main() {
    vec3 rd = normalize(vW - cameraPosition);
    vec3 oc = cameraPosition - uCentre;
    vec3 p = oc + rd * max(-dot(oc, rd), 0.0);
    float h = max(length(p) - uRadius, 0.0) / uRadius;
    float g = dot(normalize(p), uSun);
    float a = (exp(-h * 60.0) * 0.75 + exp(-h * 18.0) * 0.22) * smoothstep(-0.35, 0.35, g);
    gl_FragColor = vec4(mix(vec3(1.0, 0.4, 0.18), uAir, smoothstep(-0.1, 0.4, g)) * a, 1.0);
  }`;

const RING_FRAG = /* glsl */ `
  varying vec3 vN, vW, vO; varying vec2 vUv;
  uniform vec3 uSun, uSunCol, uCentre, uA, uB; uniform float uRadius;
  float h(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float n(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
  void main() {
    float r = length(vO.xy) / uRadius;
    float d = n(r * 26.0) * 0.5 + n(r * 90.0) * 0.3 + n(r * 300.0) * 0.2;
    float a = smoothstep(1.36, 1.44, r) * smoothstep(2.26, 2.16, r);
    a *= smoothstep(0.012, 0.03, abs(r - 1.86)) * (0.25 + 0.95 * smoothstep(0.2, 0.7, d));
    // The planet's own shadow across the rings.
    vec3 p = vW - uCentre;
    float along = dot(p, uSun);
    float off = length(p - uSun * along) / uRadius;
    float lit = along > 0.0 ? 1.0 : smoothstep(0.96, 1.03, off);
    gl_FragColor = vec4(mix(uB, uA, d) * uSunCol * (0.03 + 0.72 * lit), a * 0.92);
  }`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vO; uniform vec3 uCol[3]; uniform vec3 uBand;
  ${NOISE_GLSL}
  void main() {
    vec3 p = normalize(vO);
    vec3 w = p * 1.5 + 0.7 * vec3(fbm3(p * 1.4), fbm3(p * 1.4 + 7.0), fbm3(p * 1.4 - 5.0));
    float band = exp(-pow(dot(p, uBand) / 0.36, 2.0));
    float cloud = smoothstep(-0.12, 0.75, fbm5(w) + band * 0.42 - 0.12);
    float hot = smoothstep(0.12, 0.72, fbm5(w * 1.7 + 3.0) + band * 0.3 - 0.16);
    float dust = smoothstep(0.0, 0.5, fbm7(p * 3.2 + 11.0) + band * 0.1);
    vec3 col = uCol[0] * 0.12;
    col += uCol[1] * uCol[1] * cloud * 0.42;
    col += uCol[2] * uCol[2] * hot * cloud * 0.5;
    col *= 1.0 - 0.72 * dust * smoothstep(0.1, 0.8, band + cloud * 0.4);
    gl_FragColor = vec4(col, 1.0);
  }`;

const COPY_SKY = /* glsl */ `varying vec3 vO; uniform samplerCube uSky; void main() { gl_FragColor = vec4(textureCube(uSky, normalize(vO)).rgb, 1.0); }`;

const SUN_FRAG = /* glsl */ `
  varying vec2 vUv; uniform vec3 uCol;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.y, p.x);
    float core = smoothstep(0.036, 0.029, r) * 22.0;
    float glow = 0.004 / (r * r + 0.004) * 0.7 + 0.1 * exp(-r * 6.0);
    float rays = pow(max(0.0, sin(a * 7.0 + 0.6) * sin(a * 11.0 + 2.0)), 3.0) * exp(-r * 7.0) * 0.3;
    gl_FragColor = vec4(uCol * (core + glow + rays) * smoothstep(1.0, 0.65, r), 1.0);
  }`;

const FAR = 4200;

// Shaders by name, so all of them can be compiled before the first sky is needed.
const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const LOOKS = {
  backdrop: { fragmentShader: COPY_SKY, side: THREE.BackSide, depthWrite: false },
  sun: { fragmentShader: SUN_FRAG, ...ADD },
  planet: { fragmentShader: PLANET_FRAG },
  air: { fragmentShader: AIR_FRAG, ...ADD, side: THREE.BackSide },
  ring: { fragmentShader: RING_FRAG, transparent: true, side: THREE.DoubleSide, depthWrite: false },
};
const look = (name, uniforms = {}) => new THREE.ShaderMaterial({ vertexShader: SPACE_VERT, ...LOOKS[name], uniforms });

export class Space {
  constructor(renderer) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.shared = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 } };
    this.made = new Map();
    this.stars = this._stars();
    // Kept for every sky: compiling these is most of the cost of making one.
    this.surfacePaint = [0, 1, 2].map((KIND) => new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: SURFACE_FRAG, depthTest: false, defines: { KIND }, uniforms: { uCol: { value: [] } },
    }));
    this.skyPaint = new THREE.ShaderMaterial({
      vertexShader: SPACE_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide,
      uniforms: { uCol: { value: [] }, uBand: { value: new THREE.Vector3(0.35, 0.86, -0.36).normalize() } },
    });
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  /** One mesh for every shader this file uses, to compile them all in one go. */
  samples() {
    const g = new THREE.PlaneGeometry(1, 1);
    const all = [...this.surfacePaint, this.skyPaint, ...Object.keys(LOOKS).map((k) => look(k))];
    this.kept = all; // a compiled program lives as long as a material that uses it
    return all.map((m) => new THREE.Mesh(g, m));
  }

  /** Paints a sky ahead of time, so switching to its song is instant. */
  ready(id) {
    if (!this.made.has(id)) this.made.set(id, this._make(SKIES[id]));
  }

  /** Swaps in a sky, painting it the first time it is asked for. */
  use(id) {
    this.ready(id);
    const sky = this.made.get(id);
    this.sky = sky;
    this.group.clear();
    this.group.add(sky.group, this.stars);
    this.sunDir.set(...sky.def.sunDir).normalize();
    return sky;
  }

  /** @param inverse rotation from the space the tube was laid out in to the ship's own frame */
  frame(time, inverse) {
    this.group.quaternion.copy(inverse);
    this.shared.uSun.value.copy(this.sunDir).applyQuaternion(inverse);
    this.shared.uTime.value = time;
    this.stars.material.uniforms.uTime.value = time;
    for (const m of this.sky.centred) {
      m.material.uniforms.uCentre.value.copy(m.position).applyQuaternion(inverse);
      if (m.material.uniforms.uRingN) m.material.uniforms.uRingN.value.copy(this.sky.ringNormal).applyQuaternion(inverse);
    }
  }

  _paint(material, target) {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, new THREE.Camera());
    this.renderer.setRenderTarget(null);
    quad.geometry.dispose();
  }

  _surface(kind, colors, width = 2048) {
    const target = new THREE.WebGLRenderTarget(width, width / 2, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping,
      anisotropy: 8, depthBuffer: false,
    });
    // Stored as display colour and squared back when read, which spends the 8 bits better.
    this.surfacePaint[kind].uniforms.uCol.value = colors.map((x) => x.clone().convertLinearToSRGB());
    this._paint(this.surfacePaint[kind], target);
    return target.texture;
  }

  _make(def) {
    const group = new THREE.Group();
    const centred = [];
    const { shared } = this;
    const add = (mesh, order) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };

    // Nebula, painted into a cube so the sky costs one texture read.
    const cube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.skyPaint.uniforms.uCol.value = def.nebula;
    const painter = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyPaint);
    const paintScene = new THREE.Scene();
    paintScene.add(painter);
    new THREE.CubeCamera(0.1, 100, cube).update(this.renderer, paintScene);
    painter.geometry.dispose();
    const backdrop = add(new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), look('backdrop', { uSky: { value: cube.texture } })), -10);

    const sunDir = new THREE.Vector3(...def.sunDir).normalize();
    const sun = add(new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200), look('sun', { uCol: { value: def.sun } })), -8);
    sun.position.copy(sunDir).multiplyScalar(7800);
    sun.lookAt(0, 0, 0);

    const place = new THREE.Vector3(...def.planetDir).normalize().multiplyScalar(FAR);
    const tilt = new THREE.Euler(...def.tilt);
    const ringNormal = new THREE.Vector3(0, 1, 0).applyEuler(tilt);
    const body = (radius, kind, map, air) => new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), look('planet', {
      ...shared, uMap: { value: map }, uSunCol: { value: def.sun }, uAir: { value: air }, uLava: { value: def.colors[3] },
      uRingN: { value: new THREE.Vector3() }, uCentre: { value: new THREE.Vector3() }, uKind: { value: kind }, uRadius: { value: radius },
    }));
    const planet = add(body(def.planetSize, def.kind, this._surface(def.kind, def.colors), def.air), -6);
    planet.position.copy(place);
    planet.rotation.copy(tilt);
    centred.push(planet);

    const air = add(new THREE.Mesh(new THREE.SphereGeometry(def.planetSize * 1.18, 64, 48), look('air', { ...shared, uAir: { value: def.air }, uCentre: { value: new THREE.Vector3() }, uRadius: { value: def.planetSize } })), -7);
    air.position.copy(place);
    centred.push(air);

    if (def.rings) {
      const ring = add(new THREE.Mesh(new THREE.RingGeometry(def.planetSize * 1.34, def.planetSize * 2.28, 160, 1), look('ring', { ...shared, uSunCol: { value: def.sun }, uCentre: { value: new THREE.Vector3() }, uA: { value: c('#ffe9cf') }, uB: { value: c('#b9785c') }, uRadius: { value: def.planetSize } })), -5);
      ring.position.copy(place);
      ring.quaternion.setFromEuler(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
      centred.push(ring);
    }

    const dust = (this.dust ??= this._surface(1, ['#8f8a86', '#5d5856', '#c9c4bd', '#8f8a86'].map(c), 1024));
    for (const [dir, size, tint] of def.moons) {
      const moon = add(body(size, 1, dust, c(tint).multiplyScalar(0.25)), -6);
      moon.material.uniforms.uLava.value = c('#000');
      moon.material.uniforms.uSunCol.value = def.sun.clone().multiply(c(tint)).multiplyScalar(1.7);
      moon.position.set(...dir).normalize().multiplyScalar(FAR * 0.8);
      moon.rotation.set(size, size * 2, 0);
      centred.push(moon);
    }

    // What the metal and glass reflect: this same view. The sun is left to the directional light,
    // which gives it a proper small highlight instead of a big soft disc.
    const envScene = new THREE.Scene();
    sun.visible = false;
    envScene.add(group);
    const sunWas = shared.uSun.value.clone();
    shared.uSun.value.copy(sunDir);
    centred.forEach((m) => {
      m.material.uniforms.uCentre.value.copy(m.position);
      m.material.uniforms.uRingN?.value.copy(ringNormal);
    });
    const env = this.pmrem.fromScene(envScene, 0, 1, 20000).texture;
    sun.visible = true;
    shared.uSun.value.copy(sunWas); // another sky may be on show
    return { def, group, centred, ringNormal, env, cube: cube.texture, backdrop };
  }

  _stars() {
    const n = 5200;
    let a = 4243;
    const rand = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const band = new THREE.Vector3(0.35, 0.86, -0.36).normalize();
    const v = new THREE.Vector3();
    const tints = ['#bcd2ff', '#ffffff', '#fff1d6', '#ffd2ae', '#dfe9ff'].map(c);
    for (let i = 0; i < n; i++) {
      do v.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      while (v.length() > 1 || v.length() < 0.05 || (i % 2 && Math.abs(v.clone().normalize().dot(band)) > 0.32 * rand()));
      v.normalize().multiplyScalar(8500).toArray(pos, i * 3);
      const big = rand() ** 9;
      size[i] = 1.1 + big * 3.4 + rand() * 0.7;
      tints[Math.floor(rand() * tints.length)].clone().multiplyScalar(0.35 + rand() * 0.5 + big * 5).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uDpr: { value: 1 } },
      vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float uTime, uDpr; varying vec3 vC;
        void main() { vC = aCol * (0.82 + 0.18 * sin(uTime * (1.0 + aSize) + position.x)); gl_PointSize = aSize * uDpr * 1.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * smoothstep(1.0, 0.1, r), 1.0); }`,
    }));
    m.frustumCulled = false;
    m.renderOrder = -9;
    return m;
  }
}
