// The game on top of the world: what mode the player is in, the missions, pickups, landing and taking
// off, the pilot on foot, checkpoints and soft fails, saving, and the finale.
//
// Modes:
//   title    the glider circles the outpost under the title screen
//   walk     on foot (the glider parked nearby)
//   ground   sitting in the glider on the ground (rolling or stopped), or on the launch rail
//   rail     the launch run down the outpost's rail
//   landing  a guided approach to a landing pad (E near a pad)
//   fly      flying
//   respawn  fading out and back in at the last checkpoint
//   finale   the beacon lights; the camera is the game's
import { Vector3 } from 'three';
import { smoothstep } from '../core/rng.js';
import { DECK } from '../world/layout.js';
import { CREDITS, LINES, MESSAGES, RECORDINGS, UPGRADES, VOICE } from './story.js';
import { buildMissions, Missions } from './missions.js';
import { buildProp, Fragment, Glint, PadLights, Rings, wreckOf } from './props.js';
import { overlaps, Walker } from '../player/walker.js';
import { Finale } from './finale.js';
import { Save } from '../save.js';

const GROUND_H = 0.5;          // the glider's fuselage axis above the ground when it sits on it
const UP = new Vector3(0, 1, 0);
const yawToward = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const fwdOf = (yaw, out = new Vector3()) => out.set(-Math.sin(yaw), 0, -Math.cos(yaw));
const rightOf = (yaw, out = new Vector3()) => out.set(Math.cos(yaw), 0, -Math.sin(yaw));
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const key = (k) => `<kbd>${k}</kbd>`;

export class Game {
  constructor(o) {
    Object.assign(this, {
      scene: o.scene, camera: o.camera, atmo: o.atmo, world: o.world, weather: o.weather, air: o.air,
      flight: o.flight, glider: o.glider, flightCam: o.flightCam, input: o.input, hud: o.hud, menus: o.menus,
      glowSprite: o.glowSprite, settings: o.settings,
    });
    const { world, atmo, scene, glowSprite } = this;
    const S = world.sites;

    this.mode = 'title';
    this.paused = false;
    this.flags = new Set();
    this.found = new Set();
    this.upgrades = new Set();
    this.frags = [false, false, false];
    this.placed = false;
    this.complete = false;
    this.checkpoint = 'start';
    this.noSave = false;
    this.onRail = false;
    this.player = new Vector3();
    this.sinceTakeoff = 99;
    this.takeoffT = 0;
    this.landing = null;
    this.respawnT = -1;
    this.revealPoint = new Vector3(DECK.hole.x, DECK.y - 10, DECK.hole.z);
    this.controls = { pitch: 0, roll: 0, boost: false, brake: false };
    this.listeners = {};
    this.titleAngle = 0.6;
    this._v = new Vector3();
    this._w = new Vector3();
    this._hand = new Vector3();
    this._near = [];
    this._trees = [];
    this.lastPrompt = '';

    // --- the pilot, the course, the pads, the fragments ------------------------------------------------
    this.walker = new Walker(atmo);
    scene.add(this.walker.group);
    this.pads = world.pads;
    this.padLights = this.pads.map((p) => {
      const l = new PadLights(p, world, glowSprite);
      scene.add(l.group);
      return l;
    });
    const stream = (id) => this.air.streams.find((s) => s.id === id);
    this.rings = new Rings(atmo, stream('first'));
    this.rings.group.visible = false;
    scene.add(this.rings.group);

    this.items = [];
    this.glints = [];
    const plinth = this.prop('plinth', S.frag2, world.observatory.island.rotation);
    this.fragments = [
      new Fragment(atmo, glowSprite, S.fragment1, { size: 1.4 }),
      new Fragment(atmo, glowSprite, S.frag2.clone().add(new Vector3(0, plinth.top + 0.75, 0)), { size: 0.4, pillar: 80 }),
      new Fragment(atmo, glowSprite, S.fragment3, { size: 1.4 }),
    ];
    for (const f of this.fragments) scene.add(f.group);
    world.solids.push({ x: S.frag2.x, z: S.frag2.z, y: S.frag2.y, r: 0.6 });

    // --- things to use on foot ---------------------------------------------------------------------------
    const item = (o) => {
      const it = { r: 2.4, active: () => true, ...o };
      if (o.glintAt) {
        it.glint = new Glint(glowSprite, o.glintAt);
        scene.add(it.glint.sprite);
        this.glints.push(it.glint);
      }
      this.items.push(it);
      return it;
    };
    const rot = (lm) => lm.island.rotation;
    item({
      id: 'radio', pos: S.radio, glintAt: S.radio.clone().add(new Vector3(0, 1.7, 1.4)),
      prompt: 'Listen to the radio', active: () => !this.flags.has('radio'),
      use: () => { this.flags.add('radio'); this.say(LINES.radio); this.save(); },
    });
    const PROP_SOLID = { bench: [1.25, 0.5], papers: [0.65, 0.45], musicbox: [0.5, 0.4], stand: 0.3 };
    const recording = (id, kind, at, yaw, glintUp = 0.3, offset = null) => {
      const p = this.prop(kind, offset ?? at, yaw);
      const size = PROP_SOLID[kind];
      if (Array.isArray(size)) world.solids.push({ x: at.x, z: at.z, y: at.y, hw: size[0], hd: size[1], ux: Math.cos(yaw), uz: -Math.sin(yaw) });
      else if (size) world.solids.push({ x: at.x, z: at.z, y: at.y, r: size });
      return item({
        id, pos: at, glintAt: (offset ?? at).clone().add(new Vector3(0, p.top + glintUp, 0)),
        prompt: kind === 'tin' ? 'Open the tin' : kind === 'stand' ? 'Read the note' : kind === 'papers' ? 'Play the recording' : 'Read',
        active: () => !this.found.has(id), use: () => this.findRecording(id),
      });
    };
    recording('journal', 'bench', S.bench, rot(world.outpost) + Math.PI / 2);
    recording('observatory', 'papers', S.obsLog, rot(world.observatory));
    recording('chimes', 'musicbox', S.chimeBox, rot(world.gardens));
    const crateTop = world.shelter.island.toWorld(6, 20).add(new Vector3(0, 1.4, 0));
    recording('shelter', 'tin', S.shelterTin, rot(world.shelter), 0.25, crateTop);
    recording('keeper', 'stand', S.keeper, rot(world.beacon) + Math.PI);
    const upgrade = (id, kind, at, yaw) => {
      const p = this.prop(kind, at, yaw);
      world.solids.push({ x: at.x, z: at.z, y: at.y, r: 0.75 });
      return item({
        id, pos: at, r: 2.6, glintAt: at.clone().add(new Vector3(0, p.top + 0.5, 0)),
        prompt: `Take the ${UPGRADES[id].title}`, active: () => !this.upgrades.has(id), use: () => this.takeUpgrade(id),
      });
    };
    upgrade('stabilisers', 'crate', S.obsCrate, rot(world.observatory) + 0.6);
    upgrade('wings', 'crate-wings', S.wingsCrate, rot(world.gardens) - 0.4);
    item({
      id: 'frag2', pos: S.frag2, r: 2.2, prompt: 'Take the sun fragment',
      active: () => !this.frags[1], use: () => this.takeFragment(1),
    });
    item({
      id: 'sockets', pos: S.sockets, r: 2.8,
      prompt: () => (this.frags.every(Boolean) ? 'Set the sun fragments in the sockets' : `The sockets  ${this.fragCount} / 3`),
      active: () => !this.placed,
      use: () => {
        if (this.frags.every(Boolean)) this.placeFragments();
        else this.hud.toast(MESSAGES.missing(this.fragCount));
      },
    });
    item({
      id: 'glider', pos: () => this.boardPoint(), r: 2.5, prompt: 'Climb into the glider',
      active: () => this.mode === 'walk', use: () => this.board(),
    });
    this.buildWreck();

    // --- checkpoints: safe air near each stage, facing on ------------------------------------------------
    const storm = stream('storm');
    const beacon = stream('beacon');
    const at = (s, f) => s.pts[Math.round(f * (s.pts.length - 1))];
    this.checkpoints = {
      start: { pos: new Vector3(6, 440, -150), toward: at(stream('first'), 0.25) },
      outpost: { pos: new Vector3(6, 440, -150), toward: at(stream('first'), 0.25) },
      arch: { pos: new Vector3(990, 470, -1660), toward: S.observatory },
      observatory: { pos: new Vector3(470, 590, -2330), toward: at(stream('observatory'), 0.1) },
      gardens: { pos: new Vector3(-780, 520, -3820), toward: at(stream('gale'), 0.3) },
      storm: { pos: new Vector3(-480, 430, -5050), toward: S.station },
      reveal: { pos: at(storm, 0.72).clone().add(new Vector3(0, 6, 0)), toward: at(storm, 1) },
      isles: { pos: at(beacon, 0.2).clone().add(new Vector3(0, 6, 0)), toward: at(beacon, 0.8) },
      free: { pos: new Vector3(660, 650, -7180), toward: S.beacon },
    };

    this.missions = new Missions(buildMissions(this));
    this.finale = new Finale({ atmo, world, weather: this.weather, glowSprite });
    scene.add(...this.finale.group);
    this.applySettings();
  }

