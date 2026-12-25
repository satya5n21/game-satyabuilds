import {
  AdditiveBlending, type Camera, Color, DirectionalLight, DoubleSide, Group, Mesh, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, ShaderMaterial, type Texture, Vector3,
} from 'three';
import { DEG, type Spring, type V3, clamp, clamp01, damp, lerp, ramp, smooth, spring, stepSpring } from '../core/math.ts';
import { type ConditionDef, SUNS } from '../data/conditions.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { GameSim } from '../sim/game.ts';
import { SIGHT } from '../sim/collision.ts';
import { type Shared, finish } from './materials.ts';
import { type Hold, type WeaponModel, buildArm, buildHand, buildWeapon, wristOffset } from './weapons.ts';
import { Kit } from './kit.ts';
import { HandsRig } from './rig.ts';

const UPPER = 0.29, FORE = 0.265, HAND_R = 0.017;
const SHOULDER = { r: new Vector3(0.185, -0.235, 0.13), l: new Vector3(-0.165, -0.25, 0.04) };
const POUCH: Hold = { pos: new Vector3(-0.17, -0.42, -0.14), quat: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.6) };

interface Arm { hand: Group; fore: Group; upper: Group; left: boolean }

/** First-person arms and weapon, drawn over the world with their own field of view. */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.012, 6);
  /** Muzzle and ejection port in world space, for effects. */
  readonly muzzle = new Vector3(); readonly eject = new Vector3();
  swayScale = 1;
  private root = new Group(); private gun = new Group();
  private models = new Map<WeaponId, WeaponModel>();
  private current: WeaponModel | null = null;
  private arms: { r: Arm; l: Arm };
  private mats: ReturnType<typeof finish>[] = [];
  private sun = new DirectionalLight(0xffffff, 1); private flashLight = new PointLight(0xffb066, 0, 2.5, 1.6);
  private flash: Mesh; private flashT = 0; private flashSize = 0.2; private aimed = 0;
  /** Modelled arms and weapon with recorded movements, which replace the simple ones for the Vesk-9. */
  private rig: HandsRig | null = null;
  private roll: Group; private injector: Group;
  private kickZ: Spring = spring(); private kickUp: Spring = spring(); private kickRoll: Spring = spring(); private bump: Spring = spring(); private dip: Spring = spring();
  private lagX: Spring = spring(); private lagY: Spring = spring();
  private sprint = 0; private tilt = 0; private moving = 0; private shots = 0; private sunSeen = 1; private side = 0; private low = 0;
  private light = new Color(); private shared: Shared; private sunPower = 0; private sunDir: V3 = { x: 0, y: -1, z: 0 };

  constructor(shared: Shared) {
    this.shared = shared;
    this.scene.add(this.root, this.sun, this.sun.target);
    this.root.add(this.gun, this.flashLight);
    this.arms = { r: this.arm(false), l: this.arm(true) };
    this.flash = new Mesh(new PlaneGeometry(1, 1), flashMaterial());
    this.flash.visible = false; this.flash.frustumCulled = false; this.root.add(this.flash);
    this.roll = this.item((k) => { k.cyl('matte', 0xcfcabb, [0, 0, 0], 0.026, 0.05, 18, [0, 0, Math.PI / 2]); k.cyl('matte', 0x9e2a22, [0, 0, 0], 0.0265, 0.01, 18, [0, 0, Math.PI / 2]); });
    this.injector = this.item((k) => { k.cyl('matte', 0xb8542a, [0, 0.01, 0], 0.011, 0.085, 14); k.cyl('matte', 0xd2cfc4, [0, -0.045, 0], 0.0085, 0.03, 12); k.cyl('metal', 0x9a9d9e, [0, -0.068, 0], 0.0018, 0.02, 6); });
    for (const id of ['ar6', 'vesk9', 'brack12', 'tarnp9'] as const) { if (id === 'vesk9' && HandsRig.ready()) this.rig = new HandsRig(shared); const m = id === 'vesk9' && this.rig ? this.rig.model : buildWeapon(id, shared, false); m.root.visible = false; this.gun.add(m.root); this.models.set(id, m); }
  }

  /** Follows the weather the world is drawn with. */
  setCondition(c: ConditionDef, environment: Texture): void { this.scene.environment = environment; this.sun.color.setRGB(...c.direct.color); this.sunPower = c.sun ? c.direct.power : 0; if (c.sun) this.sunDir = SUNS[c.sun]; }

  /** Every object a first frame needs, so shaders compile during loading. */
  showAll(on: boolean): void { for (const m of this.models.values()) m.root.visible = on; this.roll.visible = this.injector.visible = this.flash.visible = on; for (const a of [this.arms.r, this.arms.l]) a.hand.visible = a.fore.visible = a.upper.visible = on; if (!on) this.current = null; }

  private mesh(parts: ReturnType<Kit['build']>, into: Group): void {
    for (const [f, geo] of parts) { const mat = finish(f, 'object', this.shared, false); this.mats.push(mat); const m = new Mesh(geo, mat); m.frustumCulled = false; into.add(m); }
  }
  private item(fill: (k: Kit) => void): Group { const g = new Group(), k = new Kit(); fill(k); this.mesh(k.build(), g); g.visible = false; this.root.add(g); return g; }
  private arm(left: boolean): Arm {
    const a: Arm = { hand: new Group(), fore: new Group(), upper: new Group(), left };
    this.mesh(buildHand(left, HAND_R, !left), a.hand); this.mesh(buildArm(FORE, 0.041, 0.029), a.fore); this.mesh(buildArm(UPPER, 0.054, 0.044), a.upper);
    this.root.add(a.hand, a.fore, a.upper);
    return a;
  }

  onShot(): void { this.flashT = 0.045; this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar(this.flashSize * (0.8 + Math.random() * 0.45) * (1 - this.aimed * 0.35)); }
  /** Back to rest, for a new game. */
  reset(): void { this.shots = 0; this.flashT = 0; this.sprint = this.tilt = this.moving = this.low = 0; for (const s of [this.kickZ, this.kickUp, this.kickRoll, this.bump, this.dip, this.lagX, this.lagY]) s.x = s.v = 0; }
  /** Small knock used by reload clicks and landings. */
  knock(v: number): void { this.bump.v += v; }
  land(speed: number): void { this.dip.v -= speed * 0.16; }

  update(g: GameSim, world: Camera, worldFov: number, look: { x: number; y: number }, dt: number): void {
    const p = g.player, h = p.hands, w = h.weapon, t = h.t;
    const m = w ? this.models.get(w.def.id)! : null;
    if (m !== this.current) { if (this.current) this.current.root.visible = false; if (m && w) { m.root.visible = true; this.flashSize = { rifle: 0.24, smg: 0.17, shotgun: 0.34, pistol: 0.17 }[w.def.kind]; } this.current = m; }
    const rigged = !!m && m === this.rig?.model;
    this.root.quaternion.copy(world.quaternion); this.camera.quaternion.copy(world.quaternion);
    this.relight(g, dt);

    // Springs and blends
    if (h.shots !== this.shots && w && m) {
      this.shots = h.shots;
      const [back, rise, roll] = w.def.recoil.kick, om = Math.sqrt(w.def.recoil.stiffness), a = h.ads, soft = lerp(1, 0.55, a);
      this.kickZ.v += back * om * 1.9 * lerp(1, 0.75, a); this.kickUp.v += rise * DEG * om * 1.9 * lerp(1, 0.34, a); this.kickRoll.v += roll * DEG * om * 1.6 * soft * (Math.random() - 0.35);
    }
    const k = w?.def.recoil ?? { stiffness: 400, damping: 24 };
    stepSpring(this.kickZ, 0, k.stiffness, k.damping, dt); stepSpring(this.kickUp, 0, k.stiffness * 0.8, k.damping, dt); stepSpring(this.kickRoll, 0, k.stiffness * 0.7, k.damping * 0.8, dt);
    stepSpring(this.bump, 0, 260, 17, dt); stepSpring(this.dip, 0, 130, 15, dt);
    const heavy = w ? lerp(0.6, 1.25, clamp01((w.def.weight - 0.9) / 2.8)) : 1, ads = smooth(h.ads); this.aimed = ads;
    const lag = this.swayScale * heavy * lerp(1, 0.28, ads);
    stepSpring(this.lagX, clamp(look.x / Math.max(dt, 0.004), -7, 7) * 0.0085 * lag, 170, 20, dt); stepSpring(this.lagY, clamp(look.y / Math.max(dt, 0.004), -7, 7) * 0.007 * lag, 170, 20, dt);
    this.sprint = damp(this.sprint, p.sprinting && h.state !== 'reload' && h.state !== 'shell' ? 1 : 0, 10, dt); this.moving = damp(this.moving, p.airborne ? 0 : clamp01(p.speed / 3.5), 9, dt);
    this.side = damp(this.side, clamp((p.body.vel.x * Math.cos(p.yaw) - p.body.vel.z * Math.sin(p.yaw)) / 4, -1, 1), 7, dt); this.low = damp(this.low, p.vault || p.dead ? 1 : 0, 11, dt);
    this.tilt = damp(this.tilt, h.state === 'reload' || h.state === 'chamber' || h.state === 'shell' || h.state === 'shellStart' ? 1 : 0, 9, dt);

    // Weapon pose in camera space: hip to sights, then everything else on top.
    const pos = new Vector3(), rot = new Quaternion();
    let rx = 0, ry = 0, rz = 0;
    if (m && w) {
      const ratio = Math.tan((this.camera.fov * DEG) / 2) / Math.tan((worldFov * DEG) / 2);
      pos.set(-m.sight.x, -m.sight.y, -m.relief - m.sight.z).lerp(m.hip, 1 - ads);
      const bob = this.moving * this.swayScale * lerp(1, 0.16, ads) * (1 + this.sprint * 1.6), st = p.stride * Math.PI, bx = Math.cos(st) * 0.0075 * bob, by = -Math.abs(Math.sin(st)) * 0.0085 * bob;
      const breathe = Math.sin(g.time * 1.5) * 0.0016 * (1 - ads);
      pos.x += bx + this.lagX.x - this.side * 0.012 * (1 - ads); pos.y += by + breathe - this.lagY.x + this.dip.x * lerp(1, 0.4, ads) - p.crouch * 0.006 * (1 - ads); pos.z += this.kickZ.x + p.obstruction * 0.09 * (1 - ads);
      rx = this.kickUp.x + this.lagY.x * 1.6 + p.obstruction * 0.75 + this.bump.x; ry = this.lagX.x * -1.9 + bx * 0.9 + 0.02 * (1 - ads); rz = this.kickRoll.x + this.lagX.x * 2.2 - this.side * 0.05 * (1 - ads) - p.crouch * 0.045 * (1 - ads) - p.lean * 0.05;
      if (this.sprint > 0.001 && !rigged) { const s = this.sprint, pistol = w.def.kind === 'pistol'; pos.x += (pistol ? 0 : 0.005) * s; pos.y -= (pistol ? 0.02 : 0.015) * s; pos.z += 0.03 * s; ry += (pistol ? 0.15 : 0.85) * s; rx += (pistol ? 0.55 : -0.2) * s; rz += (pistol ? 0.1 : 0.34) * s + Math.cos(st) * 0.045 * s; }
      const down = h.state === 'draw' && !rigged ? 1 - smooth(t / h.dur) : h.state === 'holster' && !rigged ? smooth(t / h.dur) : h.state === 'use' ? ramp(t, 0, 0.3) : 0, d = Math.max(down, this.low);
      pos.y -= d * 0.3; pos.x += d * 0.03; rx -= d * 0.75; rz -= d * 0.35;
      if (h.state === 'inspect' && !rigged) {
        const q = t / h.dur, env = ramp(q, 0, 0.12) * (1 - ramp(q, 0.88, 1)), a = lerp(0.95, -0.85, ramp(q, 0.4, 0.58));
        pos.x -= 0.075 * env; pos.y += 0.045 * env; pos.z -= 0.03 * env; ry += a * env; rz += a * -0.55 * env; rx += 0.16 * env + Math.sin(q * 14) * 0.012 * env;
      }
      if (h.state === 'check' && !rigged) { const e = ramp(t, 0, 0.3) * (1 - ramp(t, h.dur - 0.3, h.dur)); pos.x -= 0.04 * e; pos.y += 0.09 * e; rz -= 0.6 * e; rx += 0.3 * e; ry += 0.22 * e; }
      if (this.tilt > 0.001 && !rigged) {
        const q = this.tilt * (h.state === 'reload' ? 1 - ramp(t, h.dur - 0.3, h.dur) * 0.6 : 1), tube = w.def.reload.type === 'tube', pistol = w.def.kind === 'pistol';
        pos.x -= (tube ? 0.035 : 0.045) * q; pos.y += (tube ? 0.075 : pistol ? 0.055 : 0.095) * q; pos.z += (pistol ? 0.02 : -0.01) * q; rz += (tube ? 0.95 : -0.42) * q; rx += (tube ? 0.3 : 0.3) * q; ry += (tube ? 0.16 : 0.2) * q;
      }
      // Aim offset: scaled so the sights sit exactly where the bullets go despite the different field of view.
      ry += p.aimYaw * ratio; rx += p.aimPitch * ratio;
      rot.setFromAxisAngle(new Vector3(0, 1, 0), ry).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rx)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz));
      // Turn around the eye when aiming and around the grip otherwise.
      const pivot = new Vector3(0, -0.02, 0.02).multiplyScalar(1 - ads).add(pos.clone().multiplyScalar(-ads));
      pos.add(pivot).sub(pivot.clone().applyQuaternion(rot));
    } else pos.y = -1;
    this.gun.position.copy(pos); this.gun.quaternion.copy(rot);
    if (rigged) this.rig!.update(h, g.time, this.sprint, p.stride, ads, dt); else if (m && w) this.parts(g, m);
    const simple = !rigged || h.state === 'use'; for (const a of [this.arms.r, this.arms.l]) a.hand.visible = a.fore.visible = a.upper.visible = simple;
    if (simple) this.poseHands(g, m); else this.roll.visible = this.injector.visible = false;

    // Flash
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0 && !!m;
    this.flashLight.intensity = this.flash.visible ? 1.1 : 0;
    if (m) {
      const z = m.muzzle.clone().applyQuaternion(rot).add(pos);
      this.flash.position.copy(z); this.flashLight.position.copy(z).add(new Vector3(0, 0.05, 0.05));
      const f = Math.tan((worldFov * DEG) / 2) / Math.tan((this.camera.fov * DEG) / 2), place = (v: Vector3, out: Vector3, far: number): void => { out.set(v.x * f, v.y * f, v.z).multiplyScalar(far).applyQuaternion(world.quaternion).add(world.position); };
      place(z, this.muzzle, 1); 
      // Further along the same line of sight, where a real casing would already be small.
      place(m.eject.clone().applyQuaternion(rot).add(pos), this.eject, 2.1);
    }
  }

  /** Ambient light where the player stands, and whether the sun reaches them. */
  private relight(g: GameSim, dt: number): void {
    const eye = g.player.eye(), [r, gg, b] = g.light ? g.light.sample(eye) : [0.3, 0.3, 0.3], glow = g.player.torch ? 0.035 : 0, k = 1 - Math.exp(-7 * dt), s = this.sunDir;
    this.light.r += (r + glow - this.light.r) * k; this.light.g += (gg + glow - this.light.g) * k; this.light.b += (b + glow * 0.9 - this.light.b) * k;
    const back = { x: -s.x, y: -s.y, z: -s.z }, far = { x: eye.x + back.x * 80, y: eye.y + back.y * 80, z: eye.z + back.z * 80 };
    this.sunSeen = damp(this.sunSeen, g.world.clear(eye, far, SIGHT) ? 1 : 0, 9, dt);
    this.sun.intensity = this.sunPower * this.sunSeen; this.sun.position.set(back.x, back.y, back.z);
    for (const x of this.mats) x.baked.value.copy(this.light);
    if (this.current) for (const x of this.current.materials) x.baked.value.copy(this.light);
  }

  /** Bolt, slide, pump and magazine movement. */
  private parts(g: GameSim, m: WeaponModel): void {
    const h = g.player.hands, w = h.weapon!, P = m.parts, t = h.t, cyc = clamp01(h.sinceShot / 0.075), slam = cyc < 1 ? Math.sin(cyc * Math.PI) : 0;
    const r = w.def.reload, bolt = h.state === 'reload' && h.seq?.bolt !== undefined ? h.seq.bolt : h.state === 'chamber' ? h.dur * 0.45 : -1;
    const pull = bolt > 0 ? ramp(t, bolt - 0.16, bolt - 0.03) * (1 - ramp(t, bolt, bolt + 0.05)) : 0;
    const open = r.type === 'magazine' && !w.chambered && !(w.mag && w.mag.rounds > 0 && h.state !== 'reload' && h.state !== 'chamber') && !(bolt > 0 && t > bolt) ? 1 : 0;
    const travel = w.def.kind === 'pistol' ? 0.03 : 0.042, o = Math.max(slam, open * 0.85, pull) * travel;
    if (P.bolt) P.bolt.position.z = w.def.reload.type === 'tube' ? this.stroke(h.pump, r) * 0.05 : o;
    if (P.slide) P.slide.position.z = o;
    if (P.handle) P.handle.position.z = Math.max(pull, 0) * 0.07;
    if (P.pump) P.pump.position.z = this.stroke(h.pump, r) * 0.085;
    if (P.mag) {
      const s = h.seq; P.mag.position.set(0, 0, 0); P.mag.quaternion.identity(); P.mag.visible = !!w.mag;
      if (h.state === 'reload' && s && (t > s.magOut - 0.02 && t < s.magIn)) {
        // The magazine travels with the left hand, out of the well and back in.
        const mid = (s.magOut + s.magIn) / 2, out = t < mid, d = out ? ramp(t, s.magOut, s.magOut + 0.3) : 1 - ramp(t, s.magIn - 0.4, s.magIn);
        P.mag.visible = d < 0.97; P.mag.position.copy(this.magPath(m, d));
      } else if (h.state === 'check') { const d = ramp(t, 0.3, 0.6) * (1 - ramp(t, h.dur - 0.55, h.dur - 0.32)); P.mag.position.set(0, -0.075 * d, 0.01 * d); }
    }
    if (P.shell) P.shell.visible = false;
  }
  private stroke(pump: number, r: { type: string; pump?: number }): number { if (pump < 0 || r.type !== 'tube') return 0; const q = pump / (r.pump ?? 0.5); return q < 0.45 ? smooth(q / 0.3) : 1 - smooth((q - 0.45) / 0.25); }

  /** Offset of the magazine from its seat, `d` going from seated (0) to pouch (1), in weapon space. */
  private magPath(m: WeaponModel, d: number): Vector3 {
    const seat = m.magHold.pos, pouch = POUCH.pos.clone().sub(this.gun.position).applyQuaternion(this.gun.quaternion.clone().invert());
    const drop = new Vector3(0, -0.13, 0.02), a = clamp01(d / 0.4), b = smooth((d - 0.3) / 0.7);
    return drop.multiplyScalar(smooth(a)).lerp(pouch.sub(seat), b);
  }

  private poseHands(g: GameSim, m: WeaponModel | null): void {
    const h = g.player.hands, w = h.weapon, t = h.t;
    const toCam = (q: Hold): Hold => ({ pos: q.pos.clone().applyQuaternion(this.gun.quaternion).add(this.gun.position), quat: this.gun.quaternion.clone().multiply(q.quat) });
    const blend = (a: Hold, b: Hold, k: number, arc = 0): Hold => ({ pos: a.pos.clone().lerp(b.pos, k).add(new Vector3(-arc * 0.6, -arc, 0).multiplyScalar(Math.sin(k * Math.PI))), quat: a.quat.clone().slerp(b.quat, k) });
    this.roll.visible = this.injector.visible = false;
    if (h.state === 'use' && h.using) { this.poseMedical(h.using.kind, t, h.dur); return; }
    if (!m || !w) { for (const a of [this.arms.r, this.arms.l]) this.place(a, { pos: new Vector3(a.left ? -0.2 : 0.2, -0.6, -0.1), quat: new Quaternion() }); return; }
    const right = toCam(m.right);
    const gripLocal: Hold = { pos: m.left.pos.clone(), quat: m.left.quat }; if (m.parts.pump) gripLocal.pos.z += m.parts.pump.position.z;
    let left = toCam(gripLocal);
    const mag = toCam(m.magHold), bolt = toCam({ pos: m.boltHold.pos.clone().add(new Vector3(0, 0, m.parts.handle ? m.parts.handle.position.z : m.parts.slide ? m.parts.slide.position.z : 0)), quat: m.boltHold.quat });
    if (h.state === 'reload' && h.seq) {
      const s = h.seq;
      if (t < s.magOut) left = blend(left, mag, ramp(t, 0.04, s.magOut - 0.06), 0.03);
      else if (t < s.magIn) {
        const mid = (s.magOut + s.magIn) / 2, d = t < mid ? ramp(t, s.magOut, s.magOut + 0.3) : 1 - ramp(t, s.magIn - 0.4, s.magIn);
        const p = m.magHold.pos.clone().add(this.magPath(m, d)); left = { pos: p.applyQuaternion(this.gun.quaternion).add(this.gun.position), quat: mag.quat.clone().slerp(POUCH.quat, smooth(d)) };
      } else if (s.bolt !== undefined) left = t < s.bolt ? blend(mag, bolt, ramp(t, s.magIn + 0.08, s.bolt - 0.17), 0.05) : blend(bolt, left, ramp(t, s.bolt + 0.05, h.dur - 0.05), 0.03);
      else left = blend(mag, left, ramp(t, s.magIn + 0.08, h.dur - 0.05), 0.03);
    } else if (h.state === 'chamber') left = t < h.dur * 0.45 ? blend(left, bolt, ramp(t, 0, h.dur * 0.28), 0.04) : blend(bolt, left, ramp(t, h.dur * 0.55, h.dur * 0.95), 0.03);
    else if (h.state === 'check') { const q = { pos: mag.pos.clone(), quat: mag.quat }; if (m.parts.mag) q.pos.add(m.parts.mag.position.clone().applyQuaternion(this.gun.quaternion)); left = t < h.dur / 2 ? blend(left, q, ramp(t, 0.05, 0.3), 0.03) : blend(q, left, ramp(t, h.dur - 0.32, h.dur - 0.02), 0.02); }
    else if (h.state === 'shellStart') left = blend(left, POUCH, ramp(t, 0.05, h.dur));
    else if (h.state === 'shell') {
      const q = t / h.dur, port = { pos: mag.pos.clone(), quat: mag.quat };
      left = q < 0.62 ? blend(POUCH, port, ramp(q, 0.08, 0.6)) : blend(port, POUCH, ramp(q, 0.68, 1));
      const S = m.parts.shell;
      if (S) { S.visible = q > 0.1 && q < 0.64; if (S.visible) { const inv = this.gun.quaternion.clone().invert(); S.position.copy(left.pos).sub(this.gun.position).applyQuaternion(inv).add(new Vector3(0, 0.026, -0.03 - ramp(q, 0.5, 0.63) * 0.03)); } }
    } else if (h.state === 'shellEnd') left = blend(POUCH, left, ramp(t, 0, h.dur));
    this.place(this.arms.r, right); this.place(this.arms.l, left);
  }

  /** Bandaging the left forearm, or an injector into it. */
  private poseMedical(item: 'bandage' | 'medkit' | 'food', t: number, dur: number): void {
    const up = ramp(t, 0.12, 0.45) * (1 - ramp(t, dur - 0.35, dur)), y = lerp(-0.45, item === 'bandage' ? -0.055 : -0.115, up);
    const left: Hold = { pos: new Vector3(0.05, y, -0.33), quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -1.25).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5)) };
    const target = new Vector3(-0.045, y - 0.005, -0.285);
    let p: Vector3;
    if (item === 'bandage') {
      const a = t * 7.2, wind = ramp(t, 0.45, 0.7) * (1 - ramp(t, dur - 0.5, dur - 0.3));
      p = target.clone().add(new Vector3(0.015 + Math.sin(t * 1.6) * 0.022, Math.cos(a) * 0.062 * wind + 0.03, Math.sin(a) * 0.055 * wind + 0.02));
      this.roll.visible = up > 0.05; this.roll.position.copy(p); this.roll.rotation.set(-a, 0.3, 0);
    } else if (item === 'food') {
      // Something small brought to the mouth a few times.
      const bite = Math.max(0, Math.sin(t * 4.2)) * up; p = target.clone().add(new Vector3(0.03, 0.06 + bite * 0.07, 0.03 + bite * 0.06));
    } else {
      const press = ramp(t, 0.9, 1.15) * (1 - ramp(t, dur - 1, dur - 0.7));
      p = target.clone().add(new Vector3(0.05, 0.165 - press * 0.055, 0.03));
      this.injector.visible = up > 0.05; this.injector.position.copy(p).add(new Vector3(-0.004, -0.012, 0)); this.injector.rotation.set(0.1, 0, 0.25);
    }
    p.y -= (1 - up) * 0.35;
    this.place(this.arms.l, left);
    this.place(this.arms.r, { pos: p.add(new Vector3(0.012, 0.005, 0.012)), quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.4)) });
  }

  /** Puts a hand somewhere and solves the elbow. */
  private place(a: Arm, q: Hold): void {
    a.hand.position.copy(q.pos); a.hand.quaternion.copy(q.quat);
    const wrist = wristOffset(a.left, HAND_R).applyQuaternion(q.quat).add(q.pos), shoulder = a.left ? SHOULDER.l : SHOULDER.r;
    const d = wrist.clone().sub(shoulder), l = Math.min(d.length(), UPPER + FORE - 0.004), dir = d.clone().normalize();
    // When the reach is too long the shoulder follows, which nobody sees.
    const base = wrist.clone().addScaledVector(dir, -l), x = (l * l + UPPER * UPPER - FORE * FORE) / (2 * l), y = Math.sqrt(Math.max(0, UPPER * UPPER - x * x));
    const pole = new Vector3(a.left ? -0.55 : 0.6, -1, 0.25).addScaledVector(dir, -new Vector3(a.left ? -0.55 : 0.6, -1, 0.25).dot(dir)).normalize(), elbow = base.clone().addScaledVector(dir, x).addScaledVector(pole, y);
    aim(a.fore, elbow, wrist); aim(a.upper, base, elbow);
  }
}

const FWD = new Vector3(0, 0, -1);
function aim(o: Group, from: Vector3, to: Vector3): void { o.position.copy(from); o.quaternion.setFromUnitVectors(FWD, to.clone().sub(from).normalize()); }

/** Star-shaped burst drawn in the shader. */
export function flashMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; void main() { float r = length(vUv), a = atan(vUv.y, vUv.x);
      float star = pow(abs(cos(a * 2.5)), 7.0) * 0.75 + pow(abs(cos(a * 1.5 + 0.7)), 12.0) * 0.5, body = exp(-r * 6.5) * 2.4 + star * exp(-r * 4.2) * smoothstep(1.0, 0.25, r);
      gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.9, 0.65), clamp(body, 0.0, 1.0)) * body * 7.0, 1.0); }`,
  });
}
