import { Frustum, Group, Matrix4, Sphere, Vector3, type PerspectiveCamera } from 'three'
import { residents } from '../data/cats'
import type { Collision } from '../systems/Collision'
import { NpcAI } from '../systems/NpcAI'
import { CatAnimator } from './CatAnimator'
import { createCat } from './CatModelFactory'
import { contactShadow } from './ContactShadow'

export class NpcCat {
  readonly model
  readonly shadow = contactShadow()
  private readonly animator
  private readonly pose = { speed: 0, grounded: true, verticalSpeed: 0, landing: 0 }
  private elapsed = 0

  constructor(readonly ai: NpcAI) {
    const { coat, size, seed, name } = ai.resident
    this.model = createCat(coat)
    this.model.root.name = name
    this.model.root.scale.setScalar(size)
    this.model.root.add(this.shadow)
    this.animator = new CatAnimator(this.model, 1 + seed % 37)
  }

  draw(dt: number, distance: number, reduced: boolean, outlines: boolean) {
    const { root, details } = this.model
    root.position.copy(this.ai.position)
    root.rotation.y = this.ai.yaw
    for (const detail of details) detail.visible = distance < 13
    this.model.outlines.enabled = outlines && distance < 19
    this.elapsed += dt
    if (distance > 16 && this.elapsed < 1 / 24) return
    this.pose.speed = this.ai.speed / this.ai.resident.size
    this.animator.update(this.elapsed, this.pose, reduced, this.ai.look)
    this.elapsed = 0
  }

  dispose() {
    this.shadow.material.map?.dispose()
    this.shadow.material.dispose()
    this.shadow.geometry.dispose()
    this.model.dispose()
  }
}

export class ParkCats {
  readonly root = new Group()
  readonly cats: NpcCat[]
  private readonly agents: NpcAI[]
  private readonly frustum = new Frustum()
  private readonly projection = new Matrix4()
  private readonly bounds = new Sphere()
  private readonly previous = new Vector3()
  private readonly velocity = new Vector3()
  private initialized = false
  outlines = true

  constructor(world: Collision) {
    this.agents = residents.map(profile => new NpcAI(profile, world))
    this.cats = this.agents.map(ai => new NpcCat(ai))
    for (const cat of this.cats) this.root.add(cat.model.root)
    this.bounds.radius = 1.55
  }

  update(dt: number, player: Vector3, camera: PerspectiveCamera, reduced: boolean) {
    camera.updateMatrixWorld()
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projection)
    if (this.initialized && dt > 0) this.velocity.subVectors(player, this.previous).divideScalar(dt)
    this.previous.copy(player)
    this.initialized = true
    for (const cat of this.cats) {
      cat.ai.update(dt, this.agents, player, this.velocity)
      // Keep simulating offscreen. Skip the rig, tail buffer and draw calls.
      this.bounds.center.copy(cat.ai.position)
      this.bounds.center.y += .5
      const distance = this.bounds.center.distanceTo(camera.position)
      const visible = distance < 52 && this.frustum.intersectsSphere(this.bounds)
      cat.model.root.visible = visible
      if (visible) cat.draw(dt, distance, reduced, this.outlines)
    }
  }

  dispose() {
    for (const cat of this.cats) cat.dispose()
  }
}
