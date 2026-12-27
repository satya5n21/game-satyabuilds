import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { ARENA } from './rules'
import { basalt, column, join, random, rock } from './stone'

/** The last light sits low behind Vorrok when the fight starts. Every shadow, glow and highlight uses this. */
const SUN = new THREE.Vector3(0.34, 0.27, -0.9).normalize()
const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`
const RIPPLES = 10

export function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  fill.addColorStop(0, 'rgba(255,255,255,1)')
  fill.addColorStop(0.25, 'rgba(255,255,255,.42)')
  fill.addColorStop(0.6, 'rgba(255,255,255,.09)')
  fill.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = fill
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

export function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer, small: boolean) {
  const skyUniforms = { uSun: { value: SUN }, uTime: { value: 0 }, uStars: { value: 0.25 }, uBroken: { value: 1 } }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime, uStars, uBroken; varying vec3 vDir;
      ${NOISE}
      // A jagged line climbing the sky: straight pieces between random corners.
      float zig(float e, float k, float seed) {
        float i = floor(e * k), f = fract(e * k);
        return mix(hash(vec2(i, seed)), hash(vec2(i + 1., seed)), f) - .5;
      }
      // Signed distance-like measure to one crack, thinning towards both ends.
      float rift(vec2 q, float seed, float from, float to, float lean, float wide) {
        float k = clamp((q.y - from) / (to - from), 0., 1.);
        float line = zig(q.y, 7., seed) * .3 + zig(q.y, 19., seed + 2.) * .09 + (q.y - from) * lean;
        float open = wide * sin(3.1416 * k) * (.55 + .9 * hash(vec2(floor(q.y * 19.), seed + 5.)));
        return abs(q.x - line) - open + step(q.y, from) * 9. + step(to, q.y) * 9.;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = abs(d.y);
        float toSun = max(0., dot(normalize(d.xz), normalize(uSun.xz)) * .5 + .5);
        vec3 low = mix(vec3(.13, .15, .3), vec3(.98, .36, .09), pow(toSun, 3.2));
        vec3 mid = mix(vec3(.045, .075, .19), vec3(.42, .15, .2), pow(toSun, 1.8));
        vec3 high = vec3(.008, .02, .07);
        vec3 col = mix(low, mid, smoothstep(0., .15, h));
        col = mix(col, high, smoothstep(.08, .52, h));
        col += vec3(1.1, .42, .09) * pow(max(0., dot(d, normalize(vec3(uSun.x, .02, uSun.z)))), 34.) * .6;

        vec2 grid = vec2(atan(d.z, d.x) * 58., asin(clamp(h, 0., 1.)) * 72.), cell = floor(grid), at = fract(grid) - .5;
        float seed = hash(cell), squeeze = max(.2, cos(asin(clamp(h, 0., 1.))));
        vec2 off = vec2(hash(cell + 3.1), hash(cell + 8.7)) * .7 - .35;
        float big = pow(hash(cell + 5.5), 6.);
        float star = smoothstep(.045 + big * .07, .0, length((at - off) * vec2(squeeze, 1.))) * step(1. - uStars * .55, seed);
        vec3 stars = mix(vec3(1., .8, .6), vec3(.7, .85, 1.), hash(cell + 1.7)) * star * smoothstep(.05, .3, h) * (.7 + big * 3.) * (.75 + .25 * sin(uTime * 2. + seed * 80.));

        // Long flat clouds. The side facing the last light burns, the far side stays slate.
        vec2 p = d.xz / (h + .14);
        vec2 q = p * vec2(.62, 1.7) + vec2(uTime * .008, 0.);
        float body = fbm(q + fbm(q * 1.7) * .9);
        float edge = body - fbm(q + uSun.xz * .22 + fbm(q * 1.7) * .9);
        float c = smoothstep(.44, .7, body) * smoothstep(.015, .09, h) * smoothstep(.8, .3, h);
        vec3 lit = mix(vec3(.05, .06, .13), vec3(.28, .1, .15), toSun);
        lit += mix(vec3(.1, .1, .2), vec3(1.25, .42, .13), pow(toSun, 1.5)) * smoothstep(-.02, .16, edge) * smoothstep(.75, .08, h);
        col = mix(col, lit, c * .88);

        // Where the sky broke. Two rifts, so one is in view from most of the lake.
        float glow = 0., inside = 0., near = 9.;
        float height = asin(clamp(h, 0., 1.)), around = atan(d.x, -d.z);
        for (int i = 0; i < 2; i++) {
          float turn = i == 0 ? -.34 : 2.35;
          vec2 r = vec2(mod(around - turn + 3.14159, 6.28318) - 3.14159, height);
          r.x *= squeeze;
          float s = float(i) * 11.;
          float a = rift(r, 1. + s, .1, 1.15, .22, .05);
          a = min(a, rift(r - vec2(.03, 0.), 4. + s, .3, .8, .95, .017));
          a = min(a, rift(r - vec2(.05, 0.), 7. + s, .46, .95, -.85, .015));
          a = min(a, rift(r - vec2(.0, 0.), 9. + s, .2, .52, -1.1, .011));
          near = min(near, a);
        }
        near += (1. - uBroken) * .12;
        inside = smoothstep(.002, -.004, near);
        glow = exp(-max(0., near) * 110.) * 1.4 + exp(-max(0., near) * 19.) * .22;
        // Panes of sky around the break sit at slightly different angles, like cracked glass.
        vec2 pane = floor(vec2(around * 9. + zig(height, 6., 3.) * 1.5, height * 11. + zig(around, 5., 6.) * 1.5));
        float shift = (hash(pane) - .5) * smoothstep(.3, .0, near) * uBroken;
        col = (col + stars * (1. - c)) * (1. + shift * .9);
        vec3 deep = vec3(.002, .004, .014) + vec3(.02, .1, .16) * fbm(vec2(around, height) * 9. + uTime * .03) + stars * .5;
        col = mix(col, deep, inside);
        col += vec3(.32, .85, 1.25) * glow * (1. - inside) * uBroken * (.85 + .15 * sin(uTime * 1.3 + height * 9.));
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  sky.frustumCulled = false
  sky.renderOrder = -10

  // Brass and wet stone take their highlights from this same sky.
  const skyOnly = new THREE.Scene()
  skyOnly.add(sky)
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(skyOnly, 0, 0.1, 600).texture
  scene.environmentIntensity = 0.85
  pmrem.dispose()
  scene.add(sky)
  scene.fog = new THREE.Fog(0x4a4668, 55, 420)

  scene.add(new THREE.HemisphereLight(0x5f7fc0, 0x7a5a68, 0.95))
  const sun = new THREE.DirectionalLight(0xff9a55, 5.6)
  sun.position.copy(SUN).multiplyScalar(55)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.05
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -20, near: 1, far: 120 })
  scene.add(sun)
  // A weak cool light from the other side keeps the dark side of Vorrok readable.
  const fill = new THREE.DirectionalLight(0x7fb0ff, 1.25)
  fill.position.set(-14, 22, 30)
  scene.add(fill)

  // The salt bed under the water takes the shadows.
  const bed = new THREE.Mesh(new THREE.CircleGeometry(420, 72), new THREE.MeshStandardMaterial({ color: 0x8f8f9c, roughness: 0.95, envMapIntensity: 0.4 }))
  bed.rotation.x = -Math.PI / 2
  bed.receiveShadow = true
  scene.add(bed)

  const ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 99, 0))
  const water = new Reflector(new THREE.CircleGeometry(420, 72), {
    textureWidth: small ? 640 : 1280, textureHeight: small ? 640 : 1024, multisample: small ? 0 : 4, clipBias: 0.002,
    shader: {
      name: 'SaltMirror',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uRipples: { value: ripples } },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.);
          vWorld = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime; uniform vec4 uRipples[${RIPPLES}];
        varying vec4 vUv; varying vec3 vWorld;
        ${NOISE}
        // Distance to the nearest edge of the salt's natural polygons.
        float edges(vec2 p) {
          vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y), o = vec2(hash(i + g), hash(i + g + 19.7)) * .8 + .1;
            float d = length(g + o - f);
            if (d < a) { b = a; a = d; } else if (d < b) b = d;
          }
          return b - a;
        }
        void main() {
          vec2 p = vWorld.xz;
          float far = length(cameraPosition - vWorld);
          vec2 push = (vec2(noise(p * 1.3 + uTime * .35), noise(p * 1.3 - uTime * .3 + 40.)) - .5) * .012;
          float crest = 0.;
          for (int i = 0; i < ${RIPPLES}; i++) {
            vec4 r = uRipples[i];
            vec2 away = p - r.xy; float d = length(away) + .001, front = r.z * 6.5;
            float band = exp(-pow((d - front) * 1.5, 2.)) * r.w * exp(-r.z * 1.5);
            float wave = sin((d - front) * 7.) * band;
            push += away / d * wave * .05;
            crest += max(0., wave);
          }
          vec4 uv = vUv; uv.xy += push * uv.w * clamp(10. / far, .1, .8);
          // A few samples stretched downwards give the soft vertical smear of still water.
          vec3 col = texture2DProj(tDiffuse, uv).rgb * .5;
          uv.y += .004 * uv.w; col += texture2DProj(tDiffuse, uv).rgb * .3;
          uv.y += .006 * uv.w; col += texture2DProj(tDiffuse, uv).rgb * .2;
          col = col * vec3(.8, .88, .96) + crest * vec3(.85, .8, .85) * .6;
          vec3 toEye = normalize(cameraPosition - vWorld);
          float mirror = mix(.62, .97, pow(1. - toEye.y, 3.));
          float ridge = (1. - smoothstep(.0, .055, edges(p * .33 + noise(p * .8) * .25))) * smoothstep(55., 12., far);
          mirror *= 1. - ridge * (.35 + .5 * noise(p * 2.));
          gl_FragColor = vec4(col, mirror);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  })
  const waterMaterial = water.material as THREE.ShaderMaterial
  waterMaterial.transparent = true
  waterMaterial.depthWrite = false
  waterMaterial.uniforms.uRipples.value = ripples
  water.rotation.x = -Math.PI / 2
  water.position.y = 0.02
  water.renderOrder = -5
  scene.add(water)

  // Low blue hills all the way round.
  const roll = random(11)
  for (const [radius, height, color] of [[410, 34, 0x343a5e], [385, 17, 0x2b2f50], [355, 7, 0x1f2340]] as const) {
    const points: number[] = [], index: number[] = []
    const n = 220, phase = roll() * 9
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2
      const h = height * Math.max(0.05, 0.4 + 0.3 * Math.sin(a * 5 + phase) + 0.2 * Math.sin(a * 13 + phase * 2) + 0.12 * Math.abs(Math.sin(a * 31 + phase)) + 0.05 * Math.sin(a * 83))
      points.push(Math.sin(a) * radius, -0.5, Math.cos(a) * radius, Math.sin(a) * radius, h, Math.cos(a) * radius)
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setIndex(index)
    scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })))
  }

  // Salt: a broken crust marks the edge of the arena, with raked mounds beyond it.
  const salt = new THREE.MeshStandardMaterial({ color: 0xd8d2d8, roughness: 0.95, envMapIntensity: 0.6 })
  const matrix = new THREE.Matrix4(), turnBy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3()
  const lump = (detail: number, seed: number, cone: boolean) => {
    const g = cone ? new THREE.ConeGeometry(1, 1.15, 40, 14) : mergeVertices(new THREE.IcosahedronGeometry(1, detail + 3).deleteAttribute('normal').deleteAttribute('uv'))
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const n = Math.sin(x * 7 + seed) * Math.sin(y * 9 + seed * 2) * Math.sin(z * 8 + seed * 3)
      const grain = Math.sin(x * 23 + seed) * Math.sin(y * 27) * Math.sin(z * 25 + seed)
      const k = (1 + n * 0.16 + grain * 0.07) * (cone ? 1 + 0.25 * Math.max(0, y) : 1)
      p.setXYZ(i, x * k, cone ? (y + 0.575) * (1 - 0.1 * Math.abs(n)) : y * k, z * k)
    }
    g.computeVertexNormals()
    return g
  }
  function scatter(geometry: THREE.BufferGeometry, count: number, place: (i: number) => void) {
    const mesh = new THREE.InstancedMesh(geometry, salt, count)
    for (let i = 0; i < count; i++) {
      place(i)
      turnBy.setFromAxisAngle(up, roll() * 6.28)
      mesh.setMatrixAt(i, matrix.compose(at, turnBy, size))
    }
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  scatter(lump(1, 2, false), 210, () => {
    const a = roll() * 6.28, r = ARENA + 0.7 + roll() ** 2 * 3, s = 0.12 + roll() ** 3 * 0.75
    at.set(Math.sin(a) * r, 0, Math.cos(a) * r)
    size.set(s * 1.5, s * 0.7, s * 1.2)
  })
  const mounds = Array.from({ length: 46 }, () => {
    const a = roll() * 6.28, r = ARENA + 7 + roll() ** 1.4 * 110, s = 0.9 + roll() ** 2 * 3.6
    return { x: Math.sin(a) * r, z: Math.cos(a) * r, s }
  })
  scatter(lump(0, 5, true), mounds.length, i => { const m = mounds[i]; at.set(m.x, 0, m.z); size.set(m.s, m.s * 0.85, m.s) })
  scatter(new THREE.CylinderGeometry(1.45, 1.6, 0.05, 20), mounds.length, i => { const m = mounds[i]; at.set(m.x, 0.02, m.z); size.set(m.s, 1, m.s) })

  // Pieces of the stars Vorrok dropped while eating.
  const glow = glowTexture()
  const shard = new THREE.MeshStandardMaterial({ color: 0xffe9c0, emissive: 0xffc98a, emissiveIntensity: 1.6, flatShading: true })
  const beamLight = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float vUp, vEdge; void main() { vUp = uv.y; vEdge = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float vUp, vEdge; void main() { gl_FragColor = vec4(vec3(1., .62, .3) * pow(1. - vUp, 3.) * (.35 + .65 * smoothstep(0., 1., vEdge)) * .13, 1.); }',
  })
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + roll() * 0.5, r = ARENA + 2.5 + roll() * 14, s = 0.35 + roll() * 0.7
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1), shard)
    mesh.scale.set(s * 0.45, s * 1.5, s * 0.45)
    mesh.position.set(Math.sin(a) * r, s * 0.7, Math.cos(a) * r)
    mesh.rotation.set(roll() - 0.5, roll() * 3, roll() - 0.5)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffb070, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, fog: false }))
    halo.position.copy(mesh.position)
    halo.scale.setScalar(s * 5)
    // Each one still sends a thin light home.
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.1, s * 0.28, 34, 8, 1, true), beamLight)
    beam.position.set(mesh.position.x, 17, mesh.position.z)
    scene.add(mesh, halo, beam)
  }

  // Broken basalt stands around the lake, left over from Vorrok's last visit.
  const old = basalt({ dark: 0x1a1b26, light: 0x77757f, lava: 0 })
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + roll() * 0.35 + 0.25, r = ARENA + 11 + roll() * 46, scale = 0.9 + roll() * 1.9
    const parts: THREE.Mesh[] = []
    for (let k = 0; k < 9; k++) {
      const h = 1.2 + roll() ** 2 * 6.5, away = Math.sqrt(k) * 0.72, turn = k * 2.4
      const part = column(0.52, h, old, Math.sin(turn) * away, h / 2 - 0.3, Math.cos(turn) * away, 0.5)
      part.rotation.z = (roll() - 0.5) * 0.16
      parts.push(part)
    }
    for (let k = 0; k < 3; k++) parts.push(rock(1.3, 0.8, 1, old, (roll() - 0.5) * 5, 0.2, (roll() - 0.5) * 5))
    const stand = join(parts, old)
    stand.position.set(Math.sin(a) * r, 0, Math.cos(a) * r)
    stand.rotation.set(0, roll() * 6, (roll() - 0.5) * 0.2)
    stand.scale.setScalar(scale)
    scene.add(stand)
  }

  // The way up: Pim's ladder, a hatch in the salt and a lantern left burning.
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: 0x4a4650, metalness: 0.7, roughness: 0.5 })
  const ladder = new THREE.Group()
  const piece = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; ladder.add(mesh); return mesh }
  for (const x of [-0.42, 0.42]) piece(new THREE.CylinderGeometry(0.05, 0.06, 3, 8), wood, x, 0.9, 0)
  for (let i = 0; i < 6; i++) piece(new THREE.CylinderGeometry(0.035, 0.035, 0.86, 6), wood, 0, 0.1 + i * 0.4, 0).rotation.z = Math.PI / 2
  ladder.position.set(-3.6, 0, 18.6)
  ladder.rotation.set(-0.22, 0.5, 0.04)
  const hatch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 10, 32), iron)
  hatch.rotation.x = Math.PI / 2
  hatch.position.set(-3.6, 0.08, 18.6)
  piece(new THREE.CylinderGeometry(0.13, 0.15, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xff9a3a, emissiveIntensity: 3 }), 0.62, 2, 0.05)
  piece(new THREE.ConeGeometry(0.2, 0.16, 10), iron, 0.62, 2.22, 0.05)
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff9a4a, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, fog: false }))
  lampGlow.position.set(0.62, 2, 0.05)
  lampGlow.scale.setScalar(2.4)
  ladder.add(lampGlow)
  scene.add(ladder, hatch)

  // Thin mist lies on the water and slides past.
  const mist = Array.from({ length: small ? 10 : 22 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x8fa0c8, transparent: true, opacity: 0.1, depthWrite: false, fog: false }))
    const a = roll() * 6.28, r = 26 + roll() * 60
    s.position.set(Math.sin(a) * r, 0.9 + roll(), Math.cos(a) * r)
    s.scale.set(26 + roll() * 26, 2.6 + roll() * 2.4, 1)
    scene.add(s)
    return s
  })

  let next = 0
  return {
    glow,
    ripple(x: number, z: number, strength: number) { ripples[next++ % RIPPLES].set(x, z, 0, strength) },
    update(dt: number, stars: number) {
      skyUniforms.uTime.value += dt
      waterMaterial.uniforms.uTime.value += dt
      skyUniforms.uStars.value += (stars - skyUniforms.uStars.value) * Math.min(1, dt * 0.9)
      skyUniforms.uBroken.value += ((stars > 0.9 ? 0 : 1) - skyUniforms.uBroken.value) * Math.min(1, dt * (stars > 0.9 ? 1.1 : 20))
      for (const r of ripples) r.z += dt
      for (const m of mist) { m.position.x += dt * 0.5; if (m.position.x > 90) m.position.x = -90 }
    },
  }
}
