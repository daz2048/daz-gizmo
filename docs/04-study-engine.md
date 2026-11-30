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

Fallbacks: no highlights → flashcard; multiple choice without distractors → typing.

`flashcard` is the default style (Settings → Question style changes it; Style in a session changes it for that session only).

**Study deck** is on every deck page, at any level, as on Gizmo: on a deck with subdecks it studies the deck's own cards and every
subdeck below it, in Gizmo's order; it stays in place but is disabled while there is nothing to study.

True/false, multi-select, order and match cards have no highlights, so they get their own question in every mode except
`flashcard` (Gizmo only does this in Mixed; the deviation keeps their options and items from staying hidden behind a flip).
A card too small to quiz (multi-select with fewer than 2 options or no right answer; order or match with fewer than 2 distinct
items or right-hand sides) falls back to a flashcard. Image questions still study as flashcards via `cardFace`.

| Kind           | Question                                                                                                     | Answer UI                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `true_false`   | The statement                                                                                                | True / False buttons (T/F or 1/2)         |
| `multi_select` | Options shuffled; right indices tracked                                                                      | Checkboxes (1–9 toggle), Check with Enter |
| `order_items`  | Items shuffled, never already in order; solution kept as text                                                | Up/down buttons per item, Check           |
| `match_pairs`  | Left items in card order, right items shuffled (never already lined up); at most `MAX_MATCH_PAIRS` (8) pairs | A select per left item, Check             |

## Grading

Typing answers are normalised (case, accents, punctuation, whitespace). One typo is forgiven for answers of ≥ 6 characters.
Wrong → **Again (1)**, typo accepted → **Hard (2)**, exact → **Good (3)**; Easy (4) is only a manual choice. Multiple choice,
true/false and multi-select (the exact set of right options): correct → Good, wrong → Again. Order and match are scored by the
share in the right place (items compared by text, so identical items are interchangeable; an unanswered pair is wrong):
all right → Good, at least half → **Hard**, less → Again. The review log's `correct` is true only when everything was right, so a
partly right answer is logged `correct: false` with rating 2, and still counts as retained in the deck retention figure (retention
counts any rating above Again). Flashcard mode: the user picks 1–4.

## Session

Queue = due cards first, then up to N new cards/day (default 20). Cards due again within ~10 minutes are re-queued. Keyboard-first
(1–4, Enter, Space), undo of the last answer, end-of-session summary. Each answer persists the new schedule and a review log atomically.

The **Style** button in the session header switches the question style (the same four choices as Settings) for the rest of the
session without saving it; the question on screen, or the next one while feedback is showing, is rebuilt in the new style.
Escape closes the Style panel and returns focus to the button, so the switch works from the keyboard alone.

With the Scenery background, **Hold still while I study** (on by default) pauses the moving scenery on `/study` pages, so rain and visitors never compete with a
question ([B15](../backlog/partially-done/B15-themes-and-weather-scenery.md)).

## Stats

Due today, new available, streak, last-30-days heatmap, retention per deck (all derived from `reviewLogs`).

**Streak.** Consecutive local days with at least one review, ending today; a day not yet reviewed keeps it alive until midnight. It
starts with 64 days (`STREAK_SEED_DAYS`), so it carries on from the Gizmo streak: the first time the app opens it stores
`streak.seed = { days: 64, anchor }` in the local `settings` table, where `anchor` is the day of the first review here (or today), and
the 64 days before the anchor count like review days. Settings → Study → "Reset streak to 0" sets `days` to 0 (streak and best streak
both lose the 64; real reviews still count) and the seed is never written again. The seed is not part of backups.

Clicking the streak chip in the top bar opens the streak dialog, laid out like Gizmo's: four Sunday-to-Saturday weeks with a flame or
gem per day and today ringed, and "N questions to get <tier>" for today. A day's gem tier comes from its review count only (Flame 1,
Topaz 25, Sapphire 50, Amethyst 100, Pearl 165; `streakTiers.ts`); nothing is stored and it never changes what counts as a streak day.
