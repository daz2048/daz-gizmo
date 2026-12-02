# Documentation index

| Doc                                                        | What                                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [01-product-scope.md](01-product-scope.md)                 | Goals, non-goals, Gizmo feature parity decisions                                                        |
| [02-architecture.md](02-architecture.md)                   | Browser-only architecture, stack, data-loss risks and mitigations                                       |
| [03-data-model.md](03-data-model.md)                       | IndexedDB tables, card content model, `ExportBundle v8` contract                                        |
| [04-study-engine.md](04-study-engine.md)                   | FSRS scheduling, progressive blanking, question generation, grading                                     |
| [05-gizmo-rescue.md](05-gizmo-rescue.md)                   | How the 2000+ Gizmo cards are rescued: tracks, guardrails, verification                                 |
| [06-roadmap.md](06-roadmap.md)                             | Phases, acceptance criteria and current status                                                          |
| [backlog/](../backlog/README.md)                           | Backlog index (priority, rank, status) and one pick-up-ready file per item: to-do, partially done, done |
| [08-test-plan.md](08-test-plan.md)                         | Test tiers, quick dev loop, full pre-PR smoke gate and GitHub Actions                                   |
| [09-github-pages.md](09-github-pages.md)                   | Publishing the app on GitHub Pages: base path, 404 fallback, one-time setup, what is published          |
| [10-i18n.md](10-i18n.md)                                   | Interface languages: how to switch, the ways back, writing strings, adding a language                   |
| [11-search.md](11-search.md)                               | Search: decks, subdecks and cards, matching rules, scope, freshness, adding a kind of result            |
| [mascot-generation-prompt.md](mascot-generation-prompt.md) | Example prompt for generating an original animated mascot                                               |
| [gizmo-data-request.md](gizmo-data-request.md)             | Ready-to-send data-access request to Gizmo                                                              |
| [adr/](adr)                                                | Architecture decision records                                                                           |
| [../diagrams/](../diagrams/README.md)                      | Mermaid diagrams: flows, design, imports, data model                                                    |
| [recon/](recon)                                            | Findings about Gizmo's network traffic (shapes only, no content/tokens)                                 |

Source research (gizmo.ai help centre, Nov 2026): 7 card types, highlighting powers quizzing, Memorise mode with
spaced repetition, Magic Import, AI Tutor, Gizmo Live, XP/leagues. Export is limited to per-deck **Print → Save as PDF**.
