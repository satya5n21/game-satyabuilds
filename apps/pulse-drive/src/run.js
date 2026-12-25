// One attempt at a chart: where the ship is, what it caught, what it hit, and the score.
// No rendering and no audio. It takes song time and inputs, and reports what happened through
// `emit`, so the same code runs in the browser, in the title-screen demo and in the tests.

import { mod } from './chart.js';

export const STREAK_STEPS = [0, 10, 25, 50];
const BLOCK_WINDOW = 0.05;

export class Run {
  constructor(chart, emit = () => {}) {
    this.chart = chart;
    this.diff = chart.diff;
    this.emit = emit;
    this.lane = 0;
    this.trail = [{ t: -100, lane: 0 }];
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.energy = 100;
    this.failed = false;
    this.done = false;
    this.safeUntil = -100;
    this.readyAt = -100; // when the pulse has recharged after a stray press
    this.noteAt = 0;
    this.ringAt = 0;
    this.gateAt = 0;
    this.ribbonAt = 0;
    this.pending = [];
    this.noteState = new Uint8Array(chart.notes.length); // 0 ahead, 1 caught, 2 missed
    this.gateState = new Uint8Array(chart.gates.length); // 0 ahead, 1 good, 2 perfect, 3 missed
    this.ringHit = new Uint8Array(chart.rings.length);
    this.tick = chart.ribbons.map(() => 0);
    this.riding = null;
    this.off = false; // away from a ribbon that is singing
    this.stats = { notes: 0, noteMiss: 0, ticks: 0, tickMiss: 0, perfect: 0, good: 0, gateMiss: 0, hits: 0, strays: 0, offsets: [] };
    this.totals = {
      notes: chart.notes.length,
      ticks: chart.ribbons.reduce((n, r) => n + r.ticks.length, 0),
      gates: chart.gates.length,
    };
  }

  get multiplier() {
    let m = 1;
    STREAK_STEPS.forEach((s, i) => { if (this.streak >= s) m = i + 1; });
    return m;
  }

  /** Share of everything on offer that was taken, 0..1. */
  get accuracy() {
    const { notes, ticks, perfect, good } = this.stats;
    const all = this.totals.notes + this.totals.ticks * 0.5 + this.totals.gates * 2;
    return all ? (notes + ticks * 0.5 + perfect * 2 + good * 1.3) / all : 1;
  }

  get grade() {
    const a = this.accuracy - this.stats.hits * 0.01 - this.stats.strays * 0.005;
    if (this.failed) return 'F';
    return a >= 0.96 ? 'S' : a >= 0.89 ? 'A' : a >= 0.77 ? 'B' : a >= 0.6 ? 'C' : 'D';
  }

  hop(dir, t) {
    if (this.failed || this.done) return;
    this.lane += dir;
    this.trail.push({ t, lane: this.lane });
    if (this.trail.length > 64) this.trail.splice(0, 32);
    this.emit('hop', { dir, t });
  }

