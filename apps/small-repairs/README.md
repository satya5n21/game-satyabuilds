# Small Repairs

A one-on-one boss fight: Pim, a small repair robot, against Vorrok the Unlit. All art, sound and music are made in code.
See [BRIEF.md](BRIEF.md) for the design.

- `npm run dev`: port 5193
- `npm test`: fight rules
- `node tests/balance.mjs`: how often a stand-in player wins at each skill level
- `node tests/playtest.mjs stage1` (also `stage2`, `stage3`, `lose`, `win`) and `node tests/touch.mjs 390 844`:
  real-browser checks, with the dev server running
- `node tests/shots.mjs`: the fixed cameras, to compare with the photos in `refs/`

Credits are in [CREDITS.md](CREDITS.md).
