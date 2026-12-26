import {
  BufferGeometry, Float32BufferAttribute, LatheGeometry, TorusGeometry, Vector2,
} from 'three'
import { Batch, type Paint, type Point } from './Batch'
import { playLayout, seesawAngle, seesawScale } from '../data/worldLayout'
import { slidePath } from './SlidePath'
import { paw } from './Props'

const teal: Paint = [0x27d2c0, 0x137890]
const red: Paint = [0xff5543, 0xc52e43]
const orange: Paint = [0xff8c28, 0xd74e23]
const gold: Paint = [0xffdc3b, 0xf99625]
const blue: Paint = [0x51bfff, 0x3264bd]
const cream: Paint = [0xfff4cf, 0xd9ab85]
const wood: Paint = [0xf5a652, 0xb95239]
const steel: Paint = [0x596883, 0x2d3652]

function slide(b: Batch) {
  // Sweep a shallow channel and raised, rounded safety rails along one slope.
  const path = slidePath
  function sweep(x: number, width: number, height: number, lift: number, paint: Paint) {
    const points: number[] = [], indices: number[] = []
    const segments = 28, sides = 12
    for (let i = 0; i <= segments; i++) {
      const p = path.getPoint(i / segments), tangent = path.getTangent(i / segments)
      for (let j = 0; j < sides; j++) {
        const a = j * 2 * Math.PI / sides
        const u = Math.cos(a), v = Math.sin(a)
        const dy = height * Math.sign(v) * Math.abs(v) ** .52 + lift
        points.push(x + width * Math.sign(u) * Math.abs(u) ** .52, p.y + dy * tangent.z, p.z - dy * tangent.y)
        const index = i * sides + j, next = i * sides + (j + 1) % sides
        if (i < segments) indices.push(index, next, index + sides, next, next + sides, index + sides)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(points, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    b.add(geo, [0, 0, 0], [1, 1, 1], paint)
    for (const t of [0, 1]) {
      const p = path.getPoint(t)
      b.oval([x, p.y + lift, p.z], [width, height, .092], paint, [0, 0, 0], 16)
    }
  }
  sweep(0, .59, .074, 0, gold)
  for (const s of [-1, 1]) {
    sweep(s * .58, .102, .194, .104, red)
    b.pole([s * .48, 0, 3.56], [s * .48, .34, 3.56], .075, teal)
    b.pole([s * .56, 1.93, 1.18], [s * .56, 2.55, 1.18], .063, orange)
    b.pole([s * .56, 2.55, 1.18], [s * .76, 2.98, .72], .063, orange)
    b.oval([s * .56, 2.55, 1.18], [.064, .064, .064], orange)
  }
}

function tower(b: Batch) {
  for (const x of [-.82, .82]) for (const z of [-.78, .78]) {
    b.pole([x, 0, z], [x, 3.69, z], .111, teal)
    for (const y of [.15, 1.85, 3.49]) b.pole([x, y - .093, z], [x, y + .093, z], .139, gold)
  }
  b.box([0, 1.86, 0], [1.97, .23, 1.86], orange)
  for (let i = 0; i < 8; i++) b.box([0, 1.992, i * .212 - .742], [1.74, .052, .19], wood)
  for (const x of [-.82, .82]) {
    for (let j = -2; j <= 2; j++) b.pole([x, 2, j * .26], [x, 2.93, j * .26], .042, cream)
    b.pole([x, 2.94, -.78], [x, 2.94, .78], .076, red)
    b.pole([x * .8, 0, -2.18], [x * .8, 2.08, -.77], .069, teal)
    b.pole([x * .8, .26, -2.01], [x * .8, 1, -2.01], .047, gold)
    b.pole([x * .8, 1, -2.01], [x * .8, 2.98, -.75], .058, gold)
  }
  for (let i = 1; i <= 7; i++) b.box([0, i * .265, -2.22 + i * .19], [1.31, .102, .27], i % 2 ? orange : gold)
  slide(b)

  const roof = new LatheGeometry([
    new Vector2(0, 3.51), new Vector2(1.48, 3.51), new Vector2(1.59, 3.62),
    new Vector2(1.56, 3.72), new Vector2(1.21, 3.96), new Vector2(.63, 4.58),
    new Vector2(.31, 4.86), new Vector2(0, 4.93),
  ], 32)
  b.add(roof, [0, 0, 0], [1, 1, 1], red)
  b.pole([0, 3.51, 0], [0, 3.63, 0], 1.56, gold, 1.6, 32)
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12
    b.oval([Math.sin(a) * 1.44, 3.52, Math.cos(a) * 1.44], [.22, .16, .091], i % 2 ? gold : cream, [0, a, 0])
  }
  b.pole([0, 4.7, 0], [0, 5.74, 0], .04, wood)
  b.oval([0, 4.91, 0], [.202, .17, .202], gold)
  b.oval([0, 5.77, 0], [.08, .08, .08], gold)
  // A pennant with a rounded attachment and a tapered tip.
  b.pole([0, 5.48, 0], [.87, 5.38, 0], .246, teal, .006, 3)
  b.pole([0, 3.54, 1.38], [0, 3.54, 1.64], .436, orange, .436, 28)
  b.pole([0, 3.54, 1.63], [0, 3.54, 1.68], .366, cream, .366, 28)
  b.at([0, 3.51, 1.69], 0, 1.41, () => paw(b, red))
}

function swings(b: Batch) {
  for (const x of [-2.08, 2.08]) {
    for (const s of [-1, 1]) {
      b.pole([x, .06, s * 1.13], [x, 3.13, 0], .088, teal)
      b.pole([x, 0, s * 1.15], [x, .3, s * 1.04], .118, red)
    }
    b.pole([x, 1.16, -.73], [x, 1.16, .73], .072, orange)
    b.oval([x, 3.13, 0], [.203, .203, .203], red)
  }
  b.pole([-2.38, 3.13, 0], [2.38, 3.13, 0], .112, gold)
  for (const x of [-.94, .94]) {
    for (const side of [-.415, .415]) {
      b.pole([x + side - .06, 3.13, 0], [x + side + .06, 3.13, 0], .148, orange)
      b.pole([x + side, 3, 0], [x + side, .82, 0], .024, steel, .024, 7)
      for (const s of [-1, 1]) b.pole([x + side, .89, 0], [x + side, .63, s * .159], .023, steel, .023, 6)
      b.oval([x + side, .89, 0], [.055, .064, .056], gold)
    }
    b.box([x, .61, 0], [.96, .138, .455], red, [0, 0, 0], .17)
  }
}

function sandbox(b: Batch) {
  const sand: Paint = [0xffe4a1, 0xd89854]
  b.box([0, .13, 0], [3.46, .26, 2.37], sand)
  for (const s of [-1, 1]) {
    b.box([0, .185, 1.23 * s], [3.68, .37, .18], wood)
    b.box([1.77 * s, .185, 0], [.18, .37, 2.42], wood)
    b.box([0, .385, s * 1.23], [3.68, .091, .28], teal)
    b.box([s * 1.77, .385, 0], [.27, .091, 2.34], teal)
    for (const t of [-1, 1]) b.box([1.66 * s, .428, t * 1.12], [.51, .109, .51], gold, [0, 0, 0], .113)
  }
  b.oval([-.45, .24, -.1], [1, .176, .81], sand)
  for (const [x, z, h] of [[-.65, -.24, .68], [-.21, .053, .42], [-.94, .18, .33]]) {
    b.pole([x, .32, z], [x, h + .32, z], .235, sand, .18)
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3
      b.box([x + .136 * Math.cos(a), h + .346, z + .136 * Math.sin(a)], [.09, .102, .1], sand, [0, -a, 0])
    }
  }
  b.pole([-.65, .89, -.24], [-.65, 1.32, -.24], .015, wood)
  b.box([-.79, 1.233, -.24], [.27, .158, .018], red)
  b.pole([.78, .26, .21], [.78, .65, .21], .159, blue, .216, 16)
  b.pole([.78, .65, .21], [.78, .695, .21], .226, cream, .226, 16)
  b.add(new TorusGeometry(.21, .022, 6, 16, Math.PI), [.78, .683, .21], [1, 1, 1], gold)
  b.pole([1.28, .26, -.27], [1.1, .93, -.39], .032, red)
  b.add(new TorusGeometry(.092, .028, 6, 12), [1.095, .986, -.392], [1, 1, 1], red)
  b.box([1.26, .382, -.278], [.19, .25, .056], orange, [0, 0, .27])
}

function seesaw(b: Batch) {
  const angle = seesawAngle
  for (const s of [-1, 1]) {
    b.pole([0, 0, s * .28], [0, .69, s * .28], .25, teal, .111)
    b.oval([0, .69, .38 * s], [.127, .127, .079], red)
  }
  b.pole([0, .67, -.36], [0, .67, .36], .087, steel)
  b.box([0, .733, 0], [3.68, .161, .406], gold, [0, 0, angle])
  for (const s of [-1, 1]) {
    const seat: Point = [s * 1.437, .842 - s * .366, 0]
    b.box(seat, [.66, .126, .521], red, [0, 0, angle], .12)
    const y = .73 - s * .213
    b.pole([s * .873, y, 0], [s * .873 + .115, y + .49, 0], .048, teal)
    b.pole([s * .873 + .115, y + .49, -.31], [s * .873 + .115, y + .49, .31], .054, teal)
    b.pole([s * 1.491, 0, 0], [s * 1.491, .161, 0], .187, steel)
  }
}

export function playground() {
  const b = new Batch()
  const parts = { tower, swings, sandbox, seesaw }
  for (const key of Object.keys(parts) as (keyof typeof parts)[]) {
    const [x, z, yaw] = playLayout[key]
    b.at([x, 0, z], yaw, key === 'seesaw' ? seesawScale : 1, () => parts[key](b))
  }
  return b.build(.32, .32)
}
