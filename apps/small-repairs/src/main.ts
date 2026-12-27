import '@fontsource-variable/fredoka'
import { BOSS_HP, GADGETS, PIM_HP, STEP, TOPPLE_AT, grade, newGame, step, type State } from './rules'
import { createAudio } from './audio'
import { createInput } from './input'
import { createView } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('scene')
const view = createView(canvas)
const input = createInput(canvas, $('touch'), () => {
  document.body.classList.add('touch')
  $('touch').hidden = false
})
if (matchMedia('(pointer: coarse)').matches) { document.body.classList.add('touch'); $('touch').hidden = false }

const audio = createAudio()
let state: State = newGame()
let paused = false
let freeze = 0
let slow = 0
let ended = 0
let hint = { text: '', t: 0 }
const taught = new Set<string>()
view.reset(state)

type Point = [number, number, number]
const SHOTS: Record<string, [Point, Point]> = {
  hero: [[1.6, 2, 19.5], [-0.6, 4.2, 0]],
  wide: [[26, 3.2, 17], [0, 4, 0]],
  salt: [[-12, 1.7, 14], [-26, 1.2, 34]],
  stone: [[2.6, 5.2, 7.2], [0, 6.4, 0]],
  kettle: [[1.7, 1.25, 11], [0.1, 0.8, 13]],
}
const GADGET_TEXT = { boots: 'Spring boots', magnet: 'Magnet', umbrella: 'Umbrella' }
const touchUi = () => document.body.classList.contains('touch')
const key = (name: string, k: string) => touchUi() ? name : `${name} (${k})`

const STAGES = ['', 'Cracking', 'Coming apart']
const tools = document.querySelectorAll<SVGElement>('#tools svg')
let lag = BOSS_HP
function pips(el: HTMLElement, value: number, max: number) {
  while (el.children.length < max) el.append(document.createElement('i'))
  ;[...el.children].forEach((pip, i) => pip.classList.toggle('on', i < value))
}

/** Each lesson shows the first two times its attack appears, then gets out of the way. */
function teach(id: string, text: string) {
  const seen = [1, 2].find(n => !taught.has(id + n))
  if (!seen) return
  taught.add(id + seen)
  hint = { text, t: 2.4 }
}
let cue = ''
function lessons() {
  const b = state.boss
  const now = `${b.mode}/${b.attack}/${b.count}`
  if (now === cue) return
  cue = now
  if (b.mode === 'toppled') teach('topple', 'It is down. Hit the sun!')
  else if (b.mode === 'recover' && b.attack === 'slam') teach('stuck', `Its fist is stuck. ${key('Swing', 'J')} at it!`)
  else if (b.mode === 'windup') {
    if (b.attack === 'slam') teach('slam', `Pink circle: ${key('Dodge', 'Space')} as it falls`)
    if (b.attack === 'sweep') teach('sweep', `Amber sweep: ${key('Counter', 'K')} on the flash`)
    if (b.attack === 'wave') teach('wave', `Shockwave: ${key('Dodge', 'Space')} through the ring`)
    if (b.attack === 'slab') teach('slab', `Thrown slab: ${key('Counter', 'K')} it, or use the magnet`)
    if (b.attack === 'rain') teach('rain', 'Falling stars: keep moving, or open the umbrella')
  }
}

function hud(dt: number) {
  const { pim: p, boss: b } = state
  $('bossHp').style.transform = `scaleX(${b.hp / BOSS_HP})`
  $('poise').style.transform = `scaleX(${b.mode === 'toppled' ? b.t / b.length : b.poise / TOPPLE_AT})`
  lag = b.hp > lag || state.time < 0.1 ? b.hp : Math.max(b.hp, lag - Math.max(60, (lag - b.hp) * 1.6) * dt)
  $('bossLag').style.transform = `scaleX(${lag / BOSS_HP})`
  if ($('stage').textContent !== STAGES[b.stage - 1]) $('stage').textContent = STAGES[b.stage - 1]
  $('hurt').style.opacity = String(p.action === 'hurt' ? 1 - p.t : p.hp === 1 && state.phase === 'playing' ? 0.45 : 0)
  for (const tool of tools) tool.classList.toggle('on', tool.dataset.tool === GADGETS[p.gadget])
  pips($('steam'), p.hp, PIM_HP)
  pips($('charge'), p.charge, 3)
  const text = `${GADGET_TEXT[GADGETS[p.gadget]]}${touchUi() ? '' : ' · L to use, Q to switch'}`
  if ($('gadget').textContent !== text) $('gadget').textContent = text
  if (!paused) hint.t -= dt
  const shown = hint.t > 0 ? hint.text : ''
  if ($('hint').textContent !== shown) $('hint').textContent = shown
}

function panel(title: string, text: string, button: string, keys = false) {
  $('title').textContent = title
  $('text').textContent = text
  $('start').textContent = button
  $('keys').hidden = !keys
  $('panel').className = ''
  $('panel').hidden = false
  $('start').focus()
}

