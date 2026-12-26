import { Color, ShaderMaterial, UniformsLib, UniformsUtils, type Texture } from 'three'
import { toonFragment, toonVertex } from './shaders/toon'

interface ToonOptions {
  base: number
  shade: number
  gloss?: number
  rim?: number
  print?: Texture
  painted?: boolean
  grass?: boolean
  ground?: boolean
}

export class ToonMaterial extends ShaderMaterial {
  readonly rimStrength: number

  constructor({ base, shade, gloss = 0, rim = 0.65, print, painted, grass, ground }: ToonOptions) {
    super({
      lights: true,
      fog: true,
      defines: {
        ...(print && { PRINT: 1 }),
        ...(painted && { PAINTED: 1 }),
        ...(grass && { GRASS: 1 }),
        ...(ground && { GROUND: 1 }),
      },
      uniforms: {
        ...UniformsUtils.merge([UniformsLib.lights, UniformsLib.fog]),
        baseColor: { value: new Color(base) },
        shadeColor: { value: new Color(shade) },
        rim: { value: rim },
        gloss: { value: gloss },
        printMap: { value: print ?? null },
        windTime: { value: 0 },
      },
      vertexShader: toonVertex,
      fragmentShader: toonFragment,
    })
    this.rimStrength = rim
  }
}
