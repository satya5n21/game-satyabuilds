import { type V3, angleDelta, clamp01, yawOf, sub } from '../core/math.ts';
import { LINES } from '../audio/synth.ts';
import { EXTRACT } from '../data/contracts.ts';
import { FIRE_MODE_LABEL } from '../data/weapons.ts';
import { estimate, loadedRounds } from '../sim/armoury.ts';
import type { GameEvent } from '../sim/events.ts';
import type { GameSim } from '../sim/game.ts';
import { type Camera, Vector3 } from 'three';
import { FACTIONS } from '../data/factions.ts';
import { ZONE_NAME, zoneAt } from '../levels/district.ts';
import type { Goal } from '../sim/mission.ts';
import type { Tip } from './coach.ts';
import { type Settings, keyName } from './settings.ts';

const el = (cls: string, parent: HTMLElement, tag = 'div'): HTMLElement => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };

/** A piece of the HUD that shows for a while and then fades. */
class Panel {
  readonly root: HTMLElement; private left = 0; private on = false;
  constructor(cls: string, parent: HTMLElement) { this.root = el(`panel ${cls}`, parent); }
  show(seconds: number): void { this.left = Math.max(this.left, seconds); }
  hide(): void { this.left = 0; }
  update(dt: number): boolean { this.left -= dt; const on = this.left > 0; if (on !== this.on) { this.on = on; this.root.classList.toggle('on', on); } return on; }
}

/** Contextual display: every part stays hidden until it has something to say. */
export class Hud {
  readonly root: HTMLElement;
  private s: Settings;
  private weapon: Panel; private wName: HTMLElement; private wAmmo: HTMLElement; private wSpare: HTMLElement;
  private body: Panel; private hp: HTMLElement; private hpText: HTMLElement; private vest: HTMLElement; private vestText: HTMLElement; private supplies: HTMLElement;
  private stamina: Panel; private staminaBar: HTMLElement; private stance: Panel; private prompt: HTMLElement; private bleeding: HTMLElement; private objective: Panel; private notices: HTMLElement; private captions: HTMLElement; private damage: HTMLElement;
  private dot: HTMLElement; private cross: HTMLElement; private marker: HTMLElement; private markerT = 0; private fps: HTMLElement; private use: HTMLElement; private useBar: HTMLElement;
  private arcs: { el: HTMLElement; from: V3; t: number }[] = []; private lines: { el: HTMLElement; pos: V3; t: number; arrow: HTMLElement; text: string }[] = [];
  private text = new Map<HTMLElement, string>(); private last = { stance: '', slot: -1, state: '', item: -1 };

  constructor(parent: HTMLElement, settings: Settings) {
    this.s = settings; this.root = el('hud', parent);
    this.damage = el('damage', this.root);
    this.cross = el('cross', this.root); this.dot = el('dot', this.root); this.marker = el('marker', this.root);
    this.prompt = el('prompt', this.root); this.use = el('use', this.root); this.useBar = el('bar', this.use); el('fill', this.useBar);
    this.notices = el('notices', this.root); this.captions = el('captions', this.root); this.captions.setAttribute('aria-live', 'polite');
    this.weapon = new Panel('weapon', this.root); this.wName = el('name', this.weapon.root); this.wAmmo = el('ammo', this.weapon.root); this.wSpare = el('spare', this.weapon.root);
    this.body = new Panel('body', this.root);
    const row = (label: string): [HTMLElement, HTMLElement] => { const r = el('row', this.body.root); el('label', r).textContent = label; const b = el('bar', r), f = el('fill', b); return [f, el('value', r)]; };
    [this.hp, this.hpText] = row('Health'); [this.vest, this.vestText] = row('Vest'); this.supplies = el('supplies', this.body.root);
    this.bleeding = el('bleeding', this.root);
    this.stamina = new Panel('stamina', this.root); this.staminaBar = el('fill', el('bar', this.stamina.root));
    this.stance = new Panel('stance', this.root); this.objective = new Panel('objective', this.root);
    this.fps = el('fps', this.root); this.exit = el('exit', this.root); this.exitName = el('exit-name', this.exit); this.exitLeft = el('exit-left', this.exit); this.marks = el('marks', this.root);
    this.tip = el('tip', this.root); this.tipText = el('tip-text', this.tip); this.tip.setAttribute('aria-live', 'polite');
    this.signal = el('signal', this.root); el('signal-name', this.signal).textContent = 'Receiver'; this.signalBars = Array.from({ length: 8 }, () => el('tick', this.signal, 'i'));
  }
  private tip!: HTMLElement; private tipText!: HTMLElement; private tipId = '';
  private signal: HTMLElement; private signalBars: HTMLElement[]; private zone = ''; private talk = 0; private calling = false;
  private exit: HTMLElement; private exitName: HTMLElement; private exitLeft: HTMLElement; private marks: HTMLElement; private marksT = 0; private spots: { el: HTMLElement; dist: HTMLElement; pos: V3; w: number; h: number; /** Stays at the edge of the view when the place is out of sight. */ edge: boolean }[] = [];

