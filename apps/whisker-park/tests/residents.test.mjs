import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
const { NpcAI } = await vite.ssrLoadModule('/src/systems/NpcAI.ts')
const { Collision } = await vite.ssrLoadModule('/src/systems/Collision.ts')
const { parkCollision } = await vite.ssrLoadModule('/src/world/ParkCollision.ts')
const { featuredTrees } = await vite.ssrLoadModule('/src/data/worldLayout.ts')
const { residents } = await vite.ssrLoadModule('/src/data/cats.ts')
await vite.close()

test('all residents walk, pause and keep clear of the park fixtures and each other', () => {
  const map = parkCollision(featuredTrees)
  const cats = residents.map(resident => new NpcAI(resident, map))
  const player = new Vector3(-.08, 0, 9.74)
  const stats = cats.map(() => ({ travel: 0, pauses: 0 }))
  const previous = new Vector3()
  for (let frame = 0; frame < 180 * 30; frame++) {
    for (const [i, cat] of cats.entries()) {
      previous.copy(cat.position)
      const walking = cat.speed > 0
      cat.update(1 / 30, cats, player)
      const { x, z } = cat.position
      const { home, range, name } = cat.resident
      assert.ok(map.canRoam(x, z), name)
      assert.ok(Math.hypot(x - home[0], z - home[1]) <= range, name)
      for (const other of cats) {
        if (cat !== other) assert.ok(cat.position.distanceTo(other.position) > 1.17, name)
      }
      assert.ok(player.distanceTo(cat.position) >= 1.39, name)
      stats[i].travel += previous.distanceTo(cat.position)
      if (walking && !cat.speed) stats[i].pauses++
    }
  }
  for (const [i, { travel, pauses }] of stats.entries()) {
    assert.ok(travel > 30 && pauses > 5, residents[i].name)
  }
})

test('a resting cat yields on the open side of an approaching player', () => {
  const map = new Collision()
  map.frame(-1, 0).post(0, 0, .22, 0, 2)
  for (const fps of [20, 60, 144]) for (const pace of [1.65, 4.1]) {
    const cat = new NpcAI({ ...residents[0], home: [0, 0], rest: 12 }, map)
    const player = new Vector3(0, 0, 4), velocity = new Vector3(0, 0, -pace)
    while (player.z > -3) {
      player.addScaledVector(velocity, 1 / fps)
      cat.update(1 / fps, [cat], player, velocity)
      assert.ok(map.canRoam(cat.position.x, cat.position.z))
      assert.ok(player.distanceTo(cat.position) > 1)
    }
    assert.ok(cat.position.x > 1)
  }
})

test('a blocked cat rests, then reroutes when the way opens', () => {
  const map = new Collision()
  const cat = new NpcAI({ ...residents[1], home: [0, 0], rest: 0 }, map)
  const player = new Vector3(8, 0, 0)
  const neighbors = [cat]
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3
    const home = [1.3 * Math.cos(angle), 1.3 * Math.sin(angle)]
    neighbors.push(new NpcAI({ ...residents[0], home }, map))
  }
  for (let i = 0; i < 120; i++) cat.update(1 / 30, neighbors, player)
  assert.equal(cat.position.length(), 0)
  for (let i = 0; i < 100; i++) cat.update(1 / 30, [cat], player)
  assert.ok(cat.position.length() > .6)
})

test('shrubs affect wandering but leave player collision unchanged', () => {
  const map = new Collision()
  map.addShrub(4.1, 0, .7)
  assert.equal(map.canRoam(3.8, 0), false)
  const position = new Vector3(3.8, 0, 0)
  map.move(position, new Vector3(), 1 / 120, true)
  assert.equal(position.x, 3.8)
})
