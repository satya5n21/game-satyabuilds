# Pulse Drive

A rhythm game about a song with its melody missing. You fly a toy shuttle through a glass tube that
loops round a space station; every star you catch is a note of the tune, so what you hear is what you
played. Three original songs, each about a minute and a half and each over its own planet, on three
difficulties.

Three.js + Vite, no image, font, model or audio assets: the songs are data, the instruments are Web
Audio, the planets are painted by shaders and everything else is modelled in code.

```sh
npm run dev:pulse-drive     # from the repository root, http://127.0.0.1:5189
npm run build:pulse-drive
npm test -w apps/pulse-drive
```

## How it plays

- **Left / Right** (or **A / D**) hop one lane; hold to keep going. **Space**, **Up** or a mouse click
  pulses. **Esc** pauses, **R** restarts, **M** mutes. On touch screens, tap the sides to hop and the
  middle to pulse.
- **Gamepads** run everything, menus included: d-pad or stick to move, A to pulse or choose, B to go
  back, Y for options, Start to pause. Buttons are named to match PlayStation and Nintendo pads.
- **Stars** play the melody when you are in their lane as they pass. Miss one and there is a hole in
  the tune, a dull thud, and a burnt-out star dropping past you.
- **Ribbons** are held notes. Stay on them and they keep singing, including round the bends.
- **Gates** are iris doors across the whole tube. Pulse on the beat, as the ring closes on the ship, to
  open them. A pulse with no gate there is a stray: it breaks your streak, takes a little off your
  grade, and the pulse needs a moment to recharge, longer if you keep pressing.
- **Red and white barriers** cost energy and your streak. There is always a way past.
- A streak of 10, 25 and 50 raises the multiplier to ×2, ×3 and ×4.
- **Cruise** has fewer notes and cannot be failed. **Drive** is the default. Notes left out of an
  easier chart are played for you, so the melody is always whole.
- **Overdrive** charts every note and adds patterns of its own: soft echo notes that run through the
  chord between melody notes, double gates, repeated notes that rock between two lanes, and twice as
  many walls to weave through in the builds.
- Best scores are saved per song and difficulty in `localStorage`.

If gates feel off the beat, Options has a timing offset. The results screen also says how early or
late you press on average, and can apply that for you.

## Songs

| Song | BPM | Key | Sound | Outside |
| --- | --- | --- | --- | --- |
| First Light | 110 | D major | Warm house | A ringed gas giant |
| Redline | 128 | E minor | Electro | A cratered rust world with lava |
| Undertow | 172 | F minor | Liquid drum and bass | An ocean world |

## Code

| File | What it does |
| --- | --- |
| `src/tracks.js` | The songs as data: chords, drum patterns, bass, melodies, gates, and each section's colours and kind of station. |
| `src/chart.js` | Builds a playable chart from a song. The melody's contour picks the lanes, and obstacles go around the path it leaves. |
| `src/run.js` | One attempt: movement, timing windows, energy, score. Also the autopilot. No rendering or audio. |
| `src/synth.js` | The instruments, and the offline renderer that bounces each backing track to a buffer. |
| `src/audio.js` | Playback, the song clock, the live melody voice and effects. |
| `src/path.js` | The route of the tube: loops for choruses, near-straight modules for builds. Never touches itself. |
| `src/bend.js` | Shaders that bend flat-packed geometry along the route, and the modelling helpers. |
| `src/station.js` | Glass, ribs, light strips, module walls, and everything attached to or floating outside. |
| `src/space.js` | Planets, rings, moons, nebula, stars and sun. |
| `src/pieces.js` | Stars, ribbons, barriers and iris doors. |
| `src/ship.js` | The ship and its pilot. |
| `src/world.js` | Puts it together: camera, sunlight and shadows, confetti, bloom. |
| `src/main.js` | Clock, input, HUD, menus and the title-screen demo. |

Some things worth knowing before changing them:

- **The audio clock is the only clock.** Song time follows what is leaving the speakers, allowing for
  output latency. A caught note is decided a few hundredths of a second early so its sound can be
  scheduled to land exactly on time.
- **The backing track is rendered up front** in short overlapping chunks, in parallel, in a couple of
  seconds. A single pass takes most of a minute, because a browser spends time on every voice for the
  whole render even while it is silent.
- **Looks cannot affect timing.** The game only knows distance along the tube. The route is a texture of
  positions and rotations that the vertex shaders look up, so a looping station costs the same as a
  straight one and `run.js` never hears about it.
- **Glass is not transparent geometry over a copy of the scene.** It only adds reflections, seals and
  glints on top of what is behind it, which is why it is cheap. Beyond about 150 units the light strips
  and detailed ribs drop out and the glass alone carries the shape.
- **Shaders compile in parallel** while the menu is already usable (`World.warm`). Done one by one, as
  they are first drawn, they froze a first visit for eight seconds. A new material should be in the scene
  or in `Space.samples` by then, or it will hitch when it first appears.
- **Slow machines** give up sharpness first, then shadows (`World.ease`).
- **Calm camera** builds a much straighter route rather than damping the view.
- **Adding a song** means adding an object to `TRACKS`. Bar lengths are checked when it loads, and
  the tests fly the autopilot through every song and difficulty to prove each chart can be cleared.

`window.__pulsedrive` in the console has the live state. During a song, `__pulsedrive.autopilot()`
hands over the ship and `__pulsedrive.seek(40)` jumps to 40 seconds in.
