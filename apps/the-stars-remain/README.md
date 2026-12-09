# The Stars Remain

A quiet journey beneath an endless sky. Walk a star-lit world, follow the pull of a distant monolith,
touch it, and watch what happens to the sky. No enemies, no timer, no way to fail.

```sh
npm run dev:the-stars-remain   # from the repository root, http://127.0.0.1:5178
npm run build:the-stars-remain # type-checks, then builds into apps/the-stars-remain/dist
```

## Controls

WASD or arrows move · mouse look (click to capture the pointer) · E or Enter touch the monolith ·
Space or Esc skip and pause. On touch devices: left joystick moves, drag to look, tap the prompt to touch.

## How it is built

React 19 for the UI shell (`src/App.tsx`) and Three.js for the world (`src/game/`). The build is
React + TypeScript + Vite, unlike the other games, which are plain JavaScript.

| File | What it does |
| --- | --- |
| `src/game/createGame.ts` | The game loop, game phases and input wiring. |
| `src/game/createEnvironment.ts` | Terrain, trees and other scenery. |
| `src/game/createStarfield.ts`, `createSkyGlyph.ts` | The night sky and the glyph that appears in it. |
| `src/game/createMonolith.ts` | The monolith. |
| `src/game/playerController.ts` | Walking, collisions and footsteps. |
| `src/game/audioEngine.ts` | Procedural ambience plus the soundtrack. |
| `src/data/quotes.ts` | The reflections shown at the end. |

The soundtrack is `public/assets/theme_song.mp3` (about 5 MB). It is the one un-hashed file in the
build, so the hub's `_headers` only marks `/the-stars-remain/assets/index-*` as immutable. If the file
is missing the game falls back to procedural ambience. Progress (whether the ascension was seen) is
saved in `localStorage`.

Vite builds with `base: '/the-stars-remain/'`, so assets resolve under that route in production
and from `/` in dev.
