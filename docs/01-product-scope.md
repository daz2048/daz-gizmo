# 01 — Product scope

## Goal

A private, single-user, PC-web flashcard app that reproduces the useful core of gizmo.ai, and first **rescues the 2000+ custom
cards** that cannot otherwise be exported.

## Decisions

| Topic        | Decision                                                                                                                                                                                                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture | Browser-only: React + IndexedDB, no server                                                                                                                                                                                                                                                                                   |
| AI features  | Deferred. MVP is manual cards + import + spaced repetition                                                                                                                                                                                                                                                                   |
| Scraper      | Playwright tool the user runs with their own login (read-only, own decks, throttled) + an official request                                                                                                                                                                                                                   |
| Private data | `data/bundles` and `data/backups` are committed; raw/media/profile/session data are not                                                                                                                                                                                                                                      |
| Gizmo import | Dated, lossless deck-owned snapshots in `imports_gizmo_ai`; `ExportBundle v5` remains the app import format                                                                                                                                                                                                                  |
| Scope        | PC first, and usable on a phone as an installable web app; single-user by default. Opt-in Social (accounts, friends, groups, shared decks) is planned on a self-hosted VM: [ADR 0010](adr/0010-optional-social-self-hosted.md), [B25](../backlog/social/B25-social.md). An offline, bundled public-deck catalogue is allowed |

## Non-goals

Monster Hunt battles, Gizmo Live (multiplayer), native mobile apps (the installable web app is in scope, see
[09-github-pages.md](09-github-pages.md#phones-install-and-offline)), payments, a public deck
publishing/marketplace, cross-device sync. Friends, leagues against other people, accounts, study groups, shared decks and challenges are planned as an opt-in feature on a separately operated VM: [B25](../backlog/social/B25-social.md), [ADR 0010](adr/0010-optional-social-self-hosted.md). The bundled public-deck catalogue is local static
content, not sharing or a network-backed service.

## Feature parity with gizmo.ai

| Gizmo feature                                                                                          | Decision                                                                      | Notes                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Decks, folders, archive/restore, star, move cards                                                      | **Keep (MVP)**                                                                |                                                                                                    |
| 7 card types: Q&A, Multi-select, Fill the blanks, Order items, Match pairs, True/False, Image question | **Keep**                                                                      | Six types can be created, edited and studied natively; image questions remain read-only flashcards |
| Rich text, LaTeX, images, lists                                                                        | **Keep**                                                                      | Markdown + KaTeX                                                                                   |
| Highlighting powers quizzing (progressive blanking)                                                    | **Keep (core)**                                                               | The most important Gizmo idea                                                                      |
| Memorise mode: spaced repetition + question mix                                                        | **Keep**                                                                      | FSRS via `ts-fsrs`                                                                                 |
| MCQ distractors (AI-generated in Gizmo)                                                                | **Simplify**                                                                  | Drawn from other highlights in the deck; AI later                                                  |
| Search cards/decks                                                                                     | **Keep**                                                                      | MiniSearch over decks, subdecks and cards, scoped to a deck: [11-search.md](11-search.md)          |
| Print / PDF                                                                                            | Phase 2                                                                       | `window.print()` stylesheet                                                                        |
| Import Quizlet / Anki                                                                                  | Phase 2                                                                       | Built: CSV/TSV, text and `.apkg`                                                                   |
| Notes                                                                                                  | Phase 2/3                                                                     | Only if the scrape shows they are used                                                             |
| Magic Import (PDF/YouTube/notes → cards), AI Tutor                                                     | Phase 3, optional                                                             | BYOK, browser → provider                                                                           |
| Gems and shop; XP / levels / solo leagues / collection                                                 | **Partly built ([B24](../backlog/partially-done/B24-gizmo-gamification.md))** | Gems, hints and streak protection are local; other motivation features remain planned              |
| Gizmo Live, friends, social sharing                                                                    | **Later ([B25](../backlog/social/B25-social.md))**                            | Opt-in, on a self-hosted VM; ADR 0010 (proposed)                                                   |
| Built-in public-deck catalogue                                                                         | **Keep**                                                                      | Curated snapshots, local lazy chunks, reviewed import only                                         |
