import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (name) => fileURLToPath(new URL(name, import.meta.url));

// `base: './'` keeps asset URLs relative so the build works under /northbound/.
// Two pages besides the shell: public/astra.html is copied verbatim (it inlines its own three.js),
// opus.html is a Vite entry so its three.js import is bundled instead of fetched from a CDN.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5184,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    // The Opus page uses top-level await, which needs es2022.
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        index: page('index.html'),
        opus: page('opus.html'),
      },
    },
  },
});
