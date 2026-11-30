import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * GitHub Pages serves a 404 page for any address it has no file for. Copying index.html to 404.html lets the app
 * handle a deep link such as /daz-gizmo/decks/abc itself instead of showing GitHub's error.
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

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/**
 * Emits `sw.js` (from sw/sw.js) so the built app opens offline. The precache list is the app shell: every emitted file
 * except the lazily loaded JSON data (the public deck catalogue, cached when first used) and the legacy KaTeX font formats, plus the files in public/. The cache name carries a hash of
 * that list, so a new build installs a new worker and the old caches are dropped when it takes over.
 */
const offlineWorker = (): Plugin => {
  let publicDir = '';
  return {
    name: 'offline-service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const emitted = Object.values(bundle);
        const publicFiles = publicDir
          ? listFiles(publicDir).map((f) => relative(publicDir, f))
          : [];
        const precache = [
          ...emitted
            .filter((file) => !(file.type === 'chunk' && file.facadeModuleId?.endsWith('.json')))
            .map((file) => file.fileName)
            .filter((name) => !/KaTeX_.*\.(woff|ttf)$/.test(name)),
          ...publicFiles,
        ].sort();
        const assets = [...emitted.map((file) => file.fileName), ...publicFiles].sort();
        const source = readFileSync(resolve(import.meta.dirname, 'sw/sw.js'), 'utf8');
        const index = emitted.find((file) => file.fileName === 'index.html');
        const indexSource = index?.type === 'asset' ? String(index.source) : '';
        const version = createHash('sha256')
          .update(JSON.stringify(precache))
          .update(source)
          .update(indexSource)
          .digest('hex')
          .slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `self.__BUILD__ = ${JSON.stringify({ version, precache, assets })};\n${source}`,
        });
      },
    },
  };
};

// "/" for local use; the Pages build sets VITE_BASE=/daz-gizmo/ (see docs/09-github-pages.md).
const base = process.env['VITE_BASE'] ?? '/';

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), offlineWorker(), spaFallback()],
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
