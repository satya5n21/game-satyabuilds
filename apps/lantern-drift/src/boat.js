// The rowing boat: model, oar animation and a small physics model (current, oar strokes, drag,
// banks). Heading psi = 0 points down-river (-z); the forward vector is (sin psi, -cos psi).
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  SphereGeometry,
  Vector3,
} from 'three';
import { END_Z, riverFlow, riverHalfWidth, riverTangent, signedLateral, centerSlope, START_Z, riverCenter } from './river.js';

const STROKE_SECONDS = 1.55;
const THRUST = 4.8;
const DRAG = 0.5;
const SIDE_DRAG = 3.4;

function buildHullGeometry() {
  const S = 28;
  const R = 12;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= S; i++) {
    const u = (i / S) * 2 - 1; // -1 at the bow, +1 at the stern
    const a = Math.abs(u);
    const halfW = 0.62 * Math.pow(Math.max(1 - Math.pow(a, 2.6), 0), 0.6) + 0.015;
    const keel = -0.3 + 0.3 * Math.pow(a, 2.2);
    const gun = 0.3 + (u < 0 ? 0.34 : 0.2) * Math.pow(a, 3);
    for (let j = 0; j <= R; j++) {
      const th = (Math.PI * j) / R;
      positions.push(-halfW * Math.cos(th), gun - (gun - keel) * Math.sin(th), u * 2.1);
    }
  }
  for (let i = 0; i < S; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j;
      const b = a + 1;
      const c = a + (R + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildOar() {
  const oar = new Group();
  const shaft = new Mesh(new CylinderGeometry(0.025, 0.03, 2.3, 6), new MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.9 }));
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.85;
  oar.add(shaft);
  const blade = new Mesh(new BoxGeometry(0.5, 0.025, 0.2), new MeshStandardMaterial({ color: 0x7a5632, roughness: 0.9 }));
  blade.position.x = 1.95;
  oar.add(blade);
  return oar;
}

export class Boat {
  constructor() {
    this.group = new Group();
    const wood = new MeshStandardMaterial({ color: 0x3a281a, roughness: 0.85, side: DoubleSide });
    const hull = new Mesh(buildHullGeometry(), wood);
    this.group.add(hull);

    const floor = new Mesh(new BoxGeometry(0.95, 0.04, 3.0), new MeshStandardMaterial({ color: 0x2a1c12, roughness: 1 }));
    floor.position.y = -0.14;
    this.group.add(floor);
    const seat = new Mesh(new BoxGeometry(1.1, 0.05, 0.34), new MeshStandardMaterial({ color: 0x4b3523, roughness: 0.9 }));
    seat.position.set(0, 0.08, 0.35);
    this.group.add(seat);

    // Rower: a cloak, a head and a wide straw hat.
    const cloak = new Mesh(new ConeGeometry(0.28, 0.75, 8), new MeshStandardMaterial({ color: 0x1b2233, roughness: 1 }));
    cloak.position.set(0, 0.5, 0.35);
    this.group.add(cloak);
    const head = new Mesh(new SphereGeometry(0.12, 10, 8), new MeshStandardMaterial({ color: 0xb78e72, roughness: 0.9 }));
    head.position.set(0, 0.93, 0.35);
    this.group.add(head);
    const hat = new Mesh(new ConeGeometry(0.4, 0.17, 12), new MeshStandardMaterial({ color: 0x9a7a45, roughness: 1 }));
    hat.position.set(0, 1.07, 0.35);
    this.group.add(hat);

    // Bow lantern on a short pole: the boat's own light.
    const pole = new Mesh(new CylinderGeometry(0.025, 0.03, 1.15, 6), new MeshStandardMaterial({ color: 0x3b2a1e }));
    pole.position.set(0, 0.8, -1.8);
    this.group.add(pole);
    const arm = new Mesh(new BoxGeometry(0.02, 0.02, 0.3), new MeshStandardMaterial({ color: 0x3b2a1e }));
    arm.position.set(0, 1.35, -1.65);
    this.group.add(arm);
    this.lampMaterial = new MeshBasicMaterial({ color: new Color(3.4, 1.9, 0.7) });
    const lamp = new Mesh(new CylinderGeometry(0.1, 0.12, 0.26, 8), this.lampMaterial);
    lamp.position.set(0, 1.18, -1.5);
    this.group.add(lamp);
    this.light = new PointLight(0xffa24a, 14, 30, 2);
    this.light.position.set(0, 1.2, -1.5);
    this.group.add(this.light);
    this.lampLocal = new Vector3(0, 1.2, -1.5);

    this.leftOar = buildOar();
    this.leftOar.scale.x = -1;
    this.leftOar.position.set(-0.62, 0.36, 0.1);
    this.rightOar = buildOar();
    this.rightOar.position.set(0.62, 0.36, 0.1);
    this.group.add(this.leftOar, this.rightOar);

    this.reset();
  }

  reset() {
    this.z = START_Z;
    this.x = riverCenter(START_Z);
    const t = riverTangent(START_Z);
    this.psi = Math.atan2(t.x, -t.z);
    this.vx = 0;
    this.vz = 0;
    this.omega = 0;
    this.phase = 0;
    this.speed = 0;
    this.bumped = 0;
    this.lampFlicker = 0;
    this.sync(0);
  }