  // --- small helpers ------------------------------------------------------------------------------------

  on(name, fn) { (this.listeners[name] ??= []).push(fn); }
  emit(name, data) { for (const fn of this.listeners[name] ?? []) fn(data); }

  get fragCount() { return this.frags.filter(Boolean).length; }
  padByName(name) { return this.pads.find((p) => p.name === name); }
  nearXZ(p, r) { return Math.hypot(this.player.x - p.x, this.player.z - p.z) < r; }
  inStream(id) {
    const i = this.air.info;
    return i.stream > 0.3 && this.air.streams[i.streamIndex]?.id === id;
  }
  say(lines, who = VOICE) { if (lines) this.hud.say(lines, who); }

  prop(kind, at, yaw) {
    const p = buildProp(kind, this.world.M, this.atmo);
    p.group.position.copy(at);
    p.group.rotation.y = yaw;
    this.scene.add(p.group);
    return p;
  }

  /** The hidden wreck: a weathered copy of the glider nose-down on an island off the route, with the
   * thermal vanes in a crate beside it. */
  buildWreck() {
    const isl = this.world.wreckIsle;
    if (!isl) return;
    const R = isl.radius;
    let best = isl.toWorld(0, 0), bestD = -1;
    for (const [lx, lz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.25, 0.25], [-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25]]) {
      const p = isl.toWorld(lx * R, lz * R);
      const trees = this.world.treesNear(p.x, p.z, this._trees);
      const d = trees.reduce((m, t) => Math.min(m, Math.hypot(t.x - p.x, t.z - p.z)), 99);
      if (d > bestD) { bestD = d; best = p; }
    }
    const w = wreckOf(this.glider.group, this.atmo);
    const yaw = isl.rotation + 1.1;
    w.position.copy(best).add(new Vector3(0, 0.35, 0));
    w.rotation.set(-0.2, yaw, 0.3, 'YXZ');
    this.scene.add(w);
    const ux = Math.cos(yaw), uz = -Math.sin(yaw);
    this.world.solids.push(
      { x: best.x, z: best.z, y: best.y, hw: 6.6, hd: 0.6, ux, uz },
      { x: best.x + Math.sin(yaw) * 0.7, z: best.z + Math.cos(yaw) * 0.7, y: best.y, hw: 0.5, hd: 3.6, ux, uz },
    );
    const nose = best.clone().addScaledVector(fwdOf(yaw), 3.4);
    const g = this.world.groundAt(nose.x, nose.z, best.y + 3);
    if (g) nose.y = g.y;
    this.items.push({
      id: 'wreck', pos: nose, r: 2.6, prompt: 'Look inside the canopy',
      active: () => !this.found.has('wreck'), use: () => this.findRecording('wreck'),
      glint: this.addGlint(best.clone().add(new Vector3(0, 1.6, 0)).addScaledVector(fwdOf(yaw), 1.5)),
    });
    const cratePos = best.clone().addScaledVector(rightOf(yaw), -8.2);
    const cg = this.world.groundAt(cratePos.x, cratePos.z, best.y + 3);
    if (cg) {
      cratePos.y = cg.y;
      const p = this.prop('crate-vanes', cratePos, yaw);
      this.world.solids.push({ x: cratePos.x, z: cratePos.z, y: cratePos.y, r: 0.75 });
      this.items.push({
        id: 'vanes', pos: cratePos, r: 2.6, prompt: `Take the ${UPGRADES.vanes.title}`,
        active: () => !this.upgrades.has('vanes'), use: () => this.takeUpgrade('vanes'),
        glint: this.addGlint(cratePos.clone().add(new Vector3(0, p.top + 0.5, 0))),
      });
    }
    this.wreck = { position: best, island: isl };
  }

  addGlint(at) {
    const g = new Glint(this.glowSprite, at);
    this.scene.add(g.sprite);
    this.glints.push(g);
    return g;
  }

  /** Where to stand to climb in: beside the cockpit. */
  boardPoint(out = new Vector3()) {
    return out.copy(this.flight.position).addScaledVector(fwdOf(this.flight.yaw, this._w), 1.7);
  }

  cockpit(out = new Vector3()) {
    return out.copy(this.flight.position).addScaledVector(this.flight.forward, 1.5).add(new Vector3(0, 0.3, 0));
  }

  /** The parked glider as boxes: wing, fuselage, tailplane. */
  gliderSolids() {
    const f = this.flight, p = f.position;
    const ux = Math.cos(f.yaw), uz = -Math.sin(f.yaw);
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    const at = (k) => ({ x: p.x + fx * k, z: p.z + fz * k, y: p.y });
    return [
      { ...at(0.25), hw: 6.7, hd: 0.55, ux, uz },
      { ...at(-0.7), hw: 0.5, hd: 3.6, ux, uz },
      { ...at(-3.8), hw: 1.6, hd: 0.35, ux, uz },
    ];
  }

  solidsNear(p, withGlider = false) {
    const out = this._near;
    out.length = 0;
    for (const s of this.world.solids) if (Math.abs(s.x - p.x) < 90 && Math.abs(s.z - p.z) < 90) out.push(s);
    for (const t of this.world.treesNear(p.x, p.z, this._trees)) out.push(t);
    if (withGlider) out.push(...this.gliderSolids());
    return out;
  }

  /** Something solid in the glider's way at (x, z)? Checks the nose and along the wings. */
  gliderBlocked(x, y, z, yaw) {
    const solids = this.solidsNear(this._v.set(x, y, z));
    const f = fwdOf(yaw), r = rightOf(yaw, this._w);
    for (const [a, b] of [[2.9, 0], [0, 6.4], [0, -6.4], [-0.25, 3.4], [-0.25, -3.4]]) {
      if (overlaps(x + f.x * a + r.x * b, y, z + f.z * a + r.z * b, 0.3, solids)) return true;
    }
    return false;
  }

  // --- settings --------------------------------------------------------------------------------------------

  applySettings() {
    const s = this.settings;
    this.input.invertPitch = !!s.invertPitch;
    this.input.invertY = !!s.invertY;
    this.input.sensitivity = s.sensitivity;
    this.flightCam.baseFov = s.fov;
    this.flightCam.shakeEnabled = !!s.shake;
  }

  // --- starting ---------------------------------------------------------------------------------------------

  /** A new journey: wake at the outpost, the glider on the rail. */
  startNew({ keepSave = false } = {}) {
    if (!keepSave) Save.clear();
    this.missions.set(0, 0);
    this.checkpoint = 'start';
    this.atmo.t = this.weather.skyTarget = 0.04;
    this.parkOnRail();
    const S = this.world.sites;
    this.walker.place(S.wake, yawToward(S.wake, S.radio));
    this.mode = 'walk';
    this.flightCam.mode = 'chase';
    this.hud.card('01', 'The Departure');
    this.save();
  }

  parkOnRail() {
    const S = this.world.sites;
    const yaw = yawToward(S.railStart, S.railEnd);
    this.flight.reset(S.railStart.clone().add(new Vector3(0, GROUND_H, 0)), yaw, 0, 0);
    this.flight.velocity.set(0, 0, 0);
    this.onRail = true;
    this.glider.setPilot(false);
  }

  /** Continue from the save. */
  restore(s) {
    this.flags = new Set(s.flags ?? []);
    this.found = new Set(s.found ?? []);
    this.upgrades = new Set(s.upgrades ?? []);
    this.frags = (s.frags ?? [false, false, false]).slice(0, 3);
    this.placed = !!s.placed;
    this.complete = !!s.complete;
    this.checkpoint = s.checkpoint ?? 'start';
    this.applyUpgrades();
    this.frags.forEach((on, i) => { if (on) this.fragments[i].hide(); });
    this.glider.fragments = this.placed ? 0 : this.fragCount;
    this.missions.set(s.complete ? 99 : (s.mission ?? 0), s.step ?? 0);
    if ((s.mission ?? 0) > 1 || this.flags.has('rings')) this.rings.clear();
    if (typeof s.skyT === 'number') this.atmo.t = this.weather.skyTarget = s.skyT;
    if (this.complete) this.finale.restore(this.scene);
    if (this.checkpoint === 'start' && !this.flags.has('launched')) {
      this.parkOnRail();
      const S = this.world.sites;
      this.walker.place(S.wake, yawToward(S.wake, S.radio));
      this.mode = 'walk';
    } else {
      this.placeAtCheckpoint(this.checkpoint);
      this.mode = 'fly';
    }
    this.flightCam.mode = 'chase';
    this.weather.snap(this.player.copy(this.flight.position), { t: true });
    const m = this.missions.mission;
    this.hud.card(m ? m.num : '', m ? m.title : 'Free Flight');
  }

  /** ?mission=N: jump to the start of mission N with everything before it done (testing; never saved). */
  debugMission(n) {
    this.noSave = true;
    const S = this.world.sites;
    if (n >= 1) ['radio', 'boarded', 'launched'].forEach((f) => this.flags.add(f));
    if (n >= 2) { this.frags[0] = true; this.rings.clear(); }
    if (n >= 3) { this.frags[1] = true; this.flags.add('landed:observatory'); }
    if (n >= 5) this.frags[2] = true;
    this.frags.forEach((on, i) => { if (on) this.fragments[i].hide(); });
    this.glider.fragments = this.fragCount;
    this.missions.set(n, 0);
    if (n === 0) {
      this.startNew({ keepSave: true });
      return;
    }
    this.checkpoint = this.missions.mission?.checkpoint ?? 'outpost';
    this.placeAtCheckpoint(this.checkpoint);
    this.mode = 'fly';
    this.flightCam.mode = 'chase';
    this.weather.snap(this.flight.position, {});
    void S;
  }

  /** ?walk=<pad>: on foot at a landing pad (testing; never saved). */
  debugWalk(name) {
    this.noSave = true;
    const pad = this.padByName(name) ?? this.pads[0];
    const stage = { observatory: [2, 1], gardens: [3, 1], shelter: [4, 1], beacon: [5, 3] }[pad.name] ?? [2, 1];
    ['radio', 'boarded', 'launched'].forEach((f) => this.flags.add(f));
    this.rings.clear();
    const have = { observatory: 1, gardens: 2, shelter: 2, beacon: 3 }[pad.name] ?? 1;
    for (let i = 0; i < have; i++) { this.frags[i] = true; this.fragments[i].hide(); }
    this.glider.fragments = this.fragCount;
    this.missions.set(stage[0], stage[1]);
    this.flags.add(`landed:${pad.name}`);
    const stop = pad.stop.clone();
    this.flight.reset(stop.add(new Vector3(0, GROUND_H, 0)), Math.atan2(-pad.dir.x, -pad.dir.z), 0, 0);
    this.flight.velocity.set(0, 0, 0);
    this.mode = 'ground';
    this.climbOut();
    this.weather.snap(this.flight.position, {});
  }

  /** Testing starts that drop the glider in the air (?at=, ?stream=). */
  debugFly() {
    this.noSave = true;
    ['radio', 'boarded', 'launched'].forEach((f) => this.flags.add(f));
    this.missions.set(1, 0);
    this.mode = 'fly';
    this.flightCam.mode = 'chase';
  }

  // --- saving ---------------------------------------------------------------------------------------------

  snapshot() {
    return {
      mission: this.missions.finished ? 99 : this.missions.index, step: this.missions.step,
      flags: [...this.flags], found: [...this.found], upgrades: [...this.upgrades],
      frags: this.frags.slice(), placed: this.placed, complete: this.complete,
      checkpoint: this.checkpoint, skyT: this.weather.skyTarget,
    };
  }

  save() { if (!this.noSave) Save.store(this.snapshot()); }

  setCheckpoint(id) {
    if (!this.checkpoints[id]) return;
    this.checkpoint = id;
  }

  // --- story beats ----------------------------------------------------------------------------------------

  findRecording(id) {
    const r = RECORDINGS[id];
    this.found.add(id);
    this.hud.toast('Recording found', `${r.title}  ·  ${this.found.size} / ${Object.keys(RECORDINGS).length}`);
    this.say(r.lines, `RECORDING  ·  ${r.title.toUpperCase()}`);
    this.emit('recording', id);
    this.save();
  }

  takeUpgrade(id) {
    this.upgrades.add(id);
    this.applyUpgrades();
    this.hud.toast(`Upgrade: ${UPGRADES[id].title}`, UPGRADES[id].text);
    this.emit('upgrade', id);
    this.save();
  }

  applyUpgrades() {
    const u = this.upgrades;
    this.flight.upgrades.handling = u.has('stabilisers') ? 1.15 : 1;
    this.air.gustScale = u.has('stabilisers') ? 0.6 : 1;
    this.flight.upgrades.efficiency = u.has('wings') ? 1.12 : 1;
    this.flight.upgrades.thermal = u.has('vanes') ? 1.25 : 1;
  }

  takeFragment(i) {
    if (this.frags[i]) return;
    this.frags[i] = true;
    const onFoot = this.mode === 'walk';
    this.fragments[i].take(() => (onFoot ? this.walker.hands(this._hand) : this.cockpit(this._hand)));
    this.glider.fragments = this.fragCount;
    this.hud.toast('Sun fragment', `${this.fragCount} / 3`);
    if (i === 1) this.weather.foreshadow();
    this.emit('fragment', i);
    this.save();
  }

  placeFragments() {
    this.placed = true;
    this.glider.fragments = 0;
    this.mode = 'finale';
    this.finaleCam = null;
    this.creditsRolling = false;
    this.finale.start(this.scene);
    this.say(LINES.finale);
    this.emit('finale');
  }

  endFinale() {
    this.complete = true;
    this.mode = 'walk';
    this.walker.camPos = null;
    this.setCheckpoint('free');
    this.hud.card('', 'Free Flight');
    this.say(LINES.free);
    this.save();
  }

  // --- moving between modes ------------------------------------------------------------------------------

  board() {
    this.flags.add('boarded');
    this.mode = 'ground';
    this.walker.group.visible = false;
    this.glider.setPilot(true);
    // Blend the chase camera in from where the walking camera is.
    const fc = this.flightCam;
    fc.mode = 'chase';
    fc.first = false;
    fc.pos.copy(this.camera.position);
    this.camera.getWorldDirection(fc.target).multiplyScalar(20).add(this.camera.position);
    this.emit('board');
  }

  climbOut() {
    const f = this.flight, p = f.position;
    const fw = fwdOf(f.yaw), r = rightOf(f.yaw);
    const solids = this.solidsNear(p, true);
    for (const [a, b] of [[1.8, -1.7], [1.8, 1.7], [-2.2, -1.6], [-2.2, 1.6], [3.8, 0], [-5.2, 0]]) {
      const x = p.x + fw.x * a + r.x * b, z = p.z + fw.z * a + r.z * b;
      const g = this.world.groundAt(x, z, p.y + 2);
      if (!g || overlaps(x, g.y, z, 0.4, solids)) continue;
      this.walker.place(new Vector3(x, g.y, z), f.yaw);
      this.mode = 'walk';
      this.glider.setPilot(false);
      this.emit('climbOut');
      return true;
    }
    return false;
  }

  /** Picks a heading with room ahead: the current one if nothing solid is in the way. */
  clearHeading(p, yaw0) {
    // Buildings only: a wing brushing a pine on the way up is fine, flying into the dome is not.
    const solids = this.world.solids.filter((s) => Math.abs(s.x - p.x) < 90 && Math.abs(s.z - p.z) < 90);
    for (let k = 0; k <= 16; k++) {
      const yaw = yaw0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const f = fwdOf(yaw, this._w);
      let clear = true;
      for (let s = 4; s <= 48 && clear; s += 4) {
        if (overlaps(p.x + f.x * s, p.y, p.z + f.z * s, 6.5, solids)) clear = false;
      }
      if (clear) return yaw;
    }
    return yaw0;
  }

  takeOff() {
    const f = this.flight;
    const p = f.position.clone();
    const yaw = this.clearHeading(p, f.yaw);
    f.reset(p.add(new Vector3(0, 2.2, 0)), yaw, 30, 0.2);
    f.lift = 2.5;
    this.takeoffT = 1.4;
    this.sinceTakeoff = 0;
    this.mode = 'fly';
    this.flags.add('airborne');
    this.emit('takeoff');
  }

  startRail() {
    this.mode = 'rail';
    this.railS = 0;
    this.flight.speed = 0;
    this.emit('launch');
  }

  touchdown(speed) {
    const f = this.flight;
    f.speed = speed ?? f.speed;
    this.mode = 'ground';
    this.flightCam.shake = Math.max(this.flightCam.shake, 0.3);
    const S = this.world.sites;
    const sites = [['outpost', S.outpost], ['observatory', S.observatory], ['gardens', S.gardens], ['shelter', S.shelter], ['beacon', S.beacon], ['station', S.station]];
    for (const [name, at] of sites) {
      if (Math.hypot(at.x - f.position.x, at.z - f.position.z) < 140) {
        const first = !this.flags.has(`landed:${name}`);
        this.flags.add(`landed:${name}`);
        if (name === 'shelter') {
          this.setCheckpoint('storm');
          if (first) this.say(LINES.shelter);
        }
        if (name === 'observatory') this.setCheckpoint('observatory');
        break;
      }
    }
    this.emit('touchdown', f.speed);
    this.save();
  }

  respawn(reason) {
    if (this.mode === 'respawn') return;
    this.mode = 'respawn';
    this.respawnT = 0;
    this.respawned = false;
    this.hud.toast(reason === 'sea' ? MESSAGES.caught : MESSAGES.hard);
    fade(1, 0.7);
    this.emit('respawn', reason);
  }

  placeAtCheckpoint(id) {
    const c = this.checkpoints[id] ?? this.checkpoints.outpost;
    const f = this.flight;
    f.reset(c.pos, yawToward(c.pos, c.toward), 30, -0.02);
    f.lift = 5;
    f.charge = Math.max(f.charge, 0.5);
    f.frozen = false;
    this.onRail = false;
    this.sinceTakeoff = 0;
    this.glider.setPilot(true);
    this.walker.group.visible = false;
    this.glider.trails.points = [[], []];
    this.flightCam.snap();
  }

  // --- guided landing ----------------------------------------------------------------------------------------

  /** The pad you could land on from here, and whether you are set up for it. */
  padApproach() {
    const p = this.flight.position;
    let best = null;
    for (const pad of this.pads) {
      const dx = p.x - pad.touch.x, dz = p.z - pad.touch.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 340) continue;
      const h = p.y - pad.touch.y;
      const out = -(dx * pad.dir.x + dz * pad.dir.z);     // how far out along the approach line
      if (dx * this.flight.velocity.x + dz * this.flight.velocity.z > 0) continue;   // flying away from it
      const state = h < 3 ? 'low' : h > 25 + dist * 0.6 ? 'high' : (dist < 30 || out < dist * 0.4) ? 'align' : 'ok';
      if (!best || state === 'ok') best = { pad, state, dist };
      if (state === 'ok') break;
    }
    return best;
  }

  startLanding(pad) {
    const f = this.flight;
    const P0 = f.position.clone();
    const P3 = pad.touch.clone();
    const g = this.world.groundAt(P3.x, P3.z, P3.y + 3);
    P3.y = (g ? g.y : P3.y) + GROUND_H;
    const L = P0.distanceTo(P3);
    const dir = f.velocity.lengthSq() > 1 ? f.velocity.clone().normalize() : f.forward.clone();
    const P1 = P0.clone().addScaledVector(dir, L * 0.35);
    P1.y = Math.max(P1.y, P3.y + 6);
    const P2 = P3.clone().addScaledVector(pad.dir, -L * 0.4);
    P2.y = P3.y + Math.min(L * 0.05, 6);
    const v0 = Math.max(f.speed, 16);
    this.landing = { pad, P: [P0, P1, P2, P3], t: 0, T: Math.min(16, Math.max(3.5, L / ((v0 + 14) / 2))), v0 };
    this.mode = 'landing';
    this.emit('approach', pad.name);
  }

  updateLanding(dt) {
    const L = this.landing, f = this.flight;
    L.t = Math.min(1, L.t + dt / L.T);
    const u = 1 - Math.pow(1 - L.t, 1.35);
    const [a, b, c, d] = L.P;
    const iu = 1 - u;
    const pos = this._v.set(0, 0, 0)
      .addScaledVector(a, iu * iu * iu).addScaledVector(b, 3 * iu * iu * u).addScaledVector(c, 3 * iu * u * u).addScaledVector(d, u * u * u);
    const tan = this._w.set(0, 0, 0)
      .addScaledVector(b.clone().sub(a), 3 * iu * iu).addScaledVector(c.clone().sub(b), 6 * iu * u).addScaledVector(d.clone().sub(c), 3 * u * u)
      .normalize();
    const speed = L.v0 + (14 - L.v0) * L.t;
    const yaw = Math.atan2(-tan.x, -tan.z);
    const yawRate = angleDiff(yaw, f.yaw) / Math.max(dt, 1e-3);
    const bankT = Math.max(-0.6, Math.min(0.6, Math.atan((-yawRate * speed) / 9.81)));
    f.bank += (bankT - f.bank) * (1 - Math.exp(-dt * 4));
    f.yaw = yaw;
    f.pitch = Math.asin(Math.max(-1, Math.min(1, tan.y))) + 0.12 * smoothstep(0.8, 1, L.t);
    f.position.copy(pos);
    f.speed = speed;
    f.brake = 1;
    f.velocity.copy(tan).multiplyScalar(speed);
    f.updateOrientation();
    if (L.t >= 1) {
      f.yaw = Math.atan2(-L.pad.dir.x, -L.pad.dir.z);
      f.bank = 0;
      this.landing = null;
      this.touchdown(14);
    }
  }

  // --- per-frame ------------------------------------------------------------------------------------------

  /** freeCam: the debug free camera has the view, so leave the camera alone. */
  update(dt, rawDt, time, freeCam = false) {
    const input = this.input;
    this.prompt = '';
    if (input.hit('KeyC') && ['fly', 'landing', 'ground', 'rail'].includes(this.mode)) this.flightCam.cycle();

    switch (this.mode) {
      case 'title': this.updateTitle(dt); break;
      case 'walk': this.updateWalk(dt); break;
      case 'ground': this.updateGround(dt); break;
      case 'rail': this.updateRail(dt); break;
      case 'landing': this.updateLanding(dt); break;
      case 'fly': this.updateFly(dt, time); break;
      case 'respawn': this.updateRespawn(dt); break;
      case 'finale': this.updateFinale(dt, time); break;
      default: break;
    }

    // Camera.
    if (!freeCam) {
      if (this.mode === 'walk') {
        this.walker.updateCamera(rawDt, this.camera, this.world, this.solidsNear(this.walker.pos, true));
        const fov = this.settings.fov;
        if (Math.abs(this.camera.fov - fov) > 0.05) {
          this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-rawDt * 3));
          this.camera.updateProjectionMatrix();
        }
      } else if (this.mode !== 'finale') {
        this.flightCam.update(rawDt, this.flight, input);
      }
    }

    // The glider.
    const f = this.flight;
    const flying = this.mode === 'fly' || this.mode === 'title';
    this.glider.update(dt, {
      position: f.position, quaternion: f.quaternion,
      roll: flying ? f.inRoll : 0, pitch: flying ? f.inPitch : 0,
      boost: this.mode === 'rail' || this.takeoffT > 0 ? 1 : this.mode === 'fly' ? f.boost : 0,
      speed: f.speed, g: f.gLoad,
    });

    this.player.copy(this.mode === 'walk' || this.mode === 'finale' ? this.walker.pos : f.position);

    // Pickups and props animate in every mode.
    for (const fr of this.fragments) fr.update(dt, time);
    for (const g of this.glints) g.update(time);
    for (const it of this.items) if (it.glint) it.glint.on = it.active() && it.id !== 'glider';
    for (const l of this.padLights) l.update(time, 0.55 + this.atmo.t * 0.6);
    this.rings.group.visible = this.missions.index <= 1 && !this.missions.finished && this.mode !== 'title';
    const ring = this.rings.update(dt, time, this.mode === 'fly' && this.rings.group.visible ? f.position : this._v.set(0, -1e5, 0));
    if (ring >= 0) {
      f.charge = Math.min(1, f.charge + 0.06);
      if (this.rings.finished) this.flags.add('rings');
      this.emit('ring', ring);
    }
    if (this.mode !== 'finale') this.finale.update(dt, time);

    // Missions.
    if (this.mode !== 'title') {
      this.missions.update((step, mission, first, quiet) => this.onStep(step, mission, first, quiet));
    }
  }

  onStep(step, mission, first, quiet = false) {
    if (first) {
      // Launched without listening to the radio: the call comes through now, before anything else.
      if (!quiet && mission.id === 'clouds' && !this.flags.has('radio')) {
        this.flags.add('radio');
        this.say(LINES.radio);
      }
      if (!quiet) this.hud.card(mission.num, mission.title);
      if (mission.say && !quiet) this.say(LINES[mission.say]);
      if (mission.checkpoint) this.setCheckpoint(mission.checkpoint);
    }
    if (step.say && !quiet) this.say(LINES[step.say]);
    if (step.checkpoint) this.setCheckpoint(step.checkpoint);
    this.emit('step', { mission: mission.id, step });
    this.save();
  }

  updateTitle(dt) {
    // A slow circle beside the outpost at golden hour, filmed by the cinematic camera.
    const f = this.flight;
    const r = 230, v = 28;
    this.titleAngle += dt * (v / r);
    const a = this.titleAngle;
    f.position.set(40 + Math.cos(a) * r, 472 + Math.sin(a * 0.5) * 6, -80 + Math.sin(a) * r);
    f.yaw = Math.atan2(Math.sin(a), -Math.cos(a));
    f.bank = Math.atan((v * v) / (9.81 * r));
    f.pitch = Math.cos(a * 0.5) * 0.02;
    f.speed = v;
    f.updateOrientation();
    f.velocity.copy(f.forward).multiplyScalar(v);
    this.flightCam.mode = 'cinematic';
  }

  updateWalk(dt) {
    const w = this.walker;
    w.update(dt, this.input, this.world, this.solidsNear(w.pos, true), true);
    // What is in reach?
    let best = null, bd = Infinity;
    for (const it of this.items) {
      if (!it.active()) continue;
      const pos = typeof it.pos === 'function' ? it.pos(this._v) : it.pos;
      const d = Math.hypot(pos.x - w.pos.x, pos.z - w.pos.z) + Math.abs(pos.y - w.pos.y) * 0.5;
      if (d < it.r && d < bd) { best = it; bd = d; }
    }
    if (best) {
      this.prompt = `${key('E')} ${typeof best.prompt === 'function' ? best.prompt() : best.prompt}`;
      if (this.input.hit('KeyE')) best.use();
    }
  }

  updateGround(dt) {
    const f = this.flight, p = f.position, input = this.input;
    if (this.onRail) {
      this.prompt = `${key('Shift')} Launch down the rail  ${key('E')} Climb out`;
      if (input.hit('ShiftLeft') || input.hit('ShiftRight')) this.startRail();
      else if (input.hit('KeyE')) this.climbOut();
      return;
    }
    // Rolling out.
    if (f.speed > 0) {
      const decel = 7 + (input.brake ? 5 : 0);
      f.speed = Math.max(0, f.speed - decel * dt);
      const fw = fwdOf(f.yaw, this._v);
      const nx = p.x + fw.x * f.speed * dt, nz = p.z + fw.z * f.speed * dt;
      const g = this.world.groundAt(nx, nz, p.y + 1.5);
      if (!g) {
        if (f.speed > 9) {
          // Rolled off the edge: flying again.
          f.reset(p.clone(), f.yaw, Math.max(f.speed, 20), -0.25);
          this.mode = 'fly';
          this.sinceTakeoff = 0;
          return;
        }
        f.speed = 0;
      } else if (this.gliderBlocked(nx, p.y, nz, f.yaw)) {
        if (f.speed > 3) this.flightCam.shake = Math.max(this.flightCam.shake, 0.4);
        f.speed = 0;
      } else {
        p.x = nx;
        p.z = nz;
      }
    }
    this.settle(dt);
    if (f.speed < 1) {
      this.prompt = `${key('Shift')} Take off  ${key('E')} Climb out`;
      if (input.hit('KeyE')) this.climbOut();
    }
    if (input.hit('ShiftLeft') || input.hit('ShiftRight')) this.takeOff();
  }

  /** Keeps the parked or rolling glider on the ground, nose following the slope, resting on a wingtip. */
  settle(dt) {
    const f = this.flight, p = f.position;
    const fw = fwdOf(f.yaw, this._w);
    const g = this.world.groundAt(p.x, p.z, p.y + 1.5);
    if (g) p.y += (g.y + GROUND_H - p.y) * (1 - Math.exp(-dt * 14));
    const ga = this.world.groundAt(p.x + fw.x * 2, p.z + fw.z * 2, p.y + 2);
    const gb = this.world.groundAt(p.x - fw.x * 2, p.z - fw.z * 2, p.y + 2);
    const slope = ga && gb ? Math.atan2(ga.y - gb.y, 4) : 0;
    f.pitch += (slope + 0.02 - f.pitch) * (1 - Math.exp(-dt * 8));
    const still = f.speed < 0.5;
    f.bank += ((still ? 0.09 : 0) - f.bank) * (1 - Math.exp(-dt * (still ? 1.5 : 6)));
    f.velocity.copy(fw).multiplyScalar(f.speed);
    f.updateOrientation();
  }

  updateRail(dt) {
    const f = this.flight, S = this.world.sites;
    f.speed = Math.min(36, f.speed + 7.5 * dt);
    this.railS += f.speed * dt;
    const len = Math.hypot(S.railEnd.x - S.railStart.x, S.railEnd.z - S.railStart.z);
    const k = Math.min(1, this.railS / len);
    f.position.lerpVectors(S.railStart, S.railEnd, k).y += GROUND_H;
    f.pitch = 0;
    f.bank = 0;
    f.velocity.copy(f.forward).multiplyScalar(f.speed);
    f.updateOrientation();
    this.flightCam.shake = Math.max(this.flightCam.shake, 0.08);
    if (k >= 1) {
      f.reset(f.position.clone(), f.yaw, f.speed, 0.05);
      this.onRail = false;
      this.mode = 'fly';
      this.takeoffT = 0.8;
      this.sinceTakeoff = 0;
      this.flags.add('launched');
      this.emit('takeoff');
    }
  }

  updateFly(dt, time) {
    const f = this.flight, input = this.input, c = this.controls;
    c.pitch = input.pitch;
    c.roll = input.roll;
    c.boost = input.boost;
    c.brake = input.brake;
    if (this.takeoffT > 0) {
      // A short helping hand off the ground: motor on, nose up.
      c.boost = true;
      if (this.takeoffT > 0.6) c.pitch = Math.min(c.pitch, -0.7);
      this.takeoffT -= dt;
    }
    f.update(dt, c, this.air, time);
    this.sinceTakeoff += dt;
    const p = f.position;

    // A gentle touchdown anywhere flat enough: slow, wings nearly level, not dropping hard.
    const g = this.world.groundAt(p.x, p.z, p.y + 2);
    if (g && p.y < g.y + 1.7 && this.sinceTakeoff > 2.5 && f.speed < 24 && Math.abs(f.bank) < 0.45 && f.velocity.y > -6) {
      p.y = g.y + GROUND_H + 0.3;
      f.bank = 0;
      this.touchdown();
      return;
    }
    const before = f.speed;
    const hit = this.world.collide(f);
    if (hit > 0) {
      this.flightCam.shake = Math.max(this.flightCam.shake, hit);
      if (hit > 0.85 && before > 44) { this.respawn('hard'); return; }
      f.charge = Math.max(0, f.charge - 0.04 * hit);
      this.emit('bump', hit);
    }
    if (p.y < 60) { this.respawn('sea'); return; }

    // Fragments taken on the wing.
    for (const i of [0, 2]) {
      const fr = this.fragments[i];
      if (!this.frags[i] && fr.position.distanceTo(p) < 16) this.takeFragment(i);
    }

    // Landing pads.
    const a = this.padApproach();
    if (a) {
      if (a.state === 'ok') {
        this.prompt = `${key('E')} Land at ${a.pad.label}`;
        if (input.hit('KeyE')) this.startLanding(a.pad);
      } else if (a.dist < 260 && this.sinceTakeoff > 8) {
        this.prompt = a.state === 'high' ? 'Too high to land: lose some height'
          : a.state === 'low' ? 'Climb above the pad to land' : 'Line up with the landing lights';
      }
      if (a.pad.name === 'observatory' && this.missions.mission?.id === 'observatory' && !this.flags.has('hint:approach')) {
        this.flags.add('hint:approach');
        this.say(LINES.approach);
      }
    } else if (g && p.y - g.y < 30 && f.speed >= 24 && f.velocity.y < -0.5 && this.sinceTakeoff > 8 && this.weather.weight < 0.5) {
      this.prompt = `${key('Space')} Brake to touch down`;
    }
  }

  updateRespawn(dt) {
    this.respawnT += dt;
    if (this.respawnT > 0.85 && !this.respawned) {
      this.respawned = true;
      this.placeAtCheckpoint(this.checkpoint === 'start' ? 'outpost' : this.checkpoint);
      fade(0, 1.2);
    }
    if (this.respawnT > 1.3) this.mode = 'fly';
  }

  updateFinale(dt, time) {
    const w = this.walker;
    w.update(dt, this.input, this.world, this.solidsNear(w.pos, true), false);
    this.finale.update(dt, time);
    const t = this.finale.t;
    // The camera pulls away from the pilot and circles the beacon, looking out over the isles.
    const L = this.world.sites.light;
    if (!this.finaleCam) {
      this.finaleCam = { a0: Math.atan2(w.pos.x - L.x, w.pos.z - L.z), pos: this.camera.position.clone() };
    }
    // Low by the sockets first, then up level with the lantern and out, so the ring runs away across the
    // isles under a sky that keeps the horizon and the aurora in frame.
    const a = this.finaleCam.a0 + t * 0.05;
    const rise = smoothstep(1.5, 12, t);
    const rad = 38 + rise * 150;
    const want = this._v.set(L.x + Math.sin(a) * rad, L.y - 44 + rise * 30, L.z + Math.cos(a) * rad);
    this.finaleCam.pos.lerp(want, 1 - Math.exp(-dt * 0.8));
    this.camera.position.copy(this.finaleCam.pos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(L.x, L.y - 30 + rise * 12, L.z);
    if (t > 14 && !this.creditsRolling) {
      this.creditsRolling = true;
      this.menus.credits(CREDITS, () => this.endFinale());
    }
  }

  /** After the weather has run: lightning jolts and turbulence shake. */
  afterWeather(wx) {
    const calm = this.upgrades.has('stabilisers') ? 0.55 : 1;
    if (wx.jolt > 0 && this.mode === 'fly') {
      const f = this.flight;
      this.flightCam.shake = 1.2 * calm;
      f.bank += (Math.random() - 0.5) * 0.7 * wx.jolt * calm;
      f.pitch -= 0.12 * wx.jolt * calm;
      f.charge = Math.max(0, f.charge - 0.15 * wx.jolt);
      this.emit('jolt', wx.jolt);
    }
    if (this.mode === 'fly' || this.mode === 'landing') {
      this.flightCam.shake = Math.max(this.flightCam.shake, this.atmo.storm * 0.2 * (1 - this.weather.shelter) * calm);
    }
  }

  /** Fills the HUD. */
  updateHud(dt) {
    const hud = this.hud, f = this.flight, mode = this.mode;
    const playing = mode !== 'title' && mode !== 'finale';
    const flying = ['fly', 'landing', 'ground', 'rail', 'respawn'].includes(mode);
    hud.mode({ visible: playing, onFoot: mode === 'walk', cine: this.flightCam.mode === 'cinematic' && flying });
    if (flying) hud.flight({ speed: f.speed, alt: f.position.y, vario: mode === 'fly' ? f.vario : 0, charge: f.charge });
    hud.fragments(this.placed ? [false, false, false] : this.frags);
    hud.objective(this.missions.text());
    // Heading strip: from the camera, so it also works on foot.
    const cam = this.camera;
    const dir = cam.getWorldDirection(this._v);
    const heading = (Math.atan2(dir.x, -dir.z) * 180 / Math.PI + 360) % 360;
    const target = this.missions.target();
    if (target) {
      const dx = target.x - cam.position.x, dz = target.z - cam.position.z;
      const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
      hud.compass(heading, bearing, Math.hypot(target.x - this.player.x, target.y - this.player.y, target.z - this.player.z));
    } else {
      hud.compass(heading, null, 0);
    }
    let warn = null;
    if (mode === 'fly') {
      const p = f.position;
      const zone = this.weather.lightning.zones.some((z) => z.state === 'warn' && Math.hypot(p.x - z.x, p.z - z.z) < z.radius * 1.25);
      const flat = f.charge < 0.02;
      warn = f.stall > 0.5 ? 'STALL' : zone ? 'LIGHTNING' : this.air.info.downdraft > 0.3 ? 'DOWNDRAFT' : p.y < 140 ? 'LOW ALTITUDE'
        : flat && this.input.boost ? 'MOTOR EMPTY' : null;
      // The motor runs on a small battery that only the air refills: say so the first time it runs flat.
      if (flat && this.input.boost && !this.motorHint) {
        this.motorHint = true;
        hud.toast('The motor is flat', 'Thermals, wind streams and rings recharge it');
      }
      if (f.charge > 0.25) this.motorHint = false;
    }
    hud.warn(warn);
    hud.prompt(playing ? this.prompt : '');
    hud.update(dt);
  }
}

/** The full-screen fade: to 1 is black. */
export function fade(to, seconds) {
  const el = document.getElementById('fade');
  if (!el) return;
  el.style.transition = `opacity ${seconds}s ease`;
  el.style.opacity = String(to);
}
