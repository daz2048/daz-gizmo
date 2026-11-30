# B1 — Editors for multi-select, order, match and true/false

**Status:** Done · **Priority:** P2 · **Size:** M · **Depends on:** none · **Related:** [B2](../to-do/B02-image-questions.md)

**Delivered:** PR #2 (`feat/card-type-editors`, commit `9f43218`, merged 2026-11-30). Kept here as the record of the plan and decisions.

- **Gizmo:** "What types of flashcards can I make?" (16527223). You pick the type from the button under the answer box.
- **Why:** complete authoring for cards that already study natively.
- **Where:** [CardEditor.tsx](../../../apps/web/src/features/cards/CardEditor.tsx) (`EditableType`, `isEditable`, `ReadOnlyCard`; split into one
  small form per type), [editing.ts](../../../apps/web/src/features/cards/editing.ts), `CardDraft` in
  [cards.ts](../../../apps/web/src/db/repositories/cards.ts), [cardEditor.test.tsx](../../../apps/web/tests/cardEditor.test.tsx). The content schemas
  already exist in [card.ts](../../../packages/core/src/schema/card.ts). Search already covers them through `cardMarkdown`.
- **Accept:**
  - Create and edit round trip for each type.
  - Validation: multi-select needs at least 2 options and 1 right answer; order needs at least 2 distinct items; match needs at least
    2 pairs with distinct right-hand sides; true/false has an answer. These match the limits below which `buildQuestion` falls back to a
    flashcard, so an editor can never save a card that cannot be quizzed.
  - Reordering items is keyboard accessible (up/down buttons, as in the study panel).
  - Markdown, LaTeX and image paste work inside every option, item and pair.
- **Decision:** existing cards keep their type; match cards support at most eight pairs. Imported oversized cards can be repaired.
