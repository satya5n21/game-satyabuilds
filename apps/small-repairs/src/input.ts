import { noInput, type Input } from './rules'

type Act = 'swing' | 'counter' | 'dodge' | 'gadget' | 'swap'
const KEYS: Record<string, Act> = {
  KeyJ: 'swing', KeyK: 'counter', Space: 'dodge', KeyL: 'gadget', KeyQ: 'swap',
}

/** Collects keyboard, mouse and touch into one record. Presses wait here until a step reads them. */
export function createInput(canvas: HTMLElement, touch: HTMLElement, onTouch: () => void) {
  const down = new Set<string>()
  let pressed = new Set<Act>()
  let swingHeld = 0
  const stick = { x: 0, y: 0, id: -1 }
  const base = touch.querySelector<HTMLElement>('#stick')!
  const knob = base.querySelector('i')!

  addEventListener('keydown', e => {
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    down.add(e.code)
    if (KEYS[e.code]) pressed.add(KEYS[e.code])
  })
  addEventListener('keyup', e => down.delete(e.code))
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') return
    if (e.button === 0) { pressed.add('swing'); swingHeld++ }
    if (e.button === 2) pressed.add('counter')
  })
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) swingHeld = 0 })
  addEventListener('contextmenu', e => e.preventDefault())
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') onTouch() }, true)

  for (const button of touch.querySelectorAll<HTMLElement>('[data-act]')) {
    const name = button.dataset.act as Act
    button.addEventListener('pointerdown', e => {
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      pressed.add(name)
      if (name === 'swing') swingHeld = 1
    })
    const up = () => { if (name === 'swing') swingHeld = 0 }
    button.addEventListener('pointerup', up)
    button.addEventListener('pointercancel', up)
  }
  const move = (e: PointerEvent) => {
    if (e.pointerId !== stick.id) return
    const box = base.getBoundingClientRect()
    const x = (e.clientX - box.left - box.width / 2) / 46
    const y = (e.clientY - box.top - box.height / 2) / 46
    const length = Math.max(1, Math.hypot(x, y))
    stick.x = x / length; stick.y = y / length
    knob.style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`
  }
  base.addEventListener('pointerdown', e => { stick.id = e.pointerId; base.setPointerCapture(e.pointerId); move(e) })
  base.addEventListener('pointermove', move)
  const release = (e: PointerEvent) => {
    if (e.pointerId !== stick.id) return
    stick.id = -1; stick.x = stick.y = 0
    knob.style.transform = ''
  }
  base.addEventListener('pointerup', release)
  base.addEventListener('pointercancel', release)

  const held = (...codes: string[]) => codes.some(c => down.has(c)) ? 1 : 0
  return {
    clear() { down.clear(); pressed.clear(); swingHeld = 0 },
    /** Movement comes out in world space: up on the stick means away from the camera. */
    read(cameraAngle: number): Input {
      const right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + stick.x
      const ahead = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') - stick.y
      const sin = Math.sin(cameraAngle), cos = Math.cos(cameraAngle)
      const out = noInput()
      out.mx = sin * ahead - cos * right
      out.mz = cos * ahead + sin * right
      out.swingHeld = swingHeld > 0 || down.has('KeyJ')
      for (const name of pressed) out[name] = true
      pressed = new Set()
      return out
    },
  }
}
