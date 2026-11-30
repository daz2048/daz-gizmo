# B2 — Image questions: label editor and study kind

**Status:** To do · **Priority:** P3 · **Size:** L · **Depends on:** none · **Related:** [B1](../done/B01-editors-for-native-card-types.md), [B14](../partially-done/B14-anki-package-apkg.md)

Gated on the rescued data: re-rank after `typeHistogram()` shows how many image questions you really have (see the
[index](../README.md#suggested-order)).

- **Gizmo:** "How do I add labels to an image?" (16072463). Each label is covered during a quiz and revealed by tapping it. Web only in
  Gizmo too.
- **Already in place:** the schema (`ImageQuestionContentSchema`, boxes in normalised 0–1 coordinates), import and listing; image
  questions currently study as flashcards through `cardFace`.
- **Where:** media in [media.ts](../../apps/web/src/db/repositories/media.ts); a new editor (draw, move, resize and label boxes, with a
  keyboard alternative) and a new `image_question` study kind (core builder, grader, panel).
- **Accept:** add an image, draw labelled boxes, study reveals one label at a time (self-rated or typed), coordinates survive
  backup → wipe → restore.
- **Note:** a new `questionKind` is another `ExportBundle` bump (v5) with a migration; fold it into whichever PR needs it first.
