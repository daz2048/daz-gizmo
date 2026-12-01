import Dexie, { type Table } from 'dexie';
import { applyVersions, DB_VERSIONS, type DbVersion } from './migrations.ts';
import type {
  CardRow,
  DeckRow,
  DeletionRow,
  FolderRow,
  GemLedgerRow,
  ImportRunRow,
  MascotRow,
  MediaRow,
  ReviewLogRow,
  ScheduleRow,
  SettingRow,
} from './types.ts';

export const DB_NAME = 'daz-gizmo';

export class AppDb extends Dexie {
  folders!: Table<FolderRow, string>;
  decks!: Table<DeckRow, string>;
  cards!: Table<CardRow, string>;
  schedule!: Table<ScheduleRow, string>;
  reviewLogs!: Table<ReviewLogRow, string>;
  media!: Table<MediaRow, string>;
  deletions!: Table<DeletionRow, [DeletionRow['kind'], string]>;
  mascots!: Table<MascotRow, string>;
  gemLedger!: Table<GemLedgerRow, string>;
  settings!: Table<SettingRow, string>;
  importRuns!: Table<ImportRunRow, string>;

  constructor(name: string = DB_NAME, versions: readonly DbVersion[] = DB_VERSIONS) {
    super(name);
    applyVersions(this, versions);
  }

  /** Tables that a backup contains; `settings` and `importRuns` stay local to this install. */
  get contentTables() {
    return [
      this.folders,
      this.decks,
      this.cards,
      this.schedule,
      this.reviewLogs,
      this.media,
      this.deletions,
      this.mascots,
      this.gemLedger,
    ];
  }

  get allTables() {
    return [...this.contentTables, this.settings, this.importRuns];
  }
}

export const db = new AppDb();
