import {
  BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
  type Material, type Object3D, type Texture,
} from 'three'
import { ToonMaterial } from '../style/ToonMaterial'
import { OutlinePass } from '../style/OutlinePass'
import { CatTail } from './CatTail'
import { backPaint, eyePaint, headPaint, tailPaint } from './CatPaint'
import type { Coat } from '../data/cats'

type Point = [number, number, number]

function earGeometry() {
  const shape = new Shape()
  shape.moveTo(-.145, -.021)
  shape.quadraticCurveTo(-.109, .086, .046, .222)
  shape.quadraticCurveTo(.095, .266, .106, .199)
  shape.quadraticCurveTo(.123, .089, .12, -.036)
  shape.quadraticCurveTo(.015, -.08, -.145, -.021)
  const geometry = new ExtrudeGeometry(shape, {
    depth: .039, bevelEnabled: true, bevelSize: .021, bevelThickness: .047,
    bevelSegments: 5, curveSegments: 8,
  }).translate(0, 0, -.02)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const t = Math.max(0, position.getY(i) / .27)
    position.setZ(i, position.getZ(i) * (1.32 - t) - .03 * t)
  }
  geometry.computeVertexNormals()
  return geometry
}

function noseGeometry() {
  const shape = new Shape()
  shape.moveTo(-.034, .004)
  shape.bezierCurveTo(-.043, .029, .043, .029, .034, .004)
  shape.quadraticCurveTo(0, -.049, -.034, .004)
  return new ExtrudeGeometry(shape, { depth: .006, bevelThickness: .004, bevelSize: .003, bevelSegments: 3 })
}

