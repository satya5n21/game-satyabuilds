export const skyVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1., 1.);
}
`

export const skyFragment = /* glsl */ `
varying vec2 vUv;
uniform sampler2D clouds;
uniform vec3 zenith, middle, horizon, cloud, shade, low;
uniform vec2 offset;
uniform float aspect;
uniform float time;
uniform float night;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453);
}

void main() {
  vec2 p = vUv;
  p.x = (p.x - .5) * clamp(aspect * .5625,.48,1.) + .5;
  vec2 uv = vec2(.939, 1.62) * (p - 1.) + vec2(.97, .98) + offset;
  uv.x += .008 * sin(time * .09);
  float y = uv.y;
  vec3 sky = mix(zenith, middle, smoothstep(.53,1.,1.52-y));
  sky = mix(sky, horizon, smoothstep(.43,.67,1.-y));
  sky = mix(low, sky, smoothstep(.0,.41,y));
  vec2 fromLight = vec2((p.x - .21) * 1.78, p.y - 1.11);
  float ray = fromLight.x / max(.1,-fromLight.y);
  float beams = smoothstep(.88,1.,sin(ray*13. + .45)) * .04
               + smoothstep(.4,1.,sin(ray*8.)) * .05;
  sky += cloud * (beams + .28) * exp(-3. * length(fromLight));

  vec4 mask = texture2D(clouds, uv);
  vec3 paint = mix(shade, cloud, smoothstep(.34,1.,mask.r));
  paint = mix(low, paint, smoothstep(-.23,.28, mask.r));
  sky = mix(sky, paint, mask.a);
  sky = mix(mix(low, shade, .66), sky, smoothstep(-.08,.32,y));

  // Sparsely scattered points and hand-shaped four-point glints.
  vec2 grid = vec2(vUv.x * aspect, vUv.y) * 8. + offset;
  vec2 cell = floor(grid);
  float id = hash(cell);
  vec2 point = abs(fract(grid) - .2 - .6 * vec2(hash(cell + 3.), hash(cell + 8.)));
  float sparkle = pow(sqrt(point.x) + sqrt(point.y), 2.);
  float size = .064 + .078 * hash(cell + 5.);
  float twinkle = .74 + .26 * sin(time * 1.8 + 40. * id);
  float star = (1.-smoothstep(size-.016, size, sparkle)) * step(.91,id);
  star += (1.-smoothstep(.007,.019,length(point))) * step(.59 - night * .43,id);
  sky = mix(sky, vec3(1.,.99,.89), star * twinkle);
  gl_FragColor = vec4(sky, 1.);
  #include <colorspace_fragment>
}
`
