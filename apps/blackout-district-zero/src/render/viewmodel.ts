import {
  AdditiveBlending, type Camera, Color, DirectionalLight, DoubleSide, Euler, Group, Mesh, type Material, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, ShaderMaterial, type Texture, Vector3,
} from 'three';
import { DEG, type Spring, type V3, clamp, clamp01, damp, lerp, ramp, smooth, spring, stepSpring } from '../core/math.ts';
import { type ConditionDef, SUNS } from '../data/conditions.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { GameSim } from '../sim/game.ts';
import type { WeaponItem } from '../sim/armoury.ts';
import type { Supply } from '../sim/handling.ts';
import { SIGHT } from '../sim/collision.ts';
import { type Shared, finish } from './materials.ts';
import { type Fittings, buildFittings } from './attachments.ts';
import { type ArmsRig, type Grip, type HoldSpec, mixGrip, moveGrip } from './arms.ts';
import { type Holds, type ViewWeapon, buildWeapon } from './weapons.ts';
import { Kit } from './kit.ts';
import { HandsRig } from './rig.ts';

/** Where spare magazines and shells come from, in camera space, and how far a hand has turned by the time it is there. */
const POUCH = new Vector3(-0.17, -0.42, -0.14), POUCH_TURN = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.55), NONE = new Quaternion();
const turn = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

const rod = (r: number, h: number): HoldSpec['around'] => [{ rod: [new Vector3(0, -h / 2, 0), new Vector3(0, h / 2, 0)], r }];
/** Hands that hold no weapon. Items stand upright around the origin; the roll lies along X. */
const LOOSE = {
  roll: { at: [0.03, 0.03, 0.032], palm: [-0.25, -0.72, -0.62], fingers: [-0.8, -0.1, -0.5], around: [{ rod: [new Vector3(-0.025, 0, 0), new Vector3(0.025, 0, 0)], r: 0.026 }], thumb: 'wrap' },
  injector: { at: [0.016, 0.022, -0.001], palm: [-0.6, 0, 0.8], fingers: [-0.8, 0, -0.6], around: rod(0.012, 0.16), thumb: 'under' },
  bar: { at: [0.017, -0.03, 0.014], palm: [-1, 0, 0], fingers: [0, 0, -1], around: [{ box: [0, 0, 0], half: [0.017, 0.055, 0.009] }], thumb: 'wrap' },
  tin: { at: [0.033, -0.012, 0.012], palm: [-1, 0, 0], fingers: [0, 0, -1], around: rod(0.033, 0.11), thumb: 'wrap' },
  down: { at: [0, 0, 0], palm: [0, -0.9, -0.3], fingers: [0.92, 0.12, -0.38], around: [], thumb: 'under', loose: [22, 34, 20] },
  up: { at: [0, 0, 0], palm: [0.05, 0.8, 0.6], fingers: [0.92, 0.12, -0.38], around: [], thumb: 'under', loose: [18, 30, 18] },
} satisfies Record<string, HoldSpec>;

