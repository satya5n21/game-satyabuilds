import { MathUtils, Vector3 } from 'three'
import { randomStream } from '../core/Random'
import type { Resident } from '../data/cats'
import type { Collision } from './Collision'

const spacing = 1.18
const tau = 2 * Math.PI
const sidestepPace = 2.75

// Each cat owns its random stream, so camera visibility never changes its route.
export class NpcAI {
  readonly position = new Vector3()
  yaw: number
  speed = 0
  look = 0
  private readonly target = new Vector3()
  private readonly random
  private rest: number
  private pace = 0

  constructor(readonly resident: Resident, private readonly world: Collision) {
    this.random = randomStream(resident.seed)
    this.yaw = resident.yaw
    this.rest = resident.rest
    const [x, z] = resident.home
    this.position.set(x, 0, z)
    this.target.copy(this.position)
  }

  private clear(x: number, z: number, others: readonly NpcAI[], player: Vector3) {
    if (!this.world.canRoam(x, z)) return false
    for (const cat of others) {
      if (cat === this) continue
      if ((x - cat.position.x) ** 2 + (z - cat.position.z) ** 2 < spacing ** 2) return false
    }
    // Allow motion away from the player even if they ran into this cat.
    const distance = (x - player.x) ** 2 + (z - player.z) ** 2
    return distance >= 1.4 ** 2 || distance > (this.position.x - player.x) ** 2 + (this.position.z - player.z) ** 2
  }

  private routeClear(dx: number, dz: number, others: readonly NpcAI[], player: Vector3) {
    const samples = Math.ceil(Math.hypot(dx, dz) / .2)
    for (let i = 1; i <= samples; i++) {
      if (!this.clear(this.position.x + dx * i / samples, this.position.z + dz * i / samples, others, player)) return false
    }
    return true
  }

  // Anticipate a walking or running player. Try the nearer side of the
  // player's path first, leaving their input and collision response untouched.
  private giveWay(others: readonly NpcAI[], player: Vector3, velocity: Vector3) {
    const speed = Math.hypot(velocity.x, velocity.z)
    if (speed < 1 || player.y > .96) return
    const x = this.position.x - player.x, z = this.position.z - player.z
    const along = (x * velocity.x + z * velocity.z) / speed
    const across = (x * velocity.z - z * velocity.x) / speed
    if (along <= 0 || along > .71 * speed + .43 || Math.abs(across) >= .94) return
    const side = across < 0 ? -1 : 1
    for (const offset of [side * 1.42 - across, -side * 1.42 - across]) {
      const dx = velocity.z * offset / speed, dz = -velocity.x * offset / speed
      if (!this.routeClear(dx, dz, others, player)) continue
      this.target.set(this.position.x + dx, 0, this.position.z + dz)
      this.rest = 0
      this.pace = sidestepPace
      return
    }
  }

  private chooseRoute(others: readonly NpcAI[], player: Vector3) {
    const { x, z } = this.position
    const { home, range, pace } = this.resident
    const radius = Math.hypot(x - home[0], z - home[1])
    // Pick a reachable stretch of open ground. Shorten the search in narrow
    // gaps and bias back toward home when the cat is far from its usual spot.
    for (let attempt = 0; attempt < 18; attempt++) {
      const angle = radius > range * .8 && attempt < 6
        ? Math.atan2(home[0] - x, home[1] - z) + (this.random() - .5) * 2.3
        : this.random() * tau
      const length = attempt < 12 ? 1.6 + this.random() * Math.min(4, range * .72) : .8 + this.random()
      const dx = Math.sin(angle) * length, dz = Math.cos(angle) * length
      if (Math.hypot(x + dx - home[0], z + dz - home[1]) > Math.max(radius, range)) continue
      if (!this.routeClear(dx, dz, others, player)) continue
      this.target.set(x + dx, 0, z + dz)
      this.pace = pace * (.84 + this.random() * .32)
      return
    }
    this.pause(.45 + this.random() * .5)
  }

  private pause(duration: number) {
    this.rest = duration
    this.speed = this.pace = 0
    this.look = (this.random() - .5) * 1.25
  }

  update(dt: number, others: readonly NpcAI[], player: Vector3, velocity?: Vector3) {
    if (dt <= 0) return
    if (velocity && this.pace !== sidestepPace) this.giveWay(others, player, velocity)
    if (this.rest > 0) {
      this.rest -= dt
      if (this.rest > 0 && this.position.distanceToSquared(player) >= 1.14 ** 2) return
      this.rest = 0
    }
    if (!this.pace) this.chooseRoute(others, player)
    if (!this.pace) return

    const dx = this.target.x - this.position.x, dz = this.target.z - this.position.z
    const distance = Math.hypot(dx, dz)
    if (distance < .045) {
      this.pause(1.6 + this.random() * 3.8)
      return
    }
    const angle = Math.atan2(dx, dz) - this.yaw
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
    const turning = (this.pace === sidestepPace ? 12 : 4.6) * dt
    this.yaw += MathUtils.clamp(turn, -turning, turning)
    this.look = MathUtils.clamp(turn, -.44, .44)
    const desired = Math.min(this.pace, distance * 4) * (1 - MathUtils.smoothstep(Math.abs(turn), .06, .48))
    this.speed = MathUtils.damp(this.speed, desired, 9, dt)
    const step = Math.min(distance, this.speed * dt)
    if (step === 0) return

    // Recheck the next step for moving cats. A blocked route is discarded
    // instead of continuing to play a walk cycle against the obstruction.
    const x = this.position.x + dx * step / distance, z = this.position.z + dz * step / distance
    if (!this.clear(x, z, others, player)) {
      this.pause(.25 + this.random() * .55)
      return
    }
    this.position.set(x, 0, z)
  }
}
