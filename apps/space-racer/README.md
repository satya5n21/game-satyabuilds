# Space Racer

An arcade racer on a ribbon of light orbiting the Earth. Six anti-grav ships, three laps (or five,
or a one-lap sprint), boost pads, and a track that rolls around its own axis so the planet is
sometimes under a glass road, sometimes a wall beside you, and sometimes hanging overhead.

Three.js + Vite, no image or audio assets: the Earth, clouds, atmosphere, Moon and sky are
shaders, textures are drawn on canvases at load time, and all sound and music is Web Audio.

```sh
npm run dev:space-racer     # from the repository root, http://127.0.0.1:5183
npm run build:space-racer
```

## How it plays

- **W** thrust, **A/D** steer, **S** brake, **Shift/Space** boost, **C** camera (chase, far, cockpit),
  **Esc** pause, **M** mute, **R** restart. Gamepads work (stick, triggers, A/X for boost). On touch
  screens thrust is automatic and on-screen buttons steer, boost and brake.
- Turns push you toward the outside wall, so steer in early. Scraping a wall bleeds speed.
- Four sharp corners (two kinks, two chicanes) sit between the named sections. The outside wall
  turns red with hazard stripes and overhead boards point into the bend. Flat out on the wrong
  line, they put you in the wall; set up on the inside and you can carry most of your speed.
- Wreckage hovers over the road through the Corkscrew and the Inversion (red haze, pulsing ring).
  Hitting it costs over half your speed.
- Sit close behind a rival to slipstream: more top speed and faster boost charge (meter under
  the boost bar).
- The boost meter refills slowly and each orange chevron pad tops it up and kicks you to top speed.
  Most pads sit on corner exits; the ones just before a corner are a trap if you don't lift.
- Holding thrust in the last half-second before green gives a launch boost.
- Rivals follow a racing line, brake for corners, dodge debris (mostly), chase boost pads and
  avoid each other. A small catch-up only kicks in past a dead zone, so a clean lap builds a real
  lead. Rookie / Pro / Ace sets their speed, how hard they corner and where you start on the grid
  (3rd / 4th / 6th).
- Best race and lap times per race length are saved in `localStorage`.

## Track sections

| Lap fraction | Section | What happens |
| --- | --- | --- |
| 0.17 to 0.33 | Planet Wall | The road rolls onto its side and the Earth becomes a wall. |
| 0.47 to 0.56 | Corkscrew | A full barrel roll. |
| 0.68 to 0.84 | Inversion | Upside down with the Earth overhead (night side, city lights). |

## Code

| File | What it does |
| --- | --- |
| `src/track.js` | The spline and its corners, arc-length frames (up, side, lateral curvature, roll), road, walls and corner warnings, rings, gate and start lights, pads and debris. |
| `src/physics.js` | Race simulation with no rendering: ship physics, slipstream, pads, debris, rival driving, contact, grid, difficulty table. |
| `src/space.js` | Earth, clouds, atmosphere, Moon, Sun and lens flare, stars, Milky Way, lights. |
| `src/noise.js` | GLSL simplex noise and fbm shared by the shaders. |
| `src/ship.js` | The procedural ship model, engine flames and light trails. |
| `src/scenery.js` | Asteroids, the ring station near the start, satellites. |
| `src/audio.js` | Engine, boost, scrapes, countdown and a generative soundtrack. |
| `src/main.js` | Laps, cameras, effects, HUD, menus and the main loop. |

Use `window.__spaceracer` in the browser console to inspect the live state;
`__spaceracer.debug.autopilot = true` lets the AI drive your ship and
`__spaceracer.debug.timeScale = 0` freezes the race (the camera still renders).

Because `physics.js` and `track.js` don't touch the DOM until `track.build()`, both import
cleanly in Node, so balance changes can be checked by simulating hundreds of races headlessly.