/** First-person arms and weapon, drawn over the world with their own field of view. */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.012, 6);
  /** Muzzle and ejection port in world space, for effects. */
  readonly muzzle = new Vector3(); readonly eject = new Vector3();
  swayScale = 1;
  private root = new Group(); private gun = new Group();
  private models = new Map<WeaponId, ViewWeapon>();
  private current: ViewWeapon | null = null;
  /** What is fitted to each weapon as it was last seen, and the weapon's own measures. */
  private fitted = new Map<WeaponId, { key: string; plain: ViewWeapon; now: Fittings }>();
  private arms: ArmsRig; private grips = new Map<WeaponId, { [K in keyof Holds]: Grip }>(); private loose: Record<keyof typeof LOOSE, Grip>;
  private mats: ReturnType<typeof finish>[] = [];
  private sun = new DirectionalLight(0xffffff, 1); private flashLight = new PointLight(0xffb066, 0, 2.5, 1.6);
  private flash: Mesh; private flashT = 0; private flashSize = 0.2; private aimed = 0;
  /** The Vesk-9 with recorded movements. It brings its own arms; `arms` hold everything else. */
  private rig: HandsRig;
  private roll: Group; private wrap: Group; private injector: Group; private meals: { ration: Group; peaches: Group; cola: Group };
  private kickZ: Spring = spring(); private kickUp: Spring = spring(); private kickRoll: Spring = spring(); private bump: Spring = spring(); private dip: Spring = spring();
  private lagX: Spring = spring(); private lagY: Spring = spring();
  private dim = 1; private sprint = 0; private tilt = 0; private moving = 0; private shots = 0; private sunSeen = 1; private side = 0; private low = 0;
  private light = new Color(); private shared: Shared; private sunPower = 0; private sunDir: V3 = { x: 0, y: -1, z: 0 };

  constructor(shared: Shared) {
    this.shared = shared;
    this.scene.add(this.root, this.sun, this.sun.target);
    this.root.add(this.gun, this.flashLight);
    this.rig = new HandsRig(shared); this.arms = HandsRig.arms(this.rig.model.materials[0] as Material); this.arms.group.visible = false; this.root.add(this.arms.group); this.mats.push(this.rig.model.materials[0]);
    this.flash = new Mesh(new PlaneGeometry(1, 1), flashMaterial());
    this.flash.visible = false; this.flash.frustumCulled = false; this.root.add(this.flash);
    this.roll = this.item((k) => { k.cyl('matte', 0xcfcabb, [0, 0, 0], 0.026, 0.05, 18, [0, 0, Math.PI / 2]); k.cyl('matte', 0x9e2a22, [0, 0, 0], 0.0265, 0.01, 18, [0, 0, Math.PI / 2]); });
    // Bandage already on the arm, one unit long from the origin along Y.
    this.wrap = this.item((k) => { k.cyl('matte', 0xc6c1b1, [0, 0.5, 0], 1, 1, 22); });
    this.injector = this.item((k) => { k.cyl('matte', 0xb8542a, [0, 0.012, 0], 0.012, 0.125, 16); k.cyl('matte', 0x2c2e2f, [0, 0.078, 0], 0.0095, 0.012, 14); k.cyl('matte', 0xd2cfc4, [0, -0.062, 0], 0.0092, 0.03, 14); k.cyl('metal', 0x9a9d9e, [0, -0.085, 0], 0.0018, 0.02, 6); });
    const tin = (body: number, band: number) => (k: Kit): void => { k.cyl('metal', 0x8d9092, [0, 0, 0], 0.031, 0.112, 20); k.cyl('paint', body, [0, 0, 0], 0.033, 0.1, 20); k.cyl('paint', band, [0, 0.012, 0], 0.0333, 0.03, 20); };
    this.meals = { ration: this.item((k) => { k.bevel('paint', 0x5d6248, [0, -0.012, 0], [0.034, 0.086, 0.017], 0.003); k.bevel('matte', 0x6b4a2c, [0, 0.036, 0], [0.028, 0.036, 0.012], 0.003); }), peaches: this.item(tin(0xb06a2a, 0xcfc3a0)), cola: this.item(tin(0x6e1f1b, 0xc9c4b6)) };
    const solve = (h: HoldSpec, left: boolean): Grip => this.arms.shape.solve(h, left);
    this.loose = { roll: solve(LOOSE.roll, false), injector: solve(LOOSE.injector, false), bar: solve(LOOSE.bar, false), tin: solve(LOOSE.tin, false), down: solve(LOOSE.down, true), up: solve(LOOSE.up, true) };
    for (const id of ['ar6', 'vesk9', 'brack12', 'tarnp9'] as const) {
      const m = id === 'vesk9' ? this.rig.model : buildWeapon(id, shared, false); m.root.visible = false; this.gun.add(m.root); this.models.set(id, m); this.fitted.set(id, { key: '', plain: { ...m }, now: { root: new Group(), materials: [] } });
      if (m.holds) { const h = m.holds; this.grips.set(id, { right: solve(h.right, false), left: solve(h.left, true), mag: h.mag && solve(h.mag, true), bolt: h.bolt && solve(h.bolt, true), shell: h.shell && solve(h.shell, true) }); }
    }
  }

  /** Hangs the right parts on a weapon, and moves its line of sight and muzzle to match. */
  private refit(w: WeaponItem, m: ViewWeapon): void {
    const f = this.fitted.get(w.def.id)!, key = Object.values(w.parts).join(); if (f.key === key) return;
    const on = m === this.rig.model ? this.rig.mount : m.root; on.remove(f.now.root);
    f.key = key; f.now = buildFittings(m === this.rig.model ? 'vesk9:hands' : w.def.id, w.parts, this.shared, true); on.add(f.now.root);
    m.sight = f.now.sight ?? f.plain.sight; m.relief = f.now.relief ?? f.plain.relief; m.muzzle = f.now.muzzle ?? f.plain.muzzle; m.materials = [...f.plain.materials, ...f.now.materials];
    if (m.parts.irons) m.parts.irons.visible = !f.now.sight;
  }

  /** Follows the weather the world is drawn with. */
  setCondition(c: ConditionDef, environment: Texture): void { this.scene.environment = environment; this.sun.color.setRGB(...c.direct.color); this.sunPower = c.sun ? c.direct.power : 0; if (c.sun) this.sunDir = SUNS[c.sun]; }

  /** Every object a first frame needs, so shaders compile during loading. */
  showAll(on: boolean): void { for (const m of this.models.values()) m.root.visible = on; for (const o of [this.roll, this.wrap, this.injector, ...Object.values(this.meals), this.flash, this.arms.group]) o.visible = on; if (!on) this.current = null; }

  private mesh(parts: ReturnType<Kit['build']>, into: Group): void {
    for (const [f, geo] of parts) { const mat = finish(f, 'object', this.shared, false); this.mats.push(mat); const m = new Mesh(geo, mat); m.frustumCulled = false; into.add(m); }
  }
  private item(fill: (k: Kit) => void): Group { const g = new Group(), k = new Kit(); fill(k); this.mesh(k.build(), g); g.visible = false; this.root.add(g); return g; }

  onShot(): void { this.flashT = 0.045; this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar(this.flashSize * this.dim * (0.8 + Math.random() * 0.45) * (1 - this.aimed * 0.35)); }
  /** Back to rest, for a new game. */
  reset(): void { this.shots = 0; this.flashT = 0; this.sprint = this.tilt = this.moving = this.low = 0; for (const s of [this.kickZ, this.kickUp, this.kickRoll, this.bump, this.dip, this.lagX, this.lagY]) s.x = s.v = 0; }
  /** Small knock used by reload clicks and landings. */
  knock(v: number): void { this.bump.v += v; }
  land(speed: number): void { this.dip.v -= speed * 0.16; }

  update(g: GameSim, world: Camera, worldFov: number, look: { x: number; y: number }, dt: number): void {
    const p = g.player, h = p.hands, w = h.weapon, t = h.t;
    const m = w ? this.models.get(w.def.id)! : null;
    if (w && m) { this.refit(w, m); const far = this.fitted.get(w.def.id)!.now.far; if (far) far.visible = g.player.hands.ads < 0.55; } this.dim = w?.parts.muzzle ? 0.3 : 1;
    if (m !== this.current) { if (this.current) this.current.root.visible = false; if (m && w) { m.root.visible = true; this.flashSize = { rifle: 0.24, smg: 0.17, shotgun: 0.34, pistol: 0.17 }[w.def.kind]; } this.current = m; }
    const rigged = !!m && m === this.rig.model;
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
    this.tilt = damp(this.tilt, (h.state === 'reload' && t < h.dur - 0.26) || h.state === 'chamber' || h.state === 'shell' || h.state === 'shellStart' ? 1 : 0, 9, dt);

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
        const q = this.tilt, tube = w.def.reload.type === 'tube', pistol = w.def.kind === 'pistol';
        pos.x -= (tube ? 0.035 : 0.045) * q; pos.y += (tube ? 0.075 : pistol ? 0.055 : 0.095) * q; pos.z += (pistol ? 0.02 : -0.01) * q; rz += (tube ? -0.8 : -0.42) * q; rx += (tube ? 0.34 : 0.3) * q; ry += (tube ? 0.3 : 0.2) * q;
      }
      // Aim offset: scaled so the sights sit exactly where the bullets go despite the different field of view.
      ry += p.aimYaw * ratio; rx += p.aimPitch * ratio;
      rot.setFromAxisAngle(new Vector3(0, 1, 0), ry).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rx)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz));
      // Turn around the eye when aiming and around the grip otherwise.
      const pivot = new Vector3(0, -0.02, 0.02).multiplyScalar(1 - ads).add(pos.clone().multiplyScalar(-ads));
      pos.add(pivot).sub(pivot.clone().applyQuaternion(rot));
    } else pos.y = -1;
    this.gun.position.copy(pos); this.gun.quaternion.copy(rot);
    if (rigged) this.rig.update(h, g.time, this.sprint, p.stride, ads, dt); else if (m && w) this.parts(g, m);
    for (const o of [this.roll, this.wrap, this.injector, ...Object.values(this.meals)]) o.visible = false;
    this.arms.group.visible = !!w && (!rigged || h.state === 'use'); if (this.arms.group.visible) this.poseHands(g, w!.def.id, m!);

    // Flash
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0 && !!m;
    this.flashLight.intensity = this.flash.visible ? 1.1 * this.dim : 0;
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
    const eye = g.player.eye(), [r, gg, b] = g.light ? g.light.sample(eye) : [0.3, 0.3, 0.3], glow = g.player.torch && !g.player.beam ? 0.035 : 0, k = 1 - Math.exp(-7 * dt), s = this.sunDir;
    this.light.r += (r + glow - this.light.r) * k; this.light.g += (gg + glow - this.light.g) * k; this.light.b += (b + glow * 0.9 - this.light.b) * k;
    const back = { x: -s.x, y: -s.y, z: -s.z }, far = { x: eye.x + back.x * 80, y: eye.y + back.y * 80, z: eye.z + back.z * 80 };
    this.sunSeen = damp(this.sunSeen, g.world.clear(eye, far, SIGHT) ? 1 : 0, 9, dt);
    this.sun.intensity = this.sunPower * this.sunSeen; this.sun.position.set(back.x, back.y, back.z);
    for (const x of this.mats) x.baked.value.copy(this.light);
    if (this.current) for (const x of this.current.materials) x.baked.value.copy(this.light);
  }

  /** Bolt, slide, pump and magazine movement. */
  private parts(g: GameSim, m: ViewWeapon): void {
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
        P.mag.visible = d < 0.97; const at = this.magPath(w.def.id, d); P.mag.position.copy(at.pos); P.mag.quaternion.copy(at.quat);
      } else if (h.state === 'check') { const d = ramp(t, 0.3, 0.6) * (1 - ramp(t, h.dur - 0.55, h.dur - 0.32)); P.mag.position.set(0, -0.075 * d, 0.01 * d); }
    }
    if (P.shell) P.shell.visible = false;
  }
  private stroke(pump: number, r: { type: string; pump?: number }): number { if (pump < 0 || r.type !== 'tube') return 0; const q = pump / (r.pump ?? 0.5); return q < 0.45 ? smooth(q / 0.3) : 1 - smooth((q - 0.45) / 0.25); }

  /** Move of the magazine from its seat, `d` going from seated (0) to pouch (1), in weapon space. The hand makes the same move. */
  private magPath(id: WeaponId, d: number): { pos: Vector3; quat: Quaternion } {
    const seat = this.grips.get(id)!.mag!.pos, pouch = this.inGun(POUCH), quat = NONE.clone().slerp(POUCH_TURN, smooth(d));
    const off = new Vector3(0, -0.13, 0.02).multiplyScalar(smooth(clamp01(d / 0.4))).lerp(pouch.sub(seat), smooth((d - 0.3) / 0.7));
    return { pos: off.add(seat).sub(seat.clone().applyQuaternion(quat)), quat };
  }
  private inGun(p: Vector3): Vector3 { return p.clone().sub(this.gun.position).applyQuaternion(this.gun.quaternion.clone().invert()); }

  private poseHands(g: GameSim, id: WeaponId, m: ViewWeapon): void {
    const h = g.player.hands, t = h.t, G = this.grips.get(id), toCam = (q: Grip): Grip => moveGrip(q, this.gun.position, this.gun.quaternion);
    if (h.state === 'use' && h.using) { this.poseUse(h.using, t, h.dur, G ? { r: toCam(G.right), l: toCam(G.left) } : null); return; }
    if (!G) return;
    const blend = (a: Grip, b: Grip, k: number, arc = 0): Grip => { const q = mixGrip(a, b, k, 0.55); q.pos.add(new Vector3(-arc * 0.6, -arc, 0).multiplyScalar(Math.sin(k * Math.PI))); return q; };
    const slid = (q: Grip, z: number): Grip => ({ ...q, pos: q.pos.clone().add(new Vector3(0, 0, z)) });
    const hold = toCam(slid(G.left, m.parts.pump?.position.z ?? 0)); let left = hold;
    if (G.mag && G.bolt) {
      const mag = toCam(G.mag), bolt = toCam(slid(G.bolt, m.parts.handle?.position.z ?? m.parts.slide?.position.z ?? 0));
      if (h.state === 'reload' && h.seq) {
        const s = h.seq;
        if (t < s.magOut) left = blend(hold, mag, ramp(t, 0.04, s.magOut - 0.06), 0.03);
        else if (t < s.magIn) {
          const mid = (s.magOut + s.magIn) / 2, at = this.magPath(id, t < mid ? ramp(t, s.magOut, s.magOut + 0.3) : 1 - ramp(t, s.magIn - 0.4, s.magIn));
          left = toCam(moveGrip(G.mag, at.pos, at.quat));
        } else if (s.bolt !== undefined) left = t < s.bolt ? blend(mag, bolt, ramp(t, s.magIn + 0.08, s.bolt - 0.17), 0.05) : blend(bolt, hold, ramp(t, s.bolt + 0.05, h.dur - 0.05), 0.03);
        else left = blend(mag, hold, ramp(t, s.magIn + 0.08, h.dur - 0.05), 0.03);
      } else if (h.state === 'chamber') left = t < h.dur * 0.45 ? blend(hold, bolt, ramp(t, 0, h.dur * 0.28), 0.04) : blend(bolt, hold, ramp(t, h.dur * 0.55, h.dur * 0.95), 0.03);
      else if (h.state === 'check') { const q = toCam(m.parts.mag ? moveGrip(G.mag, m.parts.mag.position, NONE) : G.mag); left = t < h.dur / 2 ? blend(hold, q, ramp(t, 0.05, 0.3), 0.03) : blend(q, hold, ramp(t, h.dur - 0.32, h.dur - 0.02), 0.02); }
    }
    if (G.shell && (h.state === 'shellStart' || h.state === 'shell' || h.state === 'shellEnd')) {
      // A shell travels from the pouch to the port, and the hand with it.
      const pouch = { pos: this.inGun(POUCH), quat: POUCH_TURN }, port = { pos: new Vector3(0, -0.03, 0.012), quat: turn(0.12, 0, 0) }, q = h.state === 'shell' ? t / h.dur : 0;
      const k = q < 0.62 ? ramp(q, 0.06, 0.5) : 1 - ramp(q, 0.68, 1), push = ramp(q, 0.48, 0.63) * (1 - ramp(q, 0.66, 0.8));
      const pos = pouch.pos.clone().lerp(port.pos, k).add(new Vector3(0, 0.014 * push, -0.042 * push)), quat = pouch.quat.clone().slerp(port.quat, k), hand = toCam(moveGrip(G.shell, pos, quat));
      left = h.state === 'shellStart' ? blend(hold, hand, ramp(t, 0.05, h.dur)) : h.state === 'shellEnd' ? blend(hand, hold, ramp(t, 0, h.dur)) : hand;
      const S = m.parts.shell; if (S && h.state === 'shell') { S.visible = q > 0.08 && q < 0.63; S.position.copy(pos); S.quaternion.copy(quat); }
    }
    this.arms.place(false, toCam(G.right)); this.arms.place(true, left);
  }

  /** Bandaging the left forearm, an injector into it, or something to eat. `from` is where the hands were on the weapon. */
  private poseUse(using: { kind: Supply; id: string }, t: number, dur: number, from: { r: Grip; l: Grip } | null): void {
    const up = ramp(t, 0.12, 0.45) * (1 - ramp(t, dur - 0.35, dur)), low = (1 - up) * 0.4, start = ramp(t, 0.02, 0.32);
    const put = (left: boolean, g: Grip): { elbow: Vector3; wrist: Vector3 } => { const f = left ? from?.l : from?.r; return this.arms.place(left, f && start < 1 ? mixGrip(f, g, start) : g); };
    const show = (o: Group, pos: Vector3, quat: Quaternion): void => { o.visible = up > 0.05; o.position.copy(pos); o.quaternion.copy(quat); };
    if (using.kind === 'food') {
      // Brought to the mouth a few times. The other hand stays down.
      const bite = Math.max(0, Math.sin(t * 4.2)) * up, bar = using.id === 'ration', tip = bar ? 0.5 : 1.0;
      const pos = new Vector3(0.07 - bite * 0.05, -0.15 - low + bite * 0.045, -0.33 + bite * 0.13), quat = turn(0.15 + bite * tip, 0.35, 0.12);
      show(this.meals[using.id as keyof ViewModel['meals']] ?? this.meals.ration, pos, quat); put(false, moveGrip(bar ? this.loose.bar : this.loose.tin, pos, quat)); put(true, moveGrip(this.loose.down, new Vector3(-0.16, -0.5, -0.2), NONE)); return;
    }
    const bandage = using.kind === 'bandage', arm = put(true, moveGrip(bandage ? this.loose.down : this.loose.up, new Vector3(bandage ? 0.09 : 0.12, (bandage ? -0.11 : -0.125) - low, bandage ? -0.46 : -0.5), turn(0, 0, 0.1)));
    const along = arm.wrist.clone().sub(arm.elbow).normalize(), lie = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along);
    if (bandage) {
      // Round and round the forearm, moving up it, with the wrapped part growing behind the roll.
      const wind = ramp(t, 0.45, 0.7) * (1 - ramp(t, dur - 0.5, dur - 0.3)), done = clamp01((t - 0.55) / Math.max(0.1, dur - 1.1)), a = t * 7.2, end = arm.wrist.clone().addScaledVector(along, -0.05 - done * 0.07);
      const side = new Vector3(0, 1, 0).addScaledVector(along, -along.y).normalize(), out = along.clone().cross(side), pos = end.clone().addScaledVector(side, 0.02 + 0.066 * lerp(1, Math.cos(a), wind)).addScaledVector(out, 0.03 + Math.sin(a) * 0.055 * wind);
      if (done > 0) { this.wrap.visible = true; this.wrap.position.copy(end); this.wrap.quaternion.copy(lie); this.wrap.scale.set(0.063, arm.wrist.distanceTo(end) - 0.045, 0.063); }
      show(this.roll, pos, turn(-a, 0, 0).premultiply(new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), along))); put(false, moveGrip(this.loose.roll, pos, NONE));
    } else {
      const press = ramp(t, 0.9, 1.15) * (1 - ramp(t, dur - 1, dur - 0.7)), quat = turn(0.1, 0.25, 0.3), axis = new Vector3(0, 1, 0).applyQuaternion(quat), skin = arm.wrist.clone().addScaledVector(along, -0.09).addScaledVector(axis, 0.052);
      const pos = skin.addScaledVector(axis, 0.085 + (1 - press) * 0.07); show(this.injector, pos, quat); put(false, moveGrip(this.loose.injector, pos, quat));
    }
  }
}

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
