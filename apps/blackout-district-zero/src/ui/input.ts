import type { Player, PlayerInput } from '../sim/player.ts';
import type { Action, Settings } from './settings.ts';

/** Keyboard and mouse, turned into one input record per frame. */
export class Input {
  /** Only listens to the game's keys while this is true. */
  active = false;
  private down = new Set<string>(); private pressed = new Set<string>();
  private dx = 0; private dy = 0; private wheel = 0; private wheelT = 0;
  private crouch = false; private walk = false; private aim = false; private lean = 0;
  private s: Settings;

  constructor(settings: Settings, canvas: HTMLElement) {
    this.s = settings;
    const press = (code: string): void => { if (!this.down.has(code)) this.pressed.add(code); this.down.add(code); };
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      // Keep Tab, Space and the browser's own shortcuts from interfering while playing.
      if (e.code !== 'Escape' && !/^F\d+$/.test(e.code)) e.preventDefault();
      if (!e.repeat) press(e.code);
    });
    addEventListener('keyup', (e) => { this.down.delete(e.code); });
    canvas.addEventListener('mousedown', (e) => { if (this.active) { e.preventDefault(); press(`Mouse${e.button}`); } });
    addEventListener('mouseup', (e) => { this.down.delete(`Mouse${e.button}`); });
    // Side buttons would otherwise leave the page.
    addEventListener('mouseup', (e) => { if (this.active && e.button > 2) e.preventDefault(); });
    addEventListener('contextmenu', (e) => { if (this.active || e.target === canvas) e.preventDefault(); });
    document.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      // Some browsers report one huge jump when the pointer is captured.
      if (Math.abs(e.movementX) > 700 || Math.abs(e.movementY) > 700) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    canvas.addEventListener('wheel', (e) => { if (this.active) { e.preventDefault(); this.wheel += Math.sign(e.deltaY); } }, { passive: false });
    addEventListener('blur', () => this.release());
  }

  release(): void { this.down.clear(); this.pressed.clear(); this.dx = this.dy = this.wheel = 0; this.aim = false; this.lean = 0; }
  /** Forgets stances kept by toggles, for a fresh start. */
  reset(): void { this.release(); this.crouch = this.walk = false; }

  held(a: Action): boolean { return this.down.has(this.s.keys[a]); }
  hit(a: Action): boolean { return this.pressed.has(this.s.keys[a]); }

  /** Mouse travel since the last call, in radians. */
  look(zoom: number, ads: number): { x: number; y: number } {
    const k = 0.0021 * this.s.sensitivity * (1 + (this.s.adsSensitivity / zoom - 1) * ads), x = this.dx * k, y = this.dy * k * (this.s.invertY ? 1 : -1);
    this.dx = this.dy = 0;
    return { x, y };
  }

  frame(p: Player, dt: number): PlayerInput {
    const S = this.s, n = (a: Action, b: Action): number => (this.held(a) ? 1 : 0) - (this.held(b) ? 1 : 0), sprint = this.held('sprint');
    if (S.crouchToggle) { if (this.hit('crouch')) this.crouch = !this.crouch; } else this.crouch = this.held('crouch');
    if (S.crouchToggle && this.crouch && (this.hit('sprint') || (this.hit('jump') && !p.vault))) { this.crouch = false; this.pressed.delete(S.keys.jump); }
    if (this.hit('walk')) this.walk = !this.walk;
    if (this.hit('sprint')) this.walk = false;
    if (S.aimToggle) { if (this.hit('aim')) this.aim = !this.aim; if (sprint || p.hands.state === 'reload') this.aim = false; } else this.aim = this.held('aim');
    if (S.leanToggle) { for (const [a, v] of [['leanLeft', -1], ['leanRight', 1]] as const) if (this.hit(a)) this.lean = this.lean === v ? 0 : v; if (sprint) this.lean = 0; } else this.lean = n('leanRight', 'leanLeft');
    let slot = this.hit('slot1') ? 0 : this.hit('slot2') ? 1 : this.hit('slot3') ? 2 : -1;
    this.wheelT -= dt;
    if (slot < 0 && this.wheel !== 0 && this.wheelT <= 0) {
      const step = this.wheel > 0 ? 1 : 2;
      for (let i = 1; i <= 2 && slot < 0; i++) { const c = (p.hands.active + step * i) % 3; if (p.hands.slots[c]) slot = c; }
      this.wheelT = 0.18;
    }
    this.wheel = 0;
    const out: PlayerInput = {
      forward: n('forward', 'back'), right: n('right', 'left'), sprint, walk: this.walk, crouch: this.crouch, jump: this.hit('jump'), lean: this.lean, interact: this.hit('interact'), torch: this.hit('torch'),
      fire: this.held('fire'), firePressed: this.hit('fire'), ads: this.aim, reload: this.hit('reload'), mode: this.hit('mode'), inspect: this.hit('inspect'), check: this.hit('check'), slot, bandage: this.hit('bandage'), medkit: this.hit('medkit'), food: this.hit('food'),
    };
    return out;
  }
  /** Call once per frame after everything has looked at the pressed keys. */
  endFrame(): void { this.pressed.clear(); }
}
