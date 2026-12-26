import { PCFShadowMap, WebGLRenderer } from 'three'
import { config } from './Config'

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  return renderer
}

export function resizeRenderer(renderer: WebGLRenderer) {
  const { clientWidth, clientHeight } = renderer.domElement
  const width = Math.max(clientWidth, 1)
  const height = Math.max(clientHeight, 1)
  renderer.setDrawingBufferSize(width, height, Math.min(devicePixelRatio, config.maxPixelRatio))
  return { width, height }
}
