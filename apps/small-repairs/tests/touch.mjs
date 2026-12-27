// Checks one screen size with real touch input. Run: node tests/touch.mjs <width> <height> [url]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const [width, height] = process.argv.slice(2, 4).map(Number)
const url = process.argv[4] ?? 'http://127.0.0.1:5193/'
const dev = url.includes('5193')
mkdirSync('.playtest/sizes', { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: width < 1000, deviceScaleFactor: 2 })
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => {
  // Windows prints rounding notes for shaders that compiled fine; real shader errors say so.
  if (['error', 'warning'].includes(m.type()) && !m.text().startsWith('THREE.WebGLProgram: Program Info Log')) errors.push(m.text())
})
page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
const shot = name => page.screenshot({ path: `.playtest/sizes/${dev ? 'dev' : 'built'}-${width}x${height}-${name}.png` })
const centre = async sel => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
await page.goto(url)
await page.waitForTimeout(700)
await shot('title')
await page.tap('#start')
assert.ok(await page.locator('#touch').isVisible())
// Every button must be fully on screen and clear of the others.
const boxes = await Promise.all((await page.locator('#touch button, #stick, #pauseButton, #soundButton').all()).map(b => b.boundingBox()))
boxes.forEach((b, i) => {
  assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `control ${i} is off screen`)
  boxes.slice(i + 1).forEach((c, j) => {
    const gap = Math.hypot(b.x + b.width / 2 - c.x - c.width / 2, b.y + b.height / 2 - c.y - c.height / 2)
    assert.ok(gap >= (Math.min(b.width, b.height) + Math.min(c.width, c.height)) / 2, `controls ${i} and ${i + j + 1} overlap`)
  })
})
const bossBar = await page.locator('#boss').boundingBox()
for (const id of ['#soundButton', '#pauseButton']) {
  const b = await page.locator(id).boundingBox()
  assert.ok(b.x >= bossBar.x + bossBar.width || b.y >= bossBar.y + bossBar.height, `${id} covers the health bar`)
}
const cdp = await context.newCDPSession(page)
const stick = await centre('#stick'), swing = await centre('#touch [data-act=swing]')
const up = { x: stick.x, y: stick.y - 45, id: 1 }
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...stick, id: 1 }] })
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [up] })
await page.waitForTimeout(1100)
if (dev) assert.ok(JSON.parse(await page.evaluate(() => window.render_game_to_text())).pim.z < 10, 'stick moves Pim')
// Swing with a second finger while the first still holds the stick.
for (let i = 0; i < 5; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [up, { ...swing, id: 2 }] })
  await page.waitForTimeout(60)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [up] })
  await page.waitForTimeout(260)
}
await shot('fight')
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
const bar = await page.locator('#bossHp').evaluate(e => e.style.transform)
assert.notEqual(bar, 'scaleX(1)', 'swings land')
await page.waitForFunction(() => document.querySelector('#title').textContent === 'Out of steam' && !document.querySelector('#panel').hidden, null, { timeout: 70000 })
await shot('lost')
await page.tap('#start')
await page.waitForFunction(() => document.querySelector('#panel').hidden && document.querySelectorAll('#steam .on').length === 6)
await browser.close()
assert.deepEqual(errors, [])
console.log(`${width}x${height} ${dev ? 'dev' : 'built'}: touch, layout, lose and restart ok`)
