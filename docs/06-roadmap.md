# 06 — Roadmap and acceptance criteria

Status legend: ✅ done · 🟡 built, needs your input/verification · ⏳ not started

## Phase 0 — Bootstrap + data rescue

| Item                                                                                 | Status                                                                                                                 |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Repo scaffold, tooling, docs, verify script                                          | ✅ (CI workflow skipped: blocked by org content policy; pickup item: [B17](../backlog/to-do/B17-github-actions-ci.md)) |
| `core` bundle schema, content helpers, scheduler wrapper, question engine (29 tests) | ✅                                                                                                                     |
| `gizmo-export` login/recon/extract/media/normalize/verify (135 offline tests)        | 🟡 built; never run against real Gizmo yet                                                                             |
| Send Gizmo the data request ([gizmo-data-request.md](gizmo-data-request.md))         | ⏳ you                                                                                                                 |
| Run login → recon, then implement the real `gizmo-v1` mapper from redacted fixtures  | ⏳ you + Copilot                                                                                                       |
| Run the export, verify, commit `data/bundles/gizmo-export-<date>.json`               | ⏳ you (commit needs your approval)                                                                                    |

**Accept:** every deck you own is in the bundle; card counts match the UI per deck; zod-valid; 0 silently dropped fields; PDF cross-check
passes; `npm run verify` green.

## Phase 1 — MVP app

Status: ✅ built and verified with synthetic data (102 unit tests incl. a 2200-card scale test, and the Playwright round trip).
Still to do: import your **real** bundle once the rescue has produced it.

Dexie DB + persistence + backup/restore; idempotent bundle import; deck/folder/card CRUD for Q&A + Fill-the-blanks with a highlight editor;
Memorise session (flashcards-only, typing, MCQ) with FSRS; due queue; search; basic stats.

**Accept:** import a real bundle → study a full session → backup → wipe DB → restore → identical state (Playwright e2e); `npm run verify` green.

Known gaps (accepted for now):

- Image questions import and list but remain read-only and study as flashcards.

## Phase 2 — Parity

Status: true/false, multi-select, order and match have native study questions and editors, alongside `ExportBundle` v4 (study settings
in backups; deleted decks and cards stay deleted and keep their review history) and an
in-session question-style switch. Each remaining item is written up with its Gizmo reference, code
pointers and acceptance criteria in [backlog/](../backlog/README.md), one file per item.

Remaining: automatic, verified backups with restore safety and import automation (B12, B13; ahead of importing real data); image-question
editor and study kind (label editor); print/PDF; offline awareness popups (B18);
CSV/TSV import (Quizlet/Anki text) and Anki-friendly CSV export, optional `.apkg` (B14); notes; star/move/bulk edit.

## Phase 3 — Optional AI (BYOK, browser → provider)

Magic Import (paste/PDF → cards), AI distractors, AI tutor. Only after a decision on provider and key handling.

## Risks

| Risk                                | Mitigation                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| Gizmo ToS vs automation             | Track A first; read-only, throttled, own content, assisted mode; your call to run |
| Gizmo changes UI/API mid-extraction | Raw capture is lossless; normaliser re-runnable                                   |
| IndexedDB data loss                 | persist(), fixed origin, JSON backups outside git, backup nag, restore e2e test   |
| Unknown payload format              | Recon before the content mapper (ADR 0003)                                        |
| Review history not obtainable       | Accept a fresh FSRS schedule; the content is what matters                         |
| Images are large                    | Not in git: hashed files + IndexedDB Blobs                                        |
| Session expiry during export        | Resumable extract with checkpoint                                                 |
