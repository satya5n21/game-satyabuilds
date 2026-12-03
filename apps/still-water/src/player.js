// First-person movement through the grid: walk, wade, swim, dive, float on your back, sit.
import { Vector3 } from 'three';
import { WATER, EYE_HEIGHT } from './config.js';

const R = 0.28; // body radius
const STEP_MAX = 0.6; // tallest step you can walk up
const SWIM_IN = 1.3; // water deeper than this and you swim
const SWIM_OUT = 1.15; // shallower than this and you stand again
const FLOAT_MIN = 0.45; // minimum depth to float on your back

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Gentle divergence-free swirl used for floating and drifting pool floats.
export function current(x, z, t) {
  const e = 0.5;
  const psi = (a, b) =>
    Math.sin(a * 0.11 + t * 0.03) * Math.cos(b * 0.13 - t * 0.02) * 2.0 + Math.sin((a + b) * 0.07 + t * 0.025) * 1.5;
  const dpdz = (psi(x, z + e) - psi(x, z - e)) / (2 * e);
  const dpdx = (psi(x + e, z) - psi(x - e, z)) / (2 * e);
  return { x: dpdz, z: -dpdx };
}

export class Player {
  constructor(grid, colliders) {
    this.grid = grid;
    this.colliders = colliders;
    this.x = 0;
    this.z = 0;
    this.foot = 0;
    this.velY = 0;
    this.vx = 0;
    this.vz = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.mode = 'walk';
    this.grounded = true;
    this.eye = EYE_HEIGHT;
    this.swimEye = 0;
    this.swimVel = 0;
    this.bobPhase = 0;
    this.bob = 0;
    this.headBob = true;
    this.seat = null;
    this.pull = 0;
    this.lastActivity = 0;
    this.floatAutoPitch = false;
    this.timers = { ripple: 0, stroke: 0, bubbles: 0, idleRipple: 0 };
    this.on = {};
    this.camPos = new Vector3();
  }

  emit(name, ...args) {
    if (this.on[name]) this.on[name](...args);
  }

  // ---- placement -----------------------------------------------------------

