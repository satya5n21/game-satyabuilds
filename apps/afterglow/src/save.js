// Progress and settings in localStorage. Every access is guarded: private windows, full storage or a
// disabled storage API must never stop the game, they only mean nothing is remembered.
import { DEFAULT_SETTINGS } from './config.js';

const PROGRESS = 'afterglow.progress.v1';
const SETTINGS = 'afterglow.settings.v1';

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const Save = {
  load() {
    const s = read(PROGRESS);
    return s && s.version === 1 ? s : null;
  },
  store(state) { return write(PROGRESS, { ...state, version: 1, savedAt: Date.now() }); },
  clear() {
    try { localStorage.removeItem(PROGRESS); } catch { /* nothing to clear */ }
  },
  settings() { return { ...DEFAULT_SETTINGS, ...(read(SETTINGS) || {}) }; },
  storeSettings(s) { return write(SETTINGS, s); },
};
