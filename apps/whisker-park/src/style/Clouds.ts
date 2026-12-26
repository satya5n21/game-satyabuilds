import { CanvasTexture } from 'three'

// White = sunlit, mid gray = cloud shadow, alpha = sky coverage.
// Bake the layered silhouettes once so the sky only needs a single texture read.
export function paintClouds() {
  const canvas = document.createElement('canvas')
  canvas.width = 2560
  canvas.height = 1440
  const ctx = canvas.getContext('2d')!
  ctx.scale(1.6, 1.6)
  let seed = 714
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647

  function puff(x: number, y: number, r: number, h: number, tone: number, opacity: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(r, h)
    ctx.globalAlpha = opacity
    const path = new Path2D()
    function oval(cx: number, cy: number, rx: number, ry: number) {
      path.moveTo(cx + rx, cy)
      path.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI)
    }
    oval(0, -.08, .97, .14)
    for (let i = -5; i <= 5; i++) {
      const size = Math.cos(i * .263)
      const top = size * size * (.68 + random() * .5)
      oval(i * .16, -top * .43, .12 + .22 * size * random(), top * .57)
    }
    // Scallops along the lower edge catch the reflected light.
    for (let i = 0; i < 16; i++) {
      const cx = random() * 1.7 - .85
      oval(cx, -.22 * random(), .065 + .13 * random(), .045 + .13 * random())
    }
    const gradient = ctx.createLinearGradient(0, -1, 0, .15)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(.66, '#fff')
    gradient.addColorStop(1, '#e2e2e2')
    ctx.fillStyle = gradient
    ctx.fill(path)
    ctx.clip(path)
    ctx.translate(.08, .19)
    const under = ctx.createLinearGradient(0, -.99, 0, -.27)
    under.addColorStop(0, '#ececec')
    under.addColorStop(.55, '#b2b2b2')
    under.addColorStop(1, 'rgb(' + [tone, tone, tone].join(',') + ')')
    ctx.fillStyle = under
    ctx.fill(path)
    ctx.fillStyle = 'rgba(255,255,255,.42)'
    ctx.beginPath()
    for (let i = 0; i < 20; i++) {
      const cx = random() * 2 - 1
      const cy = random() * .15 - .16
      ctx.moveTo(cx + .12, cy)
      ctx.ellipse(cx, cy, .12, .08 + random() * .21, 0, 0, Math.PI * 2)
    }
    ctx.fill()
    ctx.restore()
  }

  // Thin, wind-stretched high clouds.
  for (let i = 0; i < 34; i++) {
    const x = random() * 1600
    const y = 110 + random() * 390
    ctx.fillStyle = 'rgba(255,255,255,' + (.08 + random() * .31) + ')'
    ctx.beginPath()
    ctx.ellipse(x, y, 15 + random() * 115, 1 + random() * 4, -.04, 0, Math.PI * 2)
    ctx.fill()
  }
  puff(388, 198, 87, 26, 195, .63)
  puff(1200, 146, 107, 33, 215, .66)
  puff(92, 354, 294, 180, 117, .94)
  puff(236, 378, 220, 98, 150, .93)
  puff(1578, 332, 245, 164, 126, .92)
  puff(1380, 390, 224, 124, 151, .91)
  for (let i = 0; i < 13; i++) {
    puff(i * 146, 530 + random() * 68, 242, 60 + 112 * random(), 120, .68)
  }
  for (let i = 0; i < 10; i++) {
    puff(i * 192, 755 + random() * 105, 360, 246 + random() * 100, 28, .95)
  }
  puff(0, 898, 532, 398, 15, 1)
  puff(800, 925, 620, 264, 44, 1)
  puff(1600, 910, 580, 366, 15, 1)
  puff(508, 1000, 516, 266, 30, 1)
  puff(1070, 995, 500, 280, 26, 1)
  puff(527, 250, 159, 90, 119, .95)
  puff(624, 259, 110, 47, 155, .94)
  puff(1036, 224, 151, 79, 145, .96)
  puff(903, 251, 102, 37, 161, .8)
  return new CanvasTexture(canvas)
}
