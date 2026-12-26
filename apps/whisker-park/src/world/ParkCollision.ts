import { benches, fencePanels, playLayout, seesawAngle, seesawScale, signPlacement } from '../data/worldLayout'
import { Collision } from '../systems/Collision'
import { slideHeight } from './SlidePath'

function tower(world: Collision) {
  const t = world.frame(...playLayout.tower)
  // Overlap the last tread with a recessed deck edge so the cat's chest
  // clears the lip while the paws are still climbing.
  t.box(0, .205, 1.97, 1.45, 1.745, 2.018)
  t.post(0, 0, 1.56, 3.43, 4.93)
  // The treads form one continuous incline, so each step doesn't jar the camera.
  const stairs = (_: number, z: number) => Math.min(2.018, (z + 2.29) * 2.018 / 1.42)
  t.box(0, -1.4, 1.31, 1.78, -2.02, 0, stairs)
  t.box(0, 2.35, 1.18, 3.14, -.09, .083, slideHeight)
  for (const side of [-1, 1]) {
    for (const z of [-.78, .78]) t.post(.82 * side, z, .13, 0, 3.69)
    t.box(.82 * side, 0, .14, 1.56, 2, 3.016)
    t.box(.656 * side, -1.39, .12, 1.28, -2, .96, stairs)
    t.box(.58 * side, 2.35, .204, 3.14, -.105, .32, slideHeight)
    t.post(.56 * side, 1.18, .064, 1.93, 2.62)
    t.post(.48 * side, 3.56, .075, 0, .34)
  }
}

function swings(world: Collision) {
  const s = world.frame(...playLayout.swings)
  s.box(0, 0, 4.76, .23, 3.02, 3.25)
  for (const x of [-2.08, 2.08]) {
    s.box(x, 0, .16, 1.46, 1.088, 1.232)
    for (const side of [-1, 1]) {
      // Break each inclined support into short overlapping sections.
      for (let i = 0; i < 5; i++) s.box(x, side * (1.03 - i * .228), .20, .414, i * .62, (i + 1) * .63)
    }
  }
  for (const x of [-.94, .94]) {
    s.box(x, 0, .96, .455, .541, .679)
    for (const side of [-1, 1]) s.post(x + .415 * side, 0, .031, .64, 3.13)
  }
}

function sandbox(world: Collision) {
  const sand = world.frame(...playLayout.sandbox)
  sand.box(0, 0, 3.46, 2.37, 0, .26)
  for (const s of [-1, 1]) {
    sand.box(0, 1.23 * s, 3.68, .28, 0, .431)
    sand.box(1.77 * s, 0, .27, 2.34, 0, .431)
    for (const t of [-1, 1]) sand.box(1.66 * s, 1.12 * t, .51, .51, 0, .483)
  }
  sand.post(-.65, -.24, .235, .26, 1.08)
  sand.post(-.21, .053, .235, .26, .82)
  sand.post(-.94, .18, .235, .26, .73)
  sand.post(.78, .21, .22, .26, .7)
  sand.post(1.18, -.33, .075, .26, 1.09)
}

function seesaw(world: Collision) {
  const beam = world.frame(...playLayout.seesaw, seesawScale)
  const slope = (x: number) => Math.tan(seesawAngle) * x
  beam.box(0, 0, 3.57, .406, .65, .816, slope)
  for (const s of [-1, 1]) {
    beam.post(0, s * .28, .22, 0, .76)
    beam.box(s * 1.437, 0, .64, .521, .776, .907, slope)
    beam.box(s * .873 + .115, 0, .13, .66, .69 - .213 * s, 1.275 - .213 * s)
    beam.post(s * 1.491, 0, .187, 0, .161)
  }
}

export function parkCollision(trees: readonly (readonly [number, number, number, number])[]) {
  const world = new Collision()
  for (const [x, z, size] of trees) world.frame(x, z).post(0, 0, .435 * size, 0, 4.8 * size)
  for (const [x, z, yaw] of benches) {
    const seat = world.frame(x, z, yaw)
    seat.box(0, .015, 2.56, .744, .39, .586)
    seat.box(0, -.34, 2.56, .17, .57, 1.325)
    for (const side of [-1, 1]) seat.box(side * 1.05, 0, .16, .65, .5, .88)
  }
  const sign = world.frame(...signPlacement)
  sign.post(0, 0, .102, 0, 1.77)
  sign.box(0, .09, 1.3, .16, .92, 1.52)
  for (const [x, z, yaw, count] of fencePanels) {
    world.frame(x, z, yaw).box(.21 * (count - 1), 0, count * .42, .15, 0, 1.006)
  }
  tower(world)
  swings(world)
  sandbox(world)
  seesaw(world)
  return world
}
