// Title screen, pause menu (resume, log, controls, settings, back to the title) and the end credits.
// Plain DOM over the live 3D view.
import { CONTROLS, RECORDINGS, UPGRADES } from '../gameplay/story.js';

export class Menus {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <section class="m-title">
        <div class="m-brand"><h1>Afterglow</h1><p>The Last Flight</p></div>
        <nav>
          <button data-act="continue">Continue</button>
          <button data-act="new">New flight</button>
          <button data-act="controls-t">Controls</button>
        </nav>
        <div class="m-panel m-controls-t"></div>
        <p class="m-hint">Click the view to steer with the mouse. Esc pauses.</p>
      </section>
      <section class="m-pause">
        <div class="m-box">
          <nav>
            <button data-act="resume">Resume</button>
            <button data-tab="log">Log</button>
            <button data-tab="controls">Controls</button>
            <button data-tab="settings">Settings</button>
            <button data-act="quit">Back to title</button>
          </nav>
          <div class="m-panel m-log"></div>
          <div class="m-panel m-controls"></div>
          <div class="m-panel m-settings">
            <label><span>Invert pitch (W climbs)</span><input type="checkbox" data-set="invertPitch"></label>
            <label><span>Invert mouse look</span><input type="checkbox" data-set="invertY"></label>
            <label><span>Mouse sensitivity</span><input type="range" min="0.3" max="2.5" step="0.05" data-set="sensitivity"></label>
            <label><span>Field of view</span><input type="range" min="50" max="80" step="1" data-set="fov"></label>
            <label><span>Camera shake</span><input type="checkbox" data-set="shake"></label>
          </div>
        </div>
      </section>
      <section class="m-credits"><div class="m-roll"></div></section>`;
    this.q = (s) => root.querySelector(s);
    const controls = `<table>${CONTROLS.map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table>`;
    this.q('.m-controls').innerHTML = controls;
    this.q('.m-controls-t').innerHTML = controls;
    this.handlers = {};
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tab) this.tab(b.dataset.tab);
      if (b.dataset.act) this.act(b.dataset.act, b);
    });
    this.state = 'none';
  }

  act(name, button) {
    const h = this.handlers;
    if (name === 'new') {
      // Starting over erases progress: ask once, on the button itself.
      if (h.canContinue && !button.dataset.sure) {
        button.dataset.sure = '1';
        button.textContent = 'Start over? Click again';
        return;
      }
      h.onNew?.();
    } else if (name === 'continue') h.onContinue?.();
    else if (name === 'controls-t') this.q('.m-title').classList.toggle('show-controls');
    else if (name === 'resume') h.onResume?.();
    else if (name === 'quit') h.onQuit?.();
  }

  tab(name) {
    const box = this.q('.m-pause .m-box');
    box.dataset.tab = box.dataset.tab === name ? '' : name;
    if (name === 'log') this.renderLog();
  }

  showTitle({ canContinue, onNew, onContinue }) {
    this.handlers = { canContinue, onNew, onContinue };
    this.q('[data-act="continue"]').style.display = canContinue ? '' : 'none';
    this.root.dataset.screen = 'title';
    this.state = 'title';
  }

  showPause({ onResume, onQuit, log, settings, onSettings }) {
    this.handlers = { onResume, onQuit };
    this.log = log;
    this.q('.m-pause .m-box').dataset.tab = '';
    this.bindSettings(settings, onSettings);
    this.root.dataset.screen = 'pause';
    this.state = 'pause';
  }

  bindSettings(settings, onChange) {
    for (const input of this.root.querySelectorAll('[data-set]')) {
      const k = input.dataset.set;
      if (input.type === 'checkbox') input.checked = !!settings[k];
      else input.value = settings[k];
      input.oninput = () => {
        settings[k] = input.type === 'checkbox' ? input.checked : Number(input.value);
        onChange?.(settings);
      };
    }
  }

  renderLog() {
    const { found, upgrades } = this.log();
    const ids = Object.keys(RECORDINGS);
    const rec = ids.map((id) => {
      const r = RECORDINGS[id];
      if (!found.has(id)) return `<li class="locked"><b>Not yet found</b></li>`;
      return `<li><b>${r.title}</b><em>${r.where}</em><p>${r.lines.join(' ')}</p></li>`;
    }).join('');
    const ups = Object.entries(UPGRADES).map(([id, u]) => (upgrades.has(id)
      ? `<li><b>${u.title}</b><p>${u.text}</p></li>` : '<li class="locked"><b>Not yet found</b></li>')).join('');
    this.q('.m-log').innerHTML = `<h3>Recordings  ${[...found].length} / ${ids.length}</h3><ul>${rec}</ul><h3>Upgrades  ${[...upgrades].length} / 3</h3><ul>${ups}</ul>`;
  }

  hide() {
    this.root.dataset.screen = '';
    this.state = 'none';
  }

  /** Blocks of centred lines that fade in and out one after another; onDone after the last. */
  credits(blocks, onDone) {
    const roll = this.q('.m-roll');
    this.root.dataset.screen = 'credits';
    this.state = 'credits';
    let i = 0;
    const next = () => {
      if (i >= blocks.length) {
        roll.classList.remove('in');
        setTimeout(() => {
          if (this.state === 'credits') this.hide();
          onDone?.();
        }, 1200);
        return;
      }
      roll.classList.remove('in');
      setTimeout(() => {
        roll.innerHTML = blocks[i].map((l, j) => (j === 0 && i === 0 ? `<h2>${l}</h2>` : `<p>${l}</p>`)).join('');
        roll.classList.add('in');
        i++;
        setTimeout(next, 3200);
      }, 900);
    };
    next();
  }
}
