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
    // database. Fail loudly instead of falling back to another port.
    port: 5173,
    strictPort: true,
  },
  preview: { port: 4173, strictPort: true },
  // A local app served from localhost: one 1 MB bundle loads instantly, so splitting buys little.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