  get forward() {
    return { x: Math.sin(this.psi), z: -Math.cos(this.psi) };
  }

  get right() {
    return { x: Math.cos(this.psi), z: Math.sin(this.psi) };
  }

  /** input: { row, back, steer }. events: { catch(x,z), finish(x,z), bump(strength) } */
  update(dt, time, input, events) {
    const f = this.forward;
    const r = this.right;
    const flow = riverFlow(this.z);
    const tan = riverTangent(this.z);
    const cx = tan.x * flow;
    const cz = tan.z * flow;

    // Oar stroke: the drive (first half) pushes the boat, the recovery (second half) lifts the blades.
    const wasPhase = this.phase;
    if (input.row || this.phase > 0) {
      this.phase += dt / STROKE_SECONDS;
      if (this.phase >= 1) this.phase = input.row ? this.phase - 1 : 0;
    }
    if (wasPhase === 0 && this.phase > 0) events.catch(this.x + r.x * 1.9, this.z + r.z * 1.9, this.x - r.x * 1.9, this.z - r.z * 1.9);
    if (wasPhase < 0.5 && this.phase >= 0.5) events.finish(this.x + r.x * 1.9, this.z + r.z * 1.9, this.x - r.x * 1.9, this.z - r.z * 1.9);
    if (wasPhase > this.phase && this.phase > 0 && input.row) {
      events.catch(this.x + r.x * 1.9, this.z + r.z * 1.9, this.x - r.x * 1.9, this.z - r.z * 1.9);
    }
    const drive = this.phase > 0 && this.phase < 0.5 ? Math.sin((Math.PI * this.phase) / 0.5) : 0;

    // Velocity relative to the water.
    const rvx = this.vx - cx;
    const rvz = this.vz - cz;
    const along = rvx * f.x + rvz * f.z;
    const across = rvx * r.x + rvz * r.z;
    let ax = 0;
    let az = 0;
    let thrust = drive * THRUST;
    if (input.back) thrust -= 2.2;
    const drag = DRAG + (input.back ? 1.6 : 0);
    ax += f.x * (thrust - along * drag) - r.x * across * SIDE_DRAG;
    az += f.z * (thrust - along * drag) - r.z * across * SIDE_DRAG;
    this.vx += ax * dt;
    this.vz += az * dt;

    const speed = Math.hypot(rvx, rvz);
    const turnTarget = input.steer * 0.9 * (0.55 + 0.45 * Math.min(1, speed / 2));
    this.omega += (turnTarget - this.omega) * (1 - Math.exp(-dt * 3));
    this.psi += this.omega * dt;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Banks and the ends of the world.
    const half = riverHalfWidth(this.z) - 0.35;
    const lat = signedLateral(this.x, this.z);
    if (Math.abs(lat) > half) {
      const over = Math.abs(lat) - half;
      const sign = Math.sign(lat);
      const s = centerSlope(this.z);
      this.x -= sign * over * Math.sqrt(1 + s * s);
      const nx = sign / Math.sqrt(1 + s * s);
      const nz = -sign * s / Math.sqrt(1 + s * s);
      const out = this.vx * nx + this.vz * nz;
      if (out > 0) {
        this.vx -= nx * out * 1.5;
        this.vz -= nz * out * 1.5;
        if (out > 0.8 && this.bumped <= 0) {
          events.bump(Math.min(1, out / 3));
          this.bumped = 0.6;
        }
      }
    }
    if (this.z < END_Z) {
      this.z = END_Z;
      this.vz = Math.max(this.vz, 0);
    }
    this.bumped -= dt;
    this.speed = Math.hypot(this.vx, this.vz);
    this.accel = Math.hypot(ax, az);

    this.sync(time, drive);
  }

  sync(time, drive = 0) {
    const bob = Math.sin(time * 1.3) * 0.02 + Math.sin(time * 2.1 + 1) * 0.008;
    this.group.position.set(this.x, 0.1 + bob, this.z);
    this.group.rotation.set(0, -this.psi, 0, 'YXZ');
    this.group.rotation.z = -this.omega * 0.1 + Math.sin(time * 0.9) * 0.012;
    this.group.rotation.x = drive * 0.02 + Math.sin(time * 1.1 + 2) * 0.008;

    // Oars: sweep forward and back, blade in the water on the drive, lifted on the recovery.
    const p = this.phase;
    let yaw;
    let tilt;
    if (p === 0) {
      yaw = 0.15;
      tilt = 0.32;
    } else if (p < 0.5) {
      yaw = 0.6 - 1.2 * (p / 0.5);
      tilt = -0.12;
    } else {
      const q = (p - 0.5) / 0.5;
      yaw = -0.6 + 1.2 * q;
      tilt = 0.36;
    }
    this.rightOar.rotation.set(0, yaw, tilt, 'YZX');
    this.leftOar.rotation.set(0, -yaw, -tilt, 'YZX');

    this.lampFlicker = 0.9 + 0.1 * Math.sin(time * 9.1) * Math.sin(time * 5.3 + 1.3);
    this.light.intensity = 14 * this.lampFlicker;
  }

  lampWorld(target) {
    this.group.updateMatrixWorld(true);
    return target.copy(this.lampLocal).applyMatrix4(this.group.matrixWorld);
  }
}
