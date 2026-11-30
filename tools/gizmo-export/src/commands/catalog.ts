import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { checkBundleIntegrity, parseBundle, type ExportBundle } from '@julia-studyfox/core';
import {
  applySnapshotStructure,
  embedMedia,
  rootTitle,
  splitBundleByRoot,
  type CatalogManifest,
} from '../catalog/build.ts';
import { CliError, type CommandEnv } from './shared.ts';

export interface CatalogBuildOptions {
  bundle: string;
  snapshot: string;
  rootIds: string[];
  out?: string;
  webSource?: string;
}

async function resolveBundle(env: CommandEnv, value: string): Promise<string> {
  if (value !== 'latest') return resolve(value);
  const bundles = (await readdir(env.paths.bundlesDir).catch(() => []))
    .filter((name) => name.startsWith('gizmo-export-') && name.endsWith('.json'))
    .filter((name) => !name.endsWith('.report.json'))
    .sort();
  const latest = bundles[bundles.length - 1];
  if (!latest) throw new CliError(`No gizmo-export-*.json bundles in ${env.paths.bundlesDir}`);
  return join(env.paths.bundlesDir, latest);
}

export function serializeCatalogBundle(bundle: ExportBundle): string {
  const lines = Object.entries(bundle).flatMap(([key, value]) => {
    if (value === undefined) return [];
    return [
      Array.isArray(value)
        ? value.length === 0
          ? `${JSON.stringify(key)}:[]`
          : `${JSON.stringify(key)}:[\n${value.map((item) => JSON.stringify(item)).join(',\n')}\n]`
        : `${JSON.stringify(key)}:${JSON.stringify(value)}`,
    ];
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

function validateBundle(input: unknown): ExportBundle {
  const parsed = parseBundle(input);
  if (!parsed.ok)
    throw new CliError(`Catalog input bundle is invalid: ${parsed.errors.join('; ')}`);
  const integrity = checkBundleIntegrity(parsed.value);
  if (integrity.errors.length > 0) {
    throw new CliError(`Catalog input bundle is invalid: ${integrity.errors.join('; ')}`);
  }
  return parsed.value;
}

function importPath(fromFile: string, targetFile: string): string {
  const value = relative(dirname(fromFile), targetFile).replaceAll('\\', '/');
  return value.startsWith('.') ? value : `./${value}`;
}

function quoteTs(value: string): string {
  return `'${value
    .replaceAll('\\', '\\\\')
    .replaceAll("'", "\\'")
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')}'`;
}

function generatedSource(manifest: CatalogManifest, importsDir: string, file: string): string {
  const entries = manifest.decks.map((entry) => {
    const target = join(importsDir, entry.bundle);
    return [
      '  {',
      `    gizmoId: ${quoteTs(entry.gizmoId)},`,
      `    title: ${quoteTs(entry.title)},`,
      `    cardCount: ${entry.cardCount},`,
      `    snapshotId: ${quoteTs(entry.snapshotId)},`,
      `    scrapedAt: ${entry.scrapedAt},`,
      `    mediaCount: ${entry.mediaCount},`,
      '    load: async () =>',
      '      (',
      `        await import(${quoteTs(importPath(file, target))})`,
      '      ).default,',
      '  },',
    ].join('\n');
  });
  return [
    `// Generated from imports_gizmo_ai/catalog.json; do not edit by hand.`,
    `import type { PublicDeckEntry } from './catalog.ts';`,
    '',
    `export const GENERATED_PUBLIC_DECKS: PublicDeckEntry[] = [`,
    ...entries,
    '];',
    '',
  ].join('\n');
}

export async function runCatalogBuild(
  env: CommandEnv,
  options: CatalogBuildOptions,
): Promise<void> {
  if (options.rootIds.length === 0) {
    throw new CliError('Catalog build needs at least one --root Gizmo deck id.');
  }
  const importsDir = resolve(env.paths.importsDir);
  const outputDir = resolve(options.out ?? join(importsDir, 'app-bundles', options.snapshot));
  const webSource = resolve(
    options.webSource ??
      join(
        env.paths.repoRoot,
        'apps',
        'web',
        'src',
        'features',
        'publicDecks',
        'catalog.generated.ts',
      ),
  );
  await mkdir(outputDir, { recursive: true });
  const bundleFile = await resolveBundle(env, options.bundle);
  const bundle = await applySnapshotStructure(
    validateBundle(JSON.parse(await readFile(bundleFile, 'utf8'))),
    importsDir,
    options.snapshot,
    options.rootIds,
  );
  const allFile = join(outputDir, 'all-decks.bundle.json');
  await writeFile(allFile, serializeCatalogBundle(bundle));

  const decks = [];
  for (const rootId of options.rootIds) {
    const split = splitBundleByRoot(bundle, rootId);
    const embedded = await embedMedia(split.bundle, join(importsDir, 'media'));
    const selectedFile = join(outputDir, `${rootId}.bundle.json`);
    await writeFile(selectedFile, serializeCatalogBundle(embedded));
    const errors = checkBundleIntegrity(embedded).errors;
    if (errors.length > 0) throw new CliError(`Generated bundle ${rootId}: ${errors.join('; ')}`);
    decks.push({
      gizmoId: rootId,
      title: rootTitle(bundle, rootId),
      cardCount: embedded.cards.length,
      snapshotId: options.snapshot,
      scrapedAt: embedded.exportedAt,
      mediaCount: embedded.media.length,
      bundle: relative(importsDir, selectedFile).replaceAll('\\', '/'),
    });
  }

  const manifest: CatalogManifest = {
    schema: 'daz-gizmo/public-deck-catalog',
    version: 1,
    snapshotId: options.snapshot,
    generatedAt: bundle.exportedAt,
    decks,
  };
  await mkdir(importsDir, { recursive: true });
  await writeFile(join(importsDir, 'catalog.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await mkdir(dirname(webSource), { recursive: true });
  await writeFile(webSource, generatedSource(manifest, importsDir, webSource));
  console.log(`Wrote ${decks.length} public deck bundles to ${outputDir}`);
  console.log(`Wrote ${join(importsDir, 'catalog.json')}`);
  console.log(`Wrote ${webSource}`);
}
