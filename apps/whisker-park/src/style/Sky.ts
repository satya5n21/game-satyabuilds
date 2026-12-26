import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three'
import { paintClouds } from './Clouds'
import { presets, type LightPreset } from './Lighting'
import { skyFragment, skyVertex } from './shaders/sky'

const channels = ['zenith', 'middle', 'horizon', 'cloud', 'shade', 'low'] as const

export class Sky {
  private readonly clouds = paintClouds()
  private readonly material = new ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      clouds: { value: this.clouds },
      offset: { value: new Vector2() },
      aspect: { value: 1 },
      time: { value: 0 },
      night: { value: 0 },
    },
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
  })
  readonly mesh = new Mesh(new PlaneGeometry(2, 2), this.material)

  constructor() {
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -100
    this.set('day')
  }

  set(name: LightPreset) {
    for (const key of channels) {
      this.material.uniforms[key] = { value: new Color(presets[name][key]) }
    }
    this.material.uniforms.night.value = name === 'night' ? 1 : 0
  }

  update(time: number, aspect: number, yaw: number, pitch: number) {
    const uniforms = this.material.uniforms
    uniforms.time.value = time
    uniforms.aspect.value = aspect
    uniforms.offset.value.set(Math.sin(yaw) * .021, Math.sin(pitch) * .029)
  }

  dispose() {
    this.clouds.dispose()
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
