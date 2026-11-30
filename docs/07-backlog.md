# 07 — Backlog

Pick-up-ready items for the next PRs, ranked by value for this app (a private, browser-only, single-user flashcard app whose content is
mostly Q&A and fill-the-blanks cards). Gizmo references are help-centre articles (help.gizmo.ai, read Nov 2026).

Sizes are relative: **S** a few files, **M** a feature with UI and tests, **L** a new subsystem. Every item must keep
`npm run verify` green, and anything touching the `ExportBundle` contract or the Dexie schema follows the rules in
[AGENTS.md](../AGENTS.md) (version bump plus migration; new `version(n)` plus a migration test).

Already built: native true/false, multi-select, order and match questions and editors; `ExportBundle` v4 with study settings in backups
and deleted decks and cards that stay deleted and keep their review history; remote images blocked; the in-session question-style switch
([04-study-engine.md](04-study-engine.md)).

## Suggested order

1. **B11** slices T1–T4 (CI, runner, fast loop, contract and privacy guards): about a day, makes every later item cheaper to verify, and
   gives the repo CI for the first time. The browser specs (T5 onwards) then grow alongside the features below.
2. **B3** print / PDF: small, and doubles as a human-readable backup.
3. **B7** hints and study scope: small study-quality wins that need no AI.
4. **B4**, **B2**, **B6**, then **B8**/**B9** as the rescued data and your needs dictate.

Re-rank after the rescue: once a real bundle exists, `typeHistogram()` in
[bundleStats.ts](../tools/gizmo-export/src/normalize/bundleStats.ts) shows which card types you actually use. If nearly all are Q&A or
fill-the-blanks, B2 drops and B3/B7 rise.

B10 is independent of feature-parity work; prioritize it when native Windows support is a goal. B11 slice T2 overlaps with it (a Bash-free
`verify` runner): do T2 first and trim B10 accordingly.

---

## B1 — Editors for multi-select, order, match and true/false (done)

- **Gizmo:** "What types of flashcards can I make?" (16527223). You pick the type from the button under the answer box.
- **Why:** complete authoring for cards that already study natively.
- **Where:** [CardEditor.tsx](../apps/web/src/features/cards/CardEditor.tsx) (`EditableType`, `isEditable`, `ReadOnlyCard`; split into one
  small form per type), [editing.ts](../apps/web/src/features/cards/editing.ts), `CardDraft` in
  [cards.ts](../apps/web/src/db/repositories/cards.ts), [cardEditor.test.tsx](../apps/web/tests/cardEditor.test.tsx). The content schemas
  already exist in [card.ts](../packages/core/src/schema/card.ts). Search already covers them through `cardMarkdown`.
- **Accept:**
  - Create and edit round trip for each type.
  - Validation: multi-select needs at least 2 options and 1 right answer; order needs at least 2 distinct items; match needs at least
    2 pairs with distinct right-hand sides; true/false has an answer. These match the limits below which `buildQuestion` falls back to a
    flashcard, so an editor can never save a card that cannot be quizzed.
  - Reordering items is keyboard accessible (up/down buttons, as in the study panel).
  - Markdown, LaTeX and image paste work inside every option, item and pair.
- **Decision:** existing cards keep their type; match cards support at most eight pairs. Imported oversized cards can be repaired.

## B2 — Image questions: label editor and study kind (L)

- **Gizmo:** "How do I add labels to an image?" (16072463). Each label is covered during a quiz and revealed by tapping it. Web only in
  Gizmo too.
- **Where:** schema exists (`ImageQuestionContentSchema`, boxes in normalised 0–1 coordinates); media in
  [media.ts](../apps/web/src/db/repositories/media.ts); a new editor (draw, move, resize and label boxes, with a keyboard alternative) and a
  new `image_question` study kind (core builder, grader, panel). Image questions currently study as flashcards through `cardFace`.
- **Accept:** add an image, draw labelled boxes, study reveals one label at a time (self-rated or typed), coordinates survive
  backup → wipe → restore.
- **Note:** a new `questionKind` is another `ExportBundle` bump (v5) with a migration; fold it into whichever PR needs it first.

## B3 — Print / save as PDF (S)

- **Gizmo:** "How do I export, print or download my cards as a PDF?" (18228622): deck ⋮ menu → Print → the browser's dialog.
- **Where:** a Print action in [DeckPage.tsx](../apps/web/src/features/decks/DeckPage.tsx) opening a print-only view (route such as
  `/decks/:id/print`, or `@media print` in [index.css](../apps/web/src/styles/index.css)); reuse the `Markdown` component so content stays
  sanitised.
- **Accept:** front/back (or question/answer) per card, images and LaTeX print, no app chrome, page breaks do not split a card, works for
  all 7 card types through `cardFace`.
- **Open:** show highlights as bold or underlined? One card per row or two columns? Include the answers at all (study sheet versus
  answer key)?

## B4 — CSV/TSV import (Quizlet/Anki text) and CSV export (M)

- **Gizmo:** "How do I import from Quizlet?" (15647629). Gizmo's import takes a Quizlet **URL**, which needs a server and is out of scope.
  The browser-only equivalent is Quizlet's text export or an Anki "notes as text" export.
- **Where:** a parser in `packages/core` (candidate to share with
  [csv.ts](../tools/gizmo-export/src/normalize/csv.ts)), a new tab in
  [ImportDialog.tsx](../apps/web/src/features/importExport/ImportDialog.tsx), a writer next to
  [backup.ts](../apps/web/src/features/importExport/backup.ts). `.apkg` (zip plus SQLite) stays later.
- **Accept:** configurable separators, header detection, preview before committing, idempotent re-import (via `origin`), HTML fields
  converted to Markdown and sanitised, and an export that round-trips with the import.
- **Open:** Gizmo highlights key words automatically on import. The simplest equivalent is to highlight the whole answer when it is
  short; anything smarter needs AI (B9).

## B5 — Data-integrity gaps (done)

From the "Known gaps" in [06-roadmap.md](06-roadmap.md), closed before relying on the app as the only copy of your data.

- **(a) Settings in backups (done).** `ExportBundle` v3 added an optional `settings.study` section; a restore brings the saved study
  preferences back, a merge import leaves local ones alone ([03-data-model.md](03-data-model.md)).
- **(b) Deleted items stay deleted (done).** Deleting a deck or card records it in a `deletions` table (Dexie version 2). A merge import
  leaves matching items out (by Gizmo id, or by id for local items), including every card of a deleted deck, and the dialog offers
  "Bring back what I deleted". `ExportBundle` v4 carries the deletions, so a restore keeps them.
- **(c) Review history (done).** Deleting keeps the review logs, so the streak, heatmap and retention keep those days; stats never look
  up a log's card. Logs of a deleted card stay valid in a backup because its deletion travels with it. A card deleted the day it was
  introduced still counts towards that day's new-card limit.
- **(d) Remote images (done).** Only `media:` images render; any other image source, `srcset`, media element or SVG image is stripped
  and shown as a placeholder, and a CSP in `index.html` (`img-src 'self' blob:`) backs it up ([02-architecture.md](02-architecture.md)).
- **Not done:** a brought-back card's schedule comes from the file (a Gizmo export has none, so it starts as new); deleting keeps no
  copy of the schedule. Folders are not tracked: deleting one only moves its decks up a level.

## B6 — Practice test without AI (M)

- **Gizmo:** "What is a Practice test?" (16310903). An AI-generated set of multiple choice and select-all questions, with hints, used to
  gauge exam readiness.
- **Where:** a new route (for example `/practice/:deckId`); reuse the question builders (multiple choice from the deck's highlight pool,
  multi-select, true/false, order, match); N questions, scored summary, review of wrong answers. It must **not** touch the FSRS schedule or
  review logs.
- **Accept:** deterministic with an injected rng, no network, a clear final score, and each wrong answer shown with its card.
- **Open:** keep results for a history chart, or session-only?

## B7 — Study polish from Gizmo's quiz features (S–M)

- **Hints** ("What are Hints?", 15504721). Gizmo reveals the **first letter** of a typing answer, or **removes one wrong option** from a
  multiple choice question. It needs no AI; Gizmo sells hints for coins, which we do not have. Suggested: a free Hint button on typing and
  multiple choice questions, with a hint capping the rating at Hard so it cannot inflate the schedule. Where: `QuestionPanel.tsx`
  (`TypingPanel`, `ChoicePanel`) and `judge()`.
- **Hide options initially** ("Can I change the questions I'm asked when quizzing?", 13015455). Hides multiple choice options until you
  tap, so you try recall first. A toggle in the same Style panel and in Settings.
- **Study scope** ("What are Study Paths?", 16884622; Learn deck offers the entire deck, one part, or only due cards). Local
  equivalents: study only due cards, only starred cards (`starred` already exists), or one chunk of N cards of a deck. Where:
  `buildStudyQueue` in [queue.ts](../apps/web/src/features/study/queue.ts) and a scope control on the deck page.
- **Skip:** Lightning rounds and Speed runs are XP-driven. XP, Hearts, Coins and the Shop are out of scope
  ([01-product-scope.md](01-product-scope.md)).

## B8 — Notes (M, gated on the rescue)

- **Gizmo:** "How do I use Notes?" (18631657). Notes live in a deck's **Materials** tab (rich text, tables, images, maths) and can be
  turned into cards or a quiz. Generating, recording and "Create cards" are AI features.
- **Build only if** the real export contains notes (check the recon output first). A manual-only version is a Markdown note per deck:
  the `notes` table sketched in [03-data-model.md](03-data-model.md), a new Dexie `version(n)` with a migration test, a bundle bump to
  carry it, and search coverage.

## B9 — Optional AI, bring your own key (L, blocked)

- **Gizmo:** Magic Import (PDF, YouTube, notes, Quizlet → cards), AI Tutor, AI-generated wrong options and practice tests.
- **Blocked on** a provider and key-handling decision, recorded as an ADR. Browser to provider only (no server); the key stays in the
  browser and is never logged, exported or committed.
- **Pieces, in a sensible order:** AI distractors for multiple choice (smallest, replaces the deck-pool approach), Magic Import from
  pasted text, then PDF and the tutor.

## B10 — Native Windows support (M, estimated 2–4 engineering days)

- **Goal:** support developing and running the whole repo on native Windows 10/11 (PowerShell or Command Prompt), while preserving the
  existing macOS/Linux workflows. This is not a desktop-app or installer project; the app remains browser-only.
- **Why:** the web app and Node/Playwright exporter appear mostly platform-neutral, but `./start` is Bash-based and `npm run verify`
  invokes `bash scripts/verify-all.sh`. The current start instructions cover macOS/Linux only.
- **Where:** add a native Windows startup path (for example `start.ps1`, or a shared Node bootstrap); make `verify` work without Bash
  (for example, move the sequential quality-gate runner to Node); document installing/selecting the required Node version and installing
  Playwright Chromium. Keep paths and temporary-file handling compatible with Windows, including repo paths containing spaces.
- **Accept:**
  - From a clean checkout on Windows 10/11, install dependencies and run the app using documented native commands, without WSL or
    requiring Git Bash.
  - `npm run verify` and `npm run test:e2e` pass on Windows; the headed exporter login can launch Chromium and persist its profile.
  - Confirm app backup/restore and exporter data paths work; preserve existing macOS/Linux startup and verification workflows.
  - Run the checks on a native Windows machine or Windows CI runner if org policy allows. If CI is unavailable, document the manual
    Windows validation performed.
- **Estimate:** about 2–4 engineering days for setup changes, documentation and validation; app-only browser smoke testing should take
  hours and is not expected to require a port.

## B11 — Test tiers, full smoke gate and GitHub Actions (L)

- **Goal:** a quick test loop while developing, a full smoke gate run once before a PR (the `daz-dariamin` `smoke` pattern: named stages,
  profiles, result marker tied to the exact worktree), and GitHub Actions that run the same stages. Full design, stage inventory, area map,
  runner and workflow skeletons: [08-test-plan.md](08-test-plan.md). Read it before starting; this entry is the pick-up summary.
- **Why:** as of 2026-11-29 there are 299 unit tests, one Chromium e2e on the dev server, no CI, no pre-PR gate, and nothing that automatically
  enforces the AGENTS.md rules (bundle version bump, no network, privacy paths, sanitised content). `npm run verify` is about 25 s, but the web
  unit suite is slow only because `start.test.ts` takes 10 s of its 11 s.
- **Profiles (budgets):** `fast` (`npm run t`, changed files only, 10 s), `area` (30 s), `verify` (about 25 s, unchanged name and meaning,
  every PR in CI), `smoke` (`npm run smoke`, about 3 min: production build in Chromium, Firefox and WebKit, scale, a11y, guards,
  `./start`; **only before a PR, on the final tree**), weekly CI (smoke plus `npm audit`).
- **Where:** a Node/TS runner and inventory under `scripts/test/` (replaces [verify-all.sh](../scripts/verify-all.sh)), contract tests in
  [packages/core/tests](../packages/core/tests) and [apps/web/tests](../apps/web/tests), the Playwright specs and harness in
  [apps/web/e2e](../apps/web/e2e) and [playwright.config.ts](../apps/web/playwright.config.ts), and `.github/workflows/`.
- **Slices (details, exit evidence and order in the plan):**
  - **T0** baseline flake check (S) · **T1** minimal CI: `verify` + Chromium e2e (S) · **T2** runner, inventory, logs (M) · **T3** fast and
    area loops (M) · **T4** contracts and guards (M) · **T5** browser harness (M) · **T6** nine browser specs, one PR each (L) · **T7** scale and
    Firefox/WebKit (M) · **T8** `smoke`, `smoke:check`, `./smoke` (M) · **T9** weekly CI, Dependabot (S) · **T10** optional coverage (S).
- **Accept:** the plan's acceptance checklist; in short, `npm run t` under 10 s, a clean-tree `npm run smoke` passes and `smoke:check` ties it
  to that tree, each new guard is shown to fail once when the rule is broken, and `npm run verify` stays green throughout.
- **Blocked by:** `.github/workflows/**` is denied to Copilot by org content policy ([06-roadmap.md](06-roadmap.md), Phase 0), so you add the
  workflow files (T1, T9) from the skeletons in the plan. Everything else is unblocked.
- **Never in any profile or CI:** the live Gizmo steps (`export:login`, `export:recon`, `export:run`, `export:media`).
- **Open:** required status checks on a private repo (plan allowing), weekly versus daily schedule, a11y strictness, whether Firefox/WebKit
  may ever block a PR. Full list in the plan.

---

## Not code: your actions

- Send the Gizmo data request ([gizmo-data-request.md](gizmo-data-request.md)).
- Run `login` → `recon`, then implement the real `gizmo-v1` mapper from the redacted fixtures (needs your run).
- Run the export, `verify`, and commit `data/bundles/gizmo-export-<date>.json` (a commit needs your explicit approval).
- Import the real bundle into the app and study a session to confirm the Phase 1 acceptance criteria on real data.

## Not planned

Friends, leagues, XP, Monster Hunt, Gizmo Live, the Shop, public decks and sharing, mobile apps, accounts and sync. See
[01-product-scope.md](01-product-scope.md).
