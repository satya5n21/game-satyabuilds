import { BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute } from 'three'
import { beds } from '../data/worldLayout'
import { Tiles, type Paint, randomStream } from './Batch'
import type { Paths } from './Paths'

const colors: Paint[] = [
  [0xfffbef, 0xffc9cd], [0xff6587, 0xe33967], [0xffd43b, 0xff8c22],
  [0xff8caa, 0xe55094], [0xfffef2, 0xe8ccff], [0xbca0ff, 0x8859d1],
]
const petal = new BufferGeometry()
petal.setAttribute('position', new Float32BufferAttribute([
  0, 0, 0, -.54, .12, .56, -.34, .24, .94, 0, .28, 1, .34, .24, .94, .54, .12, .56,
], 3))
petal.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5])
petal.computeVertexNormals()
const disk = new CircleGeometry(1, 8).rotateX(-Math.PI / 2)

export function flowers(paths: Paths) {
  const tiles = new Tiles(), rand = randomStream(52)
  function bloom(x: number, z: number, h: number, color: Paint, close: boolean) {
    const b = tiles.get(x, z)
    const r = h * (.21 + rand() * .12)
    const a = rand() * 6.28
    b.pole([x, 0, z], [x, h, z], .012, [0x60b63b, 0x258850], .011, 4)
    if (close) {
      for (let j = 0; j < 2; j++) {
        b.add(petal, [x, h * .32, z], [r * .93, r, h * .51], [0x87d333, 0x2f9450], [-.58, j * Math.PI + a, .14])
      }
    }
    b.at([x, h, z], a, 1, () => {
      const tilt = rand() * .54 + .22
      for (let j = 0; j < 5; j++) {
        b.add(petal, [0, 0, 0], [r, r, r], color, [tilt, j * 1.257, 0], .01)
      }
      b.add(disk, [0, .016, 0], [r * .41, 1, r * .41], [0xffbb26, 0xfa8233], [tilt, 0, 0], .01)
    })
  }
  for (let i = 0; i < 120; i++) {
    const [cx, cz, rx, rz] = beds[i] ?? [rand() * 54 - 27, rand() * 54 - 27, .8 + rand() * 1.7, .52 + rand() * .6]
    if (i >= beds.length && Math.hypot(cx, cz) < 11) continue
    const near = i < beds.length || Math.hypot(cx, cz) < 17
    const count = near ? 56 : 18
    for (let j = 0; j < count; j++) {
      const a = rand() * 6.28, d = Math.sqrt(rand())
      const x = cx + Math.cos(a) * d * rx, z = cz + Math.sin(a) * d * rz
      if (paths.paved(x, z)) continue
      const color = colors[(i + (j % 4 === 0 ? 0 : j % 3 + 1)) % colors.length]
      bloom(x, z, .29 + rand() * .26, color, near)
    }
  }
  const patches = tiles.build(.11)
  for (const mesh of patches) {
    mesh.material.side = DoubleSide
    mesh.castShadow = false
  }
  return patches
}
