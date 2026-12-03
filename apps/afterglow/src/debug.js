// Development helpers, only with ?debug: a free camera (drag to look, WASD/QE to move, Shift fast) and a
// panel with the time of day, the storm, the time scale and the fixed check cameras.
import { Euler, Vector3 } from 'three';

export class FreeCamera {
  constructor(camera, dom) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0;
    this.keys = new Set();
    this.dragging = false;
    this.enabled = true;
    dom.addEventListener('pointerdown', (e) => { this.dragging = true; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointerup', (e) => { this.dragging = false; dom.releasePointerCapture(e.pointerId); });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw -= e.movementX * 0.0035;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.0035));
    });
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    this._e = new Euler(0, 0, 0, 'YXZ');
    this._v = new Vector3();
  }

  setPose(position, target) {
    this.camera.position.fromArray(position);
    this.camera.lookAt(...target);
    this.syncFrom(this.camera);
  }

  syncFrom(camera) {
    this._e.setFromQuaternion(camera.quaternion, 'YXZ');
    this.yaw = this._e.y;
    this.pitch = this._e.x;
  }

  update(dt) {
    this._e.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._e);
    const k = this.keys;
    const v = this._v.set((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0), (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0));
    if (v.lengthSq() === 0) return;
    const speed = k.has('ShiftLeft') ? 600 : 90;
    v.normalize().multiplyScalar(speed * dt).applyQuaternion(this.camera.quaternion);
    this.camera.position.add(v);
  }
}

export class DebugPanel {
  constructor(atmo, world, renderer, shots, goShot, onFly = null) {
    this.atmo = atmo;
    this.renderer = renderer;
    const el = document.createElement('div');
    el.id = 'debug';
    el.innerHTML = `
      <label>time <input type="range" min="0" max="1" step="0.005" data-k="t"><span></span></label>
      <label>storm <input type="range" min="0" max="1" step="0.01" data-k="storm"><span></span></label>
      <label>speed <input type="range" min="0" max="4" step="0.05" data-k="speed"><span></span></label>
      <div class="row">${Object.keys(shots).map((n) => `<button data-shot="${n}">${n}</button>`).join('')}</div>
      <div class="row"><button data-fly>fly</button><button data-flash>flash</button><button data-aurora>aurora</button></div>
      <pre></pre>`;
    document.body.appendChild(el);
    const inputs = el.querySelectorAll('input');
    const read = { t: () => atmo.t, storm: () => atmo.storm, speed: () => world.timeScale };
    const write = { t: (v) => { atmo.t = v; }, storm: (v) => { atmo.storm = v; }, speed: (v) => { world.timeScale = v; } };
    inputs.forEach((input) => {
      const k = input.dataset.k;
      input.value = read[k]();
      input.nextElementSibling.textContent = Number(input.value).toFixed(2);
      input.addEventListener('input', () => { write[k](Number(input.value)); input.nextElementSibling.textContent = Number(input.value).toFixed(2); });
    });
    el.querySelectorAll('[data-shot]').forEach((b) => b.addEventListener('click', () => goShot(b.dataset.shot)));
    el.querySelector('[data-fly]').addEventListener('click', () => onFly?.());
    el.querySelector('[data-flash]').addEventListener('click', () => { atmo.flash = 1; });
    el.querySelector('[data-aurora]').addEventListener('click', () => { atmo.aurora = atmo.aurora > 0 ? 0 : 1; });
    this.pre = el.querySelector('pre');
    this.acc = 0;
    this.frames = 0;
  }

  update(dt, camera, flight = null) {
    this.atmo.flash = Math.max(0, this.atmo.flash - dt * 2.5);
    this.acc += dt;
    this.frames++;
    if (this.acc < 0.5) return;
    const info = this.renderer.info.render;
    const p = camera.position;
    this.pre.textContent = `fps ${(this.frames / this.acc).toFixed(0)}  calls ${info.calls}  tris ${(info.triangles / 1000).toFixed(0)}k
pos ${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)}
inCloud ${this.atmo.inCloud.toFixed(2)}  exp ${this.atmo.p.exposure.toFixed(2)}${flight ? `
spd ${flight.speed.toFixed(1)}  vario ${flight.vario.toFixed(1)}  bank ${(flight.bank * 57.3).toFixed(0)}  pitch ${(flight.pitch * 57.3).toFixed(0)}
alt ${flight.position.y.toFixed(0)}  charge ${flight.charge.toFixed(2)}  stall ${flight.stall.toFixed(2)}` : ''}`;
    this.acc = 0;
    this.frames = 0;
  }
}
