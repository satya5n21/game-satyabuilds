// Takes every fixed camera from the dev server with Edge. Run: node tests/shots.mjs
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
mkdirSync('.playtest/shots', { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 900)) })
page.on('pageerror', e => console.log(String(e)))
await page.goto('http://127.0.0.1:5193/?hud=0')
await page.waitForFunction(() => window.__worldTaste)
const names = await page.evaluate(() => window.__worldTaste.ready.then(() => window.__worldTaste.cameras))
for (const name of names) {
  await page.evaluate(n => window.__worldTaste.setCamera(n), name)
  await page.waitForTimeout(400)
  await page.screenshot({ path: `.playtest/shots/${name}.png` })
}
const fps = await page.evaluate(() => new Promise(done => {
  let n = 0; const t = performance.now()
  const f = () => { n++; performance.now() - t > 2000 ? done(Math.round(n / 2)) : requestAnimationFrame(f) }
  requestAnimationFrame(f)
}))
console.log('shots:', names.join(' '), 'fps:', fps)
await browser.close()
