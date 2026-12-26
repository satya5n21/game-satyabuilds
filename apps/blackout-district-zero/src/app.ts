import { PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { Sound } from './audio/sound.ts';
import { DEG, clamp01, damp, dirFrom, lerp, ramp, rightOf, smooth, spring, stepSpring } from './core/math.ts';
import { CONDITIONS, CONDITION_IDS, type ConditionId, lightMix } from './data/conditions.ts';
import type { Fitted } from './data/attachments.ts';
import { WEAPONS, type WeaponId } from './data/weapons.ts';
import { LEVELS, type LevelId } from './levels/index.ts';
import { ZONE_NAME, zoneAt } from './levels/district.ts';
import type { LevelDef, ZoneId } from './levels/types.ts';
import { type LightField, type LightSampler, ZonedLight } from './sim/light.ts';
import { ALL_ZONES } from './sim/game.ts';
import { SaveBox, seal, unseal } from './core/save.ts';
import type { ItemId } from './data/items.ts';
import { drawIcons, drawWeapon } from './render/items.ts';
import type { MissionPlan } from './sim/mission.ts';
import { Profile, type Report } from './sim/profile.ts';
import { type ScreenKind, Screens } from './ui/screens.ts';
import { loadBaked } from './render/bakedLight.ts';
import { Effects } from './render/effects.ts';
import { Cast } from './render/humanoid.ts';
import { Post } from './render/post.ts';
import { prepareHands } from './render/rig.ts';
import { ViewModel } from './render/viewmodel.ts';
import { WorldView, preparePhotos } from './render/world.ts';
import { makeMag, makeWeapon } from './sim/armoury.ts';
import { SIGHT } from './sim/collision.ts';
import { type Carry, magItem, packCarry, unpackCarry } from './sim/inventory.ts';
import { Bot } from './sim/bot.ts';
import type { GameEvent } from './sim/events.ts';
import { GameSim } from './sim/game.ts';
import { PLAYER } from './data/balance.ts';
import { Coach } from './ui/coach.ts';
import { Hud } from './ui/hud.ts';
import { Input } from './ui/input.ts';
import { Menus } from './ui/menus.ts';
import { type Quality, loadSettings, saveSettings } from './ui/settings.ts';

/** `screen` keeps the game running behind an inventory or a board. */
type Mode = 'title' | 'play' | 'pause' | 'dead' | 'screen' | 'loading';
/** Everything needed to show one level. Built once and kept. */
interface Stage { id: LevelId; level: LevelDef; light: LightSampler; fields: LightField[]; condition: ConditionId | null; world: WorldView; cast: Cast; effects: Effects; hands: ViewModel }

const QUALITY: Record<Quality, { shadow: number; samples: number; bloom: boolean; pixels: number }> = {
  low: { shadow: 1024, samples: 0, bloom: false, pixels: 1280 * 720 }, medium: { shadow: 2048, samples: 4, bloom: true, pixels: 1920 * 1080 }, high: { shadow: 3072, samples: 4, bloom: true, pixels: 2560 * 1440 },
};

/** Private windows may refuse storage; saving then reports failure and the game goes on. */
function browserStore(): Storage { try { return localStorage; } catch { const no = (): never => { throw new Error('No storage'); }; return { getItem: () => null, setItem: no, removeItem: no, clear: no, key: () => null, length: 0 }; } }

/** Ties the simulation to the screen, the speakers and the player's hands. */
export class App {
  readonly settings = loadSettings();
  sim!: GameSim;
  mode: Mode = 'title';
  /** Plays by itself, for soak tests (`?bot`). */
  bot: Bot | null = null;
  readonly renderer: WebGLRenderer;
  private canvas: HTMLCanvasElement; private camera = new PerspectiveCamera(60, 1, 0.04, 700); private level!: LevelDef; private light!: LightSampler;
  private stages = new Map<LevelId, Stage>(); private district = LEVELS.district(); private cover!: HTMLElement; private coverText!: HTMLElement;
  /** Where the player is, and the saved game they are playing, if any. */
  place: LevelId = 'district'; profile: Profile | null = null; private report: Report | null = null; private leaveT = -1; private queued: 'bandage' | 'medkit' | 'food' | null = null;
  private box = new SaveBox<Profile>(browserStore(), (v) => Profile.unpack(v, this.district.places!)); private storageOk = true; private icons!: Record<ItemId, string>; screens!: Screens;
  private world!: WorldView; private cast!: Cast; private effects!: Effects; private hands!: ViewModel; private post!: Post; private sound!: Sound; private hud!: Hud; private menus!: Menus; private input!: Input;
  private last = 0; private time = 0; private deadT = 0; private exposure = 2; private coach = new Coach(); private dirty = true; private staleT = 0; private retry = 0; private cause: string[] = []; private wasLoadout: WeaponId[] = [];
  private roll = spring(); private punch = spring(); private dip = spring();
  private auto = 1; private slowT = 0; private fastT = 0; private failed = 0; private avg = 1 / 60; private size = { w: 0, h: 0, samples: -1 };
  /** Frame times in milliseconds: whole frame interval and the part spent in script. */
  readonly stats = { frames: [] as number[], script: [] as number[] };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false });
    this.renderer.shadowMap.enabled = true; this.renderer.info.autoReset = false;
  }

  async load(ui: HTMLElement, progress: (part: number, text: string) => Promise<void>): Promise<void> {
    await progress(0.05, 'Making sounds');
    const photos = Promise.all([preparePhotos(this.renderer), prepareHands(this.renderer)]); photos.catch(() => {});
    this.sound = new Sound(this.settings); const recorded = this.sound.load(); this.post = new Post(this.renderer);
    await progress(0.2, 'Building Downtown');
    await photos; await recorded; this.enter(await this.stage('district')); this.sim = this.fresh();
    await progress(0.6, 'Preparing equipment');
    this.icons = drawIcons(this.renderer, this.world.environment, this.world.shared);
    this.input = new Input(this.settings, this.canvas); this.hud = new Hud(ui, this.settings);
    this.screens = new Screens(ui, this.settings, {
      sim: () => this.sim, profile: () => (this.place === 'hideout' ? this.profile : null), district: () => this.district, zones: () => this.zones(), docs: () => this.profile?.docs ?? [], go: (k) => { this.screens.show(k); }, icons: this.icons,
      changed: () => { if (this.place === 'hideout') this.persist(); }, close: () => { this.closeScreen(); }, deploy: (e, c) => { void this.deploy(e, c); },
      picture: (it, parts) => this.picture(it.weapon!.def.id, parts), board: (call) => { const p = this.profile!; if (call) { const why = p.callBoard(this.openPlaces()); if (!why) this.syncBoard(); return why; } p.refresh(this.openPlaces(), p.contract); return null; },
      use: (k, id) => { const c = this.sim.player.carry; if (k === 'food') c.meal = id; else c.aid = id; this.queued = k; this.closeScreen(); },
      sound: (k) => { this.sound.start(); this.sound.ui(k); },
    });
    this.menus = new Menus(ui, this.settings, {
      play: () => { void this.toYard(); }, resume: () => { this.capture(); }, restart: () => { this.start([]); }, again: () => { this.start(this.wasLoadout); }, quit: () => { this.leaveGame(); }, hideout: () => { if (this.place === 'district') this.finish(true); void this.toHideout(); },
      saved: () => this.box.exists(), newGame: () => { this.newGame(); }, continue: () => { this.continueGame(); }, place: () => (this.place === 'hideout' ? 'hideout' : this.place === 'yard' ? 'yard' : 'field'), hasProfile: () => !!this.profile,
      exportSave: () => { this.exportSave(); }, importSave: (f) => this.importSave(f),
      changed: () => { this.apply(); saveSettings(this.settings); if (this.place === 'hideout') this.syncBoard(); }, sound: (k) => { this.sound.start(); this.sound.ui(k); },
    });
    this.cover = document.createElement('div'); this.coverText = document.createElement('p'); this.cover.className = 'loading gone'; this.cover.hidden = true; this.cover.append(this.coverText); ui.append(this.cover);
    await progress(0.7, 'Compiling shaders');
    this.warm();
    await progress(0.85, 'Opening the shelter');
    await this.stage('hideout');
    this.apply();
    addEventListener('beforeunload', (e) => { if (this.inField()) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => this.lockChanged());
    addEventListener('resize', () => { this.dirty = true; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play' && !this.bot) this.pause(); });
    this.toTitle();
    requestAnimationFrame((t) => { this.last = t; this.frame(t); });
  }

  private fresh(enemies = false, more: { carry?: Carry; mission?: MissionPlan } = {}): GameSim { return new GameSim(this.level, { seed: (Math.random() * 1e9) | 0, light: this.light, enemies, condition: this.stages.get(this.place)?.condition ?? undefined, zones: more.mission?.zones, ...more }); }
  /** Zones that can be entered now. */
  private zones(): ZoneId[] { return this.profile?.zones(this.settings.openZones) ?? ALL_ZONES; }
  private openPlaces(): NonNullable<LevelDef['places']> { const z = this.zones(); return this.district.places!.filter((p) => z.includes(p.zone!)); }
  /** The board only offers work in open zones, and every open zone has some. */
  private syncBoard(): void {
    const p = this.profile, z = this.zones(); if (!p || (p.contracts.every((c) => z.includes(c.zone)) && z.every((q) => p.contracts.some((c) => c.zone === q)))) return;
    const kept = p.contract && z.includes(p.contract.zone) ? p.contract : null; p.refresh(this.openPlaces(), kept); this.persist();
  }

  /** Loads a level the first time it is needed. */
  private async stage(id: LevelId): Promise<Stage> {
    const have = this.stages.get(id); if (have) return have;
    const level = id === 'district' ? this.district : LEVELS[id](), zoned = id === 'district' ? new ZonedLight('downtown', zoneAt) : null, parts = id === 'district' ? level.parts!.slice(0, 1) : [level], baked = await Promise.all(parts.map((l) => loadBaked(l.id)));
    const world = new WorldView(this.renderer, level, 512), effects = new Effects(world.scene, world.shared); parts.forEach((l, i) => { world.addZone(l, baked[i]); zoned?.fields.set(l.id, baked[i].field); });
    const s: Stage = { id, level, light: zoned ?? baked[0].field, fields: baked.map((b) => b.field), condition: null, world, effects, cast: new Cast(world.scene, world.shared, id === 'district' ? ['ashline', 'hollow', 'meridian'] : ['ashline']), hands: new ViewModel(world.shared) };
    this.weather(s, id === 'district' ? 'dusk' : null);
    effects.onCasing = (p, shell, surface) => this.sound.casing(p, shell, surface);
    this.stages.set(id, s);
    if (this.stages.size > 1) { const was = this.stages.get(this.place)!, sim = this.sim, mode = this.mode; this.enter(s); this.warm(); this.enter(was); this.sim = sim; this.mode = mode; }
    return s;
  }
  /** Loads the rest of the district, once, so that crossing it needs no loading later. */
  private async wholeDistrict(): Promise<void> {
    const s = this.stages.get('district')!, left = s.level.parts!.filter((l) => !s.world.has(l.id)); if (!left.length) return;
    const baked = await Promise.all(left.map((l) => loadBaked(l.id)));
    left.forEach((l, i) => { s.world.addZone(l, baked[i]); (s.light as ZonedLight).fields.set(l.id, baked[i].field); s.fields.push(baked[i].field); });
    const c = s.condition; s.condition = null; this.weather(s, c ?? 'dusk'); const was = this.stages.get(this.place)!, sim = this.sim, mode = this.mode; this.enter(s); this.warm(); this.enter(was); this.sim = sim; this.mode = mode;
  }
  /** Weather and time of day. Changes light, sky, rain and mist together. */
  private weather(s: Stage, c: ConditionId | null): void {
    if (c && s.condition === c) return;
    s.condition = c; s.world.setCondition(c ? CONDITIONS[c] : null); const m = lightMix(s.world.condition); for (const f of s.fields) f.mix(m);
    s.world.relight(); s.hands.setCondition(s.world.condition, s.world.environment);
  }
  private enter(s: Stage): void { this.place = s.id; this.level = s.level; this.light = s.light; this.world = s.world; this.cast = s.cast; this.effects = s.effects; this.hands = s.hands; }

  /** Draws one frame with everything in it, so nothing has to compile during a fight. */
  private warm(): void {
    const g = this.fresh(true); this.world.stage(g); g.update(0.016, this.bot?.drive(g, 0.016) ?? new Bot().drive(g, 0.016));
    this.resize(); this.cast.update(g, 0.016); this.effects.update(g, new Vector3(), 0.016); this.world.update(g, new Vector3(), 0); this.hands.update(g, this.camera, 60, { x: 0, y: 0 }, 0.016); this.hands.showAll(true); this.effects.showAll(); this.world.showAll(true);
    const hidden: { frustumCulled: boolean }[] = [];
    this.world.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; hidden.push(o); } });
    const from = this.level.spawn.pos; this.camera.position.set(from.x, from.y + 2, from.z); this.mode = 'play'; this.draw(true); this.mode = 'title';
    for (const o of hidden) o.frustumCulled = true;
    this.hands.showAll(false); this.world.showAll(false); this.cast.clear(); this.effects.reset(); this.hands.reset(); g.events.length = 0;
  }

  // ---- Settings and size ----------------------------------------------------------------------------------------

  private apply(): void {
    const q = QUALITY[this.settings.quality];
    for (const s of this.stages.values()) { s.world.setShadowSize(q.shadow); s.hands.swayScale = this.settings.sway; }
    this.post.bloom = q.bloom; this.sound.setVolumes(this.settings); this.dirty = true;
    if (!this.settings.autoScale) this.auto = 1;
  }

  private resize(): void {
    const q = QUALITY[this.settings.quality], cw = Math.max(2, innerWidth), ch = Math.max(2, innerHeight), native = Math.min(devicePixelRatio || 1, 2), fit = Math.min(1, Math.sqrt(q.pixels / (cw * ch * native * native)));
    const k = native * fit * this.settings.scale * this.auto, w = Math.max(2, Math.round((cw * k) / 2) * 2), h = Math.max(2, Math.round((ch * k) / 2) * 2);
    this.camera.aspect = this.hands.camera.aspect = cw / ch; this.hands.camera.updateProjectionMatrix();
    if (w === this.size.w && h === this.size.h && q.samples === this.size.samples) return;
    this.size = { w, h, samples: q.samples }; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.post.resize(w, h, q.samples);
  }

  /** Trades resolution for a steady frame rate, and only tries again after a while. */
  private balance(dt: number): void {
    this.avg = lerp(this.avg, dt, 0.06); this.failed -= dt;
    if (!this.settings.autoScale || this.mode !== 'play') { this.slowT = this.fastT = 0; return; }
    this.slowT = this.avg > 1 / 54 ? this.slowT + dt : 0; this.fastT = this.avg < 1 / 58 ? this.fastT + dt : 0;
    if (this.slowT > 0.8 && this.auto > 0.56) { this.auto = Math.max(0.55, this.auto - (this.avg > 1 / 40 ? 0.15 : 0.08)); this.slowT = 0; this.failed = 25; this.dirty = true; }
    else if (this.fastT > 6 && this.auto < 1 && this.failed <= 0) { this.auto = Math.min(1, this.auto + 0.08); this.fastT = 0; this.dirty = true; }
  }

  // ---- Modes ----------------------------------------------------------------------------------------------------

  /** Puts a new simulation on the current stage. */
  private begin(sim: GameSim): void {
    this.sim = sim; this.world.stage(sim); this.cast.clear(); this.effects.reset(); this.hands.reset(); this.hud.reset(); this.input.reset(); this.deadT = 0; this.leaveT = -1; this.queued = null; this.roll = spring(); this.punch = spring(); this.dip = spring(); this.dirty = true;
  }

  /** Changes level behind a cover, so nobody watches it being built. */
  private async travel(id: LevelId, text: string, make: () => GameSim, weather: ConditionId | null = null): Promise<boolean> {
    if (this.mode === 'loading') return false;
    this.mode = 'loading'; this.input.active = false; this.input.release(); this.sound.mute(true); this.menus.show(null); this.screens.show(null); this.hud.root.classList.remove('on');
    this.coverText.textContent = text; this.cover.hidden = false; this.cover.classList.remove('gone');
    const paint = (): Promise<void> => new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); setTimeout(ok, 150); });
    await paint();
    try { const s = await this.stage(id); if (id === 'district') { await this.wholeDistrict(); this.weather(s, weather ?? 'dusk'); } this.enter(s); this.begin(make()); } catch (e) { console.error(e); this.coverText.textContent = 'This place could not be loaded. Check the connection and reload the page. Your progress is saved.'; return false; }
    this.apply(); this.view(0); this.draw(true); await paint();
    this.cover.classList.add('gone'); setTimeout(() => { if (this.mode !== 'loading') this.cover.hidden = true; }, 600);
    return true;
  }

  private pictures = new Map<string, string>();
  /** A weapon with its parts, drawn once and kept. */
  private picture(id: WeaponId, parts: Fitted): string {
    const key = `${id}:${Object.values(parts).sort().join()}`; let p = this.pictures.get(key);
    if (!p) { this.pictures.set(key, (p = drawWeapon(this.renderer, this.world.environment, this.world.shared, id, parts))); this.dirty = true; }
    return p;
  }

  private inField(): boolean { return !!this.sim?.mission && !this.report && this.mode !== 'loading'; }
  private persist(): void {
    if (!this.profile) return;
    const ok = this.box.save(this.profile.pack());
    if (!ok && this.storageOk) this.hud.notice('The browser refuses to store the save. Progress lasts until you close this page');
    this.storageOk = ok;
  }

  newGame(): void { this.profile = Profile.fresh((Math.random() * 2 ** 31) | 0, this.district.places!.filter((p) => p.zone === 'forest' || p.zone === 'downtown')); this.persist(); void this.toHideout('Shelter 9, under the east side of the district. The landline still works.'); }
  continueGame(): void {
    const r = this.box.load(); let note = r.damaged ? 'The newest save was damaged. An older copy was used' : '';
    if (!r.value) { this.menus.tell('This save cannot be read', 'Both copies are damaged or come from a newer version. You can load an exported save in Settings, or start a new game.'); return; }
    this.profile = r.value;
    if (this.profile.running) { this.profile.running = null; note = 'The last deployment was cut short. You have what you left with'; }
    this.persist(); void this.toHideout(note);
  }

  async toHideout(note = ''): Promise<void> {
    const p = this.profile; if (!p) { this.toTitle(); return; }
    const report = this.report; this.syncBoard();
    if (!(await this.travel('hideout', 'Back to the shelter', () => this.fresh(false, { carry: p.carry })))) return;
    this.report = null; this.sim.stores = [p.stash];
    if (report) { this.openScreen('results', report); return; }
    this.capture(); if (p.tally.deployments > 0) this.hud.showGoals(p.contract ? [{ text: `${p.contract.title}: leave through the blast door`, done: false, optional: false }] : [{ text: 'Choose a contract at the board', done: false, optional: false }], 9);
    if (note) this.hud.notice(note);
  }

  async deploy(entry: string, sky?: ConditionId): Promise<void> {
    const p = this.profile; if (!p?.contract) return;
    const plan = p.deploy(entry, this.zones(), sky)!, zone = this.district.entries!.find((e) => e.id === entry)?.zone ?? 'downtown'; this.persist();
    // The deployment works on a copy. The save keeps what the player left with until it is over.
    const carry = unpackCarry(JSON.parse(JSON.stringify(packCarry(p.carry))));
    if (!(await this.travel('district', zone === 'downtown' ? 'Into Downtown' : `Into the ${ZONE_NAME[zone]}`, () => this.fresh(true, { carry, mission: plan }), plan.condition))) return;
    this.report = null; this.coach.reset(); this.capture(); this.hud.showObjective(this.sim, 12);
  }

  /** Books the deployment, once, and saves. */
  private finish(abandoned = false): void {
    if (!this.profile || !this.sim.mission || this.report) return;
    this.report = this.profile.settle(this.sim, this.openPlaces(), abandoned); this.persist();
  }
  private leaveGame(): void { if (this.inField()) this.finish(true); this.report = null; this.profile = null; this.toTitle(); }

  /** Lets the bot play the yard or whole deployments, over and over. Development only. */
  async startBot(bot: Bot, place: 'yard' | 'district'): Promise<void> {
    this.bot = bot; this.botPlace = place;
    if (place === 'yard') { await this.travel('yard', '', () => this.fresh()); this.start(['ar6', 'brack12']); } else { await this.wholeDistrict(); this.botAgain(); }
  }
  private botPlace: 'yard' | 'district' = 'yard';
  private botAgain(): void {
    if (this.botPlace === 'yard') { this.start(['ar6', 'vesk9']); return; }
    const p = Profile.fresh((Math.random() * 2 ** 31) | 0, this.district.places!); const c = p.contracts[Math.floor(Math.random() * p.contracts.length)]; p.accepted = c.id; this.bot = new Bot();
    const ins = this.district.entries!.filter((e) => e.zone === c.zone); this.weather(this.stages.get('district')!, CONDITION_IDS[Math.floor(Math.random() * CONDITION_IDS.length)]);
    this.begin(this.fresh(true, { carry: p.carry, mission: p.deploy(ins[Math.floor(Math.random() * ins.length)].id, ALL_ZONES)! })); this.capture();
  }

  private async toYard(): Promise<void> { if (await this.travel('yard', 'To the training yard', () => this.fresh())) this.start([]); }

  private exportSave(): void {
    const p = this.profile ?? this.box.load().value; if (!p) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([seal(p.pack())], { type: 'text/plain' })); a.download = 'blackout-district-zero.save'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  /** Returns what went wrong, or null. The old save stays as the backup copy. */
  private importSave(text: string): string | null {
    try { const p = Profile.unpack(unseal(text), this.district.places!); p.running = null; return this.box.save(p.pack()) ? null : 'The browser refuses to store the save'; } catch (e) { return e instanceof Error ? e.message : 'Not a save file'; }
  }

  // ---- Screens over the game ------------------------------------------------------------------------------------

  openScreen(kind: ScreenKind, report?: Report): void {
    if (this.bot) return;
    this.mode = 'screen'; this.input.active = false; this.input.release(); this.menus.show(null); this.sound.start(); this.sound.mute(false); this.hud.root.classList.toggle('on', kind === 'inventory'); this.hud.root.classList.add('under');
    if (document.pointerLockElement) document.exitPointerLock();
    if (report) this.screens.showResults(report); else this.screens.show(kind);
  }
  private closeScreen(): void {
    if (this.mode !== 'screen') return;
    this.screens.show(null); this.sim.open = null; if (this.place === 'hideout') this.persist(); this.capture();
  }

  start(loadout: WeaponId[]): void {
    this.sound.start();
    this.begin(this.fresh());
    const h = this.sim.player.hands;
    if (loadout.length) {
      loadout.forEach((id, i) => { if (WEAPONS[id].slot === 'primary') { h.give(makeWeapon(id), i); if (WEAPONS[id].reload.type === 'tube') h.carry.give('12ga', 24); else for (let n = 0; n < 4; n++) h.carry.stow(magItem(makeMag(id))); } });
      h.begin(h.slots[0] ? 0 : 2); this.sim.populate();
    }
    this.mode = 'play'; this.capture(); this.hud.showObjective(this.sim, 8);
  }

  private capture(): void {
    this.hud.root.classList.remove('under'); this.sound.start(); this.sound.mute(false); this.menus.show(null); this.screens.show(null); this.mode = this.sim.player.dead ? 'dead' : 'play'; this.input.release(); this.input.active = true; this.hud.root.classList.add('on');
    if (this.bot || document.pointerLockElement === this.canvas) return;
    this.lock();
  }

  /** Browsers refuse to capture the pointer for about a second after Escape, so this tries a few times. */
  private lock(): void {
    const failed = (): void => { if (this.mode !== 'play' || document.pointerLockElement) return; if (this.retry++ < 5) setTimeout(() => { if (this.mode === 'play' && !document.pointerLockElement) this.lock(); }, 350); else { this.retry = 0; this.pause(); } };
    try {
      const ask = this.canvas.requestPointerLock as (o?: { unadjustedMovement: boolean }) => Promise<void> | undefined;
      ask.call(this.canvas, { unadjustedMovement: true })?.catch((e: DOMException) => { if (e.name === 'NotSupportedError') ask.call(this.canvas)?.catch(failed); else failed(); });
    } catch { failed(); }
  }

  private lockChanged(): void {
    if (document.pointerLockElement === this.canvas) { this.retry = 0; return; }
    if (this.mode === 'play' && !this.bot) this.pause();
  }

  pause(): void { if (this.mode !== 'play') return; this.mode = 'pause'; this.input.active = false; this.input.release(); this.sound.mute(true); this.hud.root.classList.remove('on'); document.exitPointerLock(); this.menus.show('pause'); }

  private toTitle(): void {
    const s = this.stages.get('district'); if (s) { this.weather(s, 'dusk'); this.enter(s); }
    this.mode = 'title'; this.screens.show(null); this.sim = this.fresh(); this.world.stage(this.sim); this.cast.clear(); this.effects.reset(); this.hud.reset(); this.hud.root.classList.remove('on'); this.input.active = false; this.sound.mute(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.menus.show('title');
  }

  // ---- Frame ----------------------------------------------------------------------------------------------------

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    const raw = (now - this.last) / 1000, dt = Math.min(0.05, Math.max(0.0005, raw)); this.last = now;
    const began = performance.now();
    if (this.mode === 'loading') return;
    if (this.mode === 'pause') {
      // The picture stands still behind the menu, so it is only redrawn now and then.
      this.staleT -= dt; if (this.staleT > 0 && !this.dirty) return; this.staleT = 0.25;
    } else this.time += dt;
    if (raw < 0.25) this.balance(raw);
    if (this.dirty) { this.dirty = false; this.resize(); }
    if (this.mode === 'play' || this.mode === 'dead' || this.mode === 'screen') this.advance(dt); else if (this.mode === 'title') this.drift(dt); else this.view(0);
    this.draw(this.mode !== 'title');
    if (this.mode === 'play' && raw < 0.5) { const s = this.stats; s.frames.push(raw * 1000); s.script.push(performance.now() - began); if (s.frames.length > 36000) { s.frames.shift(); s.script.shift(); } }
  }

  private advance(dt: number): void {
    const g = this.sim, p = g.player, w = p.hands.weapon, zoom = w?.def.handling.adsZoom ?? 1;
    const bot = this.bot, yaw = p.yaw, pitch = p.pitch, look = this.input.look(zoom, smooth(p.hands.ads)), input = bot ? bot.drive(g, dt) : this.input.frame(p, dt);
    if (bot) { look.x = yaw - p.yaw; look.y = p.pitch - pitch; } else p.look(look.x, look.y);
    if (!bot) { if (this.input.hit('status')) { this.hud.showBody(5); this.hud.showWeapon(3); } if (this.input.hit('objective')) { if (this.place === 'hideout') this.hud.showGoals(this.profile?.contract ? [{ text: `${this.profile.contract.title}: leave through the blast door`, done: false, optional: false }] : [{ text: 'Choose a contract at the board', done: false, optional: false }], 5); else this.hud.showObjective(g, 7, true); }
      if (this.mode === 'play' && this.input.hit('inventory')) { this.openScreen(this.place === 'hideout' && this.profile ? 'stash' : 'inventory'); } }
    if (this.queued) { input[this.queued] = true; this.queued = null; }
    this.input.endFrame();
    g.update(dt, input);
    this.view(dt, look);
    for (const e of g.events) this.react(e, g);
    g.events.length = 0;
    this.hud.place(g, this.camera, dt); this.screens.update(dt);
    this.hud.update(g, dt, `${Math.round(1 / this.avg)} fps  ${this.size.w} x ${this.size.h}`);
    this.sound.update(g, dt);
    if (g.mission?.outcome === 'extracted') {
      if (this.bot) { this.botAgain(); return; }
      if (this.leaveT < 0) { this.leaveT = 0; this.finish(); }
      this.leaveT += dt; if (this.leaveT > 1.1) { if (document.pointerLockElement) document.exitPointerLock(); void this.toHideout(); } return;
    }
    if (p.dead) {
      if (this.mode === 'screen') this.screens.show(null);
      // Booked at once, so closing the page now changes nothing.
      if (g.mission) this.finish();
      this.deadT += dt; this.mode = 'dead'; this.hud.root.classList.remove('on');
      if (this.deadT > 1.9 && this.menus.screen !== 'death') { if (bot) { this.botAgain(); return; } this.input.active = false; if (document.pointerLockElement) document.exitPointerLock(); this.sound.mute(true); this.menus.showDeath(this.cause); }
    } else if (bot && !g.mission && g.cleared) this.botAgain();
  }

  private react(e: GameEvent, g: GameSim): void {
    const p = g.player, r = rightOf(p.yaw), S = this.settings;
    this.sound.handle(e, g); this.hud.handle(e, g); this.effects.handle(e, (id) => this.cast.muzzleOf(id));
    switch (e.type) {
      case 'opened': if (this.mode === 'play') this.openScreen('inventory'); return;
      case 'document': {
        if (this.bot) return;
        if (this.profile) { if (!this.profile.learn(e.id)) this.hud.notice('Already in the archive'); this.persist(); }
        this.screens.paper = e.id; this.openScreen('document'); return;
      }
      case 'station':
        if (e.kind === 'range') { this.persist(); void this.toYard(); } else if (e.kind === 'leave') { if (this.profile) void this.toHideout(); else this.toTitle(); } else this.openScreen(e.kind);
        return;
      case 'shot': if (e.actor === 0) {
        const d = WEAPONS[e.weapon].recoil; this.hands.onShot(); this.effects.playerShot(this.hands.muzzle, e.dir, e.weapon, e.quiet);
        this.roll.v += (Math.random() - 0.5) * d.shake * 0.5 * S.shake; this.punch.v += d.shake * 0.16 * S.shake;
      } return;
      case 'casing': if (e.actor === 0) this.effects.eject(this.hands.eject, r, false, p.body.vel); return;
      case 'mech':
        if (e.actor !== 0) return;
        if (e.sound === 'pumpBack') this.effects.eject(this.hands.eject, r, true, p.body.vel);
        if (e.sound === 'magIn' || e.sound === 'bolt' || e.sound === 'pumpForward' || e.sound === 'shell') this.hands.knock(e.sound === 'shell' ? 0.25 : 0.55);
        if (e.sound === 'magOut') this.hands.knock(-0.3);
        return;
      case 'land': if (e.actor === 0) { this.dip.v -= Math.min(e.speed, 9) * 0.13 * S.shake; this.hands.land(e.speed); } return;
      case 'hit': if (e.victim === 0) { this.roll.v += (e.dir.x * r.x + e.dir.z * r.z) * 0.9 * S.shake; this.dip.v -= 0.25 * S.shake; } return;
      case 'playerDied': this.cause = this.explain(e, g); this.wasLoadout = p.hands.slots.slice(0, 2).flatMap((s) => (s ? [s.def.id] : [])); if (!this.wasLoadout.length) this.wasLoadout = ['tarnp9']; return;
    }
  }

  /** Says plainly what killed the player. */
  private explain(e: Extract<GameEvent, { type: 'playerDied' }>, g: GameSim): string[] {
    const who = g.enemies.find((x) => x.id === e.attacker), tally = `Hostiles down: ${g.kills}. Shots on target: ${g.shotsHit} of ${g.shotsFired}.`;
    if (!e.zone) return ['You bled out. A bandage stops bleeding.', tally];
    if (!who || !e.weapon) return ['You fell too far.', tally];
    const part = e.zone === 'head' ? 'in the head' : e.zone === 'torso' ? (g.player.vest > 0 ? 'in the torso, through your vest' : 'in the torso, with your vest spent') : 'in the arm or leg';
    return [`${who.title ?? `${who.faction.article} ${who.faction.name} ${who.faction.ranks[who.tier.id]}`} shot you ${part}, from ${Math.max(1, Math.round(e.distance))} m with a ${WEAPONS[e.weapon].name}.`, tally];
  }

  /** Camera, world, bodies, effects and hands for the current state. */
  private view(dt: number, look = { x: 0, y: 0 }): void {
    const g = this.sim, p = g.player, S = this.settings, h = p.hands, ads = smooth(h.ads), eye = p.eye(), c = this.camera;
    stepSpring(this.roll, 0, 210, 15, dt); stepSpring(this.punch, 0, 260, 22, dt); stepSpring(this.dip, 0, 150, 15, dt);
    const st = p.stride * Math.PI, bob = S.sway * clamp01(p.speed / 4) * (p.airborne ? 0 : 1) * lerp(1, 0.15, ads) * (p.sprinting ? 1.7 : 1), r = rightOf(p.yaw), side = Math.cos(st) * 0.012 * bob, fall = p.dead ? smooth(this.deadT / 0.75) : 0;
    c.position.set(eye.x + r.x * side, eye.y - Math.abs(Math.sin(st)) * 0.022 * bob + this.dip.x - fall * 0.72, eye.z + r.z * side);
    // Only roll is shaken: turning the view would move the sights away from where bullets go.
    const vault = p.vault ? Math.sin(p.vault.t * Math.PI) * 0.055 * S.sway : 0;
    c.rotation.set(p.pitch - fall * p.pitch * 0.7, p.yaw, -p.lean * PLAYER.lean.roll * DEG * 0.75 + this.roll.x * 0.11 + vault + fall * 1.05 + Math.cos(st) * 0.0035 * bob, 'YXZ');
    const wide = Math.atan(Math.tan((S.fov * DEG) / 2) * (9 / 16)), zoom = lerp(1, h.weapon?.def.handling.adsZoom ?? 1, ads), run = p.sprinting ? 1 : 0;
    this.sprintFov = damp(this.sprintFov, run * S.sway, 7, dt);
    const fov = (2 * Math.atan((Math.tan(wide) / zoom) * (1 + this.sprintFov * 0.045 + this.punch.x * 0.06))) / DEG;
    if (Math.abs(c.fov - fov) > 1e-3) c.fov = fov;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.world.update(g, c.position, this.time); this.cast.update(g, dt); this.effects.update(g, c.position, dt); this.hands.update(g, c, fov, look, dt);
    // Mist stays outside: under a roof the air is clear for a few metres.
    const roof = g.world.raycast(eye, { x: 0, y: 1, z: 0 }, 5, SIGHT); this.world.shared.uFogClear.value = damp(this.world.shared.uFogClear.value, roof ? 13 : 0, 2.5, dt || 1);
    // Eyes adapt between daylight and dark rooms.
    const f = dirFrom(p.yaw, p.pitch), a = this.light.sample(eye), b = this.light.sample({ x: eye.x + f.x * 4, y: eye.y + f.y * 4, z: eye.z + f.z * 4 }), l = (a[0] + a[1] + a[2] + b[0] + b[1] + b[2]) / 6;
    if (!this.bot && this.profile) this.hud.advise(this.mode !== 'play' ? null : this.place === 'hideout' ? this.coach.shelter(g, this.profile, S) : this.coach.field(g, this.profile, S, l, dt));
    // At night and underground the dark stays dark, and the torch earns its place.
    const want = 2 * Math.min(2.1, Math.max(0.85, (0.15 / Math.max(l, 0.006)) ** 0.5)); this.exposure = damp(this.exposure, want, want > this.exposure ? 3 : 2.2, dt || 1);
  }
  private sprintFov = 0;

  /** Slow camera move behind the title. */
  private drift(dt: number): void {
    const t = this.time * 0.05, c = this.camera;
    c.position.set(-7.5 + Math.sin(t) * 1.2, 2.1 + Math.sin(t * 0.7) * 0.2, 2.2 + Math.cos(t * 0.8) * 0.6); c.rotation.set(0.1, 1.42 + Math.sin(t * 0.9) * 0.05, 0, 'YXZ'); c.fov = 50; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.world.update(this.sim, c.position, this.time); this.cast.update(this.sim, dt); this.effects.update(this.sim, c.position, dt); this.exposure = 2;
  }

  private draw(hands: boolean): void {
    const p = this.sim.player, hurt = clamp01(p.recentDamage / 45) * (1 - ramp(p.sinceHurt, 0.1, 1.2));
    this.renderer.info.reset();
    this.post.render(this.world.scene, this.camera, hands && this.mode !== 'title' ? this.hands.scene : null, this.hands.camera, this.mode === 'title' ? { hurt: 0, suppress: 0, health: 1, dead: 0, time: this.time, exposure: this.exposure } : { hurt, suppress: p.dead ? 0 : p.suppression, health: p.health / 100, dead: p.dead ? smooth(this.deadT / 1.6) : 0, time: this.time, exposure: this.exposure });
  }

  // ---- Test hooks -----------------------------------------------------------------------------------------------

  /** Moves the player and advances the game by hand. Only used by tests in development. */
  debug(o: { x?: number; y?: number; z?: number; yaw?: number; pitch?: number; steps?: number; input?: Partial<ReturnType<Input['frame']>>; hold?: boolean }): void {
    const p = this.sim.player;
    if (o.x !== undefined) p.pos.x = o.x; if (o.y !== undefined) p.pos.y = o.y; if (o.z !== undefined) p.pos.z = o.z; if (o.yaw !== undefined) p.yaw = o.yaw; if (o.pitch !== undefined) p.pitch = o.pitch;
    const idle = this.input.frame(p, 1 / 60);
    for (let i = 0; i < (o.steps ?? 0); i++) { const edge = i === 0 ? o.input : { ...o.input, firePressed: false, reload: false, inspect: false, check: false, mode: false, interact: false, jump: false, slot: -1, bandage: false, medkit: false }; this.sim.update(1 / 60, { ...idle, ...edge }); this.view(1 / 60); for (const e of this.sim.events) this.react(e, this.sim); this.sim.events.length = 0; this.hud.update(this.sim, 1 / 60, ''); }
    this.view(0); this.draw(true);
  }
  get info() { return { ...this.renderer.info.render, ...this.size, programs: this.renderer.info.programs?.length, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures }; }
}
