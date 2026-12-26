import { MathUtils, Vector3 } from 'three'

type Profile = (x: number, z: number) => number

interface Solid {
  x: number
  z: number
  cos: number
  sin: number
  halfX: number
  halfZ: number
  radius: number
  bottom: number
  top: number
  profile?: Profile
}

const cellSize = 4
const key = (x: number, z: number) => Math.floor(x / cellSize) + 128 * Math.floor(z / cellSize)
const empty: Solid[] = []
const body = .425, foot = .16, height = 1.04
const step = .065
const boundary = 38.35
const roamClearance = .61

// Static solids are indexed once, padded by the cat's radius so each
// substep needs just one cell. Distances are measured in the object's frame.
export class Collision {
  private cells = new Map<number, Solid[]>()
  private foliage = new Map<number, { x: number, z: number, radius: number }[]>()
  private normalX = 0
  private normalZ = 0
  private top = 0
  private bottom = 0
  private readonly slope = new Vector3()

  frame(x: number, z: number, yaw = 0, scale = 1) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const add = (u: number, v: number, width: number, depth: number, radius: number,
      bottom: number, top: number, profile?: Profile) => {
      const solid: Solid = {
        x: x + scale * (cos * u + sin * v), z: z + scale * (cos * v - sin * u),
        cos, sin, halfX: width * scale / 2, halfZ: depth * scale / 2, radius: radius * scale,
        bottom: bottom * scale, top: top * scale,
        profile: profile && ((dx, dz) => profile(u + dx / scale, v + dz / scale) * scale),
      }
      const reach = Math.hypot(solid.halfX, solid.halfZ) + solid.radius + roamClearance
      for (let i = Math.floor((solid.x - reach) / cellSize); i <= (solid.x + reach) / cellSize; i++) {
        for (let j = Math.floor((solid.z - reach) / cellSize); j <= (solid.z + reach) / cellSize; j++) {
          const id = i + 128 * j
          if (!this.cells.has(id)) this.cells.set(id, [])
          this.cells.get(id)!.push(solid)
        }
      }
    }
    return {
      box: (u: number, v: number, width: number, depth: number, bottom: number, top: number, profile?: Profile) =>
        add(u, v, width, depth, 0, bottom, top, profile),
      post: (u: number, v: number, radius: number, bottom: number, top: number) =>
        add(u, v, 0, 0, radius, bottom, top),
    }
  }

  // Shrubs remain passable for the player. Wandering cats prefer to stay visible.
  addShrub(x: number, z: number, radius: number) {
    const id = key(x, z)
    if (!this.foliage.has(id)) this.foliage.set(id, [])
    this.foliage.get(id)!.push({ x, z, radius })
  }

  canRoam(x: number, z: number) {
    if (x * x + z * z > (boundary - roamClearance) ** 2) return false
    const id = key(x, z)
    for (const solid of this.cells.get(id) ?? empty) {
      if (this.distance(solid, x, z) < roamClearance && this.bottom < 1.16) return false
    }
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const plants = this.foliage.get(id + i + j * 128)
      if (!plants) continue
      for (const p of plants) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.radius + .24) ** 2) return false
    }
    return true
  }

  // Signed distance to a disk or an oriented rectangle, including rounded
  // corner contacts. Reuse the normal and vertical interval without allocating.
  private distance(s: Solid, x: number, z: number) {
    const dx = x - s.x, dz = z - s.z
    const u = dx * s.cos - dz * s.sin, v = dz * s.cos + dx * s.sin
    const a = MathUtils.clamp(u, -s.halfX, s.halfX), b = MathUtils.clamp(v, -s.halfZ, s.halfZ)
    const offset = s.profile ? s.profile(a, b) : 0
    this.top = s.top + offset
    this.bottom = s.bottom + offset
    let nx = u - a, nz = v - b
    let d = Math.hypot(nx, nz)
    if (d > 0) {
      nx /= d
      nz /= d
    } else if (s.halfX - Math.abs(u) < s.halfZ - Math.abs(v)) {
      nx = u < 0 ? -1 : 1
      d = Math.abs(u) - s.halfX
    } else {
      nz = v < 0 ? -1 : 1
      d = Math.abs(v) - s.halfZ
    }
    this.normalX = nx * s.cos + nz * s.sin
    this.normalZ = nz * s.cos - nx * s.sin
    return d - s.radius
  }

  private push(p: Vector3, velocity: Vector3, depth: number, nx: number, nz: number) {
    p.x += nx * depth
    p.z += nz * depth
    const inward = Math.min(0, velocity.x * nx + velocity.z * nz)
    velocity.x -= nx * inward
    velocity.z -= nz * inward
  }

  private gradient(s: Solid, x: number, z: number, out: Vector3) {
    this.distance(s, x, z)
    const y = this.top
    this.distance(s, x + .001, z)
    const dx = this.top - y
    this.distance(s, x, z + .001)
    return out.set(dx, 0, this.top - y).multiplyScalar(1000)
  }

  private slide(p: Vector3, velocity: Vector3, dt: number, tolerance: number) {
    const fromX = p.x, fromZ = p.z
    p.x += velocity.x * dt
    p.z += velocity.z * dt
    for (let pass = 0; pass < 4; pass++) {
      const radius = Math.hypot(p.x, p.z)
      if (radius > boundary) this.push(p, velocity, radius - boundary, -p.x / radius, -p.z / radius)
      let changed = false
      for (const s of this.cells.get(key(p.x, p.z)) ?? empty) {
        const d = this.distance(s, p.x, p.z)
        if (d >= body || this.top <= p.y + tolerance || this.bottom >= p.y + height - .0001) continue
        // While under a ramp, the ceiling can descend into the cat from
        // above. Block travel into the slope instead of ejecting it sideways.
        if (s.profile && this.bottom > p.y) {
          if (this.distance(s, fromX, fromZ) < body && this.bottom >= p.y + height - .0001) {
            const { x: nx, z: nz } = this.gradient(s, p.x, p.z, this.slope).normalize()
            this.push(p, velocity, (fromX - p.x) * nx + (fromZ - p.z) * nz, nx, nz)
            changed = true
            continue
          }
          this.distance(s, p.x, p.z)
        }
        if (s.profile && this.top <= p.y + step && d <= foot) continue
        // Allow the cat to fit between the swing chains.
        const clearance = s.radius > 0 && s.radius < .05 ? .36 : body
        const r = Math.min(clearance, foot + (this.top - p.y) * .78)
        if (d < r) {
          this.push(p, velocity, r - d, this.normalX, this.normalZ)
          changed = true
        }
      }
      if (!changed) break
    }

    // When dropping between close props the contact widens from paw to
    // shoulder. Spread that correction over several frames in tight corners.
    const dx = p.x - fromX, dz = p.z - fromZ
    const travel = Math.hypot(dx, dz)
    const limit = 4.5 * dt
    if (travel > limit) {
      p.x = fromX + dx * limit / travel
      p.z = fromZ + dz * limit / travel
    }
  }

  // Sweep vertically after the horizontal slide. A narrower contact at the
  // paws lets the cat walk off a ledge without hovering a body width beyond it.
  move(p: Vector3, velocity: Vector3, dt: number, grounded: boolean) {
    const tolerance = grounded ? step : .0001
    this.slide(p, velocity, dt, tolerance)
    let floor = 0, ceiling = Infinity
    for (const s of this.cells.get(key(p.x, p.z)) ?? empty) {
      const d = this.distance(s, p.x, p.z)
      if (d <= foot && this.top <= p.y + (s.profile ? step : tolerance)) floor = Math.max(floor, this.top)
      if (d < body && this.bottom >= p.y + height - .0001) ceiling = Math.min(ceiling, this.bottom - height)
    }
    p.y = Math.max(floor, p.y + velocity.y * dt)
    if (p.y >= ceiling) {
      p.y = ceiling
      velocity.y = 0
    }
    if (velocity.y <= 0 && p.y <= floor + (grounded ? step : 0)) {
      p.y = floor
      velocity.y = 0
      return true
    }
    return false
  }

  surface(x: number, z: number, below: number, normal?: Vector3) {
    let floor = 0
    let support: Solid | undefined
    for (const s of this.cells.get(key(x, z)) ?? empty) {
      if (this.distance(s, x, z) <= foot && this.top <= below + .001 && this.top > floor) {
        floor = this.top
        support = s
      }
    }
    if (normal) {
      normal.set(0, 1, 0)
      if (support?.profile) this.gradient(support, x, z, normal).negate().setY(1).normalize()
    }
    return floor
  }
}
