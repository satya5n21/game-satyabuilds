import { defineConfig } from 'vite';

// `base: './'` keeps asset URLs relative so the build works under /docking-bay-7/.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5186,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    // Matches the other Vite apps that use modern syntax.
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
