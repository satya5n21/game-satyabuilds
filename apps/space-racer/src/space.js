// The Earth (procedural shader: oceans, continents, ice, city lights), clouds, the atmosphere
// limb, the Moon, the Sun with lens flare, stars, the Milky Way and a faint nebula backdrop.
import * as THREE from 'three';
import { Lensflare, LensflareElement } from 'three/examples/jsm/objects/Lensflare.js';
import { NOISE_GLSL } from './noise.js';

export const EARTH_RADIUS = 1000;
export const SUN_DIR = new THREE.Vector3(0.78, 0.34, 0.52).normalize();

const earthVert = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
void main(){
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const earthFrag = /* glsl */ `
uniform vec3 sunDir;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vObj);
  float cont = fbm7(p * 1.35 + vec3(3.1, 1.2, 0.4));
  float detail = fbm5(p * 6.5 + 4.0);
  float h = cont + 0.16 * detail;
  float lat = abs(p.y);
  float landMask = smoothstep(0.045, 0.07, h);

  float depth = clamp((0.06 - h) * 2.6, 0.0, 1.0);
  vec3 ocean = mix(vec3(0.03, 0.2, 0.33), vec3(0.004, 0.025, 0.09), depth);

  float moist = fbm3(p * 3.1 + 11.0) * 0.5 + 0.5;
  float desertBand = exp(-pow((lat - 0.3) / 0.13, 2.0));
  vec3 green = mix(vec3(0.05, 0.14, 0.04), vec3(0.16, 0.22, 0.07), detail * 0.5 + 0.5);
  vec3 desert = mix(vec3(0.52, 0.4, 0.24), vec3(0.62, 0.5, 0.33), detail * 0.5 + 0.5);
  vec3 land = mix(green, desert, clamp(desertBand * 1.4 - moist * 0.9 + 0.15, 0.0, 1.0));
  float mount = smoothstep(0.24, 0.42, h);
  land = mix(land, vec3(0.3, 0.27, 0.24), mount * 0.7);
  land = mix(land, vec3(0.92), smoothstep(0.4, 0.52, h) * 0.85);
  vec3 col = mix(ocean, land, landMask);
  float ice = smoothstep(0.8, 0.88, lat + detail * 0.08);
  col = mix(col, vec3(0.9, 0.94, 1.0), ice);

  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition - vPosW);
  float ndl = dot(n, sunDir);
  float day = smoothstep(-0.1, 0.22, ndl);
  vec3 lit = col * (max(ndl, 0.0) * 1.7 + 0.015);

  vec3 hdir = normalize(sunDir + v);
  float water = (1.0 - landMask) * (1.0 - ice);
  float spec = pow(max(dot(n, hdir), 0.0), 70.0) * 1.8 + pow(max(dot(n, hdir), 0.0), 8.0) * 0.08;
  lit += vec3(1.0, 0.88, 0.7) * spec * water * smoothstep(0.0, 0.1, ndl);

  float cityN = fbm3(p * 70.0) * 0.5 + 0.5;
  float cluster = fbm3(p * 5.0 + 2.0) * 0.5 + 0.5;
  float coast = 1.0 - smoothstep(0.07, 0.2, h);
  float city = landMask * (1.0 - ice) * (1.0 - mount) * smoothstep(0.66, 0.9, cityN + coast * 0.12);
  city *= smoothstep(0.52, 0.72, cluster);
  vec3 night = vec3(1.0, 0.62, 0.3) * city * 1.6 * (1.0 - day);

  float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  float term = smoothstep(0.35, -0.05, ndl) * smoothstep(-0.3, 0.02, ndl);
  vec3 atm = mix(vec3(0.28, 0.52, 1.0), vec3(1.0, 0.45, 0.2), term);
  lit = mix(lit, atm * (0.25 + max(ndl, 0.0)), fres * smoothstep(-0.25, 0.25, ndl) * 0.85);
  lit += vec3(0.02, 0.05, 0.12) * day * 0.6;

  gl_FragColor = vec4(lit + night, 1.0);
}`;

const cloudFrag = /* glsl */ `
uniform vec3 sunDir;
uniform float time;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vObj);
  vec3 q = p * 2.2;
  q += 0.45 * vec3(snoise(p * 1.7 + time * 0.01), snoise(p * 1.7 + 5.2), snoise(p * 1.7 - 3.1));
  float c = fbm7(q + vec3(time * 0.004, 0.0, 0.0));
  float band = 0.75 + 0.25 * cos(p.y * 9.0);
  float a = smoothstep(0.02, 0.42, c * band) * 0.9;
  vec3 n = normalize(vNormalW);
  float ndl = dot(n, sunDir);
  float term = smoothstep(0.3, -0.05, ndl) * smoothstep(-0.25, 0.05, ndl);
  vec3 col = mix(vec3(1.0), vec3(1.0, 0.55, 0.3), term) * (max(ndl, 0.0) * 1.6 + 0.012);
  gl_FragColor = vec4(col, a);
}`;

const atmoVert = /* glsl */ `
varying vec3 vPosW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// For each view ray through the shell, find its closest approach to the planet centre and
// shade by an exponential density at that altitude. Cheap, and gives a convincing limb glow.
const atmoFrag = /* glsl */ `
uniform vec3 sunDir;
uniform float radius;
varying vec3 vPosW;
void main(){
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vPosW - ro);
  float tca = max(-dot(ro, rd), 0.0);
  vec3 cp = ro + rd * tca;
  float h = length(cp);
  float dens = exp(-max(h - radius, 0.0) / 26.0) + 0.25 * exp(-max(h - radius, 0.0) / 90.0);
  vec3 sp = normalize(cp);
  float sun = dot(sp, sunDir);
  float dayf = smoothstep(-0.32, 0.2, sun);
  vec3 col = mix(vec3(1.0, 0.42, 0.16), vec3(0.32, 0.6, 1.0), smoothstep(-0.08, 0.35, sun));
  float mie = pow(max(dot(rd, sunDir), 0.0), 10.0);
  gl_FragColor = vec4(col * dens * dayf * (0.9 + mie * 2.5), 1.0);
}`;

const moonFrag = /* glsl */ `
uniform vec3 sunDir;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vObj);
  float maria = smoothstep(0.0, 0.25, fbm5(p * 1.8 + 2.0));
  float crater = pow(abs(snoise(p * 9.0)), 0.5) * 0.25 + fbm3(p * 22.0) * 0.12;
  vec3 col = mix(vec3(0.62, 0.6, 0.57), vec3(0.3, 0.3, 0.31), maria) * (0.85 + crater);
  float ndl = max(dot(normalize(vNormalW), sunDir), 0.0);
  gl_FragColor = vec4(col * (ndl * 1.6 + 0.004), 1.0);
}`;

function glowTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(160,220,255,0.35)');
  grad.addColorStop(0.65, 'rgba(255,170,120,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function makeStars(rng) {
  const N = 9000;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const bandN = new THREE.Vector3(0.25, 0.9, -0.36).normalize();
  const v = new THREE.Vector3();
  const tints = [
    [0.7, 0.8, 1.0], [1.0, 1.0, 1.0], [1.0, 0.92, 0.8], [1.0, 0.78, 0.6], [0.8, 0.88, 1.0],
  ];
  for (let i = 0; i < N; i++) {
    const milky = i > N * 0.45;
    for (;;) {
      v.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
      const l = v.length();
      if (l < 0.05 || l > 1) continue;
      v.divideScalar(l);
      if (milky) {
        // Pull toward the galactic plane so a band forms.
        const d = v.dot(bandN);
        if (Math.abs(d) > 0.3 * Math.pow(rng(), 1.6)) continue;
      }
      break;
    }
    v.multiplyScalar(60000);
    pos.set([v.x, v.y, v.z], i * 3);
    const t = tints[Math.floor(rng() * tints.length)];
    const b = milky ? 0.25 + rng() * 0.45 : 0.4 + Math.pow(rng(), 3) * 1.8;
    col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    size[i] = milky ? 1.0 + rng() * 1.2 : 1.2 + Math.pow(rng(), 6) * 4.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, pr: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size; attribute vec3 color;
      uniform float time; uniform float pr;
      varying vec3 vCol;
      void main(){
        float tw = 0.75 + 0.25 * sin(time * (1.0 + fract(position.x * 0.013) * 3.0) + position.y);
        vCol = color * tw;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * pr;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(vCol * a * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -9;
  return { pts, mat, bandN };
}

function makeNebula(bandN) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { bandN: { value: bandN } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 bandN;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float b = exp(-pow(dot(d, bandN) / 0.22, 2.0));
        float n = fbm5(d * 3.0) * 0.5 + 0.5;
        float dust = smoothstep(0.45, 0.75, fbm5(d * 7.0 + 3.0) * 0.5 + 0.5);
        vec3 col = mix(vec3(0.05, 0.06, 0.16), vec3(0.2, 0.12, 0.26), n);
        col = mix(col, vec3(0.28, 0.22, 0.18), b * 0.5);
        float glow = b * (0.35 + n * 0.65) * (1.0 - dust * 0.75);
        float haze = smoothstep(0.55, 0.9, fbm3(d * 1.6 + 9.0) * 0.5 + 0.5) * 0.25;
        gl_FragColor = vec4(col * (glow * 0.22 + haze * 0.12), 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(70000, 48, 24), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

export function createSpace(scene, rng) {
  const group = new THREE.Group();
  scene.add(group);

  // ---- Earth ----
  const earthMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: earthVert,
    fragmentShader: earthFrag,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 192, 128), earthMat);
  earth.rotation.z = 0.41; // axial tilt
  group.add(earth);

  const cloudMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: SUN_DIR }, time: { value: 0 } },
    vertexShader: earthVert,
    fragmentShader: cloudFrag,
    transparent: true,
    depthWrite: false,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS + 9, 160, 100), cloudMat);
  clouds.rotation.z = 0.41;
  group.add(clouds);

  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS + 50, 128, 64),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: SUN_DIR }, radius: { value: EARTH_RADIUS } },
      vertexShader: atmoVert,
      fragmentShader: atmoFrag,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  group.add(atmo);

  // ---- Moon ----
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(270, 64, 32),
    new THREE.ShaderMaterial({ uniforms: { sunDir: { value: SUN_DIR } }, vertexShader: earthVert, fragmentShader: moonFrag }),
  );
  moon.position.set(-7200, 2600, -9800);
  group.add(moon);

  // ---- Sun ----
  const sunPos = SUN_DIR.clone().multiplyScalar(40000);
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([
        [0, 'rgba(255,255,255,1)'],
        [0.06, 'rgba(255,250,235,1)'],
        [0.12, 'rgba(255,220,160,0.55)'],
        [0.35, 'rgba(255,170,90,0.12)'],
        [1, 'rgba(255,140,60,0)'],
      ]),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      color: new THREE.Color(3, 2.8, 2.5),
    }),
  );
  sunGlow.scale.setScalar(5200);
  sunGlow.position.copy(sunPos);
  group.add(sunGlow);

  const flareLight = new THREE.PointLight(0xffffff, 0, 1);
  flareLight.position.copy(sunPos);
  const flareMain = glowTexture([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,240,210,0.6)'], [1, 'rgba(255,200,150,0)']], 128);
  const flareDot = glowTexture([[0, 'rgba(255,255,255,0.5)'], [0.6, 'rgba(180,220,255,0.15)'], [1, 'rgba(180,220,255,0)']], 64);
  const lensflare = new Lensflare();
  lensflare.addElement(new LensflareElement(flareMain, 380, 0, new THREE.Color(1, 0.95, 0.85)));
  lensflare.addElement(new LensflareElement(ringTexture(), 260, 0.0, new THREE.Color(0.8, 0.9, 1)));
  lensflare.addElement(new LensflareElement(flareDot, 60, 0.45, new THREE.Color(0.6, 0.8, 1)));
  lensflare.addElement(new LensflareElement(flareDot, 110, 0.65, new THREE.Color(1, 0.7, 0.5)));
  lensflare.addElement(new LensflareElement(flareDot, 40, 0.85, new THREE.Color(0.5, 1, 0.8)));
  lensflare.addElement(new LensflareElement(ringTexture(), 180, 1.05, new THREE.Color(0.7, 0.8, 1)));
  flareLight.add(lensflare);
  group.add(flareLight);

  // ---- Sky ----
  const stars = makeStars(rng);
  group.add(stars.pts);
  group.add(makeNebula(stars.bandN));

  // ---- Lights ----
  const sun = new THREE.DirectionalLight(0xfff4e6, 3.2);
  sun.position.copy(SUN_DIR).multiplyScalar(5000);
  scene.add(sun);
  scene.add(sun.target);

  const earthshine = new THREE.DirectionalLight(0x5d8ad6, 0.8);
  earthshine.position.set(0, 0, 0);
  scene.add(earthshine);
  scene.add(earthshine.target);

  scene.add(new THREE.AmbientLight(0x22324d, 0.6));

  const tmp = new THREE.Vector3();

  return {
    earth,
    update(dt, time, focus, pixelRatio) {
      earth.rotation.y += dt * 0.0035;
      clouds.rotation.y += dt * 0.0048;
      cloudMat.uniforms.time.value = time;
      stars.mat.uniforms.time.value = time;
      stars.mat.uniforms.pr.value = pixelRatio;
      moon.rotation.y += dt * 0.002;
      // Light bouncing off the Earth: strong over the day side, gone over the night side.
      earthshine.target.position.copy(focus);
      tmp.copy(focus).normalize();
      earthshine.intensity = 0.15 + 1.1 * Math.max(0, tmp.dot(SUN_DIR) + 0.2);
    },
  };
}
