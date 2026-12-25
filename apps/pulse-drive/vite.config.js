import { defineConfig } from 'vite';

// `base: './'` keeps asset URLs relative so the build works under /pulse-drive/.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5189,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
});
