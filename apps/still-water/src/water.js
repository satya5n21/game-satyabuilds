// The water surface: one big plane at y = WATER (only over wet cells), with a planar reflection,
// small waves, ripples from the player and drips, and depth-based colour.
import {
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Plane,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { env, CAUSTIC_GLSL } from './materials.js';
import { WATER } from './config.js';

const MAX_RIPPLES = 16;

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute float aDepth;
attribute float aCalm;
uniform mat4 uTexMatrix;
varying vec3 vW;
varying float vDepth;
varying float vCalm;
varying vec4 vRefl;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vDepth = aDepth;
  vCalm = aCalm;
  vRefl = uTexMatrix * vec4(position, 1.0);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform float uWater;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uReflTint;
uniform vec3 uLampColor;
uniform vec3 uSkyColor;
uniform vec3 uGlow;
uniform vec3 uCausticColor;
uniform float uNight;
uniform float uUseRefl;
uniform sampler2D uReflTex;
uniform sampler2D uWorldMap;
uniform vec2 uMapSize;
uniform vec4 uRipples[${MAX_RIPPLES}];
varying vec3 vW;
varying float vDepth;
varying float vCalm;
varying vec4 vRefl;
${CAUSTIC_GLSL}

float waves(vec2 p, float calm) {
  float t = uTime;
  float h = 0.0;
  h += sin(dot(p, vec2(0.8, 0.6)) * 3.1 + t * 1.3) * 0.012;
  h += sin(dot(p, vec2(-0.5, 0.86)) * 4.7 + t * 1.7) * 0.008;
  h += sin(dot(p, vec2(0.95, -0.31)) * 7.3 + t * 2.3) * 0.0045;
  h += sin(dot(p, vec2(-0.2, -0.98)) * 11.0 + t * 2.9) * 0.0025;
  h += sin(dot(p, vec2(0.6, -0.8)) * 17.0 + t * 3.7) * 0.0012;
  h *= mix(1.0, 0.22, calm);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = t - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 7.0) continue;
    float d = distance(p, r.xy);
    float front = age * 0.85;
    float env = exp(-abs(d - front) * 2.2) * exp(-age * 0.6) * r.w;
    h += sin((d - front) * 17.0) * 0.022 * env / (1.0 + d * 1.2);
  }
  return h;
}