// The cat faces local +Z. Keeping the paws independent of the breathing
// torso lets the animator plant them on the ground through each stride.
export function createCat(palette?: Coat) {
  const ink = palette?.ink ?? 0x6e3028
  const base = palette ? parseInt(palette.base.slice(1), 16) : 0xff992f
  const details: Mesh[] = []
  const root = new Group(), torso = new Group(), head = new Group()
  const outlines = new OutlinePass()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  const geometries = new Set<BufferGeometry>()
  const unit = palette ? new SphereGeometry(1, 13, 9) : new SphereGeometry(1, 22, 16)
  function fur(base: number, shade: number, rim = .46, print?: Texture) {
    if (print) textures.add(print)
    return new ToonMaterial({ base, shade, rim, print })
  }
  const solid = fur(palette ? base : 0xff9c32, palette?.shade ?? 0xf06125)
  const cream = fur(0xfff4d8, 0xffbe97, .29)
  const pink = fur(0xff9b98, 0xe65665, .12)
  const gold = fur(0xffe059, 0xff9420)
  const collar = fur(palette?.collar ?? 0x30d9c9, palette ? 0x754467 : 0x0a8091)
  const line = new MeshBasicMaterial({ color: 0x572536 })
  const rose = new MeshBasicMaterial({ color: 0x9f414a })

  function part(parent: Object3D, geometry: BufferGeometry, mat: Material, pos: Point, width = 0) {
    const mesh = new Mesh(geometry, mat)
    mesh.position.set(...pos)
    mesh.receiveShadow = true
    parent.add(mesh)
    if (width) outlines.attach(mesh, ink, width)
    return mesh
  }

  function oval(parent: Object3D, mat: Material, pos: Point, radii: Point, width = 0) {
    const mesh = part(parent, unit, mat, pos, width)
    mesh.scale.set(...radii)
    return mesh
  }

  function stroke(parent: Object3D, points: Point[], radius: number) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    details.push(part(parent, new TubeGeometry(curve, 10, radius, 5, false), line, [0, 0, 0]))
  }

  root.add(torso, head)
  const coat = fur(base, palette?.shade ?? 0xed5d27, .66, backPaint(palette))
  const body = part(torso, palette ? new SphereGeometry(1, 24, 16) : new SphereGeometry(1, 40, 28), coat, [0, 0, -.04], 1.5)
  body.scale.set(.241, .405, .238)
  body.rotation.x = Math.PI / 2
  oval(torso, cream, [0, -.056, .204], [.183, .16, .177])

  const scarf = part(torso, new TorusGeometry(.204, .04, 12, 40), collar, [0, .076, .21], 1.16)
  scarf.rotation.x = -.63
  oval(torso, gold, [0, -.09, .386], [.063, .063, .06], 1)
  details.push(oval(torso, line, [0, -.104, .444], [.012, .012, .006]))

  const skull = palette ? new SphereGeometry(1, 36, 24) : new SphereGeometry(1, 56, 40)
  // Fuller lower cheeks and a soft, round forehead.
  const p = skull.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    p.setX(i, p.getX(i) * (1 - .114 * y))
    p.setY(i, y * (1 + .096 * (1 - y * y)))
  }
  skull.computeVertexNormals()
  const face = part(head, skull, fur(base, palette?.shade ?? 0xea6122, .72, headPaint(palette)), [0, 0, 0], 1.85)
  face.scale.set(.36, .281, .289)
  const eyeMap = eyePaint(palette)
  textures.add(eyeMap)
  const glass = new MeshBasicMaterial({ map: eyeMap })
  const eyes: Group[] = [], ears: Group[] = []
  const ear = earGeometry()
  // Project the painted iris onto a convex eye so it holds up in profile.
  const eyeShape = palette ? new SphereGeometry(1, 20, 14) : new SphereGeometry(1, 36, 24)
  const { position, uv } = eyeShape.attributes
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, .5 + .5 * position.getX(i), .5 + .5 * position.getY(i))
  }
  const legs = []
  for (const sign of [-1, 1]) {
    const pivot = new Group()
    head.add(pivot)
    pivot.position.set(sign * .194, .121, 0)
    pivot.scale.x = sign
    let outer = solid
    if (palette?.pattern === 'calico' || palette?.pattern === 'point' || (palette?.pattern === 'patch' && sign < 0)) {
      const color = palette.pattern === 'calico' && sign < 0 ? palette.accent : palette.marking
      outer = fur(parseInt(color.slice(1), 16), palette.ink)
    }
    part(pivot, ear, outer, [0, 0, 0], 1.72)
    pivot.rotation.y = .17 * sign
    const inner = part(pivot, ear, pink, [.012, .034, .05])
    inner.scale.set(.64, .69, .38)
    ears.push(pivot)

    const eye = new Group()
    head.add(eye)
    eye.position.set(sign * .142, -.013, .26)
    eye.rotation.y = sign * .34
    const globe = part(eye, eyeShape, glass, [0, 0, 0])
    globe.scale.set(.078, .091, .021)
    eyes.push(eye)

    stroke(head, [[0, -.088, .288], [sign * .017, -.106, .28], [sign * .042, -.108, .277],
      [sign * .062, -.094, .277]], .006)
    for (let i = 0; i < 3; i++) {
      const y = -.06 - i * .039
      stroke(head, [[sign * .231, y, .209], [sign * .337, y + .012 - .013 * i, .173],
        [sign * (.435 - .016 * i), y + .018 - .022 * i, .138]], .0041)
    }

    for (const front of [true, false]) {
      const leg = new Group()
      root.add(leg)
      const upper = oval(leg, solid, [0, 0, 0], [.092, .157, .098], 1.15)
      const paw = oval(leg, palette?.pattern === 'point' ? outer : cream, [0, 0, 0], [.091, .075, .113], 1.15)
      const thigh = front ? null : oval(leg, solid, [0, 0, 0], [.109, .137, .129], .96)
      legs.push({ leg, upper, paw, thigh, sign, front })
    }
  }

  part(head, noseGeometry(), rose, [0, -.067, .285])
  stroke(head, [[0, -.075, .29], [0, -.09, .287]], .0055)

  const tail = new CatTail(fur(base, palette?.shade ?? 0xe66832, .61, tailPaint(palette)))
  tail.mesh.receiveShadow = true
  outlines.attach(tail.mesh, ink, 1.48)
  root.add(tail.mesh)

  root.traverse(obj => {
    if (!(obj instanceof Mesh)) return
    geometries.add(obj.geometry)
    materials.add(obj.material)
  })

  function rim(enabled: boolean) {
    for (const mat of materials) {
      if (mat instanceof ToonMaterial) mat.uniforms.rim.value = enabled ? mat.rimStrength : 0
    }
  }

  function dispose() {
    for (const texture of textures) texture.dispose()
    for (const material of materials) material.dispose()
    for (const geometry of geometries) geometry.dispose()
  }

  return { root, torso, head, eyes, ears, legs, tail, outlines, rim, details, dispose }
}

export type CatRig = ReturnType<typeof createCat>
