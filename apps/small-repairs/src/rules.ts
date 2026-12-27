// The whole fight as plain data and one step function. No graphics and no clock, so tests can run it.
export const STEP = 1 / 60
export const ARENA = 22
export const BOSS_HP = 2600
export const PIM_HP = 6
export const TOPPLE_AT = 100
const BODY = 3
/** A thrown slab hangs in the air this long first, so it can be read even at close range. */
export const SLAB_HANG = 0.55
const REACH = 2.4
/** How far in front of the body the head lands when Vorrok falls. */
const HEAD_AT = 7.2

export type Gadget = 'boots' | 'magnet' | 'umbrella'
export const GADGETS: Gadget[] = ['boots', 'magnet', 'umbrella']
export type Attack = 'slam' | 'sweep' | 'wave' | 'slab' | 'rain'
export type Mode = 'idle' | 'windup' | 'recover' | 'toppled' | 'shed'
export type Action = 'none' | 'swing' | 'charge' | 'heavy' | 'counter' | 'dodge' | 'leap' | 'hurt'

export interface Input {
  mx: number; mz: number
  swingHeld: boolean
  swing: boolean; counter: boolean; dodge: boolean; gadget: boolean; swap: boolean
}
export const noInput = (): Input => ({
  mx: 0, mz: 0, swingHeld: false, swing: false, counter: false, dodge: false, gadget: false, swap: false,
})

export type FxType = 'hit' | 'heavy' | 'counter' | 'hurt' | 'slam' | 'wave' | 'star' | 'block' | 'topple' | 'shed'
  | 'gadget' | 'empty' | 'throw' | 'won' | 'lost'
export interface Fx { type: FxType; x: number; z: number }
export interface Slab { x: number; z: number; vx: number; vz: number; back: boolean; age: number }
export interface Wave { x: number; z: number; r: number; hit: boolean }
export interface Star { x: number; z: number; t: number }

const START = {
  phase: 'ready' as 'ready' | 'playing' | 'won' | 'lost',
  time: 0, seed: 1, hits: 0, counters: 0, topples: 0,
  pim: {
    x: 0, z: 13, y: 0, face: Math.PI, hp: PIM_HP, charge: 1, landed: 0,
    action: 'none' as Action, t: 0, struck: false, combo: 0, comboT: 0, invuln: 0,
    dx: 0, dz: 0, gadget: 0, umbrella: 0, blocks: 0,
    want: 'none' as 'none' | 'swing' | 'counter' | 'dodge' | 'gadget', wantT: 0,
  },
  boss: {
    x: 0, z: 0, face: 0, hp: BOSS_HP, poise: 0, stage: 1,
    mode: 'idle' as Mode, attack: 'slam' as Attack, t: 1.4, length: 1.4,
    tx: 0, tz: 0, side: 1, chain: 0, count: 0, stuck: false, rainLeft: 0, rainT: 0,
  },
  slabs: [] as Slab[], waves: [] as Wave[], stars: [] as Star[], fx: [] as Fx[],
}
export type State = typeof START
export function newGame(seed = 1): State {
  const s = structuredClone(START)
  s.seed = seed
  return s
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz)
export const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
function random(s: State) {
  s.seed = (s.seed * 1664525 + 1013904223) >>> 0
  return s.seed / 4294967296
}
const fx = (s: State, type: FxType, x: number, z: number) => { s.fx.push({ type, x, z }) }

/** Where a spanner swing can land: the body, a stuck fist, or the fallen head. */
export function targets(s: State) {
  const b = s.boss
  if (b.mode === 'toppled') {
    return [{ x: b.x + Math.sin(b.face) * HEAD_AT, z: b.z + Math.cos(b.face) * HEAD_AT, r: 1.5 }, { x: b.x, z: b.z, r: BODY }]
  }
  const list = [{ x: b.x, z: b.z, r: BODY }]
  if (b.stuck) list.push({ x: b.tx, z: b.tz, r: 1.2 })
  return list
}
function nearest(s: State) {
  let best = { x: s.boss.x, z: s.boss.z, gap: Infinity }
  for (const t of targets(s)) {
    const gap = dist(s.pim.x, s.pim.z, t.x, t.z) - t.r
    if (gap < best.gap) best = { x: t.x, z: t.z, gap }
  }
  return best
}

