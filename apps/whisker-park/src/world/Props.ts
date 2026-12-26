import { benches, fencePanels, signPlacement } from '../data/worldLayout'
import { Batch, type Paint } from './Batch'
import type { Paths } from './Paths'

const wood: Paint = [0xe9944c, 0xa6533a]
const honey: Paint = [0xffb350, 0xba653f]
const iron: Paint = [0x436778, 0x283853]
const brass: Paint = [0xffdd67, 0xce7d30]
const white: Paint = [0xfff4ca, 0xdca678]

export function paw(b: Batch, paint: Paint) {
  b.oval([0, -.061, 0], [.128, .097, .023], paint)
  b.oval([0, -.007, 0], [.084, .09, .025], paint)
  for (const s of [-1, 1]) {
    b.oval([s * .059, .135, 0], [.045, .062, .019], paint, [0, 0, s * -.14])
    b.oval([s * .156, .063, 0], [.042, .056, .018], paint, [0, 0, s * -.49])
  }
}

function bench(b: Batch) {
  for (let i = 0; i < 4; i++) {
    b.box([0, .54, .3 - i * .19], [2.56, .091, .174], i % 2 ? wood : honey)
  }
  for (let i = 0; i < 3; i++) {
    const y = .79 + i * .217, z = -.27 - i * .043
    b.box([0, y, z], [2.56, .193, .087], i % 2 ? wood : honey, [-.18, 0, 0])
    for (const s of [-1, 1]) b.oval([s * 1.045, y, z + .05], [.027, .027, .018], brass, [0, 0, 0], 6)
  }
  for (const x of [-1.05, 1.05]) {
    b.box([x, .45, 0], [.115, .105, .84], iron)
    for (const s of [-1, 1]) {
      b.pole([x, 0, .32 * s], [x, .5, .21 * s], .063, iron)
      b.box([x, .054, .32 * s], [.17, .09, .18], iron)
    }
    b.pole([x, .42, -.26], [x, 1.32, -.427], .065, iron)
    b.pole([x, .48, .29], [x, .811, .29], .047, iron)
    b.pole([x, .811, -.31], [x, .811, .29], .052, iron)
    b.oval([x, .811, .29], [.069, .069, .069], brass)
    b.box([x, .838, -.015], [.16, .081, .65], wood, [0, 0, 0], .14)
  }
}

function sign(b: Batch) {
  b.pole([0, 0, 0], [0, 1.68, 0], .102, wood)
  b.oval([0, 1.68, 0], [.132, .088, .132], honey)
  b.box([0, 1.22, .09], [1.3, .59, .13], wood, [0, 0, .035], .1)
  b.box([0, 1.22, .163], [1.18, .48, .035], honey, [0, 0, .035], .12)
  b.at([-.24, 1.22, .196], 0, 1.06, () => paw(b, white))
  b.box([.224, 1.22, .2], [.42, .078, .03], white)
  for (const s of [-1, 1]) b.box([.39, 1.22 + s * .07, .2], [.2, .08, .03], white, [0, 0, s * -.74])
}

export function parkFurniture() {
  const b = new Batch()
  for (const [x, z, yaw] of benches) b.at([x, 0, z], yaw, 1, () => bench(b))
  const [x, z, yaw] = signPlacement
  b.at([x, 0, z], yaw, 1, () => sign(b))
  return b.build(.23, .08)
}

export function fences(paths: Paths) {
  const b = new Batch()
  function panel(x: number, z: number, yaw: number, count: number) {
    b.at([x, 0, z], yaw, 1, () => {
      for (let i = 0; i < count; i++) {
        const u = i * .42
        b.box([u, .453, 0], [.29, .91, .092], white)
        b.oval([u, .904, 0], [.145, .102, .046], white, [0, 0, 0], 8)
      }
      for (const y of [.32, .7]) b.box([.21 * (count - 1), y, -.07], [count * .42, .105, .085], wood)
    })
  }
  for (const [x, z, yaw, count] of fencePanels) panel(x, z, yaw, count)
  // Perimeter rails leave each trail open.
  for (let i = 0; i < 112; i++) {
    const a = i * Math.PI / 56
    const x = 39 * Math.sin(a), z = 39 * Math.cos(a)
    if (paths.paved(x, z)) continue
    b.at([x, 0, z], a, 1, () => {
      b.box([0, .61, 0], [.18, 1.22, .18], wood)
      for (const y of [.39, .93]) b.box([1.1, y, 0], [2.25, .129, .1], honey)
    })
  }
  return b.build(.08)
}
