import { defineConfig } from 'vite';

// `base: './'` keeps asset URLs relative so the build works under /blackout-district-zero/.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
