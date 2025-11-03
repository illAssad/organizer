import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: resolve(__dirname, 'src/main/main.ts'),
        vite: {
          build: {
            outDir: resolve(__dirname, 'dist-electron'),
            lib: {
              entry: resolve(__dirname, 'src/main/main.ts'),
              formats: ['es'],
              fileName: () => 'main.js'
            },
            rollupOptions: {
              external: [
                'electron',
                'better-sqlite3',
                'fastify',
                'auto-launch',
                '@anthropic-ai/sdk',
                'node:sqlite'
              ]
            },
            emptyOutDir: false
          }
        }
      },
      {
        entry: resolve(__dirname, 'src/main/preload.cjs'),
        onstart(args) {
          // Just copy the preload.cjs file as-is (no compilation needed)
          args.reload();
        }
      }
    ]),
    renderer()
  ],
  root: 'src/renderer',
  base: './',
  build: {
    outDir: '../../dist',
    emptyOutDir: true
  },
  server: {
    port: 5173
  }
});
