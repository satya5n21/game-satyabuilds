import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector2 } from 'three'
import { createServer } from 'vite'

// Load the same TypeScript modules Vite serves, without a browser or WebGL.
const vite = await createServer({
  configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
const { Movement } = await vite.ssrLoadModule('/src/entities/Movement.ts')
const { Collision } = await vite.ssrLoadModule('/src/systems/Collision.ts')
const { parkCollision } = await vite.ssrLoadModule('/src/world/ParkCollision.ts')
const { benches, featuredTrees, playLayout } = await vite.ssrLoadModule('/src/data/worldLayout.ts')
await vite.close()

const world = parkCollision(featuredTrees)
const idle = new Vector2(), forward = new Vector2(0, -1), back = new Vector2(0, 1)

// Start and steer relative to an object's own orientation.
function player([x, z, yaw], u, v, map = world) {
  const m = new Movement()
  const c = Math.cos(yaw), s = Math.sin(yaw)
  m.position.set(x + u * c + v * s, 0, z + v * c - u * s)
  function tick(direction = idle, jump = false, run = false, fps = 60) {
    m.update(1 / fps, direction, run, yaw, jump, map)
  }
  const depth = () => (m.position.x - x) * s + (m.position.z - z) * c
  return { m, tick, depth }
}

test('jump height and landing stay consistent across frame rates, with no midair jump', () => {
  for (const fps of [20, 30, 60, 120, 144]) {
    const { m, tick } = player([0, 10, 0], 0, 0)
    let peak = 0
    for (let i = 0; i < fps; i++) {
      tick(idle, i === 0 || i === Math.floor(fps / 3), false, fps)
      peak = Math.max(peak, m.position.y)
      assert.ok(m.position.y >= 0)
    }
    assert.ok(peak > 1.14 && peak < 1.2)
    assert.equal(m.position.y, 0)
    assert.equal(m.verticalSpeed, 0)
    assert.ok(m.grounded)
  }
})

test('a press just before landing carries through once', () => {
  const { m, tick } = player([0, 10, 0], 0, 0)
  for (let i = 0; i < 48; i++) tick(idle, i === 0 || i === 40)
  assert.ok(m.verticalSpeed > 0)
  for (let i = 0; i < 60; i++) tick()
  assert.ok(m.grounded)
})

test('trunks stop running jumps and oblique wall contact preserves sliding', () => {
  const [x, z, size] = featuredTrees[0]
  const { tick, depth } = player([x, z, 0], 0, 2)
  for (let i = 0; i < 40; i++) tick(forward, i === 1, true, 20)
  assert.ok(depth() > size * .4 && depth() < 1)
  const map = new Collision()
  map.frame(0, 0).box(0, 0, 12, .08, 0, 3)
  const wall = player([0, 0, 0], 0, 1, map)
  const diagonal = new Vector2(1, -1).normalize()
  for (let i = 0; i < 20; i++) wall.tick(diagonal, false, true, 20)
  assert.ok(wall.depth() > .4 && wall.m.position.x > 2.5)
})

test('a rotated bench blocks walking, supports a jump and allows a late jump off its edge', () => {
  const { tick, m, depth } = player(benches[0], 0, 1.4)
  for (let i = 0; i < 60; i++) tick(forward)
  assert.ok(depth() > .7 && depth() < .9)
  for (let i = 0; i < 60; i++) tick(forward, i === 0)
  assert.ok(m.grounded && Math.abs(m.position.y - .586) < .005)
  for (let i = 0; i < 60 && m.grounded; i++) tick(back)
  assert.ok(!m.grounded)
  tick(back, true)
  assert.ok(m.verticalSpeed > 5)
})

test('stairs, deck and slide are continuously traversable even at 20 FPS', () => {
  const { tick, m, depth } = player(playLayout.tower, 0, -2.8)
  let peak = 0
  for (let i = 0; i < 42; i++) {
    tick(back, false, true, 20)
    peak = Math.max(peak, m.position.y)
    if (depth() < 3.9) assert.ok(m.grounded)
  }
  assert.ok(peak >= 2 && depth() > 5)
  assert.ok(m.grounded && m.position.y === 0)
})

test('the deck limits headroom and the underside of the slide stops forward travel', () => {
  const { tick, m, depth } = player(playLayout.tower, 0, 0)
  for (let i = 0; i < 60; i++) {
    tick(idle, i === 0)
    assert.ok(m.position.y < .71)
  }
  for (let i = 0; i < 120; i++) {
    tick(back)
    assert.ok(m.speed < 1.7)
  }
  assert.ok(depth() > 2 && depth() < 2.3 && m.grounded)
})

test('swing seats, sandbox rim and seesaw block walking and support landings', () => {
  for (const [layout, u, start, landing, expected] of [
    [playLayout.swings, .94, 1.4, 0, .679],
    [playLayout.sandbox, 0, 2.4, 1.23, .431],
    [playLayout.seesaw, 0, 1.2, 0, .759],
  ]) {
    const walk = player(layout, u, start)
    for (let i = 0; i < 90; i++) walk.tick(forward)
    assert.ok(walk.depth() > landing + .3 && walk.depth() < start)
    const { tick, m } = player(layout, u, landing)
    m.position.y = 1.5
    m.grounded = false
    for (let i = 0; i < 60; i++) tick()
    assert.ok(m.grounded && Math.abs(m.position.y - expected) < .005)
  }
})
