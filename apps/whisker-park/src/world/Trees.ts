import { BufferGeometry, Float32BufferAttribute, SphereGeometry, Vector3 } from 'three'
import { benches, featuredTrees } from '../data/worldLayout'
import { Batch, Tiles, randomStream, type Paint, type Point } from './Batch'
import type { Paths } from './Paths'
import type { Collision } from '../systems/Collision'

type Tree = readonly [number, number, number, number]
const bark: Paint = [0xb97045, 0x713d4b]
const palettes: Paint[][] = [
  [[0x80c93f, 0x339250], [0xabe239, 0x64af3c], [0xd7f255, 0x86cc3d]],
  [[0x43b750, 0x217b5d], [0x76d44b, 0x389d4a], [0xb1e952, 0x59bc46]],
  [[0xff91b9, 0xd96598], [0xffb4c8, 0xf37ba7], [0xffd4dc, 0xffabc0]],
  [[0x319c6a, 0x236d61], [0x59c570, 0x2a9961], [0x94de77, 0x44b66b]],
]

export function treeLayout(paths: Paths) {
  const rand = randomStream(191)
  const trees: Tree[] = [...featuredTrees]
  for (let i = 0; i < 670; i++) {
    const x = rand() * 86 - 43, z = rand() * 86 - 43
    const d = Math.hypot(x, z)
    if (d < 16 || d > 46 || paths.paved(x, z) || benches.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 2.5)) continue
    if (trees.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < (d < 32 ? 27 : 11))) continue
    trees.push([x, z, .66 + rand() * .72, rand() < .11 ? 2 : [0, 1, 3][i % 3]])
  }
  return trees
}

// Warped lobes with small leaf clusters that catch the sunlight at the silhouette.
const lobe = new SphereGeometry(1, 12, 9)
const v = new Vector3()
for (let i = 0; i < lobe.attributes.position.count; i++) {
  v.fromBufferAttribute(lobe.attributes.position, i)
  v.multiplyScalar(1 + .062 * Math.sin(v.x * 8 + v.z * 6) * Math.cos(10 * v.y) + .044 * Math.cos(11 * v.z + 4 * v.x))
  lobe.attributes.position.setXYZ(i, v.x, v.y, v.z)
}
lobe.computeVertexNormals()

const leaf = new BufferGeometry()
leaf.setAttribute('position', new Float32BufferAttribute([
  0, 0, 0, -.39, .16, .44, -.28, .27, .78, 0, .29, 1, .39, .16, .51,
], 3))
leaf.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 2, 1, 0, 3, 2, 0, 4, 3, 0])
leaf.setAttribute('normal', new Float32BufferAttribute(Array(5).fill([0, .92, .39]).flat(), 3))

function crown(b: Batch, p: Point, size: number, colors: Paint[], layer: number, rand: () => number, detail: number) {
  const [x, y, z] = p
  if (detail === 0) {
    b.oval(p, [size, size * .8, size], colors[layer], [0, 0, 0], 7, .058)
    return
  }
  b.add(lobe, p, [size, .81 * size, size], colors[layer], [0, rand() * 6, 0], .066)
  for (let i = 0; i < detail; i++) {
    const a = rand() * 6.28
    const u = rand() * 1.77 - .83
    const r = Math.sqrt(1 - u * u) * size * .99
    const s = size * (.065 + rand() * .135)
    const xx = x + Math.cos(a) * r, zz = z + Math.sin(a) * r
    const col = rand() > .44 ? colors[layer + 1] : colors[layer]
    if (i % 3 === 0) b.oval([xx, y + u * size * .8, zz], [s * 1.52, s * 1.11, s * 1.18], col, [.1, -a, u * .65], 7, .084)
    else b.at([xx, y + u * size * .81, zz], Math.PI / 2 - a, s, () => {
      for (const j of [-1, 0, 1]) b.add(leaf, [0, 0, 0], [.95, 1, 1.41], col, [.9 - u, j * .79, j * .34], .102)
    })
  }
}

export function forest(layout: Tree[]) {
  const rand = randomStream(313)
  const near = new Tiles(), far = new Tiles()
  for (const [x, z, scale, id] of layout) {
    const d = Math.hypot(x, z)
    const detail = d < 9 ? 87 : d < 14 ? 26 : d < 18 ? 12 : 0
    const b = (d > 29 ? far : near).get(x, z)
    const colors = palettes[id]
    b.at([x, 0, z], rand() * 6.28, scale, () => {
      b.pole([0, -.12, 0], [.12, 2.41, .12], .4, bark, .255, 9)
      b.pole([.12, 2.31, .12], [-.24, 4.8, .08], .27, bark, .13, 8)
      for (let i = 0; i < (detail ? 6 : 4); i++) {
        const a = i * 2.4
        const dx = Math.cos(a), dz = Math.sin(a)
        if (detail) {
          b.pole([dx * .8, -.045, dz * .8], [0, .71, 0], .09, bark, .245, 6)
          const elbow: Point = [dx * .98, 2.91 + i * .15, dz * .98]
          b.pole([.1, 1.9 + i * .18, .12], elbow, .175, bark, .12, 7)
          b.pole(elbow, [dx * 1.49, 4.35 + i * .16, dz * 1.49], .13, bark, .055, 6)
        }
        const r = detail ? 1.42 : 1.02
        crown(b, [r * dx, 4.08 + rand() * .6 + i * .095, r * dz], 1.25 + rand() * .49, colors, i > 3 ? 1 : 0, rand, detail)
      }
      crown(b, [0, 5.76, 0], 1.97, colors, 1, rand, detail)
      if (detail) crown(b, [.82, 5.48, -.92], 1.39, colors, 1, rand, detail)
    })
  }
  const distant = far.build(.05)
  for (const m of distant) m.castShadow = m.receiveShadow = false
  return [...near.build(.08), ...distant]
}

export function shrubs(layout: Tree[], paths: Paths, collision: Collision) {
  const tiles = new Tiles(), rand = randomStream(211)
  const clusters = [[-5.2, 4.35], [5.85, 4.46], [-6, 6.4], [7.5, 1.84], [-4.4, -5.4], [4.6, -5.65]]
  for (const [x, z] of layout) if (Math.hypot(x, z) < 32) clusters.push([x, z])
  for (const [x, z] of clusters) {
    for (let i = 0; i < 8; i++) {
      const px = x + rand() * 3.7 - 1.85, pz = z + rand() * 1.7 - .85
      if (paths.paved(px, pz)) continue
      if (benches.some(([bx, bz]) => Math.hypot(px - bx, pz - bz) < 1.93)) continue
      if (Math.hypot(px - 4.87, pz - 5.4) < .82) continue
      const b = tiles.get(px, pz)
      const s = .39 + rand() * .55
      collision.addShrub(px, pz, i === 2 || i === 4 ? s * .77 : s)
      if (i === 2 || i === 4) {
        b.oval([px, .07, pz], [s * .77, s * .52, s * .58], [0xccc8ae, 0x89859a], [.2, rand() * 3, .1], 7)
      } else {
        const color = palettes[i % 2]
        if (Math.hypot(px, pz) > 15) b.oval([px, s * .23, pz], [s, s * .8, s * .9], color[i % 3 ? 0 : 1], [0, rand() * 5, .1], 7, .036)
        else b.add(lobe, [px, s * .23, pz], [s, s * .8, s * .9], color[i % 3 ? 0 : 1], [0, rand() * 5, .1], .036)
      }
    }
  }
  return tiles.build(.06)
}
