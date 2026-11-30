# 01 — Product scope

## Goal

A private, single-user, PC-web flashcard app that reproduces the useful core of gizmo.ai, and first **rescues the 2000+ custom
cards** that cannot otherwise be exported.

## Decisions

| Topic        | Decision                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture | Browser-only: React + IndexedDB, no server                                                                                                  |
| AI features  | Deferred. MVP is manual cards + import + spaced repetition                                                                                  |
| Scraper      | Playwright tool the user runs with their own login (read-only, own decks, throttled) + an official request                                  |
| Private data | `data/bundles` and `data/backups` are committed; raw/media/profile/session data are not                                                     |
| Gizmo import | Dated, lossless deck-owned snapshots in `imports_gizmo_ai`; `ExportBundle v5` remains the app import format                                 |
| Scope        | PC first, and usable on a phone as an installable web app; no accounts/friends/social; an offline, bundled public-deck catalogue is allowed |

## Non-goals

Friends, leagues against other people, Monster Hunt battles, Gizmo Live (multiplayer), native mobile apps (the installable web app is in scope, see
[09-github-pages.md](09-github-pages.md#phones-install-and-offline)), accounts/auth/multi-user, payments, public deck
publishing/marketplace, any server-side component, cross-device sync. The bundled public-deck catalogue is local static
content, not sharing or a network-backed service.

## Feature parity with gizmo.ai

| Gizmo feature                                                                                          | Decision                                                      | Notes                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Decks, folders, archive/restore, star, move cards                                                      | **Keep (MVP)**                                                |                                                                                                    |
| 7 card types: Q&A, Multi-select, Fill the blanks, Order items, Match pairs, True/False, Image question | **Keep**                                                      | Six types can be created, edited and studied natively; image questions remain read-only flashcards |
| Rich text, LaTeX, images, lists                                                                        | **Keep**                                                      | Markdown + KaTeX                                                                                   |
| Highlighting powers quizzing (progressive blanking)                                                    | **Keep (core)**                                               | The most important Gizmo idea                                                                      |
| Memorise mode: spaced repetition + question mix                                                        | **Keep**                                                      | FSRS via `ts-fsrs`                                                                                 |
| MCQ distractors (AI-generated in Gizmo)                                                                | **Simplify**                                                  | Drawn from other highlights in the deck; AI later                                                  |
| Search cards/decks                                                                                     | **Keep**                                                      | Client-side MiniSearch                                                                             |
| Print / PDF                                                                                            | Phase 2                                                       | `window.print()` stylesheet                                                                        |
| Import Quizlet / Anki                                                                                  | Phase 2                                                       | CSV/TSV first, `.apkg` later                                                                       |
| Notes                                                                                                  | Phase 2/3                                                     | Only if the scrape shows they are used                                                             |
| Magic Import (PDF/YouTube/notes → cards), AI Tutor                                                     | Phase 3, optional                                             | BYOK, browser → provider                                                                           |
| XP / levels / coins / solo leagues / collection                                                        | **Later ([B24](../backlog/to-do/B24-gizmo-gamification.md))** | Solo and local only; a streak and heatmap exist today                                              |
| Gizmo Live, friends, social sharing                                                                    | **Skip**                                                      |                                                                                                    |
| Built-in public-deck catalogue                                                                         | **Keep**                                                      | Curated snapshots, local lazy chunks, reviewed import only                                         |
