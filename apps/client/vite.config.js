import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const shared = fileURLToPath(new URL('../../packages/shared/src/', import.meta.url));
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@port-meridian\/shared$/, replacement: shared + 'index.js' },
      { find: /^@port-meridian\/shared\/(.+)$/, replacement: shared + '$1.js' }
    ]
  },
  server: { host: '0.0.0.0', port: 5173, strictPort: true, fs: { allow: ['../..'] } },
  preview: { host: '0.0.0.0', port: 4173 },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 900 }
});