  /** Did the ship sit in a lane matching `test` at any moment between a and b? */
  wasIn(test, a, b) {
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const from = this.trail[i].t;
      const to = i + 1 < this.trail.length ? this.trail[i + 1].t : Infinity;
      if (to >= a && from <= b && test(mod(this.trail[i].lane))) return true;
      if (from < a) break;
    }
    return false;
  }

  /**
   * Opens the gate the ship is at. With no gate there, it is a stray: that breaks the streak, and the
   * pulse needs a moment to recharge. Pressing again meanwhile starts the wait over, so hammering the
   * button opens nothing.
   */
  pulse(t) {
    if (this.failed || this.done) return null;
    const { gates } = this.chart;
    for (let i = this.gateAt; i < gates.length && t >= this.readyAt; i++) {
      const off = t - gates[i].t;
      if (off < -this.diff.good) break;
      if (this.gateState[i] || off > this.diff.good) continue;
      const perfect = Math.abs(off) <= this.diff.perfect;
      this.gateState[i] = perfect ? 2 : 1;
      this.stats[perfect ? 'perfect' : 'good']++;
      this.stats.offsets.push(off);
      this._hitStreak();
      this.score += (perfect ? 300 : 150) * this.multiplier;
      this._heal(perfect ? 5 : 2);
      this.emit('gate', { i, gate: gates[i], perfect, off, t });
      return perfect ? 'perfect' : 'good';
    }
    // Free: trying the button before the song starts, and a second tap at a gate already dealt with.
    if (t < 0 || gates.some((g, i) => this.gateState[i] && Math.abs(t - g.t) < 0.3)) {
      if (t < this.readyAt) this.readyAt = t + this.diff.recharge;
      this.emit('emptyPulse', { t });
      return null;
    }
    this.readyAt = t + this.diff.recharge;
    this.stats.strays++;
    this._breakStreak(t);
    this.emit('stray', { early: this.gateAt < gates.length && gates[this.gateAt].t - t < 0.6, t });
    return null;
  }

  _hitStreak() {
    const before = this.multiplier;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (this.multiplier > before) this.emit('multiplier', { value: this.multiplier });
  }

  _breakStreak(t) {
    const n = this.streak;
    this.streak = 0;
    if (n >= STREAK_STEPS[1]) this.emit('streakLost', { n, t });
  }

  _heal(n) {
    this.energy = Math.min(100, this.energy + n);
  }

  _hurt(n, t) {
    this._breakStreak(t);
    if (this.diff.noFail) return;
    this.energy = Math.max(0, this.energy - n);
    if (this.energy <= 0 && !this.failed) {
      this.failed = true;
      this.riding = null;
      this.emit('fail', { t });
    }
  }

  /**
   * Advances to song time t. `commit` is how early a note may be decided, so its sound can be
   * scheduled to come out exactly on time despite output latency.
   */
  update(t, commit = 0) {
    if (this.failed || this.done) return;
    const { notes, rings, gates, ribbons, duration } = this.chart;
    const { early, late, good, missCost, gateCost, hitCost } = this.diff;

    while (this.noteAt < notes.length && notes[this.noteAt].t - commit <= t) this.pending.push(this.noteAt++);
    if (this.pending.length) {
      this.pending = this.pending.filter((i) => {
        const n = notes[i];
        const want = mod(n.lane);
        if (this.wasIn((l) => l === want, n.t - early, Math.min(t, n.t + late))) {
          this.noteState[i] = 1;
          this.stats.notes++;
          this._hitStreak();
          this.score += 100 * this.multiplier;
          this._heal(1.2);
          this.emit('note', { i, note: n, t });
          return false;
        }
        if (t <= n.t + late) return true;
        this.noteState[i] = 2;
        this.stats.noteMiss++;
        this._hurt(missCost, t);
        this.emit('noteMiss', { i, note: n, t });
        return false;
      });
      if (this.failed) return;
    }

    while (this.ringAt < rings.length && rings[this.ringAt].t + BLOCK_WINDOW <= t) {
      const i = this.ringAt++;
      const r = rings[i];
      if (r.t < this.safeUntil) continue;
      // Only a hit if the ship never left the blocked lanes while they passed.
      if (this.wasIn((l) => !r.lanes.includes(l), r.t - BLOCK_WINDOW, r.t + BLOCK_WINDOW)) continue;
      this.ringHit[i] = 1;
      this.stats.hits++;
      this.safeUntil = t + 0.6;
      this._hurt(hitCost, t);
      this.emit('hit', { i, ring: r, lane: mod(this.lane), t });
      if (this.failed) return;
    }

    while (this.gateAt < gates.length && (this.gateState[this.gateAt] || gates[this.gateAt].t + good < t)) {
      const i = this.gateAt++;
      if (this.gateState[i]) continue;
      this.gateState[i] = 3;
      this.stats.gateMiss++;
      this._hurt(gateCost, t);
      this.emit('gateMiss', { i, gate: gates[i], t });
      if (this.failed) return;
    }

    while (this.ribbonAt < ribbons.length && ribbons[this.ribbonAt].t1 + 0.02 < t) this.ribbonAt++;
    this._ride(t, commit);

    if (t > duration + 0.4) {
      this.done = true;
      this.emit('done', {});
    }
  }

  _ride(t, commit) {
    const i = this.ribbonAt;
    const r = this.chart.ribbons[i];
    if (!r || t < r.t0 - commit) {
      if (this.riding) this._letGo(t);
      this.off = false;
      return;
    }
    const nodeAt = (x) => {
      let k = 0;
      while (k + 1 < r.nodes.length && r.nodes[k + 1].t <= x) k++;
      return r.nodes[k];
    };
    // Either side of a bend counts, so the slide itself never drops the note.
    const slack = 0.16;
    const lanes = [mod(nodeAt(t - slack).lane), mod(nodeAt(t).lane), mod(nodeAt(t + slack).lane)];
    const on = lanes.includes(mod(this.lane));
    const node = nodeAt(t + commit);
    if (on && !this.riding) {
      this.riding = { i, node };
      this.emit('ribbonOn', { i, node, t });
    } else if (!on && this.riding) {
      this._letGo(t);
    } else if (on && this.riding && this.riding.node !== node) {
      this.riding.node = node;
      this.emit('ribbonSlide', { i, node, t });
    }
    while (this.tick[i] < r.ticks.length && r.ticks[this.tick[i]] + 0.1 <= t) {
      this.tick[i]++;
      if (on) {
        this.stats.ticks++;
        this.score += 25 * this.multiplier;
        this._heal(0.5);
        if (this.tick[i] % 2 === 1) this._hitStreak();
        this.emit('tick', { i, t });
      } else {
        this.stats.tickMiss++;
        if (!this.off) this.emit('ribbonMiss', { i, t });
        this._hurt(this.diff.missCost * 0.4, t);
        if (this.failed) return;
      }
      this.off = !on;
    }
  }

  _letGo(t) {
    const { i } = this.riding;
    this.riding = null;
    this.emit('ribbonOff', { i, t });
  }
}

/** Plays a chart by following its path. Drives the title screen and proves charts are fair. */
export class Autopilot {
  constructor(run) {
    this.run = run;
    this.k = 0;
    this.nextHop = -100;
    this.gate = run.gateAt; // it may take over in the middle of a song
  }

  step(t) {
    const { run } = this;
    const { path, gates } = run.chart;
    while (this.k + 1 < path.length && path[this.k].until < t && path[this.k + 1].t < t) this.k++;
    let target = path[this.k];
    const next = path[this.k + 1];
    if (next) {
      const gap = Math.max(0, next.t - Math.max(target.until, target.t));
      const need = 0.07 * Math.abs(next.lane - run.lane) + 0.03;
      if (t >= next.t - Math.max(Math.min(gap * 0.5, 0.3), Math.min(need, gap * 0.9)) && t >= target.until) target = next;
    }
    if (t >= this.nextHop && run.lane !== target.lane) {
      run.hop(Math.sign(target.lane - run.lane), t);
      this.nextHop = t + 0.045;
    }
    while (this.gate < gates.length && gates[this.gate].t <= t) {
      run.pulse(t);
      this.gate++;
    }
  }
}
