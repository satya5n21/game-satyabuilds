import { type V3, angleDelta, clamp01, yawOf, sub } from '../core/math.ts';
import { LINES } from '../audio/synth.ts';
import { FIRE_MODE_LABEL } from '../data/weapons.ts';
import { estimate, loadedRounds } from '../sim/armoury.ts';
import type { GameEvent } from '../sim/events.ts';
import type { GameSim } from '../sim/game.ts';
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
    this.fps = el('fps', this.root);
  }

  private set(e: HTMLElement, t: string): void { if (this.text.get(e) !== t) { this.text.set(e, t); e.textContent = t; } }

  reset(): void {
    for (const a of this.arcs) a.el.remove(); for (const l of this.lines) l.el.remove();
    this.arcs = []; this.lines = []; this.notices.replaceChildren(); this.last = { stance: '', slot: -1, state: '', item: -1 }; this.weapon.hide(); this.body.hide(); this.objective.hide(); this.stance.hide(); this.markerT = 0;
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

  showObjective(g: GameSim, seconds = 5): void {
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
        } else if (e.attacker === 0) { this.markerT = e.killed ? 0.32 : 0.16; this.marker.classList.toggle('kill', e.killed); this.marker.classList.toggle('armour', e.armoured && !e.killed); if (e.killed) this.showObjective(g, 3); }
        return;
      case 'callout': {
        if (!this.s.captions) return;
        // Several enemies saying the same thing at once read as one line.
        if (this.lines.some((x) => x.text === e.line && x.t > 1.2)) return;
        const l = el('caption', this.captions), arrow = el('arrow', l, 'span'), t = el('line', l, 'span'); t.textContent = LINES[e.line].text;
        this.lines.push({ el: l, pos: e.pos, t: 2.6, arrow, text: e.line });
        if (this.lines.length > 4) this.lines.shift()!.el.remove();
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
    if (t) this.set(this.prompt, `${keyName(S.keys.interact)}   ${t.label}`);
    const using = h.state === 'use' && h.using; this.use.classList.toggle('on', !!using);
    if (using) (this.useBar.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp01(h.t / h.dur)})`;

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

const tubeText = (n: number, cap: number): string => (n <= 0 ? 'Tube empty' : n >= cap ? 'Tube full' : n > cap / 2 ? 'More than half' : 'Less than half');
