import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, step, noInput, PIM_HP, BOSS_HP, STEP } from '../src/rules.ts'
import { makeBot } from './bot.mjs'

const start = (seed) => { const s = newGame(seed); s.phase = 'playing'; return s }
const seeded = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647
function play(seed, slip, limit = 900) {
  const s = start(seed), bot = makeBot({ slip, random: seeded(seed + 7) })
  while (s.phase === 'playing' && s.time < limit) step(s, bot(s))
  return s
}

test('standing still loses the fight', () => {
  const s = start(3)
  for (let i = 0; i < 120 / STEP && s.phase === 'playing'; i++) step(s, noInput())
  assert.equal(s.phase, 'lost')
  assert.equal(s.hits, PIM_HP)
})

test('good play wins on every seed and sees all three stages', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = play(seed, 0.05)
    assert.equal(s.phase, 'won', `seed ${seed}: ${s.phase}, boss ${s.boss.hp}, stage ${s.boss.stage}`)
    assert.equal(s.boss.stage, 3)
  }
})

test('missing most cues loses', () => {
  const lost = Array.from({ length: 20 }, (_, i) => play(i + 1, 0.8)).filter(s => s.phase === 'lost').length
  assert.ok(lost >= 18, `lost ${lost} of 20`)
})

function sweep(counterAt) {
  const s = start(1)
  s.pim.z = 5
  Object.assign(s.boss, { mode: 'windup', attack: 'sweep', t: 0.8, length: 1 })
  for (let i = 0; i < 60; i++) {
    const input = noInput()
    input.counter = i === counterAt
    step(s, input)
  }
  return s
}
test('a counter works only when timed', () => {
  const good = sweep(38), early = sweep(5)
  assert.equal(good.counters, 1)
  assert.equal(good.pim.hp, PIM_HP)
  assert.ok(good.boss.hp < BOSS_HP)
  assert.equal(early.counters, 0)
  assert.equal(early.pim.hp, PIM_HP - 1)
})

test('one shockwave hits once, and a leap clears it', () => {
  for (const leap of [false, true]) {
    const s = start(1)
    s.pim.z = 8
    s.boss.t = 9
    s.waves.push({ x: 0, z: 0, r: 5, hit: false })
    for (let i = 0; i < 70; i++) { const input = noInput(); input.gadget = leap && i === 0; step(s, input) }
    assert.equal(s.pim.hp, leap ? PIM_HP : PIM_HP - 1)
  }
})

test('the umbrella blocks stars and the magnet returns a slab', () => {
  const s = start(1)
  s.pim.gadget = 2; s.boss.t = 9
  s.stars.push({ x: s.pim.x, z: s.pim.z, t: 0.5 })
  step(s, { ...noInput(), gadget: true })
  for (let i = 0; i < 60; i++) step(s, noInput())
  assert.equal(s.pim.hp, PIM_HP)
  assert.equal(s.pim.blocks, 1)

  const m = start(1)
  m.pim.gadget = 1; m.boss.t = 9
  m.slabs.push({ x: 0, z: 6, vx: 0, vz: 12, back: false, age: 1 })
  step(m, { ...noInput(), gadget: true })
  for (let i = 0; i < 60; i++) step(m, noInput())
  assert.equal(m.pim.hp, PIM_HP)
  assert.ok(m.boss.hp < BOSS_HP)
})

test('a fall leaves Pim in front of the head, in reach of it', () => {
  const s = start(1)
  s.pim.z = 3.5
  Object.assign(s.boss, { mode: 'toppled', t: 5, length: 5 })
  for (let i = 0; i < 40; i++) step(s, noInput())
  assert.ok(s.pim.z > 9 && s.pim.z < 9.6, `z ${s.pim.z}`)
  for (let i = 0; i < 30; i++) step(s, { ...noInput(), swing: i === 0 })
  assert.equal(s.boss.hp, BOSS_HP - 10)
})

test('same seed, same fight', () => {
  assert.deepEqual(play(5, 0.2), play(5, 0.2))
})
