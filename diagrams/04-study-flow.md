# 04 — Study flow

How a study session is built, asked, graded, scheduled and undone. Pure logic lives in
[packages/core](../packages/core/src) (`buildQuestion`, grading, `blankCount`, the FSRS wrapper); the web app drives it from
[features/study](../apps/web/src/features/study). Companion to [docs/04-study-engine.md](../docs/04-study-engine.md).

## Building the queue

The daily new-card allowance is global: cards first seen today in _any_ deck count against it. Without a `deckId`, archived decks are
skipped.

```mermaid
flowchart TB
  open["StudyPage mounts<br/>/study or /study/:deckId"]
  deckq{"deckId given<br/>and deck exists?"}
  missing["'That deck does not exist'"]
  settings["loadStudySettings<br/>newPerDay · questionMode · desiredRetention"]

  subgraph parallel["in parallel"]
    sched["getScheduler(desiredRetention)<br/>one cached FSRS scheduler per retention value"]
    build["buildStudyQueue(db, deckId?, newPerDay, now)"]
  end

  subgraph inputs["loadQueueInputs"]
    cards["cards of the chosen deck, or of every<br/>non-archived deck, ordered by deck then position"]
    due["listDueSchedules<br/>states 1, 2, 3 with due ≤ now<br/>[state+due] index, most overdue first"]
    introduced["listIntroducedSchedules<br/>state > 0"]
    today["countIntroducedSince(start of today)<br/>review logs whose state was 0"]
    unseen["unseen = cards with no introduced schedule"]
  end

  select["selectQueue<br/>allowance = max(0, newPerDay − introducedToday)<br/>items = due, then first allowance unseen cards"]
  pool["poolFor(deckId)<br/>memoised highlightPool, used for MCQ distractors"]
  empty{"items empty?"}
  caught["'All caught up'<br/>links to decks and Settings"]
  session["StudySession"]

  open --> deckq
  deckq -- "no" --> missing
  deckq -- "yes" --> settings --> parallel
  build --> cards
  build --> due
  build --> introduced
  build --> today
  cards --> unseen
  introduced --> unseen
  due --> select
  unseen --> select
  today --> select
  select --> pool
  sched --> empty
  pool --> empty
  empty -- "yes" --> caught
  empty -- "no" --> session
```

## Choosing a question for a card

`buildQuestion` never fails: it degrades to a simpler kind. `blankCount` implements progressive testing, so a new card hides one
highlight and a card with 21 or more days of stability hides all of them.

```mermaid
flowchart TB
  start["buildQuestion(card, mode, schedule, distractorPool, rng)"]
  flashmode{"mode is flashcard?"}
  native{"true/false, multi-select, order or match,<br/>and big enough to quiz?<br/>(≥ 2 options with a right one; ≥ 2 distinct items,<br/>or distinct right-hand sides)"}
  flash{"card has no highlights?"}
  wants{"wants multiple choice?<br/>mode is multiple_choice, or<br/>mixed and rng below 0.5"}
  mcq["multipleChoice<br/>pick one highlight to blank<br/>distractors from the deck pool"]
  enough{"at least one distractor?<br/>(not the same card, not equal after normalising,<br/>closest in length first, up to 3)"}
  typing["typing<br/>blankCount(highlights, schedule) blanks,<br/>chosen at random, in reading order"]
  qf["FlashcardQuestion<br/>front, back via cardFace"]
  qm["MultipleChoiceQuestion<br/>up to 4 options, shuffled, correctIndex"]
  qt["TypingQuestion<br/>prompt with blanks, answers, reveal"]
  qn["TrueFalse / MultiSelect / OrderItems / MatchPairs<br/>shuffled with the rng, never already solved,<br/>match capped at 8 pairs"]

  start --> flashmode
  flashmode -- "yes" --> qf
  flashmode -- "no" --> native
  native -- "yes" --> qn
  native -- "no" --> flash
  flash -- "yes" --> qf
  flash -- "no" --> wants
  wants -- "yes" --> mcq --> enough
  enough -- "yes" --> qm
  enough -- "no, fall back" --> typing
  wants -- "no" --> typing --> qt

  typing -.-> bc
  bc["blankCount(n, schedule)<br/>no schedule or reps = 0: 1 blank<br/>otherwise ratio = min(1, stability / 21 days)<br/>blanks = min(n, max(1, ceil(n × ratio)))"]
```

## Grading and rating

Easy (4) is only ever a manual choice, in flashcard mode.

