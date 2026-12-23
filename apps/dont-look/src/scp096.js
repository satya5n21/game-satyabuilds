// SCP-096: a procedural model, its gait and poses, and its behaviour.
import {
  CanvasTexture,
  CapsuleGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { SCP } from './config.js';
import { cellCenter } from './level.js';
import { rng } from './rng.js';

const tmp = new Vector3();
const tmp2 = new Vector3();

/** Pale, bloodless skin: mottled grey-white with faint bruising and blue veins. */
function skinTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rnd = rng(96);
  g.fillStyle = '#dcd5ca';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const v = 190 + rnd() * 50;
    g.fillStyle = `rgba(${v},${v - 6},${v - 14},${0.05 + rnd() * 0.08})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 2 + rnd() * 14, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${120 + rnd() * 40},${100 + rnd() * 30},${110 + rnd() * 30},${0.04 + rnd() * 0.06})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 6 + rnd() * 20, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = rnd() * 256, y = rnd() * 256, a = rnd() * Math.PI * 2;
    g.strokeStyle = `rgba(${90 + rnd() * 30},${110 + rnd() * 30},${150 + rnd() * 40},${0.12 + rnd() * 0.12})`;
    g.lineWidth = 0.6 + rnd() * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 14; k++) {
      a += (rnd() - 0.5) * 0.9;
      x += Math.cos(a) * 6;
      y += Math.sin(a) * 6;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Lathe a profile of [radius, y] points (any order) into a closed solid. */
function lathe(profile, mat, segs = 12) {
  const pts = profile.slice().sort((a, b) => a[1] - b[1]).map(([r, y]) => new Vector2(r, y));
  const m = new Mesh(new LatheGeometry(pts, segs), mat);
  m.castShadow = true;
  return m;
}

/** A thin bone hanging down from its joint, knobbly at both ends. */
function bone(r0, r1, len, mat, segs = 10) {
  const mid = ((r0 + r1) / 2) * 0.72;
  return lathe([
    [0, r0 * 0.9],
    [r0 * 1.02, r0 * 0.45],
    [r0 * 1.12, 0],
    [r0 * 0.95, -r0 * 1.8],
    [mid, -len * 0.5],
    [r1 * 0.85, -len + r1 * 2.2],
    [r1 * 1.3, -len],
    [r1 * 1.1, -len - r1 * 0.45],
    [0, -len - r1 * 0.85],
  ], mat, segs);
}

function blob(r, sx, sy, sz, mat, x = 0, y = 0, z = 0, segs = 12) {
  const m = new Mesh(new SphereGeometry(r, segs, Math.max(6, segs - 4)), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function angleLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class Scp096 {
  constructor(level) {
    this.level = level;
    this.group = new Group();
    this.pos = this.group.position;
    this.yaw = 0;
    this.state = 'wander';
    this.timer = 0;
    this.path = [];
    this.speed = 0;
    this.phase = 0;
    this.lastStep = 0;
    this.headYaw = 0;
    this.onStep = null;
    this.buildModel();
    this.pose = {};
  }

  // Joint positions and limb lengths are what the poses (and the kill camera) were tuned
  // against, so only the meshes hanging off them should change.
  buildModel() {
    const skin = new MeshStandardMaterial({ color: 0xcbc3b6, map: skinTexture(), roughness: 0.78, metalness: 0 });
    const bony = new MeshStandardMaterial({ color: 0xc2b9ab, map: skin.map, roughness: 0.66 });
    // unlit so the eye sockets and gaping mouth stay pitch black even in the flashlight
    const dark = new MeshBasicMaterial({ color: 0x000000 });
    const J = {};
    const g = (name, parent, x = 0, y = 0, z = 0) => {
      const n = new Group();
      n.position.set(x, y, z);
      parent.add(n);
      J[name] = n;
      return n;
    };

    const root = g('root', this.group);
    const hips = g('hips', root, 0, 1.15, 0);
    // narrow pelvis with the hip bones jutting out
    hips.add(blob(0.105, 1.12, 0.62, 0.72, skin, 0, 0, 0));
    for (const sx of [-1, 1]) hips.add(blob(0.03, 1.2, 0.7, 0.8, skin, sx * 0.095, 0.035, 0.03, 8));

    const spine = g('spine', hips, 0, 0.04, 0);
    // emaciated trunk: sunken belly flaring into a narrow ribcage
    const trunk = new Group();
    trunk.scale.set(1.3, 1, 0.68);
    spine.add(trunk);
    const R = [[0, -0.02], [0.074, 0.0], [0.066, 0.1], [0.06, 0.19], [0.078, 0.28], [0.11, 0.37], [0.126, 0.47], [0.124, 0.57], [0.108, 0.66], [0.07, 0.735], [0, 0.77]];
    trunk.add(lathe(R, skin, 16));
    const radiusAt = (y) => {
      for (let i = 1; i < R.length; i++) {
        if (y <= R[i][1]) { const [r0, y0] = R[i - 1], [r1, y1] = R[i]; return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0); }
      }
      return 0;
    };
    // ribs pressing through the skin, wrapping round the front
    for (let i = 0; i < 5; i++) {
      const y = 0.36 + i * 0.056;
      const arc = 2.0 - i * 0.1;
      // no shadows: self-shadowed ribs read as black stripes painted on a barrel
      const rib = new Mesh(new TorusGeometry(radiusAt(y) - 0.002, 0.008, 5, 18, arc), skin);
      rib.rotation.set(Math.PI / 2 + 0.22, 0, Math.PI / 2 - arc / 2);
      rib.position.y = y;
      trunk.add(rib);
    }
    // sloping trapezius, collarbones, shoulder blades, vertebrae
    for (const sx of [-1, 1]) {
      const trap = blob(0.06, 1.55, 0.42, 0.75, skin, sx * 0.1, 0.705, -0.008, 10);
      trap.rotation.z = -sx * 0.42;
      spine.add(trap);
      const cb = new Mesh(new CapsuleGeometry(0.007, 0.1, 3, 6), bony);
      cb.rotation.set(0, sx * 0.35, sx * (Math.PI / 2 - 0.3));
      cb.position.set(sx * 0.085, 0.675, 0.062);
      spine.add(cb);
      spine.add(blob(0.07, 0.9, 1.2, 0.28, bony, sx * 0.09, 0.6, -0.085, 8));
    }
    for (let i = 0; i < 11; i++) {
      const y = 0.08 + i * 0.063;
      spine.add(blob(0.016, 1, 0.8, 0.9, bony, 0, y, -(radiusAt(y) * 0.68) + 0.004, 6));
    }

    // long, thin neck with tendons standing out
    const neck = g('neck', spine, 0, 0.74, 0.02);
    neck.add(bone(0.034, 0.042, 0.24, skin).translateY(0.24));
    for (const sx of [-1, 1]) {
      const t = new Mesh(new CapsuleGeometry(0.007, 0.2, 3, 5), skin);
      t.position.set(sx * 0.022, 0.12, 0.022);
      t.rotation.z = sx * 0.12;
      t.rotation.x = -0.15;
      neck.add(t);
    }

    // head: a long skull, heavy brow, hollow cheeks, tiny black eyes, and a jaw that unhinges
    const head = g('head', neck, 0, 0.24, 0);
    head.add(blob(0.12, 0.82, 1.16, 0.95, skin, 0, 0.15, -0.02, 20));
    head.add(blob(0.056, 0.98, 0.85, 0.6, skin, 0, 0.072, 0.052, 14)); // upper jaw
    const brow = new Mesh(new CapsuleGeometry(0.016, 0.07, 4, 8), bony);
    brow.rotation.z = Math.PI / 2;
    brow.position.set(0, 0.168, 0.084);
    head.add(brow);
    for (const sx of [-1, 1]) {
      head.add(blob(0.02, 1.1, 0.7, 0.7, bony, sx * 0.058, 0.112, 0.062, 8)); // cheekbones
      head.add(blob(0.019, 1, 0.78, 0.4, dark, sx * 0.039, 0.141, 0.088, 8)); // eyes
      head.add(blob(0.018, 0.55, 1.1, 0.6, skin, sx * 0.105, 0.135, -0.005, 8)); // ears
    }
    this.cavity = blob(0.046, 0.95, 0.3, 0.6, dark, 0, 0.03, 0.064, 12);
    head.add(this.cavity);
    const jaw = g('jaw', head, 0, 0.065, 0.005);
    jaw.add(blob(0.054, 0.84, 1.05, 0.68, skin, 0, -0.05, 0.044, 14));
    jaw.add(blob(0.036, 0.9, 0.45, 0.5, dark, 0, -0.022, 0.062, 8)); // inside of the mouth
    this.face = g('face', head, 0, 0.1, 0.12);

    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      const sh = g('shoulder' + s, spine, side * 0.21, 0.7, 0);
      sh.add(bone(0.036, 0.029, 0.56, skin));
      const el = g('elbow' + s, sh, 0, -0.56, 0);
      el.rotation.order = 'YXZ'; // bend, then twist the forearm's plane about the upper arm
      el.add(bone(0.029, 0.021, 0.56, skin));
      const wr = g('wrist' + s, el, 0, -0.56, 0);
      // long hands: narrow palm, spidery two-joint fingers, thumb
      wr.add(blob(0.042, 0.85, 1.55, 0.38, skin, 0, -0.06, 0, 10));
      for (let f = 0; f < 4; f++) {
        const len = [0.088, 0.1, 0.096, 0.08][f];
        const k1 = new Group();
        k1.position.set((f - 1.5) * 0.017, -0.12, 0);
        k1.rotation.set(0.18 + f * 0.04, 0, (f - 1.5) * 0.04);
        k1.add(bone(0.0085, 0.0072, len, skin, 6));
        const k2 = new Group();
        k2.position.y = -len;
        k2.rotation.x = 0.32;
        k2.add(bone(0.0072, 0.005, len * 0.85, skin, 6));
        k1.add(k2);
        wr.add(k1);
      }
      const th = new Group();
      th.position.set(side * 0.03, -0.055, 0.012);
      th.rotation.set(0.3, 0, side * 0.5);
      th.add(bone(0.009, 0.006, 0.08, skin, 6));
      wr.add(th);

      const hip = g('hip' + s, hips, side * 0.1, -0.02, 0);
      hip.add(bone(0.05, 0.036, 0.55, skin));
      const knee = g('knee' + s, hip, 0, -0.55, 0);
      knee.add(blob(0.034, 1, 0.9, 0.9, bony, 0, 0.005, 0.018, 8)); // kneecap
      knee.add(bone(0.036, 0.024, 0.55, skin));
      const ankle = g('ankle' + s, knee, 0, -0.55, 0);
      const foot = new Mesh(new CapsuleGeometry(0.03, 0.17, 4, 8), skin);
      foot.rotation.x = Math.PI / 2;
      foot.scale.set(1.15, 1, 0.55);
      foot.position.set(0, -0.045, 0.07);
      foot.castShadow = true;
      ankle.add(foot);
      for (let t = 0; t < 4; t++) ankle.add(blob(0.009, 1, 0.8, 1.6, skin, (t - 1.5) * 0.014, -0.055, 0.17 - Math.abs(t - 1) * 0.006, 6));
    }
    this.J = J;
  }

  /** World position of the face, for the sight test. */
  facePosition(out = new Vector3()) {
    return this.face.getWorldPosition(out);
  }

  /** 0..1: how much of the face is turned toward a point, and uncovered. */
  faceExposure(point) {
    const head = this.J.head;
    head.getWorldDirection(tmp); // +Z of the head
    this.facePosition(tmp2);
    const to = point.clone().sub(tmp2).normalize();
    const dot = tmp.dot(to);
    let k = Math.min(1, Math.max(0, (dot + 0.15) / 0.6));
    if (this.state === 'sit') k *= 0.12; // face buried in its hands
    return k;
  }

  reset(c, r) {
    this.pos.copy(cellCenter(c, r));
    this.yaw = Math.PI;
    this.sitYaw = this.yaw;
    this.state = 'sit';
    this.timer = 4 + Math.random() * 4;
    this.path = [];
    this.speed = 0;
    this.group.position.y = 0;
    this.group.rotation.set(0, this.yaw, 0);
  }

  setPath(target) {
    const from = this.level.nearestOpen(this.pos);
    const p = this.level.path(from, target);
    this.path = p || [];
  }

  pickWander(playerPos) {
    const lv = this.level;
    let target;
    if (Math.random() < 0.45) {
      const [pc, pr] = lv.nearestOpen(playerPos);
      for (let i = 0; i < 40; i++) {
        const c = pc + Math.round((Math.random() - 0.5) * 14);
        const r = pr + Math.round((Math.random() - 0.5) * 14);
        if (lv.isOpen(c, r)) { target = [c, r]; break; }
      }
    }
    if (!target) target = lv.randomOpenCell();
    this.setPath(target);
    this.state = 'wander';
  }

  /** A noise at `point` (sprinting, a locker slamming). */
  hear(point) {
    if (!['wander', 'pause', 'sit'].includes(this.state)) return;
    this.state = 'alert';
    this.timer = 2.8;
    this.noise = point.clone();
    this.path = [];
  }

  trigger() {
    if (['rage', 'chase', 'kill'].includes(this.state)) return false;
    this.state = 'rage';
    this.timer = SCP.rageTime;
    this.path = [];
    return true;
  }

  faceToward(point, dt, rate) {
    const want = Math.atan2(point.x - this.pos.x, point.z - this.pos.z);
    this.yaw = angleLerp(this.yaw, want, Math.min(1, dt * rate));
  }

  followPath(dt, speed, turnRate) {
    while (this.path.length) {
      const [c, r] = this.path[0];
      const t = cellCenter(c, r);
      const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
      if (d < 0.35) { this.path.shift(); continue; }
      this.faceToward(t, dt, turnRate);
      const step = Math.min(d, speed * dt);
      this.pos.x += ((t.x - this.pos.x) / d) * step;
      this.pos.z += ((t.z - this.pos.z) / d) * step;
      return true;
    }
    return false;
  }

  update(dt, time, player) {
    const lv = this.level;
    this.timer -= dt;
    let moveSpeed = 0;
    switch (this.state) {
      case 'attract':
        break;
      case 'sit':
        if (this.timer <= 0) this.pickWander(player.pos);
        break;
      case 'pause':
        if (this.timer <= 0) this.pickWander(player.pos);
        break;
      case 'alert':
        this.faceToward(this.noise, dt, 2.2);
        if (this.timer <= 0) {
          this.setPath(lv.nearestOpen(this.noise));
          this.state = 'wander';
        }
        break;
      case 'wander': {
        moveSpeed = SCP.wander;
        if (!this.followPath(dt, moveSpeed, 2.5)) {
          moveSpeed = 0;
          const roll = Math.random();
          if (roll < 0.35) {
            this.state = 'sit';
            this.timer = 8 + Math.random() * 9;
            const [c, r] = lv.cellOf(this.pos);
            const wall = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dz]) => lv.isWall(c + dx, r + dz));
            if (wall) this.sitYaw = Math.atan2(wall[0], wall[1]);
            else this.sitYaw = Math.random() * Math.PI * 2;
          } else if (roll < 0.75) {
            this.state = 'pause';
            this.timer = 1.5 + Math.random() * 3;
          } else this.pickWander(player.pos);
        }
        break;
      }
      case 'rage':
        if (this.timer <= 0) {
          this.state = 'chase';
          this.repath = 0;
        }
        break;
      case 'chase': {
        this.speed = Math.min(SCP.chase, this.speed + dt * 4);
        moveSpeed = this.speed;
        const target = player.pos;
        const dist = Math.hypot(target.x - this.pos.x, target.z - this.pos.z);
        if (dist < 7 && lv.lineOfSight(this.pos, target) && !player.hidden) {
          this.faceToward(target, dt, 10);
          const step = Math.min(dist, moveSpeed * dt);
          this.pos.x += ((target.x - this.pos.x) / dist) * step;
          this.pos.z += ((target.z - this.pos.z) / dist) * step;
          lv.collide(this.pos, 0.3);
        } else {
          this.repath -= dt;
          if (this.repath <= 0 || !this.path.length) {
            this.repath = 0.35;
            this.setPath(player.hidden ? player.lockerCell : lv.nearestOpen(target));
          }
          if (!this.followPath(dt, moveSpeed, 10)) {
            this.faceToward(target, dt, 10);
            const step = Math.min(dist, moveSpeed * dt);
            if (dist > 0.01) {
              this.pos.x += ((target.x - this.pos.x) / dist) * step;
              this.pos.z += ((target.z - this.pos.z) / dist) * step;
            }
          }
        }
        break;
      }
      case 'kill':
        this.faceToward(player.pos, dt, 20);
        break;
    }
    if (this.state === 'sit' && this.sitYaw !== undefined) this.yaw = angleLerp(this.yaw, this.sitYaw, Math.min(1, dt * 2));
    this.group.rotation.y = this.yaw;
    this.animate(dt, time, moveSpeed);
  }

  animate(dt, time, speed) {
    const J = this.J;
    const st = this.state;
    const T = {}; // target angles
    let hipsY = 1.15;
    let shake = 0;
    let mouthOpen = 1;
    const running = st === 'chase';
    if (speed > 0.05) {
      this.phase += dt * (running ? 9.5 : speed * 3.2);
    }
    const ph = this.phase;
    const sw = Math.sin(ph);
    const moving = speed > 0.05;

    // defaults: standing, hunched, long arms hanging
    T.spineX = 0.32;
    T.neckX = -0.2;
    T.headX = -0.1;
    T.headY = 0;
    T.headZ = 0;
    for (const s of ['L', 'R']) {
      const sign = s === 'L' ? 1 : -1;
      T['shoulderX' + s] = 0.12;
      T['shoulderZ' + s] = sign * 0.1;
      T['elbowX' + s] = -0.38;
      T['elbowY' + s] = 0;
      T['hipX' + s] = 0;
      T['kneeX' + s] = 0.08;
      T['ankleX' + s] = 0;
    }

    if (st === 'sit') {
      hipsY = 0.3;
      T.spineX = 0.6;
      T.neckX = 0.35;
      T.headX = 0.25;
      for (const s of ['L', 'R']) {
        const sign = s === 'L' ? 1 : -1;
        T['hipX' + s] = -2.05;
        T['kneeX' + s] = 2.25;
        T['ankleX' + s] = -0.2;
        // forearms fold up and twist inward so the hands meet over the bowed face
        T['shoulderX' + s] = -1.1;
        T['shoulderZ' + s] = -sign * 0.1;
        T['elbowX' + s] = -2.4;
        T['elbowY' + s] = -sign * 0.38;
      }
      // sobbing shudders
      const sob = Math.max(0, Math.sin(time * 1.3)) * Math.sin(time * 22) * 0.03;
      T.spineX += sob;
      T.headX += sob * 2;
    } else if (st === 'rage') {
      shake = 0.035;
      T.spineX = 0.15 + Math.sin(time * 17) * 0.12;
      T.neckX = 0.1;
      T.headX = Math.sin(time * 23) * 0.25;
      T.headZ = Math.sin(time * 13) * 0.35;
      T.headY = Math.sin(time * 9) * 0.4;
      mouthOpen = 1.8;
      for (const s of ['L', 'R']) {
        const sign = s === 'L' ? 1 : -1;
        T['shoulderX' + s] = -1.6 + Math.sin(time * 19 + sign) * 0.15;
        T['shoulderZ' + s] = -sign * 0.3;
        T['elbowX' + s] = -2.5;
        T['hipX' + s] = -0.1;
        T['kneeX' + s] = 0.25;
      }
    } else if (running || st === 'kill') {
      T.spineX = 0.6;
      T.neckX = -0.45;
      T.headX = -0.15 + Math.sin(ph * 2) * 0.1;
      T.headZ = Math.sin(ph) * 0.25;
      mouthOpen = 2;
      hipsY = 1.08 + Math.abs(Math.cos(ph)) * 0.08;
      for (const s of ['L', 'R']) {
        const sign = s === 'L' ? 1 : -1;
        const leg = Math.sin(ph + (sign > 0 ? 0 : Math.PI));
        T['hipX' + s] = -leg * 0.95 - 0.2;
        T['kneeX' + s] = 0.3 + Math.max(0, Math.sin(ph + (sign > 0 ? 0 : Math.PI) - 1.2)) * 1.6;
        T['shoulderX' + s] = -1.2 + leg * 0.9;
        T['shoulderZ' + s] = sign * 0.35;
        T['elbowX' + s] = -0.4;
      }
      if (st === 'kill') {
        // lunge: bent low over the player so the face lands at eye level about
        // 0.8 m in front of its feet, arms flung wide to frame the view
        hipsY = 0.87;
        mouthOpen = 1.85;
        T.spineX = 1.0;
        T.neckX = -0.8;
        T.headX = -0.1 + Math.sin(time * 31) * 0.06;
        T.headY = Math.sin(time * 17) * 0.12;
        T.headZ = Math.sin(time * 11) * 0.18;
        for (const s of ['L', 'R']) {
          const sign = s === 'L' ? 1 : -1;
          T['shoulderX' + s] = -1.25 + Math.sin(time * 23 + sign) * 0.08;
          T['shoulderZ' + s] = sign * 0.95;
          T['elbowX' + s] = -0.7;
          T['hipX' + s] = -0.9;
          T['kneeX' + s] = 1.4;
          T['ankleX' + s] = -0.4;
        }
      }
    } else {
      // walking / standing / alert
      if (moving) {
        hipsY = 1.15 + Math.abs(Math.cos(ph)) * 0.035 - 0.02;
        for (const s of ['L', 'R']) {
          const leg = Math.sin(ph + (s === 'L' ? 0 : Math.PI));
          T['hipX' + s] = -leg * 0.42;
          T['kneeX' + s] = 0.1 + Math.max(0, Math.sin(ph + (s === 'L' ? 0 : Math.PI) - 1.3)) * 0.75;
          T['ankleX' + s] = 0.1 * leg;
          T['shoulderX' + s] = leg * 0.28 + 0.05;
        }
        T.headZ = Math.sin(ph * 0.5) * 0.08;
      }
      if (st === 'pause') T.headY = Math.sin(time * 0.6) * 0.9;
      else if (st === 'alert') T.headX = -0.2;
      else T.headY = Math.sin(time * 0.35) * 0.3;
      // crying: periodic shoulder heave
      const sob = Math.max(0, Math.sin(time * 1.1)) * Math.sin(time * 20) * 0.02;
      T.spineX += sob;
      T.headX += sob * 2;
    }

    // blend toward the targets
    const k = 1 - Math.exp(-dt * (running ? 22 : st === 'rage' || st === 'kill' ? 18 : 7));
    const P = this.pose;
    for (const key in T) P[key] = P[key] === undefined ? T[key] : P[key] + (T[key] - P[key]) * k;
    P.hipsY = P.hipsY === undefined ? hipsY : P.hipsY + (hipsY - P.hipsY) * (1 - Math.exp(-dt * (st === 'kill' ? 14 : 5)));
    P.mouth = P.mouth === undefined ? mouthOpen : P.mouth + (mouthOpen - P.mouth) * k;

    J.hips.position.y = P.hipsY;
    J.spine.rotation.x = P.spineX;
    J.neck.rotation.x = P.neckX;
    J.head.rotation.set(P.headX, P.headY, P.headZ);
    for (const s of ['L', 'R']) {
      J['shoulder' + s].rotation.set(P['shoulderX' + s], 0, P['shoulderZ' + s]);
      J['elbow' + s].rotation.set(P['elbowX' + s], P['elbowY' + s], 0);
      J['hip' + s].rotation.x = P['hipX' + s];
      J['knee' + s].rotation.x = P['kneeX' + s];
      J['ankle' + s].rotation.x = P['ankleX' + s];
    }
    // the jaw hinges open and, past a point, drops right off its hinge
    const open = Math.max(0, P.mouth - 1);
    J.jaw.rotation.x = 0.04 + open * 0.55;
    J.jaw.position.y = 0.065 - Math.max(0, open - 0.35) * 0.07;
    this.cavity.scale.set(0.95, 0.3 + open * 1.25, 0.7);
    J.root.position.set((Math.random() - 0.5) * shake, 0, (Math.random() - 0.5) * shake);

    // footfalls
    if (moving && this.onStep) {
      const stepIdx = Math.floor(ph / Math.PI);
      if (stepIdx !== this.lastStep) {
        this.lastStep = stepIdx;
        this.onStep(this.pos, running);
      }
    }
  }
}
