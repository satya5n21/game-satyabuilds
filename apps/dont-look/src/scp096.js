// SCP-096: a procedural model, its gait and poses, and its behaviour.
import {
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { SCP } from './config.js';
import { cellCenter } from './level.js';

const tmp = new Vector3();
const tmp2 = new Vector3();

function limb(r0, r1, len, mat) {
  const m = new Mesh(new CylinderGeometry(r0, r1, len, 8), mat);
  m.position.y = -len / 2;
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

  buildModel() {
    const skin = new MeshStandardMaterial({ color: 0xd9d3c9, roughness: 0.82 });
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
    const pelvis = new Mesh(new SphereGeometry(0.15, 10, 8), skin);
    pelvis.scale.set(1.1, 0.75, 0.75);
    pelvis.castShadow = true;
    hips.add(pelvis);

    const spine = g('spine', hips, 0, 0.04, 0);
    const torso = new Mesh(new CapsuleGeometry(0.13, 0.5, 6, 10), skin);
    torso.position.y = 0.38;
    torso.scale.set(1.2, 1, 0.72);
    torso.castShadow = true;
    spine.add(torso);
    // ribs showing through
    for (let i = 0; i < 4; i++) {
      const rib = new Mesh(new CapsuleGeometry(0.012, 0.16, 3, 6), skin);
      rib.rotation.z = Math.PI / 2;
      rib.position.set(0, 0.42 + i * 0.07, 0.085);
      spine.add(rib);
    }

    const neck = g('neck', spine, 0, 0.74, 0.02);
    neck.add(limb(0.035, 0.045, 0.24, skin).translateY(0.24));
    const head = g('head', neck, 0, 0.24, 0);
    const skull = new Mesh(new SphereGeometry(0.13, 14, 12), skin);
    skull.scale.set(0.88, 1.28, 0.95);
    skull.position.y = 0.11;
    skull.castShadow = true;
    head.add(skull);
    const mouth = new Mesh(new SphereGeometry(0.06, 12, 10), dark);
    mouth.position.set(0, 0.02, 0.1);
    mouth.scale.set(0.75, 1.3, 0.45);
    head.add(mouth);
    this.mouth = mouth;
    for (const sx of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.022, 8, 6), dark);
      eye.position.set(sx * 0.042, 0.15, 0.1);
      eye.scale.set(1, 1.3, 0.6);
      head.add(eye);
    }
    this.face = g('face', head, 0, 0.1, 0.12);

    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      const sh = g('shoulder' + s, spine, side * 0.21, 0.7, 0);
      sh.add(limb(0.04, 0.03, 0.56, skin));
      const el = g('elbow' + s, sh, 0, -0.56, 0);
      el.add(limb(0.03, 0.022, 0.56, skin));
      const wr = g('wrist' + s, el, 0, -0.56, 0);
      const palm = new Mesh(new SphereGeometry(0.04, 6, 5), skin);
      palm.scale.set(0.8, 1.4, 0.45);
      palm.position.y = -0.04;
      wr.add(palm);
      for (let f = 0; f < 4; f++) {
        const finger = limb(0.009, 0.006, 0.15, skin);
        finger.position.set((f - 1.5) * 0.017, -0.13, 0);
        wr.add(finger);
      }

      const hip = g('hip' + s, hips, side * 0.1, -0.02, 0);
      hip.add(limb(0.055, 0.04, 0.55, skin));
      const knee = g('knee' + s, hip, 0, -0.55, 0);
      knee.add(limb(0.04, 0.03, 0.55, skin));
      const ankle = g('ankle' + s, knee, 0, -0.55, 0);
      const foot = new Mesh(new CapsuleGeometry(0.03, 0.15, 3, 6), skin);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(0, -0.03, 0.06);
      foot.castShadow = true;
      ankle.add(foot);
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
      T['shoulderX' + s] = 0.05;
      T['shoulderZ' + s] = sign * 0.08;
      T['elbowX' + s] = -0.15;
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
        T['shoulderX' + s] = -1.45;
        T['shoulderZ' + s] = -sign * 0.22;
        T['elbowX' + s] = -2.55;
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
        mouthOpen = 1.35; // any wider and the mouth swallows the face at this range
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
      J['elbow' + s].rotation.x = P['elbowX' + s];
      J['hip' + s].rotation.x = P['hipX' + s];
      J['knee' + s].rotation.x = P['kneeX' + s];
      J['ankle' + s].rotation.x = P['ankleX' + s];
    }
    this.mouth.scale.set(0.75, 1.3 * P.mouth, 0.45);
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
