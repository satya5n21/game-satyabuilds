// The land around the river: shaded terrain, pine trees, reeds, three stone bridges and fireflies.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  RedFormat,
  ShaderMaterial,
  TorusGeometry,
  UnsignedByteType,
  Vector4,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL } from './lights.js';
import { mulberry32 } from './rng.js';
import {
  BRIDGES,
  DECK_Y,
  WORLD_MAX_Z,
  WORLD_MIN_Z,
  WORLD_W,
  centerSlope,
  riverCenter,
  riverHalfWidth,
  riverTangent,
  signedLateral,
  terrainHeight,
} from './river.js';

const WORLD_L = WORLD_MAX_Z - WORLD_MIN_Z;

/** A low-resolution height map the water shader reads to fade out and foam along the banks. */
export function buildShoreTexture() {
  const cell = 1.5;
  const w = Math.ceil(WORLD_W / cell);
  const h = Math.ceil(WORLD_L / cell);
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const z = WORLD_MIN_Z + ((j + 0.5) / h) * WORLD_L;
    for (let i = 0; i < w; i++) {
      const x = -WORLD_W / 2 + ((i + 0.5) / w) * WORLD_W;
      const v = (terrainHeight(x, z) + 6) / 12;
      data[j * w + i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
    }
  }
  const texture = new DataTexture(data, w, h, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function buildTerrain(field) {
  const segX = 244;
  const segZ = 622;
  const geometry = new PlaneGeometry(WORLD_W, WORLD_L, segX, segZ);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, (WORLD_MAX_Z + WORLD_MIN_Z) / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
  geometry.computeVertexNormals();

  const material = new ShaderMaterial({
    uniforms: { ...field },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${LIGHT_GLSL}
      varying vec3 vWorld;
      varying vec3 vNormal;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vNormal);
        float h = vWorld.y;
        float g = n2(vWorld.xz * 0.35) * 0.5 + n2(vWorld.xz * 1.9) * 0.3 + n2(vWorld.xz * 7.0) * 0.2;
        vec3 grass = mix(vec3(0.020, 0.036, 0.030), vec3(0.045, 0.070, 0.045), g);
        vec3 mud = vec3(0.040, 0.034, 0.030);
        vec3 stone = vec3(0.07, 0.075, 0.085);
        vec3 albedo = mix(mud, grass, smoothstep(-0.3, 0.9, h));
        albedo = mix(albedo, stone, smoothstep(0.55, 0.2, n.y) * 0.8);
        albedo = mix(albedo, vec3(0.08, 0.085, 0.09), smoothstep(8.0, 16.0, h) * 0.5);

        vec3 light = vec3(0.030, 0.042, 0.075) * (0.6 + 0.4 * n.y);
        light += vec3(0.10, 0.14, 0.26) * max(dot(n, uMoonDir), 0.0);
        vec3 warm = vec3(1.0, 0.60, 0.25);
        for (int i = 0; i < MAX_LIGHTS; i++) {
          if (i >= uLightCount) break;
          vec4 L = uLights[i];
          vec3 d = L.xyz - vWorld;
          float d2 = dot(d, d);
          float att = L.w / (1.0 + d2 * 0.035);
          light += warm * max(dot(n, d * inversesqrt(d2)), 0.0) * att * 0.9;
        }
        vec3 col = albedo * light;

        float dist = length(cameraPosition - vWorld);
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function buildTrees() {
  const rng = mulberry32(7);
  const cones = [
    new ConeGeometry(1.7, 3.4, 7).translate(0, 2.0, 0),
    new ConeGeometry(1.3, 3.0, 7).translate(0, 3.9, 0),
    new ConeGeometry(0.9, 2.6, 7).translate(0, 5.6, 0),
    new CylinderGeometry(0.18, 0.26, 1.2, 5).translate(0, 0.6, 0),
  ];
  const geometry = mergeGeometries(cones);
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });

  const spots = [];
  for (let z = WORLD_MAX_Z - 14; z > WORLD_MIN_Z + 6; z -= 5.2) {
    for (let x = -WORLD_W / 2 + 6; x < WORLD_W / 2 - 6; x += 5.2) {
      const tx = x + (rng() - 0.5) * 4.6;
      const tz = z + (rng() - 0.5) * 4.6;
      const lat = Math.abs(signedLateral(tx, tz));
      const w = riverHalfWidth(tz);
      if (lat < w + 4.5) continue;
      const h = terrainHeight(tx, tz);
      if (h < 0.9 || h > 14) continue;
      if (BRIDGES.some((zb) => Math.abs(tz - zb) < 9 && lat < w + 20)) continue;
      // Leave clearings so the banks do not look like a wall.
      const clearing = Math.sin(tx * 0.043 + tz * 0.021) * Math.sin(tz * 0.037 - tx * 0.017);
      if (clearing > 0.55 && rng() < 0.85) continue;
      if (rng() < 0.18) continue;
      spots.push({ x: tx, z: tz, h, s: 0.8 + rng() * 1.1 + (lat - w) * 0.004 });
    }
  }

  const mesh = new InstancedMesh(geometry, material, spots.length);
  const m = new Matrix4();
  const c = new Color();
  const rot = new Object3D();
  spots.forEach((s, i) => {
    rot.position.set(s.x, s.h - 0.15, s.z);
    rot.rotation.set(0, rng() * 6.28, 0);
    rot.scale.set(s.s * (0.85 + rng() * 0.3), s.s * (0.9 + rng() * 0.4), s.s * (0.85 + rng() * 0.3));
    rot.updateMatrix();
    m.copy(rot.matrix);
    mesh.setMatrixAt(i, m);
    c.setRGB(0.05 + rng() * 0.03, 0.12 + rng() * 0.08, 0.1 + rng() * 0.06);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function buildReeds() {
  const rng = mulberry32(21);
  const geometry = new ConeGeometry(0.05, 1.7, 4).translate(0, 0.85, 0);
  const material = new MeshStandardMaterial({ color: 0x2c4a30, roughness: 1 });
  const spots = [];
  for (let z = WORLD_MAX_Z - 12; z > WORLD_MIN_Z + 12; z -= 0.7) {
    if (z < -1000) break;
    const w = riverHalfWidth(z);
    for (const side of [-1, 1]) {
      if (rng() < 0.35) continue;
      const lat = w + (rng() - 0.55) * 2.6;
      const x = riverCenter(z) + side * lat * Math.sqrt(1 + centerSlope(z) ** 2);
      const h = terrainHeight(x, z);
      if (h < -0.55 || h > 0.45) continue;
      const clump = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < clump; k++) {
        spots.push({ x: x + (rng() - 0.5) * 0.7, z: z + (rng() - 0.5) * 0.7, h, s: 0.6 + rng() * 1.1 });
      }
    }
  }
  const mesh = new InstancedMesh(geometry, material, spots.length);
  const dummy = new Object3D();
  spots.forEach((s, i) => {
    dummy.position.set(s.x, s.h - 0.1, s.z);
    dummy.rotation.set((rng() - 0.5) * 0.35, rng() * 6.28, (rng() - 0.5) * 0.35);
    dummy.scale.set(1, s.s, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function buildBridges() {
  const group = new Group();
  const lights = [];
  const stone = new MeshStandardMaterial({ color: 0x4a505c, roughness: 1 });
  const wood = new MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 });
  const lampMaterial = new MeshBasicMaterial({ color: new Color(2.2, 1.25, 0.45), toneMapped: true });
  const lampGeometry = new BoxGeometry(0.28, 0.4, 0.28);

  for (const zb of BRIDGES) {
    const w = riverHalfWidth(zb);
    const span = 2 * (w + 12);
    const bridge = new Group();

    const deck = new Mesh(new BoxGeometry(span, 0.6, 3.4), stone);
    deck.position.y = DECK_Y;
    bridge.add(deck);

    // Half-round arch under the deck, tall enough to row beneath.
    const R = w + 1.4;
    const arch = new Mesh(new TorusGeometry(R, 0.45, 8, 40, Math.PI), stone);
    arch.scale.set(1, (DECK_Y - 0.3) / R, 1);
    bridge.add(arch);

    for (const side of [-1, 1]) {
      const rail = new Mesh(new BoxGeometry(span, 0.5, 0.2), wood);
      rail.position.set(0, DECK_Y + 0.55, side * 1.6);
      bridge.add(rail);
      for (let x = -span / 2 + 1.5; x <= span / 2 - 1.4; x += 3) {
        const post = new Mesh(new BoxGeometry(0.2, 1.1, 0.2), wood);
        post.position.set(x, DECK_Y + 0.5, side * 1.6);
        bridge.add(post);
        const lamp = new Mesh(lampGeometry, lampMaterial);
        lamp.position.set(x, DECK_Y + 1.35, side * 1.6);
        bridge.add(lamp);
      }
    }

    const t = riverTangent(zb);
    // Local +X must run across the river, perpendicular to the current.
    const px = -t.z;
    const pz = t.x;
    bridge.rotation.y = Math.atan2(-pz, px);
    bridge.position.set(riverCenter(zb), 0, zb);
    group.add(bridge);

    for (const off of [-w * 0.5, w * 0.5]) {
      lights.push(new Vector4(riverCenter(zb) + px * off, DECK_Y - 0.5, zb + pz * off, 0.9));
    }
  }
  return { group, lights };
}

function buildFireflies() {
  const rng = mulberry32(99);
  const count = 520;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const z = -rng() * 1020;
    const w = riverHalfWidth(z);
    const side = rng() < 0.5 ? -1 : 1;
    const lat = w + 1 + Math.pow(rng(), 1.6) * 30;
    positions[i * 3] = riverCenter(z) + side * lat;
    positions[i * 3 + 1] = 0.6 + rng() * 3.2;
    positions[i * 3 + 2] = z;
    seeds[i] = rng() * 100;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime;
      uniform float uPixel;
      varying float vBlink;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.31 + seed) * 1.6;
        p.y += sin(uTime * 0.47 + seed * 1.7) * 0.5;
        p.z += cos(uTime * 0.27 + seed * 2.3) * 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float b = sin(uTime * (0.8 + fract(seed) * 0.9) + seed * 5.0);
        vBlink = pow(max(b, 0.0), 3.0);
        gl_PointSize = uPixel * (70.0 + 50.0 * vBlink) / max(-mv.z, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vBlink;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        a *= a;
        gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * a * vBlink * 1.4, 1.0);
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

export class World {
  constructor(field) {
    this.group = new Group();
    this.terrain = buildTerrain(field);
    this.group.add(this.terrain);
    this.group.add(buildTrees());
    this.group.add(buildReeds());
    const bridges = buildBridges();
    this.group.add(bridges.group);
    this.bridgeLights = bridges.lights;
    this.fireflies = buildFireflies();
    this.group.add(this.fireflies);
    this.shore = buildShoreTexture();
  }

  update(time, pixelRatio) {
    this.fireflies.material.uniforms.uTime.value = time;
    this.fireflies.material.uniforms.uPixel.value = pixelRatio;
  }
}
