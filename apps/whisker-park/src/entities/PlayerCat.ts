import { Vector3 } from 'three'
import { contactShadow } from './ContactShadow'
import type { Input } from '../core/Input'
import type { Collision } from '../systems/Collision'
import { CatAnimator } from './CatAnimator'
import { createCat } from './CatModelFactory'
import { Movement } from './Movement'

const up = new Vector3(0, 1, 0)

export class PlayerCat {
  readonly model = createCat()
  readonly motion = new Movement()
  readonly shadow = contactShadow()
  private readonly normal = new Vector3()
  private readonly tilt = up.clone()
  private readonly contacts = this.model.legs.map(() => {
    const mesh = this.shadow.clone()
    mesh.material = this.shadow.material.clone()
    mesh.scale.set(.31, .235, 1)
    this.model.root.add(mesh)
    return mesh
  })
  private readonly animator = new CatAnimator(this.model)

  constructor(private readonly world: Collision) {
    this.model.root.add(this.shadow)
    this.model.head.rotation.y = .64
  }

  update(dt: number, input: Input, cameraYaw: number, reduced: boolean) {
    this.motion.update(dt, input.direction, input.running, cameraYaw, input.takeJump(), this.world)
    this.model.root.position.copy(this.motion.position)
    this.animator.update(dt, this.motion, reduced)
    const { x, y, z } = this.motion.position
    const gap = y - this.world.surface(x, z, y, this.normal)
    // Tilt the rig and its paw contacts together on the slide and seesaw.
    this.tilt.lerp(this.motion.grounded ? this.normal : up, 1 - Math.exp(-20 * dt)).normalize()
    this.model.root.quaternion.setFromUnitVectors(up, this.tilt)
    this.model.root.rotateY(this.motion.yaw)
    this.shadow.position.y = .008 - gap
    this.shadow.material.opacity = .52 / (1 + gap * 1.7)
    for (let i = 0; i < this.contacts.length; i++) {
      const { leg, paw } = this.model.legs[i]
      const shadow = this.contacts[i]
      const u = leg.position.x, v = leg.position.z + paw.position.z
      shadow.visible = this.shadow.visible && this.motion.grounded
      shadow.position.set(u, .01, v)
      shadow.material.opacity = Math.max(0, .82 - paw.position.y * 4.9)
    }
  }

  dispose() {
    for (const mesh of this.contacts) mesh.material.dispose()
    this.shadow.material.map?.dispose()
    this.shadow.material.dispose()
    this.shadow.geometry.dispose()
    this.model.dispose()
  }
}
