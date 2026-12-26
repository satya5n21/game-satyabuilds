import { Scene } from 'three'
import { CameraController } from './core/CameraController'
import { Input } from './core/Input'
import { PlayerCat } from './entities/PlayerCat'
import { ParkCats } from './entities/NpcCat'
import { createRenderer, resizeRenderer } from './core/Renderer'
import { GameLoop } from './core/GameLoop'
import { Lighting, type LightPreset } from './style/Lighting'
import { Sky } from './style/Sky'
import { ParkWorld } from './world/WorldBuilder'

export class Game {
  private readonly renderer
  private readonly scene = new Scene()
  private readonly view: CameraController
  private readonly input = new Input()
  private readonly lighting = new Lighting(this.scene)
  private readonly sky = new Sky()
  private readonly world = new ParkWorld()
  private readonly player = new PlayerCat(this.world.collision)
  private readonly residents = new ParkCats(this.world.collision)
  private readonly loop = new GameLoop((delta, elapsed) => this.frame(delta, elapsed))
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas)
    this.scene.add(this.sky.mesh, this.world.root, this.player.model.root, this.residents.root)
    this.view = new CameraController(canvas, this.player.motion.position)
    this.resize()
    window.addEventListener('resize', this.resize)
    this.loop.start()
  }

  setLight(name: LightPreset) {
    this.lighting.set(name)
    this.sky.set(name)
  }

  set shadows(enabled: boolean) {
    this.lighting.sun.shadow.intensity = enabled ? 1 : 0
    this.player.shadow.visible = enabled
    for (const cat of this.residents.cats) cat.shadow.visible = enabled
  }

  set outlines(enabled: boolean) {
    this.world.outlines.enabled = this.player.model.outlines.enabled = enabled
    this.residents.outlines = enabled
  }

  set rim(enabled: boolean) {
    this.world.rim = enabled
    this.player.model.rim(enabled)
    for (const cat of this.residents.cats) cat.model.rim(enabled)
  }

  resetView() {
    this.view.reset(this.player.motion.position)
  }

  private resize = () => {
    const { width, height } = resizeRenderer(this.renderer)
    this.view.resize(width, height)
    this.world.outlines.resize(width, height)
    this.player.model.outlines.resize(width, height)
    for (const cat of this.residents.cats) cat.model.outlines.resize(width, height)
  }

  private frame(delta: number, elapsed: number) {
    const t = this.reduceMotion.matches ? 0 : elapsed
    const { camera } = this.view
    this.input.sample()
    this.player.update(delta, this.input, this.view.yaw, this.reduceMotion.matches)
    const { position, speed, grounded } = this.player.motion
    this.view.update(delta, position, speed > .01 || !grounded)
    this.residents.update(delta, position, camera, this.reduceMotion.matches)
    this.world.update(t, camera.position)
    this.sky.update(t, camera.aspect, this.view.yaw, this.view.pitch)
    this.renderer.render(this.scene, camera)
  }

  dispose() {
    this.loop.stop()
    window.removeEventListener('resize', this.resize)
    this.view.dispose()
    this.input.dispose()
    this.player.dispose()
    this.residents.dispose()
    this.lighting.dispose()
    this.world.dispose()
    this.sky.dispose()
    this.renderer.dispose()
  }
}
