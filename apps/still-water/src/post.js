// Bloom, tone mapping, then a final pass for underwater wobble, vignette, grain and fades.
import { Color, Vector2 } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uUnder: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: new Color(1, 0.98, 0.95) },
    uRes: { value: new Vector2(1, 1) },
    uGrain: { value: 0.035 },
    uVignette: { value: 0.55 },
    uUnderTint: { value: new Color(0.55, 0.9, 0.95) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uUnder;
    uniform float uFade;
    uniform vec3 uFadeColor;
    uniform vec2 uRes;
    uniform float uGrain;
    uniform float uVignette;
    uniform vec3 uUnderTint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      uv += uUnder * 0.0045 * vec2(sin(uv.y * 24.0 + uTime * 2.1), cos(uv.x * 21.0 + uTime * 1.7));
      vec2 dc = uv - 0.5;
      vec2 ca = dc * (0.0025 + uUnder * 0.004);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - ca).b;
      col = mix(col, col * uUnderTint + vec3(0.0, 0.03, 0.05), uUnder);
      float vig = smoothstep(0.9, 0.25, length(dc * vec2(1.0, 0.85)));
      col *= mix(1.0, vig, uVignette + uUnder * 0.3);
      col += (hash(uv * uRes + fract(uTime * 7.13) * 91.0) - 0.5) * uGrain;
      col = mix(col, uFadeColor, uFade);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.32, 0.55, 1.1);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
  }

  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.u.uRes.value.set(w * pr, h * pr);
  }

  render(dt) {
    this.composer.render(dt);
  }
}
