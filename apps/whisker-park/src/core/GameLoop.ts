import { config } from './Config'

export class GameLoop {
  private frameId = 0
  private previous?: number
  private elapsed = 0

  constructor(private readonly update: (delta: number, elapsed: number) => void) {}

  private tick = (now: number) => {
    const delta = Math.min((now - (this.previous ?? now)) / 1000, config.maxFrameDelta)
    this.previous = now
    this.elapsed += delta
    this.frameId = requestAnimationFrame(this.tick)
    this.update(delta, this.elapsed)
  }

  private visibilityChanged = () => {
    cancelAnimationFrame(this.frameId)
    this.previous = undefined
    if (!document.hidden) this.frameId = requestAnimationFrame(this.tick)
  }

  start() {
    document.addEventListener('visibilitychange', this.visibilityChanged)
    this.visibilityChanged()
  }

  stop() {
    document.removeEventListener('visibilitychange', this.visibilityChanged)
    cancelAnimationFrame(this.frameId)
  }
}
