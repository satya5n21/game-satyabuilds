import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/** Fewer polygons on phones. Set before any stone is made. */
export const quality = { small: false }
/** Shared by every stone: how hot the cracks glow, and a brief flash when struck. */
export const heat = { uHeat: { value: 0.3 }, uHit: { value: 0 }, uTime: { value: 0 } }

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function lattice(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const u = s(x - i), v = s(y - j), w = s(z - k)
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  const row = (b: number, c: number) => mix(lattice(i, j + b, k + c), lattice(i + 1, j + b, k + c), u)
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w)
}

/** One tiling picture of rough stone: slope in red and green, height in blue, broad patches in alpha. */
let picture: THREE.DataTexture | undefined
function stonePicture() {
  if (picture) return picture
  const n = 256, height = new Float32Array(n * n), data = new Uint8Array(n * n * 4)
  const tile = (x: number, y: number, f: number, layer: number) => {
    const wrap = (v: number) => ((v % f) + f) % f
    const gx = x / n * f, gy = y / n * f, i = Math.floor(gx), j = Math.floor(gy)
    const s = (t: number) => t * t * (3 - 2 * t), u = s(gx - i), v = s(gy - j)
    const at = (a: number, b: number) => lattice(wrap(i + a), wrap(j + b), layer)
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sum = 0, amp = 0.5
    for (let o = 0; o < 6; o++) {
      const v = tile(x, y, 4 * 2 ** o, o)
      sum += amp * (o < 3 ? 1 - Math.abs(v * 2 - 1) : v) // ridges first, grain on top
      amp *= 0.55
    }
    height[y * n + x] = sum
  }
  const at = (x: number, y: number) => height[((y + n) % n) * n + ((x + n) % n)]
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4
    data[o] = 128 + Math.max(-127, Math.min(127, (at(x + 1, y) - at(x - 1, y)) * 900))
    data[o + 1] = 128 + Math.max(-127, Math.min(127, (at(x, y + 1) - at(x, y - 1)) * 900))
    data[o + 2] = Math.max(0, Math.min(255, (at(x, y) - 0.25) * 300))
    data[o + 3] = tile(x, y, 3, 20) * 160 + tile(x, y, 7, 21) * 95
  }
  picture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  picture.wrapS = picture.wrapT = THREE.RepeatWrapping
  picture.magFilter = THREE.LinearFilter
  picture.minFilter = THREE.LinearMipmapLinearFilter
  picture.generateMipmaps = true
  picture.anisotropy = 8
  picture.needsUpdate = true
  return picture
}