export const windupTime = (attack: Attack, stage: number, chain = 0) =>
  chain ? 0.75 : { slam: 1.2, sweep: 1.05, wave: 1.05, slab: 0.95, rain: 0.9 }[attack] * [1, 0.9, 0.8][stage - 1]
export const canCounter = (attack: Attack) => attack === 'sweep' || attack === 'slab'

function setBoss(s: State, mode: Mode, time: number) {
  s.boss.mode = mode
  s.boss.t = s.boss.length = time
}

function hurtBoss(s: State, amount: number, poise: number) {
  const b = s.boss
  if (b.mode === 'shed' || s.phase !== 'playing') return
  b.hp = Math.max(0, b.hp - amount * (b.mode === 'toppled' ? 2 : 1))
  if (b.hp === 0) {
    s.phase = 'won'
    s.slabs = []; s.waves = []; s.stars = []
    fx(s, 'won', b.x, b.z)
    return
  }
  const stage = b.hp > BOSS_HP * 2 / 3 ? 1 : b.hp > BOSS_HP / 3 ? 2 : 3
  if (stage > b.stage) {
    b.stage = stage
    b.poise = 0; b.stuck = false; b.rainLeft = 0; b.chain = 0
    b.count = 0
    setBoss(s, 'shed', 2)
    fx(s, 'shed', b.x, b.z)
    return
  }
  if (b.mode === 'toppled') return
  b.poise += poise
  if (b.poise >= TOPPLE_AT) {
    b.poise = 0; b.stuck = false; b.rainLeft = 0; b.chain = 0
    s.topples++
    s.pim.hp = Math.min(PIM_HP, s.pim.hp + 1)
    s.waves = []; s.stars = []
    setBoss(s, 'toppled', 5)
    fx(s, 'topple', b.x, b.z)
  }
}

const safe = (s: State) =>
  s.pim.invuln > 0 || s.pim.y > 0.7 || (s.pim.action === 'dodge' && s.pim.t < 0.38)
const countering = (s: State) => s.pim.action === 'counter' && s.pim.t < 0.32

function hurtPim(s: State, fromX: number, fromZ: number) {
  const p = s.pim
  if (safe(s) || s.phase !== 'playing') return
  p.hp--
  s.hits++
  const d = dist(p.x, p.z, fromX, fromZ) || 1
  p.dx = (p.x - fromX) / d; p.dz = (p.z - fromZ) / d
  act(s, 'hurt')
  p.invuln = 1.4
  fx(s, 'hurt', p.x, p.z)
  if (p.hp <= 0) { s.phase = 'lost'; fx(s, 'lost', p.x, p.z) }
}

function counterLanded(s: State) {
  s.counters++
  s.pim.charge = Math.min(3, s.pim.charge + 1)
  s.pim.invuln = Math.max(s.pim.invuln, 0.4)
  s.pim.action = 'none'
  fx(s, 'counter', s.pim.x, s.pim.z)
}

function act(s: State, action: Action) {
  s.pim.action = action
  s.pim.t = 0
  s.pim.struck = false
}

function useGadget(s: State) {
  const p = s.pim, b = s.boss
  if (p.charge < 1) { fx(s, 'empty', p.x, p.z); return }
  const gadget = GADGETS[p.gadget]
  if (gadget === 'umbrella') {
    p.umbrella = 3.4; p.blocks = 0
  } else if (gadget === 'boots') {
    act(s, 'leap')
  } else {
    const slab = s.slabs.find(o => !o.back && dist(o.x, o.z, p.x, p.z) < 14)
    if (slab) sendBack(s, slab)
    else if (dist(b.x, b.z, p.x, p.z) < 13) {
      s.slabs.push({ x: p.x + (b.x - p.x) * 0.25, z: p.z + (b.z - p.z) * 0.25, vx: 0, vz: 0, back: true, age: 0 })
    } else { fx(s, 'empty', p.x, p.z); return }
  }
  p.charge--
  fx(s, 'gadget', p.x, p.z)
}
function sendBack(_s: State, slab: Slab) { slab.back = true; slab.age = 0 }

