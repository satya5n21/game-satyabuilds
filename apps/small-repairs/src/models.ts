import * as THREE from 'three'
import { random } from './world'

export const AMBER = 0xffae3d
export const BONE = 0xf3eadb

/** Shared by every stone: how hot the cracks glow, and a brief flash when struck. */
export const heat = { uHeat: { value: 0.3 }, uHit: { value: 0 }, uTime: { value: 0 } }

export function basalt(color: number) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.08, flatShading: true, vertexColors: true })
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, heat)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float seed; varying vec3 vStone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = position + seed;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vStone; uniform float uHeat, uHit, uTime;
        float h3(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .6 + .5 * n3(vStone * 7.) + .35 * n3(vStone * 19.);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float vein = n3(vStone * 1.15) + .45 * n3(vStone * 2.9) + .3 * n3(vStone * 8.);
        float crack = 1. - smoothstep(.0, .03, abs(vein - .86));
        float open = smoothstep(.62 - uHeat * .3, .72 - uHeat * .3, n3(vStone * .8 + 5.));
        totalEmissiveRadiance += vec3(1., .2, .025) * crack * open * (1.3 + uHeat * 2.6) * (.8 + .2 * sin(uTime * 3. + vStone.y * 2.));
        totalEmissiveRadiance += vec3(.9, .72, .55) * uHit;`)
  }
  return m
}

let seeds = 0
/** A broken block: a box with worn corners, uneven faces and salt dust on top. */
export function rock(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0, taper = 0) {
  const seed = ++seeds * 3.7
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4).toNonIndexed()
  const p = g.attributes.position
  const v = new THREE.Vector3(), round = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    round.copy(v).normalize().multiplyScalar(0.66)
    v.lerp(round, 0.26)
    const n = Math.sin(v.x * 6.1 + seed) * Math.sin(v.y * 5.3 + seed * 1.7) + 0.6 * Math.sin(v.z * 7.7 + seed * 0.6 + v.x * 4)
    v.multiplyScalar(1 + n * 0.075)
    const k = 1 - taper * (v.y + 0.5)
    p.setXYZ(i, v.x * w * k, v.y * h, v.z * d * k)
  }
  g.computeVertexNormals()
  const normal = g.attributes.normal, colors = new Float32Array(p.count * 3), tag = new Float32Array(p.count).fill(seed)
  for (let i = 0; i < p.count; i++) {
    const dust = Math.max(0, normal.getY(i) - 0.55) * 1.5
    colors.set([1 + dust * 2.2, 1 + dust * 1.9, 1 + dust * 1.9], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('seed', new THREE.BufferAttribute(tag, 1))
  const mesh = new THREE.Mesh(g, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function halo(map: THREE.Texture, color: number, size: number, opacity: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, opacity, fog: false }))
  s.scale.setScalar(size)
  return s
}

/** Dents and scratches, so the brass does not look like plastic. */
function hammered() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!, roll = random(4)
  g.fillStyle = '#808080'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 520; i++) {
    const x = roll() * 256, y = roll() * 256, r = 5 + roll() * 11
    const f = g.createRadialGradient(x, y, 0, x, y, r)
    f.addColorStop(0, `rgba(${roll() < 0.5 ? '40,40,40' : '210,210,210'},.22)`)
    f.addColorStop(1, 'rgba(128,128,128,0)')
    g.fillStyle = f
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3, 1.5)
  return t
}

export function createPim(glow: THREE.Texture) {
  const bump = hammered()
  const metal = (color: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, bumpMap: bump, bumpScale: 1.2, envMapIntensity: 2 })
  const brass = metal(0xe0a044, 0.27), copper = metal(0xb8643c, 0.38), steel = metal(0xeeeaf0, 0.36)
  const iron = new THREE.MeshStandardMaterial({ color: 0x3b3440, metalness: 0.6, roughness: 0.6 })
  const tin = new THREE.MeshStandardMaterial({ color: 0xa8402f, metalness: 0.35, roughness: 0.5, bumpMap: bump, bumpScale: 0.6 })
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
  const pim = new THREE.Group(), kettle = new THREE.Group()
  const profile = [[0, 0.27], [0.34, 0.27], [0.45, 0.31], [0.52, 0.42], [0.53, 0.56], [0.48, 0.75], [0.39, 0.93], [0.31, 1.03], [0.3, 1.07]]
  add(kettle, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 36), brass)
  add(kettle, new THREE.TorusGeometry(0.51, 0.025, 8, 36), copper, 0, 0.42).rotation.x = Math.PI / 2
  add(kettle, new THREE.TorusGeometry(0.31, 0.035, 8, 30), copper, 0, 1.06).rotation.x = Math.PI / 2
  const lid = new THREE.Group()
  lid.position.y = 1.07
  add(lid, new THREE.SphereGeometry(0.3, 24, 10, 0, 6.3, 0, Math.PI / 2), brass).scale.y = 0.42
  add(lid, new THREE.SphereGeometry(0.07, 12, 8), copper, 0, 0.17)
  kettle.add(lid)
  // The carrying handle folds back over the lid like a quiff.
  const handle = add(kettle, new THREE.TorusGeometry(0.37, 0.028, 8, 24, Math.PI), iron, 0, 0.98, -0.03)
  handle.rotation.x = -0.45
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283
    add(kettle, new THREE.SphereGeometry(0.022, 6, 5), copper, Math.sin(a) * 0.535, 0.5, Math.cos(a) * 0.535)
  }
  const spoutPath = new THREE.CatmullRomCurve3([[0, 0.5, 0.42], [0, 0.55, 0.66], [0, 0.72, 0.78], [0, 0.83, 0.9]].map(p => new THREE.Vector3(...p as [number, number, number])))
  add(kettle, new THREE.TubeGeometry(spoutPath, 14, 0.075, 10), brass)
  add(kettle, new THREE.TorusGeometry(0.08, 0.02, 6, 14), copper, 0, 0.84, 0.91).rotation.x = 0.8
  add(kettle, new THREE.CylinderGeometry(0.17, 0.19, 0.1, 20), copper, 0, 0.86, 0.38).rotation.x = Math.PI / 2 - 0.3
  const eye = add(kettle, new THREE.SphereGeometry(0.135, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffa53a, emissiveIntensity: 2.2 }), 0, 0.875, 0.41)
  const eyeGlow = halo(glow, AMBER, 1.1, 0.5)
  eyeGlow.position.set(0, 0.88, 0.55)
  kettle.add(eyeGlow)
  const box = new THREE.Group()
  box.position.set(0, 0.7, -0.6)
  add(box, new THREE.BoxGeometry(0.66, 0.34, 0.27), tin, 0, -0.04)
  add(box, new THREE.CylinderGeometry(0.135, 0.135, 0.66, 16, 1, false, 0, Math.PI), tin, 0, 0.13).rotation.set(0, 0, Math.PI / 2)
  add(box, new THREE.TorusGeometry(0.11, 0.018, 6, 14, Math.PI), iron, 0, 0.26)
  for (const x of [-0.2, 0.2]) add(box, new THREE.BoxGeometry(0.07, 0.12, 0.03), steel, x, 0.1, -0.14)
  add(box, new THREE.BoxGeometry(0.69, 0.025, 0.29), iron, 0, 0.13)
  kettle.add(box)
  const legs = [-0.2, 0.2].map(x => {
    const leg = new THREE.Group()
    leg.position.set(x, 0.17, 0)
    add(leg, new THREE.CylinderGeometry(0.055, 0.055, 0.26, 10), iron, 0, 0.05)
    const foot = add(leg, new THREE.SphereGeometry(0.14, 14, 8, 0, 6.3, 0, Math.PI / 2), copper, 0, -0.16, 0.05)
    foot.scale.set(0.9, 0.85, 1.35)
    pim.add(leg)
    return leg
  })

  // One piece of forged steel: a shaft with an open jaw at the top and a ring at the bottom.
  const shape = new THREE.Shape()
  shape.moveTo(-0.055, 0)
  for (const [x, y] of [[-0.075, 1.72], [-0.25, 1.86], [-0.3, 2.1], [-0.2, 2.38], [-0.1, 2.32], [-0.13, 2.08], [0, 2, 0], [0.13, 2.08], [0.1, 2.32], [0.2, 2.38], [0.3, 2.1], [0.25, 1.86], [0.075, 1.72], [0.055, 0]]) shape.lineTo(x, y)
  const spanner = new THREE.Group()
  const forged = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 2 })
  add(spanner, forged, steel, 0, 0, -0.035)
  add(spanner, new THREE.TorusGeometry(0.12, 0.05, 8, 20), steel, 0, -0.12)
  add(spanner, new THREE.CylinderGeometry(0.085, 0.085, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x5b3327, roughness: 0.9 }), 0, 0.32)
  const grip = new THREE.Group()
  grip.position.set(0.58, 0.65, 0.1)
  grip.add(spanner)

  const umbrella = new THREE.Group()
  umbrella.position.y = 1.95
  const cloth = [0x4fa39a, 0xf0dfc4].map(color => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }))
  for (let i = 0; i < 10; i++) add(umbrella, new THREE.SphereGeometry(1.65, 5, 6, i * Math.PI / 5, Math.PI / 5, 0, 1.05), cloth[i % 2], 0, -0.85)
  add(umbrella, new THREE.CylinderGeometry(0.025, 0.025, 1.9, 8), iron, 0, -0.15)
  pim.add(kettle, grip, umbrella)
  return { pim, kettle, lid, legs, grip, umbrella, eye, eyeGlow }
}

export function createVorrok(glow: THREE.Texture) {
  const dark = basalt(0x3a3848), pale = basalt(0x57515f)
  const boss = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group()
  const loose = [
    rock(3.9, 2, 2.5, dark, 0, 5.6, 0, -0.12), rock(2.8, 1.35, 2, pale, 0, 3.95, 0.05), rock(2.2, 1.1, 1.7, dark, 0, 2.7, 0),
    rock(1.9, 1, 1.9, pale, -2.45, 6.55, 0, 0.15), rock(1.7, 0.85, 1.7, pale, 2.45, 6.4, 0, 0.15),
  ]
  // Tall slabs stand behind the head like a collar it chose for itself.
  const collar = [
    rock(1.25, 4.4, 0.6, dark, 0, 7.9, -1.5, 0.45), rock(1, 3.4, 0.55, pale, -1.45, 7.5, -1.3, 0.5), rock(0.95, 3, 0.55, dark, 1.4, 7.3, -1.3, 0.5),
  ]
  collar[1].rotation.z = 0.28
  collar[2].rotation.z = -0.3
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.24, 3.4, 9), new THREE.MeshBasicMaterial({ color: 0xff7a30 }))
  core.position.y = 4.2
  const coreGlow = halo(glow, 0xff6a2a, 5.5, 0.5)
  coreGlow.position.set(0, 4.3, 0.6)

  head.position.y = 7.9
  const ring = new THREE.Group()
  for (let i = 0; i < 9; i++) {
    const a = i / 11 * Math.PI * 2
    const part = rock(0.78 + (i % 3) * 0.1, 0.62, 0.7, i % 2 ? pale : dark, Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0)
    part.rotation.z = a + Math.PI / 2
    ring.add(part)
  }
  ring.rotation.z = 0.9
  const sunUniforms = { uTime: heat.uTime, uPower: { value: 1 } }
  const falseSun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 5), new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: 'varying vec3 vP, vN, vV; void main() { vP = position; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower; varying vec3 vP, vN, vV;
      void main() {
        vec3 p = vP * 5.;
        float n = sin(p.x + uTime + 2. * sin(p.y * 1.3 - uTime * .7)) * sin(p.z * 1.4 - uTime * .5 + sin(p.x * 1.7));
        n += .5 * sin(p.y * 3.1 + uTime * 1.6) * sin(p.x * 2.7 - uTime);
        float edge = pow(1. - max(0., dot(normalize(vN), normalize(vV))), 2.);
        vec3 col = mix(vec3(.75, .13, .02), vec3(1.5, .72, .2), smoothstep(-.7, .8, n)) + edge * vec3(.9, .4, .1);
        gl_FragColor = vec4(col * uPower, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  const sunGlow = halo(glow, 0xff8a3a, 6, 0.75)
  sunGlow.position.z = 0.3
  head.add(ring, falseSun, sunGlow)
  torso.add(...loose, ...collar, core, coreGlow, head)
  boss.add(torso, rock(1.35, 1.8, 1.9, dark, -1.15, 0.8, 0, 0.12), rock(1.35, 1.8, 1.9, dark, 1.15, 0.8, 0, 0.12))

  const arms = [-1, 1].map(side => {
    const fist = new THREE.Group()
    fist.add(rock(1.75, 1.45, 1.7, dark))
    for (let i = 0; i < 3; i++) fist.add(rock(0.52, 0.62, 0.75, pale, -0.56 + i * 0.56, -0.3, 0.92))
    fist.add(rock(0.5, 0.55, 0.9, pale, -side * 0.95, -0.15, 0.35))
    const parts: THREE.Object3D[] = [rock(1.05, 1.3, 1.05, pale), rock(1.2, 1.5, 1.2, dark, 0, 0, 0, -0.2), fist]
    return { side, parts, at: new THREE.Vector3(side * 3, 2.4, 0) }
  })
  return { boss, torso, head, ring, falseSun, sunUniforms, sunGlow, core, coreGlow, loose, collar, arms }
}
