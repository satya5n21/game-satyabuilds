# Predict your 2027

Throw yourself with a slingshot into one of seven futures. The first landing is your official fate. Every fate gets the
same enormous party, including the coffin, which cheats.

- Play locally from the repository root: `npm run dev:predict-2027`, then open http://127.0.0.1:5196/
- There is no build step: `site/` ships as it is.

| File | What it does |
| --- | --- |
| `site/src/physics.js` | Screen layout, the throw, balancing on dividers, how hard the coffin cheats |
| `site/src/words.js` | The seven fates, all headlines, appeal and miss messages |
| `site/src/main.js` | Game flow, input, drawing, sharing and friend links |
| `site/src/paper.js` | The newspaper front page, also used as the share image |
| `site/src/effects.js`, `audio.js` | Fireworks and confetti; synthesised music and effects |
| `tools/cut-sprites.py` | Cuts `reference/` into `site/art/` (needs Pillow and NumPy) |

The official fate is kept in this browser only. Friend links carry both names after the `#`, so they never reach the server.

Tests: `node tests/throws.mjs` checks the odds on seven screen shapes. With the dev server running,
`node tests/playtest.mjs desktop` plays the game (also `extras`, `small`, `phone`, `sideways`). `?test` in the address adds its hooks.
