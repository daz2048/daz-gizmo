import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * GitHub Pages serves a 404 page for any address it has no file for. Copying index.html to 404.html lets the app
 * handle a deep link such as /studyfox/decks/abc itself instead of showing GitHub's error.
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

/**
 * Production CSP adds `connect-src`: the app's own origin plus the hosts of the opt-in weather feature (ADR 0008) and nothing
 * else. Added at build time because the development server needs Vite's hot reload and the local dev service to connect.
 */
const WEATHER_HOSTS = [
  'https://api.open-meteo.com',
  'https://geocoding-api.open-meteo.com',
  'https://ipwho.is',
];
const connectSrc = (): Plugin => ({
  name: 'csp-connect-src',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      "object-src 'none'",
      `object-src 'none'; connect-src 'self' ${WEATHER_HOSTS.join(' ')}`,
    ),
});

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/**
 * Emits `sw.js` (from sw/sw.js) so the built app opens offline. The precache list is the app shell: every emitted file
 * except the lazily loaded JSON data (the public deck catalogue, cached when first used), background sounds and the legacy KaTeX font formats, plus the files in public/. The cache name carries a hash of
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
            .filter((name) => !/KaTeX_.*\.(woff|ttf)$/.test(name))
            .filter((name) => !/\.(mp3|ogg|opus|m4a|wav)$/.test(name)),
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

/**
 * Version (root package.json, one minor step per merged PR, see CHANGELOG.md) and the commit it was built from. The
 * commit date, not the build time, keeps two builds of the same commit identical.
 */
const git = (...args: string[]): string => {
  try {
    return execFileSync('git', args, {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};
const appVersion = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')) as {
    version: string;
  }
).version;
const buildInfo = {
  __APP_VERSION__: JSON.stringify(appVersion),
  __APP_COMMIT__: JSON.stringify(git('rev-parse', '--short', 'HEAD')),
  __APP_COMMIT_DATE__: JSON.stringify(git('log', '-1', '--format=%cI')),
};

// "/" for local use; the Pages build sets VITE_BASE=/studyfox/ (see docs/09-github-pages.md).
const base = process.env['VITE_BASE'] ?? '/';

export default defineConfig({
  base,
  define: buildInfo,
  plugins: [react(), tailwindcss(), connectSrc(), offlineWorker(), spaFallback()],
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
    // The CSP allows images from 'self' and blob: and media from 'self' only, so these must stay files, never data: URLs.
    assetsInlineLimit: (file) =>
      file.includes('/mascots/') || file.includes('/sounds/') ? false : undefined,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
