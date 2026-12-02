import { cardMarkdown, extractMediaIds } from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { putMediaBlob } from '../../db/repositories/media.ts';
import { readBlob, sha256OfBlob } from '../../lib/binary.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';
import type { MascotRow } from '../../db/types.ts';
import { DEFAULT_MASCOT_ID, findBuiltin } from './builtin.ts';
import { MASCOT_LIMITS, type PreparedMascot } from './upload.ts';

export const uploadChoice = (id: string) => `upload:${id}`;
export const uploadIdOf = (choice: string) =>
  choice.startsWith('upload:') ? choice.slice('upload:'.length) : undefined;

export const listMascots = (db: AppDb) =>
  db.mascots.toArray().then((rows) => rows.sort((a, b) => a.addedAt - b.addedAt));

/** The saved choice if it still exists, else the default. */
export function resolveChoice(choice: unknown, uploads: readonly Pick<MascotRow, 'id'>[]): string {
  if (typeof choice !== 'string') return DEFAULT_MASCOT_ID;
  if (findBuiltin(choice)) return choice;
  const id = uploadIdOf(choice);
  return id && uploads.some((m) => m.id === id) ? choice : DEFAULT_MASCOT_ID;
}

export const getMascotChoice = (db: AppDb) =>
  getSetting<unknown>(db, SETTING_KEYS.mascot, undefined);

export const setMascotChoice = (db: AppDb, choice: string) =>
  setSetting(db, SETTING_KEYS.mascot, choice);

/** Whether a choice names a built-in or an upload that is stored here. */
export async function mascotChoiceExists(db: AppDb, choice: string): Promise<boolean> {
  if (findBuiltin(choice)) return true;
  const id = uploadIdOf(choice);
  return id !== undefined && (await db.mascots.get(id)) !== undefined;
}

export type AddResult = { status: 'added' | 'exists'; mascot: MascotRow } | { status: 'full' };

export const cleanName = (name: string) =>
  name.trim().replace(/\s+/g, ' ').slice(0, 60) || 'My mascot';

export async function addMascot(
  db: AppDb,
  prepared: PreparedMascot,
  name: string,
  now = Date.now(),
): Promise<AddResult> {
  // Finish non-IndexedDB work first: waiting here inside a Dexie transaction would let it close.
  const [id, data] = await Promise.all([sha256OfBlob(prepared.blob), readBlob(prepared.blob)]);
  return db.transaction('rw', db.mascots, db.media, async () => {
    const media = await putMediaBlob(db, prepared.blob, { id, mime: prepared.mime, data });
    const existing = await db.mascots.get(media.id);
    if (existing) return { status: 'exists', mascot: existing };
    if ((await db.mascots.count()) >= MASCOT_LIMITS.maxUploads) return { status: 'full' };
    const mascot: MascotRow = {
      id: media.id,
      name: cleanName(name),
      mime: prepared.mime,
      width: prepared.width,
      height: prepared.height,
      animated: prepared.animated,
      addedAt: now,
    };
    await db.mascots.add(mascot);
    return { status: 'added', mascot };
  });
}

export async function renameMascot(db: AppDb, id: string, name: string): Promise<void> {
  await db.mascots.update(id, { name: cleanName(name) });
}

/** Removes an upload; its image stays if a card uses the same picture, and the choice falls back to the default. */
export async function deleteMascot(db: AppDb, id: string): Promise<void> {
  await db.transaction('rw', [db.mascots, db.media, db.cards, db.settings], async () => {
    await db.mascots.delete(id);
    let usedByCard = false;
    await db.cards
      .filter(
        (c) =>
          (c.type === 'image_question' && c.content.mediaId === id) ||
          cardMarkdown(c).some((md) => extractMediaIds(md).includes(id)),
      )
      .first((c) => (usedByCard = c !== undefined));
    if (!usedByCard) await db.media.delete(id);
    if ((await getMascotChoice(db)) === uploadChoice(id)) {
      await db.settings.delete(SETTING_KEYS.mascot);
    }
  });
}
