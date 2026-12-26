import { DirectionalLight, Fog, HemisphereLight, Scene } from 'three'
import { config } from '../core/Config'

export const presets = {
  day: {
    sun: 0xfff6d9, sky: 0xfffaff, ground: 0xffd4ed, strength: 1,
    position: [-3.8, 10, 5.8], zenith: 0x4398ed, middle: 0x87dfff, horizon: 0xfff6d8,
    cloud: 0xfffef5, shade: 0xb4d9ff, low: 0x82bdf5,
  },
  sunset: {
    sun: 0xffba76, sky: 0xffc6d0, ground: 0xd49ce8, strength: 1.15,
    position: [6, 4, -.7], zenith: 0x866bd6, middle: 0xff999c, horizon: 0xffea9d,
    cloud: 0xffe9b5, shade: 0xe78ca3, low: 0xa579bb,
  },
  night: {
    sun: 0x99caff, sky: 0x9a9cf2, ground: 0x927ed5, strength: 0.75,
    position: [-4, 6, -3], zenith: 0x141747, middle: 0x334697, horizon: 0xab8ddb,
    cloud: 0x959de5, shade: 0x48488e, low: 0x282c69,
  },
} as const

export type LightPreset = keyof typeof presets

export class Lighting {
  readonly sun = new DirectionalLight()
  private readonly fill = new HemisphereLight()
  private readonly fog = new Fog(0xffffff, 11, 65)

  constructor(scene: Scene) {
    scene.fog = this.fog
    this.sun.castShadow = true
    const shadow = this.sun.shadow
    shadow.mapSize.setScalar(config.shadowSize)
    Object.assign(shadow.camera, { left: -37, right: 37, top: 37, bottom: -37, near: 1, far: 145 })
    // Only the static silhouettes cast shadows. Rebuild when the sun moves.
    shadow.autoUpdate = false
    shadow.camera.updateProjectionMatrix()
    shadow.normalBias = 0.035
    shadow.bias = -0.0003
    shadow.radius = 2
    scene.add(this.fill, this.sun, this.sun.target)
    this.set('day')
  }

  set(name: LightPreset) {
    const preset = presets[name]
    this.sun.position.fromArray(preset.position).setLength(70)
    this.sun.shadow.needsUpdate = true
    this.sun.color.setHex(preset.sun)
    this.sun.intensity = preset.strength
    this.fill.color.setHex(preset.sky)
    this.fill.groundColor.setHex(preset.ground)
    this.fog.color.setHex(name === 'day' ? 0xc4edff : preset.horizon)
  }

  dispose() {
    this.sun.dispose()
    this.fill.dispose()
  }
}
