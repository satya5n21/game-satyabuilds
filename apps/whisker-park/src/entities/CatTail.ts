import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute,
  Mesh, Sphere, Vector3,
} from 'three'
import type { ToonMaterial } from '../style/ToonMaterial'

const rings = 26
const sides = 12

// Sweep one continuous mesh along the spine of the tail. Reuse the same
// buffers every frame so the stripes remain fixed to the moving surface.
export class CatTail {
  private readonly positions = new BufferAttribute(new Float32Array((rings + 1) * sides * 3), 3)
  private readonly normals = new BufferAttribute(new Float32Array(this.positions.array.length), 3)
  private readonly center = new Vector3()
  private readonly tangent = new Vector3()
  private readonly u = new Vector3()
  private readonly v = new Vector3()
  private readonly radial = new Vector3()
  readonly mesh: Mesh<BufferGeometry, ToonMaterial>

  constructor(material: ToonMaterial) {
    const geometry = new BufferGeometry()
    const uv: number[] = [], indices: number[] = []
    for (let i = 0; i <= rings; i++) {
      for (let j = 0; j < sides; j++) {
        uv.push(.5, i / rings)
        if (i === rings) continue
        const a = i * sides + j, b = i * sides + (j + 1) % sides
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    geometry.setIndex(indices)
    geometry.setAttribute('position', this.positions.setUsage(DynamicDrawUsage))
    geometry.setAttribute('normal', this.normals.setUsage(DynamicDrawUsage))
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.boundingSphere = new Sphere(new Vector3(0, .3, -.4), 1)
    this.mesh = new Mesh(geometry, material)
    this.mesh.position.set(0, .38, -.31)
  }

  update(time: number, stride: number, move: number, run: number) {
    this.center.setScalar(0)
    for (let i = 0; i <= rings; i++) {
      const t = i / rings
      const wave = Math.sin(time * 2.2 - 2.9 * t)
      const angle = .18 + t * (2.28 - run * 1.75 - .26 * move)
        + .13 * wave + .14 * move * Math.sin(stride - 3 * t)
      const sway = .52 + .25 * wave + .22 * move * Math.sin(stride - t * 3)
      this.tangent.set(sway, Math.sin(angle), -Math.cos(angle)).normalize()
      if (i > 0) this.center.addScaledVector(this.tangent, .98 / rings)
      this.u.set(1, 0, 0).addScaledVector(this.tangent, -this.tangent.x).normalize()
      this.v.crossVectors(this.tangent, this.u)
      const cap = Math.max(0, (t - .88) / .12)
      const width = Math.sqrt(1 - cap * cap)
      const radius = (.072 + .02 * Math.sin(t * 2.45)) * width
      for (let j = 0; j < sides; j++) {
        const a = j * Math.PI * 2 / sides
        const k = i * sides + j
        const n = this.radial.copy(this.u).multiplyScalar(Math.cos(a)).addScaledVector(this.v, Math.sin(a))
        this.positions.setXYZ(k, this.center.x + radius * n.x, this.center.y + radius * n.y, this.center.z + radius * n.z)
        n.multiplyScalar(width).addScaledVector(this.tangent, cap)
        this.normals.setXYZ(k, n.x, n.y, n.z)
      }
    }
    this.positions.needsUpdate = this.normals.needsUpdate = true
  }
}
