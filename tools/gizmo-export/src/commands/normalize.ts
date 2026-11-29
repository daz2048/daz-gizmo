import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import type { GizmoConfig } from '../config.ts';
import { loadMediaIndex } from '../media/download.ts';
import { readCsvCards } from '../normalize/csv.ts';
import {
  BundleValidationError,
  NoMapperError,
  normalizeResponses,
  type NormalizeReport,
} from '../normalize/pipeline.ts';
import { csvAsResponses, loadRawRun } from '../normalize/raw.ts';
import { dateStamp, ensureDir, resolveRunId } from '../paths.ts';
import { CliError, type CommandEnv } from './shared.ts';

export interface NormalizeCommandOptions {
  run?: string;
  csv?: string;
  deckColumn: string;
  mapper?: string;
  out?: string;
  /** ISO timestamp; defaults to the run start (raw) or the file's mtime (CSV). */
  scrapedAt?: string;
}

export const reportPathFor = (bundleFile: string): string =>
  `${bundleFile.replace(/\.json$/, '')}.report.json`;

function parseScrapedAt(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new CliError(`--scraped-at "${value}" is not a valid ISO date`);
  return ms;
}

export async function runNormalize(
  env: CommandEnv,
  config: GizmoConfig,
  options: NormalizeCommandOptions,
): Promise<void> {
  if (options.run && options.csv) throw new CliError('Use either --run or --csv, not both.');
  const override = parseScrapedAt(options.scrapedAt);

  let responses;
  let scrapedAt: number;
  let source: string;
  if (options.csv) {
    const file = resolve(options.csv);
    const rows = readCsvCards(await readFile(file, 'utf8'), options.deckColumn);
    scrapedAt = override ?? Math.floor((await stat(file)).mtimeMs);
    source = `csv:${basename(file)}`;
    responses = csvAsResponses(rows, basename(file, extname(file)), scrapedAt);
  } else {
    const runId = await resolveRunId(env.paths, options.run ?? 'latest');
    const run = await loadRawRun(join(env.paths.rawDir, runId), runId);
    if (run.skipped.length > 0) {
      console.log(
        `Skipped ${run.skipped.length} unreadable raw file(s): ${run.skipped.slice(0, 5).join(', ')}`,
      );
    }
    responses = run.responses;
    scrapedAt = override ?? run.startedAt;
    source = `raw:${runId}`;
  }
  env.debug.log(`source ${source}: ${responses.length} response(s), scrapedAt ${scrapedAt}`);

  let result;
  try {
    result = normalizeResponses({
      source,
      responses,
      scrapedAt,
      mediaIndex: await loadMediaIndex(env.paths.mediaIndexFile),
      config,
      ...(options.mapper ? { mapperName: options.mapper } : {}),
    });
  } catch (error) {
    if (error instanceof NoMapperError || error instanceof BundleValidationError) {
      throw new CliError(error.message);
    }
    throw error;
  }

  const { bundle, report } = result;
  const bundleFile = resolve(
    options.out ?? join(env.paths.bundlesDir, `gizmo-export-${dateStamp(scrapedAt)}.json`),
  );
  await ensureDir(dirname(bundleFile));
  await writeFile(reportPathFor(bundleFile), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  printSummary(report);

  if (report.integrity.errors.length > 0) {
    report.integrity.errors.slice(0, 20).forEach((e) => console.error(`ERROR: ${e}`));
    throw new CliError(
      `Bundle has integrity errors; not written. See ${reportPathFor(bundleFile)}`,
    );
  }
  await writeFile(bundleFile, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');
  console.log(`\nWrote ${bundleFile}`);
  console.log(`Wrote ${reportPathFor(bundleFile)}`);
  console.log(
    'Next: npm run export:verify -- --bundle latest [--expected counts.json --min-cards 2000]',
  );
}

function printSummary(report: NormalizeReport): void {
  const c = report.counts;
  console.log(`Mapper: ${report.mapper}  Source: ${report.source}`);
  console.log(`Folders ${c.folders}, decks ${c.decks}, cards ${c.cards}, media ${c.media}`);
  console.log(
    `Unmapped items: ${report.unmapped.length}; missing media: ${report.missingMedia.length}`,
  );
  for (const warning of report.integrity.warnings.slice(0, 10)) console.log(`warning: ${warning}`);
}
