import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { ARENA } from './rules'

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

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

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
  const skyUniforms = { uSun: { value: SUN }, uTime: { value: 0 }, uStars: { value: 0.25 } }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime, uStars; varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = abs(d.y);
        float toSun = max(0., dot(normalize(d.xz), normalize(uSun.xz)) * .5 + .5);
        vec3 low = mix(vec3(.3, .2, .38), vec3(1.15, .4, .2), pow(toSun, 2.6));
        vec3 mid = mix(vec3(.095, .09, .25), vec3(.27, .13, .3), toSun);
        vec3 high = vec3(.014, .02, .085);
        vec3 col = mix(low, mid, smoothstep(0., .17, h));
        col = mix(col, high, smoothstep(.1, .6, h));
        col += vec3(1.3, .55, .2) * pow(max(0., dot(d, normalize(vec3(uSun.x, .03, uSun.z)))), 26.) * .75;
        // Long flat streaks of cloud, lit from below.
        vec2 p = d.xz / (h + .16);
        float c = smoothstep(.5, .78, fbm(p * vec2(.75, 2.1) + uTime * .006)) * smoothstep(.02, .1, h) * smoothstep(.75, .3, h);
        vec3 lit = mix(vec3(.17, .12, .27), vec3(.95, .33, .26), toSun * smoothstep(.55, .08, h));
        col = mix(col, lit, c * .72);
        vec2 grid = vec2(atan(d.z, d.x) * 34., asin(clamp(h, 0., 1.)) * 42.), cell = floor(grid), at = fract(grid) - .5;
        float seed = hash(cell);
        vec2 off = vec2(hash(cell + 3.1), hash(cell + 8.7)) * .7 - .35;
        at.x *= max(.2, cos(asin(clamp(h, 0., 1.))));
        off.x *= max(.2, cos(asin(clamp(h, 0., 1.))));
        float star = smoothstep(.075, .0, length(at - off)) * step(1. - uStars * .5, seed);
        col += vec3(1., .92, .78) * star * smoothstep(.08, .4, h) * (1. - c) * (1.1 + .5 * sin(uTime * 2. + seed * 80.));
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
  scene.environmentIntensity = 0.75
  pmrem.dispose()
  scene.add(sky)
  scene.fog = new THREE.Fog(0x7d566f, 70, 430)

  scene.add(new THREE.HemisphereLight(0x8f94d8, 0xa9788c, 1.25))
  const sun = new THREE.DirectionalLight(0xffa873, 4.2)
  sun.position.copy(SUN).multiplyScalar(55)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.05
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -20, near: 1, far: 120 })
  scene.add(sun)
  // A weak cool light from the other side keeps the dark side of Vorrok readable.
  const fill = new THREE.DirectionalLight(0x9aa6ff, 1.1)
  fill.position.set(-14, 22, 30)
  scene.add(fill)

  // The salt bed under the water takes the shadows.
  const bed = new THREE.Mesh(new THREE.CircleGeometry(420, 72), new THREE.MeshStandardMaterial({ color: 0xc9b4be, roughness: 0.95, envMapIntensity: 0.4 }))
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
          vec4 uv = vUv; uv.xy += push * uv.w * clamp(14. / far, .12, 1.);
          // A few samples stretched downwards give the soft vertical smear of still water.
          vec3 col = texture2DProj(tDiffuse, uv).rgb * .5;
          uv.y += .004 * uv.w; col += texture2DProj(tDiffuse, uv).rgb * .3;
          uv.y += .006 * uv.w; col += texture2DProj(tDiffuse, uv).rgb * .2;
          col = col * vec3(.82, .85, .95) + crest * vec3(1., .72, .6) * .55;
          vec3 toEye = normalize(cameraPosition - vWorld);
          float mirror = mix(.5, .97, pow(1. - toEye.y, 3.));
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
  for (const [radius, height, color] of [[400, 13, 0x584470], [360, 7, 0x3f3560]] as const) {
    const points: number[] = [], index: number[] = []
    const n = 220, phase = roll() * 9
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2
      const h = height * Math.max(0.06, 0.45 + 0.3 * Math.sin(a * 5 + phase) + 0.22 * Math.sin(a * 13 + phase * 2) + 0.1 * Math.sin(a * 37))
      points.push(Math.sin(a) * radius, -0.5, Math.cos(a) * radius, Math.sin(a) * radius, h, Math.cos(a) * radius)
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setIndex(index)
    scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })))
  }

  // Salt: a broken crust marks the edge of the arena, with raked mounds beyond it.
  const salt = new THREE.MeshStandardMaterial({ color: 0xf0e2dc, roughness: 0.95, envMapIntensity: 0.6 })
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
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + roll() * 0.5, r = ARENA + 2.5 + roll() * 14, s = 0.35 + roll() * 0.7
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1), shard)
    mesh.scale.set(s * 0.45, s * 1.5, s * 0.45)
    mesh.position.set(Math.sin(a) * r, s * 0.7, Math.cos(a) * r)
    mesh.rotation.set(roll() - 0.5, roll() * 3, roll() - 0.5)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffb070, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, fog: false }))
    halo.position.copy(mesh.position)
    halo.scale.setScalar(s * 5)
    scene.add(mesh, halo)
  }

  let next = 0
  return {
    glow,
    ripple(x: number, z: number, strength: number) { ripples[next++ % RIPPLES].set(x, z, 0, strength) },
    update(dt: number, stars: number) {
      skyUniforms.uTime.value += dt
      waterMaterial.uniforms.uTime.value += dt
      skyUniforms.uStars.value += (stars - skyUniforms.uStars.value) * Math.min(1, dt * 0.9)
      for (const r of ripples) r.z += dt
    },
  }
}
