# ADR 0011 — Backup and interchange formats

**Status:** proposed · **Date:** 2026-12-01 · **Related:** [B12](../../backlog/partially-done/B12-automatic-backups-and-restore-safety.md), [B4](../../backlog/partially-done/B04-csv-tsv-import-and-export.md), [B14](../../backlog/partially-done/B14-anki-package-apkg.md), [B3](../../backlog/to-do/B03-print-pdf.md), [ADR 0001](0001-browser-only-indexeddb.md), [ADR 0009](0009-anki-packages-fflate-sqljs.md)

## Context

After the Gizmo rescue this app holds the only copy of the cards and the review history, in one browser profile. Backups have to bring back
everything: schedules, review logs, deletions, settings, every card type and the origin ids that make imports idempotent. People also ask whether
the app should "just use the Anki format". This record answers which format does which job.

## Decision

**Native `ExportBundle` JSON is the backup format. Anki is an interchange format, not the backup.** Keep several formats, each with one job.

| Format                                                           | Job                                                      | Lossless?                                                                     | Item                                                                            |
| ---------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `ExportBundle` JSON plus a `backup-manifest` sidecar             | **Backup, restore, migration** (the contract)            | Yes: schedules, review logs, deletions, settings, every card type, origin ids | [B12](../../backlog/partially-done/B12-automatic-backups-and-restore-safety.md) |
| Content-addressed images `media/<sha256>.<ext>`                  | Image half of a backup set                               | Yes (hash-verified)                                                           | B12 (S4)                                                                        |
| Anki plain text (tab-separated with `#` headers) and Quizlet CSV | **Interchange**, in and out                              | No: Q&A and cloze only, no schedule                                           | [B4](../../backlog/partially-done/B04-csv-tsv-import-and-export.md)             |
| Anki `.apkg`                                                     | **Exit ramp** (and import)                               | No: lossy mapping, see below                                                  | [B14](../../backlog/partially-done/B14-anki-package-apkg.md)                    |
| Print / PDF                                                      | Human-readable copy                                      | No (read-only)                                                                | [B3](../../backlog/to-do/B03-print-pdf.md)                                      |
| Markdown mirror `readable/<deck>.md`                             | Cold-storage copy that needs no software                 | No (read-only)                                                                | B12 (S8, optional)                                                              |
| Anki `.colpkg`                                                   | Not planned: importing one _replaces_ an Anki collection | n/a                                                                           | none                                                                            |

The manifest (`julia-studyfox/backup-manifest`, version 1, schema in `packages/core/src/schema/backupManifest.ts`) is a **sidecar**, not a bundle
field, so the `ExportBundle` contract did not change. It carries the bundle's sha-256, a content hash that ignores `exportedAt`, counts and the
verification evidence, and is written last: a set without a valid manifest does not exist. A downloaded backup has no manifest and therefore no
checksum, only the schema and integrity checks; an embedded checksum waits for the next planned `ExportBundle` bump. Backups keep image addresses
without their query string, which can carry signed CDN parameters.

## Why Anki cannot be the backup format

1. **Different unit of scheduling.** Ours is the card, with blanks chosen per review by progressive blanking
   ([04-study-engine.md](../04-study-engine.md)). Anki makes one card per cloze number (`c1`, `c2`, …); there is no equivalent of progressive
   blanking, so schedule mapping is approximate.
2. **No native home for five of our seven types.** True/false, multi-select, order, match and image-question cards have no Anki note type; they
   would become custom note types that Anki cannot grade, or degrade to Basic.
3. **Our history is richer.** `reviewLogs` carry `questionKind`, `correct` and `durationMs`; there are no equivalents for `deletions`, `origin` ids
   (idempotent import), folders or saved study settings.
4. **Weight and drift.** A writer needs a zip library and SQLite (WASM, hundreds of KB) and tracks Anki's schema, which changes between versions.
   A backup must restore with this app forever through our own version-bump-plus-migration contract; we do not control Anki's.

## Why still support Anki

(a) An exit ramp if this app is ever abandoned; (b) decks already in Anki or Quizlet come in; (c) Anki can show the cards on a phone. So: Anki plain
text first (B4), `.apkg` later (B14), never as the only copy.

**3-2-1 for this app:** (1) live IndexedDB, (2) the linked backup folder on disk (B12 S3), (3) one off-machine copy: a git remote for the text files
(your commit, your push) and your normal machine backup for `data/media/`. The app writes copy 2; you own copy 3.

## Consequences

- Restore, migration and scrape-import share one code path (`parseBundle`, `checkBundleIntegrity`, `importBundle`).
- Interchange exporters may drop information; their previews say what, and they never replace a backup.
- The sidecar can evolve without touching the bundle; a manifest from a newer app is refused by its version rather than misread.
