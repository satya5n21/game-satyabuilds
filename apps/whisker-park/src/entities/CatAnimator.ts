import { MathUtils } from 'three'
import type { CatRig } from './CatModelFactory'
import { walkSpeed, runSpeed, type Movement } from './Movement'

const tau = Math.PI * 2

// The stance stroke travels backwards at ground speed. During swing the paw
// lifts and returns to the front, easing into both contact points.
function reach(cycle: number, stance: number, length: number) {
  if (cycle < stance) return length * (.5 * stance - cycle)
  const swing = (cycle - stance) / (1 - stance)
  return -.5 * length * stance * Math.cos(Math.PI * swing)
}

function lift(cycle: number, stance: number) {
  return cycle < stance ? 0 : Math.sin(Math.PI * (cycle - stance) / (1 - stance))
}

export class CatAnimator {
  private time = 0
  private phase = 0
  private move = 0
  private run = 0
  private air = 0
  private squash = 0
  private glance = .64
  private nextBlink = 2.7
  private blinkCount = 0

  constructor(private readonly rig: CatRig, offset = 0) {
    if (offset) {
      this.glance = 0
      this.time = offset
      this.nextBlink = offset + .6 + (offset * 1.7) % 3
    }
  }

  update(dt: number, motion: Pick<Movement, 'speed' | 'grounded' | 'verticalSpeed' | 'landing'>, reduced: boolean, lookAround = 0) {
    const { speed, grounded, verticalSpeed, landing } = motion
    const { head, torso, eyes, ears, legs, tail } = this.rig
    const t = this.time += dt
    const idle = reduced ? 0 : t
    this.move = MathUtils.damp(this.move, MathUtils.smoothstep(speed, 0, .7), 19, dt)
    this.run = MathUtils.damp(this.run, MathUtils.smoothstep(speed, walkSpeed, runSpeed), 12, dt)
    this.air = MathUtils.damp(this.air, grounded ? 0 : 1, grounded ? 32 : 20, dt)
    this.squash = MathUtils.damp(this.squash, landing, 26, dt)
    const air = this.air
    const pitch = air * Math.tanh(verticalSpeed / 4)
    const squash = this.squash * (reduced ? .38 : 1)
    const move = this.move * (1 - air), run = this.run * (1 - air)
    const length = .82 + .64 * run
    this.phase = (this.phase + dt * speed * (1 - air) / length) % 1
    const stride = tau * this.phase
    const breath = Math.sin(idle * 2.46) * (1 - move)
    const bob = move * (.012 * Math.sin(2 * stride) + run * .033 * Math.cos(stride + .4)) - .14 * squash
    const sway = .016 * move * Math.sin(stride)
    torso.position.set(sway, .357 + .009 * breath + bob, 0)
    torso.rotation.set(run * .104 * Math.sin(stride) - pitch * .26, .055 * move * Math.sin(stride), -sway * 2)
    torso.scale.set(1 + .017 * breath + .12 * squash, 1 + .026 * breath - .13 * squash, 1 + run * .086 * Math.sin(stride))

    // Start with a glance over the shoulder, then look along the direction of travel.
    if (speed > .04) this.glance = 0
    const look = this.glance + (1 - move) * (.12 * Math.sin(idle * 1.26) + (reduced ? 0 : lookAround))
    head.position.set(sway * .54, .626 + bob * .69 + .011 * breath - run * .073 + pitch * .076, .286 + run * .055)
    head.rotation.order = 'YXZ'
    head.rotation.y = MathUtils.damp(head.rotation.y, look, 11, dt)
    head.rotation.x = -.133 + .025 * breath + move * (.105 + .058 * Math.sin(stride * 2)) - pitch * .21
    head.rotation.z = .068 * Math.sin(idle * 1.6) * (1 - move) - sway * 1.6
    const sinceBlink = t - this.nextBlink
    const blink = Math.abs(sinceBlink) < .108 ? Math.cos(sinceBlink * 14.54) ** 2 : 0
    if (sinceBlink >= .108) this.nextBlink += [3.85, 2.6, .32, 4.3][this.blinkCount++ % 4]
    for (let i = 0; i < 2; i++) {
      eyes[i].scale.y = 1 - .94 * blink
      const beat = (idle + i * 1.47) % 4.63
      const flick = beat < .32 ? Math.sin(beat * 19.63) * Math.sin(beat * 9.82) : 0
      ears[i].rotation.z = (i ? -1 : 1) * (.048 + .27 * flick + .07 * move)
      ears[i].rotation.x = -.07 - .29 * run + bob - air * .24
    }

    for (const { leg, upper, paw, thigh, sign, front } of legs) {
      const side = sign > 0 ? 1 : 0
      const walkCycle = (this.phase + side * .5 + (front ? .25 : 0)) % 1
      const runCycle = (this.phase + side * .106 + (front ? .46 : 0)) % 1
      // Stretch on takeoff, tuck at the apex, then reach for the ground.
      const z = move * MathUtils.lerp(reach(walkCycle, .54, .82), reach(runCycle, .29, 1.46), run)
        + (front ? .116 : -.132) * air
      const y = move * MathUtils.lerp(.093 * lift(walkCycle, .54), .154 * lift(runCycle, .29), run)
        + .104 * air + (front ? .094 : -.065) * pitch
      leg.position.set(sign * (front ? .113 : .132), 0, front ? .205 : -.237)
      paw.position.set(0, .072 + y, z + .035)
      paw.rotation.x = -y * 1.83
      const hip = torso.position.y - .012
      const span = hip - paw.position.y
      upper.position.set(sway * .41, hip - span * .5, z * .5)
      upper.rotation.x = -Math.atan2(z, span)
      upper.scale.y = .5 * Math.hypot(span, z) + .046
      if (thigh) thigh.position.set(sway, hip - .022, z * .29)
    }
    tail.update(idle, stride, move, run + .74 * air)
  }
}
