// Camera modes, cycled with C:
//   chase      low behind the glider with a little lag; FOV widens with speed; the horizon leans a touch
//              with the bank; the mouse looks around and eases back to centre
//   cinematic  slow drifting shots (side track, low front, wide, high over the shoulder), cut every
//              8-11 s with eased moves; the HUD hides and letterbox bars come in
//   close      tight over the shoulder, for speed
import { MathUtils, Quaternion, Vector3 } from 'three';
import { clamp } from './core/rng.js';

const MODES = ['chase', 'cinematic', 'close'];

export class FlightCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.pos = new Vector3();
    this.target = new Vector3();
    this.baseFov = camera.fov;
    this.shake = 0;
    this.shakeEnabled = true;
    this.roll = 0;
    this.shotTimer = 0;
    this.shot = 0;
    this.shotFrom = new Vector3();
    this.shotOffset = new Vector3();
    this.blend = 1;
    this.first = true;
    this._v = new Vector3();
    this._q = new Quaternion();
    this._up = new Vector3(0, 1, 0);
    this._side = new Vector3();
    this._flatFwd = new Vector3();
    this.time = 0;
  }

  cycle() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.shotTimer = 0;
    return this.mode;
  }

  snap() { this.first = true; }

  update(dt, flight, input, onFoot = null) {
    this.time += dt;
    const cam = this.camera;
    const fwd = flight.forward;
    const p = flight.position;
    this._flatFwd.set(fwd.x, 0, fwd.z).normalize();
    this._side.crossVectors(this._flatFwd, this._up).normalize();

    // Mouse look offsets, easing back after a moment without input.
    const [lx, ly] = input.consumeLook();
    this.lookYaw = clamp(this.lookYaw - lx, -Math.PI, Math.PI);
    this.lookPitch = clamp(this.lookPitch - ly, -0.9, 0.7);
    if (performance.now() / 1000 - input.lastLook > 1.6) {
      const e = 1 - Math.exp(-dt * 1.8);
      this.lookYaw -= this.lookYaw * e;
      this.lookPitch -= this.lookPitch * e;
    }

    let desiredPos, desiredTarget, fov, lag;
    if (this.mode === 'cinematic') {
      ({ desiredPos, desiredTarget, fov } = this.cinematic(dt, flight));
      lag = 2.5;
    } else {
      const close = this.mode === 'close';
      const dist = close ? 5.2 : 10.5 + clamp((flight.speed - 30) * 0.06, -1, 2.5);
      const height = close ? 1.25 : 2.6;
      // Look direction: the glider's heading (pitch softened), turned by the mouse.
      const pitch = flight.pitch * 0.55 + this.lookPitch;
      const yaw = Math.atan2(-this._flatFwd.x, -this._flatFwd.z) + this.lookYaw;
      const dir = this._v.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      desiredPos = p.clone().addScaledVector(dir, -dist).add(new Vector3(0, height, 0));
      desiredTarget = p.clone().addScaledVector(dir, 24).add(new Vector3(0, close ? 0.8 : 1.2, 0));
      fov = this.baseFov + clamp((flight.speed - 30) * 0.28, -4, 14);
      lag = close ? 14 : 7;
    }

    if (this.first) {
      this.pos.copy(desiredPos);
      this.target.copy(desiredTarget);
      this.first = false;
    } else {
      const e = 1 - Math.exp(-dt * lag);
      this.pos.lerp(desiredPos, e);
      this.target.lerp(desiredTarget, 1 - Math.exp(-dt * lag * 1.6));
    }

    cam.position.copy(this.pos);
    // Shake from turbulence, lightning and bumps.
    if (this.shakeEnabled && this.shake > 0.001) {
      const s = this.shake;
      cam.position.x += (Math.sin(this.time * 37.1) + Math.sin(this.time * 23.3)) * 0.12 * s;
      cam.position.y += (Math.sin(this.time * 41.7) + Math.sin(this.time * 19.9)) * 0.12 * s;
    }
    this.shake = Math.max(0, this.shake - dt * 1.5);

    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    if (this.mode !== 'cinematic') {
      this.roll += (-flight.bank * 0.28 - this.roll) * (1 - Math.exp(-dt * 3));
      cam.rotateZ(this.roll);
    }
    const f = MathUtils.lerp(cam.fov, fov, 1 - Math.exp(-dt * 2.5));
    if (Math.abs(f - cam.fov) > 0.01) {
      cam.fov = f;
      cam.updateProjectionMatrix();
    }
    void onFoot;
  }

  cinematic(dt, flight) {
    const p = flight.position;
    this.shotTimer -= dt;
    if (this.shotTimer <= 0) {
      this.shot = (this.shot + 1 + Math.floor(Math.random() * 3)) % 4;
      this.shotTimer = 8 + Math.random() * 3;
      // Each shot is an offset in the glider's flat frame (side, up, forward) that drifts slowly.
      const offsets = [
        [26, 4, -6],     // side tracking
        [6, -2.5, 34],   // low in front, looking back at the glider against the sky
        [90, 40, -120],  // wide, the glider small over the sea
        [-7, 6, -14],    // high over the shoulder
      ];
      const o = offsets[this.shot];
      this.shotOffset.set(o[0] * (Math.random() < 0.5 ? -1 : 1), o[1], o[2]);
      this.blend = 0;
      this.first = true; // a clean cut, not a long swoop between shots
    }
    this.blend = Math.min(1, this.blend + dt * 0.5);
    const drift = (11 - this.shotTimer) * 0.6;
    const o = this.shotOffset;
    const pos = p.clone()
      .addScaledVector(this._side, o.x + Math.sign(o.x) * drift * 0.3)
      .add(new Vector3(0, o.y + drift * 0.1, 0))
      .addScaledVector(this._flatFwd, -o.z + drift);
    const target = p.clone().addScaledVector(flight.forward, this.shot === 1 ? -4 : 6);
    return { desiredPos: pos, desiredTarget: target, fov: this.shot === 2 ? 38 : 50 };
  }
}