  private set(e: HTMLElement, t: string): void { if (this.text.get(e) !== t) { this.text.set(e, t); e.textContent = t; } }

  reset(): void {
    for (const a of this.arcs) a.el.remove(); for (const l of this.lines) l.el.remove();
    this.arcs = []; this.lines = []; this.notices.replaceChildren(); this.last = { stance: '', slot: -1, state: '', item: -1 }; for (const s of this.spots) s.el.remove(); this.spots = []; this.marksT = 0; this.exit.classList.remove('on'); this.weapon.hide(); this.body.hide(); this.objective.hide(); this.stance.hide(); this.markerT = 0; this.zone = ''; this.calling = false; this.advise(null);
  }

  /** Advice for a new player, with a sign where it points somewhere. */
  advise(t: Tip | null): void {
    const id = t?.id ?? ''; if (t) this.set(this.tipText, t.text); if (t?.at) this.marksT = 1;
    if (id === this.tipId) return; this.tipId = id; this.tip.classList.toggle('on', !!t);
    if (t?.at) { this.clearSigns(); this.sign(t.at.name, t.at.pos, 'goal', 0.5); }
  }

  notice(text: string): void {
    // Repeating the same notice refreshes it instead of stacking copies.
    for (const c of [...this.notices.children]) if (c.textContent === text) c.remove();
    const e = el('notice', this.notices); e.textContent = text;
    while (this.notices.children.length > 3) this.notices.firstElementChild!.remove();
    setTimeout(() => { e.classList.add('gone'); setTimeout(() => e.remove(), 400); }, 2600);
  }

  showBody(seconds = 4): void { this.body.show(seconds); }
  showWeapon(seconds = 3): void { this.weapon.show(seconds); }

  showGoals(goals: Goal[], seconds = 5): void {
    this.text.delete(this.objective.root); this.objective.root.replaceChildren();
    for (const q of goals) { const l = el(`goal${q.done ? ' done' : ''}${q.optional ? ' extra' : ''}`, this.objective.root); l.textContent = q.text; }
    this.objective.show(seconds);
  }

  /** Goals and signs in the world. In short, only the next thing to do; in full, optional goals and every way out. */
  private showMission(g: GameSim, seconds: number, full: boolean): void {
    const m = g.mission!, done = m.primaryDone(), goals = m.goals(), ways = m.ways(), put = (name: string, pos: V3, cls: string, edge = false): void => this.sign(name, pos, cls, 1.6, edge);
    this.showGoals(full ? goals : goals.filter((q) => !q.optional), seconds); this.marksT = seconds; this.clearSigns();
    if (!done) put(m.place.name, m.place.centre, 'goal');
    if (!full) {
      // Only what matters next: the goal, or the nearest open way out once it is done.
      const near = ways.find((w) => w.open), extra = goals.filter((q) => q.optional && !q.done).length;
      if (done && near) put(`Way out: ${near.exit.name}`, near.exit.pos, 'out', true);
      el('more', this.objective.root).textContent = `${extra ? `${extra} optional goal${extra === 1 ? '' : 's'}. ` : ''}${keyName(this.s.keys.objective)} for ${extra ? 'these and ' : ''}every way out`; return;
    }
    for (const w of ways) {
      put(`${w.open ? 'Way out' : 'Closed way out'}: ${w.exit.name}`, w.exit.pos, w.open ? 'out' : 'out shut'); const n = w.exit.needs; if (!w.open && n!.kind === 'power') put(n!.label, n!.at, 'out');
      const l = el(`goal way${w.open ? '' : ' shut'}`, this.objective.root); l.textContent = w.text;
    }
  }

