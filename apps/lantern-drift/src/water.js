// The river surface: dark water that reflects the moon and stars, glows around lit lanterns, shows
// ripples from the oars and fades out toward the shore (using a small baked depth map).
import { Mesh, PlaneGeometry, ShaderMaterial, Vector4, NormalBlending } from 'three';
import { LIGHT_GLSL } from './lights.js';
import { SKY_GLSL } from './sky.js';
import { WORLD_W, WORLD_MIN_Z, WORLD_MAX_Z } from './river.js';

export const MAX_RIPPLES = 12;

export class Water {
  constructor(field, shoreTexture) {
    const length = WORLD_MAX_Z - WORLD_MIN_Z;
    const geometry = new PlaneGeometry(WORLD_W, length, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, (WORLD_MAX_Z + WORLD_MIN_Z) / 2);

    this.ripples = Array.from({ length: MAX_RIPPLES }, () => new Vector4(0, 0, -100, 0));
    this.nextRipple = 0;

    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: {
        ...field,
        uShore: { value: shoreTexture },
        uShoreBox: { value: new Vector4(-WORLD_W / 2, WORLD_MIN_Z, WORLD_W, length) },
        uRipples: { value: this.ripples },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        ${LIGHT_GLSL}
        ${SKY_GLSL}
        uniform sampler2D uShore;
        uniform vec4 uShoreBox;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec3 vWorld;

        vec2 wave(vec2 p, vec2 dir, float k, float w, float amp) {
          return dir * (k * amp * cos(dot(p, dir) * k + uTime * w));
        }

        void main() {
          vec2 p = vWorld.xz;
          vec2 suv = (p - uShoreBox.xy) / uShoreBox.zw;
          float depth = -(texture2D(uShore, suv).r * 12.0 - 6.0);
          float cover = smoothstep(0.0, 0.45, depth);

          // Surface slope from a handful of drifting waves plus oar ripples.
          vec2 g = vec2(0.0);
          g += wave(p, vec2(0.0, -1.0), 0.9, 1.4, 0.025);
          g += wave(p, vec2(0.6, -0.8), 1.7, 2.1, 0.015);
          g += wave(p, vec2(-0.707, -0.707), 2.9, 2.8, 0.010);
          g += wave(p, vec2(0.9, 0.436), 4.3, 3.3, 0.006);
          g += wave(p, vec2(-0.2, -0.98), 7.0, 4.1, 0.003);
          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 rp = uRipples[i];
            if (rp.w <= 0.0) continue;
            vec2 dv = p - rp.xy;
            float r = length(dv);
            float age = uTime - rp.z;
            if (age < 0.0 || age > 8.0) continue;
            float wd = r - age * 2.0;
            float env = exp(-age * 0.55) * rp.w * exp(-wd * wd * 0.5);
            g += dv / (r + 0.001) * cos(wd * 4.0) * 4.0 * env * 0.02;
          }
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));

          vec3 V = normalize(cameraPosition - vWorld);
          float ndv = max(dot(n, V), 0.0);
          float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, n);
          R.y = abs(R.y);
          vec3 sky = skyColor(normalize(R), uTime, uMoonDir);

          vec3 shallow = vec3(0.012, 0.040, 0.045);
          vec3 deep = vec3(0.003, 0.011, 0.024);
          vec3 body = mix(shallow, deep, smoothstep(0.0, 2.4, depth));

          vec3 warm = vec3(1.0, 0.62, 0.26);
          vec3 glow = vec3(0.0);
          vec2 camXZ = cameraPosition.xz;
          for (int i = 0; i < MAX_LIGHTS; i++) {
            if (i >= uLightCount) break;
            vec4 L = uLights[i];
            vec2 dl = p - L.xz;
            float d2 = dot(dl, dl);
            body += warm * L.w * 0.045 / (1.0 + d2 * 0.12);

            // Reflected streak: sits just below the lantern and stretches toward the viewer.
            vec2 toCam = camXZ - L.xz;
            float D = length(toCam);
            vec2 tc = toCam / max(D, 0.001);
            float along = dot(dl, tc);
            float across = dl.x * tc.y - dl.y * tc.x;
            float a = along / (0.2 * D + 0.5);
            float shim = across + g.x * 6.0 + sin(along * 7.0 - uTime * 2.2) * 0.06 * (0.4 + a);
            float width = 0.10 + 0.13 * a;
            float streak = exp(-(shim * shim) / (width * width)) * smoothstep(-0.15, 0.25, a) * exp(-max(a - 0.35, 0.0) * 2.0);
            glow += warm * L.w * streak * (0.3 + 1.0 * fres);
          }

          vec3 col = mix(body, sky, fres) + glow;

          // Foam and a bright seam where the water meets the bank.
          float foamNoise = 0.5 + 0.5 * sin(p.x * 3.1 + uTime * 0.9) * sin(p.y * 2.7 - uTime * 0.7);
          float foam = smoothstep(0.55, 0.0, depth) * (0.25 + 0.75 * foamNoise) * 0.05;
          col += vec3(0.45, 0.55, 0.7) * foam;

          float dist = length(cameraPosition - vWorld);
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, fog);
          gl_FragColor = vec4(col, cover);
        }
      `,
    });

    this.mesh = new Mesh(geometry, this.material);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }

  addRipple(x, z, time, strength = 1) {
    this.ripples[this.nextRipple].set(x, z, time, strength);
    this.nextRipple = (this.nextRipple + 1) % MAX_RIPPLES;
  }
}
