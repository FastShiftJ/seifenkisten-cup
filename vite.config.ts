/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "single" packt alles in eine einzige HTML-Datei (zum Verschicken/Testen).
// Der normale Build landet in dist/ und wird so auf Cloudflare gehostet.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: {
    target: 'es2022',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 4000,
  },
  test: { environment: 'node', testTimeout: 60000 },
}));
