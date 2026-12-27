// The pilot on foot: a small figure in a leather flight jacket, cap and goggles, with a scarf that lifts
// in the wind. WASD walks relative to the camera, Shift jogs, the mouse turns the camera around them.
// They stay on the island they landed on (never walk off an edge) and bump around anything solid.
// Legs swing with a stride that matches the speed, so the feet do not skate across the ground.
import { BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { clamp } from '../core/rng.js';

const WALK = 2.3;
const JOG = 5.0;
const RADIUS = 0.35;
const LEG = 0.84;

/** Pushes the point p (radius r) out of circles and boxes. Returns true if anything was hit. */
export function pushOut(p, r, solids) {
  let hit = false;
  for (const s of solids) {
    if (s.y != null && Math.abs(s.y - p.y) > (s.h ?? 22)) continue;
    const dx = p.x - s.x, dz = p.z - s.z;
    if (s.r != null) {
      const d = Math.hypot(dx, dz), min = s.r + r;
      if (d < min) {
        const k = (min - d) / (d || 1e-3);
        p.x += dx * k;
        p.z += dz * k;
        hit = true;
      }
    } else {
      // Box: X axis (ux, uz), Z axis (-uz, ux).
      const lx = dx * s.ux + dz * s.uz, lz = -dx * s.uz + dz * s.ux;
      const ox = s.hw + r - Math.abs(lx), oz = s.hd + r - Math.abs(lz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) {
          const m = (lx < 0 ? -1 : 1) * ox;
          p.x += s.ux * m;
          p.z += s.uz * m;
        } else {
          const m = (lz < 0 ? -1 : 1) * oz;
          p.x -= s.uz * m;
          p.z += s.ux * m;
        }
        hit = true;
      }
    }
  }
  return hit;
}

/** True if a circle of radius r at (x, z) overlaps any solid. */
export function overlaps(x, y, z, r, solids) {
  const p = { x, y, z };
  return pushOut(p, r, solids);
}

/** True if the point q (radius r) is inside a solid or a pine's boughs (a cone narrowing to the top). */
function blocked(q, r, solids) {
  for (const s of solids) {
    if (s.tree) {
      const k = (q.y - s.y) / s.tree;
      if (k < 0.26 || k > 0.95) continue;
      // The boughs taper from about 0.36 h at the lowest tier. Only the dense middle counts: the camera may
      // pass under the lowest tier and brush through the open tips.
      const spread = 0.36 * s.tree * s.spread * 0.5 * (1 - (k - 0.2) / 0.8);
      if (Math.hypot(q.x - s.x, q.z - s.z) < spread + r) return true;
      continue;
    }
    if (s.y != null && Math.abs(s.y - q.y) > (s.h ?? 22)) continue;
    const dx = q.x - s.x, dz = q.z - s.z;
    if (s.r != null) {
      if (Math.hypot(dx, dz) < s.r + r) return true;
    } else {
      const lx = dx * s.ux + dz * s.uz, lz = -dx * s.uz + dz * s.ux;
      if (Math.abs(lx) < s.hw + r && Math.abs(lz) < s.hd + r) return true;
    }
  }
  return false;
}

