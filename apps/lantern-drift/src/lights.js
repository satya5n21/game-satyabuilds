// Shared uniforms for the custom water and terrain shaders: fog, moon and the glow of every lit lantern.
import { Color, Vector3, Vector4 } from 'three';

export const MAX_LIGHTS = 48;
export const FOG_COLOR = new Color(0.03, 0.05, 0.09);
export const FOG_DENSITY = 0.0105;
export const MOON_DIR = new Vector3(-0.3, 0.38, -0.87).normalize();

export const LIGHT_GLSL = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uMoonDir;
`;

export function createField() {
  return {
    uTime: { value: 0 },
    uFogColor: { value: FOG_COLOR },
    uFogDensity: { value: FOG_DENSITY },
    uMoonDir: { value: MOON_DIR },
    uLights: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
    uLightCount: { value: 0 },
  };
}
