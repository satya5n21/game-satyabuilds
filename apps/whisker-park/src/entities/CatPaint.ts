import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Coat } from '../data/cats'

const vanilla = '#fff4d5'
const ginger = '#ff952d'
const stripe = '#d9541b'

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, coat?: Coat) {
  const canvas = document.createElement('canvas')
  const scale = coat && width >= 1024 ? .5 : 1
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.fillStyle = coat?.base ?? ginger
  ctx.fillRect(0, 0, width, height)
  draw(ctx)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

function spot(ctx: CanvasRenderingContext2D, fill: string, x: number, y: number, w: number, h: number, angle = 0) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2)
  ctx.fill()
}

function markings(ctx: CanvasRenderingContext2D, coat: Coat) {
  const { pattern, accent, marking } = coat
  if (pattern === 'tuxedo') {
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.moveTo(-158, 122)
    ctx.bezierCurveTo(-15, 95, -50, -127, 0, -127)
    ctx.bezierCurveTo(50, -127, 15, 95, 158, 122)
    ctx.lineTo(0, 267)
    ctx.fill()
  } else if (pattern === 'calico') {
    spot(ctx, accent, -243, -216, 207, 293, .46)
    spot(ctx, marking, 234, -227, 218, 285, -.52)
    spot(ctx, marking, 783, -113, 274, 281, .46)
    spot(ctx, accent, 1171, -275, 208, 257, -.35)
  } else if (pattern === 'point') {
    spot(ctx, accent, 0, -52, 292, 209)
    for (const s of [-1, 1]) spot(ctx, marking, s * 119, -32, 149, 137, s * -.34)
    spot(ctx, vanilla, 0, 87, 76, 73)
  } else if (pattern === 'patch') {
    spot(ctx, marking, -193, -113, 171, 230, -.45)
    spot(ctx, accent, 1018, -67, 146, 126)
    spot(ctx, accent, 1203, 82, 55, 52)
  } else if (pattern === 'spotted') {
    for (const s of [-1, 1]) {
      for (const [x, y, r] of [[65, -218, 48], [159, -291, 63], [276, -48, 38], [377, 20, 56], [487, -175, 79]]) {
        spot(ctx, marking, s * x, y, r, r * .82)
        spot(ctx, marking, 1024 + s * x, y, r, r * .82)
      }
    }
  }
}

export function headPaint(coat?: Coat) {
  // On a Three.js sphere, +Z is one quarter of the way around the equator.
  return paint(2048, 1024, ctx => {
    ctx.translate(512, 512)
    ctx.fillStyle = vanilla
    ctx.beginPath()
    ctx.moveTo(-512, 165)
    ctx.bezierCurveTo(-370, 154, -274, 78, -172, 112)
    ctx.bezierCurveTo(-91, 141, -71, 32, 0, 32)
    ctx.bezierCurveTo(71, 32, 91, 141, 172, 112)
    ctx.bezierCurveTo(274, 78, 370, 154, 512, 165)
    ctx.bezierCurveTo(972, 195, 1033, 396, 1536, 165)
    ctx.lineTo(1536, 512)
    ctx.lineTo(-512, 512)
    ctx.fill()

    if (coat) markings(ctx, coat)
    const tabby = !coat || coat.pattern === 'tabby'
    ctx.fillStyle = coat?.marking ?? stripe
    if (tabby) for (const center of [0, 1024]) {
      for (const i of [-1, 0, 1]) {
        const end = (center ? 32 : -131) - Math.abs(i) * 39
        ctx.save()
        ctx.translate(center + i * 100, end)
        ctx.beginPath()
        ctx.moveTo(-54, -540)
        ctx.bezierCurveTo(-52, -270, -46, 0, 0, 0)
        ctx.bezierCurveTo(46, 0, 52, -270, 54, -540)
        ctx.fill()
        ctx.restore()
      }
    }
    for (const sign of [-1, 1]) {
      ctx.save()
      ctx.scale(sign, 1)
      if (tabby) for (const [x, y] of [[252, -27], [295, 61]]) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.bezierCurveTo(x + 20, y - 49, 463, y - 94, 485, y - 56)
        ctx.bezierCurveTo(507, y - 19, x, y + 29, x, y)
        ctx.fill()
      }
      ctx.fillStyle = '#ff8968'
      ctx.beginPath()
      ctx.ellipse(208, 68, 53, 23, -.035, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = vanilla
      ctx.beginPath()
      ctx.ellipse(157, -137, 23, 10, .22, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }, coat)
}

export function backPaint(coat?: Coat) {
  return paint(1024, 512, ctx => {
    ctx.fillStyle = vanilla
    ctx.fillRect(96, 0, 320, 512)
    if (coat && coat.pattern !== 'tabby') {
      const { pattern, marking, accent } = coat
      if (pattern === 'calico' || pattern === 'patch') {
        spot(ctx, marking, 657, 179, 126, 101, .23)
        spot(ctx, accent, 854, 324, 137, 109, -.48)
        spot(ctx, marking, 602, 343, 58, 46)
      } else if (pattern === 'spotted') {
        for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
          spot(ctx, (i + j) % 2 ? marking : accent, 512 + j * 106 + (i % 2) * 42, 136 + i * 78, 37, 28, j * .75)
        }
      } else if (pattern === 'point') spot(ctx, accent, 766, 412, 165, 92)
      return
    }
    ctx.fillStyle = coat?.marking ?? stripe
    for (const [row, width] of [[188, 146], [261, 206], [332, 176]]) {
      ctx.beginPath()
      ctx.moveTo(768 - width, row + 12)
      ctx.bezierCurveTo(768 - width, row - 30, 768 + width, row - 30, 768 + width, row + 12)
      ctx.bezierCurveTo(768 + width, row + 37, 768 - width, row + 37, 768 - width, row + 12)
      ctx.fill()
    }
  }, coat)
}

export function tailPaint(coat?: Coat) {
  return paint(64, 512, ctx => {
    if (coat && coat.pattern !== 'tabby' && coat.pattern !== 'spotted') {
      ctx.fillStyle = coat.marking
      ctx.fillRect(0, 0, 64, coat.pattern === 'patch' ? 283 : 512)
      ctx.fillStyle = coat.accent
      if (coat.pattern === 'calico') ctx.fillRect(0, 137, 64, 209)
      if (coat.pattern === 'tuxedo') ctx.fillRect(0, 0, 64, 126)
      return
    }
    ctx.fillStyle = coat?.marking ?? stripe
    for (const y of [126, 237, 346]) ctx.fillRect(0, y, 64, 48)
    ctx.fillStyle = vanilla
    ctx.fillRect(0, 0, 64, 83)
  }, coat)
}

export function eyePaint(coat?: Coat) {
  return paint(256, 256, ctx => {
    ctx.fillStyle = '#401f2a'
    ctx.fillRect(0, 0, 256, 256)
    const iris = ctx.createLinearGradient(0, 60, 0, 250)
    iris.addColorStop(0, '#2d1b2a')
    iris.addColorStop(.52, coat?.eyes[0] ?? '#773125')
    iris.addColorStop(1, coat?.eyes[1] ?? '#ffb72e')
    function dot(x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
    }
    dot(128, 132, 111, 112, iris)
    dot(128, 106, 85, 96, '#2d1b29')
    dot(86, 71, 34, 34, '#fffef7')
    dot(171, 159, 14, 14, '#fff6d3')
    dot(96, 209, 13, 7, coat?.eyes[1] ?? '#ffd77d')
  })
}
