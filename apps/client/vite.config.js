import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@port-meridian/shared': fileURLToPath(new URL('../../packages/shared/src/index.js', import.meta.url))
    }
  },
  server: { host: '0.0.0.0', port: 5173, strictPort: true },
  preview: { host: '0.0.0.0', port: 4173 },
  build: { target: 'es2022', sourcemap: true }
});