function stepPim(s: State, input: Input) {
  const p = s.pim
  p.t += STEP
  p.invuln = Math.max(0, p.invuln - STEP)
  p.comboT = Math.max(0, p.comboT - STEP)
  p.wantT = Math.max(0, p.wantT - STEP)
  if (input.swap) p.gadget = (p.gadget + 1) % GADGETS.length
  const want = input.dodge ? 'dodge' : input.counter ? 'counter' : input.gadget ? 'gadget' : input.swing ? 'swing' : null
  if (want) { p.want = want; p.wantT = 0.18 }
  const length = Math.hypot(input.mx, input.mz)
  const mx = length > 1 ? input.mx / length : input.mx
  const mz = length > 1 ? input.mz / length : input.mz

  const free = p.action === 'none' || p.action === 'charge'
  const cancel = p.action === 'swing' || (p.action === 'heavy' && p.struck)
  if (p.wantT > 0 && (free || cancel)) {
    if (p.want === 'dodge') {
      const back = length < 0.15
      p.dx = back ? -Math.sin(p.face) : mx / (length > 1 ? 1 : length)
      p.dz = back ? -Math.cos(p.face) : mz / (length > 1 ? 1 : length)
      act(s, 'dodge'); p.wantT = 0
    } else if (p.want === 'counter') {
      act(s, 'counter'); p.wantT = 0
      p.face = Math.atan2(s.boss.x - p.x, s.boss.z - p.z)
    } else if (free && p.want === 'gadget') {
      p.wantT = 0
      useGadget(s)
    } else if (p.action === 'none') {
      p.wantT = 0
      p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0
      const near = nearest(s)
      if (near.gap < 5) p.face = Math.atan2(near.x - p.x, near.z - p.z)
      act(s, 'swing')
    }
  }

  let speed = 6.6
  let vx = mx, vz = mz
  if (p.action === 'swing' || p.action === 'heavy') {
    const heavy = p.action === 'heavy'
    // A short step into the swing, so a hit just out of reach still connects.
    const near = nearest(s)
    vx = Math.sin(p.face); vz = Math.cos(p.face)
    speed = p.t < 0.14 && near.gap > 0.8 && near.gap < 5 ? 9 : 0
    if (!p.struck && p.t >= (heavy ? 0.18 : 0.13)) {
      p.struck = true
      if (near.gap < REACH) {
        const amount = heavy ? 16 : p.combo === 2 ? 9 : 5
        if (++p.landed % 9 === 0) p.charge = Math.min(3, p.charge + 1)
        fx(s, heavy || p.combo === 2 ? 'heavy' : 'hit', near.x + (p.x - near.x) * 0.4, near.z + (p.z - near.z) * 0.4)
        hurtBoss(s, amount, heavy ? 8 : 3)
      }
    }
    if (p.t > (heavy ? 0.55 : p.combo === 2 ? 0.46 : 0.34)) {
      p.comboT = 0.4
      act(s, !heavy && input.swingHeld ? 'charge' : 'none')
    }
  } else if (p.action === 'charge') {
    speed = 2.6
    const near = nearest(s)
    if (near.gap < 6) p.face = Math.atan2(near.x - p.x, near.z - p.z)
    if (!input.swingHeld) act(s, p.t > 0.32 ? 'heavy' : 'none')
  } else if (p.action === 'dodge') {
    vx = p.dx; vz = p.dz
    speed = p.t < 0.38 ? 13.5 : 3
    if (p.t > 0.46) act(s, 'none')
  } else if (p.action === 'counter') {
    speed = 0
    if (p.t > 0.5) act(s, 'none')
  } else if (p.action === 'leap') {
    speed = 8.5
    p.y = Math.max(0, Math.sin(Math.PI * Math.min(1, p.t / 0.95)) * 5)
    if (p.t > 0.95) {
      p.y = 0
      act(s, 'none')
      p.invuln = Math.max(p.invuln, 0.25)
      const near = nearest(s)
      fx(s, 'slam', p.x, p.z)
      if (near.gap < 3.4) hurtBoss(s, 30, 14)
    }
  } else if (p.action === 'hurt') {
    vx = p.dx; vz = p.dz
    speed = Math.max(0, 9 * (1 - p.t / 0.4))
    if (p.t > 0.45) act(s, 'none')
  }
  if ((p.action === 'none' || p.action === 'leap') && length > 0.1) {
    p.face += turn(p.face, Math.atan2(mx, mz)) * 0.25
  }
  p.x += vx * speed * STEP
  p.z += vz * speed * STEP

  if (p.umbrella > 0) {
    p.umbrella -= STEP
    if (p.umbrella <= 0) {
      p.umbrella = 0
      fx(s, 'heavy', p.x, p.z)
      if (nearest(s).gap < 7) hurtBoss(s, 14 + p.blocks * 14, 8 + p.blocks * 6)
    }
  }
  const b = s.boss
  const d = dist(p.x, p.z, b.x, b.z) || 0.01
  const keep = BODY + 0.4
  if (d < keep && p.y < 2.5) {
    p.x = b.x + (p.x - b.x) / d * keep
    p.z = b.z + (p.z - b.z) / d * keep
  }
  // Ease Pim out from under a stuck fist or the fallen head, so neither hides the player.
  const solid = b.mode === 'toppled' ? targets(s)[0] : b.stuck ? targets(s)[1] : null
  if (solid && p.y < 2.5) {
    const gap = dist(p.x, p.z, solid.x, solid.z)
    const out = Math.min(14 * STEP, Math.max(0, solid.r + 0.6 - gap))
    const away = gap > 0.3 && dist(p.x, p.z, b.x, b.z) > dist(solid.x, solid.z, b.x, b.z)
      ? Math.atan2(p.x - solid.x, p.z - solid.z) : Math.atan2(solid.x - b.x, solid.z - b.z) + (gap > 0.3 ? 0.6 : 0)
    p.x += Math.sin(away) * out
    p.z += Math.cos(away) * out
  }
  if (b.mode === 'toppled') {
    // The fall shoves anyone standing in front out past the head, where the camera can see them.
    const away = Math.atan2(p.x - b.x, p.z - b.z)
    const inFront = Math.abs(turn(b.face, away)) < 0.6
    const push = Math.min(18 * STEP, Math.max(0, HEAD_AT + 2.1 - dist(p.x, p.z, b.x, b.z)))
    if (inFront) { p.x += Math.sin(away) * push; p.z += Math.cos(away) * push }
  }
  const edge = Math.hypot(p.x, p.z)
  if (edge > ARENA) { p.x *= ARENA / edge; p.z *= ARENA / edge }
}

