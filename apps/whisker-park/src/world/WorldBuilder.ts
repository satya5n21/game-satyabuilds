import { Group, Mesh, type Vector3 } from 'three'
import { OutlinePass } from '../style/OutlinePass'
import { ToonMaterial } from '../style/ToonMaterial'
import { flowers } from './Flowers'
import { Grass } from './Grass'
import { Paths } from './Paths'
import { parkCollision } from './ParkCollision'
import { playground } from './Playground'
import { fences, parkFurniture } from './Props'
import { terrain, hills } from './Terrain'
import { forest, shrubs, treeLayout } from './Trees'

export class ParkWorld {
  readonly root = new Group()
  readonly outlines = new OutlinePass()
  readonly collision
  private readonly grass: Grass
  private readonly materials = new Set<ToonMaterial>()

  constructor() {
    const paths = new Paths()
    const trees = treeLayout(paths)
    this.collision = parkCollision(trees)
    this.grass = new Grass(paths)
    const props = parkFurniture(), play = playground(), rails = fences(paths)
    this.root.add(terrain(paths, trees), hills(), ...forest(trees), ...shrubs(trees, paths, this.collision),
      ...flowers(paths), props, play, rails, this.grass.root)
    this.outlines.attach(props, 0x573840, .88)
    this.outlines.attach(play, 0x743842, .95)
    this.outlines.attach(rails, 0x946247, .51)
    this.root.traverse(obj => {
      if (obj instanceof Mesh && obj.material instanceof ToonMaterial) this.materials.add(obj.material)
    })
  }

  set rim(enabled: boolean) {
    for (const m of this.materials) m.uniforms.rim.value = enabled ? m.rimStrength : 0
  }

  update(t: number, camera: Vector3) {
    for (const m of this.materials) m.uniforms.windTime.value = t
    this.grass.update(camera)
  }

  dispose() {
    for (const m of this.materials) {
      m.uniforms.printMap.value?.dispose()
      m.dispose()
    }
    this.root.traverse(obj => {
      if (!(obj instanceof Mesh)) return
      if (obj.material instanceof ToonMaterial) obj.geometry.dispose()
      else obj.material.dispose()
    })
  }
}
