# Ringrise valley

An open valley to walk or fly, under a ringed planet. Find seven drifting violet lights.

- Play locally from the repository root: `npm run dev:ringrise-valley`, then open http://127.0.0.1:5195/
- There is no build step: `site/` ships as it is.

| File | What it does |
| --- | --- |
| `site/src/field.js` | Noise and the base hills |
| `site/src/land.js` | Erosion, the river and lake, graded roads, bridge positions |
| `site/src/ground.glsl.js` | What the ground is made of: crops, soil, gravel, clay, shingle |
| `site/src/props.js` | Water, bridges, vines, bales, boulders, stones |
| `site/src/main.js` | Sky, trees, houses, movement, sound, main loop |

Add `?hud=0` to hide the text and buttons for screenshots, and `?test` for the hooks the playtest uses.
`tests/playtest-plan.json` is the browser playtest. It needs `?test` in the address.
