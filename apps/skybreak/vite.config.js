import { defineConfig } from 'vite';

// `base: './'` keeps asset URLs relative so the build works under /skybreak/.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5185,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    // Matches the other Vite apps that use modern syntax.
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
