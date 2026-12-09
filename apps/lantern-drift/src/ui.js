// DOM overlays: title, HUD, prompts, toasts, reach titles, end card and the pause menu.
const $ = (sel) => document.querySelector(sel);

export class UI {
  constructor(settings, onSetting) {
    this.settings = settings;
    this.onSetting = onSetting;
    this.el = {
      title: $('#title-card'),
      start: $('#start-btn'),
      loading: $('#loading'),
      hud: $('#hud'),
      counter: $('#counter-text'),
      distance: $('#distance'),
      prompt: $('#prompt'),
      reach: $('#reach-title'),
      toast: $('#toast'),
      hint: $('#controls-hint'),
      pause: $('#pause'),
      resume: $('#resume-btn'),
      end: $('#end-card'),
      endTitle: $('#end-title'),
      endText: $('#end-text'),
      endStay: $('#end-stay'),
      endAgain: $('#end-again'),
    };
    this.promptText = null;
    this.toastTimer = 0;
    this.reachTimer = 0;
    this.bindSettings();
  }

  bindSettings() {
    for (const input of document.querySelectorAll('input[data-setting]')) {
      const key = input.dataset.setting;
      input.value = this.settings[key];
      input.addEventListener('input', () => this.onSetting(key, parseFloat(input.value)));
    }
  }

  enableStart(onStart) {
    this.el.start.disabled = false;
    this.el.loading.textContent = '';
    this.el.start.addEventListener('click', onStart);
  }

  showTitle(v) {
    this.el.title.classList.toggle('visible', v);
  }

  showHUD(v) {
    this.el.hud.classList.toggle('visible', v);
  }

  toggleUserHide() {
    this.el.hud.classList.toggle('hidden-by-user');
  }

  fadeControlsHint() {
    this.el.hint.classList.add('faded');
  }

  counter(lit, total) {
    this.el.counter.textContent = `${lit} / ${total}`;
  }

  distance(meters) {
    this.el.distance.textContent = meters > 0 ? `${meters} m to the lake` : 'on the lake';
  }

  prompt(text, key = 'E') {
    if (text === this.promptText) return;
    this.promptText = text;
    if (text) this.el.prompt.innerHTML = `<kbd>${key}</kbd>${text}`;
    this.el.prompt.classList.toggle('visible', !!text);
  }

  toast(text, ms = 4500) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('visible'), ms);
  }

  reachTitle(name, sub) {
    this.el.reach.querySelector('h2').textContent = name;
    this.el.reach.querySelector('p').textContent = sub;
    this.el.reach.classList.add('visible');
    clearTimeout(this.reachTimer);
    this.reachTimer = setTimeout(() => this.el.reach.classList.remove('visible'), 4200);
  }

  showPause(v) {
    this.el.pause.classList.toggle('visible', v);
  }

  showEnd(title, text) {
    this.el.endTitle.textContent = title;
    this.el.endText.textContent = text;
    this.el.end.classList.add('visible');
  }

  hideEnd() {
    this.el.end.classList.remove('visible');
  }
}
