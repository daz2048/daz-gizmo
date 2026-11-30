# 03 — Data model

IDs are ULIDs for new local items (sortable, offline-safe); imported items keep a deterministic id derived from the Gizmo id.
Timestamps are epoch milliseconds.

## IndexedDB tables (Dexie)

```ts
folders      { id, parentId?, name, position, createdAt, updatedAt, origin? }                // idx: parentId
decks        { id, folderId?, title, description?, archivedAt?, createdAt, updatedAt,
               origin?: { source:'gizmo', gizmoId, scrapedAt } }                              // idx: folderId, origin.gizmoId
cards        { id, deckId, type, position, content, starred, createdAt, updatedAt,
               origin?: { source:'gizmo', gizmoId } }                                         // idx: deckId, [deckId+position], origin.gizmoId, starred
schedule     { cardId (pk), due, state, stability, stabilityFast, difficulty, scheduledDays,
               learningStep, reps, lapses, lastReview }                                       // idx: due, state, [state+due]
reviewLogs   { id, cardId, deckId, rating(1-4), state, reviewedAt, due, scheduledDays,
               stability, difficulty, questionKind, correct, durationMs }                     // idx: cardId, reviewedAt, deckId
                                                                                              // questionKind: flashcard | typing | multiple_choice | true_false |
                                                                                              //   multi_select | order_items | match_pairs
media        { id (= sha256), mime, size, blob, sourceUrl? }                                  // images as Blobs
settings     { key, value }                                                                   // study prefs (also in backups), lastBackupAt, ...
importRuns   { id, source, startedAt, bundleHash, counts }                                    // provenance and audit
notes        { id, deckId?, title, md, createdAt, updatedAt }                                 // Phase 2/3, only if the data shows usage
```

`schedule` is the flat, JSON-friendly state of the FSRS scheduler (see [04-study-engine.md](04-study-engine.md)).

## Card content (zod discriminated union in `packages/core/src/schema/card.ts`)

`Rich = { md: string }`: Markdown with `==highlight==` spans (the quizzable words), `$…$` / `$$…$$` LaTeX, and images as
`![alt](media:<sha256>)`. Highlights map 1-to-1 to Anki cloze (`{{c1::…}}`) for later export.

Highlight markers follow Markdown-emphasis flanking rules: no whitespace just inside the `==` markers, so a stray `a == b`
is not a highlight.

| `type`           | payload                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `qa`             | `{ question: Rich, answer?: Rich }` (the answer holds the highlights)                          |
| `multi_select`   | `{ question: Rich, options: { text: Rich, correct: boolean }[] }`                              |
| `fill_blanks`    | `{ text: Rich }` (highlights are the blanks)                                                   |
| `order_items`    | `{ prompt: Rich, items: Rich[] }` (stored in correct order, shuffled at quiz time)             |
| `match_pairs`    | `{ prompt?: Rich, pairs: { left: Rich, right: Rich }[] }`                                      |
| `true_false`     | `{ statement: Rich, answer: boolean }`                                                         |
| `image_question` | `{ mediaId, caption?: Rich, labels: { id, x, y, w, h, text }[] }` (normalised 0–1 coordinates) |

> The exact mapping from Gizmo's real payload is finalised after recon (ADR 0003). The normaliser maps whatever Gizmo returns to
> `Rich`; anything unmappable is listed in the report and kept in `data/raw/`, never silently dropped.

## `ExportBundle v3` (the contract between exporter and app)

```jsonc
{
  "schema": "daz-gizmo/bundle",
  "version": 3,
  "exportedAt": 1764417600000,
  "source": "gizmo", // or "app-backup"
  "folders": [],
  "decks": [],
  "cards": [],
  "media": [], // { id: sha256, mime, size, sourceUrl?, dataBase64? }  (blobs optional)
  "schedule": [],
  "reviewLogs": [], // optional; empty when Gizmo progress is not obtainable
  "settings": { "study": { "newPerDay": 20, "questionMode": "mixed", "desiredRetention": 0.9 } }, // optional, backups only
}
```

Validated by the same zod schema on both sides (`parseBundle`) plus `checkBundleIntegrity` (duplicate ids, orphan cards/schedules,
missing media). The app's own backup uses the identical shape, so **scrape-import and backup-restore share one code path**.

`settings.study` holds only the study preferences the user has explicitly saved (never install-local rows such as `lastBackupAt`), and
is left out when none were saved. A **restore** (replace) writes the keys present, coerced to valid values; a merge import leaves local
preferences alone, and a bundle without `settings` (such as a Gizmo export) changes none.

Version history (a change to the contract needs a bump and a migration in `parseBundle`):

| Version | Change                                                                                                                                                |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | First release                                                                                                                                         |
| 2       | `reviewLogs[].questionKind` also allows `true_false`, `multi_select`, `order_items`, `match_pairs`. v1 bundles are upgraded on parse; no data changes |
| 3       | Optional `settings.study` section so a restore brings back the study preferences. v1 and v2 bundles are upgraded on parse; no data changes            |

Files written before a bump (v1 and v2 backups and exports) stay importable. Everything written now is v3, so an older build of the app
cannot read a new backup.
