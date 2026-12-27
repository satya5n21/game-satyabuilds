export type Action =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'walk' | 'crouch' | 'jump' | 'leanLeft' | 'leanRight' | 'fire' | 'aim' | 'reload' | 'check' | 'mode' | 'inspect'
  | 'slot1' | 'slot2' | 'slot3' | 'bandage' | 'medkit' | 'food' | 'interact' | 'torch' | 'inventory' | 'status' | 'objective';

export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  sensitivity: number; adsSensitivity: number; invertY: boolean; fov: number; sway: number; shake: number;
  aimToggle: boolean; crouchToggle: boolean; leanToggle: boolean;
  exactAmmo: boolean; crosshair: boolean; hitMarker: boolean; captions: boolean; showFps: boolean;
  /** Test option: every zone is open. Goes away when progression unlocks them. */
  openZones: boolean;
  quality: Quality; scale: number; autoScale: boolean;
  master: number; effects: number; voices: number; ambience: number;
  keys: Record<Action, string>;
}

export const DEFAULTS: Settings = {
  sensitivity: 1, adsSensitivity: 1, invertY: false, fov: 90, sway: 1, shake: 1,
  aimToggle: false, crouchToggle: true, leanToggle: false,
  exactAmmo: false, crosshair: false, hitMarker: false, captions: true, showFps: false, openZones: false,
  quality: 'medium', scale: 1, autoScale: true,
  master: 0.8, effects: 1, voices: 1, ambience: 0.8,
  keys: {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', walk: 'KeyX', crouch: 'KeyC', jump: 'Space', leanLeft: 'KeyQ', leanRight: 'KeyE',
    fire: 'Mouse0', aim: 'Mouse2', reload: 'KeyR', check: 'KeyT', mode: 'KeyB', inspect: 'KeyV', slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', bandage: 'Digit4', medkit: 'Digit5', food: 'Digit6',
    interact: 'KeyF', torch: 'KeyL', inventory: 'KeyI', status: 'KeyH', objective: 'Tab',
  },
};

export const ACTION_LABEL: Record<Action, string> = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', walk: 'Walk quietly (on/off)', crouch: 'Crouch', jump: 'Jump or vault', leanLeft: 'Lean left', leanRight: 'Lean right',
  fire: 'Fire', aim: 'Aim', reload: 'Reload', check: 'Check magazine', mode: 'Switch fire mode', inspect: 'Inspect weapon', slot1: 'First primary', slot2: 'Second primary', slot3: 'Sidearm', bandage: 'Use bandage', medkit: 'Use medkit', food: 'Eat or drink',
  interact: 'Interact', torch: 'Flashlight (on/off)', inventory: 'Inventory', status: 'Check health and armour', objective: 'Show objective',
};

/** Limits for every number, used by the menu and when loading. */
export const RANGE: Record<'sensitivity' | 'adsSensitivity' | 'fov' | 'sway' | 'shake' | 'scale' | 'master' | 'effects' | 'voices' | 'ambience', [min: number, max: number, step: number]> = {
  sensitivity: [0.1, 4, 0.05], adsSensitivity: [0.2, 2, 0.05], fov: [70, 110, 1], sway: [0, 1, 0.1], shake: [0, 1, 0.1], scale: [0.5, 1, 0.05], master: [0, 1, 0.05], effects: [0, 1, 0.05], voices: [0, 1, 0.05], ambience: [0, 1, 0.05],
};

const KEY = 'blackout-district-zero:settings';

/** Takes only known, well-formed values, so an old or damaged entry cannot break the game. */
export function mergeSettings(saved: unknown): Settings {
  const out: Settings = { ...DEFAULTS, keys: { ...DEFAULTS.keys } };
  if (typeof saved !== 'object' || saved === null) return out;
  const s = saved as Record<string, unknown>, target = out as unknown as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = s[k];
    if (k === 'keys') { if (typeof v === 'object' && v !== null) for (const a of Object.keys(DEFAULTS.keys) as Action[]) { const code = (v as Record<string, unknown>)[a]; if (typeof code === 'string' && code.length < 24) out.keys[a] = code; } continue; }
    if (k === 'quality') { if (v === 'low' || v === 'medium' || v === 'high') out.quality = v; continue; }
    if (typeof v !== typeof DEFAULTS[k]) continue;
    if (typeof v === 'number') { const [lo, hi] = RANGE[k as keyof typeof RANGE]; if (Number.isFinite(v)) target[k] = Math.min(hi, Math.max(lo, v)); } else target[k] = v;
  }
  return out;
}

export function loadSettings(): Settings {
  try { return mergeSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return mergeSettings(null); }
}
/** Private windows may refuse storage; the game then simply keeps the settings until it is closed. */
export function saveSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nothing to do */ } }

/** Short name of a key for prompts. */
export function keyName(code: string): string {
  const fixed: Record<string, string> = { Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', Tab: 'Tab', CapsLock: 'Caps Lock', Enter: 'Enter', Backspace: 'Backspace', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
  return fixed[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^Mouse(\d)$/, (_, n) => `Mouse ${Number(n) + 1}`);
}
