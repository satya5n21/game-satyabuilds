# Skybreak

A first-person destruction time trial. Smash through six sections of breakable props against the clock,
with bullet-time on the big hits. Written by Astra 6.3 (ChatGPT) and brought in as a game here.

Controls: `WASD` move, `Shift` sprint, `Space` jump, mouse shoots, `Esc` pauses.

```sh
npm run dev:skybreak     # from the repository root, http://127.0.0.1:5185
npm run build:skybreak
```

## Notes

- `index.html` is the original single page. Its only change is how it gets its libraries: the CDN
  loader (jsDelivr, then unpkg) is replaced by static `three` and `cannon-es` imports that Vite
  bundles, so the game works offline and no longer depends on a third-party CDN being up.
- `three` is pinned to `0.170.0` and `cannon-es` to `0.20.0`, the versions the page loaded from the CDN.
  three nests in `apps/skybreak/node_modules` while the other games use the hoisted newer one.
