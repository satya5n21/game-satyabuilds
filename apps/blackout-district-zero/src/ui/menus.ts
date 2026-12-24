import { ACTION_LABEL, type Action, DEFAULTS, type Quality, RANGE, type Settings, keyName } from './settings.ts';

export interface MenuHost {
  play(): void; resume(): void; restart(): void; again(): void; quit(): void; hideout(): void; newGame(): void; continue(): void;
  /** Whether a saved game exists, where the player is, and whether they came from a saved game. */
  saved(): boolean; place(): 'hideout' | 'yard' | 'field'; hasProfile(): boolean;
  exportSave(): void; importSave(text: string): string | null;
  /** Called after any change, with the settings already updated. */
  changed(): void;
  sound(kind: 'move' | 'press'): void;
}

type Screen = 'title' | 'pause' | 'settings' | 'death' | 'ask' | null;
type Tab = 'Controls' | 'Keys' | 'View' | 'Graphics' | 'Sound' | 'Save' | 'Test';
type NumberKey = keyof typeof RANGE;
type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement | null, text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent?.append(e); return e; };

export class Menus {
  screen: Screen = null;
  readonly root: HTMLElement;
  private back: Screen = 'title'; private tab: Tab = 'Controls'; private s: Settings; private host: MenuHost; private capture: { action: Action; button: HTMLElement } | null = null; private death: string[] = []; private question: { title: string; text: string; yes: string; run: (() => void) | null; back: Screen } | null = null; private saveNote = '';

