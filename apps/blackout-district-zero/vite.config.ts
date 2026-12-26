import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type Plugin, defineConfig } from 'vite';

/** Rebuilds the baked light when the level changed since the last bake. */
const bake = (): Plugin => ({
  name: 'bake-light',
  buildStart() {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('./tools/bake.ts', import.meta.url)), '--if-stale'], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('Baking the level light failed');
  },
});

// `base: './'` keeps asset URLs relative so the build works under /blackout-district-zero/.
export default defineConfig({
  base: './',
  plugins: [bake()],
  server: {
    host: '127.0.0.1',
    port: 5190,
    strictPort: true,
    // Raw downloads are large and rewritten by tools; watching them can stop the server.
    watch: { ignored: ['**/assets-raw/**'] },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
