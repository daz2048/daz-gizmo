# B6 — Practice test without AI

**Status:** To do · **Priority:** P3 · **Size:** M · **Depends on:** none · **Related:** [B7](B07-study-polish.md)

- **Gizmo:** "What is a Practice test?" (16310903). An AI-generated set of multiple choice and select-all questions, with hints, used to
  gauge exam readiness.
- **Where:** a new route (for example `/practice/:deckId`); reuse the question builders (multiple choice from the deck's highlight pool,
  multi-select, true/false, order, match); N questions, scored summary, review of wrong answers. It must **not** touch the FSRS schedule or
  review logs.
- **Accept:** deterministic with an injected rng, no network, a clear final score, and each wrong answer shown with its card.
- **Open:** keep results for a history chart, or session-only?
