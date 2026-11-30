# B4 — CSV/TSV import (Quizlet/Anki text) and CSV export

**Status:** To do · **Priority:** P2 · **Size:** M · **Depends on:** none · **Related:** [B14](B14-anki-package-apkg.md), [B12](B12-automatic-backups-and-restore-safety.md), [B3](B03-print-pdf.md)

This is the cheap, no-dependency Anki bridge. It is **interchange, not backup**: the native `ExportBundle` JSON stays the only format that
restores everything (decision and reasons: [B12](B12-automatic-backups-and-restore-safety.md#decision-which-formats)).

- **Gizmo:** "How do I import from Quizlet?" (15647629). Gizmo's import takes a Quizlet **URL**, which needs a server and is out of scope.
  The browser-only equivalent is Quizlet's text export or an Anki "notes as text" export.
- **Where:** a parser in `packages/core` (candidate to share with
  [csv.ts](../../../tools/gizmo-export/src/normalize/csv.ts)), a new tab in
  [ImportDialog.tsx](../../../apps/web/src/features/importExport/ImportDialog.tsx), a writer next to
  [backup.ts](../../../apps/web/src/features/importExport/backup.ts). `.apkg` (zip plus SQLite) is [B14](B14-anki-package-apkg.md).
- **Accept:** configurable separators, header detection, preview before committing, idempotent re-import (via `origin`), HTML fields
  converted to Markdown and sanitised, and an export that round-trips with the import.
- **Open:** Gizmo highlights key words automatically on import. The simplest equivalent is to highlight the whole answer when it is
  short; anything smarter needs AI ([B9](B09-optional-ai-byok.md)).

## Anki text format notes (checked against the Anki manual, 2026-11-30)

Source: Anki manual, "Text Files" and "Exporting". Re-check before building; Anki changes.

- **Import file:** UTF-8 plain text, fields separated by tab, comma, semicolon and so on; quotes escape separators and newlines. Anki
  2.1.54+ reads `#key:value` header lines at the top: `separator`, `html`, `tags`, `columns`, `notetype`, `deck`, `notetype column`,
  `deck column`, `tags column`, `guid column`.
- **Writer should emit headers** (`#separator:tab`, `#html:true`, `#deck column:` and `#tags column:` when used) so Anki maps the file with
  no manual clicks.
- **Duplicates:** Anki uses the first field (or a GUID column) to decide whether a note already exists. Put a stable id in a `guid column`,
  or two cards with the same front text will collide on re-import.
- **Cloze:** our `==highlight==` spans map to `{{c1::…}}`. One decision to record: all blanks of a card as `c1` (one Anki card, matches
  "the card is our unit of scheduling") versus `c1`, `c2`, … (one Anki card per blank, closer to progressive blanking but it changes what
  gets scheduled).
- **Media:** Anki text import refers to files in its media folder by name; the text file carries no images. The exporter can write
  `<sha256>.<ext>` files next to it and say they must be copied into Anki's `collection.media`.
- **Lossy by design:** schedules and review history are not in text files; only Q&A and cloze-shaped cards map cleanly. The other native
  types (true/false, multi-select, order, match, image questions) export as plain Basic notes of their question plus answer text, flagged
  in the preview so nothing is silently degraded.
