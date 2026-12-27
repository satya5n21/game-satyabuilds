import * as THREE from 'three'
import { basalt, column, heat, join, quality, random, rock } from './stone'

export const AMBER = 0xffae3d
export const BONE = 0xf3eadb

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
  // Tools that never quite fit, and a pressure gauge that is always a bit high.
  const wood = new THREE.MeshStandardMaterial({ color: 0xd59a45, roughness: 0.8 })
  add(box, new THREE.CylinderGeometry(0.035, 0.045, 0.24, 8), wood, 0.2, 0.36, 0.02).rotation.z = -0.3
  add(box, new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), steel, 0.13, 0.2, 0.02).rotation.z = -0.3
  add(box, new THREE.BoxGeometry(0.06, 0.42, 0.015), wood, -0.2, 0.32, 0.03).rotation.z = 0.22
  const dial = add(box, new THREE.CylinderGeometry(0.1, 0.1, 0.03, 20), copper, 0, -0.05, -0.15)
  dial.rotation.x = Math.PI / 2
  const face = add(box, new THREE.CircleGeometry(0.08, 20), new THREE.MeshStandardMaterial({ color: 0xfff0d2, emissive: 0xffc98a, emissiveIntensity: 0.7 }), 0, -0.05, -0.168)
  face.rotation.y = Math.PI
  add(box, new THREE.BoxGeometry(0.012, 0.07, 0.01), new THREE.MeshBasicMaterial({ color: 0xc0322a }), 0.018, -0.03, -0.174).rotation.z = 0.6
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

