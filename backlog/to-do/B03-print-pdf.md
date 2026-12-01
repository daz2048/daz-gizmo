# B3 — Print / save as PDF

**Status:** To do · **Priority:** P2 · **Size:** S · **Depends on:** none · **Related:** [B12](../partially-done/B12-automatic-backups-and-restore-safety.md), [B4](../partially-done/B04-csv-tsv-import-and-export.md)

Small, and it doubles as a human-readable copy of your cards that needs no software to open.

- **Gizmo:** "How do I export, print or download my cards as a PDF?" (18228622): deck ⋮ menu → Print → the browser's dialog.
- **Where:** a Print action in [DeckPage.tsx](../../apps/web/src/features/decks/DeckPage.tsx) opening a print-only view (route such as
  `/decks/:id/print`, or `@media print` in [index.css](../../apps/web/src/styles/index.css)); reuse the `Markdown` component so content stays
  sanitised.
- **Accept:** front/back (or question/answer) per card, images and LaTeX print, no app chrome, page breaks do not split a card, works for
  all 7 card types through `cardFace`. When it lands, add a Chromium `page.pdf()` check ([08-test-plan.md](../../docs/08-test-plan.md)).
- **Open:** show highlights as bold or underlined? One card per row or two columns? Include the answers at all (study sheet versus
  answer key)?
