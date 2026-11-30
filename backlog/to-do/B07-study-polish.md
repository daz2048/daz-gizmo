# B7 — Study polish from Gizmo's quiz features

**Status:** To do · **Priority:** P2 · **Size:** S–M · **Depends on:** none · **Related:** [B6](B06-practice-test-without-ai.md)

Small study-quality wins that need no AI. Nothing here is built yet; `starred` exists on cards but no study scope uses it.

- **Hints** ("What are Hints?", 15504721). Gizmo reveals the **first letter** of a typing answer, or **removes one wrong option** from a
  multiple choice question. It needs no AI; Gizmo sells hints for coins, which we do not have. Suggested: a free Hint button on typing and
  multiple choice questions, with a hint capping the rating at Hard so it cannot inflate the schedule. Where: `QuestionPanel.tsx`
  (`TypingPanel`, `ChoicePanel`) and `judge()`.
- **Hide options initially** ("Can I change the questions I'm asked when quizzing?", 13015455). Hides multiple choice options until you
  tap, so you try recall first. A toggle in the same Style panel and in Settings.
- **Study scope** ("What are Study Paths?", 16884622; Learn deck offers the entire deck, one part, or only due cards). Local
  equivalents: study only due cards, only starred cards (`starred` already exists), or one chunk of N cards of a deck. Where:
  `buildStudyQueue` in [queue.ts](../../apps/web/src/features/study/queue.ts) and a scope control on the deck page.
- **Skip:** Lightning rounds and Speed runs are XP-driven. XP, Hearts, Coins and the Shop are out of scope
  ([01-product-scope.md](../../docs/01-product-scope.md)).
