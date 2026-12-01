# B5 — Data-integrity gaps

**Status:** Done · **Priority:** P1 · **Size:** M · **Depends on:** none · **Related:** [B12](../partially-done/B12-automatic-backups-and-restore-safety.md)

**Delivered:** (a) and (d) in PR #3 (`feat/backup-settings-and-local-images`, commit `a1e152e`); (b) and (c) in PR #4 (`feat/deletion-safety`,
commit `7328793`), both merged 2026-11-30. Kept here as the record of the plan and decisions.

From the "Known gaps" in [06-roadmap.md](../../docs/06-roadmap.md), closed before relying on the app as the only copy of your data.

- **(a) Settings in backups (done).** `ExportBundle` v3 added an optional `settings.study` section; a restore brings the saved study
  preferences back, a merge import leaves local ones alone ([03-data-model.md](../../docs/03-data-model.md)).
- **(b) Deleted items stay deleted (done).** Deleting a deck or card records it in a `deletions` table (Dexie version 2). A merge import
  leaves matching items out (by Gizmo id, or by id for local items), including every card of a deleted deck, and the dialog offers
  "Bring back what I deleted". `ExportBundle` v4 carries the deletions, so a restore keeps them.
- **(c) Review history (done).** Deleting keeps the review logs, so the streak, heatmap and retention keep those days; stats never look
  up a log's card. Logs of a deleted card stay valid in a backup because its deletion travels with it. A card deleted the day it was
  introduced still counts towards that day's new-card limit.
- **(d) Remote images (done).** Only `media:` images render; any other image source, `srcset`, media element or SVG image is stripped
  and shown as a placeholder, and a CSP in `index.html` (`img-src 'self' blob:`) backs it up ([02-architecture.md](../../docs/02-architecture.md)).

## Accepted limitations (not planned)

- A brought-back card's schedule comes from the file (a Gizmo export has none, so it starts as new); deleting keeps no copy of the
  schedule. [B12](../partially-done/B12-automatic-backups-and-restore-safety.md) slice S2 softens this for the destructive paths it covers (restore,
  delete all data) by taking a safety snapshot first; single-card deletes stay without an undo copy.
- Folders are not tracked: deleting one only moves its decks up a level.
