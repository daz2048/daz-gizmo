import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** A guard returns one line per violation; an empty list means the rule holds. Never include secret values. */
export type Check = (root: string) => string[] | Promise<string[]>;

const MAX_TEXT_BYTES = 2_000_000;

/** Files git tracks (staged or committed); with `untracked`, also new files that are not ignored. */
export function gitFiles(root: string, untracked = false): string[] {
  const args = [
    'ls-files',
    '-z',
    '--cached',
    ...(untracked ? ['--others', '--exclude-standard'] : []),
  ];
  const raw = execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return [...new Set(raw.split('\0').filter(Boolean))].filter((f) => existsSync(join(root, f)));
}

/** Text content of a file, or undefined for binary or very large files. */
export function readText(root: string, file: string): string | undefined {
  const path = join(root, file);
  if (statSync(path).size > MAX_TEXT_BYTES) return undefined;
  const buffer = readFileSync(path);
  return buffer.includes(0) ? undefined : buffer.toString('utf8');
}

/** Replaces comments with spaces (keeping line breaks) so code patterns do not match prose. */
export function stripComments(source: string): string {
  let out = '';
  let i = 0;
  const blank = (text: string) => text.replace(/[^\n]/g, ' ');
  while (i < source.length) {
    const c = source[i] as string;
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (
      c === '/' &&
      /(^|[(,=:[!&|?{};+\-*%<>~^]|\breturn|\btypeof)\s*$/.test(out.slice(-20))
    ) {
      // A regex literal: quotes inside it must not be read as the start of a string.
      let j = i + 1;
      let inClass = false;
      while (j < source.length && source[j] !== '\n' && (inClass || source[j] !== '/')) {
        if (source[j] === '\\') j += 1;
        else if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        j += 1;
      }
      out += source.slice(i, j + 1);
      i = j + 1;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== c) j += source[j] === '\\' ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
