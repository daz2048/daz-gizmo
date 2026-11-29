import { newId } from '../../lib/ids.ts';
import type { AppDb } from '../dexie.ts';
import type { FolderRow } from '../types.ts';

export async function listFolders(db: AppDb): Promise<FolderRow[]> {
  const all = await db.folders.toArray();
  return all.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export async function createFolder(
  db: AppDb,
  input: { name: string; parentId?: string },
  now = Date.now(),
): Promise<FolderRow> {
  const siblings = await db.folders.toArray();
  const position = siblings.reduce((max, f) => Math.max(max, f.position), -1) + 1;
  const folder: FolderRow = {
    id: newId(now),
    name: input.name.trim() || 'Untitled folder',
    position,
    createdAt: now,
    updatedAt: now,
    ...(input.parentId ? { parentId: input.parentId } : {}),
  };
  await db.folders.add(folder);
  return folder;
}

export async function renameFolder(
  db: AppDb,
  id: string,
  name: string,
  now = Date.now(),
): Promise<void> {
  await db.folders.update(id, { name: name.trim() || 'Untitled folder', updatedAt: now });
}

/** Decks and sub-folders move up one level; nothing but the folder itself is deleted. */
export async function deleteFolder(db: AppDb, id: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.folders, db.decks, async () => {
    const folder = await db.folders.get(id);
    if (!folder) return;
    await db.decks
      .where('folderId')
      .equals(id)
      .modify((deck) => {
        if (folder.parentId) deck.folderId = folder.parentId;
        else delete deck.folderId;
        deck.updatedAt = now;
      });
    await db.folders
      .where('parentId')
      .equals(id)
      .modify((child) => {
        if (folder.parentId) child.parentId = folder.parentId;
        else delete child.parentId;
        child.updatedAt = now;
      });
    await db.folders.delete(id);
  });
}

/** Display names like `Science / Biology`, so nested folders stay readable in a flat list. */
export function folderPaths(folders: readonly FolderRow[]): Map<string, string> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = new Map<string, string>();
  for (const f of folders) {
    const names: string[] = [];
    const seen = new Set<string>();
    for (
      let cur: FolderRow | undefined = f;
      cur && !seen.has(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined
    ) {
      seen.add(cur.id);
      names.unshift(cur.name);
    }
    out.set(f.id, names.join(' / '));
  }
  return out;
}
