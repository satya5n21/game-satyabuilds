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
- The boost meter refills slowly and each orange chevron pad tops it up and kicks you to top speed.
- Holding thrust in the last half-second before green gives a launch boost.
- Rivals follow a racing line, chase boost pads, avoid each other and stay within reach
  (light rubber-banding). Rookie / Pro / Ace sets how fast they are.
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
| `src/track.js` | The spline, arc-length frames (up, side, lateral curvature, roll), road, walls, rings, gate and pads. |
| `src/space.js` | Earth, clouds, atmosphere, Moon, Sun and lens flare, stars, Milky Way, lights. |
| `src/noise.js` | GLSL simplex noise and fbm shared by the shaders. |
| `src/ship.js` | The procedural ship model, engine flames and light trails. |
| `src/scenery.js` | Asteroids, the ring station near the start, satellites. |
| `src/audio.js` | Engine, boost, scrapes, countdown and a generative soundtrack. |
| `src/main.js` | Physics, AI, collisions, laps, cameras, HUD, menus and the main loop. |

Use `window.__spaceracer` in the browser console to inspect the live state;
`__spaceracer.debug.autopilot = true` lets the AI drive your ship.
