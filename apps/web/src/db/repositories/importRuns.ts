import type { AppDb } from '../dexie.ts';
import type { ImportRunRow } from '../types.ts';

export const listImportRuns = (db: AppDb): Promise<ImportRunRow[]> =>
  db.importRuns.orderBy('startedAt').reverse().toArray();