  constructor(parent: HTMLElement, settings: Settings, host: MenuHost) {
    this.s = settings; this.host = host; this.root = make('div', 'menu', parent);
    // Capture phase, so a key being assigned never reaches the game or the browser.
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') this.show('settings'); else this.assign(e.code); return; }
      if (e.code === 'Escape' && this.screen === 'settings') { e.preventDefault(); this.show(this.back); }
      if (e.code === 'Escape' && this.screen === 'ask') { e.preventDefault(); this.show(this.question!.back); }
    }, true);
    this.root.addEventListener('mousedown', (e) => { if (!this.capture) return; e.preventDefault(); e.stopPropagation(); this.assign(`Mouse${e.button}`); }, true);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(screen: Screen): void {
    if (screen === 'settings' && this.screen !== 'settings' && this.screen) this.back = this.screen;
    const list = this.root.querySelector('.fields'), kept = list && this.screen === screen && list.getAttribute('data-tab') === this.tab ? list.scrollTop : 0;
    this.screen = screen; this.capture = null; this.root.replaceChildren(); this.root.dataset.screen = screen ?? '';
    if (screen === 'title') this.title(); else if (screen === 'pause') this.pause(); else if (screen === 'settings') this.settings(); else if (screen === 'death') this.dead(); else if (screen === 'ask') this.asking();
    if (kept) this.root.querySelector('.fields')!.scrollTop = kept;
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }
  showDeath(lines: string[]): void { this.death = lines; this.show('death'); }

  /** Asks before something that cannot be undone. */
  private ask(title: string, text: string, yes: string, run: () => void): void { this.question = { title, text, yes, run, back: this.screen }; this.show('ask'); }
  tell(title: string, text: string): void { this.question = { title, text, yes: 'Back', run: null, back: this.screen }; this.show('ask'); }
  private asking(): void {
    const q = this.question!, m = make('main', 'side', this.root); make('h2', '', m, q.title); make('p', 'cause', m, q.text); const n = make('nav', '', m);
    if (q.run) { this.button(n, 'Go back', () => this.show(q.back), 'primary'); this.button(n, q.yes, q.run); } else this.button(n, q.yes, () => this.show(q.back), 'primary');
  }

  private button(parent: HTMLElement, text: string, run: () => void, cls = ''): HTMLButtonElement {
    const b = make('button', cls, parent, text); b.type = 'button';
    b.addEventListener('pointerenter', () => this.host.sound('move')); b.addEventListener('click', () => { this.host.sound('press'); run(); });
    return b;
  }

  private title(): void {
    const m = make('main', 'title', this.root), h = make('h1', '', m); make('span', 'big', h, 'Blackout'); make('span', 'sub', h, 'District Zero');
    const n = make('nav', '', m);
    const saved = this.host.saved();
    if (saved) this.button(n, 'Continue', () => this.host.continue(), 'primary');
    this.button(n, 'New game', () => { if (saved) this.ask('Start over?', 'A new game replaces the saved one: stash, money and experience. You can export the old save first, under Settings.', 'Start a new game', () => this.host.newGame()); else this.host.newGame(); }, saved ? '' : 'primary');
    this.button(n, 'Training yard', () => this.host.play()); this.button(n, 'Settings', () => this.show('settings'));
    make('p', 'about', m, 'Take a contract, go in, and get out with what you find. If you die out there, you lose what you carried.');
    const k = make('dl', 'keys', this.root), S = this.s.keys, row = (a: string, b: string): void => { make('dt', '', k, a); make('dd', '', k, b); };
    row([S.forward, S.left, S.back, S.right].map(keyName).join(' '), 'Move'); row(keyName(S.sprint), 'Sprint'); row(keyName(S.crouch), 'Crouch'); row(keyName(S.jump), 'Jump or vault'); row(`${keyName(S.leanLeft)} ${keyName(S.leanRight)}`, 'Lean'); row(keyName(S.aim), 'Aim'); row(keyName(S.reload), 'Reload'); row(keyName(S.check), 'Check magazine'); row(keyName(S.interact), 'Interact'); row(`${keyName(S.bandage)} ${keyName(S.medkit)}`, 'Bandage, medkit'); row(keyName(S.inventory), 'Inventory'); row(keyName(S.objective), 'Objectives and ways out');
  }

  private pause(): void {
    const m = make('main', 'side', this.root); make('h2', '', m, 'Paused'); const n = make('nav', '', m);
    this.button(n, 'Resume', () => this.host.resume(), 'primary'); this.button(n, 'Settings', () => this.show('settings'));
    const at = this.host.place(), lose = 'You lose everything you carry, and the contract stays unfinished. The stash, your money and your experience are safe.';
    if (at === 'yard') { this.button(n, 'Restart from the armoury', () => this.host.restart()); if (this.host.hasProfile()) this.button(n, 'Go back to the hideout', () => this.host.hideout()); }
    if (at === 'field') { this.button(n, 'Abandon deployment', () => this.ask('Abandon the deployment?', lose, 'Abandon it', () => this.host.hideout())); this.button(n, 'Exit to title', () => this.ask('Leave in the middle of a deployment?', `This counts as abandoning it. ${lose}`, 'Abandon it and exit', () => this.host.quit())); }
    else this.button(n, 'Exit to title', () => this.host.quit());
  }

  private dead(): void {
    const m = make('main', 'side', this.root); make('h2', '', m, 'You died'); for (const l of this.death) make('p', 'cause', m, l); const n = make('nav', '', m);
    if (this.host.place() === 'field') { this.button(n, 'See what is left', () => this.host.hideout(), 'primary'); return; }
    this.button(n, 'Go again with the same weapons', () => this.host.again(), 'primary'); this.button(n, 'Restart from the armoury', () => this.host.restart()); this.button(n, 'Exit to title', () => this.host.quit());
  }

  // ---- Settings -------------------------------------------------------------------------------------------------

  private settings(): void {
    const m = make('main', 'settings', this.root), top = make('header', '', m); make('h2', '', top, 'Settings');
    const tabs = make('div', 'tabs', top); tabs.setAttribute('role', 'tablist');
    for (const t of ['Controls', 'Keys', 'View', 'Graphics', 'Sound', 'Save', 'Test'] as Tab[]) { const b = this.button(tabs, t, () => { this.tab = t; this.show('settings'); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t === this.tab)); }
    const f = make('div', 'fields', m); f.dataset.tab = this.tab; const pct = (v: number): string => `${Math.round(v * 100)}%`;
    if (this.tab === 'Controls') {
      this.slider(f, 'Mouse sensitivity', 'sensitivity', (v) => v.toFixed(2)); this.slider(f, 'Sensitivity while aiming', 'adsSensitivity', (v) => v.toFixed(2)); this.toggle(f, 'Invert vertical look', 'invertY');
      this.toggle(f, 'Aim: press once to stay aimed', 'aimToggle'); this.toggle(f, 'Crouch: press once to stay down', 'crouchToggle'); this.toggle(f, 'Lean: press once to stay leaning', 'leanToggle');
    } else if (this.tab === 'Keys') this.keys(f);
    else if (this.tab === 'View') {
      this.slider(f, 'Field of view', 'fov', (v) => `${v}°`); this.slider(f, 'Camera and weapon sway', 'sway', (v) => (v ? pct(v) : 'Off')); this.slider(f, 'Camera shake', 'shake', (v) => (v ? pct(v) : 'Off'));
      this.toggle(f, 'Exact round counter', 'exactAmmo'); this.toggle(f, 'Crosshair when not aiming', 'crosshair'); this.toggle(f, 'Hit marker', 'hitMarker'); this.toggle(f, 'Captions for enemy callouts', 'captions');
    } else if (this.tab === 'Graphics') {
      this.choice(f, 'Quality', ['low', 'medium', 'high'], this.s.quality, (v) => { this.s.quality = v as Quality; }); this.slider(f, 'Resolution scale', 'scale', pct); this.toggle(f, 'Lower resolution when the frame rate drops', 'autoScale'); this.toggle(f, 'Show frame rate', 'showFps');
    } else if (this.tab === 'Save') this.saveTab(f);
    else if (this.tab === 'Test') { this.toggle(f, 'Open every zone', 'openZones'); make('p', 'dim', f, 'The Industrial Zone and the Underground Facility stay closed until your progress opens them, and that part of the game is not built yet. This option opens their gates now, so you can play them. It takes effect at the next deployment.'); }
    else { this.slider(f, 'Everything', 'master', pct); this.slider(f, 'Weapons and world', 'effects', pct); this.slider(f, 'Voices', 'voices', pct); this.slider(f, 'Wind, rain and hum', 'ambience', pct); }
    const foot = make('footer', '', m); this.button(foot, 'Back', () => this.show(this.back), 'primary'); if (this.tab !== 'Save') this.button(foot, 'Reset this page', () => this.reset());
  }

  private saveTab(f: HTMLElement): void {
    make('p', 'dim', f, 'The game saves by itself in the hideout and after every deployment, in this browser only. Clearing the browser\'s data deletes it, so keep a copy if it matters to you.');
    const has = this.host.saved(), a = make('div', 'field', f); make('span', '', a, 'Keep a copy as a file'); const e = this.button(a, 'Export', () => this.host.exportSave(), 'key'); e.disabled = !has;
    const l = make('div', 'field', f); make('span', '', l, 'Load a copy');
    if (this.back !== 'title') make('span', 'dim', l, 'Only from the title screen'); else {
      const i = make('input', '', null); i.type = 'file'; i.accept = '.save,text/plain';
      i.addEventListener('change', () => { void i.files?.[0]?.text().then((t) => { this.saveNote = this.host.importSave(t) ?? 'Loaded. Choose Continue on the title screen.'; this.show('settings'); }); });
      this.button(l, 'Import', () => i.click(), 'key'); if (has) make('p', 'dim', f, 'Importing replaces the save in this browser.');
    }
    if (this.saveNote) { make('p', '', f, this.saveNote); this.saveNote = ''; }
  }

  private slider(f: HTMLElement, label: string, key: NumberKey, text: (v: number) => string): void {
    const l = make('label', 'field', f); make('span', '', l, label); const i = make('input', '', l), out = make('output', '', l, text(this.s[key])); i.type = 'range'; [i.min, i.max, i.step] = RANGE[key].map(String); i.value = String(this.s[key]);
    i.addEventListener('input', () => { this.s[key] = Number(i.value); out.textContent = text(this.s[key]); this.host.changed(); });
  }
  private toggle(f: HTMLElement, label: string, key: BoolKey): void {
    const l = make('label', 'field', f); make('span', '', l, label); const i = make('input', '', l); i.type = 'checkbox'; i.checked = this.s[key];
    i.addEventListener('change', () => { this.s[key] = i.checked; this.host.sound('press'); this.host.changed(); });
  }
  private choice(f: HTMLElement, label: string, options: string[], value: string, set: (v: string) => void): void {
    const l = make('div', 'field', f); make('span', '', l, label); const g = make('div', 'choice', l); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    for (const o of options) { const b = this.button(g, o[0].toUpperCase() + o.slice(1), () => { set(o); this.host.changed(); this.show('settings'); }); b.setAttribute('aria-pressed', String(o === value)); }
  }
  private keys(f: HTMLElement): void {
    f.classList.add('two');
    const used = new Map<string, number>(); for (const c of Object.values(this.s.keys)) used.set(c, (used.get(c) ?? 0) + 1);
    for (const a of Object.keys(ACTION_LABEL) as Action[]) {
      const l = make('div', 'field', f); make('span', '', l, ACTION_LABEL[a]); const b = this.button(l, keyName(this.s.keys[a]), () => { b.textContent = 'Press a key'; b.classList.add('wait'); setTimeout(() => { this.capture = { action: a, button: b }; }, 0); }, 'key');
      if (used.get(this.s.keys[a])! > 1) { b.classList.add('clash'); b.title = 'Also used by another action'; }
    }
  }
  private assign(code: string): void { if (!this.capture) return; this.s.keys[this.capture.action] = code; this.capture = null; this.host.changed(); this.show('settings'); }

  private reset(): void {
    const pages: Record<Tab, (keyof Settings)[]> = { Controls: ['sensitivity', 'adsSensitivity', 'invertY', 'aimToggle', 'crouchToggle', 'leanToggle'], Keys: ['keys'], View: ['fov', 'sway', 'shake', 'exactAmmo', 'crosshair', 'hitMarker', 'captions'], Graphics: ['quality', 'scale', 'autoScale', 'showFps'], Test: ['openZones'], Sound: ['master', 'effects', 'voices', 'ambience'], Save: [] };
    for (const k of pages[this.tab]) { if (k === 'keys') Object.assign(this.s.keys, DEFAULTS.keys); else Object.assign(this.s, { [k]: DEFAULTS[k] }); }
    this.host.changed(); this.show('settings');
  }
}
