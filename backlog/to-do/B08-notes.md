# B8 — Notes

**Status:** To do (gated on the rescue) · **Priority:** P3 · **Size:** M · **Depends on:** the real Gizmo export · **Related:** [B9](B09-optional-ai-byok.md)

- **Gizmo:** "How do I use Notes?" (18631657). Notes live in a deck's **Materials** tab (rich text, tables, images, maths) and can be
  turned into cards or a quiz. Generating, recording and "Create cards" are AI features.
- **Build only if** the real export contains notes (check the recon output first). A manual-only version is a Markdown note per deck:
  the `notes` table sketched in [03-data-model.md](../../docs/03-data-model.md), a new Dexie `version(n)` with a migration test, a bundle bump to
  carry it, and search coverage (one more kind of result: steps in [11-search.md](../../docs/11-search.md)).
