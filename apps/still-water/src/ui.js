// DOM overlays: title, HUD, prompts, toasts, zone titles and the pause menu.
import { DUCKS } from './config.js';

const $ = (sel) => document.querySelector(sel);

export class UI {
  constructor(settings, onSetting) {
    this.settings = settings;
    this.onSetting = onSetting;
    this.el = {
      title: $('#title-card'),
      enter: $('#enter-btn'),
      loading: $('#loading'),
      hud: $('#hud'),
      crosshair: $('#crosshair'),
      prompt: $('#prompt'),
      zone: $('#zone-title'),
      toast: $('#toast'),
      duckCount: $('#duck-count'),
      duckCountText: $('#duck-count-text'),
      pause: $('#pause'),
      resume: $('#resume-btn'),
      duckList: $('#duck-list'),
      fade: $('#fade'),
    };
    this.promptText = null;
    this.toastTimer = 0;
    this.zoneTimer = 0;
    this.duckTimer = 0;
    this.bindSettings();
  }

  bindSettings() {
    for (const seg of document.querySelectorAll('.seg[data-setting]')) {
      const key = seg.dataset.setting;
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-value]');
        if (!b) return;
        this.onSetting(key, b.dataset.value);
        this.syncSettings();
      });
    }
    for (const input of document.querySelectorAll('input[data-setting]')) {
      const key = input.dataset.setting;
      input.addEventListener('input', () => {
        const v = input.type === 'checkbox' ? input.checked : parseFloat(input.value);
        this.onSetting(key, v);
        this.syncSettings();
      });
    }
    this.syncSettings();
  }

  syncSettings() {
    const s = this.settings;
    for (const seg of document.querySelectorAll('.seg[data-setting]')) {
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('active', b.dataset.value === s[seg.dataset.setting]);
    }
    for (const input of document.querySelectorAll('input[data-setting]')) {
      const v = s[input.dataset.setting];
      if (input.type === 'checkbox') input.checked = !!v;
      else input.value = v;
    }
    for (const out of document.querySelectorAll('[data-out]')) {
      const k = out.dataset.out;
      out.textContent = k === 'fov' ? `${s.fov}°` : `${s[k].toFixed(2)}×`;
    }
  }

  setLoading(text) {
    this.el.loading.textContent = text;
  }

  enableEnter(onEnter) {
    this.el.enter.disabled = false;
    this.el.enter.addEventListener('click', onEnter);
  }

  showTitle(v) {
    this.el.title.classList.toggle('visible', v);
  }

  showHUD(v) {
    this.el.hud.classList.toggle('visible', v);
  }

  dimHUD(v) {
    this.el.hud.classList.toggle('dim', v);
  }

  toggleUserHide() {
    this.el.hud.classList.toggle('hidden-by-user');
  }

  fade(opacity, seconds) {
    this.el.fade.style.transitionDuration = `${seconds}s`;
    this.el.fade.style.opacity = String(opacity);
  }

  prompt(text, key = 'E') {
    const t = text ? `${key}|${text}` : null;
    if (t === this.promptText) return;
    this.promptText = t;
    if (text) this.el.prompt.innerHTML = `<kbd>${key}</kbd>${text}`;
    this.el.prompt.classList.toggle('visible', !!text);
    this.el.crosshair.classList.toggle('active', !!text);
  }

  toast(text, ms = 4500) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('visible'), ms);
  }

  zoneTitle(name, sub) {
    this.el.zone.querySelector('h2').textContent = name;
    this.el.zone.querySelector('p').textContent = sub;
    this.el.zone.classList.add('visible');
    clearTimeout(this.zoneTimer);
    this.zoneTimer = setTimeout(() => this.el.zone.classList.remove('visible'), 4200);
  }

  duckCount(n, total, flash = true) {
    this.el.duckCountText.textContent = `${n} / ${total}`;
    if (!flash) return;
    this.el.duckCount.classList.add('visible');
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => this.el.duckCount.classList.remove('visible'), 5000);
  }

  showPause(v, found) {
    this.el.pause.classList.toggle('visible', v);
    if (v) {
      this.el.duckCount.classList.add('visible');
      this.renderDuckList(found);
    } else this.el.duckCount.classList.remove('visible');
  }

  renderDuckList(found) {
    this.el.duckList.innerHTML = DUCKS.map(
      (d) => `<li class="${found.has(d.id) ? 'found' : ''}"><span class="duck-icon"></span>${found.has(d.id) ? d.name : '???'}</li>`,
    ).join('');
  }
}
