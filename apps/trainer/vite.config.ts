import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@perception/scenario-schema': fileURLToPath(new URL('../../packages/scenario-schema/src', import.meta.url)),
      '@perception/training-engine': fileURLToPath(new URL('../../packages/training-engine/src', import.meta.url)),
      '@perception/metrics': fileURLToPath(new URL('../../packages/metrics/src', import.meta.url)),
      '@perception/adaptive-difficulty': fileURLToPath(new URL('../../packages/adaptive-difficulty/src', import.meta.url)),
      '@perception/head-tracking': fileURLToPath(new URL('../../packages/head-tracking/src', import.meta.url))
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5173
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    outDir: '../../dist/client',
    emptyOutDir: true
  }
});
