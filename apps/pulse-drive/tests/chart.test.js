import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, chordAt, layoutTrack } from '../src/tracks.js';
import { buildChart, DIFFICULTIES, LANES, mod } from '../src/chart.js';
import { buildPath, MIN_CLEARANCE } from '../src/path.js';
import { Autopilot, Run } from '../src/run.js';

const each = (fn) => {
  for (const track of TRACKS) for (const diff of Object.keys(DIFFICULTIES)) fn(track, diff, buildChart(track, diff));
};

function play(chart, { pilot = true, dt = 1 / 60, commit = 0.04, onStep } = {}) {
  const run = new Run(chart);
  const auto = pilot ? new Autopilot(run) : null;
  for (let t = -2; t < chart.duration + 1 && !run.failed; t += dt) {
    auto?.step(t);
    onStep?.(run, t);
    run.update(t, commit);
  }
  return run;
}

test('songs parse, bars add up, and patterns fit the bar', () => {
  for (const track of TRACKS) {
    const { duration, sections } = layoutTrack(track);
    assert.ok(duration > 70 && duration < 110, `${track.id} lasts ${duration.toFixed(1)}s`);
    for (const s of sections) {
      for (const key of ['kick', 'snare', 'hat', 'bass', 'stab', 'arp', 'dodge']) {
        if (s[key]) assert.equal(s[key].length % 16, 0, `${track.id}/${s.name} ${key} is ${s[key].length} steps`);
      }
      for (const g of s.gateSteps) assert.ok(g < s.end - s.start, `${track.id}/${s.name} gate outside the section`);
    }
  }
});

test('a chart is the same every time it is built', () => {
  for (const track of TRACKS) {
    const strip = (c) => JSON.stringify([c.notes, c.rings, c.gates, c.ribbons]);
    assert.equal(strip(buildChart(track, 'drive')), strip(buildChart(track, 'drive')));
  }
});

test('gates never share a moment with a note, a ribbon or a block', () => {
  each((track, diff, c) => {
    for (const g of c.gates) {
      const where = `${track.id}/${diff} gate at ${g.t.toFixed(2)}`;
      assert.ok(!c.notes.some((n) => Math.abs(n.t - g.t) < 0.05), `${where} is on a note`);
      assert.ok(!c.ribbons.some((r) => g.t > r.t0 - 0.05 && g.t < r.t1 - 0.05), `${where} is inside a ribbon`);
      assert.ok(!c.rings.some((r) => Math.abs(r.t - g.t) < 0.25), `${where} is against a block`);
    }
  });
});

test('every ring leaves a way through and no lane change is faster than the difficulty allows', () => {
  each((track, diff, c) => {
    for (const r of c.rings) assert.ok(r.lanes.length < LANES);
    for (let i = 2; i < c.path.length; i++) {
      const hops = Math.abs(c.path[i].lane - c.path[i - 1].lane);
      if (hops) assert.ok((c.path[i].t - c.path[i - 1].t) / hops >= DIFFICULTIES[diff].hopTime - 1e-6, `${track.id}/${diff} path step ${i}`);
    }
  });
});

test('every chart can be cleared perfectly at 30, 60 and 144 frames a second', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    each((track, diff, c) => {
      const run = play(c, { dt });
      const where = `${track.id}/${diff} at ${Math.round(1 / dt)}fps`;
      assert.equal(run.stats.hits, 0, `${where}: hit ${run.stats.hits} blocks`);
      assert.equal(run.stats.noteMiss, 0, `${where}: missed ${run.stats.noteMiss} notes`);
      assert.equal(run.stats.tickMiss, 0, `${where}: missed ${run.stats.tickMiss} ribbon ticks`);
      assert.equal(run.stats.perfect, c.gates.length, `${where}: gates`);
      assert.equal(run.grade, 'S', where);
      assert.ok(run.done, where);
    });
  }
});

test('sitting still fails outside Cruise, and never fails in Cruise', () => {
  each((track, diff, c) => {
    const run = play(c, { pilot: false });
    assert.equal(run.failed, diff !== 'cruise', `${track.id}/${diff}`);
  });
});

test('a slightly late player still catches notes, a lost one does not', () => {
  const c = buildChart(TRACKS[0], 'drive');
  const late = new Run(c);
  const n = c.notes.find((x, i) => i > 0 && mod(x.lane) !== mod(c.notes[i - 1].lane));
  late.trail = [{ t: -100, lane: n.lane + 1 }];
  late.lane = n.lane + 1;
  late.noteAt = c.notes.indexOf(n);
  late.update(n.t);
  assert.equal(late.stats.notes, 0);
  late.hop(-1, n.t + 0.05);
  late.update(n.t + 0.06);
  assert.equal(late.stats.notes, 1);
});