  private clearSigns(): void { for (const s of this.spots) s.el.remove(); this.spots = []; }
  private sign(name: string, pos: V3, cls: string, up = 1.6, edge = false): void { const e = el(`mark ${cls}`, this.marks); el('mark-name', e).textContent = name; const dist = el('mark-dist', e); dist.textContent = '000 m'; this.spots.push({ el: e, dist, pos: { x: pos.x, y: pos.y + up, z: pos.z }, w: e.offsetWidth, h: e.offsetHeight, edge: cls === 'goal' || edge }); }

  /** Moves the signs with the view. */
  place(g: GameSim, camera: Camera, dt: number): void {
    this.marksT -= dt; this.marks.classList.toggle('on', this.marksT > 0); if (this.marksT <= 0) return;
    const v = new Vector3(), p = g.player.pos, W = this.root.clientWidth, H = this.root.clientHeight, taken: [number, number, number, number][] = [];
    for (const s of this.spots) {
      v.set(s.pos.x, s.pos.y, s.pos.z).applyMatrix4(camera.matrixWorldInverse); const behind = v.z > -0.1; v.applyMatrix4(camera.projectionMatrix);
      const off = behind || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02; s.el.classList.toggle('off', off && !s.edge); s.el.classList.toggle('side', off && s.edge);
      if (off && s.edge) {
        const right = angleDelta(g.player.yaw, yawOf(sub(s.pos, p))) < 0; s.el.classList.toggle('right', right); s.el.style.setProperty('--lift', '0px'); s.el.style.top = '46%'; s.el.style.left = right ? `calc(100% - ${s.w / 2 + 40}px)` : `${s.w / 2 + 40}px`;
        this.set(s.dist, `${Math.round(Math.hypot(s.pos.x - p.x, s.pos.z - p.z))} m`); continue;
      }
      // Signs in the same direction stack upwards; each point stays where it is, on a thin stem.
      let lift = 0; if (!off) {
        const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H, hits = (): [number, number, number, number] | undefined => taken.find((r) => Math.abs(r[0] - x) < (r[2] + s.w) / 2 + 10 && y - lift > r[1] - r[3] && y - lift - s.h < r[1]);
        for (let r = hits(), n = 0; r && n < 8; r = hits(), n++) lift = y - r[1] + r[3] + 1;
        taken.push([x, y - lift, s.w, s.h]);
      }
      s.el.style.setProperty('--lift', `${Math.round(lift)}px`); s.el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`; s.el.style.top = `${(0.5 - v.y * 0.5) * 100}%`;
      this.set(s.dist, `${Math.round(Math.hypot(s.pos.x - p.x, s.pos.z - p.z))} m`);
    }
  }

  showObjective(g: GameSim, seconds = 5, full = false): void {
    if (g.mission) { this.showMission(g, seconds, full); return; }
    if (g.level.safe) return;
    const n = g.aliveEnemies();
    this.set(this.objective.root, !g.enemies.length ? 'Pick a weapon, then start the exercise at the board' : n ? `Clear the yard: ${n} of ${g.enemies.length} hostiles left` : 'Yard clear. Start again at the board in the armoury');
    this.objective.show(seconds);
  }

  handle(e: GameEvent, g: GameSim): void {
    switch (e.type) {
      case 'notice': this.notice(e.text); if (/hostiles in the yard/.test(e.text)) this.showObjective(g); return;
      case 'hit':
        if (e.victim === 0) {
          const from = { x: g.player.pos.x - e.dir.x * 10, y: 0, z: g.player.pos.z - e.dir.z * 10 }, a = el('arc', this.damage);
          a.style.setProperty('--w', String(clamp01(0.45 + e.damage / 60))); this.arcs.push({ el: a, from, t: 1.6 });
          if (this.arcs.length > 6) this.arcs.shift()!.el.remove();
          this.body.show(5);
        } else if (e.attacker === 0) { this.markerT = e.killed ? 0.32 : 0.16; this.marker.classList.toggle('kill', e.killed); this.marker.classList.toggle('armour', e.armoured && !e.killed); if (e.killed && !g.mission) this.showObjective(g, 3); }
        return;
      case 'callout': {
        if (!this.s.captions) return;
        if (Math.hypot(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z) > 55) return;
        // Several enemies saying the same thing at once read as one line.
        if (this.lines.some((x) => x.text === e.line && x.t > 1.2)) return;
        const l = el('caption', this.captions), arrow = el('arrow', l, 'span'), t = el('line', l, 'span'); const f = e.line === 'chatter' ? g.enemies.find((q) => q.id === e.actor)?.faction ?? FACTIONS.ashline : null; t.textContent = f ? f.chatter[this.talk++ % f.chatter.length] : LINES[e.line].text;
        this.lines.push({ el: l, pos: e.pos, t: f ? 5 : 2.6, arrow, text: e.line });
        if (this.lines.length > 4) this.lines.shift()!.el.remove();
        return;
      }
      case 'objective': this.showMission(g, 8, false); this.notice(e.text); return;
      case 'extract': if (e.phase === 'left') this.notice('You left the way out. The countdown starts over'); return;
      case 'alarm': {
        const near = Math.hypot(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z) < 60;
        if (e.phase === 'calling' && near) { this.calling = true; this.notice(e.how === 'radio' ? 'Someone is calling for help on the radio' : 'Someone is at the alarm panel'); }
        else if (e.phase === 'stopped' && this.calling) { this.calling = false; this.notice(e.how === 'radio' ? 'The radio call was cut off' : 'The alarm was not raised'); }
        else if (e.phase === 'raised') { this.calling = false; this.notice('Alarm raised. More of them are coming'); }
        return;
      }
      case 'bleed': this.body.show(4); if (e.started) this.notice('You are bleeding'); return;
      case 'heal': this.body.show(4); return;
      case 'cleared': this.objective.show(8); this.set(this.objective.root, `Yard clear. ${g.shotsHit} of ${g.shotsFired} shots hit`); return;
      case 'mech': if (e.actor === 0 && (e.sound === 'selector' || e.sound === 'magIn' || e.sound === 'magTap' || e.sound === 'shell' || e.sound === 'dry')) this.weapon.show(3); return;
    }
  }

  update(g: GameSim, dt: number, fps: string): void {
    const p = g.player, h = p.hands, w = h.weapon, S = this.s;
    // Weapon: name, mode and a feel for how full the magazine is.
    if (h.active !== this.last.slot || (w?.id ?? -1) !== this.last.item) { this.last.slot = h.active; this.last.item = w?.id ?? -1; if (w) this.weapon.show(3.2); }
    if (S.exactAmmo && w && h.sinceShot < 1.5) this.weapon.show(2);
    if (this.weapon.update(dt) && w) {
      const tube = w.def.reload.type === 'tube', spare = h.spareMags(w.def.id).filter((m) => m.rounds > 0).length;
      this.set(this.wName, `${w.def.name}  ${FIRE_MODE_LABEL[w.def.modes[w.mode]]}`);
      this.set(this.wAmmo, S.exactAmmo ? `${w.mag ? w.mag.rounds : w.tube}${w.chambered ? '+1' : ''}` : h.state === 'reload' ? 'Reloading' : tube ? tubeText(w.tube, w.def.capacity) : w.mag ? (loadedRounds(w) === 1 ? 'Last round' : estimate(w.mag.rounds, w.mag.capacity)) : 'No magazine');
      this.set(this.wSpare, tube ? `${h.shells} shells` : `${spare} spare magazine${spare === 1 ? '' : 's'}`);
    }
    if (p.health < 30) this.body.show(1);
    if (this.body.update(dt)) {
      this.hp.style.transform = `scaleX(${clamp01(p.health / 100)})`; this.vest.style.transform = `scaleX(${clamp01(p.vest / 90)})`; this.hp.classList.toggle('low', p.health < 35);
      this.set(this.hpText, String(Math.ceil(p.health))); this.set(this.vestText, p.vest > 0 ? String(Math.ceil(p.vest)) : 'Spent');
      this.set(this.supplies, `${h.supplies.bandage} bandage${h.supplies.bandage === 1 ? '' : 's'}  ${h.supplies.medkit} medkit${h.supplies.medkit === 1 ? '' : 's'}`);
    }
    this.bleeding.classList.toggle('on', p.bleeding && !p.dead);
    if (p.bleeding) this.set(this.bleeding, h.supplies.bandage > 0 ? `Bleeding. ${keyName(S.keys.bandage)} to bandage` : 'Bleeding. No bandages left');
    if (p.stamina < 97) this.stamina.show(0.6);
    if (this.stamina.update(dt)) { this.staminaBar.style.transform = `scaleX(${clamp01(p.stamina / 100)})`; this.staminaBar.classList.toggle('low', p.stamina < 22); }
    const st = p.crouch > 0.5 ? 'Crouched' : p.walking ? 'Walking' : 'Standing';
    if (st !== this.last.stance) { if (this.last.stance) { this.set(this.stance.root, st); this.stance.show(1.4); } this.last.stance = st; }
    this.stance.update(dt); this.objective.update(dt);

    const t = g.target;
    this.prompt.classList.toggle('on', !!t); this.dot.classList.toggle('on', !!t && h.ads < 0.5);
    if (g.searching) { this.prompt.classList.add('on'); this.set(this.prompt, `Searching. ${keyName(S.keys.interact)} to stop`); }
    else if (g.working) { this.prompt.classList.add('on'); this.set(this.prompt, `Stay with it. ${keyName(S.keys.interact)} to stop`); }
    else if (t) this.set(this.prompt, `${keyName(S.keys.interact)}   ${t.label}`);
    const part = h.state === 'use' && h.using ? h.t / h.dur : g.searching ? g.searching.t / g.searching.stash.time : g.working ? g.working.t / g.working.machine.time : -1; this.use.classList.toggle('on', part >= 0);
    if (part >= 0) (this.useBar.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp01(part)})`;
    const m = g.mission; this.exit.classList.toggle('on', !!m && (!!m.leaving || m.outcome === 'extracted'));
    if (m?.leaving) { this.set(this.exitName, m.outcome ? 'Extracted' : `Leaving by ${m.leaving.exit.name}`); this.set(this.exitLeft, m.outcome ? '' : (Math.max(0, EXTRACT.seconds - m.leaving.t)).toFixed(1)); }

    const power = m && !m.outcome ? m.signal() : null; this.signal.classList.toggle('on', !!power); if (power) this.signalBars.forEach((b, i) => b.classList.toggle('lit', power * 8 > i + 0.4));
    if (m) { const z = zoneAt(p.pos); if (z !== this.zone) { if (this.zone) this.notice(ZONE_NAME[z]); this.zone = z; } }

    this.cross.classList.toggle('on', S.crosshair && !!w && h.ads < 0.3 && !p.sprinting && !p.dead);
    if (S.crosshair && w) this.cross.style.setProperty('--gap', `${Math.round(h.spread(w, p) * 9 + 3)}px`);
    this.markerT -= dt; this.marker.classList.toggle('on', S.hitMarker && this.markerT > 0);
    this.fps.classList.toggle('on', S.showFps); if (S.showFps) this.set(this.fps, fps);

    this.arcs = this.arcs.filter((a) => {
      a.t -= dt; if (a.t <= 0) { a.el.remove(); return false; }
      a.el.style.transform = `rotate(${-angleDelta(p.yaw, yawOf(sub(a.from, p.pos)))}rad)`; a.el.style.opacity = String(clamp01(a.t / 0.7)); return true;
    });
    this.lines = this.lines.filter((l) => {
      l.t -= dt; if (l.t <= 0) { l.el.remove(); return false; }
      const a = angleDelta(p.yaw, yawOf(sub(l.pos, p.pos)));
      l.arrow.style.transform = `rotate(${-a}rad)`; l.el.style.opacity = String(clamp01(l.t / 0.5)); return true;
    });
  }
}

/**
 * Draws one of every kind of sign, almost invisibly, over the loading cover. The browser builds a graphics program the first time
 * it draws certain shapes, which froze the game for a quarter of a second at the first hit taken. Returns the way to remove it.
 */
export function warmHud(parent: HTMLElement): () => void {
  const root = el('hud on warm', parent), arcs = el('damage', root);
  for (const [turn, fade] of [[0, 1], [0.8, 0.55]]) { const a = el('arc', arcs); a.style.setProperty('--w', '0.8'); a.style.transform = `rotate(${turn}rad)`; a.style.opacity = String(fade); }
  el('cross on', root); el('dot on', root); for (const k of ['', ' armour', ' kill']) el(`marker on${k}`, root);
  const c = el('caption', el('captions', root)), arrow = el('arrow', c, 'span'); arrow.style.transform = 'rotate(0.7rad)'; el('line', c, 'span').textContent = 'Contact!'; c.style.opacity = '0.6';
  for (const k of ['goal', 'out', 'out shut']) { const m = el(`mark ${k}`, el('marks on', root)); m.style.cssText = 'left:50%;top:50%;--lift:20px'; el('mark-name', m).textContent = 'Way out'; }
  el('fill', el('bar', el('use on', root))).style.transform = 'scaleX(0.4)'; const x = el('exit on', root); el('exit-left', x).textContent = '10.0';
  return () => { root.remove(); };
}

const tubeText = (n: number, cap: number): string => (n <= 0 ? 'Tube empty' : n >= cap ? 'Tube full' : n > cap / 2 ? 'More than half' : 'Less than half');