```mermaid
flowchart LR
  subgraph typingmode["typing, per blank"]
    norm["normalizeAnswer both sides<br/>NFKD, strip accents, lowercase,<br/>punctuation to space, collapse spaces"]
    same{"equal?"}
    typo{"expected length ≥ 6<br/>and edit distance ≤ 1?"}
    exact["correct + exact"]
    close["correct, typo forgiven"]
    wrong["wrong"]
    norm --> same
    same -- "yes" --> exact
    same -- "no" --> typo
    typo -- "yes" --> close
    typo -- "no" --> wrong
  end

  subgraph mcqmode["multiple choice, true/false, multi-select"]
    pick{"right choice,<br/>or exactly the right set?"}
  end

  subgraph partialmode["order and match"]
    share{"share in the right place<br/>(items compared by text,<br/>unanswered pair is wrong)"}
  end

  subgraph flashmode["flashcard"]
    manual["you pick 1 to 4<br/>correct = rating above 1"]
  end

  again["Again (1)"]
  hard["Hard (2)"]
  good["Good (3)"]
  easy["Easy (4)"]

  wrong -- "any blank wrong" --> again
  close -- "all correct, not all exact" --> hard
  exact -- "all correct and exact" --> good
  pick -- "yes" --> good
  pick -- "no" --> again
  share -- "all" --> good
  share -- "at least half" --> hard
  share -- "less than half" --> again
  manual --> again
  manual --> hard
  manual --> good
  manual --> easy
```

## Answering a card, with undo

`applyAnswer` is pure; `commitAnswer` writes the new schedule and the review log in **one transaction**, so history and
scheduling can never disagree. A card that comes due again within 10 minutes (`REQUEUE_WINDOW_MS`) goes to the end of the queue.

```mermaid
sequenceDiagram
  autonumber
  actor U as You
  participant S as StudySession
  participant Q as QuestionPanel.judge
  participant A as answer.ts
  participant F as CardScheduler (ts-fsrs)
  participant Db as Dexie (schedule, reviewLogs)
  participant St as session.ts

  U->>S: submit typed answer, choice or rating
  S->>Q: judge(question, result)
  Q-->>S: rating, correct
  S->>A: applyAnswer(scheduler, card, schedule, rating, now)
  A->>A: usableSchedule: missing, state 0 or stability 0 counts as new
  A->>F: review(schedule, rating, now)
  F-->>A: new schedule, stateBefore
  A-->>S: AppliedAnswer: previous, schedule, log, requeue = due within 10 min
  S->>A: commitAnswer(db, applied)
  A->>Db: ONE rw transaction: schedule.put, reviewLogs.add
  S->>St: recordAnswer(session, applied)
  Note over St: index + 1, answers pushed,<br/>requeued card appended to the queue
  S->>S: makeQuestion(next item) via buildQuestion
  alt any question except a flashcard
    S-->>U: feedback panel (right and wrong parts, reveal, next review in …)<br/>Enter or Space continues
  else flashcard
    S-->>U: next question immediately
  end

  U->>S: Style (cog): pick a question style for the rest of the session
  S->>S: session-local mode (not saved), rebuild the question still to be answered

  U->>S: Undo (button or Ctrl/Cmd+Z)
  S->>St: undoLast(session)
  St-->>S: previous state, undone answer
  S->>A: undoAnswer(db, undone)
  A->>Db: ONE rw transaction: restore previous schedule or delete it,<br/>delete the review log
  S->>S: index − 1, drop the requeued copy, rebuild the question
```

## Session lifecycle

```mermaid
stateDiagram-v2
  [*] --> Preparing: StudyPage mounts
  Preparing --> Asking: queue has items
  Preparing --> CaughtUp: queue empty
  Asking --> Feedback: any answer except a flashcard rating
  Asking --> Asking: flashcard answer, or Undo
  Feedback --> Asking: Enter or Space, cards remain
  Feedback --> Summary: Enter or Space, queue finished
  Asking --> Summary: End session
  Summary --> Asking: Undo last answer
  Summary --> Preparing: Restart (rebuild queue)
  Summary --> [*]: Exit to deck or home
  CaughtUp --> [*]
  Summary: Summary (answered, accuracy, unique cards, next due)
  CaughtUp: All caught up
```

## FSRS card states

`Schedule.state` holds the FSRS state as a number. The transitions are simplified: the exact steps and intervals come from
`ts-fsrs` v6 (FSRS-7) via `createScheduler`, with desired retention 0.9, maximum interval 36 500 days and no fuzz by default.

```mermaid
stateDiagram-v2
  [*] --> New: card created or imported without schedule
  New --> Learning: first review
  New --> Review: first review rated Easy
  Learning --> Review: graduates
  Learning --> Learning: Again, next learning step
  Review --> Review: Hard, Good or Easy, longer interval
  Review --> Relearning: Again (lapse)
  Relearning --> Review: recovered
  Relearning --> Relearning: Again
  New: New (0)
  Learning: Learning (1)
  Review: Review (2)
  Relearning: Relearning (3)
```
