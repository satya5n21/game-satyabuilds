// Turns a song into something to play. The chart is built from the music rather than drawn by hand:
// the melody's contour decides which lane each note sits in, obstacles land on the beat grid around
// the path that leaves, and gates sit where the song claps. Same song and difficulty, same chart.

import { STEPS, layoutTrack, chordAt } from './tracks.js';

export const LANES = 8;
export const mod = (n, m = LANES) => ((n % m) + m) % m;

export const DIFFICULTIES = {
  cruise: {
    id: 'cruise', name: 'Cruise', blurb: 'Fewer notes, and you cannot fail.',
    noteGap: 0.4, hopTime: 0.3, maxHop: 2, gateGap: 1.6, blocks: 0.45, squeeze: 0, eighths: 0, speed: 0.86,
    early: 0.1, late: 0.14, perfect: 0.075, good: 0.17, recharge: 0.15, noFail: true, missCost: 0, gateCost: 0, hitCost: 0,
  },
  drive: {
    id: 'drive', name: 'Drive', blurb: 'The song as it was meant to be driven.',
    noteGap: 0.21, hopTime: 0.17, maxHop: 3, gateGap: 0.8, blocks: 0.8, squeeze: 0.25, eighths: 0, speed: 1,
    early: 0.08, late: 0.1, perfect: 0.055, good: 0.125, recharge: 0.22, noFail: false, missCost: 2.5, gateCost: 8, hitCost: 16,
  },
  overdrive: {
    id: 'overdrive', name: 'Overdrive', blurb: 'Extra notes, double gates, and very little room.',
    noteGap: 0.1, hopTime: 0.115, maxHop: 4, gateGap: 0.4, blocks: 1, squeeze: 0.55, eighths: 0.35, speed: 1.14,
    early: 0.07, late: 0.08, perfect: 0.045, good: 0.1, recharge: 0.22, noFail: false, missCost: 3, gateCost: 10, hitCost: 20,
    tricks: true, // echoes, double gates, trills and slaloms, below
  },
};

const RIBBON_STEPS = 8;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

const strength = (n) => (n.step % 8 === 0 ? 4 : n.step % 4 === 0 ? 3 : n.step % 2 === 0 ? 2 : 1) + (n.dur >= 4 ? 1 : 0);

/** Splits the melody into tappable notes, long ribbons, and notes the game plays by itself. */
function sortMelody(sections, diff, stepDur) {
  const singles = [];
  const ribbons = [];
  for (const sec of sections) {
    let chain = null;
    for (const raw of sec.leadNotes) {
      const n = { ...raw, step: raw.step + sec.start, sec: sec.index };
      if (chain) chain.push(n);
      else if (n.slide || n.dur >= RIBBON_STEPS) chain = [n];
      else singles.push(n);
      if (chain && !n.slide) {
        ribbons.push(chain);
        chain = null;
      }
    }
    if (chain) ribbons.push(chain);
  }
  singles.sort((a, b) => a.step - b.step);
  const spans = ribbons.map((c) => [c[0].step, c[c.length - 1].step + c[c.length - 1].dur]);
  const clear = (n) => spans.every(([a, b]) => (n.step - b) * stepDur >= diff.noteGap - 1e-6 || (a - n.step) * stepDur >= diff.noteGap - 1e-6);

  const kept = [];
  const auto = [];
  for (const n of singles) {
    if (!clear(n)) {
      auto.push(n);
      continue;
    }
    const last = kept[kept.length - 1];
    if (!last || (n.step - last.step) * stepDur >= diff.noteGap - 1e-6) {
      kept.push(n);
      continue;
    }
    // Too close together for this difficulty: keep whichever sits on the stronger beat.
    const before = kept[kept.length - 2];
    const fits = !before || (n.step - before.step) * stepDur >= diff.noteGap - 1e-6;
    if (strength(n) > strength(last) && fits) auto.push(kept.pop()), kept.push(n);
    else auto.push(n);
  }
  return { kept, ribbons, auto };
}

/**
 * Overdrive only: fills the gaps in the melody with up to two echoes each, running through the chord
 * from one note towards the next. They play softly, so the tune still stands out.
 */
function addEchoes(kept, ribbons, gates, sections, stepDur) {
  const starts = [...kept.map((n) => n.step), ...ribbons.map((c) => c[0].step)].sort((a, b) => a - b);
  const byGate = (s) => gates.some((g) => Math.abs(g.step - s) * stepDur < 0.2);
  const echoes = [];
  kept.forEach((n, i) => {
    const sec = sections[n.sec];
    if (!sec.blocks) return; // intros and outros stay calm
    const end = Math.min(sec.end, starts.find((s) => s > n.step) ?? sec.end);
    const aim = kept[i + 1]?.midi ?? n.midi;
    let last = n.midi;
    for (let k = 1; k <= 2; k++) {
      const step = n.step + k * 2;
      if (step > end - 2 || byGate(step)) break;
      const want = n.midi + ((aim - n.midi) * k) / 3;
      const tones = chordAt(sec, step - sec.start).notes.flatMap((m) => [m, m + 12, m + 24, m + 36]).filter((m) => m !== last);
      last = tones.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
      echoes.push({ step, dur: 2, midi: last, sec: n.sec, echo: true });
    }
  });
  return [...kept, ...echoes].sort((a, b) => a.step - b.step);
}

