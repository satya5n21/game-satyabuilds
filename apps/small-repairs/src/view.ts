import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { SLAB_HANG, canCounter, turn, type Fx, type State } from './rules'
import { createSparks, popTexture, slash, wall, warning } from './effects'
import { AMBER, BONE, createPim, createVorrok, halo } from './models'
import { basalt, heat, quality, rock } from './stone'
import { createWorld } from './world'

const DANGER = 0xff5f8f
const TEAL = 0x4fa39a

const clear = (color: number, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })

export function createView(canvas: HTMLCanvasElement) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false })
  const small = matchMedia('(pointer: coarse)').matches
  quality.small = small
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 700)
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(scene, camera))
  // Only things brighter than white bloom: fire, stars, sparks and the crack in the sky.
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.55, 1.05))
  composer.addPass(new OutputPass())
  const world = createWorld(scene, renderer, small)
  const { pim, kettle, lid, legs, grip, umbrella, eyeGlow } = createPim(world.glow)
  const guard = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.02, 40), clear(AMBER, 0.95))
  guard.position.set(0, 0.8, 0.8)
  const flatSlash = slash(), highSlash = slash()
  const arc = flatSlash.mesh, upArc = highSlash.mesh
  arc.rotation.x = -Math.PI / 2
  arc.position.y = 0.95
  upArc.position.set(0.3, 0.9, 0)
  pim.add(guard, arc, upArc)
  // A small warm lamp rides behind Pim, so the hero never sinks into shadow.
  const lamp = new THREE.PointLight(0xffd9b0, 9, 5, 1.6)
  lamp.position.set(0.5, 2, -1.9)
  pim.add(lamp)
  scene.add(pim)
  const vorrok = createVorrok()
  const { boss, torso, head, ring, falseSun, loose, collar, arms } = vorrok
  scene.add(boss, vorrok.rubble, ...arms.flatMap(a => a.parts))
  const sparks = createSparks(scene)
  const pops = Array.from({ length: 5 }, () => { const s = halo(popTexture(), 0xffe0b0, 1, 1); s.material.color.multiplyScalar(2.2); s.visible = false; scene.add(s); return { s, t: 1, size: 1 } })
  let nextPop = 0

  // Warnings on the ground.
  const slam = warning(DANGER, 2.6), sweep = warning(AMBER, 9.5, 3, 1.4)
  const slamMark = slam.mesh
  slamMark.position.y = 0.05
  const sweepHolder = new THREE.Group()
  sweep.mesh.position.y = 0.05
  sweepHolder.add(sweep.mesh)
  scene.add(slamMark, sweepHolder)
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color: AMBER, fog: false, toneMapped: false }))
  const flashGlow = halo(popTexture(), 0xffc050, 6.5, 1)
  flashGlow.material.color.multiplyScalar(2)
  flashGlow.material.depthTest = false
  flash.add(flashGlow)
  scene.add(flash)

  const hotStone = basalt({ dark: 0x5a1c0a, light: 0xff7a2a, lava: 2.2 })
  hotStone.emissive.set(0xff5a14)
  hotStone.emissiveIntensity = 0.55
  const pool = <T extends THREE.Object3D>(n: number, make: () => T) =>
    Array.from({ length: n }, () => { const o = make(); o.visible = false; scene.add(o); return o })
  const waves = Array.from({ length: 6 }, () => { const w = wall(); w.mesh.visible = false; scene.add(w.mesh); return w })
  const slabs = pool(6, () => {
    const g = new THREE.Group()
    g.add(rock(1.7, 1.2, 0.8, hotStone), halo(world.glow, 0xff8a3a, 5.5, 0.9))
    return g
  })
  const stars = pool(12, () => {
    const g = new THREE.Group()
    const mark = warning(DANGER, 1.9)
    mark.mesh.position.y = 0.06
    g.userData.mark = mark.uniforms
    const star = new THREE.Group()
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    tail.position.set(0.85, 2.9, 0)
    tail.rotation.z = -0.29
    star.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial({ color: 0xfff1d0, fog: false })), tail, halo(world.glow, 0xffc98a, 4, 0.9))
    g.add(mark.mesh, star)
    return g
  })
  const rings = pool(12, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), clear(BONE, 1))
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.08
    return m
  }).map(mesh => ({ mesh, t: 1, size: 1 }))
  const chipShape = new THREE.DodecahedronGeometry(0.13)
  const puffs = pool(40, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: world.glow, transparent: true, depthWrite: false, fog: false })))
    .map(mesh => ({ mesh, t: 0, life: 1, size: 1, v: new THREE.Vector3() }))
  // Stolen stars, on their way home.
  const homeward = pool(70, () => halo(world.glow, 0xffe2b0, 1, 1)).map(mesh => ({ mesh, t: 0, spin: 0 }))
  const chips = pool(110, () => new THREE.Mesh(chipShape, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }))).map(mesh => ({ mesh, t: 0, v: new THREE.Vector3() }))
  let nextPuff = 0, steamT = 0, stepT = 0, nextRing = 0, nextChip = 0, shake = 0, hiss = 0, hitGlow = 0, angle = Math.PI, clock = 0, stoneShown = 5
  const look = new THREE.Vector3(0, 2.5, 5)
  const goal = new THREE.Vector3(), shoulder = new THREE.Vector3(), v = new THREE.Vector3()

  function pop(x: number, y: number, z: number, size: number) {
    const p = pops[nextPop++ % pops.length]
    p.s.position.set(x, y, z)
    p.s.material.rotation = Math.random() * 6
    p.s.visible = true
    p.t = 0; p.size = size
  }
  function burst(x: number, y: number, z: number, count: number, color: number, power: number) {
    for (let i = 0; i < count; i++) {
      const chip = chips[nextChip++ % chips.length]
      const material = chip.mesh.material as THREE.MeshStandardMaterial
      material.color.set(color)
      chip.mesh.position.set(x, y, z)
      chip.mesh.visible = true
      chip.t = 0.5 + Math.random() * 0.4
      chip.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(power)
    }
  }
  function puff(x: number, y: number, z: number, color: number, size: number, life: number, vx: number, vy: number, vz: number, opacity = 0.5) {
    const p = puffs[nextPuff++ % puffs.length]
    p.mesh.material.color.set(color)
    p.mesh.material.opacity = opacity
    p.mesh.userData.opacity = opacity
    p.mesh.position.set(x, y, z)
    p.mesh.visible = true
    p.t = 0; p.life = life; p.size = size
    p.v.set(vx, vy, vz)
  }
  function steam(s: State['pim'], count: number, force: number) {
    const sin = Math.sin(s.face), cos = Math.cos(s.face)
    for (let i = 0; i < count; i++) {
      puff(s.x + sin * 0.95, s.y + 0.9, s.z + cos * 0.95, 0xf6e6e6, 0.35 + Math.random() * 0.3, 0.7 + Math.random() * 0.5,
        sin * force + (Math.random() - 0.5), 1.2 + Math.random() + force * 0.3, cos * force + (Math.random() - 0.5), 0.4)
    }
  }
  function dust(x: number, z: number, count: number, size: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28
      puff(x + Math.sin(a), 0.4, z + Math.cos(a), 0xe6c9cc, size * (0.7 + Math.random() * 0.6), 0.8 + Math.random() * 0.5, Math.sin(a) * 4, 1 + Math.random() * 2, Math.cos(a) * 4, 0.32)
    }
  }
  function ringAt(x: number, z: number, size: number, color: number) {
    const r = rings[nextRing++ % rings.length]
    ;(r.mesh.material as THREE.MeshBasicMaterial).color.set(color)
    r.mesh.position.set(x, 0.08, z)
    r.t = 0; r.size = size
    r.mesh.visible = true
  }

  function react(e: Fx) {
    const jolt = (n: number) => { shake = Math.max(shake, n) }
    if (e.type === 'hit') { sparks.burst(e.x, 1.5, e.z, 12, 0xffa040, 11); burst(e.x, 1.4, e.z, 4, 0x34323e, 6); pop(e.x, 1.5, e.z, 1.7); hitGlow = 0.5 }
    else if (e.type === 'heavy') { sparks.burst(e.x, 1.7, e.z, 30, 0xff8a30, 16); burst(e.x, 1.6, e.z, 9, 0x34323e, 9); pop(e.x, 1.7, e.z, 3); hitGlow = 1; jolt(0.2) }
    else if (e.type === 'counter') { sparks.burst(e.x, 1.4, e.z, 46, 0xffc060, 20); pop(e.x, 1.5, e.z, 4.6); world.ripple(e.x, e.z, 1.4); ringAt(e.x, e.z, 5, AMBER); jolt(0.35) }
    else if (e.type === 'hurt') { burst(e.x, 1, e.z, 10, 0xe0a044, 8); hiss = 14; world.ripple(e.x, e.z, 0.8); jolt(0.45) }
    else if (e.type === 'slam') { world.ripple(e.x, e.z, 1.6); dust(e.x, e.z, 7, 2); burst(e.x, 0.3, e.z, 16, 0xc8c4cc, 9); jolt(0.35) }
    else if (e.type === 'star') { world.ripple(e.x, e.z, 0.9); sparks.burst(e.x, 0.4, e.z, 16, 0xffd090, 12); pop(e.x, 0.7, e.z, 2.6) }
    else if (e.type === 'block') burst(e.x, 2.4, e.z, 7, TEAL, 7)
    else if (e.type === 'wave') { world.ripple(e.x, e.z, 2.2); dust(e.x, e.z, 8, 2.4); jolt(0.4) }
    else if (e.type === 'topple' || e.type === 'shed' || e.type === 'won') {
      world.ripple(e.x, e.z, 2.6)
      dust(e.x, e.z, 10, 3)
      burst(e.x, 5, e.z, 44, 0x34323e, 15)
      sparks.burst(e.x, 5, e.z, 70, 0xff7a28, 20)
      pop(e.x, 5.5, e.z, 9)
      jolt(0.6)
      if (e.type === 'won') homeward.forEach((h, i) => { h.t = -i * 0.035; h.spin = i * 2.4; h.mesh.position.set(e.x, 1, e.z) })
    } else if (e.type === 'gadget') ringAt(e.x, e.z, 2, TEAL)
  }

  function resize() {
    const w = innerWidth, h = innerHeight
    renderer.setSize(w, h, false)
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(w, h)
    camera.aspect = w / h
    camera.fov = w < h ? 74 : 55
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()

  function drawPim(s: State, dt: number) {
    const p = s.pim
    pim.position.set(p.x, p.y, p.z)
    pim.rotation.y = p.face
    const moving = Math.hypot(v.set(p.x, 0, p.z).sub(goal).x, v.z) > 0.01
    goal.set(p.x, 0, p.z)
    if (moving && p.y === 0 && dt > 0 && (stepT -= dt) <= 0) { stepT = 0.2; world.ripple(p.x, p.z, p.action === 'dodge' ? 0.7 : 0.28) }
    if (dt > 0 && (steamT -= dt) <= 0) {
      const busy = hiss > 0 || p.action === 'charge' || p.action === 'dodge'
      steam(p, 1, busy ? 3 : 0.4)
      hiss = Math.max(0, hiss - 1)
      steamT = busy ? 0.05 : 0.35
    }
    lid.rotation.x = (moving ? Math.sin(clock * 36) * 0.06 : 0) - (p.action === 'hurt' ? 0.6 : 0)
    lid.position.y = 1.07 + (p.action === 'charge' ? Math.abs(Math.sin(clock * 50)) * 0.06 : 0)
    eyeGlow.material.opacity = 0.4 + p.charge * 0.12
    legs.forEach((leg, i) => { leg.position.z = moving && p.y === 0 ? Math.sin(clock * 18 + i * Math.PI) * 0.18 : 0 })
    kettle.position.y = moving ? Math.abs(Math.sin(clock * 18)) * 0.07 : Math.sin(clock * 3) * 0.02
    kettle.rotation.set(p.action === 'dodge' ? Math.min(1, p.t / 0.4) * Math.PI * 2 : 0, 0, p.action === 'hurt' ? 0.4 : 0)
    // Spanner angles: x tips it forward, y carries it round.
    let tip = -0.5, round = 0, lean = -0.35
    if (p.action === 'swing') {
      const k = Math.min(1, p.t / 0.2)
      tip = 1.5; round = (p.combo % 2 ? -1 : 1) * (1.7 - 3.4 * k); lean = 0
      if (p.combo === 2) { tip = -1.4 + 3.2 * k; round = 0 }
    } else if (p.action === 'charge') { tip = -1.6 - Math.min(0.4, p.t); lean = 0 }
    else if (p.action === 'heavy') { tip = -2 + 3.8 * Math.min(1, p.t / 0.22); lean = 0 }
    else if (p.action === 'counter') { tip = 0.5; lean = 1.1 }
    const ease = Math.min(1, dt * 30)
    grip.rotation.x += (tip - grip.rotation.x) * ease
    grip.rotation.y += (round - grip.rotation.y) * ease
    grip.rotation.z += (lean - grip.rotation.z) * ease
    umbrella.visible = p.umbrella > 0
    umbrella.rotation.y = clock * 5
    const cut = p.action === 'swing' ? p.t / 0.26 : p.action === 'heavy' ? p.t / 0.32 : 2
    const overhead = p.action === 'heavy' || p.combo === 2
    arc.visible = cut < 1 && !overhead
    upArc.visible = cut < 1 && overhead
    flatSlash.uniforms.uAge.value = highSlash.uniforms.uAge.value = Math.min(1, cut)
    const strong = p.action === 'heavy' ? 1.7 : 1
    highSlash.uniforms.uTint.value.setRGB(strong, 0.7 * strong, 0.35)
    arc.scale.y = p.combo % 2 ? -1 : 1
    arc.rotation.z = -Math.PI / 2 - (p.combo % 2 ? -1.35 : 1.35) + (p.combo % 2 ? -1 : 1) * (cut * 0.9 - 0.45)
    upArc.rotation.set(0, -Math.PI / 2, 0.9 - cut * 1.1)
    guard.visible = p.action === 'counter' && p.t < 0.32
    pim.visible = p.invuln <= 0 || p.action === 'none' && p.invuln < 0.3 || Math.floor(clock * 14) % 2 === 0
  }

  function drawBoss(s: State, dt: number) {
    const b = s.boss
    const windup = b.mode === 'windup' ? 1 - b.t / b.length : 0
    boss.position.set(b.x, 0, b.z)
    boss.rotation.y = b.face
    const down = b.mode === 'toppled' || s.phase === 'won'
    const ease = 1 - Math.exp(-dt * 9)
    torso.rotation.x += ((down ? 1.25 : b.stuck ? 0.4 : 0.08) - torso.rotation.x) * ease
    torso.position.y += ((down ? -1.2 : 0) - torso.position.y) * ease
    const shiver = b.mode === 'shed' ? 0.25 : 0
    torso.position.x = Math.sin(clock * 60) * shiver
    loose.forEach((o, i) => { o.position.x += Math.sin(clock * 1.3 + i * 2) * 0.0008 * b.stage; o.rotation.y = Math.sin(clock * 0.8 + i) * 0.06 * b.stage })
    const keep = 6 - b.stage
    if (keep !== stoneShown) { stoneShown = keep; 
      loose.forEach((o, i) => { o.visible = i < keep || i < 3 })
      collar.forEach((o, i) => { o.visible = i < 9 - b.stage * 2 })
    }
    head.rotation.y = Math.sin(clock * 0.7) * 0.2
    ring.rotation.z += dt * (0.2 + b.stage * 0.35)
    const sunSize = s.phase === 'won' ? Math.max(0.01, falseSun.scale.x - dt) : 1 + Math.sin(clock * 5) * 0.05 + (b.attack === 'rain' ? windup * 0.8 : 0)
    falseSun.scale.setScalar(sunSize)
    vorrok.sunFire.uniforms.uSize.value = sunSize * (down ? 3 : 3.4)
    vorrok.sunFire.uniforms.uPower.value = down ? 0.7 : 0.9
    vorrok.light.intensity = 42 * sunSize * (down ? 0.7 : 1)
    vorrok.sunUniforms.uPower.value = 0.9 + b.poise / 160 - (down ? 0.25 : 0)
    hitGlow = Math.max(0, hitGlow - dt * 5)
    heat.uHit.value = hitGlow * 0.1
    heat.uTime.value = clock
    const warm = s.phase === 'won' ? 0 : 0.32 + (b.stage - 1) * 0.24 + b.poise / 260
    heat.uHeat.value += (warm - heat.uHeat.value) * Math.min(1, dt * 3)
    vorrok.coreFire.uniforms.uPower.value = 0.25 + heat.uHeat.value * 0.9
    vorrok.core.material.color.setRGB(1, 0.42, 0.14).multiplyScalar(0.35 + heat.uHeat.value * 1.7)
    vorrok.orbits.forEach((o, i) => {
      const a = o.a + clock * o.speed * (0.6 + b.stage * 0.5), lift = down ? 0.15 : o.y + Math.sin(clock * 0.9 + o.a) * 0.25
      o.now = (o.now ?? o.y) + (lift - (o.now ?? o.y)) * ease
      rubbleSize.setScalar(o.size)
      vorrok.rubble.setMatrixAt(i, rubbleMatrix.compose(v.set(b.x + Math.sin(a) * o.r, o.now, b.z + Math.cos(a) * o.r), rubbleTurn.setFromEuler(rubbleAngle.set(o.tip + clock * o.speed, a, 0)), rubbleSize))
    })
    vorrok.rubble.instanceMatrix.needsUpdate = true

    const sin = Math.sin(b.face), cos = Math.cos(b.face)
    for (const arm of arms) {
      // The attacking arm: side 1 is the boss's own left as seen from behind.
      const active = arm.side === b.side
      let x = arm.side * 3.3, y = 2.3 + Math.sin(clock * 1.6 + arm.side) * 0.2, z = 1
      let world = false
      let quick = 10
      if (down) { x = arm.side * 3.4; y = 0.8; z = 2.6 }
      else if (b.mode === 'windup') {
        if (b.attack === 'slam' && active) {
          world = true
          const drop = Math.max(0, (windup - 0.88) / 0.12)
          goalArm.set(b.tx, 8 * (1 - drop) + 0.75, b.tz)
          if (windup < 0.88) goalArm.lerp(v.set(b.x, 8, b.z), 0.5)
          quick = windup > 0.88 ? 40 : 9
        } else if (b.attack === 'sweep' && active) {
          const k = Math.max(0, (windup - 0.85) / 0.15)
          const a = b.side * (1.9 - 1.9 * k)
          x = Math.sin(a) * 6.4; z = Math.cos(a) * 6.4; y = 1.5 + (1 - k)
          quick = k > 0 ? 40 : 8
        } else if (b.attack === 'wave') { y = windup < 0.8 ? 7.5 : 0.9; z = 2; quick = windup < 0.8 ? 8 : 30 }
        else if (b.attack === 'slab' && active) { x = arm.side * 1.5; y = 7; z = -1.5 }
        else if (b.attack === 'rain') { x = arm.side * 3.4; y = 9.5; z = 0 }
      } else if (b.mode === 'recover') {
        const since = b.length - b.t
        if (b.attack === 'slam' && b.stuck && active) { world = true; goalArm.set(b.tx, 0.75, b.tz); quick = 30 }
        else if (b.attack === 'sweep' && active && since < 0.35) { const a = -b.side * 1.5; x = Math.sin(a) * 6; z = Math.cos(a) * 6; y = 1.6; quick = 22 }
        else if (b.attack === 'wave' && since < 0.8) { y = 0.8; z = 2 }
        else if (b.attack === 'slab' && active && since < 0.6) { x = 0; y = 2.4; z = 2.8 }
        else if (b.attack === 'rain' && b.rainLeft > 0) { x = arm.side * 3.4; y = 9.5; z = 0 }
      }
      if (!world) goalArm.set(b.x + cos * x + sin * z, y, b.z - sin * x + cos * z)
      arm.at.lerp(goalArm, 1 - Math.exp(-dt * quick))
      const lift = down ? 2 : 6
      shoulder.set(b.x + cos * arm.side * 2.3 + sin * (down ? 2.5 : 0), lift, b.z - sin * arm.side * 2.3 + cos * (down ? 2.5 : 0))
      arm.parts.forEach((part, i) => {
        part.position.lerpVectors(shoulder, arm.at, [0.32, 0.66, 1][i])
        part.rotation.y = b.face
        if (i < 2) part.position.y += Math.sin(clock * 2 + i) * 0.06
      })
    }

    slamMark.visible = b.mode === 'windup' && b.attack === 'slam'
    slamMark.position.set(b.tx, 0.05, b.tz)
    slam.uniforms.uFill.value = sweep.uniforms.uFill.value = windup
    slam.uniforms.uTime.value = sweep.uniforms.uTime.value = clock
    sweepHolder.visible = b.mode === 'windup' && b.attack === 'sweep'
    sweepHolder.position.set(b.x, 0, b.z)
    sweepHolder.rotation.y = b.face
    // The flash marks the moment to press counter.
    flash.visible = b.mode === 'windup' && canCounter(b.attack) && b.attack === 'sweep' && b.t < 0.32
    flash.position.set(b.x + sin * 2.4, 6.2, b.z + cos * 2.4)
    flash.scale.setScalar(1 + (0.32 - b.t) * 3)
    flash.rotation.y = clock * 10
  }
  const goalArm = new THREE.Vector3()
  const rubbleMatrix = new THREE.Matrix4(), rubbleTurn = new THREE.Quaternion(), rubbleAngle = new THREE.Euler(), rubbleSize = new THREE.Vector3()

  function drawObjects(s: State) {
    waves.forEach((m, i) => {
      const w = s.waves[i]
      m.mesh.visible = !!w && w.r > 0
      m.uniforms.uTime.value = clock
      if (w) { m.mesh.position.set(w.x, 0.7, w.z); m.mesh.scale.set(Math.max(0.01, w.r), 1.4, Math.max(0.01, w.r)) }
    })
    slabs.forEach((m, i) => {
      const o = s.slabs[i]
      m.visible = !!o
      if (!o) return
      const hang = o.back ? 0 : Math.max(0, 1 - o.age / SLAB_HANG)
      m.position.set(o.x, (o.back ? 2.4 : 1.2) + hang * 2.4, o.z)
      m.rotation.set(clock * 7, clock * 5, 0)
      m.scale.setScalar(!o.back && o.age > SLAB_HANG - 0.12 && o.age < SLAB_HANG + 0.1 ? 1.5 : 1)
    })
    stars.forEach((g, i) => {
      const o = s.stars[i]
      g.visible = !!o
      if (!o) return
      g.position.set(o.x, 0, o.z)
      g.userData.mark.uFill.value = 1 - o.t
      g.userData.mark.uTime.value = clock
      g.children[1].position.set(o.t * 5, 0.4 + o.t * 17, 0)
    })
  }

  function drawFx(dt: number) {
    sparks.update(dt)
    for (const p of pops) {
      if (!p.s.visible) continue
      p.t += dt * 6.5
      p.s.scale.setScalar(p.size * (0.5 + p.t * 0.8))
      p.s.material.opacity = Math.max(0, 1 - p.t)
      if (p.t >= 1) p.s.visible = false
    }
    for (const p of puffs) {
      if (!p.mesh.visible) continue
      p.t += dt / p.life
      p.v.multiplyScalar(Math.max(0, 1 - dt * 2.2))
      p.mesh.position.addScaledVector(p.v, dt)
      p.mesh.scale.setScalar(p.size * (0.6 + p.t * 2))
      p.mesh.material.opacity = p.mesh.userData.opacity * Math.max(0, 1 - p.t)
      if (p.t >= 1) p.mesh.visible = false
    }
    for (const h of homeward) {
      if (h.t === 0) continue
      h.t += dt
      h.mesh.visible = h.t > 0 && h.t < 3.5
      if (h.t > 3.5) h.t = 0
      if (h.t <= 0) continue
      h.spin += dt * 2.2
      h.mesh.position.x += Math.sin(h.spin) * dt * (2 + h.t * 6)
      h.mesh.position.z += Math.cos(h.spin) * dt * (2 + h.t * 6)
      h.mesh.position.y += dt * (3 + h.t * h.t * 9)
      h.mesh.scale.setScalar(1.3 - h.t * 0.25)
    }
    for (const r of rings) {
      if (!r.mesh.visible) continue
      r.t += dt * 2.6
      r.mesh.scale.setScalar(0.4 + r.size * (1 - (1 - r.t) ** 2))
      ;(r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - r.t)
      if (r.t >= 1) r.mesh.visible = false
    }
    for (const c of chips) {
      if (!c.mesh.visible) continue
      c.t -= dt
      c.v.y -= 24 * dt
      c.mesh.position.addScaledVector(c.v, dt)
      if (c.mesh.position.y < 0.1) { c.mesh.position.y = 0.1; c.v.set(0, 0, 0) }
      c.mesh.rotation.x += dt * 9
      c.mesh.scale.setScalar(Math.max(0.01, Math.min(1, c.t * 3)))
      if (c.t <= 0) c.mesh.visible = false
    }
  }

  function drawCamera(s: State, dt: number) {
    const p = s.pim, b = s.boss
    if (s.phase === 'ready') {
      // The opening shot: Pim close, Vorrok beyond, and the title in the empty side of the frame.
      const tall = innerWidth < innerHeight, sway = Math.sin(clock * 0.22)
      camera.position.set(p.x + (tall ? -1.1 : -2.3) + sway * 0.5, 1.35 + Math.sin(clock * 0.31) * 0.12, p.z + (tall ? 6.4 : 4.9))
      look.set(p.x + (tall ? 0 : -2.3) + sway * 0.2, tall ? 1.6 : 3.7, 3)
      camera.lookAt(look)
      return
    }
    const want = Math.atan2(b.x - p.x, b.z - p.z)
    const d = Math.hypot(b.x - p.x, b.z - p.z)
    angle += turn(angle, want) * (1 - Math.exp(-dt * 4))
    const back = 8 + 2.6 * Math.max(0, Math.min(1, (12 - d) / 6))
    const sin = Math.sin(angle), cos = Math.cos(angle)
    v.set(p.x + sin * Math.min(5, d * 0.55), 3.7, p.z + cos * Math.min(5, d * 0.55))
    look.lerp(v, 1 - Math.exp(-dt * 7))
    v.set(p.x - sin * back, 4.1 + p.y * 0.35, p.z - cos * back)
    camera.position.lerp(v, 1 - Math.exp(-dt * 8))
    shake = Math.max(0, shake - dt * 1.6)
    const jitter = calm.matches ? 0 : shake * shake
    camera.lookAt(look.x + Math.sin(clock * 71) * jitter, look.y + Math.sin(clock * 83) * jitter, look.z)
  }

  let free = false, started = false
  return {
    camera,
    /** Fixed cameras for the visual check. */
    freeCamera() { free = true },
    react,
    get cameraAngle() { return angle },
    reset(s: State) {
      angle = Math.atan2(s.boss.x - s.pim.x, s.boss.z - s.pim.z)
      // From the title the camera swoops in; on a retry it is already in place.
      if (started) camera.position.set(s.pim.x - Math.sin(angle) * 8, 4.4, s.pim.z - Math.cos(angle) * 8)
      started = s.phase === 'playing'
      sparks.clear()
      for (const p of pops) p.s.visible = false
      shake = 0
      falseSun.scale.setScalar(1)
      for (const c of [...chips, ...puffs, ...homeward]) c.mesh.visible = false
      for (const h of homeward) h.t = 0
      hiss = 0
      for (const r of rings) r.mesh.visible = false
    },
    draw(s: State, dt: number) {
      clock += dt
      drawPim(s, dt)
      drawBoss(s, dt)
      drawObjects(s)
      drawFx(dt)
      world.update(dt, s.phase === 'won' ? 1 : 0.22)
      if (!free) drawCamera(s, dt)
      composer.render()
    },
  }
}
