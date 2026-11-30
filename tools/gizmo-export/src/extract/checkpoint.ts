import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface DeckNote {
  responses: number;
  rounds: number;
  settled: boolean;
}

/** Progress of an auto run, so `--resume <run-id>` can skip finished decks. */
export interface Checkpoint {
  runId: string;
  startedAt: number;
  decks: string[];
  completed: string[];
  materialLinks: string[];
  completedMaterials: string[];
  notes: Record<string, DeckNote>;
  failed: { url: string; error: string }[];
}

export const checkpointFile = (runDir: string): string => join(runDir, 'checkpoint.json');

export function newCheckpoint(runId: string, decks: string[], startedAt: number): Checkpoint {
  return {
    runId,
    startedAt,
    decks,
    completed: [],
    materialLinks: [],
    completedMaterials: [],
    notes: {},
    failed: [],
  };
}

export async function loadCheckpoint(runDir: string): Promise<Checkpoint | undefined> {
  try {
    const parsed = JSON.parse(await readFile(checkpointFile(runDir), 'utf8')) as Checkpoint;
    return {
      ...parsed,
      materialLinks: parsed.materialLinks ?? [],
      completedMaterials: parsed.completedMaterials ?? [],
    };
  } catch {
    return undefined;
  }
}

export async function saveCheckpoint(runDir: string, checkpoint: Checkpoint): Promise<void> {
  const file = checkpointFile(runDir);
  await writeFile(`${file}.tmp`, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');
  await rename(`${file}.tmp`, file);
}

/** Decks not yet completed, at most `limit` of them. */
export function pendingDecks(checkpoint: Checkpoint, limit?: number): string[] {
  const done = new Set(checkpoint.completed);
  const pending = checkpoint.decks.filter((url) => !done.has(url));
  return limit === undefined ? pending : pending.slice(0, limit);
}

/** Adds newly discovered deck links while preserving queue order. Returns the number added. */
export function addDiscoveredDecks(checkpoint: Checkpoint, urls: readonly string[]): number {
  const known = new Set(checkpoint.decks);
  let added = 0;
  for (const url of urls) {
    if (known.has(url)) continue;
    known.add(url);
    checkpoint.decks.push(url);
    added++;
  }
  return added;
}

export function addDiscoveredMaterials(checkpoint: Checkpoint, urls: readonly string[]): number {
  const known = new Set(checkpoint.materialLinks);
  let added = 0;
  for (const url of urls) {
    if (known.has(url)) continue;
    known.add(url);
    checkpoint.materialLinks.push(url);
    added++;
  }
  return added;
}

export function pendingMaterials(checkpoint: Checkpoint): string[] {
  const done = new Set(checkpoint.completedMaterials);
  return checkpoint.materialLinks.filter((url) => !done.has(url));
}
