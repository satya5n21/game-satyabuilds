import type { Game } from '../Game'
import type { LightPreset } from '../style/Lighting'

export function bindPreview(game: Game) {
  const controller = new AbortController()
  const options = { signal: controller.signal }
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-light]')
  for (const button of buttons) {
    button.addEventListener('click', () => {
      game.setLight(button.dataset.light as LightPreset)
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button))
    }, options)
  }

  const panel = document.querySelector<HTMLElement>('#settings')!
  function toggle(id: string, change: (enabled: boolean) => void) {
    const input = document.querySelector<HTMLInputElement>('#' + id)!
    input.addEventListener('change', () => change(input.checked), options)
  }
  toggle('lines', enabled => game.outlines = enabled)
  toggle('rim', enabled => game.rim = enabled)
  toggle('shadows', enabled => game.shadows = enabled)
  document.querySelector('#reset')!.addEventListener('click', () => {
    game.resetView()
    panel.hidePopover()
  }, options)

  const full = document.querySelector<HTMLButtonElement>('#fullscreen')!
  full.hidden = !document.fullscreenEnabled
  full.addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }, options)
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
    full.title = label
    full.setAttribute('aria-label', label)
  }, options)
  return () => controller.abort()
}
