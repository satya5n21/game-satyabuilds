# Northbound

A quiet drive north through alpine snow. The same prompt was given to two AI models and both results
ship here side by side:

| Build | File | How it is made |
| --- | --- | --- |
| **Astra 6.3** (ChatGPT), the default | `public/astra.html` | One self-contained page with its own three.js inlined. Copied as is. |
| **Opus 5.5** | `opus.html` | One page importing three.js 0.160 and its post-processing add-ons. Vite bundles them. |

`index.html` is a thin shell. It loads Astra in a full-window iframe. The round icon at the bottom
left swaps to Opus (and back); Opus is only fetched once it is asked for, and the build being left is
removed so only one engine runs at a time. Each build keeps its own controls, HUD and audio.
`/northbound/#opus` opens straight into the Opus build.

```sh
npm run dev:northbound     # from the repository root, http://127.0.0.1:5184
npm run build:northbound
```

## Notes

- `three` is pinned to exactly `0.160.0` here (the version the Opus build was written against), so it
  nests in `apps/northbound/node_modules` while the other games use the hoisted newer one.
- The Opus page is the original with two edits: the CDN import map is gone (the import is bundled) and its
  load-failure message no longer mentions a CDN. Astra is byte for byte the original.
- Both builds read keys, so the shell focuses the new frame after each swap. Fullscreen works inside
  the frame (`allow="fullscreen"`).
