// A forgiving glider flight model. Not a full aerodynamic sim: the flight path follows the nose, speed comes
// from energy (dive to gain it, climb to spend it, drag bleeds it), and the air around the glider (thermals,
// streams, downdrafts) moves it. Hands off, it trims itself to a steady glide of about 1:18 at 30 m/s.
// It cannot spin: below stall speed the nose just drops and the controls go soft until speed comes back.
import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/rng.js';

const G = 9.81;
const V_TRIM = 30;
// Drag per unit mass: a V^2 (parasitic) + b / V^2 (induced). Minimum at ~28 m/s, where D/g = 1/18.
const A_DRAG = 3.47e-4;
const B_DRAG = 213;
const MAX_BANK = 0.9;   // ~52 degrees
const CLIMB = 0.55;     // stick back: up to ~31 degrees above trim
const DIVE = 0.68;      // stick forward: up to ~39 degrees below trim
const MOTOR = 4.2;      // m/s^2 at full power

export class Flight {
  constructor() {
    this.position = new Vector3();
    this.velocity = new Vector3();
    this.wind = new Vector3();
    this.quaternion = new Quaternion();
    this.forward = new Vector3(0, 0, -1);
    this.yaw = 0;
    this.pitch = 0;          // flight path angle, radians (+ = nose up)
    this.bank = 0;           // radians (+ = right wing down)
    this.speed = V_TRIM;     // airspeed along the nose
    this.charge = 1;         // motor battery 0..1
    this.boost = 0;          // smoothed motor output 0..1
    this.brake = 0;
    this.stall = 0;
    this.vario = 0;          // smoothed climb rate, m/s
    this.gLoad = 1;
    this.inPitch = 0;
    this.inRoll = 0;
    this.upgrades = { handling: 1, efficiency: 1, thermal: 1 };
    this.lift = 0;           // a helping updraft after a respawn, m/s, fading
    this.frozen = false;
    this._e = new Euler(0, 0, 0, 'YXZ');
  }

  reset(position, yaw, speed = V_TRIM, pitch = -0.04) {
    this.position.copy(position);
    this.yaw = yaw;
    this.pitch = pitch;
    this.bank = 0;
    this.speed = speed;
    this.stall = 0;
    this.vario = 0;
    this.velocity.set(0, 0, 0);
    this.updateOrientation();
  }

  drag(v, load = 1) {
    const s = Math.max(v, 6);
    return (A_DRAG * s * s + (B_DRAG * load) / (s * s)) / this.upgrades.efficiency;
  }

  trimPitch(v) {
    // The glide angle at trim speed, nudged so a slow glider lowers its nose and a fast one raises it.
    return -Math.asin(clamp(this.drag(V_TRIM) / G, 0, 1)) + clamp((v - V_TRIM) * 0.009, -0.2, 0.18);
  }

  updateOrientation() {
    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this._e.set(this.pitch, this.yaw, -this.bank, 'YXZ');
    this.quaternion.setFromEuler(this._e);
  }

  /** input: { pitch: +1 dive, roll: +1 right, boost: bool, brake: bool }, air: AirField */
  update(dt, input, air, time) {
    if (this.frozen) return;
    dt = Math.min(dt, 0.05);
    const k = 1 - Math.exp(-dt * 7);
    this.inPitch += (input.pitch - this.inPitch) * k;
    this.inRoll += (input.roll - this.inRoll) * k;
    this.boost += ((input.boost && this.charge > 0.01 ? 1 : 0) - this.boost) * (1 - Math.exp(-dt * 4));
    this.brake += ((input.brake ? 1 : 0) - this.brake) * (1 - Math.exp(-dt * 6));

    const v = this.speed;
    const vStall = 13.5;
    const ctrl = clamp((v - 8) / 14, 0.25, 1) * this.upgrades.handling;

    // Roll: the stick asks for a bank angle; let go and the wings level themselves.
    const bankTarget = this.inRoll * MAX_BANK;
    const rollRate = Math.abs(bankTarget) > Math.abs(this.bank) ? 1.9 : 1.5;
    this.bank += (bankTarget - this.bank) * (1 - Math.exp(-dt * rollRate * ctrl));

    // Pitch: the stick asks for a climb or dive angle relative to the glide trim; let go and it returns to
    // trim. In a bank part of the pull goes into the turn instead.
    const pull = -this.inPitch; // +1 = nose up
    const cosB = Math.cos(this.bank);
    let pitchTarget = this.trimPitch(v) + (pull > 0 ? pull * CLIMB * cosB : pull * DIVE);
    // Stall: below stall speed the nose drops whatever the stick says, and the glider mushes down.
    this.stall = smoothstep(vStall + 3, vStall - 1.5, v);
    pitchTarget += (-0.42 - pitchTarget) * this.stall;
    const pitchRate = (Math.abs(this.inPitch) > 0.05 ? 1.5 : 0.8) * ctrl + this.stall * 1.5;
    this.pitch += (pitchTarget - this.pitch) * (1 - Math.exp(-dt * pitchRate));
    this.pitch = clamp(this.pitch, -1.0, 0.8);

    // Coordinated turn from the bank, tightened by pulling.
    const turn = (G * Math.tan(this.bank)) / Math.max(v, 10) + Math.max(pull, 0) * Math.sin(this.bank) * 0.3 * ctrl;
    this.yaw -= turn * dt;
    this.gLoad = 1 / Math.max(0.3, cosB) + Math.max(pull, 0) * ctrl * 0.5;

    // Energy: gravity along the path, drag, motor, air brake, and a push from streams flown with.
    const wind = air ? air.sample(this.position, time, this.wind) : this.wind.set(0, 0, 0);
    const info = air ? air.info : null;
    // A turn costs energy: induced drag grows with the load.
    let acc = -G * Math.sin(this.pitch) - this.drag(v, 0.35 + 0.65 * this.gLoad * this.gLoad);
    acc += this.boost * MOTOR;
    acc -= this.brake * 4.5 * smoothstep(10, 20, v);
    if (info && info.stream > 0) {
      this.updateOrientation();
      acc += Math.max(0, this.forward.dot(info.streamDir)) * info.stream * 3.0;
    }
    this.speed = clamp(v + acc * dt, 5, 88);

    if (this.boost > 0.05) this.charge = Math.max(0, this.charge - this.boost * dt * 0.06);
    if (info) {
      const regain = info.thermal * 0.05 + info.stream * 0.04;
      this.charge = Math.min(1, this.charge + regain * dt);
    }

    this.updateOrientation();
    // Thermals lift harder with the thermal vanes upgrade.
    if (info && wind.y > 0) wind.y *= this.upgrades.thermal;
    this.velocity.copy(this.forward).multiplyScalar(this.speed).add(wind);
    this.velocity.y -= this.stall * 5 + this.brake * 1.5;
    this.velocity.y += this.lift;
    this.lift *= Math.exp(-dt / 2.5);
    this.position.addScaledVector(this.velocity, dt);
    this.vario += (this.velocity.y - this.vario) * (1 - Math.exp(-dt * 1.5));
  }
}
