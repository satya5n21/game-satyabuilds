import { CanvasTexture, Mesh, PlaneGeometry, SRGBColorSpace } from 'three'
import { benches, groundSize, playLayout } from '../data/worldLayout'
import { ToonMaterial } from '../style/ToonMaterial'
import { Batch, randomStream } from './Batch'
import type { Paths } from './Paths'

export function terrain(paths: Paths, trunks: readonly (readonly number[])[]) {
  const ctx = paths.paint()
  function contact(x: number, z: number, rx: number, rz: number, angle = 0) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-angle)
    ctx.scale(rx, rz)
    const spot = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    spot.addColorStop(0, '#57345576')
    spot.addColorStop(1, '#42346900')
    ctx.fillStyle = spot
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (const [x, z, s] of trunks) contact(x, z, s * 2, s * 2)
  for (const [x, z, yaw] of benches) contact(x, z, 1.92, .93, yaw)
  const { tower, sandbox, swings, seesaw } = playLayout
  contact(tower[0], tower[1], 2, 2)
  contact(sandbox[0], sandbox[1], 2.95, 2.2, sandbox[2])
  contact(seesaw[0], seesaw[1], 2, .7, seesaw[2])
  contact(swings[0], swings[1], 2.5, 1.3, swings[2])
  // Localized ambient shade under equipment feet, including areas in canopy shadow.
  function feet(x: number, z: number, yaw: number, dx: number, dz: number) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      contact(x + s * dx * Math.cos(yaw) + t * dz * Math.sin(yaw),
        z - s * dx * Math.sin(yaw) + t * dz * Math.cos(yaw), .34, .34)
    }
  }
  feet(...tower, .82, .78)
  feet(...swings, 2.08, 1.15)
  contact(tower[0] + 3.56 * Math.sin(tower[2]), tower[1] + 3.56 * Math.cos(tower[2]), 1.15, .44, tower[2])
  contact(seesaw[0], seesaw[1], .62, .74)
  const print = new CanvasTexture(ctx.canvas)
  print.colorSpace = SRGBColorSpace
  print.anisotropy = 8
  const material = new ToonMaterial({ base: 0xffffff, shade: 0x58a176, print, ground: true, rim: 0 })
  const mesh = new Mesh(new PlaneGeometry(groundSize, groundSize), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.receiveShadow = true
  return mesh
}

export function hills() {
  const b = new Batch(), rand = randomStream(291)
  for (let i = 0; i < 38; i++) {
    const angle = i * 2.4
    const r = 51 + rand() * 10
    b.oval([Math.sin(angle) * r, -4.5, Math.cos(angle) * r], [11 + rand() * 9, 6 + rand() * 9, 12],
      i % 2 ? [0x68bc90, 0x3c9989] : [0x92cf81, 0x62a585], [0, angle, 0], 16)
  }
  const mesh = b.build(0)
  mesh.castShadow = mesh.receiveShadow = false
  return mesh
}