function begin() {
  audio.hold(false)
  audio.start()
  state = newGame(Math.floor(Math.random() * 1e9))
  state.phase = 'playing'
  if (import.meta.env.DEV) {
    // Development only: ?stage=2 or 3 starts there, so each part of the fight can be tested alone.
    const stage = Number(new URLSearchParams(location.search).get('stage'))
    if (stage === 2 || stage === 3) { state.boss.stage = stage; state.boss.hp = BOSS_HP * (4 - stage) / 3 }
  }
  paused = false
  freeze = slow = ended = 0
  hint = { text: '', t: 0 }
  cue = ''
  input.clear()
  view.reset(state)
  $('panel').hidden = true
  $('hud').hidden = false
  ;(document.activeElement as HTMLElement | null)?.blur()
}

function setPaused(on: boolean) {
  if (state.phase !== 'playing' || paused === on) return
  paused = on
  input.clear()
  audio.hold(on)
  if (on) panel('Paused', 'Vorrok is waiting, impatiently.', 'Resume', true)
  else { $('panel').hidden = true; (document.activeElement as HTMLElement | null)?.blur() }
}

const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
function finish() {
  if (state.phase === 'won') {
    panel('Sky repaired', `Repair grade ${grade(state)}. Time ${clockText(state.time)}, ${state.counters} counters, ${state.hits} hits taken.`, 'Fight again')
  } else {
    const left = Math.ceil(state.boss.hp / BOSS_HP * 100)
    panel('Out of steam', `Vorrok had ${left}% left. Pim has been in worse shape.`, 'Try again')
  }
}

$('start').addEventListener('click', () => { if (paused) setPaused(false); else begin() })
function toggleSound() {
  audio.toggle()
  showSound()
}
function showSound() {
  $('soundButton').textContent = audio.muted ? 'Sound off' : 'Sound on'
  $('soundButton').setAttribute('aria-pressed', String(!audio.muted))
}
showSound()
$('soundButton').addEventListener('click', toggleSound)
$('pauseButton').addEventListener('click', () => setPaused(true))
addEventListener('keydown', e => {
  if (e.repeat) return
  if (e.code === 'KeyP' || e.code === 'Escape') setPaused(!paused)
  if (e.code === 'KeyM') toggleSound()
  if (e.code === 'KeyR' && state.phase !== 'ready') begin()
})
addEventListener('blur', () => { input.clear(); setPaused(true) })
document.addEventListener('visibilitychange', () => { 
  if (document.hidden) setPaused(true)
  if (state.phase !== 'playing') audio.hold(document.hidden)
})

let last = performance.now()
let debt = 0
let lastX = 0, lastZ = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const real = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  if (state.phase === 'playing' && !paused) {
    if (freeze > 0) freeze -= real
    else {
      debt += real * (slow > 0 ? 0.35 : 1)
      slow = Math.max(0, slow - real)
      while (debt >= STEP) {
        debt -= STEP
        step(state, input.read(view.cameraAngle))
      }
      lessons()
    }
  }
  for (const e of state.fx) {
    view.react(e)
    audio.react(e)
    if (e.type === 'hit') freeze = Math.max(freeze, 0.025)
    if (e.type === 'heavy' || e.type === 'hurt') freeze = Math.max(freeze, 0.07)
    if (e.type === 'counter') { freeze = 0.11; slow = 0.25 }
    if (e.type === 'empty') hint = { text: 'No charge. Land counters and hits to earn some.', t: 1.4 }
  }
  state.fx.length = 0
  if (!paused) {
    audio.follow(state, Math.hypot(state.pim.x - lastX, state.pim.z - lastZ) > 0.02)
    audio.mix(state)
  }
  lastX = state.pim.x; lastZ = state.pim.z
  hud(real)
  view.draw(state, paused || freeze > 0 ? 0 : real * (slow > 0 ? 0.35 : 1))
  if ((state.phase === 'won' || state.phase === 'lost') && $('panel').hidden) {
    ended += real
    if (ended > (state.phase === 'won' ? 2.2 : 0.9)) finish()
  }
}
requestAnimationFrame(frame)

if (new URLSearchParams(location.search).get('hud') === '0') document.body.classList.add('bare')
if (import.meta.env.DEV) {
  Object.assign(window, {
    // Fixed cameras for the world-taste visual check.
    __worldTaste: {
      ready: new Promise(done => setTimeout(done, 1500)),
      cameras: Object.keys(SHOTS),
      setCamera(name: keyof typeof SHOTS) {
        const [from, to] = SHOTS[name]
        view.freeCamera()
        view.camera.position.set(...from)
        view.camera.lookAt(...to)
      },
    },
  })
  Object.assign(window, {
    audioProbe: () => audio.probe(),
    render_game_to_text: () => JSON.stringify({ ...state, paused, cameraAngle: view.cameraAngle }),
  })
}
