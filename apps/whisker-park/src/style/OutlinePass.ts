import { BackSide, Color, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector2 } from 'three'
import { config } from '../core/Config'

// Back faces expand in clip space so line weight stays in CSS pixels while zooming.
export class OutlinePass {
  private readonly viewport = new Vector2(1, 1)
  private readonly hulls: Mesh[] = []

  resize(width: number, height: number) {
    this.viewport.set(width, height)
  }

  set enabled(enabled: boolean) {
    for (const hull of this.hulls) hull.visible = enabled
  }

  attach(mesh: Mesh, ink: number, width: number = config.outlineWidth) {
    const material = new ShaderMaterial({
      side: BackSide,
      fog: true,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        viewportSize: { value: this.viewport },
        inkColor: { value: new Color(ink) },
        width: { value: width },
      },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        uniform vec2 viewportSize;
        uniform float width;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
          vec4 clip = projectionMatrix * mvPosition;
          vec3 n = normalize(normalMatrix * normal);
          vec2 dir = n.xy - mvPosition.xy / mvPosition.z * n.z;
          clip.xy += dir / max(length(dir), .001) * width * 2. / viewportSize * clip.w;
          gl_Position = clip;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform vec3 inkColor;
        void main() {
          gl_FragColor = vec4(inkColor, 1.);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    })
    const hull = new Mesh(mesh.geometry, material)
    mesh.add(hull)
    this.hulls.push(hull)
  }
}
