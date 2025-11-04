import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { copyFileSync, mkdirSync, existsSync } from 'fs';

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
        },
        onstart(args) {
          // Copy preload script without transformation
          const preloadSrc = resolve(__dirname, 'src/main/preload.cjs');
          const preloadDest = resolve(__dirname, 'dist-electron/preload.cjs');
          const destDir = resolve(__dirname, 'dist-electron');

          if (!existsSync(destDir)) {
            mkdirSync(destDir, { recursive: true });
          }
          copyFileSync(preloadSrc, preloadDest);
          console.log('✓ Preload script copied');

          args.reload();
        }
      }
    ]),
    renderer(),
    // Custom plugin to ensure preload is copied before build
    {
      name: 'copy-preload',
      buildStart() {
        const preloadSrc = resolve(__dirname, 'src/main/preload.cjs');
        const preloadDest = resolve(__dirname, 'dist-electron/preload.cjs');
        const destDir = resolve(__dirname, 'dist-electron');

        if (!existsSync(destDir)) {
          mkdirSync(destDir, { recursive: true });
        }
        copyFileSync(preloadSrc, preloadDest);
        console.log('✓ Preload script copied (buildStart)');
      }
    }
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
