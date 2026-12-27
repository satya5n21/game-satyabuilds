// Plays the running dev server with real key presses. The two routes are separate so they can run side by side:
// node tests/playtest.mjs stage1 | stage2 | stage3 | lose | win   (win is the whole fight, about 2.5 minutes)
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { makeBot } from './bot.mjs'

const route = process.argv[2] ?? 'win'
const out = process.argv[3] ?? `.playtest/${route}`
mkdirSync(out, { recursive: true })
const goal = Number(route.match(/\d/)?.[0] ?? 0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => {
  // Windows prints rounding notes for shaders that compiled fine; real shader errors say so.
  if (['error', 'warning'].includes(m.type()) && !m.text().startsWith('THREE.WebGLProgram: Program Info Log')) errors.push(m.text())
})
page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })
const read = () => page.evaluate(() => JSON.parse(window.render_game_to_text()))
const shot = name => page.screenshot({ path: `${out}/${name}.png` })
const KEYS = { swing: 'KeyJ', counter: 'KeyK', dodge: 'Space', gadget: 'KeyL', swap: 'KeyQ' }

const held = new Set()
async function hold(code, on) {
  if (on === held.has(code)) return
  if (on) { held.add(code); await page.keyboard.down(code) } else { held.delete(code); await page.keyboard.up(code) }
}
async function fight(slip) {
  const bot = makeBot({ slip }), seen = new Set()
  for (;;) {
    const s = await read()
    if (s.phase !== 'playing' || (goal && s.boss.stage > goal)) break
    const o = bot(s), sin = Math.sin(s.cameraAngle), cos = Math.cos(s.cameraAngle)
    const ahead = o.mx * sin + o.mz * cos, right = o.mz * sin - o.mx * cos
    await hold('KeyW', ahead > 0.35); await hold('KeyS', ahead < -0.35)
    await hold('KeyD', right > 0.35); await hold('KeyA', right < -0.35)
    for (const name in KEYS) if (o[name]) await page.keyboard.press(KEYS[name])
    const b = s.boss
    const moment = b.mode === 'windup' && b.t < 0.3 ? b.attack : b.mode === 'toppled' && b.t < 4 ? 'toppled'
      : s.stars.length > 1 ? 'stars' : s.waves.length && s.waves[0].r > 3 ? 'ring' : s.slabs.length ? 'thrown' : ''
    if (moment && !seen.has(moment)) { seen.add(moment); await shot(moment) }
  }
  for (const code of [...held]) await hold(code, false)
  return seen
}

await page.goto('http://127.0.0.1:5193/' + (goal > 1 ? `?stage=${goal}` : ''))
await page.waitForFunction(() => window.render_game_to_text)
await page.waitForTimeout(800)
await shot('title')
await page.click('#start')

if (route !== 'lose') {
  await page.keyboard.press('KeyP')
  const before = await read()
  await page.waitForTimeout(500)
  assert.equal((await read()).time, before.time, 'pause stops the fight')
  await shot('paused')
  await page.keyboard.press('KeyP')
  const seen = await fight(0)
  const s = await read()
  console.log(route, 'run:', { phase: s.phase, time: s.time.toFixed(0), hits: s.hits, counters: s.counters, topples: s.topples, seen: [...seen].join(' ') })
  if (goal && goal < 3) {
    assert.equal(s.boss.stage, goal + 1)
    assert.deepEqual(errors, [])
    console.log(route, 'cleared, no browser errors')
    await browser.close()
    process.exit()
  }
  assert.equal(s.phase, 'won')
} else {
  const sound = await page.evaluate(async () => {
    const read = window.audioProbe(), peaks = []
    for (let i = 0; i < 150; i++) { await new Promise(r => setTimeout(r, 40)); peaks.push(read().peak) }
    return { state: read().state, loudest: Math.max(...peaks), silent: peaks.filter(p => p < 0.002).length }
  })
  console.log('sound:', sound)
  assert.equal(sound.state, 'running')
  assert.ok(sound.loudest > 0.05 && sound.loudest < 1.6 && sound.silent < 15)
  await page.keyboard.press('KeyM')
  const quiet = await page.evaluate(async () => { const read = window.audioProbe(); await new Promise(r => setTimeout(r, 600)); return read().peak })
  assert.ok(quiet < 0.002, `muted, yet ${quiet}`)
  await page.waitForFunction(() => JSON.parse(window.render_game_to_text()).phase === 'lost', null, { timeout: 90000 })
}
await page.waitForSelector('#panel:not([hidden])')
await shot(route === 'lose' ? 'lost' : 'won')
if (route !== 'lose') await page.click('#start')
else await page.keyboard.press('KeyR')
const again = await read()
assert.equal(again.phase, 'playing'); assert.equal(again.pim.hp, 6); assert.equal(again.boss.stage, goal || 1); assert.ok(again.time < 1)
await page.waitForTimeout(300)
await shot('restarted')
await browser.close()
assert.deepEqual(errors, [])
console.log(route, 'route and restart: ok, no browser errors')