void main() {
  vec2 p = vW.xz;
  float e = 0.025;
  float h0 = waves(p, vCalm);
  float hx = waves(p + vec2(e, 0.0), vCalm);
  float hz = waves(p + vec2(0.0, e), vCalm);
  vec3 N = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));
  vec3 V = normalize(cameraPosition - vW);
  vec4 wm = texture2D(uWorldMap, p / uMapSize);
  float lit = 0.35 + wm.g * 0.95 + wm.a * 0.9;
  float depthMix = smoothstep(0.0, 2.2, vDepth);
  vec3 body = mix(uShallow, uDeep, depthMix) * lit;
  vec3 col;
  float alpha;

  if (gl_FrontFacing) {
    float NdV = max(dot(N, V), 0.0);
    float fres = 0.03 + 0.97 * pow(1.0 - NdV, 5.0);
    vec3 refl;
    if (uUseRefl > 0.5) {
      vec4 rc = vRefl;
      rc.xy += N.xz * 0.05 * rc.w;
      refl = texture2DProj(uReflTex, rc).rgb;
    } else {
      // No reflection pass: a warm ceiling colour plus tight sparkles where waves tilt toward the eye.
      refl = uReflTint * (0.35 + wm.g * 0.6) + uSkyColor * wm.a * 0.6;
      vec3 R = reflect(-V, N);
      float sparkle = pow(max(R.y, 0.0), 1.0) * smoothstep(0.985, 1.0, dot(N, normalize(vec3(V.x, 0.0, V.z) * -0.15 + vec3(0.0, 1.0, 0.0))));
      refl += (uLampColor + uSkyColor) * sparkle * wm.g * 0.6;
    }
    col = mix(body, refl, fres);
    col += uGlow * uNight * (0.3 + 0.7 * depthMix);
    alpha = mix(clamp(0.16 + vDepth * 0.3, 0.16, 0.85), 1.0, fres);
    alpha *= smoothstep(0.0, 0.05, vDepth);
  } else {
    // Seen from below: a bright window straight up, silvery total reflection at shallow angles.
    float cosA = abs(V.y);
    float window = smoothstep(0.55, 0.75, cosA + (N.x + N.z) * 0.4);
    vec3 above = uReflTint * (0.9 + wm.g) + uSkyColor * wm.a;
    vec3 tir = uDeep * 0.55 + uShallow * 0.15;
    col = mix(tir, above, window);
    col += uCausticColor * swCaustic(p * 0.7, uTime) * 0.25 * window;
    col += uGlow * uNight;
    alpha = 0.92;
  }

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class Water {
  constructor(geometry, quality) {
    this.rt = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    this.textureMatrix = new Matrix4();
    this.ripples = Array.from({ length: MAX_RIPPLES }, () => new Vector4(0, 0, -100, 0));
    this.rippleIndex = 0;

    const uniforms = UniformsUtils.clone(UniformsLib.fog);
    Object.assign(uniforms, {
      uTime: env.uTime,
      uWater: env.uWater,
      uShallow: env.uShallow,
      uDeep: env.uDeep,
      uReflTint: env.uReflTint,
      uLampColor: env.uLampColor,
      uSkyColor: env.uSkyColor,
      uGlow: env.uGlow,
      uCausticColor: env.uCausticColor,
      uNight: env.uNight,
      uWorldMap: env.uWorldMap,
      uMapSize: env.uMapSize,
      uUseRefl: { value: 1 },
      uReflTex: { value: this.rt.texture },
      uTexMatrix: { value: this.textureMatrix },
      uRipples: { value: this.ripples },
    });

    this.material = new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.renderOrder = 1;

    this.virtualCamera = new PerspectiveCamera();
    this.plane = new Plane();
    this.clipPlane = new Vector4();
    this.q = new Vector4();
    this.v = {
      reflectorWorldPosition: new Vector3(0, WATER, 0),
      cameraWorldPosition: new Vector3(),
      rotationMatrix: new Matrix4(),
      lookAtPosition: new Vector3(0, 0, -1),
      normal: new Vector3(0, 1, 0),
      view: new Vector3(),
      target: new Vector3(),
    };
    this.setQuality(quality);
  }

  setQuality(quality) {
    this.quality = quality;
    this.material.uniforms.uUseRefl.value = quality === 'low' ? 0 : 1;
    this.scale = quality === 'high' ? 1 : 0.5;
  }

  setSize(width, height) {
    this.rt.setSize(Math.max(1, Math.floor(width * this.scale)), Math.max(1, Math.floor(height * this.scale)));
  }

  addRipple(x, z, strength, time) {
    const r = this.ripples[this.rippleIndex];
    r.set(x, z, time, strength);
    this.rippleIndex = (this.rippleIndex + 1) % MAX_RIPPLES;
  }

  // Renders the mirrored scene into this.rt (adapted from three's Reflector).
  renderReflection(renderer, scene, camera) {
    if (this.quality === 'low') return;
    const v = this.v;
    v.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    if (v.cameraWorldPosition.y < WATER) return;
    v.rotationMatrix.extractRotation(camera.matrixWorld);
    v.view.subVectors(v.reflectorWorldPosition, v.cameraWorldPosition);
    v.view.reflect(v.normal).negate();
    v.view.add(v.reflectorWorldPosition);
    v.lookAtPosition.set(0, 0, -1).applyMatrix4(v.rotationMatrix).add(v.cameraWorldPosition);
    v.target.subVectors(v.reflectorWorldPosition, v.lookAtPosition);
    v.target.reflect(v.normal).negate();
    v.target.add(v.reflectorWorldPosition);

    const vc = this.virtualCamera;
    vc.position.copy(v.view);
    vc.up.set(0, 1, 0).applyMatrix4(v.rotationMatrix).reflect(v.normal);
    vc.lookAt(v.target);
    vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(vc.projectionMatrix);
    this.textureMatrix.multiply(vc.matrixWorldInverse);
    this.textureMatrix.multiply(this.mesh.matrixWorld);

    // Oblique near plane so nothing below the water ends up in the reflection.
    this.plane.setFromNormalAndCoplanarPoint(v.normal, v.reflectorWorldPosition);
    this.plane.applyMatrix4(vc.matrixWorldInverse);
    const cp = this.clipPlane.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const pm = vc.projectionMatrix.elements;
    const q = this.q;
    q.x = (Math.sign(cp.x) + pm[8]) / pm[0];
    q.y = (Math.sign(cp.y) + pm[9]) / pm[5];
    q.z = -1.0;
    q.w = (1.0 + pm[10]) / pm[14];
    cp.multiplyScalar(2.0 / cp.dot(q));
    pm[2] = cp.x;
    pm[6] = cp.y;
    pm[10] = cp.z + 1.0 - 0.003;
    pm[14] = cp.w;

    this.mesh.visible = false;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevTarget);
    this.mesh.visible = true;
  }
}
