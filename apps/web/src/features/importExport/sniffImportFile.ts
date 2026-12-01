import { MAX_BUNDLE_BYTES } from './backup.ts';

export type ImportFileKind = 'bundle' | 'text' | 'apkg' | 'unsupported';

/** What the import file pickers offer: bundles, CSV/TSV/Anki text, and Anki deck packages. */
export const IMPORT_ACCEPT = '.json,application/json,.csv,.tsv,.txt,text/plain,text/csv,.apkg';

export interface SniffedFile {
  kind: ImportFileKind;
  /** Decoded text for `bundle` and `text` files. */
  text?: string;
  /** For `unsupported`: which i18n key under `importExport:errors` explains it. */
  reason?: 'colpkg' | 'sqlite' | 'binary';
}

const startsWith = (bytes: Uint8Array, ascii: string): boolean =>
  [...ascii].every((ch, i) => bytes[i] === ch.charCodeAt(0));

/** Decides what a chosen file is from its first bytes (not just its name), so a renamed file is still read right. */
export async function sniffImportFile(file: Blob & { name?: string }): Promise<SniffedFile> {
  const name = (file.name ?? '').toLowerCase();
  const head = new Uint8Array(await new Blob([file.slice(0, 32)]).arrayBuffer());
  if (startsWith(head, 'PK\u0003\u0004')) {
    return name.endsWith('.colpkg') ? { kind: 'unsupported', reason: 'colpkg' } : { kind: 'apkg' };
  }
  if (startsWith(head, 'SQLite format 3')) return { kind: 'unsupported', reason: 'sqlite' };
  if (head.includes(0)) return { kind: 'unsupported', reason: 'binary' };
  // Not read here: the bundle dialog refuses a file this large before reading it.
  if (file.size > MAX_BUNDLE_BYTES) return { kind: 'bundle' };

  const text = await file.text();
  const first = text
    .replace(/^\uFEFF/, '')
    .trimStart()
    .charAt(0);
  const looksJson = first === '{' || first === '[';
  return { kind: name.endsWith('.json') || looksJson ? 'bundle' : 'text', text };
}

/** File name without its extension, used as the deck name for rows that name none. */
export function deckNameFromFile(fileName: string): string {
  return fileName.replace(/\.[^./\\]+$/, '').trim() || 'Imported';
}
