// The three songs, written out as data: chords, drum patterns, bass lines, melodies, and which
// colours and stretch of station each section uses. No DOM and no audio here, so it also loads in Node.
//
// Everything sits on a grid of 16th-note steps, 16 to a bar.
//   drums   one character per step, looped over the section; "x" hit, "o" softer hit, "." nothing
//   bass    0 root, 3 minor third, 4 major third, 5 fifth, 7 minor seventh, 8 octave;
//           "-" holds the previous note, "." is silence
//   lead    NOTE:steps, "-:steps" for a rest, "|" checks that a bar adds up to 16,
//           a trailing "~" slides into the next note. Notes of 8+ steps become ribbons to ride.
//   gates   "bar:step" pairs (bars from 0), each a gate to pulse through
//   style   open: panoramic glass; glass: a rib on every beat; module: closed white corridor;
//           bridge: glass with painted panels

export const STEPS = 16;

const PITCH = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUALITY = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  add9: [0, 4, 7, 14],
  m9: [0, 3, 7, 10, 14],
  7: [0, 4, 7, 10],
};

export function noteToMidi(name) {
  const m = /^([A-G][#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Bad note "${name}"`);
  return PITCH[m[1]] + 12 * (Number(m[2]) + 1);
}

/** "Bm7" -> { root: bass midi, notes: a close voicing around middle C }. */
export function parseChord(name) {
  const m = /^([A-G][#b]?)(.*)$/.exec(name);
  const q = m && QUALITY[m[2]];
  if (!q) throw new Error(`Bad chord "${name}"`);
  const pc = PITCH[m[1]];
  const root = 28 + ((pc - 4 + 12) % 12); // E1..D#2
  // Folding every chord tone into one octave gives smooth voice leading for free.
  const notes = [...new Set(q.map((i) => 57 + ((pc + i - 57 + 120) % 12)))].sort((a, b) => a - b);
  return { name, root, notes };
}

/** Parses a melody into [{ step, dur, midi, slide }], checking every bar line. */
export function parseLead(text, where = 'lead') {
  const out = [];
  let step = 0;
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') {
      if (step % STEPS !== 0) throw new Error(`${where}: bar line at step ${step} is not on a bar`);
      continue;
    }
    const m = /^([A-G][#b]?\d|-):(\d+)(~?)$/.exec(tok);
    if (!m) throw new Error(`${where}: bad token "${tok}"`);
    const dur = Number(m[2]);
    if (m[1] !== '-') out.push({ step, dur, midi: noteToMidi(m[1]), slide: m[3] === '~' });
    step += dur;
  }
  return { notes: out, steps: step };
}

// ---------------------------------------------------------------- section colours
// light: the LED lines along the tube. paint: enamel on the big ribs. note / ribbon: what you catch.
// bar: this section's stretch of the progress strip. Barriers are always red and white, so note
// keeps clear of red.

const dawn = { light: '#ffab66', paint: '#ff7d52', note: '#ffd23f', ribbon: '#ff7a5c', bar: '#ffb27d' };
const noon = { light: '#ffd84f', paint: '#ffb81c', note: '#66dcff', ribbon: '#66dcff', bar: '#ffd84f' };
const violet = { light: '#b48cff', paint: '#7c4dff', note: '#ffd23f', ribbon: '#ff86a8', bar: '#9b6bff' };
const sky = { light: '#7fe3ff', paint: '#35b6f0', note: '#ff9db5', ribbon: '#ff9db5', bar: '#7fe3ff' };

const ember = { light: '#ff5a36', paint: '#d62a17', note: '#ffc24a', ribbon: '#ffb02e', bar: '#a32a1a' };
const red = { light: '#ff7048', paint: '#ee3420', note: '#ffe08a', ribbon: '#ffb02e', bar: '#ff4a2e' };
const bone = { light: '#fff0da', paint: '#f4b45f', note: '#4ff0d2', ribbon: '#4ff0d2', bar: '#f8e0ba' };
const amber = { light: '#ffb92e', paint: '#ff8f1c', note: '#ffffff', ribbon: '#ffffff', bar: '#ffb92e' };

const mint = { light: '#83f3ca', paint: '#2fc9a0', note: '#ff83bb', ribbon: '#ff83bb', bar: '#83f3ca' };
const pink = { light: '#ff83bb', paint: '#f0559a', note: '#83f3ca', ribbon: '#83f3ca', bar: '#ff83bb' };
const ultra = { light: '#7d98ff', paint: '#3d5bff', note: '#8bffd8', ribbon: '#ff83bb', bar: '#5b78ff' };
const deep = { light: '#4fd6e8', paint: '#1f8fb8', note: '#ffa6cf', ribbon: '#ffa6cf', bar: '#2b7fa8' };

// ---------------------------------------------------------------- First Light, 110 BPM, D major

const FL_VERSE = `
  F#5:3 E5:3 D5:2 -:2 B4:2 D5:2 E5:2 | D5:3 E5:3 B4:4 -:6 |
  F#5:3 E5:3 D5:2 -:2 D5:2 E5:2 F#5:2 | A5:3 F#5:3 E5:6 -:4 |
  F#5:3 E5:3 D5:2 -:2 B4:2 D5:2 E5:2 | D5:3 E5:3 G5:4 -:2 F#5:2 E5:2 |
  F#5:3 E5:3 D5:2 -:2 A4:2 D5:2 E5:2 | C#5:3 D5:3 E5:6 -:4 |`;
const FL_CHORUS = `
  B5:3 A5:3 G5:2 A5:4 D5:4 | C#6:3 B5:3 A5:2 B5:4 E5:4 |
  D6:3 C#6:3 B5:2 F#5:2 B5:2 C#6:2 D6:2 | A5:6 F#5:2 A5:4 -:4 |
  B5:3 A5:3 G5:2 A5:4 D5:4 | C#6:3 B5:3 A5:2 B5:4 E5:4 |`;

const firstLight = {
  id: 'first-light',
  sky: 'giant',
  name: 'First Light',
  mood: 'Warm house, room to breathe',
  bpm: 110,
  speed: 38,
  menu: { panel: '#ffd23f', ink: '#3a1240', hot: '#e2283b' },
  demoSection: 3,
  sound: {
    lead: { wave: 'triangle', sub: 'sawtooth', subGain: 0.32, cutoff: 3600, decay: 0.34, gain: 0.3 },
    kick: { from: 135, to: 46, decay: 0.34, gain: 0.85 },
    snare: 'clap', bassCut: 620, bassWave: 'triangle', padCut: 1500, delaySteps: 3, duck: 0.4,
  },
  sections: [
    {
      name: 'Intro', bars: 4, palette: dawn, style: 'open', speed: 0.86,
      chords: ['Gmaj7', 'Dadd9', 'A', 'Bm7'], pad: 1, arp: '0.2.1.3.2.1.3.2.',
      hat: '..o...o...o...o.',
      lead: 'D5:4 -:4 F#5:4 -:4 | A5:4 -:4 F#5:4 -:4 | E5:4 -:4 C#5:4 -:4 | D5:4 -:12 |',
      blocks: 0, gates: '',
    },
    {
      name: 'Verse', bars: 8, palette: dawn, style: 'glass', speed: 0.94,
      chords: ['Bm7', 'Gmaj7', 'Dadd9', 'A'], pad: 0.7,
      kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xo',
      bass: '0-.0-.0-.0-.5-8-',
      lead: FL_VERSE, blocks: 0.45, gates: '1:12 3:12 7:12',
    },
    {
      name: 'Build', bars: 4, palette: noon, style: 'module', speed: 0.94,
      chords: ['Gmaj7', 'A', 'Gmaj7', 'A'], pad: 1, arp: '0121232101212321', roll: true, riser: true,
      kick: 'x...x...x...x...', hat: '..x...x...x...x.',
      lead: '', dodge: 'x.......x.......', blocks: 0.5, gates: '0:12 1:12 2:12 3:4 3:8',
    },
    {
      name: 'Chorus', bars: 8, palette: violet, style: 'glass', speed: 1.1, drop: true,
      chords: ['Gmaj7', 'A', 'Bm7', 'Dadd9'], pad: 1, stab: 'x..x..x...x..x..', arp: '0212031202120312',
      kick: 'x...x...x...x...', snare: '....x.......x..o', hat: 'o.x.o.x.o.x.o.xx',
      bass: '0-.0-.0-0-.0-.8-',
      lead: `${FL_CHORUS} D6:3 E6:3 F#6:2 E6:2 D6:2 C#6:2 B5:2 | D6:8 -:8 |`,
      blocks: 0.7, gates: '3:12 7:12',
    },
    {
      name: 'Break', bars: 4, palette: sky, style: 'open', speed: 0.8,
      chords: ['Bm7', 'Gmaj7', 'Dadd9', 'A'], pad: 1.25, arp: '0...2...1...3...',
      lead: 'F#5:8~ D5:8~ | B4:12 -:4 | A4:8~ D5:8~ | E5:12 -:4 |',
      blocks: 0.2, gates: '',
    },
    {
      name: 'Climb', bars: 4, palette: noon, style: 'module', speed: 0.96,
      chords: ['Gmaj7', 'A', 'Gmaj7', 'A'], pad: 1, arp: '0121232101212321', roll: true, riser: true,
      kick: 'x...x...x...x...', hat: '..x...x...x...x.', bass: '0---------------',
      lead: '', dodge: 'x.....x.........', blocks: 0.7, gates: '0:12 1:12 2:4 2:12 3:4 3:8',
    },
    {
      name: 'Last chorus', bars: 8, palette: violet, style: 'glass', speed: 1.16, drop: true,
      chords: ['Gmaj7', 'A', 'Bm7', 'Dadd9'], pad: 1, stab: 'x..x..x...x..x..', arp: '0212031202120312',
      kick: 'x...x...x...x.o.', snare: '....x.......x..o', hat: 'oox.oox.oox.ooxx',
      bass: '0-.0-.0-0-.0-.8-',
      lead: `${FL_CHORUS} D6:3 E6:3 F#6:2 A6:2 F#6:2 E6:2 C#6:2 | D6:8 -:8 |`,
      blocks: 0.85, gates: '3:12 7:8 7:12',
    },
    {
      name: 'Outro', bars: 4, palette: dawn, style: 'open', speed: 0.86,
      chords: ['Gmaj7', 'Dadd9', 'A', 'Dadd9'], pad: 1.1, arp: '0.2.1.3.2.1.3.2.', kick: 'x.......x.......',
      lead: 'B5:4 A5:4 G5:4 F#5:4 | D5:8 -:8 | E5:4 F#5:4 E5:4 C#5:4 | D5:12 -:4 |',
      blocks: 0, gates: '',
    },
  ],
};

// ---------------------------------------------------------------- Redline, 128 BPM, E minor

const RL_RIFF = `
  E5:2 E5:1 G5:2 E5:1 D5:2 B4:4 -:4 | E5:2 E5:1 G5:2 A5:1 G5:2 E5:4 -:4 |
  E5:2 E5:1 G5:2 E5:1 D5:2 C5:4 -:4 | D5:3 E5:3 F#5:2 A5:4 -:4 |`;
const RL_RISE = `
  G5:4 E5:2 G5:2 B5:4 A5:4 | A5:4 F#5:2 A5:2 D6:4 C6:4 |
  B5:4 G5:2 B5:2 E6:4 D6:4 | B5:6 A5:2 G5:4 -:4 |
  G5:4 E5:2 G5:2 B5:4 A5:4 | A5:4 F#5:2 A5:2 D6:4 C6:4 |`;

const redline = {
  id: 'redline',
  sky: 'rust',
  name: 'Redline',
  mood: 'Electro with its foot down',
  bpm: 128,
  speed: 44,
  menu: { panel: '#f8e6ca', ink: '#1a0706', hot: '#d81f0d' },
  demoSection: 1,
  sound: {
    lead: { wave: 'sawtooth', sub: 'square', subGain: 0.4, cutoff: 3000, decay: 0.2, gain: 0.25 },
    kick: { from: 170, to: 48, decay: 0.3, gain: 1 },
    snare: 'clap', bassCut: 900, bassWave: 'sawtooth', padCut: 1100, delaySteps: 3, duck: 0.28,
  },
  sections: [
    {
      name: 'Ignition', bars: 4, palette: ember, style: 'open', speed: 0.88,
      chords: ['Em'], pad: 0.7, bass: '0.0...0.0.0...3.',
      hat: '..x...x...x...x.', kick: 'x.......x.......', riser: true,
      lead: 'E5:4 -:4 G5:4 -:4 | E5:4 -:4 D5:4 -:4 | E5:4 -:4 G5:4 -:4 | B5:4 A5:4 G5:4 -:4 |',
      blocks: 0, gates: '',
    },
    {
      name: 'Riff', bars: 8, palette: red, style: 'glass', speed: 1, drop: true,
      chords: ['Em7', 'Em7', 'C', 'D'], pad: 0.4, stab: '......x.......x.',
      kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.',
      bass: '0.00..0.0.00..3.',
      lead: `${RL_RIFF} E5:2 E5:1 G5:2 E5:1 D5:2 B4:4 -:4 | E5:2 E5:1 G5:2 A5:1 G5:2 E5:4 -:4 |
        C5:3 E5:3 G5:2 B5:4 -:2 A5:2 | A5:3 F#5:3 D5:2 E5:4 -:4 |`,
      blocks: 0.55, gates: '0:12 1:12 2:12 3:12 4:12 5:12 7:12',
    },
    {
      name: 'Rise', bars: 8, palette: bone, style: 'bridge', speed: 1,
      chords: ['C', 'D', 'Em7', 'G', 'C', 'D', 'Em7', 'Bm7'], pad: 1, stab: 'x..x..x.x..x..x.',
      kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.',
      bass: '..0-..0-..0-..8-',
      lead: `${RL_RISE} E6:4 D6:2 B5:2 G5:4 A5:4 | B5:12 -:4 |`,
      blocks: 0.65, gates: '3:12 7:12',
    },
    {
      name: 'Coast', bars: 4, palette: ember, style: 'open', speed: 0.82,
      chords: ['Em7', 'C', 'Am7', 'Bm7'], pad: 1.25, arp: '0.1.2.3.2.1.2.3.',
      lead: 'B4:8~ E5:8~ | G5:12 -:4 | A5:8~ E5:8~ | F#5:12 -:4 |',
      blocks: 0.25, gates: '',
    },
    {
      name: 'Build', bars: 4, palette: amber, style: 'module', speed: 0.95,
      chords: ['C', 'D', 'C', 'Bm7'], pad: 0.9, arp: '0123012301230123', roll: true, riser: true,
      kick: 'x...x...x...x...', hat: '..x...x...x...x.',
      lead: '', dodge: 'x.......x.......', blocks: 0.8, gates: '0:12 1:4 1:12 2:4 2:12 3:4 3:8',
    },
    {
      name: 'Drop', bars: 8, palette: red, style: 'glass', speed: 1.16, drop: true,
      chords: ['Em7', 'Em7', 'C', 'D'], pad: 0.5, stab: '..x..x....x..x..',
      kick: 'x...x...x...x.o.', snare: '....x.......x..o', hat: 'o.x.o.x.o.x.o.xx',
      bass: '00.00.0000.00.38',
      lead: `E5:1 E5:1 -:1 E5:1 G5:2 E5:2 B5:2 A5:2 G5:2 E5:2 | E5:1 E5:1 -:1 E5:1 G5:2 E5:2 D6:3 B5:3 A5:2 |
        C5:1 C5:1 -:1 C5:1 E5:2 G5:2 B5:2 A5:2 G5:2 E5:2 | D5:1 D5:1 -:1 D5:1 F#5:2 A5:2 D6:4 -:4 |
        E5:1 E5:1 -:1 E5:1 G5:2 E5:2 B5:2 A5:2 G5:2 E5:2 | E5:1 E5:1 -:1 E5:1 G5:2 E5:2 D6:3 B5:3 A5:2 |
        C5:1 C5:1 -:1 C5:1 E5:2 G5:2 C6:3 B5:3 G5:2 | A5:3 B5:3 D6:2 E6:4 -:4 |`,
      blocks: 0.8, gates: '3:12 7:12',
    },
    {
      name: 'Full throttle', bars: 8, palette: bone, style: 'bridge', speed: 1.22, drop: true,
      chords: ['C', 'D', 'Em7', 'G', 'C', 'D', 'Em7', 'Em7'], pad: 1, stab: 'x..x..x.x..x..x.', arp: '0212031202120312',
      kick: 'x...x...x...x.o.', snare: '....x..o....x..o', hat: 'oox.oox.oox.ooxx',
      bass: '00.00.0000.00.08',
      lead: `${RL_RISE} E6:4 D6:2 B5:2 G6:4 F#6:4 | E6:8 -:8 |`,
      blocks: 0.95, gates: '3:12 7:8 7:12',
    },
    {
      name: 'Cooldown', bars: 4, palette: ember, style: 'open', speed: 0.88,
      chords: ['Em7', 'Em7', 'C', 'Em'], pad: 0.9, kick: 'x...x...x...x...', hat: '..x...x...x...x.',
      bass: '0.0...0.0.0...3.',
      lead: 'E5:2 E5:1 G5:2 E5:1 D5:2 B4:4 -:4 | E5:2 E5:1 G5:2 A5:1 G5:2 E5:4 -:4 | G5:4 -:4 D5:4 -:4 | E5:12 -:4 |',
      blocks: 0.2, gates: '0:12 1:12',
    },
  ],
};

// ---------------------------------------------------------------- Undertow, 172 BPM, F minor

const UT_CALM = `
  Ab5:6 G5:6 Eb5:4 | F5:8 -:8 | Ab5:6 G5:6 Eb5:4 | C5:8 -:8 |`;
const UT_A = `
  C6:2 -:2 Ab5:2 F5:2 C6:4 Bb5:4 | Ab5:4 G5:2 Ab5:2 C6:4 -:4 |
  Db6:2 -:2 Ab5:2 F5:2 Db6:4 C6:4 | Ab5:4 F5:2 Ab5:2 Bb5:4 -:4 |`;
const UT_B = `
  F5:2 Ab5:2 C6:2 Ab5:2 F6:4 Eb6:2 C6:2 | Eb6:4 C6:2 Bb5:2 Ab5:4 -:4 |
  F5:2 Ab5:2 Db6:2 Ab5:2 F6:4 Eb6:2 Db6:2 | C6:4 Ab5:2 C6:2 Bb5:4 -:4 |
  Eb5:2 Ab5:2 C6:2 Ab5:2 Eb6:4 Db6:2 C6:2 | Bb5:4 Ab5:2 Bb5:2 C6:4 -:4 |`;
const UT_CHORDS = ['Fm9', 'Fm9', 'Dbmaj7', 'Dbmaj7', 'Abadd9', 'Abadd9', 'Eb', 'Eb'];

const undertow = {
  id: 'undertow',
  sky: 'ocean',
  name: 'Undertow',
  mood: 'Liquid drum and bass, fast water',
  bpm: 172,
  speed: 50,
  menu: { panel: '#8ff5d0', ink: '#0c1262', hot: '#c91f69' },
  demoSection: 2,
  sound: {
    lead: { wave: 'sawtooth', sub: 'triangle', subGain: 0.6, cutoff: 2600, decay: 0.3, gain: 0.25 },
    kick: { from: 180, to: 52, decay: 0.2, gain: 1 },
    snare: 'snare', bassCut: 420, bassWave: 'sawtooth', padCut: 1700, delaySteps: 6, duck: 0.45,
  },
  sections: [
    {
      name: 'Surface', bars: 8, palette: mint, style: 'open', speed: 0.76,
      chords: UT_CHORDS, pad: 1.2, arp: '0...2...1...3...', hat: '..o...o...o...o.',
      lead: `${UT_CALM} C5:6 Eb5:6 G5:4 | Ab5:8 -:8 | Bb5:6 Ab5:6 G5:4 | Eb5:8 -:8 |`,
      blocks: 0, gates: '',
    },
    {
      name: 'Pull', bars: 4, palette: pink, style: 'module', speed: 0.84,
      chords: ['Dbmaj7', 'Dbmaj7', 'Eb', 'Eb'], pad: 1, arp: '0.1.2.3.0.1.2.3.', roll: true, riser: true,
      hat: 'x.x.x.x.x.x.x.x.',
      lead: '', dodge: 'x...............', blocks: 0.5, gates: '0:12 1:12 2:4 2:12 3:4',
    },
    {
      name: 'Under', bars: 16, palette: ultra, style: 'glass', speed: 1.04, drop: true,
      chords: UT_CHORDS, pad: 0.8, stab: 'x.....x.........',
      kick: 'x.........x.....', snare: '....x..o.o..x...', hat: 'x.x.x.x.x.x.x.xo',
      bass: '0-----..0---0-5-',
      lead: `${UT_A} C6:2 -:2 Ab5:2 Eb5:2 C6:4 Bb5:4 | Ab5:4 Bb5:2 C6:2 Eb6:4 -:4 |
        Eb6:3 Db6:3 Bb5:2 G5:4 Ab5:4 | Bb5:6 G5:2 Eb5:4 -:4 |
        ${UT_A} C6:2 -:2 Ab5:2 Eb5:2 C6:4 Eb6:4 | F6:4 Eb6:2 C6:2 Bb5:4 -:4 |
        Eb6:3 F6:3 G6:2 F6:4 Eb6:4 | Db6:4 Bb5:4 G5:4 -:4 |`,
      blocks: 0.6, gates: '1:12 3:12 5:12 7:12 9:12 11:12 13:12 15:12',
    },
    {
      name: 'Still', bars: 8, palette: deep, style: 'open', speed: 0.74,
      chords: ['Dbmaj7', 'Dbmaj7', 'Abadd9', 'Abadd9', 'Eb', 'Eb', 'Fm9', 'Fm9'], pad: 1.35, arp: '0.....2.....1...',
      lead: 'F5:16~ | Ab5:12 -:4 | Eb5:16~ | C5:12 -:4 | G5:16~ | Bb5:12 -:4 | Ab5:8~ G5:8~ | F5:12 -:4 |',
      blocks: 0.2, gates: '',
    },
    {
      name: 'Pull again', bars: 4, palette: pink, style: 'module', speed: 0.88,
      chords: ['Dbmaj7', 'Dbmaj7', 'Eb', 'Eb'], pad: 1, arp: '0123012301230123', roll: true, riser: true,
      hat: 'x.x.x.x.x.x.x.x.', bass: '0---------------',
      lead: '', dodge: 'x.......x.......', blocks: 0.8, gates: '0:12 1:4 1:12 2:4 2:12 3:4 3:8',
    },
    {
      name: 'Undertow', bars: 16, palette: ultra, style: 'bridge', speed: 1.12, drop: true,
      chords: UT_CHORDS, pad: 0.9, stab: 'x.....x...x.....', arp: '0212031202120312',
      kick: 'x.........x..o..', snare: '....x..o.o..x..o', hat: 'x.xox.xox.xox.xx',
      bass: '0-----..0---0-8-',
      lead: `${UT_B} Eb5:2 G5:2 Bb5:2 G5:2 Eb6:4 Db6:2 Bb5:2 | G5:4 Ab5:2 Bb5:2 G5:4 -:4 |
        ${UT_B} Eb5:2 G5:2 Bb5:2 Eb6:2 G6:4 F6:2 Eb6:2 | Db6:4 Bb5:2 G5:2 Eb5:4 -:4 |`,
      blocks: 0.85, gates: '1:12 3:12 5:12 7:12 9:12 11:12 13:12 15:12',
    },
    {
      name: 'Shore', bars: 8, palette: mint, style: 'open', speed: 0.76,
      chords: ['Fm9', 'Fm9', 'Dbmaj7', 'Dbmaj7', 'Abadd9', 'Abadd9', 'Fm9', 'Fm9'], pad: 1.2,
      arp: '0...2...1...3...', hat: '..o...o...o...o.', kick: 'x...............',
      lead: `${UT_CALM} C5:6 Eb5:6 G5:4 | Ab5:8 -:8 | G5:6 Eb5:6 C5:4 | F5:12 -:4 |`,
      blocks: 0, gates: '',
    },
  ],
};

export const TRACKS = [firstLight, redline, undertow];

/** Lays a track's sections out on the step grid and parses everything once. */
export function layoutTrack(track) {
  if (track.layout) return track.layout;
  const stepDur = 60 / track.bpm / 4;
  let bar = 0;
  const sections = track.sections.map((s, index) => {
    const where = `${track.id}/${s.name}`;
    const lead = s.lead ? parseLead(s.lead, where) : { notes: [], steps: 0 };
    if (s.lead && lead.steps !== s.bars * STEPS) throw new Error(`${where}: melody is ${lead.steps / STEPS} bars, section is ${s.bars}`);
    const start = bar * STEPS;
    bar += s.bars;
    return {
      ...s,
      index,
      start,
      end: bar * STEPS,
      t0: start * stepDur,
      t1: bar * STEPS * stepDur,
      chordList: s.chords.map(parseChord),
      leadNotes: lead.notes,
      gateSteps: (s.gates || '').split(' ').filter(Boolean).map((g) => {
        const [b, st] = g.split(':').map(Number);
        return b * STEPS + st;
      }),
    };
  });
  const steps = bar * STEPS;
  track.layout = { stepDur, steps, bars: bar, duration: steps * stepDur, sections };
  return track.layout;
}

export function chordAt(section, localStep) {
  return section.chordList[Math.floor(localStep / STEPS) % section.chordList.length];
}

export const hit = (pattern, step) => {
  if (!pattern) return 0;
  const c = pattern[step % pattern.length];
  return c === 'x' ? 1 : c === 'o' ? 0.45 : 0;
};
