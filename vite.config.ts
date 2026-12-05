import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json';

function syncPdfJsAssets(): Plugin {
  return {
    name: 'sync-pdfjs-assets',
    configResolved() {
      const assets = ['cmaps', 'standard_fonts'] as const;
      for (const dir of assets) {
        const src = resolve(__dirname, 'node_modules/pdfjs-dist', dir);
        const dest = resolve(__dirname, 'public/pdfjs', dir);
        if (existsSync(src) && !existsSync(dest)) {
          mkdirSync(dest, { recursive: true });
          cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [syncPdfJsAssets(), crx({ manifest })],
  build: {
    rollupOptions: {
      input: {
        pdfViewer: 'pdf-viewer.html',
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    cors: {
      origin: [/chrome-extension:\/\//, /^https?:\/\/localhost:\d+$/],
    },
    hmr: {
      host: 'localhost',
      port: 5173,
    },
  },
});
