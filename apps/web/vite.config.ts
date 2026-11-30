import { copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * GitHub Pages serves a 404 page for any address it has no file for. Copying index.html to 404.html lets the app
 * handle a deep link such as /julia-studyfox/decks/abc itself instead of showing GitHub's error.
 */
const spaFallback = (): Plugin => {
  let outDir = '';
  return {
    name: 'spa-fallback-404',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      copyFileSync(join(outDir, 'index.html'), join(outDir, '404.html'));
    },
  };
};

// "/" for local use; the Pages build sets VITE_BASE=/julia-studyfox/ (see docs/09-github-pages.md).
const base = process.env['VITE_BASE'] ?? '/';

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), spaFallback()],
  server: {
    // IndexedDB is scoped to the origin, so a different port would silently open an empty
    // database. Fail loudly instead of falling back silently; ./start-gizmo.sh picks another port
    // explicitly (--port), with a warning, only when 5173 belongs to another program.
    port: 5173,
    strictPort: true,
  },
  preview: { port: 4173, strictPort: true },
  // Core app code stays near 1 MB. Public deck JSON is split by root and can produce a large,
  // intentionally lazy chunk; warn only if a generated root grows beyond roughly 8 MB.
  build: {
    chunkSizeWarningLimit: 8200,
    // The CSP allows images from 'self' and blob: only, so mascot files must stay files, never data: URLs.
    assetsInlineLimit: (file) => (file.includes('/mascots/') ? false : undefined),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