/** Overdrive only: a second gate right behind the first, wherever the melody leaves room for one. */
function doubleGates(gates, sections, diff, stepDur) {
  const apart = 2 * diff.good + 0.03; // the two timing windows must not touch
  const gap = [2, 3, 4].find((s) => s * stepDur >= apart);
  const melody = sections.flatMap((s) => s.leadNotes.map((n) => [s.start + n.step, s.start + n.step + (n.slide || n.dur >= RIBBON_STEPS ? n.dur : 0)]));
  const extra = [];
  for (const g of gates) {
    const step = g.step + gap;
    const sec = sections[g.sec];
    if (sec.dodge || step >= sec.end) continue;
    if (gates.some((o) => Math.abs(o.step - step) * stepDur < apart)) continue;
    if (melody.some(([a, b]) => (a - step) * stepDur < 0.08 && (step - b) * stepDur < 0.08)) continue;
    extra.push({ ...g, t: step * stepDur, step });
  }
  return [...gates, ...extra].sort((a, b) => a.step - b.step);
}

function hopSize(semitones, dt, diff) {
  if (semitones === 0) return 0;
  const a = Math.abs(semitones);
  const want = a <= 2 ? 1 : a <= 5 ? 2 : a <= 9 ? 3 : 4;
  const reach = Math.min(diff.maxHop, Math.floor(dt / diff.hopTime + 1e-6));
  return Math.sign(semitones) * Math.min(want, reach);
}

