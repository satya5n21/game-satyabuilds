# MIDNIGHT LINE

Open dist/MIDNIGHT-LINE.html in a WebGL 2 browser for offline play. Start flight, then steer the comet between the brackets under each gold beacon. Use the mouse, left and right arrows or a finger drag. Green aurora accelerates flight. Storms and satellites slow it. D starts the automatic 15-second flight, M toggles sound, R restarts.

## Local development

From the repository root, use `node node_modules/vite/bin/vite.js apps/midnight-line`. The URL is http://127.0.0.1:5190/. The game uses the existing root Three.js and Vite packages. The static build adds /midnight-line/ directly, without a homepage entry.

Build with `node node_modules/vite/bin/vite.js build apps/midnight-line` followed by `node apps/midnight-line/standalone.mjs` for an offline copy. The HTML file embeds the JavaScript, CSS and all textures. The separate site build only requests the higher resolution night map on capable desktops.

## Checks

Run `node test.mjs` here for full-route logic tests. Use playtest-plan.json with the game-studio runner against the Vite server. Run `node test-browser.mjs` here after packaging for a full-length Chrome flight, mixed results, card export and retry. It expects the shared game-studio Playwright tools on Windows. Screenshots are under .playtest.

The map camera interpolates between real locations. Lane offsets and time between cities are compressed for arcade play. The globe at the end uses the geographic coordinates. NASA imagery credits and tools are in CREDITS.md.
