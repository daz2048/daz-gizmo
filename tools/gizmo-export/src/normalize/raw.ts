import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { RawResponse, RunManifest } from '../capture.ts';
import { CliError } from '../errors.ts';
import { CSV_KIND, type CsvBody } from './mappers/simple-csv.ts';

export interface RawRun {
  runId: string;
  startedAt: number;
  responses: RawResponse[];
  /** Files that could not be read; reported, never fatal. */
  skipped: string[];
}

export function runIdToMs(runId: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(runId);
  if (!m) return 0;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

const isRawResponse = (value: unknown): value is RawResponse => {
  const v = value as Partial<RawResponse> | null;
  return (
    !!v &&
    typeof v.seq === 'number' &&
    typeof v.url === 'string' &&
    typeof v.pattern === 'string' &&
    'body' in v
  );
};

export async function loadRawRun(runDir: string, runId: string): Promise<RawRun> {
  const dir = join(runDir, 'responses');
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json')).sort();
  } catch {
    throw new CliError(`No responses found in ${dir}. Run "extract" first.`);
  }
  const responses: RawResponse[] = [];
  const skipped: string[] = [];
  for (const name of names) {
    try {
      const parsed: unknown = JSON.parse(await readFile(join(dir, name), 'utf8'));
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isRawResponse);
        responses.push(...valid);
        if (valid.length !== parsed.length) skipped.push(name);
      } else if (isRawResponse(parsed)) responses.push(parsed);
      else skipped.push(name);
    } catch {
      skipped.push(name);
    }
  }
  responses.sort((a, b) => a.seq - b.seq);

  let startedAt = runIdToMs(runId);
  try {
    const manifest = JSON.parse(
      await readFile(join(runDir, 'manifest.json'), 'utf8'),
    ) as RunManifest;
    if (typeof manifest.startedAt === 'number') startedAt = manifest.startedAt;
  } catch {
    // the run id already encodes the start time
  }
  return { runId, startedAt, responses, skipped };
}

/** Wraps parsed CSV rows as a synthetic raw response so the mapper pipeline stays uniform. */
export function csvAsResponses(
  rows: CsvBody['rows'],
  defaultDeck: string,
  scrapedAt: number,
): RawResponse[] {
  const body: CsvBody = { kind: CSV_KIND, defaultDeck, rows };
  return [
    {
      seq: 1,
      url: 'file:csv',
      pattern: 'csv',
      method: 'GET',
      status: 200,
      capturedAt: scrapedAt,
      body,
    },
  ];
}
