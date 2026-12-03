# Still Water

A relaxing first-person walk through warm, endless pool rooms. No enemies, no timer, no way to fail:
wade, swim, dive, float on your back, sit on loungers and look for ten hidden rubber ducks.

```sh
npm run dev:still-water   # from the repository root, http://127.0.0.1:5180
npm run build:still-water # builds into apps/still-water/dist
```

## Controls

WASD move or swim · mouse look · Shift brisk walk · Space hop or swim up · C dive · F float on your
back · E pick up, sit, stand · H hide the HUD · Esc menu. If the browser will not capture the mouse,
click and drag to look.

## How it is built

Everything is generated in code. There are no image, model or audio files.

| File | What it does |
| --- | --- |
| `src/level.js` | The world as a 1 m grid (floor and ceiling height, zone, tint). The Shallows and the Sunset Atrium are hand-built; the halls between them, with three side rooms and an alcove, come from a fixed seed. |
| `src/lightmap.js` | Bakes a one-texel-per-cell texture: closeness to water, lamp light (with line of sight), wall occlusion and skylight. Every shader reads it as cheap global lighting. |
| `src/worldmesh.js` | Merges the grid into one tiled shell mesh and one water mesh. |
| `src/materials.js` | Patches `MeshStandardMaterial` with the baked light, animated caustics (on surfaces under water, and reflected onto ceilings and walls above it), accent tile bands and mosaic tiles under water. |
| `src/water.js` | Planar reflection, waves, ripples (player, drips, fountain), depth colour, and the view from under the surface. |
| `src/props.js` | Lamp panels, skylights and sun shafts, loungers, ladders, lifebuoys, drifting pool floats, pool lights, fountain, glowing doorway, dust and steam. |
| `src/player.js` | Grid collision with step heights; walking, wading, swimming, diving, floating (drifts on a gentle current) and sitting. |
| `src/audio.js` | Web Audio synthesis: water ambience, per-room reverb, footsteps by surface, splashes, drips, the fountain, duck squeaks and a slow generative pad. |
| `src/post.js` | Bloom, ACES tone mapping, underwater wobble and tint, vignette and grain. |
| `src/config.js` | Light presets (morning, golden hour, night), zone names, duck names and default settings. |

Settings and found ducks are saved in `localStorage` under `stillwater.v1`. In development,
`window.__sw` exposes the game's objects for debugging.
