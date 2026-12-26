import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three'

// Keep the moving contact shadow independent of the park's cached sun map.
export function contactShadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(.56, '#ffffffbf')
  fade.addColorStop(.84, '#ffffff3b')
  fade.addColorStop(1, '#ffffff00')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  const shadow = new Mesh(new PlaneGeometry(.79, 1.24), new MeshBasicMaterial({
    color: 0x753458, map: new CanvasTexture(canvas), transparent: true, opacity: .52, depthWrite: false,
  }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(.016, .006, .016)
  return shadow
}
