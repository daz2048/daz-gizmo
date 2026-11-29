# 04 — Study engine

Implemented in `packages/core` (pure, unit-tested) and driven by `apps/web/src/features/study`.

## Scheduler

- Library: `ts-fsrs` **v6** (FSRS-7 by default). v6 replaced the v5 `fsrs()/createEmptyCard()` API with an async
  `DefaultScheduler()`; its card uses `Date` objects and fields like `stabilityFast`, `scheduledDays`, `learningStep`.
- `createScheduler()` wraps it behind a small interface (`newSchedule`, `review`, `preview`, `retrievability`) working on the flat
  epoch-ms `Schedule` stored in IndexedDB, so the algorithm is swappable and the stored shape is stable.
- Defaults: desired retention 0.9, maximum interval 36500 days, no fuzz.

## Unit of scheduling and progressive blanking

The **card** is scheduled (not each blank). Gizmo's "progressive testing" is mirrored by `blankCount()`:
a new card blanks one highlight; the number grows with stability until every highlight is blanked at ≥ 21 days of stability.

## Question kinds (`buildQuestion`)

| Mode              | Behaviour                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| `flashcard`       | Show front, reveal back, user rates 1–4                                                                             |
| `typing`          | Highlights blanked (progressively); user types each blank                                                           |
| `multiple_choice` | One highlight blanked; wrong options are other highlights from the deck of similar length, never from the same card |
| `mixed`           | Randomly typing or multiple choice                                                                                  |

Fallbacks: no highlights → flashcard; multiple choice without distractors → typing. Other card types study as flashcards via `cardFace`
until their dedicated question kinds (true/false, order, match) arrive in Phase 2.

## Grading

Typing answers are normalised (case, accents, punctuation, whitespace). One typo is forgiven for answers of ≥ 6 characters.
Wrong → **Again (1)**, typo accepted → **Hard (2)**, exact → **Good (3)**; Easy (4) is only a manual choice. Multiple choice:
correct → Good, wrong → Again. Flashcard mode: the user picks 1–4.

## Session

Queue = due cards first, then up to N new cards/day (default 20). Cards due again within ~10 minutes are re-queued. Keyboard-first
(1–4, Enter, Space), undo of the last answer, end-of-session summary. Each answer persists the new schedule and a review log atomically.

## Stats

Due today, new available, streak, last-30-days heatmap, retention per deck (all derived from `reviewLogs`).
