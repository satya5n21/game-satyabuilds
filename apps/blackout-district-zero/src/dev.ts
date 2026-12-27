import type { App } from './app.ts';
import type { WeaponId } from './data/weapons.ts';
import { idleInput } from './sim/player.ts';

/** Development helpers for looking at many states at once. Never part of a build. */
export function devTools(a: App, canvas: HTMLCanvasElement): object {
  let box: HTMLDivElement | null = null;
  const still = { drive: () => idleInput() } as never;
  const self = {
    /** Stops the clock with these weapons in hand; `debug` then steps by hand. */
    freeze(loadout: WeaponId[] = ['ar6', 'brack12'], enemies = false) { a.bot = still; a.start(loadout); if (!enemies) { a.sim.enemies = []; a.sim.squads = []; } a.mode = 'pause'; a.sim.events.length = 0; },
    clear() { box?.remove(); box = null; },
    grab(label = '') {
      if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;display:flex;flex-wrap:wrap;align-content:flex-start;background:#000;z-index:9'; document.body.append(box); }
      const f = document.createElement('figure'), i = new Image(), c = document.createElement('figcaption');
      i.src = canvas.toDataURL('image/jpeg', 0.92); i.style.cssText = 'width:100%;display:block'; c.textContent = label; c.style.cssText = 'position:absolute;left:6px;top:4px;font:13px sans-serif;color:#fff;text-shadow:0 0 3px #000'; f.style.cssText = 'position:relative;margin:0;width:var(--w,33.33%)'; f.append(i, c); box.append(f);
      return box;
    },
  };
  return Object.assign(self, {
    /** Full-size view from any point, with enemies posed in front when asked. */
    look(x: number, y: number, z: number, yaw: number, pitch: number, label = '') { a.debug({ x, y, z, yaw, pitch, steps: 30 }); a.debug({ x, y, z, yaw, pitch }); self.grab(label); },
    /** Poses of one weapon through its main actions. */
    actions(id: WeaponId, at = { x: 16, y: 0, z: 0, yaw: 1.3, pitch: 0 }) {
      const D = (o: object): void => a.debug(o);
      self.clear(); self.freeze([id]); const h = a.sim.player.hands, tube = h.weapon!.def.reload.type === 'tube';
      if (tube) h.weapon!.tube = 1; else h.weapon!.mag!.rounds = 12;
      D({ ...at, steps: 70 }); self.grab('hip'); D({ steps: 36, input: { forward: 1, sprint: true } }); self.grab('sprint');
      D({ ...at, steps: 40 }); D({ steps: 24, input: { reload: true } }); self.grab('reload 0.4'); D({ steps: 18 }); self.grab('0.7'); D({ steps: 24 }); self.grab('1.1'); D({ steps: 22 }); self.grab('1.47');
      h.begin(h.active); if (h.weapon!.mag) { h.weapon!.mag.rounds = 20; h.weapon!.chambered = true; } D({ steps: 60 }); D({ steps: 60, input: { inspect: true } }); self.grab('inspect 1'); D({ steps: 75 }); self.grab('inspect 2');
      D({ steps: 90 }); D({ steps: 50, input: { check: true } }); self.grab('check');
    },
  });
}
