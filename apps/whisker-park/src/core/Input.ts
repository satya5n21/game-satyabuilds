import { Vector2 } from 'three'

const keys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space'])

export class Input {
  private held = new Set<string>()
  private jumpQueued = false
  private readonly events = new AbortController()
  readonly direction = new Vector2()

  constructor() {
    const options = { signal: this.events.signal }
    window.addEventListener('keydown', event => {
      if (!keys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return
      if (event.code === 'Space') {
        if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) return
        event.preventDefault()
        if (!event.repeat && !this.held.has(event.code)) this.jumpQueued = true
      }
      this.held.add(event.code)
    }, options)
    window.addEventListener('keyup', event => this.held.delete(event.code), options)
    const clear = () => {
      this.held.clear()
      this.jumpQueued = false
    }
    window.addEventListener('blur', clear, options)
    document.addEventListener('visibilitychange', clear, options)
  }

  get running() {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight')
  }

  sample() {
    const down = (key: string) => Number(this.held.has(key))
    this.direction.set(down('KeyD') - down('KeyA'), down('KeyS') - down('KeyW')).normalize()
  }

  takeJump() {
    const pressed = this.jumpQueued
    this.jumpQueued = false
    return pressed
  }

  dispose() {
    this.events.abort()
  }
}
