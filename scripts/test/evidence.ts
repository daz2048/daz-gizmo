import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './root.ts';

export interface SmokeEvidence {
  status: 'success' | 'failed';
  profile: 'full';
  partial: boolean;
  fingerprint: string;
  stages: number;
  createdAt: string;
}

export const EVIDENCE_PATH = join(ROOT, '.smoke', 'result.json');

/** Hashes every tracked or unignored-untracked path without writing a content snapshot. */
export function worktreeFingerprint(): string {
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
    .split('\0')
    .filter(Boolean)
    .sort();
  const hash = createHash('sha256');
  for (const file of files) {
    const path = join(ROOT, file);
    hash.update(file);
    hash.update('\0');
    try {
      const stat = lstatSync(path);
      hash.update(String(stat.mode));
      hash.update('\0');
      hash.update(stat.isSymbolicLink() ? readlinkSync(path) : readFileSync(path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      hash.update('missing');
    }
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function writeEvidence(evidence: SmokeEvidence): void {
  writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
}
