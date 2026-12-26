// Only what the skill allows: a 4x MSAA HDR scene pass, bloom on real light sources (threshold high so only
// the sun core, the beacon, fragments and lamps bloom), then ACES tone mapping and sRGB output.
//
// The bloom's bright-pass drops any NaN or infinite pixel and clamps extreme ones before the blur. Without
// that, one bad pixel from any shader (a pow() of a negative, or stacked additive glows overflowing half
// float) is smeared over every pixel by the blur and the whole frame goes black.
import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const SAFE_HIGH_PASS = /* glsl */ `
#include <common>
uniform sampler2D tDiffuse;
uniform vec3 defaultColor;
uniform float defaultOpacity;
uniform float luminosityThreshold;
uniform float smoothWidth;
varying vec2 vUv;
bool finite(float x) { return x >= 0.0 && x <= 60000.0; }   // false for NaN, infinities and negatives
void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  vec3 c = texel.rgb;
  c = (finite(c.r) && finite(c.g) && finite(c.b)) ? min(c, vec3(64.0)) : vec3(0.0);
  texel = vec4(c, 1.0);
  float v = luminance(c);
  vec4 outputColor = vec4(defaultColor.rgb, defaultOpacity);
  float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v);
  gl_FragColor = mix(outputColor, texel, alpha);
}
`;

export class Post {
  constructor(renderer, scene, camera, { bloom = true } = {}) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new Vector2(size.x, size.y), 0.42, 0.6, 0.92);
    this.bloom.materialHighPassFilter.fragmentShader = SAFE_HIGH_PASS;
    this.bloom.materialHighPassFilter.needsUpdate = true;
    this.bloom.enabled = bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
  }

  render(dt) {
    this.composer.render(dt);
  }
}
