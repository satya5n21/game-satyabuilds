import '@fontsource-variable/fredoka'
import './preview/preview.css'
import { Game } from './Game'
import { bindPreview } from './preview/Preview'

const canvas = document.querySelector('canvas')!
if (!canvas.getContext('webgl2', { antialias: true, alpha: false })) {
  document.body.innerText = 'Whisker Park needs WebGL 2. Please enable hardware acceleration in your browser.'
} else {
  const game = new Game(canvas)
  const unbind = bindPreview(game)
  import.meta.hot?.dispose(() => {
    unbind()
    game.dispose()
  })
}
