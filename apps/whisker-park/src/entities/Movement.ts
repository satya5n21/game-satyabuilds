import { MathUtils, Vector3, type Vector2 } from 'three'
import type { Collision } from '../systems/Collision'

export const walkSpeed = 1.65
export const runSpeed = 4.1
const gravity = 18
const impulse = 6.55

export class Movement {
  readonly position = new Vector3(-.08, 0, 9.74)
  yaw = -.86
  speed = 0
  grounded = true
  landing = 0
  private grace = 0
  private buffer = 0
  private readonly velocity = new Vector3()

  get verticalSpeed() {
    return this.velocity.y
  }

  update(dt: number, input: Vector2, running: boolean, cameraYaw: number, jump: boolean, world: Collision) {
    if (jump) this.buffer = .12
    if (dt <= 0) return
    const c = Math.cos(cameraYaw), s = Math.sin(cameraYaw)
    const target = running ? runSpeed : walkSpeed
    const vx = (input.x * c + input.y * s) * target
    const vz = (input.y * c - input.x * s) * target
    const { x, z } = this.position
    // Even a long frame travels less than 3.5 cm per collision check.
    const count = Math.ceil(dt * 120)
    const step = dt / count
    const v = this.velocity
    for (let i = 0; i < count; i++) {
      this.landing *= Math.exp(-16 * step)
      if (this.grounded) this.grace = .085
      if (this.buffer > 0 && this.grace > 0) {
        v.y = impulse
        this.grounded = false
        this.buffer = this.grace = this.landing = 0
      }
      this.grace = Math.max(0, this.grace - step)
      this.buffer = Math.max(0, this.buffer - step)

      const rate = this.grounded ? (input.lengthSq() ? 16 : 23) : 9
      v.x = MathUtils.damp(v.x, vx, rate, step)
      v.z = MathUtils.damp(v.z, vz, rate, step)
      if (v.x ** 2 + v.z ** 2 < .0004) v.x = v.z = 0
      v.y -= gravity * step
      const impact = -v.y
      const contact = world.move(this.position, v, step, this.grounded)
      if (contact && !this.grounded) this.landing = MathUtils.clamp(impact / impulse, 0, 1)
      this.grounded = contact
    }
    const dx = this.position.x - x, dz = this.position.z - z
    this.speed = Math.hypot(dx, dz) / dt
    if (this.speed > .04) {
      const angle = Math.atan2(dx, dz) - this.yaw
      this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-20 * dt))
    }
  }
}
