import { mkdir, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

const packageTmp = fileURLToPath(new URL('../.tmp/', import.meta.url));
const root = join(packageTmp, randomUUID());

export const fixturePath = (...parts: string[]): string =>
  fileURLToPath(new URL(`../fixtures/${parts.join('/')}`, import.meta.url));

const created: string[] = [];

/** Scratch dir inside the package (gitignored); removed after the test file finishes. */
export async function tmpDir(): Promise<string> {
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, 't-'));
  created.push(dir);
  return dir;
}

afterAll(async () => {
  await Promise.all(created.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  await rmdir(root).catch(() => undefined);
  // Other test files use separate roots; this only succeeds when the shared parent is empty.
  await rmdir(packageTmp).catch(() => undefined);
});
