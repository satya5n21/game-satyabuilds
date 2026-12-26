export const toonVertex = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
#include <fog_pars_vertex>
varying vec3 vNormal;
varying vec3 vEye;
varying vec2 vUV;
#if defined(PAINTED) || defined(GRASS)
  varying vec3 vBase, vShade;
  uniform float windTime;
#endif
#ifdef PAINTED
  attribute vec3 paint, shadowPaint;
  attribute float bend;
#endif
#ifdef GRASS
  attribute vec4 blade;
  attribute vec2 direction;
#endif

void main() {
  vec3 p = position;
  vec3 n = normal;
  #ifdef PAINTED
    vBase = paint;
    vShade = shadowPaint;
    float gust = sin(windTime * 1.8 + p.x * .88 + p.z * .52);
    p.xz += bend * vec2(gust + .32 * sin(p.z * 4. + windTime * 3.), gust * .32);
  #endif
  #ifdef GRASS
    float h = position.y;
    float d = distance(cameraPosition.xz, blade.xy);
    float height = blade.z * (1. - smoothstep(19., 30., d));
    float wave = sin(dot(blade.xy,vec2(1.17,.64)) + windTime * 2.2)
               + .42 * sin(blade.y * 3.7 + windTime * 3.6);
    vec2 lean = vec2(.29 + wave * .34, .13 * wave) + vec2(direction.y,-direction.x)*.44;
    p.xz = blade.xy + height * (position.x * direction + h * h * lean);
    p.y = h * height - .012;
    n = vec3(direction.x * .13, 1., direction.y * .13);
    vec3 tip = mix(vec3(.24,.66,.106), vec3(.7,.92,.14), blade.w);
    vBase = mix(vec3(.081,.315,.065), tip, h);
    vShade = vBase * vec3(.36,.69,.95) + vec3(.005,.02,.055);
  #endif
  vec3 transformedNormal = normalMatrix * n;
  vec4 worldPosition = modelMatrix * vec4(p, 1.);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
  vNormal = transformedNormal;
  vEye = -mvPosition.xyz;
  vUV = uv;
  gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
  #include <fog_vertex>
}
`

export const toonFragment = /* glsl */ `
#include <common>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#include <fog_pars_fragment>
varying vec3 vNormal;
varying vec3 vEye;
varying vec2 vUV;
uniform vec3 baseColor;
uniform vec3 shadeColor;
uniform float gloss;
uniform float rim;
#if defined(PAINTED) || defined(GRASS)
  varying vec3 vBase, vShade;
#endif
#ifdef PRINT
  uniform sampler2D printMap;
#endif

float band(float edge, float x) {
  float width = max(fwidth(x) * .7, .003);
  return smoothstep(edge - width, edge + width, x);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vEye);
  vec3 base = baseColor;
  vec3 shade = shadeColor;
  #if defined(PAINTED) || defined(GRASS)
    base = vBase;
    shade = vShade;
  #endif
  #ifdef PRINT
    vec4 ink = texture2D(printMap, vUV);
    base = mix(base, ink.rgb, ink.a);
    shade = mix(shade, ink.rgb * vec3(.87,.64,.72), ink.a);
    #ifdef GROUND
      shade = ink.rgb * vec3(.45,.61,.91) + vec3(.005,.035,.072);
    #endif
  #endif
  vec3 fill = vec3(1.);
  #if NUM_HEMI_LIGHTS > 0
    HemisphereLight hemi = hemisphereLights[0];
    fill = mix(hemi.groundColor, hemi.skyColor, .5 + .5 * dot(N, hemi.direction));
  #endif
  vec3 L = vec3(0.,1.,0.);
  vec3 sun = vec3(1.);
  #if NUM_DIR_LIGHTS > 0
    L = directionalLights[0].direction;
    sun = directionalLights[0].color;
  #endif

  float light = dot(N, L);
  float visibility = getShadowMask();
  float lit = band(-.08, light) * visibility;
  float bright = band(.5, light) * visibility;
  vec3 bounce = shade * fill * (.91 + .12 * max(0., -N.y));
  vec3 middle = mix(shade * fill, base * sun, .57);
  vec3 color = mix(bounce, middle, lit);
  color = mix(color, base * (.24 * fill + .79 * sun), bright);
  color *= 1. + .065 * light;

  float edge = 1. - max(dot(N, V), 0.);
  float fresnel = smoothstep(.52, .94, edge) * smoothstep(-1., -.35, N.y);
  color += rim * fresnel * mix(fill * .26, sun * .48, lit);
  vec3 H = normalize(L + V);
  float shine = dot(N, H);
  color += gloss * sun * visibility * (.13 * pow(max(0., shine), 28.) + .82 * band(.991, shine));
  gl_FragColor = vec4(color, 1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`
