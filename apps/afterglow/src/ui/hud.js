// The HUD: thin instruments at the edges of the screen and as little else as possible.
//   top        heading strip with a diamond on the current objective and its distance; the objective
//   left/right airspeed and altitude with the climb rate
//   bottom     motor charge arc and the three sun-fragment slots; contextual prompts above them
//   centre     mission title cards, warnings (STALL, LIGHTNING, DOWNDRAFT), radio subtitles, small toasts
// It writes to the DOM only when a value changes.

const PX = 4;            // pixels per degree on the heading strip
const HALF = 150;        // half the visible strip, px
const LABELS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="h-top">
        <div class="h-compass"><div class="h-strip"></div><div class="h-mark"><i></i><span></span></div><div class="h-caret"></div></div>
        <div class="h-objective"></div>
      </div>
      <div class="h-inst h-left"><span class="h-lab">SPD</span><b class="h-spd">0</b><span class="h-unit">km/h</span></div>
      <div class="h-inst h-right"><span class="h-lab">ALT</span><b class="h-alt">0</b><span class="h-unit">m</span><span class="h-vario"></span></div>
      <div class="h-warn"></div>
      <div class="h-card"><span class="h-num"></span><span class="h-title"></span></div>
      <div class="h-toast"><b></b><span></span></div>
      <div class="h-radio"><div class="h-who"></div><div class="h-line"></div></div>
      <div class="h-prompt"></div>
      <div class="h-bottom">
        <svg class="h-charge" viewBox="0 0 60 60"><circle class="bg" cx="30" cy="30" r="24"/><circle class="fg" cx="30" cy="30" r="24"/></svg>
        <div class="h-frags"><i></i><i></i><i></i></div>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.el = {
      strip: q('.h-strip'), mark: q('.h-mark'), markDist: q('.h-mark span'), objective: q('.h-objective'),
      spd: q('.h-spd'), alt: q('.h-alt'), vario: q('.h-vario'), warn: q('.h-warn'),
      card: q('.h-card'), num: q('.h-num'), title: q('.h-title'),
      toast: q('.h-toast'), toastTitle: q('.h-toast b'), toastSub: q('.h-toast span'),
      radio: q('.h-radio'), who: q('.h-who'), line: q('.h-line'), prompt: q('.h-prompt'),
      charge: q('.h-charge .fg'), frags: [...root.querySelectorAll('.h-frags i')],
    };
    // Heading strip ticks from -180 to 540 degrees so any heading has ticks either side.
    let html = '';
    for (let d = -180; d < 540; d += 5) {
      const n = ((d % 360) + 360) % 360;
      const label = LABELS[n];
      const cls = label ? 'lbl' : d % 15 === 0 ? 'mid' : 'min';
      html += `<span class="${cls}" style="left:${(d + 180) * PX}px">${label ? `<b>${label}</b>` : ''}</span>`;
    }
    this.el.strip.innerHTML = html;
    this.circ = 2 * Math.PI * 24;
    this.el.charge.style.strokeDasharray = `${this.circ}`;
    this.cache = {};
    this.radioQueue = [];
    this.typing = null;
    this.toasts = [];
    this.toastT = 0;
    this.cardT = 0;
  }

  set(key, el, value, prop = 'textContent') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    el[prop] = value;
  }

  cls(name, on) {
    if (this.cache['c:' + name] === on) return;
    this.cache['c:' + name] = on;
    this.root.classList.toggle(name, on);
  }

  /** visible: any HUD at all; onFoot: hide the flight instruments; cine: fade out for cinematic shots. */
  mode({ visible, onFoot, cine }) {
    this.cls('off', !visible);
    this.cls('on-foot', !!onFoot);
    this.cls('cine', !!cine);
  }

  flight({ speed, alt, vario, charge }) {
    this.set('spd', this.el.spd, String(Math.round(speed * 3.6)));
    this.set('alt', this.el.alt, String(Math.round(alt)));
    const v = Math.round(vario * 2) / 2;
    this.set('vario', this.el.vario, v > 0.4 ? `▲ ${v.toFixed(1)}` : v < -0.4 ? `▼ ${(-v).toFixed(1)}` : '—');
    this.cls('climbing', v > 0.4);
    const off = (this.circ * (1 - Math.max(0, Math.min(1, charge)))).toFixed(1);
    this.set('charge', this.el.charge.style, off, 'strokeDashoffset');
    this.cls('charge-low', charge < 0.15);
  }

  fragments(list) {
    list.forEach((on, i) => {
      const k = 'f' + i;
      if (this.cache[k] === on) return;
      this.cache[k] = on;
      this.el.frags[i].classList.toggle('on', on);
    });
  }

  objective(text) { this.set('obj', this.el.objective, text); }

  /** heading and bearing in degrees (0 = north = -Z, clockwise); bearing null hides the marker. */
  compass(heading, bearing, distance) {
    const x = (HALF - (heading + 180) * PX).toFixed(1);
    this.set('strip', this.el.strip.style, `translateX(${x}px)`, 'transform');
    if (bearing == null) {
      this.cls('no-mark', true);
      return;
    }
    this.cls('no-mark', false);
    const rel = ((bearing - heading + 540) % 360) - 180;
    const edge = Math.abs(rel) > (HALF - 10) / PX;
    const left = Math.max(-HALF + 6, Math.min(HALF - 6, rel * PX));
    this.set('mark', this.el.mark.style, `translateX(${left.toFixed(1)}px)`, 'transform');
    this.cls('mark-edge', edge);
    const d = distance > 950 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance / 10) * 10} m`;
    this.set('dist', this.el.markDist, edge ? (rel < 0 ? `‹ ${d}` : `${d} ›`) : d);
  }

  prompt(html) { this.set('prompt', this.el.prompt, html || '', 'innerHTML'); this.cls('has-prompt', !!html); }

  warn(text) {
    this.set('warn', this.el.warn, text || '');
    this.cls('warning', !!text);
  }

  /** A mission title card: "02  Into the Clouds". */
  card(num, title) {
    this.el.num.textContent = num || '';
    this.el.title.textContent = title;
    this.cardT = 5;
    this.cls('show-card', true);
  }

  toast(title, sub = '') {
    this.toasts.push([title, sub]);
    if (this.toasts.length > 4) this.toasts.shift();
  }

  /** Radio or recording lines, typed out one after another. */
  say(lines, who) {
    for (const text of lines) this.radioQueue.push({ text, who });
    while (this.radioQueue.length > 8) this.radioQueue.shift();
  }

  get talking() { return !!this.typing || this.radioQueue.length > 0; }

  update(dt) {
    if (this.cardT > 0) {
      this.cardT -= dt;
      if (this.cardT <= 0) this.cls('show-card', false);
    }
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.cls('show-toast', false);
    } else if (this.toasts.length && this.toastT <= 0) {
      const [t, s] = this.toasts.shift();
      this.el.toastTitle.textContent = t;
      this.el.toastSub.textContent = s;
      this.toastT = 3.6;
      this.cls('show-toast', true);
    }
    // Typing.
    if (!this.typing && this.radioQueue.length) {
      const next = this.radioQueue.shift();
      this.typing = { ...next, shown: 0, hold: 1.8 + next.text.length * 0.035 };
      this.el.who.textContent = next.who;
      this.cls('show-radio', true);
    }
    const ty = this.typing;
    if (ty) {
      if (ty.shown < ty.text.length) {
        ty.shown = Math.min(ty.text.length, ty.shown + dt * 44);
        this.el.line.textContent = ty.text.slice(0, Math.floor(ty.shown));
      } else {
        ty.hold -= dt;
        if (ty.hold <= 0) {
          this.typing = null;
          if (!this.radioQueue.length) this.cls('show-radio', false);
        }
      }
    }
  }
}