function choose(s: State, d: number): Attack {
  const b = s.boss
  const n = b.count++
  // Each stage opens by showing its new attack on its own.
  if (b.stage === 1) return (['slam', 'slam', 'sweep', 'sweep'] as Attack[])[n] ?? (random(s) < 0.5 ? 'slam' : 'sweep')
  if (b.stage === 2 && n < 2) return n === 0 ? 'wave' : 'slab'
  if (b.stage === 3 && n === 0) return 'rain'
  const pool: Attack[] = b.stage === 2
    ? ['slam', 'sweep', 'sweep', 'wave', 'slab']
    : ['slam', 'slam', 'sweep', 'sweep', 'wave', 'slab', 'rain']
  const options = pool.filter(a => a !== b.attack && !(d > 9 && a === 'sweep') && !(a === 'slab' && s.waves.length))
  return options[Math.floor(random(s) * options.length)]
}

function strike(s: State) {
  const b = s.boss, p = s.pim
  const d = dist(b.x, b.z, p.x, p.z)
  if (b.attack === 'slam') {
    fx(s, 'slam', b.tx, b.tz)
    if (dist(p.x, p.z, b.tx, b.tz) < 2.6) hurtPim(s, b.tx, b.tz)
    if (b.stage > 1 && b.chain < b.stage - 1 && random(s) < 0.6) {
      b.chain++
      b.side *= -1
      setBoss(s, 'windup', windupTime('slam', b.stage, b.chain))
      return
    }
    b.chain = 0
    b.stuck = true
    setBoss(s, 'recover', 1.7)
  } else if (b.attack === 'sweep') {
    const angle = Math.abs(turn(b.face, Math.atan2(p.x - b.x, p.z - b.z)))
    let rest = 0.9
    if (d < 9.5 && angle < 1.4) {
      if (countering(s)) {
        counterLanded(s)
        rest = 1.9
        setBoss(s, 'recover', rest)
        hurtBoss(s, 24, 30)
        return
      }
      hurtPim(s, b.x, b.z)
    }
    setBoss(s, 'recover', rest)
  } else if (b.attack === 'wave') {
    fx(s, 'wave', b.x, b.z)
    s.waves.push({ x: b.x, z: b.z, r: 2, hit: false })
    if (b.stage === 3) s.waves.push({ x: b.x, z: b.z, r: -6, hit: false })
    setBoss(s, 'recover', 1.6)
  } else if (b.attack === 'slab') {
    fx(s, 'throw', b.x, b.z)
    const from = 3.4
    s.slabs.push({
      x: b.x + Math.sin(b.face) * from, z: b.z + Math.cos(b.face) * from,
      vx: 0, vz: 0, back: false, age: 0,
    })
    setBoss(s, 'recover', 1.8)
  } else {
    b.rainLeft = 9; b.rainT = 0
    setBoss(s, 'recover', 4)
  }
}

