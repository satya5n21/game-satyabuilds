import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5193, strictPort: true },
  preview: { host: '127.0.0.1', port: 5194, strictPort: true },
  build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 650 },
})
