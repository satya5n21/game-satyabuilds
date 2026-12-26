// Keyboard + mouse. Axes are smoothed by the flight model, not here. Mouse look uses pointer lock when the
// browser grants it and falls back to click-and-drag.
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.pressed = new Set();     // keys that went down this frame
    this.lookX = 0;
    this.lookY = 0;
    this.lastLook = -10;
    this.locked = false;
    this.dragging = false;
    this.enabled = true;
    this.invertPitch = false;
    this.invertY = false;
    this.sensitivity = 1;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === dom; });
    dom.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.dragging = true;
      if (!this.locked && dom.requestPointerLock) {
        try { const p = dom.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag fallback */ }
      }
    });
    addEventListener('pointerup', () => { this.dragging = false; });
    addEventListener('pointermove', (e) => {
      if (!this.enabled || (!this.locked && !this.dragging)) return;
      this.lookX += e.movementX * 0.0022 * this.sensitivity;
      this.lookY += e.movementY * 0.0022 * this.sensitivity * (this.invertY ? -1 : 1);
      this.lastLook = performance.now() / 1000;
    });
  }

  down(...codes) { return this.enabled && codes.some((c) => this.keys.has(c)); }
  hit(code) { return this.enabled && this.pressed.has(code); }

  /** +1 = nose down (W), -1 = nose up (S). */
  get pitch() {
    const v = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0);
    return this.invertPitch ? -v : v;
  }
  /** +1 = bank right. */
  get roll() { return (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0); }
  get boost() { return this.down('ShiftLeft', 'ShiftRight'); }
  get brake() { return this.down('Space'); }

  consumeLook() {
    const x = this.lookX, y = this.lookY;
    this.lookX = 0;
    this.lookY = 0;
    return [x, y];
  }

  endFrame() { this.pressed.clear(); }

  releaseLock() { if (this.locked) document.exitPointerLock(); }
}
