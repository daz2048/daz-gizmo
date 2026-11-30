# 01 — Product scope

## Goal

A private, single-user, PC-web flashcard app that reproduces the useful core of gizmo.ai, and first **rescues the 2000+ custom
cards** that cannot otherwise be exported.

## Decisions

| Topic        | Decision                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Architecture | Browser-only: React + IndexedDB, no server                                                                    |
| AI features  | Deferred. MVP is manual cards + import + spaced repetition                                                    |
| Scraper      | Playwright tool the user runs with their own login (read-only, own decks, throttled) + an official request    |
| Private data | `data/` (bundles, backups, raw, media) stays on your machine and is never committed: the repository is public |
| Scope        | PC web only, no friends, no social, private only                                                              |

## Non-goals

Friends, leagues, XP, Monster Hunt, Gizmo Live (multiplayer), mobile apps, accounts/auth/multi-user, payments, public deck
sharing/marketplace, any server-side component, cross-device sync.

## Feature parity with gizmo.ai

| Gizmo feature                                                                                          | Decision                                      | Notes                                                                                              |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Decks, folders, archive/restore, star, move cards                                                      | **Keep (MVP)**                                |                                                                                                    |
| 7 card types: Q&A, Multi-select, Fill the blanks, Order items, Match pairs, True/False, Image question | **Keep**                                      | Six types can be created, edited and studied natively; image questions remain read-only flashcards |
| Rich text, LaTeX, images, lists                                                                        | **Keep**                                      | Markdown + KaTeX                                                                                   |
| Highlighting powers quizzing (progressive blanking)                                                    | **Keep (core)**                               | The most important Gizmo idea                                                                      |
| Memorise mode: spaced repetition + question mix                                                        | **Keep**                                      | FSRS via `ts-fsrs`                                                                                 |
| MCQ distractors (AI-generated in Gizmo)                                                                | **Simplify**                                  | Drawn from other highlights in the deck; AI later                                                  |
| Search cards/decks                                                                                     | **Keep**                                      | Client-side MiniSearch                                                                             |
| Print / PDF                                                                                            | Phase 2                                       | `window.print()` stylesheet                                                                        |
| Import Quizlet / Anki                                                                                  | Phase 2                                       | CSV/TSV first, `.apkg` later                                                                       |
| Notes                                                                                                  | Phase 2/3                                     | Only if the scrape shows they are used                                                             |
| Magic Import (PDF/YouTube/notes → cards), AI Tutor                                                     | Phase 3, optional                             | BYOK, browser → provider                                                                           |
| XP / levels / leagues / streaks / Monster Hunt                                                         | **Skip** (keep a simple streak + due heatmap) |                                                                                                    |
| Gizmo Live, friends, sharing, public decks                                                             | **Skip**                                      |                                                                                                    |
