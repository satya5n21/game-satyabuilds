import * as THREE from 'three'

const add = { transparent: true, depthWrite: false, side: THREE.DoubleSide } as const
const PLAIN = 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'

/** A warning drawn on the water: a circle, or a wedge when `spread` is set. It fills as the hit approaches. */
export function warning(color: number, radius: number, inner = 0, spread = 0) {
  const uniforms = {
    uColor: { value: new THREE.Color(color) }, uFill: { value: 0 }, uTime: { value: 0 },
    uSize: { value: new THREE.Vector3(inner, radius, spread) },
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.2, radius * 2.2), new THREE.ShaderMaterial({
    ...add, uniforms, vertexShader: PLAIN,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uSize; uniform float uFill, uTime; varying vec2 vAt;
      void main() {
        float r = length(vAt), a = atan(vAt.x, -vAt.y);
        float k = (r - uSize.x) / (uSize.y - uSize.x);
        float side = uSize.z > 0. ? (uSize.z - abs(a)) * r : 9.;
        float rim = min(uSize.y - r, side); if (uSize.x > 0.) rim = min(rim, r - uSize.x);
        if (rim < 0.) discard;
        float line = smoothstep(.16, .03, rim), soft = exp(-rim * 1.7);
        // Dashes run around the edge and arrows run inwards or outwards along the danger.
        float dash = step(.45, fract(a * 5.1 + uTime * .8)) * smoothstep(.1, .0, abs(rim - .34));
        float chevron = smoothstep(.7, .95, fract(k * 4. - uTime * 1.6 + abs(fract(a * 3.2) - .5) * .7)) * .22 * smoothstep(0., .4, rim);
        float front = uFill - k;
        float fill = step(0., front) * (.16 + .5 * exp(-front * 7.));
        float hot = smoothstep(.8, 1., uFill);
        float power = line * 1.5 + soft * .32 + dash * .9 + chevron + fill + hot * .3;
        gl_FragColor = vec4(uColor * (1. + line * .9 + hot * .5), clamp(power, 0., .92));
      }`,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = 2
  return { mesh, uniforms }
}

/** The bright crescent a spanner leaves behind. */
export function slash() {
  const uniforms = { uAge: { value: 1 }, uTint: { value: new THREE.Color(1, 0.75, 0.4) } }
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 3, 48, 1, 0, 2.7), new THREE.ShaderMaterial({
    ...add, uniforms, blending: THREE.AdditiveBlending, vertexShader: PLAIN,
    fragmentShader: /* glsl */ `
      uniform float uAge; uniform vec3 uTint; varying vec2 vAt;
      void main() {
        float r = (length(vAt) - .9) / 2.1, a = atan(vAt.y, vAt.x) / 2.7;
        float body = smoothstep(0., .75, r) * smoothstep(1., .93, r) * smoothstep(0., .5, a) * smoothstep(1., .9, a);
        float edge = smoothstep(.72, .92, r) * smoothstep(1., .95, r) * smoothstep(.1, .8, a) * smoothstep(1., .92, a);
        float streak = .6 + .4 * sin(r * 42.);
        gl_FragColor = vec4((uTint * body * streak * .55 + vec3(2.4, 2., 1.5) * edge) * pow(1. - uAge, 1.4), 1.);
      }`,
  }))
  mesh.visible = false
  return { mesh, uniforms }
}

/** A wall of light and spray that travels outwards with a shockwave. */
export function wall() {
  const uniforms = { uTime: { value: 0 } }
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1, 1, 96, 1, true), new THREE.ShaderMaterial({
    ...add, uniforms, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vAt;
      void main() {
        float a = vAt.x * 6.2832;
        float tongue = .5 + .25 * sin(a * 23. + uTime * 9.) + .25 * sin(a * 41. - uTime * 13.);
        float body = smoothstep(tongue, 0., vAt.y) * .8 + smoothstep(.16, .0, vAt.y) * 2.;
        gl_FragColor = vec4(vec3(1.5, .28, .52) * body, 1.);
      }`,
  }))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

/** Hot streaks that stretch along their own flight. */
export function createSparks(scene: THREE.Scene, count = 160) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), count)
  mesh.frustumCulled = false
  const list = Array.from({ length: count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1, tint: new THREE.Color() }))
  const none = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3(), tint = new THREE.Color()
  list.forEach((_, i) => { mesh.setMatrixAt(i, none); mesh.setColorAt(i, tint) })
  scene.add(mesh)
  let next = 0
  return {
    burst(x: number, y: number, z: number, n: number, color: number, power: number) {
      for (let i = 0; i < n; i++) {
        const s = list[next++ % count]
        s.p.set(x, y, z)
        s.v.set(Math.random() - 0.5, Math.random() * 0.8 - 0.1, Math.random() - 0.5).normalize().multiplyScalar(power * (0.4 + Math.random()))
        s.life = s.t = 0.22 + Math.random() * 0.4
        s.tint.set(color).multiplyScalar(3)
      }
    },
    clear() { for (const s of list) s.t = 0 },
    update(dt: number) {
      list.forEach((s, i) => {
        if (s.t <= 0) { mesh.setMatrixAt(i, none); return }
        s.t -= dt
        s.v.y -= 17 * dt
        s.v.multiplyScalar(1 - dt * 1.5)
        s.p.addScaledVector(s.v, dt)
        if (s.p.y < 0.05) { s.p.y = 0.05; s.v.y *= -0.35 }
        const speed = s.v.length(), left = Math.max(0, s.t / s.life)
        q.setFromUnitVectors(ahead, way.copy(s.v).divideScalar(speed || 1))
        mesh.setMatrixAt(i, m.compose(s.p, q, size.set(left, left, Math.max(0.05, speed * 0.06))))
        mesh.setColorAt(i, tint.copy(s.tint).multiplyScalar(left))
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
  }
}

/** The star-shaped pop where metal meets stone. */
export function popTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.translate(128, 128)
  for (let i = 0; i < 14; i++) {
    const long = i % 2 ? 46 + (i * 37 % 30) : 88 + (i * 53 % 38)
    g.rotate(Math.PI / 7)
    const fill = g.createLinearGradient(0, 0, long, 0)
    fill.addColorStop(0, 'rgba(255,255,255,1)')
    fill.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = fill
    g.beginPath()
    g.moveTo(0, -7)
    g.lineTo(long, 0)
    g.lineTo(0, 7)
    g.fill()
  }
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 44)
  core.addColorStop(0, 'rgba(255,255,255,1)')
  core.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = core
  g.fillRect(-128, -128, 256, 256)
  return new THREE.CanvasTexture(c)
}
