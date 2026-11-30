import changelog from '../../../../../CHANGELOG.md?raw';

export interface Release {
  version: string;
  title: string;
  /** yyyy-mm-dd */
  date: string | null;
  pr: number | null;
  /** Markdown of the notes, without the heading and the date line. */
  notes: string;
}

const HEADING = /^## (\d+\.\d+\.\d+) — (.+)$/;
const META = /^_(\d{4}-\d{2}-\d{2})(?: · PR #(\d+))?_$/;

/** Splits CHANGELOG.md into releases, newest first, as written. */
export function parseReleaseNotes(md: string): Release[] {
  const releases: Release[] = [];
  let current: (Release & { lines: string[] }) | null = null;
  for (const line of md.split('\n')) {
    const heading = HEADING.exec(line);
    if (heading) {
      if (current) releases.push(finish(current));
      current = {
        version: heading[1] ?? '',
        title: heading[2] ?? '',
        date: null,
        pr: null,
        notes: '',
        lines: [],
      };
      continue;
    }
    if (!current) continue;
    const meta = current.date === null ? META.exec(line.trim()) : null;
    if (meta) {
      current.date = meta[1] ?? null;
      current.pr = meta[2] ? Number(meta[2]) : null;
      continue;
    }
    current.lines.push(line);
  }
  if (current) releases.push(finish(current));
  return releases;
}

function finish(r: Release & { lines: string[] }): Release {
  const { lines, ...rest } = r;
  // The renderer turns every newline into a line break, so lines wrapped inside a bullet are joined again.
  return {
    ...rest,
    notes: lines
      .join('\n')
      .trim()
      .replace(/\n[ \t]+(?=\S)/g, ' '),
  };
}

export const releases: Release[] = parseReleaseNotes(changelog);