  spawnFloating(x, z, yaw, time) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.pitch = 1.2;
    this.mode = 'float';
    this.eye = WATER + 0.13;
    this.vx = this.vz = 0;
    this.floatAutoPitch = false;
    this.lastActivity = time;
  }

  get depthHere() {
    return WATER - this.grid.floorAt(this.x, this.z);
  }

  // ---- input ---------------------------------------------------------------

  look(dx, dy, sensitivity, invertY, time) {
    const k = 0.0022 * sensitivity;
    this.yaw -= dx * k;
    this.pitch -= dy * k * (invertY ? -1 : 1);
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      this.lastActivity = time;
      this.floatAutoPitch = false;
    }
    this.clampLook();
  }

  clampLook() {
    if (this.mode === 'float') this.pitch = clamp(this.pitch, -0.35, 1.5);
    else this.pitch = clamp(this.pitch, -1.48, 1.48);
    if (this.mode === 'sit' && this.seat) {
      const base = this.seat.rot + Math.PI;
      let d = this.yaw - base;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw = base + clamp(d, -1.9, 1.9);
    }
  }

  // ---- collision -----------------------------------------------------------

  blockedAt(x, z, support, minDepth) {
    const g = this.grid;
    let res = 0;
    for (let cz = Math.floor(z - R); cz <= Math.floor(z + R); cz++) {
      for (let cx = Math.floor(x - R); cx <= Math.floor(x + R); cx++) {
        if (g.isSolid(cx, cz)) return 2;
        const f = g.floor[g.i(cx, cz)];
        if (f > support + STEP_MAX) res = 1;
        if (minDepth !== null && WATER - f < minDepth) res = 1;
      }
    }
    for (const c of this.colliders) {
      if (support < c.top - 0.05 && x + R > c.minX && x - R < c.maxX && z + R > c.minZ && z - R < c.maxZ) return 2;
    }
    return res;
  }

  move(dx, dz, support, minDepth = null) {
    const here = this.blockedAt(this.x, this.z, support, minDepth);
    const blocked = (x, z) => {
      const b = this.blockedAt(x, z, support, minDepth);
      return b === 2 || (b === 1 && here === 0);
    };
    if (dx !== 0) {
      if (!blocked(this.x + dx, this.z)) this.x += dx;
      else this.vx *= 0.2;
    }
    if (dz !== 0) {
      if (!blocked(this.x, this.z + dz)) this.z += dz;
      else this.vz *= 0.2;
    }
  }

  // ---- mode changes --------------------------------------------------------

  toggleFloat(time) {
    if (this.mode === 'float') {
      this.exitFloat();
      return true;
    }
    const canFloat = (this.mode === 'walk' && this.grounded) || (this.mode === 'swim' && this.swimEye >= WATER - 0.3);
    if (canFloat && this.depthHere >= FLOAT_MIN) {
      this.mode = 'float';
      this.floatAutoPitch = true;
      this.lastActivity = time;
      this.emit('mode', 'float');
      this.emit('splash', 0.35, this.x, this.z);
      return true;
    }
    return false;
  }

  exitFloat() {
    const depth = this.depthHere;
    if (depth > SWIM_IN) {
      this.mode = 'swim';
      this.swimEye = this.eye;
      this.swimVel = 0;
    } else {
      this.mode = 'walk';
      this.foot = WATER - depth;
      this.grounded = true;
    }
    this.roll = 0;
    this.emit('mode', this.mode);
    this.emit('splash', 0.4, this.x, this.z);
  }

  sit(seat, time) {
    this.mode = 'sit';
    this.seat = seat;
    this.yaw = seat.rot + Math.PI;
    this.pitch = -0.08;
    this.pull = 0;
    this.lastActivity = time;
    this.vx = this.vz = 0;
    this.emit('mode', 'sit');
  }

  standUp() {
    const s = this.seat;
    const fx = Math.sin(s.rot);
    const fz = Math.cos(s.rot);
    const options = [
      [s.x + fz * 0.85, s.z - fx * 0.85],
      [s.x - fz * 0.85, s.z + fx * 0.85],
      [s.x + fx * 1.4, s.z + fz * 1.4],
      [s.x - fx * 1.4, s.z - fz * 1.4],
    ];
    let spot = options[0];
    for (const o of options) {
      if (this.blockedAt(o[0], o[1], s.y, null) === 0) {
        spot = o;
        break;
      }
    }
    this.x = spot[0];
    this.z = spot[1];
    const ground = this.grid.floorAt(this.x, this.z);
    this.foot = Number.isFinite(ground) ? ground : s.y;
    this.grounded = true;
    this.mode = 'walk';
    this.seat = null;
    this.pull = 0;
    this.emit('mode', 'walk');
  }

  // ---- per frame -----------------------------------------------------------

  update(dt, input, time) {
    let wx = 0;
    let wz = 0;
    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iz = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    if (ix || iz) {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      wx = fx * iz + rx * ix;
      wz = fz * iz + rz * ix;
      const len = Math.hypot(wx, wz);
      wx /= len;
      wz /= len;
      this.lastActivity = time;
    }
    const moving = ix !== 0 || iz !== 0;
    let targetEye = this.eye;
    this.bob *= Math.pow(0.02, dt);

    if (this.mode === 'sit') {
      if (moving || input.jumpPressed) {
        this.standUp();
      } else {
        const idle = time - this.lastActivity > 10;
        this.pull += ((idle ? 1 : 0) - this.pull) * Math.min(1, dt * (idle ? 0.06 : 1.5));
        const s = this.seat;
        const fx = Math.sin(s.rot);
        const fz = Math.cos(s.rot);
        this.camPos.set(s.eye.x - fx * 0.9 * this.pull, s.eye.y + 0.55 * this.pull, s.eye.z - fz * 0.9 * this.pull);
        this.eye = this.camPos.y;
        this.roll *= 0.9;
        return;
      }
    }

    if (this.mode === 'walk') targetEye = this.updateWalk(dt, input, time, wx, wz, moving);
    else if (this.mode === 'swim') targetEye = this.updateSwim(dt, input, time, wx, wz, moving);
    else if (this.mode === 'float') targetEye = this.updateFloat(dt, input, time, wx, wz, moving);

    const rate = this.mode === 'swim' ? 16 : 11;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * rate);
    this.camPos.set(this.x, this.eye + this.bob, this.z);
  }

  updateWalk(dt, input, time, wx, wz, moving) {
    const g = this.grid;
    let ground = g.floorAt(this.x, this.z);
    const wadeDepth = clamp(WATER - this.foot, 0, 2);
    const wade = clamp((wadeDepth - 0.05) / 1.1, 0, 1);
    const speed = (input.run ? 4.3 : 2.7) * (1 - 0.55 * wade);
    const accel = this.grounded ? (wade > 0 ? 6 : 10) : 1.5;
    this.vx += (wx * speed - this.vx) * Math.min(1, accel * dt);
    this.vz += (wz * speed - this.vz) * Math.min(1, accel * dt);
    this.move(this.vx * dt, this.vz * dt, this.foot);
    ground = g.floorAt(this.x, this.z);
    const depth = WATER - ground;

    if (this.grounded) {
      if (ground >= this.foot) this.foot += (ground - this.foot) * Math.min(1, dt * 14);
      else if (this.foot - ground < 0.07) this.foot = ground;
      else {
        this.grounded = false;
        this.velY = 0;
      }
      if (input.jumpPressed && this.grounded) {
        this.velY = depth > 0.6 ? 2.3 : 3.3;
        this.grounded = false;
        this.emit('jump', wadeDepth);
      }
    }
    if (!this.grounded) {
      const inWater = this.foot < WATER;
      this.velY -= (inWater ? 4.0 : 9.8) * dt;
      if (inWater) this.velY *= Math.pow(0.2, dt);
      const prev = this.foot;
      this.foot += this.velY * dt;
      if (prev >= WATER && this.foot < WATER && this.velY < -1.2) {
        this.emit('splash', Math.min(2, -this.velY / 2.5), this.x, this.z);
      }
      if (this.foot <= ground) {
        const impact = -this.velY;
        this.foot = ground;
        this.velY = 0;
        this.grounded = true;
        if (impact > 1.5) this.emit('land', impact, clamp(WATER - ground, 0, 2));
      }
    }

    if (depth > SWIM_IN && this.foot < WATER - 0.9) {
      this.mode = 'swim';
      this.swimEye = this.foot + EYE_HEIGHT;
      this.swimVel = Math.min(0, this.velY) * 0.8;
      this.velY = 0;
      this.emit('mode', 'swim');
      return this.swimEye;
    }

    // Footsteps (and head bob) at a relaxed cadence: the step grows longer as you go faster, so a
    // normal walk is ~2.7 steps a second instead of a rapid tapping.
    const horiz = Math.hypot(this.vx, this.vz);
    if (this.grounded && horiz > 0.3) {
      const prev = this.bobPhase;
      const stride = 0.55 + 0.17 * horiz;
      this.bobPhase += ((horiz * dt) / stride) * Math.PI;
      if (Math.floor(prev / Math.PI) !== Math.floor(this.bobPhase / Math.PI)) {
        const d = clamp(WATER - this.foot, 0, 2);
        this.emit('step', d <= 0.02 ? 'tile' : d < 0.4 ? 'splash' : 'wade', horiz / 2.7, d);
        if (d > 0.02) this.emit('ripple', this.x, this.z, clamp(0.35 + d, 0.35, 1.2));
      }
    }
    const bobAmt = this.headBob && this.grounded ? 0.032 * clamp(horiz / 2.7, 0, 1.4) : 0;
    const bob = Math.abs(Math.sin(this.bobPhase)) * bobAmt - bobAmt * 0.5;

    // Standing still in water makes the odd small ripple.
    if (!moving && WATER - this.foot > 0.05) {
      this.timers.idleRipple -= dt;
      if (this.timers.idleRipple <= 0) {
        this.timers.idleRipple = 2.5 + Math.random() * 2;
        this.emit('ripple', this.x, this.z, 0.18);
      }
    }
    return this.foot + EYE_HEIGHT + bob;
  }

  updateSwim(dt, input, time, wx, wz, moving) {
    const g = this.grid;
    const speed = input.run ? 2.4 : 1.6;
    this.vx += (wx * speed - this.vx) * Math.min(1, 2.5 * dt);
    this.vz += (wz * speed - this.vz) * Math.min(1, 2.5 * dt);
    const atSurface = this.swimEye > WATER - 0.3;
    const support = atSurface ? WATER - 0.25 : this.swimEye - 1.6;
    this.move(this.vx * dt, this.vz * dt, support);
    const ground = g.floorAt(this.x, this.z);
    const depth = WATER - ground;

    const surfaceEye = WATER + 0.17 + Math.sin(time * 1.6) * 0.025;
    let force;
    if (input.dive) force = -2.3;
    else if (this.swimEye < WATER - 0.25) force = input.up ? 2.2 : 1.0;
    else force = (surfaceEye - this.swimEye) * 3.0 + (input.up ? 1.5 : 0);
    this.swimVel += force * dt;
    this.swimVel *= Math.pow(0.25, dt);
    this.swimEye += this.swimVel * dt;
    const minEye = ground + 0.35;
    if (this.swimEye < minEye) {
      this.swimEye = minEye;
      this.swimVel = Math.max(0, this.swimVel);
    }
    const maxEye = surfaceEye + (input.up ? 0.18 : 0.08);
    if (this.swimEye > maxEye) {
      this.swimEye = maxEye;
      this.swimVel = Math.min(0, this.swimVel);
    }

    if (depth < SWIM_OUT) {
      this.mode = 'walk';
      this.foot = Math.max(ground, this.swimEye - EYE_HEIGHT);
      this.grounded = this.foot <= ground + 0.01;
      this.velY = 0;
      this.emit('mode', 'walk');
      return this.foot + EYE_HEIGHT;
    }

    const horiz = Math.hypot(this.vx, this.vz);
    this.timers.stroke -= dt;
    this.timers.ripple -= dt;
    if (moving && horiz > 0.4 && this.timers.stroke <= 0) {
      this.timers.stroke = input.run ? 0.8 : 1.1;
      this.emit('stroke', this.swimEye < WATER - 0.2);
    }
    if (atSurface && (moving || Math.random() < dt * 0.4) && this.timers.ripple <= 0) {
      this.timers.ripple = moving ? 0.45 : 2.0;
      this.emit('ripple', this.x, this.z, moving ? 0.6 : 0.25);
    }
    if (this.swimEye < WATER - 0.3) {
      this.timers.bubbles -= dt;
      if (this.timers.bubbles <= 0) {
        this.timers.bubbles = 1.2 + Math.random() * 2.5;
        this.emit('bubbles');
      }
    }
    this.roll = Math.sin(time * 1.2) * 0.012;
    return this.swimEye;
  }

  updateFloat(dt, input, time, wx, wz, moving) {
    if (input.jumpPressed || this.depthHere < FLOAT_MIN - 0.05) {
      this.exitFloat();
      return this.mode === 'swim' ? this.swimEye : this.foot + EYE_HEIGHT;
    }
    const c = current(this.x, this.z, time);
    const tx = c.x * 0.5 + wx * 0.55;
    const tz = c.z * 0.5 + wz * 0.55;
    this.vx += (tx - this.vx) * Math.min(1, dt * 0.8);
    this.vz += (tz - this.vz) * Math.min(1, dt * 0.8);
    this.move(this.vx * dt, this.vz * dt, WATER - 0.6, FLOAT_MIN);

    if (this.floatAutoPitch) this.pitch += (1.15 - this.pitch) * Math.min(1, dt * 0.7);
    this.roll = Math.sin(time * 0.45) * 0.045;
    this.timers.ripple -= dt;
    if (this.timers.ripple <= 0) {
      this.timers.ripple = moving ? 1.0 : 3.5;
      this.emit('ripple', this.x, this.z, moving ? 0.4 : 0.2);
      if (moving) this.emit('stroke', false);
    }
    return WATER + 0.13 + Math.sin(time * 0.9) * 0.02;
  }
}

export { FLOAT_MIN };
