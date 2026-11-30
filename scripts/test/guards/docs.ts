import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gitFiles, readText, type Check } from './common.ts';

/** Removes fenced code blocks and inline code, which can hold example link syntax. */
export function stripCode(markdown: string): string {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of markdown.split('\n')) {
    const marker = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (fence === undefined && marker) fence = marker[0];
    else if (fence !== undefined && marker?.[0] === fence) fence = undefined;
    lines.push(fence !== undefined || marker ? '' : line.replace(/`[^`\n]*`/g, ''));
  }
  return lines.join('\n');
}

export function linkTargets(markdown: string): { line: number; target: string }[] {
  const found: { line: number; target: string }[] = [];
  stripCode(markdown)
    .split('\n')
    .forEach((text, index) => {
      for (const m of text.matchAll(/\]\((<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        found.push({ line: index + 1, target: (m[1] as string).replace(/^<|>$/g, '') });
      }
      const ref = /^\s*\[[^\]]+\]:\s+(\S+)/.exec(text)?.[1];
      if (ref) found.push({ line: index + 1, target: ref });
    });
  return found;
}

const EXTERNAL = /^([a-z][a-z0-9+.-]*:|#|\/\/)/i;

export const docsLinks: Check = (root) =>
  gitFiles(root, true)
    .filter((f) => f.endsWith('.md'))
    .flatMap((file) => {
      const text = readText(root, file);
      if (text === undefined) return [];
      return linkTargets(text).flatMap(({ line, target }) => {
        if (EXTERNAL.test(target)) return [];
        const path = decodeURIComponent(target.split('#')[0]?.split('?')[0] ?? '');
        if (path === '') return [];
        const resolved = path.startsWith('/')
          ? join(root, path)
          : resolve(root, dirname(file), path);
        return existsSync(resolved) ? [] : [`${file}:${line}: broken link to ${target}`];
      });
    });
