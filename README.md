# Satyabuilds Games

A small monorepo for independent browser games, served at game.satyabuilds.

## Layout

- `apps/<name>/`: one folder per game, each with its own `experiment.json` manifest.
  `apps/_template/` is a starter (folders starting with `_` never ship).
- `site/`: the homepage, plain static HTML, CSS and a little JavaScript with no framework.
  `site/render.mjs` renders it from the manifests; `site/src/thumbs/<id>.webp` holds card thumbnails;
  `site/public/` is copied as is (favicons, `_headers`, `404.html`).
- `scripts/`: build tooling. `build-hub.mjs` builds the homepage into `site/dist`, `build-static.mjs`
  assembles everything into `deployment/public`, `dev-hub.mjs` serves the homepage with rebuilds, and
  `capture-stills.mjs` screenshots each game for its thumbnail.
- `wrangler.jsonc`: Cloudflare Workers Static Assets config pointing at `deployment/public`.

## Games

| # | Game | Route | Dev |
| --- | --- | --- | --- |
| 1 | [Still Water](apps/still-water/): a cozy pool rooms walking sim (Three.js + Vite) | `/still-water/` | `npm run dev:still-water` (port 5180) |
| 2 | [Lantern Drift](apps/lantern-drift/): a quiet night row down a foggy river, lighting lanterns (Three.js + Vite) | `/lantern-drift/` | `npm run dev:lantern-drift` (port 5181) |
| 3 | [The Stars Remain](apps/the-stars-remain/): explore a star-lit world and discover a monolith (React + Three.js + Vite) | `/the-stars-remain/` | `npm run dev:the-stars-remain` (port 5178) |
| 4 | [Don't Look](apps/dont-look/): hide from SCP-096 in a breached Foundation site (Three.js + Vite) | `/dont-look/` | `npm run dev:dont-look` (port 5182) |
| 5 | [Space Racer](apps/space-racer/): an arcade racer on a track orbiting the Earth (Three.js + Vite) | `/space-racer/` | `npm run dev:space-racer` (port 5183) |
| 6 | [Northbound](apps/northbound/): a snowy mountain drive built twice from one prompt, Astra 6.3 and Opus 5.5 (Three.js + Vite) | `/northbound/` | `npm run dev:northbound` (port 5184) |
| 7 | [Skybreak](apps/skybreak/): a first-person destruction time trial built by Astra 6.3 (Three.js + cannon-es + Vite) | `/skybreak/` | `npm run dev:skybreak` (port 5185) |
| 8 | [Docking Bay 7](apps/docking-bay-7/): a first-person sci-fi escape shooter (Three.js + Vite) | `/docking-bay-7/` | `npm run dev:docking-bay-7` (port 5186) |
| 9 | [Afterglow](apps/afterglow/): a sunset glider flight over a sea of clouds and floating islands (Three.js + Vite) | `/afterglow/` | `npm run dev:afterglow` (port 5187) |
| 10 | [Metropolis](apps/metropolis/): a walkable living city with errands to run and paper cranes to find, one self-contained `index.html` (Three.js from a CDN) | `/metropolis/` | `npm run dev:metropolis` (port 5188) |
| 11 | [Blackout: District Zero](apps/blackout-district-zero/): a tactical extraction shooter in an evacuated district with three armed factions (Three.js + Vite) | `/blackout-district-zero/` | `npm run dev:blackout-district-zero` (port 5190) |
| 12 | [Pulse Drive](apps/pulse-drive/): a rhythm game in a glass tube round a space station, where catching the notes plays the melody (Three.js + Vite) | `/pulse-drive/` | `npm run dev:pulse-drive` (port 5191) |
| 13 | [Whisker Park](apps/whisker-park/): a cartoon playground to explore as a small orange cat, with six other cats wandering about (Three.js + Vite) | `/whisker-park/` | `npm run dev:whisker-park` (port 5192) |
| 14 | [Small Repairs](apps/small-repairs/): a boss fight on a mirror lake, a tiny kettle robot against a star-eating stone giant (Three.js + Vite) | `/small-repairs/` | `npm run dev:small-repairs` (port 5193) |
| 15 | [Ringrise Valley](apps/ringrise-valley/): an open farmland valley to walk or fly under a ringed planet, with seven drifting lights to find (Three.js, plain static files) | `/ringrise-valley/` | `npm run dev:ringrise-valley` (port 5195) |
| 16 | [Predict Your 2027](apps/predict-2027/): fling yourself at seven possible futures with a slingshot, while a coffin cheats (Canvas 2D, plain static files) | `/predict-2027/` | `npm run dev:predict-2027` (port 5196) |

See `apps/_template/README.md` for the manifest fields and how to add another.

## Run locally

```sh
npm install
npm run dev:site
```

`dev:site` serves the homepage on port 5175 and rebuilds it when the source or a manifest changes.
Add a `dev:<name>` script to `package.json` for each game.

## Build and deploy to Cloudflare Workers Static Assets

```sh
npm run build
npm run preview
npm run deploy
```

The homepage is at `/` and each game at its manifest's `route`. For Cloudflare Workers Builds, set the
project root to the repository root, the **Build command** to `npm run build`, and the **Deploy
command** to `npx wrangler deploy`. `deployment/public` is generated and not committed.

## License

MIT. See [LICENSE](LICENSE).
