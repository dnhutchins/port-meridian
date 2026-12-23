import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig({
  resolve: {
    alias: [   // (v23.3) the same names the root package.json gives Node
      { find: /^#engine$/, replacement: root + 'packages/engine/src/index.js' },
      { find: /^#(engine|kits)\/(.+)$/, replacement: root + 'packages/$1/src/$2.js' },
      { find: /^#cartridges$/, replacement: root + 'cartridges/index.js' }
    ]
  },
  server: { host: '0.0.0.0', port: 5173, strictPort: true, fs: { allow: ['../..'] } },
  preview: { host: '0.0.0.0', port: 4173 },
  worker: { format: 'es' },   // the far worker loads its cartridge's places by itself, as the page does
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 900 }
});
