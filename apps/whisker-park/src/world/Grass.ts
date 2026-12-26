import {
  DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Float32BufferAttribute, Mesh, Sphere, Vector3,
} from 'three'
import { ToonMaterial } from '../style/ToonMaterial'
import { randomStream } from './Batch'
import type { Paths } from './Paths'

const tile = 6
export class Grass {
  readonly root = new Group()
  private readonly material = new ToonMaterial({ base: 0xffffff, shade: 0xffffff, grass: true, rim: 0 })
  private readonly chunks: Mesh<InstancedBufferGeometry>[] = []

  constructor(paths: Paths) {
    this.material.side = DoubleSide
    const rand = randomStream(827)
    for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) {
      const x = i * tile, z = j * tile
      const blades: number[] = [], directions: number[] = []
      for (let k = 0; k < tile * tile * 30; k++) {
        const cx = x + rand() * tile, cz = z + rand() * tile
        const patch = .5 + .25 * Math.sin(cx * 1.6 + cz) + .25 * Math.sin(cz * 2.95 - cx * .74)
        const h = (.135 + rand() * .16) * (.74 + patch * .75)
        const t = rand() * .54 + patch * .46
        for (let l = 0; l < 4; l++) {
          const px = cx + rand() * .24 - .12, pz = cz + rand() * .24 - .12
          if (paths.paved(px, pz)) continue
          const a = rand() * 6.28
          blades.push(px, pz, h * (.67 + rand() * .62), t)
          directions.push(Math.sin(a), Math.cos(a))
        }
      }
      if (!blades.length) continue
      const geo = new InstancedBufferGeometry()
      geo.setAttribute('position', new Float32BufferAttribute([-.19, 0, 0, .19, 0, 0, -.104, .56, 0, .104, .56, 0, 0, 1, 0], 3))
      geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4])
      geo.setAttribute('blade', new InstancedBufferAttribute(new Float32Array(blades), 4))
      geo.setAttribute('direction', new InstancedBufferAttribute(new Float32Array(directions), 2))
      geo.boundingSphere = new Sphere(new Vector3(x + tile / 2, .2, z + tile / 2), tile * .76)
      const chunk = new Mesh(geo, this.material)
      chunk.receiveShadow = true
      this.chunks.push(chunk)
      this.root.add(chunk)
    }
  }

  update(camera: Vector3) {
    for (const chunk of this.chunks) {
      const geo = chunk.geometry
      const d = geo.boundingSphere!.center.distanceTo(camera)
      chunk.visible = d < 34
      // Instances are in random spatial order, so prefixes give stable, thinner far grass.
      geo.instanceCount = Math.ceil(geo.attributes.blade.count * Math.min(1, 110 / (d * d)))
    }
  }
}