/** A disc of light that always faces the viewer, with flames licking off its edge. */
function corona(size: number) {
  const uniforms = { uTime: heat.uTime, uPower: { value: 1 }, uSize: { value: size } }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uSize; varying vec2 vAt;
      void main() { vAt = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); gl_Position = projectionMatrix * (c + vec4(position.xy * uSize, .5, 0.)); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower; varying vec2 vAt;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vAt); if (r > 1.) discard;
        vec2 dir = vAt / max(r, .001);
        float tongues = n(dir * 3.2 + vec2(uTime * .4, -uTime * .3) + r * 1.5) * .6 + n(dir * 9. - uTime * .7 + r * 4.) * .4;
        float flame = smoothstep(.2 + tongues * .55, .2, r) * smoothstep(.17, .25, r);
        float air = pow(1. - r, 3.) * .22;
        gl_FragColor = vec4((vec3(1.7, .5, .08) * flame * flame + vec3(1., .3, .08) * air) * uPower, 1.);
      }`,
  }))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

export function createVorrok() {
  const dark = basalt(), pale = basalt({ dark: 0x23212b, light: 0x8a8492, lava: 0.8 })
  const boss = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group()
  const tilt = (m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m }
  const roll = random(8)

  // The chest is a cracked keystone with two breastplates hanging in front of the fire.
  const chest = join([
    rock(3.3, 1.9, 1.9, dark, 0, 5.75, -0.35, -0.18, 16),
    tilt(rock(1.75, 1.7, 0.75, pale, -0.98, 5.75, 0.8, 0.1), 0.12, -0.24, 0.1), tilt(rock(1.75, 1.7, 0.75, dark, 0.98, 5.7, 0.8, 0.1), 0.12, 0.24, -0.1),
    tilt(rock(0.9, 0.62, 0.6, pale, -1.15, 6.75, 0.55), 0, 0, 0.3), tilt(rock(0.9, 0.62, 0.6, dark, 1.15, 6.72, 0.55), 0, 0, -0.3),
  ], dark)
  // The waist is only small stones held around a molten spine.
  const waist = join(Array.from({ length: 9 }, (_, i) => {
    const a = i / 9 * 6.283, low = i % 2
    return tilt(rock(0.85, 0.72, 0.6, low ? dark : pale, Math.sin(a) * (0.95 - low * 0.12), 4.3 - low * 0.62, Math.cos(a) * 0.72, 0.1, 9), 0, a, 0)
  }), pale)
  const hips = join([
    rock(2.3, 0.95, 1.5, dark, 0, 2.95, 0, 0.12), tilt(rock(0.9, 1.35, 0.42, pale, 0, 2.5, 0.78, -0.45), -0.1),
    tilt(rock(0.75, 1.05, 0.4, dark, -0.92, 2.6, 0.62, -0.35), -0.1, -0.4, 0.12), tilt(rock(0.75, 1.05, 0.4, pale, 0.92, 2.6, 0.62, -0.35), -0.1, 0.4, -0.12),
  ], dark)
  // Shoulders are bundles of basalt columns, broken off at different heights.
  const shoulder = (side: number) => join([
    rock(2.1, 1.05, 1.9, dark, side * 2.45, 6.35, 0, 0.12, 15),
    ...[[0, 0, 1.5], [0.46, 0.1, 1.05], [-0.42, 0.2, 1.15], [0.2, -0.46, 0.85], [-0.28, -0.42, 1.3], [0.72, -0.35, 0.6]].map(([x, z, h]) =>
      tilt(column(0.27, h, dark, side * (2.55 + x), 6.85 + h * 0.3, z, 0.5), 0, 0, -side * 0.32)),
  ], pale)
  const loose: THREE.Object3D[] = [chest, waist, hips, shoulder(-1), shoulder(1)]

  // A fan of tall columns stands behind the head: a throne it carries around.
  const collar = [0, -1, 1, -2, 2, -3, 3].map(i => {
    const h = 4.7 - Math.abs(i) * 0.72, g = new THREE.Group()
    g.add(join([column(0.36, h, dark, 0, h / 2, 0, 0.9), column(0.25, h * 0.72, dark, 0.4, h * 0.36, 0.14, 0.9), column(0.22, h * 0.5, dark, -0.36, h * 0.25, 0.18, 0.7)], i % 2 ? pale : dark))
    g.position.set(i * 0.52, 6 - Math.abs(i) * 0.12, -1.35 + Math.abs(i) * 0.1)
    g.rotation.z = -i * 0.21
    g.rotation.x = -0.1
    return g
  })

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 3.2, 12, 6), new THREE.MeshBasicMaterial({ color: 0xff7a30 }))
  core.position.y = 4.1
  const coreFire = corona(2.6)
  coreFire.mesh.position.set(0, 4.15, 0)

  head.position.y = 8.2
  const ring = new THREE.Group()
  const teeth: THREE.Mesh[] = []
  for (let i = 0; i < 12; i++) {
    const a = i / 14 * Math.PI * 2, long = 0.75 + roll() * 0.6 + (i % 3 === 0 ? 0.5 : 0)
    // Each splinter points out from the sun, so the ring reads as a broken crown.
    const part = rock(0.62, long, 0.62, dark, Math.cos(a) * (1.02 + long / 2), Math.sin(a) * (1.02 + long / 2), 0, 0.32, 9)
    part.rotation.z = a - Math.PI / 2
    teeth.push(part)
  }
  ring.add(join(teeth, dark))
  ring.rotation.z = 0.9
  const sunUniforms = { uTime: heat.uTime, uPower: { value: 1 } }
  const falseSun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 6), new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: 'varying vec3 vP, vN, vV; void main() { vP = position; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower; varying vec3 vP, vN, vV;
      float h(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 p = vP * 4.;
        vec3 q = p + 1.6 * vec3(n(p + uTime * .3), n(p.yzx - uTime * .25), n(p.zxy + 4.)) ;
        float f = abs(n(q * 1.3) * 2. - 1.) * .6 + abs(n(q * 3.1 + uTime * .2) * 2. - 1.) * .4;
        float face = max(0., dot(normalize(vN), normalize(vV)));
        // Dark crust drifts over white-hot seams.
        vec3 col = mix(vec3(2.6, 1.15, .28), vec3(.95, .2, .02), smoothstep(.04, .34, f));
        col = mix(col, vec3(.16, .014, .004), smoothstep(.36, .72, f));
        col += vec3(1.3, .4, .06) * pow(1. - face, 2.6);
        gl_FragColor = vec4(col * uPower, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  const sunFire = corona(3.4)
  const light = new THREE.PointLight(0xff7a30, 42, 14, 1.7)
  light.position.z = 1.3
  head.add(ring, falseSun, sunFire.mesh, light)
  torso.add(...loose, ...collar, core, coreFire.mesh, head)
  const leg = (side: number) => join([
    tilt(rock(1.05, 1.15, 1.1, pale, side * 0.95, 2.1, 0, 0.05), 0, 0, side * 0.12),
    tilt(rock(1.3, 1.25, 1.35, dark, side * 1.2, 1.05, 0.02, 0.2, 15), 0, side * 0.2, 0),
    rock(1.65, 0.62, 2.1, dark, side * 1.25, 0.26, 0.3, 0.2, 15),
    ...[-0.5, 0, 0.5].map(x => rock(0.46, 0.42, 0.7, pale, side * 1.25 + x, 0.18, 1.35, 0.15, 7)),
  ], dark)
  boss.add(torso, leg(-1), leg(1))

  const arms = [-1, 1].map(side => {
    const upper = join([rock(1, 1.35, 1, dark, 0, 0, 0, 0.05), tilt(rock(0.5, 0.9, 0.5, pale, side * 0.62, 0.1, 0.1, 0.2, 8), 0, 0, side * 0.2)], dark)
    // The forearm carries a broken sheaf of columns, like a gauntlet.
    const fore = join([
      rock(1.15, 1.5, 1.15, dark, 0, 0, 0, -0.22, 15),
      ...[[0.62, 0, 1.7], [0.45, 0.42, 1.25], [0.45, -0.42, 1.4], [0.85, 0.25, 0.95]].map(([x, z, h]) => column(0.21, h, dark, side * x, 0.25, z, 0.7)),
    ], pale)
    const fist = join([
      rock(1.7, 1.25, 1.35, dark, 0, 0.08, -0.12, 0.05, 16),
      ...[0, 1, 2, 3].flatMap(i => [
        rock(0.42, 0.62, 0.62, dark, -0.63 + i * 0.42, 0.1, 0.78, 0, 8), rock(0.4, 0.5, 0.55, dark, -0.63 + i * 0.42, -0.42, 0.72, 0, 8),
      ]),
      tilt(rock(0.48, 0.52, 1, pale, -side * 0.95, -0.2, 0.35, 0.1, 8), 0, side * 0.4),
      tilt(rock(1.5, 0.45, 0.5, pale, 0, 0.6, 0.55, 0.1, 9), 0.4),
    ], dark)
    const parts: THREE.Object3D[] = [upper, fore, fist]
    return { side, parts, at: new THREE.Vector3(side * 3, 2.4, 0) }
  })

  // Rubble that cannot get away from it.
  const count = quality.small ? 14 : 30
  const bit = rock(1, 0.8, 0.7, dark, 0, 0, 0, 0.2, 9)
  const rubble = new THREE.InstancedMesh(bit.geometry, dark, count)
  rubble.castShadow = true
  rubble.frustumCulled = false
  const orbits = Array.from({ length: count }, () => ({
    r: 2.6 + roll() * 2.4, y: 1.8 + roll() * 7.4, a: roll() * 6.28, speed: 0.12 + roll() * 0.3, size: 0.1 + roll() ** 2 * 0.34, tip: roll() * 6, now: undefined as number | undefined,
  }))
  return { boss, torso, head, ring, falseSun, sunUniforms, sunFire, core, coreFire, light, loose, collar, arms, rubble, orbits }
}
