# Lantern Drift

A quiet night row down a foggy river. Thirty paper lanterns float unlit in the dark: row up to one and
light it, and it drifts on ahead of you to show the way. The river passes under three stone bridges
and opens into a lake, where every lantern you lit lifts into the stars. No enemies, no timer, no way
to fail.

```sh
npm run dev:lantern-drift   # from the repository root, http://127.0.0.1:5181
npm run build:lantern-drift # builds into apps/lantern-drift/dist
```

## Controls

W or Up row · A/D or Left/Right steer · S or Down back water · E, Enter or Space light a lantern ·
drag to look around · M mute · H hide the HUD · Esc pause.

## How it is built

Everything is generated in code. There are no image, model or audio files.

| File | What it does |
| --- | --- |
| `src/river.js` | The river as a centre line `x(z)`: width, current, signed distance across the river and the terrain height function. Everything else derives from it. |
| `src/world.js` | Terrain mesh and shader, pine trees and reeds (instanced), the three bridges with hanging lamps, fireflies, and a small baked depth map the water reads. |
| `src/water.js` | One shader for the river: moon and star reflections, drifting waves, oar ripples, the glowing reflection under every lit lantern, and shoreline fade and foam. |
| `src/sky.js` | The night dome (stars, moon) and the sky colour function the water reuses. |
| `src/lights.js` | Shared uniforms: fog, moon and the list of lit lanterns that light the water and land. |
| `src/boat.js` | The boat model, oar animation and physics: current, rowing strokes, drag, steering and banks. |
| `src/lanterns.js` | Lantern objects: idle bobbing, lighting, drifting down-river and rising at the lake. A few real point lights are lent to the lit lanterns nearest the boat. |
| `src/audio.js` | Web Audio synthesis: river, wind, crickets, an owl, oar splashes, a slow pad and a bell note for each lantern. |
| `src/post.js` | Bloom, tone mapping, vignette and grain. |
| `src/config.js` | Lantern count, river reaches, bell notes and default settings. |

Settings are saved in `localStorage` under `lanterndrift.v1`. In development, `window.__ld` exposes the
game's objects for debugging, including `advance(seconds)` to step the simulation without rendering.
