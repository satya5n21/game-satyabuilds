import { CatmullRomCurve3, Vector3 } from 'three'
import { groundSize, trails } from '../data/worldLayout'
import { randomStream } from './Batch'

const size = 2048
const pixels = size / groundSize

export class Paths {
  private readonly coverage: Uint8ClampedArray
  private readonly lines = trails.map(points => {
    const path = new Path2D()
    const spline = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)))
    for (const v of spline.getPoints(points.length * 20)) path.lineTo(v.x, v.z)
    return path
  })

  constructor() {
    const ctx = this.canvas()
    this.draw(ctx, '#fff', '#fff', 0)
    this.coverage = ctx.getImageData(0, 0, size, size).data
  }

  canvas() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.translate(size / 2, size / 2)
    ctx.scale(pixels, pixels)
    ctx.lineCap = ctx.lineJoin = 'round'
    return ctx
  }

  paved(x: number, z: number) {
    const u = Math.floor(size / 2 + x * pixels)
    const v = Math.floor(size / 2 + z * pixels)
    return this.coverage[(v * size + u) * 4 + 3] > 95
  }

  private draw(ctx: CanvasRenderingContext2D, path: string, sand: string, extra: number) {
    ctx.strokeStyle = path
    this.lines.forEach((line, i) => {
      ctx.lineWidth = (i < 2 ? 1.89 : 1.78) + 2 * extra
      ctx.stroke(line)
    })
    ctx.fillStyle = sand
    ctx.beginPath()
    ctx.ellipse(0, -.47, 7.48 + extra, 4.71 + extra, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  paint() {
    const ctx = this.canvas()
    const rand = randomStream(76)
    ctx.fillStyle = '#91ce53'
    ctx.fillRect(-52, -52, 104, 104)
    for (let i = 0; i < 4400; i++) {
      const x = rand() * 104 - 52, z = rand() * 104 - 52
      const r = rand() * 3 + .2
      const spot = ctx.createRadialGradient(x, z, 0, x, z, r)
      spot.addColorStop(0, rand() > .5 ? '#d2ef5f99' : '#44ad6399')
      spot.addColorStop(1, '#78c65300')
      ctx.fillStyle = spot
      ctx.fillRect(x - r, z - r, r * 2, r * 2)
    }
    this.draw(ctx, '#c5cb61', '#c5cb61', .14)
    this.draw(ctx, '#dba86d', '#d9a164', .035)
    this.draw(ctx, '#ffda98', '#f6c589', 0)
    // Flecks, pebbles and sun-bleached patches break up the broad surfaces.
    for (let i = 0; i < 51000; i++) {
      const x = rand() * 78 - 39, z = rand() * 78 - 39
      const path = this.paved(x, z)
      ctx.fillStyle = path ? (rand() > .4 ? '#fff6cb99' : '#be733752')
        : (rand() > .5 ? '#d6ee7299' : '#40975c47')
      const w = .025 + Math.pow(rand(), 5) * .15
      ctx.beginPath()
      ctx.ellipse(x, z, w, w * (.31 + rand() * .5), rand() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 1000; i++) {
      const x = rand() * 50 - 25, z = rand() * 50 - 25
      if (!this.paved(x, z)) continue
      ctx.fillStyle = rand() > .4 ? '#fff9cc39' : '#cf743014'
      ctx.beginPath()
      ctx.ellipse(x, z, .24 + rand() * .52, .06 + rand() * .16, rand() - .5, 0, Math.PI * 2)
      ctx.fill()
    }
    return ctx
  }
}
