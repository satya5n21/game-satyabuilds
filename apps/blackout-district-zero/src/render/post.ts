import { AdditiveBlending, type Camera, ClampToEdgeWrapping, Color, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, type Scene, ShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three';

const QUAD_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

export interface PostState { hurt: number; suppress: number; health: number; dead: number; time: number; /** Brightness of the frame before tone mapping. */ exposure: number }

/** HDR frame, soft bloom, then one pass for tone mapping, grading and combat effects. */
export class Post {
  private frame: WebGLRenderTarget;
  private chain: WebGLRenderTarget[] = [];
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: ShaderMaterial; private up: ShaderMaterial; private final: ShaderMaterial;
  private renderer: WebGLRenderer;
  bloom = true;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.frame = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
    const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'], blending: typeof NoBlending | typeof AdditiveBlending = NoBlending): ShaderMaterial => new ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending });
    this.down = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; uniform float first;
      void main() {
        vec3 c = vec3(0.0);
        for (int y = -1; y <= 1; y += 2) for (int x = -1; x <= 1; x += 2) c += min(texture2D(tex, vUv + vec2(x, y) * px).rgb, vec3(24.0));
        c *= 0.25;
        if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.85, 2.4, l); }
        gl_FragColor = vec4(c, 1.0);
      }`, { tex: { value: null }, px: { value: new Vector2() }, first: { value: 0 } });
    this.up = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
      void main() {
        vec3 c = texture2D(tex, vUv).rgb * 4.0;
        c += (texture2D(tex, vUv + vec2(px.x, 0.0)).rgb + texture2D(tex, vUv - vec2(px.x, 0.0)).rgb + texture2D(tex, vUv + vec2(0.0, px.y)).rgb + texture2D(tex, vUv - vec2(0.0, px.y)).rgb) * 2.0;
        c += texture2D(tex, vUv + px).rgb + texture2D(tex, vUv - px).rgb + texture2D(tex, vUv + vec2(px.x, -px.y)).rgb + texture2D(tex, vUv + vec2(-px.x, px.y)).rgb;
        gl_FragColor = vec4(c / 16.0, 1.0);
      }`, { tex: { value: null }, px: { value: new Vector2() } }, AdditiveBlending);
    this.final = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tex, bloomTex; uniform vec2 px; uniform float bloom, hurt, suppress, health, dead, time, exposure;
      vec3 agx(vec3 v) {
        v = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * v;
        v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
        vec3 a = v * v, b = a * a;
        v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + 0.4298 * a + 0.1191 * v - 0.00232;
        // A firmer, warmer grade than neutral AgX.
        float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
        v = pow(max(v, 0.0), vec3(1.3, 1.33, 1.35)) * 1.12; l = dot(v, vec3(0.2126, 0.7152, 0.0722)); v = l + (v - l) * 1.16;
        v = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * v;
        return clamp(v, 0.0, 1.0);
      }
      void main() {
        vec2 c = vUv - 0.5; float r2 = dot(c, c);
        // Suppression and pain pull the edges apart slightly.
        float split = (suppress * 0.006 + hurt * 0.009) * r2 * 4.0;
        vec3 col = texture2D(tex, vUv).rgb;
        if (split > 0.0002) {
          col.r = texture2D(tex, vUv + c * split).r; col.b = texture2D(tex, vUv - c * split).b;
          vec3 soft = vec3(0.0); float w = suppress * 3.0 * smoothstep(0.03, 0.3, r2);
          for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; soft += texture2D(tex, vUv + vec2(cos(a), sin(a)) * px * w * 2.0).rgb; }
          col = mix(col, soft / 6.0, clamp(suppress * smoothstep(0.03, 0.3, r2) * 1.4, 0.0, 0.85));
        }
        col += texture2D(bloomTex, vUv).rgb * bloom;
        col = agx(col * exposure);
        float grey = dot(col, vec3(0.3, 0.59, 0.11)), low = 1.0 - smoothstep(0.0, 0.45, health);
        col = mix(col, vec3(grey), clamp(low * 0.6 + dead * 0.8 + suppress * 0.18, 0.0, 1.0));
        col *= 1.0 - r2 * (0.62 + suppress * 1.5 + low * 0.7);
        col = mix(col, vec3(0.32, 0.01, 0.01), clamp(hurt * smoothstep(0.08, 0.5, r2) * 0.85, 0.0, 0.8));
        col *= 1.0 - dead * 0.35;
        float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(col + g * 0.022, 1.0);
      }`, { tex: { value: null }, bloomTex: { value: null }, px: { value: new Vector2() }, bloom: { value: 0.5 }, hurt: { value: 0 }, suppress: { value: 0 }, health: { value: 1 }, dead: { value: 0 }, time: { value: 0 }, exposure: { value: 2.0 } });
  }

  resize(w: number, h: number, samples: number): void {
    this.frame.dispose(); this.chain.forEach((t) => t.dispose());
    this.frame = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples, minFilter: LinearFilter, magFilter: LinearFilter });
    this.chain = [];
    for (let i = 0, a = w, b = h; i < LEVELS; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.chain.push(new WebGLRenderTarget(a, b, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false })); }
  }

  private draw(mat: ShaderMaterial, to: WebGLRenderTarget | null): void { this.quad.material = mat; this.renderer.setRenderTarget(to); this.renderer.render(this.quad as unknown as Scene, this.cam); }

  /** Draws the world, then the weapon over it with a fresh depth buffer, then the effects. */
  render(world: Scene, camera: Camera, hands: Scene | null, handCamera: Camera, s: PostState): void {
    const r = this.renderer;
    r.autoClear = false;
    r.setRenderTarget(this.frame);
    r.setClearColor(new Color(0, 0, 0)); r.clear();
    r.render(world, camera);
    if (hands) { r.clearDepth(); r.shadowMap.autoUpdate = false; r.render(hands, handCamera); r.shadowMap.autoUpdate = true; }
    if (this.bloom) {
      let src = this.frame.texture, sw = this.frame.width, sh = this.frame.height;
      this.chain.forEach((t, i) => { const u = this.down.uniforms; u.tex.value = src; u.px.value.set(0.5 / sw, 0.5 / sh); u.first.value = i === 0 ? 1 : 0; this.draw(this.down, t); src = t.texture; sw = t.width; sh = t.height; });
      for (let i = LEVELS - 1; i > 0; i--) { const u = this.up.uniforms, a = this.chain[i]; u.tex.value = a.texture; u.px.value.set(1 / a.width, 1 / a.height); this.draw(this.up, this.chain[i - 1]); }
    }
    const u = this.final.uniforms;
    u.tex.value = this.frame.texture; u.bloomTex.value = this.chain[0].texture; u.bloom.value = this.bloom ? 0.16 : 0; u.px.value.set(1 / this.frame.width, 1 / this.frame.height);
    u.hurt.value = s.hurt; u.suppress.value = s.suppress; u.health.value = s.health; u.dead.value = s.dead; u.time.value = s.time; u.exposure.value = s.exposure;
    this.draw(this.final, null);
  }
}