export function buildChart(track, diffId) {
  const diff = DIFFICULTIES[diffId];
  const { stepDur, duration, sections, steps } = layoutTrack(track);
  const rand = rng(hash(`${track.id}:${diffId}`));
  const T = (step) => step * stepDur;

  // Gates first: everything else keeps clear of them.
  let gates = [];
  for (const sec of sections) {
    for (const g of sec.gateSteps) {
      const t = T(sec.start + g);
      if (gates.length && t - gates[gates.length - 1].t < diff.gateGap - 1e-6) continue;
      gates.push({ t, step: sec.start + g, sec: sec.index, chord: chordAt(sec, g).notes });
    }
  }
  if (diff.tricks) gates = doubleGates(gates, sections, diff, stepDur);
  const nearGate = (t, pad) => gates.some((g) => Math.abs(g.t - t) < pad);

  const { kept: melody, ribbons: chains, auto } = sortMelody(sections, diff, stepDur);
  const kept = diff.tricks ? addEchoes(melody, chains, gates, sections, stepDur) : melody;

  // Everything the player must line up with, in time order, before lanes are chosen.
  const todo = [
    ...kept.map((n) => ({ kind: 'note', step: n.step, n })),
    ...chains.map((c) => ({ kind: 'ribbon', step: c[0].step, c })),
  ];
  for (const sec of sections) {
    if (!sec.dodge) continue;
    let last = -Infinity;
    const wall = (i) => i >= 0 && sec.dodge[i % sec.dodge.length] === 'x';
    for (let s = sec.start; s < sec.end; s++) {
      const i = s - sec.start;
      if (!wall(i) && !(diff.tricks && wall(i - 4))) continue; // Overdrive: each wall has another a beat later
      const t = T(s);
      if (nearGate(t, Math.max(0.3, diff.hopTime * 1.5)) || t - last < diff.hopTime * 2) continue;
      last = t;
      todo.push({ kind: 'gap', step: s, sec });
    }
  }
  todo.sort((a, b) => a.step - b.step);

  // Lanes are unrolled integers: they keep counting past 8 so "up" always turns the same way.
  const notes = [];
  const ribbons = [];
  const rings = [];
  const path = [{ t: -10, until: -1, lane: 0 }];
  let lane = 0;
  let lastMidi = null;
  let lastT = -4;
  let trill = 1;
  const moveTo = (midi, t) => {
    // Overdrive: a repeated note rocks between two lanes instead of staying put.
    if (diff.tricks && midi === lastMidi && t - lastT >= 0.17) lane += trill = -trill;
    else if (lastMidi !== null) lane += hopSize(midi - lastMidi, t - lastT, diff);
    lastMidi = midi;
  };
  for (const e of todo) {
    const t = T(e.step);
    if (e.kind === 'note') {
      moveTo(e.n.midi, t);
      notes.push({ t, step: e.step, lane, midi: e.n.midi, dur: e.n.dur * stepDur, sec: e.n.sec, echo: !!e.n.echo });
      path.push({ t, until: t, lane });
      lastT = t;
    } else if (e.kind === 'ribbon') {
      const nodes = [];
      for (const n of e.c) {
        const nt = T(n.step);
        moveTo(n.midi, nt);
        const end = nt + n.dur * stepDur;
        nodes.push({ t: nt, lane, midi: n.midi, end });
        path.push({ t: nt, until: end, lane });
        lastT = nt;
      }
      const t1 = nodes[nodes.length - 1].end;
      const ticks = [];
      for (let s = e.step; T(s) < t1 - stepDur; s += 2) ticks.push(T(s));
      ribbons.push({ t0: t, t1, nodes, ticks, sec: e.c[0].sec });
      lastT = t1;
    } else {
      const reach = Math.max(1, Math.min(diff.maxHop, Math.floor((t - lastT) / (diff.hopTime * 1.3))));
      lane += (rand() < 0.5 ? -1 : 1) * (1 + Math.floor(rand() * reach));
      const open = new Set([mod(lane)]);
      if (diffId === 'cruise') open.add(mod(lane + 1)).add(mod(lane - 1));
      else if (diffId === 'drive') open.add(mod(lane + (rand() < 0.5 ? 1 : -1)));
      rings.push({ t, step: e.step, lanes: [...Array(LANES).keys()].filter((l) => !open.has(l)), sec: e.sec.index });
      path.push({ t, until: t, lane });
      lastT = t;
      lastMidi = null;
    }
  }

  /** Lanes the path may occupy at time t, as an unrolled [low, high] range that must stay open. */
  const span = (t) => {
    let k = 0;
    while (k + 1 < path.length && path[k + 1].t <= t + 1e-6) k++;
    const p = path[k];
    const next = path[k + 1];
    if (t <= p.until + 1e-6 || !next) return { lo: p.lane, hi: p.lane, from: path[k - 1]?.lane ?? p.lane };
    return { lo: Math.min(p.lane, next.lane), hi: Math.max(p.lane, next.lane), from: p.lane };
  };

  for (const sec of sections) {
    if (sec.dodge || !sec.blocks) continue;
    const density = sec.blocks * diff.blocks;
    for (let s = sec.start + 4; s < sec.end; s += 2) {
      const beat = s % 4 === 0;
      const fast = stepDur < 0.1;
      const chance = beat ? density * (fast && s % 8 ? 0.45 : 1) : density * diff.eighths * (fast ? 0 : 1);
      if (rand() > chance) continue;
      const t = T(s);
      if (nearGate(t, 0.34)) continue;
      const { lo, hi, from } = span(t);
      const width = hi - lo + 1;
      if (width > 5) continue;
      const blocked = new Set();
      const roll = rand();
      // Prefer to close the lane the player just left: that is the wall you feel yourself beat.
      const side = from < lo ? -1 : from > hi ? 1 : rand() < 0.5 ? -1 : 1;
      const edge = (d, n) => {
        for (let i = 1; i <= n; i++) blocked.add(mod(d < 0 ? lo - i : hi + i));
      };
      if (roll < diff.squeeze * sec.blocks) for (let i = 1; i <= LANES - width; i++) blocked.add(mod(hi + i));
      else if (roll < 0.5) edge(side, 1 + (rand() < sec.blocks * 0.6 ? 1 : 0));
      else if (roll < 0.8) edge(-1, 1), edge(1, 1);
      else for (let i = 2; i <= LANES - width - 1; i++) blocked.add(mod(hi + i));
      for (let l = lo; l <= hi; l++) blocked.delete(mod(l));
      if (blocked.size) rings.push({ t, step: s, lanes: [...blocked], sec: sec.index });
    }
  }
  rings.sort((a, b) => a.t - b.t);

  // Distance along the tunnel. Each section has its own speed, so drops physically surge.
  const base = track.speed * diff.speed;
  const marks = [];
  let d = 0;
  for (const sec of sections) {
    marks.push({ t: sec.t0, d, v: base * sec.speed });
    d += (sec.t1 - sec.t0) * base * sec.speed;
  }
  const markAt = (t) => {
    let i = marks.length - 1;
    while (i > 0 && marks[i].t > t) i--;
    return marks[i];
  };

  return {
    track, diff, stepDur, duration, steps, sections, notes, ribbons, gates, rings, path,
    auto: auto.map((n) => ({ t: T(n.step), midi: n.midi, dur: n.dur * stepDur })).sort((a, b) => a.t - b.t),
    distance: d,
    dist: (t) => { const m = markAt(t); return m.d + (t - m.t) * m.v; },
    speedAt: (t) => markAt(t).v,
    /** The inverse of dist: when the ship is at distance x. */
    timeAt: (x) => {
      let i = marks.length - 1;
      while (i > 0 && marks[i].d > x) i--;
      return marks[i].t + (x - marks[i].d) / marks[i].v;
    },
    sectionAt: (t) => {
      let i = sections.length - 1;
      while (i > 0 && sections[i].t0 > t + 1e-6) i--;
      return sections[i];
    },
    barDur: stepDur * STEPS,
  };
}
