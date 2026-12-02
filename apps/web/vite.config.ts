import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';
import { PUBLIC_REPOSITORY_URL, siteUrl } from './src/features/seo/site.ts';

const escapeAttribute = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const escapeText = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function setSeoAttribute(html: string, name: string, attribute: string, value: string): string {
  const pattern = new RegExp(`(<[^>]*data-seo="${name}"[^>]*\\s${attribute}=")[^"]*(")`);
  return html.replace(pattern, `$1${escapeAttribute(value)}$2`);
}

function aboutFallback(html: string, base: string) {
  const copy = JSON.parse(
    readFileSync(resolve(import.meta.dirname, 'src/i18n/locales/en/about.json'), 'utf8'),
  ) as {
    eyebrow: string;
    title: string;
    intro: string;
    privacy: { title: string; body: string };
    study: { title: string; body: string };
    portable: { title: string; body: string };
    ai: { title: string; body: string };
    openApp: string;
    viewSource: string;
  };
  const section = (title: string, body: string) =>
    `<section class="rounded-2xl border border-slate-200 bg-white p-5"><h2 class="text-lg font-bold">${escapeText(title)}</h2><p class="mt-2 leading-7 text-slate-600">${escapeText(body)}</p></section>`;
  const fallback = `<main data-seo-fallback class="mx-auto min-h-dvh max-w-3xl px-6 py-12 text-slate-900">
    <header class="mb-8 border-b border-slate-200 pb-8">
      <p class="mb-2 text-sm font-bold tracking-wide text-indigo-700 uppercase">${escapeText(copy.eyebrow)}</p>
      <h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">${escapeText(copy.title)}</h1>
      <p class="mt-4 text-lg leading-8 text-slate-600">${escapeText(copy.intro)}</p>
    </header>
    <div class="grid gap-5 sm:grid-cols-2">
      ${section(copy.privacy.title, copy.privacy.body)}
      ${section(copy.study.title, copy.study.body)}
      ${section(copy.portable.title, copy.portable.body)}
      ${section(copy.ai.title, copy.ai.body)}
    </div>
    <nav class="mt-8 flex flex-wrap gap-3 text-sm font-bold">
      <a class="rounded-full bg-slate-900 px-5 py-3 text-white" href="${escapeAttribute(base)}">${escapeText(copy.openApp)}</a>
      <a class="rounded-full border border-slate-300 px-5 py-3" href="${escapeAttribute(PUBLIC_REPOSITORY_URL)}">${escapeText(copy.viewSource)}</a>
    </nav>
  </main>`;
  return html.replace(/<main\b[^>]*data-seo-fallback[\s\S]*?<\/main>/, fallback);
}

/**
 * GitHub Pages serves a 404 page for any address it has no file for. Copying index.html to 404.html lets the app
 * handle a deep link such as /studyfox/decks/abc itself instead of showing GitHub's error.
 */
const spaFallback = (): Plugin => {
  let outDir = '';
  return {
    name: 'public-pages-and-spa-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const indexHtml = readFileSync(join(outDir, 'index.html'), 'utf8');
      const aboutUrl = siteUrl(base, 'about/');
      const imageUrl = siteUrl(base, 'icons/icon-512.png');
      const repositoryUrl = PUBLIC_REPOSITORY_URL;
      const about = JSON.parse(
        readFileSync(resolve(import.meta.dirname, 'src/i18n/locales/en/about.json'), 'utf8'),
      ) as {
        meta: { title: string; description: string };
      };
      let aboutHtml = aboutFallback(indexHtml, base);
      aboutHtml = aboutHtml.replace(
        /(<title\b[^>]*data-seo="title"[^>]*>)[\s\S]*?(<\/title>)/,
        `$1${escapeText(about.meta.title)}$2`,
      );
      for (const [name, attribute, value] of [
        ['description', 'content', about.meta.description],
        ['og-title', 'content', about.meta.title],
        ['og-description', 'content', about.meta.description],
        ['og-url', 'content', aboutUrl],
        ['og-image', 'content', imageUrl],
        ['twitter-title', 'content', about.meta.title],
        ['twitter-description', 'content', about.meta.description],
        ['twitter-image', 'content', imageUrl],
        ['canonical', 'href', aboutUrl],
        ['robots', 'content', 'index,follow'],
      ] as const) {
        aboutHtml = setSeoAttribute(aboutHtml, name, attribute, value);
      }
      const structuredData = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Julia Studyfox',
        alternateName: 'Studyfox',
        url: aboutUrl,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires a modern web browser',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
        sameAs: repositoryUrl,
        description: about.meta.description,
      };
      aboutHtml = aboutHtml.replace(
        /(<script\b[^>]*data-seo="structured-data"[^>]*>)[\s\S]*?(<\/script>)/,
        `$1\n${JSON.stringify(structuredData, null, 2)}\n$2`,
      );
      const aboutDir = join(outDir, 'about');
      mkdirSync(aboutDir, { recursive: true });
      writeFileSync(join(aboutDir, 'index.html'), aboutHtml);

      const noIndexHtml = setSeoAttribute(indexHtml, 'robots', 'content', 'noindex,follow')
        .replace(/<link\b[^>]*data-seo="canonical"[^>]*>\s*/g, '')
        .replace(/<script\b[^>]*data-seo="structured-data"[^>]*>[\s\S]*?<\/script>\s*/g, '');
      writeFileSync(join(outDir, '404.html'), noIndexHtml);

      const sitemap = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        `  <url><loc>${escapeAttribute(siteUrl(base))}</loc></url>`,
        `  <url><loc>${escapeAttribute(aboutUrl)}</loc></url>`,
        '</urlset>',
        '',
      ].join('\n');
      writeFileSync(join(outDir, 'sitemap.xml'), sitemap);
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
