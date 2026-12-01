/**
 * Built-in mascots are the image files in the repo-root `mascots/` folder, found at build time (the app
 * is static, so nothing can list a folder at runtime). Add a file and an entry in `mascots/mascots.json`;
 * no code change is needed. The default (Studyfox's day) is always first; Studyfox classic is drawn inline.
 */
export const MASCOT_CATEGORIES = ['busy-day', 'everyday', 'seasonal'] as const;
export type MascotCategory = (typeof MASCOT_CATEGORIES)[number];

/** How much wider than tall a `wide` mascot is drawn (its picture is a 3:2 scene). */
export const WIDE_ASPECT = 1.5;

export interface BuiltinMascot {
  id: `builtin:${string}`;
  name: string;
  animated: boolean;
  category: MascotCategory;
  wide: boolean;
  /** Absent for Studyfox classic, which is an inline SVG component. */
  url?: string;
}

/** Used when nothing was chosen, or the choice no longer exists. */
export const DEFAULT_MASCOT_ID = 'builtin:studyfox-day';
/** The inline drawing that was the default before 0.35.0; anyone who picked it keeps it. */
export const CLASSIC_MASCOT_ID = 'builtin:studyfox';

export interface MascotMetadata {
  name: string;
  animated: boolean;
  category?: MascotCategory;
  wide?: boolean;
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
    nonEmpty(m['licence']) &&
    (m['category'] === undefined ||
      (MASCOT_CATEGORIES as readonly unknown[]).includes(m['category'])) &&
    (m['wide'] === undefined || typeof m['wide'] === 'boolean')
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

/** The default first, then by category, then by name. */
export function sortBuiltins(list: readonly BuiltinMascot[]): BuiltinMascot[] {
  const rank = (m: BuiltinMascot) =>
    m.id === DEFAULT_MASCOT_ID ? -1 : MASCOT_CATEGORIES.indexOf(m.category);
  return [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

function loadBuiltins(): BuiltinMascot[] {
  const metadata = readMetadata(Object.values(metadataFiles)[0]);
  const found = Object.entries(files).map(([path, url]): BuiltinMascot => {
    const name = fileName(path);
    const entry = metadata[name];
    return {
      id: `builtin:${slugOf(name)}`,
      name: entry?.name ?? slugOf(name).replace(/[-_]+/g, ' '),
      animated: entry?.animated ?? false,
      category: entry?.category ?? 'everyday',
      wide: entry?.wide ?? false,
      url,
    };
  });
  const classic: BuiltinMascot = {
    id: CLASSIC_MASCOT_ID,
    name: 'Studyfox classic',
    animated: false,
    category: 'everyday',
    wide: false,
  };
  return sortBuiltins([classic, ...found]);
}

export const BUILTIN_MASCOTS: readonly BuiltinMascot[] = loadBuiltins();

export const findBuiltin = (id: string) => BUILTIN_MASCOTS.find((m) => m.id === id);

/** Width ÷ height of the box a mascot is drawn in; uploads are drawn square. */
export const mascotAspect = (choice: string) => (findBuiltin(choice)?.wide ? WIDE_ASPECT : 1);
