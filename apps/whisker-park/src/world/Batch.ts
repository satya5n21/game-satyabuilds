import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute,
  Matrix3, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ToonMaterial } from '../style/ToonMaterial'

export type Point = [number, number, number]
export type Paint = [number, number]
const up = new Vector3(0, 1, 0)
const shapes = new Map<string, BufferGeometry>()
function shape(key: string, build: () => BufferGeometry) {
  if (!shapes.has(key)) shapes.set(key, build())
  return shapes.get(key)!
}

export { randomStream } from '../core/Random'

// Group vegetation spatially so off-camera groves can be culled as a unit.
export class Tiles {
  private cells = new Map<string, Batch>()

  get(x: number, z: number) {
    const key = Math.floor(x / 15) + ':' + Math.floor(z / 15)
    if (!this.cells.has(key)) this.cells.set(key, new Batch())
    return this.cells.get(key)!
  }

  build(rim: number) {
    return [...this.cells.values()].map(batch => batch.build(rim))
  }
}

// Bake local transforms and two paint colors into a single indexed draw per batch.
export class Batch {
  private frame = new Matrix4()
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private shades: number[] = []
  private bends: number[] = []
  private indices: number[] = []

  at(origin: Point, yaw: number, scale: number, draw: () => void) {
    const saved = this.frame
    const local = new Matrix4().makeRotationY(yaw).scale(new Vector3().setScalar(scale))
    this.frame = saved.clone().multiply(local.setPosition(...origin))
    draw()
    this.frame = saved
  }

  add(geo: BufferGeometry, pos: Point, size: Point, paint: Paint, rotation: Point | Quaternion = [0, 0, 0], bend = 0) {
    const q = rotation instanceof Quaternion ? rotation : new Quaternion().setFromEuler(new Euler(...rotation))
    const world = new Matrix4().compose(new Vector3(...pos), q, new Vector3(...size)).premultiply(this.frame)
    const normal = new Matrix3().getNormalMatrix(world)
    const a = new Color(paint[0]), b = new Color(paint[1])
    const offset = this.positions.length / 3
    const v = new Vector3()
    const { position, normal: n } = geo.attributes
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(world)
      this.positions.push(v.x, v.y, v.z)
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal)
      this.normals.push(v.x, v.y, v.z)
      this.colors.push(a.r, a.g, a.b)
      this.shades.push(b.r, b.g, b.b)
      this.bends.push(bend)
    }
    const count = geo.index?.count ?? position.count
    for (let i = 0; i < count; i++) this.indices.push(offset + (geo.index ? geo.index.getX(i) : i))
  }

  box(p: Point, size: Point, paint: Paint, angle: Point = [0, 0, 0], radius = 0) {
    const geo = radius ? shape('round' + radius, () => new RoundedBoxGeometry(1, 1, 1, 1, radius))
      : shape('box', () => new BoxGeometry())
    this.add(geo, p, size, paint, angle)
  }

  oval(p: Point, radii: Point, paint: Paint, angle: Point = [0, 0, 0], sides = 10, bend = 0) {
    const geo = shape('oval' + sides, () => new SphereGeometry(1, sides, Math.ceil(sides * .65)))
    this.add(geo, p, radii, paint, angle, bend)
  }

  pole(from: Point, to: Point, r: number, paint: Paint, top = r, sides = 10) {
    const a = new Vector3(...from), b = new Vector3(...to)
    const dir = b.clone().sub(a)
    const q = new Quaternion().setFromUnitVectors(up, dir.clone().normalize())
    const ratio = Math.round(top / r * 100) / 100
    const geo = shape('pole' + ratio + ':' + sides, () => new CylinderGeometry(ratio, 1, 1, sides))
    this.add(geo, a.lerp(b, .5).toArray(), [r, dir.length(), r], paint, q)
  }

  build(rim = .12, gloss = 0) {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('paint', new Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('shadowPaint', new Float32BufferAttribute(this.shades, 3))
    geo.setAttribute('bend', new Float32BufferAttribute(this.bends, 1))
    geo.setIndex(this.indices)
    const mesh = new Mesh(geo, new ToonMaterial({ base: 0xffffff, shade: 0xffffff, painted: true, rim, gloss }))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