export class Walker {
  constructor(atmo) {
    const mat = (color, roughness = 0.85, metalness = 0) => atmo.patch(new MeshStandardMaterial({ color, roughness, metalness }));
    const jacket = mat(0x6e4a30, 0.7);
    const trousers = mat(0x30313a);
    const boots = mat(0x201b18, 0.6);
    const skin = mat(0xc08e6e, 0.7);
    const cap = mat(0x3d2c21, 0.75);
    const scarfMat = mat(0xa9502f, 0.95);
    const copper = mat(0xa8653d, 0.4, 0.7);
    const glass = mat(0x1a2230, 0.15, 0.4);

    const g = new Group();
    g.name = 'pilot';
    const body = new Group();
    g.add(body);
    const add = (parent, geo, m, x, y, z) => {
      const o = new Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      parent.add(o);
      return o;
    };

    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new Group();
      hip.position.set(side * 0.11, 0.9, 0);
      add(hip, new CapsuleGeometry(0.08, 0.6, 4, 10), trousers, 0, -0.38, 0);
      add(hip, new BoxGeometry(0.14, 0.1, 0.28), boots, 0, -0.84, -0.04);
      body.add(hip);
      this.legs.push(hip);
    }
    const torso = add(body, new CapsuleGeometry(0.2, 0.36, 4, 12), jacket, 0, 1.24, 0);
    torso.scale.set(1, 1, 0.78);
    add(body, new CylinderGeometry(0.205, 0.205, 0.06, 14), mat(0x2a1f18), 0, 1.0, 0).scale.set(1, 1, 0.8);
    this.arms = [];
    for (const side of [-1, 1]) {
      const sh = new Group();
      sh.position.set(side * 0.27, 1.45, 0);
      add(sh, new CapsuleGeometry(0.062, 0.42, 4, 8), jacket, 0, -0.26, 0);
      add(sh, new SphereGeometry(0.058, 8, 6), mat(0x3a2a20, 0.8), 0, -0.53, 0);
      body.add(sh);
      this.arms.push(sh);
    }
    add(body, new CylinderGeometry(0.06, 0.07, 0.1, 8), skin, 0, 1.55, 0);
    add(body, new SphereGeometry(0.115, 16, 12), skin, 0, 1.66, 0);
    add(body, new SphereGeometry(0.124, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), cap, 0, 1.675, 0.005);
    add(body, new TorusGeometry(0.122, 0.016, 6, 24).rotateX(Math.PI / 2), copper, 0, 1.705, 0);
    for (const x of [-0.045, 0.045]) add(body, new CylinderGeometry(0.03, 0.03, 0.03, 10).rotateX(Math.PI / 2), glass, x, 1.71, -0.115);
    // The scarf: two soft pieces hanging from the back of the neck, hinged so the tail curls and the wind
    // lifts it.
    this.scarf = new Group();
    this.scarf.position.set(0.04, 1.5, 0.11);
    add(this.scarf, new BoxGeometry(0.095, 0.016, 0.26).translate(0, 0, 0.13), scarfMat, 0, 0, 0);
    this.scarfTail = new Group();
    this.scarfTail.position.set(0, 0, 0.25);
    add(this.scarfTail, new BoxGeometry(0.08, 0.014, 0.22).translate(0, 0, 0.11), scarfMat, 0, 0, 0);
    this.scarf.add(this.scarfTail);
    add(body, new TorusGeometry(0.085, 0.035, 6, 14).rotateX(Math.PI / 2), scarfMat, 0, 1.53, 0);
    body.add(this.scarf);

