import { mkdir, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

const root = fileURLToPath(new URL('../.tmp/', import.meta.url));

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
  // Other test files may still be using the root; this only succeeds when it is empty.
  await rmdir(root).catch(() => undefined);
});
