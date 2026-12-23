/** The part of `localStorage` that saving needs. */
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const MAIN = 'blackout-district-zero:save', BACKUP = 'blackout-district-zero:save-backup';

/** FNV-1a. Only there to notice damage. */
function checksum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
export const seal = (data: unknown): string => { const body = JSON.stringify(data); return `BDZ1:${checksum(body)}:${body}`; };
export function unseal(text: string): unknown {
  const m = /^BDZ1:([0-9a-f]{8}):/.exec(text);
  if (!m) throw new Error('Not a save file');
  const body = text.slice(m[0].length);
  if (checksum(body) !== m[1]) throw new Error('The save file is damaged');
  return JSON.parse(body);
}

export interface Loaded<T> { value: T | null; /** The newest copy could not be read. */ damaged: boolean }

/** Keeps the save and one older copy. A write only replaces the backup with a copy that can still be read. */
export class SaveBox<T> {
  private store: Store; private read: (v: unknown) => T;
  constructor(store: Store, read: (v: unknown) => T) { this.store = store; this.read = read; }

  private open(key: string): T | null { const t = this.store.getItem(key); return t === null ? null : this.read(unseal(t)); }

  load(): Loaded<T> {
    let damaged = false;
    for (const k of [MAIN, BACKUP]) { try { const value = this.open(k); if (value) return { value, damaged }; if (k === MAIN && this.store.getItem(BACKUP) !== null) damaged = true; } catch { damaged = true; } }
    return { value: null, damaged };
  }
  exists(): boolean { try { return this.store.getItem(MAIN) !== null || this.store.getItem(BACKUP) !== null; } catch { return false; } }

  /** Returns false when the browser refuses to store anything. */
  save(data: unknown): boolean {
    try {
      const old = this.store.getItem(MAIN);
      if (old !== null) { try { unseal(old); this.store.setItem(BACKUP, old); } catch { /* damaged: the older copy is worth more */ } }
      this.store.setItem(MAIN, seal(data));
      return true;
    } catch { return false; }
  }
}