test('harder settings ask for more', () => {
  for (const track of TRACKS) {
    const [a, b, c] = Object.keys(DIFFICULTIES).map((d) => buildChart(track, d));
    assert.ok(a.notes.length < b.notes.length && b.notes.length <= c.notes.length, `${track.id} notes ${a.notes.length} ${b.notes.length} ${c.notes.length}`);
    assert.ok(a.rings.length < c.rings.length);
  }
});

test('Overdrive has patterns of its own, not just tighter timing', () => {
  for (const track of TRACKS) {
    const [drive, over] = ['drive', 'overdrive'].map((d) => buildChart(track, d));
    assert.ok(over.notes.length > drive.notes.length * 1.2, `${track.id} notes ${drive.notes.length} then ${over.notes.length}`);
    assert.ok(over.gates.length > drive.gates.length * 1.4, `${track.id} gates ${drive.gates.length} then ${over.gates.length}`);
    assert.ok(!drive.notes.some((n) => n.echo));
    for (const n of over.notes.filter((x) => x.echo)) {
      const chord = chordAt(over.sections[n.sec], n.step - over.sections[n.sec].start).notes.map((m) => m % 12);
      assert.ok(chord.includes(n.midi % 12), `${track.id} echo at ${n.t.toFixed(2)} is outside the chord`);
    }
  }
});

test('the timing windows of neighbouring gates never touch', () => {
  each((track, diff, c) => c.gates.forEach((g, i) => {
    if (i) assert.ok(g.t - c.gates[i - 1].t > 2 * c.diff.good, `${track.id}/${diff} gate at ${g.t.toFixed(2)}`);
  }));
});

test('hammering the pulse button never pays, however fast', () => {
  each((track, diff, c) => {
    for (const every of [0.05, 0.09, 0.14, 0.2, 0.25, 0.3, 0.4]) {
      let next = 0;
      const run = new Run(c);
      const auto = new Autopilot(run);
      auto.gate = Infinity; // steers perfectly, leaves the gates to the hammering
      for (let t = -2; t < c.duration + 1 && !run.failed; t += 1 / 60) {
        auto.step(t);
        if (t >= next) { run.pulse(t); next += every; }
        run.update(t, 0.04);
      }
      assert.ok('DF'.includes(run.grade), `${track.id}/${diff} every ${every}s earns ${run.grade}`);
      if (every < c.diff.recharge - 0.02) assert.ok(run.stats.perfect + run.stats.good <= 1, `${track.id}/${diff} every ${every}s opens ${run.stats.perfect + run.stats.good} gates`);
    }
  });
});

test('one stray pulse costs the streak but not the next gate, and a double tap costs nothing', () => {
  const c = buildChart(TRACKS[0], 'drive');
  const lost = [];
  const run = new Run(c, (type, e) => { if (type === 'streakLost') lost.push(e.n); });
  const auto = new Autopilot(run);
  const [first, second] = c.gates;
  let tapped = false;
  let strayed = false;
  for (let t = -2; t < second.t + 0.2; t += 1 / 60) {
    auto.step(t);
    if (!tapped && t > first.t + 0.1) { tapped = true; run.pulse(t); assert.equal(run.stats.strays, 0); assert.ok(run.streak > 0); }
    if (!strayed && t > second.t - 1) { strayed = true; run.pulse(t); assert.equal(run.streak, 0); }
    run.update(t, 0.04);
  }
  assert.equal(run.stats.strays, 1);
  assert.equal(lost.length, 1);
  assert.equal(run.stats.perfect, 2);
});

test('the tube loops without ever running into itself, and never bends too sharply to see ahead', () => {
  each((track, diff, c) => {
    const path = buildPath(c);
    const where = `${track.id}/${diff}`;
    assert.ok(path.clearance >= MIN_CLEARANCE, `${where} passes itself at ${path.clearance.toFixed(1)}`);
    const p = [0, 0, 0];
    const q = [0, 0, 0, 1];
    const ahead = (d) => { path.at(d, p, q); const [x, y, z, w] = q; return [-2 * (x * z + w * y), -2 * (y * z - w * x), -(1 - 2 * (x * x + y * y))]; };
    let turned = 0;
    for (let d = 0; d < c.distance; d += 10) {
      const [a, b] = [ahead(d), ahead(d + 10)];
      const angle = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      assert.ok(angle < 10 / 85, `${where} bends ${angle.toFixed(3)} rad in 10 units at ${d}`);
      turned += angle;
    }
    assert.ok(turned > Math.PI * 4, `${where} only turns ${(turned / Math.PI / 2).toFixed(1)} times`);
  });
});

test('distance and time convert both ways', () => {
  const c = buildChart(TRACKS[0], 'drive');
  for (let t = 0; t < c.duration; t += 3.7) assert.ok(Math.abs(c.timeAt(c.dist(t)) - t) < 1e-6);
});