function stepBoss(s: State) {
  const b = s.boss, p = s.pim
  const d = dist(b.x, b.z, p.x, p.z)
  const toPim = Math.atan2(p.x - b.x, p.z - b.z)
  const face = (rate: number) => { b.face += clamp(turn(b.face, toPim), -rate * STEP, rate * STEP) }
  b.t -= STEP
  if (b.mode === 'idle') {
    face(2.4)
    if (d > 6.2) {
      const speed = d > 10 ? 5 : 2.6
      b.x += (p.x - b.x) / d * speed * STEP
      b.z += (p.z - b.z) / d * speed * STEP
    }
    if (b.t <= 0 && (d < 9 || b.stage > 1)) {
      b.attack = choose(s, d)
      b.side = random(s) < 0.5 ? -1 : 1
      setBoss(s, 'windup', windupTime(b.attack, b.stage))
    }
  } else if (b.mode === 'windup') {
    if (b.t > 0.3) {
      face(3)
      b.tx = p.x; b.tz = p.z
    }
    if (b.t <= 0) strike(s)
  } else if (b.t <= 0) {
    b.stuck = false
    setBoss(s, 'idle', [0.8, 0.6, 0.4][b.stage - 1])
  }
  if (b.rainLeft > 0) {
    b.rainT -= STEP
    if (b.rainT <= 0) {
      b.rainT = 0.32
      b.rainLeft--
      const spread = b.rainLeft % 3 === 0 ? 0 : 5
      s.stars.push({ x: p.x + (random(s) - 0.5) * spread, z: p.z + (random(s) - 0.5) * spread, t: 1 })
    }
  }
}

function stepObjects(s: State) {
  const p = s.pim, b = s.boss
  for (const w of s.waves) {
    w.r += 9.5 * STEP
    if (w.hit || w.r <= 0) continue
    const gap = Math.abs(dist(p.x, p.z, w.x, w.z) - w.r)
    // A dodge through or alongside the ring counts as clearing it, whichever way Pim rolls.
    if (gap < 1.4 && safe(s)) w.hit = true
    else if (gap < 0.45) {
      w.hit = true
      hurtPim(s, w.x, w.z)
    }
  }
  s.waves = s.waves.filter(w => w.r < 20)
  for (const star of [...s.stars]) {
    star.t -= STEP
    if (star.t > 0) continue
    s.stars.splice(s.stars.indexOf(star), 1)
    const close = dist(p.x, p.z, star.x, star.z) < 1.9
    if (close && p.umbrella > 0) { p.blocks++; fx(s, 'block', p.x, p.z) }
    else {
      fx(s, 'star', star.x, star.z)
      if (close) hurtPim(s, star.x, star.z)
    }
  }
  for (const o of [...s.slabs]) {
    o.age += STEP
    let done = o.age > 4
    if (o.back) {
      const d = dist(o.x, o.z, b.x, b.z) || 1
      o.vx = (b.x - o.x) / d * 22; o.vz = (b.z - o.z) / d * 22
      if (d < BODY) { done = true; fx(s, 'heavy', o.x, o.z); hurtBoss(s, 40, 26) }
    } else if (o.age >= SLAB_HANG) {
      const d = dist(o.x, o.z, p.x, p.z)
      if (!o.vx && !o.vz) { o.vx = (p.x - o.x) / (d || 1) * 13; o.vz = (p.z - o.z) / (d || 1) * 13 }
      if (d < 2.3 && countering(s)) { counterLanded(s); sendBack(s, o) }
      else if (d < 1.1) { done = true; hurtPim(s, o.x, o.z) }
    }
    o.x += o.vx * STEP; o.z += o.vz * STEP
    if (done && s.slabs.includes(o)) s.slabs.splice(s.slabs.indexOf(o), 1)
  }
}

export function step(s: State, input: Input) {
  if (s.phase !== 'playing') return
  s.time += STEP
  stepPim(s, input)
  if (s.phase === 'playing') stepBoss(s)
  if (s.phase === 'playing') stepObjects(s)
}

export function grade(s: State) {
  if (s.hits <= 1 && s.time < 240) return 'S'
  return s.hits <= 4 ? 'A' : s.hits <= 8 ? 'B' : 'C'
}