/** Dark volcanic stone with real bumps, salt dust on its ledges and, if `lava`, molten light in straight fractures. */
export function basalt({ dark = 0x15151c, light = 0x6a6876, lava = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05, envMapIntensity: 0.9 })
  const own = { uStone: { value: stonePicture() }, uDark: { value: new THREE.Color(dark) }, uLight: { value: new THREE.Color(light) }, uLava: { value: lava } }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, heat, own)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aStone; varying vec3 vStone, vStoneN; varying float vCave;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = position + aStone.x; vStoneN = objectNormal; vCave = aStone.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vStone, vStoneN; varying float vCave;
        uniform mat3 normalMatrix; uniform sampler2D uStone; uniform vec3 uDark, uLight; uniform float uLava, uHeat, uHit, uTime;
        vec4 stoneAt(vec3 p, vec3 w) {
          vec4 x = texture2D(uStone, p.zy), y = texture2D(uStone, p.xz), z = texture2D(uStone, p.xy);
          x.xy = x.xy * 2. - 1.; y.xy = y.xy * 2. - 1.; z.xy = z.xy * 2. - 1.;
          return vec4(vec3(0., x.y, x.x) * w.x + vec3(y.x, 0., y.y) * w.y + vec3(z.x, z.y, 0.) * w.z, x.z * w.x + y.z * w.y + z.z * w.z);
        }
        vec3 cellAt(vec3 p) {
          p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }
        // How far this point is from the nearest fracture between two broken pieces.
        float fracture(vec3 p) {
          vec3 i = floor(p), f = fract(p); float a = 9., b = 9.;
          for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec3 g = vec3(x, y, z), d = g + cellAt(i + g) - f; float l = dot(d, d);
            if (l < a) { b = a; a = l; } else if (l < b) b = l;
          }
          return sqrt(b) - sqrt(a);
        }
        vec3 stoneN; float stoneRough, stoneGap, stonePatch;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 sN = normalize(vStoneN), sW = pow(abs(sN), vec3(4.)); sW /= sW.x + sW.y + sW.z;
        vec4 big = stoneAt(vStone * .42, sW), fine = stoneAt(vStone * 1.7 + .37, sW);
        vec3 slope = big.xyz + fine.xyz * .7;
        stoneN = normalize(sN - .85 * (slope - dot(slope, sN) * sN));
        stonePatch = dot(vec3(texture2D(uStone, vStone.zy * .09).a, texture2D(uStone, vStone.xz * .09).a, texture2D(uStone, vStone.xy * .09).a), sW);
        stoneGap = fracture(vStone * .82 + (big.xyz) * .16);
        float tone = clamp(big.w * .7 + fine.w * .5 - .15, 0., 1.);
        diffuseColor.rgb = mix(uDark, uLight, tone * tone) * (.65 + .7 * stonePatch) * mix(1., .35, vCave);
        diffuseColor.rgb *= mix(.3, 1., smoothstep(.0, .09, stoneGap));
        float dusty = smoothstep(.62, .92, stoneN.y + (fine.w - .5) * .5) * (1. - vCave);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .54, .56), dusty * .7);
        stoneRough = mix(mix(.42, .85, tone), .95, dusty);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = stoneRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix * stoneN) * faceDirection;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float open = smoothstep(.8 - uHeat * .75, .95 - uHeat * .75, stonePatch + .16 * sin(vStone.y * 1.3 + vStone.x));
        float pulse = .82 + .18 * sin(uTime * 2.6 + vStone.y * 1.7 + vStone.x);
        float thin = 1. - smoothstep(.006, .035, stoneGap), around = exp(-stoneGap * 13.);
        totalEmissiveRadiance += uLava * open * pulse * (vec3(1., .3, .055) * thin * (2.4 + uHeat * 4.) + vec3(.8, .09, .01) * around * (.25 + uHeat * .7));
        totalEmissiveRadiance += vec3(1., .72, .5) * uHit * (.3 + tone) * step(.01, uLava);`)
  }
  m.customProgramCacheKey = () => 'vorrok-stone'
  return m
}

let made = 0
function finish(g: THREE.BufferGeometry, cave: (x: number, y: number, z: number) => number, material: THREE.Material, x: number, y: number, z: number) {
  const p = g.attributes.position, tag = new Float32Array(p.count * 2), seed = ++made * 5.31
  for (let i = 0; i < p.count; i++) tag.set([seed, cave(p.getX(i), p.getY(i), p.getZ(i))], i * 2)
  g.setAttribute('aStone', new THREE.BufferAttribute(tag, 2))
  const mesh = new THREE.Mesh(g, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** A block broken off something bigger: sheared faces, chipped corners, layered sides. */
export function rock(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0, taper = 0, cuts = 13) {
  const roll = random(++made * 71), n = Math.max(6, Math.round((quality.small ? 9 : 17) * Math.min(1, 0.45 + Math.max(w, h, d) * 0.22)))
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(1, 1, 1, n, n, n)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g = mergeVertices(g, 1e-4)
  const planes = Array.from({ length: cuts }, () => {
    const a = new THREE.Vector3(roll() * 2 - 1, roll() * 2 - 1, roll() * 2 - 1).normalize()
    return { a, far: 0.5 * (Math.abs(a.x) + Math.abs(a.y) + Math.abs(a.z)) * (0.66 + roll() * 0.22) }
  })
  const p = g.attributes.position, v = new THREE.Vector3(), o = roll() * 90
  const lump = (a: number, b: number, c: number) => noise(a * 1.5 + o, b * 1.5, c * 1.5) - 0.5
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const { a, far } of planes) { const over = v.dot(a) - far; if (over > 0) v.addScaledVector(a, -over) }
    const k = 1 - taper * (v.y + 0.5)
    v.set(v.x * w * k, v.y * h, v.z * d * k)
    const layer = Math.abs((v.y * 2.1 + noise(v.x + o, v.y, v.z) * 0.9) % 1)
    const out = 1 + lump(v.x, v.y, v.z) * 0.13 + (noise(v.x * 5 + o, v.y * 5, v.z * 5) - 0.5) * 0.05 - (layer < 0.14 ? 0.035 : 0)
    p.setXYZ(i, v.x * out, v.y * (1 + (out - 1) * 0.5), v.z * out)
  }
  g.computeVertexNormals()
  return finish(g, (a, b, c) => Math.max(0, Math.min(1, -lump(a, b, c) * 3)), material, x, y, z)
}

/** One six-sided column, the way cooling basalt really splits. */
export function column(r: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, sharp = 0.4) {
  const roll = random(++made * 53), rings = 5
  let g: THREE.BufferGeometry = new THREE.CylinderGeometry(r, r * 1.08, h, 6, rings)
  g.deleteAttribute('uv')
  const p = g.attributes.position, lean = roll() * 6.28, wide = Array.from({ length: rings + 1 }, () => 0.93 + roll() * 0.13)
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = wide[Math.round((b / h + 0.5) * rings)]
    const tip = b > h * 0.49 ? (Math.sin(lean) * a + Math.cos(lean) * c) * sharp * 2 : 0
    p.setXYZ(i, a * k, b + tip, c * k)
  }
  g = g.toNonIndexed()
  g.computeVertexNormals()
  return finish(g, (_a, b) => Math.max(0, -b / h) * 0.7, material, x, y, z)
}

/** Joins stones that always move together into one mesh. */
export function join(parts: THREE.Mesh[], material: THREE.Material) {
  const mesh = new THREE.Mesh(mergeGeometries(parts.map(part => {
    part.updateMatrix()
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry
    return g.applyMatrix4(part.matrix)
  })), material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
