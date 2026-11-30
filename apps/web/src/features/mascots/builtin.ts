/**
 * Built-in mascots are the image files in the repo-root `mascots/` folder, found at build time (the app
 * is static, so nothing can list a folder at runtime). Add a file and an entry in `mascots/mascots.json`;
 * no code change is needed. Studyfox is drawn inline and is always first and the default.
 */
export interface BuiltinMascot {
  id: `builtin:${string}`;
  name: string;
  animated: boolean;
  /** Absent for Studyfox, which is an inline SVG component. */
  url?: string;
}

export const DEFAULT_MASCOT_ID = 'builtin:studyfox';

export interface MascotMetadata {
  name: string;
  animated: boolean;
  credit: string;
  licence: string;
}

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function isMascotMetadata(value: unknown): value is MascotMetadata {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    nonEmpty(m['name']) &&
    m['name'].length <= 60 &&
    typeof m['animated'] === 'boolean' &&
    nonEmpty(m['credit']) &&
    nonEmpty(m['licence'])
  );
}

/** The `mascots` map of `mascots/mascots.json`, keeping only well-formed entries. */
export function readMetadata(json: unknown): Record<string, MascotMetadata> {
  const map = (json as { mascots?: unknown } | null)?.mascots;
  if (typeof map !== 'object' || map === null) return {};
  return Object.fromEntries(Object.entries(map).filter(([, v]) => isMascotMetadata(v)));
}

const files = import.meta.glob('../../../../../mascots/*.{svg,png,webp,gif,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const metadataFiles = import.meta.glob('../../../../../mascots/mascots.json', {
  eager: true,
  import: 'default',
});

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const slugOf = (name: string) => name.replace(/\.[^.]+$/, '');

function loadBuiltins(): BuiltinMascot[] {
  const metadata = readMetadata(Object.values(metadataFiles)[0]);
  const found = Object.entries(files)
    .map(([path, url]) => {
      const name = fileName(path);
      const entry = metadata[name];
      return {
        id: `builtin:${slugOf(name)}` as const,
        name: entry?.name ?? slugOf(name).replace(/[-_]+/g, ' '),
        animated: entry?.animated ?? false,
        url,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return [{ id: DEFAULT_MASCOT_ID, name: 'Studyfox', animated: false }, ...found];
}

export const BUILTIN_MASCOTS: readonly BuiltinMascot[] = loadBuiltins();

export const findBuiltin = (id: string) => BUILTIN_MASCOTS.find((m) => m.id === id);