    this.group = g;
    this.body = body;
    this.pos = g.position;
    this.yaw = 0;
    this.camYaw = 0;
    this.camPitch = -0.15;
    this.vel = new Vector3();
    this.speed = 0;
    this.phase = 0;
    this.amp = 0;
    this.time = 0;
    this.camPos = null;
    this.camDist = 4.4;
    this._q = new Vector3();
    this._prev = new Vector3();
    this._head = new Vector3();
    this._dir = new Vector3();
    this._want = new Vector3();
    g.visible = false;
  }

  /** Puts the pilot at pos facing yaw; the camera blends in from wherever it is. */
  place(pos, yaw) {
    this.pos.copy(pos);
    this.yaw = yaw;
    this.camYaw = yaw;
    this.camPitch = -0.15;
    this.vel.set(0, 0, 0);
    this.camPos = null;
    this.group.rotation.y = yaw;
    this.group.visible = true;
  }

  update(dt, input, world, solids, active = true) {
    this.time += dt;
    const [lx, ly] = input.consumeLook();
    this.camYaw -= lx;
    this.camPitch = clamp(this.camPitch - ly, -0.75, 0.45);

    let f = 0, s = 0;
    if (active) {
      f = (input.down('KeyW', 'ArrowUp') ? 1 : 0) - (input.down('KeyS', 'ArrowDown') ? 1 : 0);
      s = (input.down('KeyD', 'ArrowRight') ? 1 : 0) - (input.down('KeyA', 'ArrowLeft') ? 1 : 0);
    }
    const jog = input.down('ShiftLeft', 'ShiftRight');
    const cy = this.camYaw;
    let dx = -Math.sin(cy) * f + Math.cos(cy) * s;
    let dz = -Math.cos(cy) * f - Math.sin(cy) * s;
    const len = Math.hypot(dx, dz);
    const want = len > 0 ? (jog ? JOG : WALK) : 0;
    if (len > 0) { dx /= len; dz /= len; }
    const k = 1 - Math.exp(-dt * 9);
    this.vel.x += (dx * want - this.vel.x) * k;
    this.vel.z += (dz * want - this.vel.z) * k;

    const p = this.pos;
    this._prev.copy(p);
    const v = Math.hypot(this.vel.x, this.vel.z);
    if (v > 0.01) {
      const ax = this.vel.x / v, az = this.vel.z / v;
      const nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt;
      const ground = world.groundAt(nx, nz, p.y + 1.0);
      // Look a little ahead too, so the pilot stops short of the edge instead of on it.
      const ahead = world.groundAt(nx + ax * 0.9, nz + az * 0.9, p.y + 1.6);
      const climb = ground ? (ground.y - p.y) / Math.max(v * dt, 1e-3) : 0;
      if (ground && ahead && climb < 1.1) {
        p.x = nx;
        p.z = nz;
      } else {
        this.vel.multiplyScalar(0.2);
      }
    }
    pushOut(p, RADIUS, solids);
    const g = world.groundAt(p.x, p.z, p.y + 1.0);
    if (!g) {
      p.x = this._prev.x;
      p.z = this._prev.z;
    } else {
      p.y += (g.y - p.y) * (1 - Math.exp(-dt * 16));
    }
    this.speed = Math.hypot(p.x - this._prev.x, p.z - this._prev.z) / Math.max(dt, 1e-4);

    // Face the way you walk.
    if (v > 0.3) {
      const target = Math.atan2(-this.vel.x, -this.vel.z);
      let d = target - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt * 10));
    }
    this.group.rotation.y = this.yaw;
    this.animate(dt);
  }

  animate(dt) {
    const v = Math.min(this.speed, JOG * 1.2);
    // Stride: the legs swing through ampT either side; one step covers 2 L sin(amp), so the phase advances
    // by pi per step length travelled and planted feet stay put.
    const ampT = v > 0.2 ? clamp(0.22 + v * 0.1, 0.25, 0.72) : 0;
    this.amp += (ampT - this.amp) * (1 - Math.exp(-dt * 8));
    const step = 2 * LEG * Math.sin(Math.max(this.amp, 0.05));
    if (v > 0.2) this.phase += (v * dt / step) * Math.PI;
    else this.phase += (Math.round(this.phase / Math.PI) * Math.PI - this.phase) * (1 - Math.exp(-dt * 6));
    const sw = Math.sin(this.phase) * this.amp;
    this.legs[0].rotation.x = sw;
    this.legs[1].rotation.x = -sw;
    this.arms[0].rotation.x = -sw * 0.8;
    this.arms[1].rotation.x = sw * 0.8;
    this.arms[0].rotation.z = 0.08;
    this.arms[1].rotation.z = -0.08;
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.035 * (this.amp / 0.5);
    this.body.rotation.x = -v * 0.025;
    // Breathing when still, the scarf lifting with speed and gusts.
    this.body.scale.y = 1 + Math.sin(this.time * 1.7) * 0.006;
    this.scarf.rotation.x = 1.15 - v * 0.12 + Math.sin(this.time * 3.1) * 0.07 + Math.sin(this.time * 7.3) * 0.03;
    this.scarf.rotation.y = Math.sin(this.time * 1.3) * 0.18;
    this.scarfTail.rotation.x = -0.35 - v * 0.06 + Math.sin(this.time * 3.1 - 0.9) * 0.16 + Math.sin(this.time * 8.1) * 0.05;
    this.scarfTail.rotation.y = Math.sin(this.time * 1.9 + 0.6) * 0.3;
  }

  /** Third-person camera over the shoulder; the mouse orbits it. It comes in closer rather than sit
   * inside a wall or a tree, and eases back out once the way is clear. */
  updateCamera(dt, camera, world, solids = []) {
    const p = this.pos;
    const head = this._head.set(p.x, p.y + 1.55, p.z);
    const cp = Math.cos(this.camPitch);
    const dir = this._dir.set(-Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp);
    const sx = Math.cos(this.camYaw) * 0.55, sz = -Math.sin(this.camYaw) * 0.55;
    // March out from the head toward the ideal spot; stop before the first thing in the way.
    const FULL = 4.4, STEPS = 16;
    let free = FULL;
    const q = this._q;
    for (let i = 1; i <= STEPS; i++) {
      const d = (FULL * i) / STEPS, k = d / FULL;
      q.copy(head).addScaledVector(dir, -d);
      q.x += sx * k;
      q.z += sz * k;
      q.y += 0.35 * k;
      if (blocked(q, 0.3, solids)) { free = Math.max(0.9, (FULL * (i - 1)) / STEPS); break; }
    }
    this.camDist = free < this.camDist ? free : this.camDist + (free - this.camDist) * (1 - Math.exp(-dt * 2.5));
    const k = this.camDist / FULL;
    const want = this._want.copy(head).addScaledVector(dir, -this.camDist);
    want.x += sx * k;
    want.z += sz * k;
    // Pulled in close, rise a little to look over the pilot's head rather than into the back of it.
    want.y += 0.35 * k + (1 - k) * 0.5;
    const g = world.groundAt(want.x, want.z, want.y + 3);
    if (g && want.y < g.y + 0.7) want.y = g.y + 0.7;
    if (!this.camPos) this.camPos = camera.position.clone();
    // Follow smoothly, but never lag into something the march just ruled out.
    this.camPos.lerp(want, free < FULL ? 1 - Math.exp(-dt * 20) : 1 - Math.exp(-dt * 7));
    camera.position.copy(this.camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(head.x + dir.x * 8, head.y + dir.y * 8 + 0.2, head.z + dir.z * 8);
  }

  /** A point just in front of the pilot's chest, for things handed to them. */
  hands(out = new Vector3()) {
    return out.set(this.pos.x - Math.sin(this.yaw) * 0.4, this.pos.y + 1.2, this.pos.z - Math.cos(this.yaw) * 0.4);
  }
}
