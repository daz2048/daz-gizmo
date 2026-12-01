# B17 — GitHub Actions CI

**Status:** Partially done (A1 in PR #36; A2 remains) · **Priority:** P1 · **Size:** S–M (two slices) · **Depends on:** A2 on [B11](B11-test-tiers-and-full-smoke-gate.md) T7–T8 · **Related:** [B11](B11-test-tiers-and-full-smoke-gate.md)

- **Goal:** run the repository's test inventory on GitHub Actions without creating a second CI-only command path: `npm run verify` and
  Chromium e2e on every PR, then the full smoke profile plus dependency audit on a weekly schedule.
- **Why:** CI is the backstop for a private, single-user app whose core promise is not losing data. It must enforce the same contracts and
  privacy guards that local development uses, while keeping the live Gizmo workflows manual.
- **Where:** `.github/workflows/ci.yml`, `.github/workflows/nightly.yml` and optional `.github/dependabot.yml`. The commands, stage
  inventory, workflow hardening rules and pinned action SHAs live in the
  [GitHub Actions section of 08-test-plan.md](../../docs/08-test-plan.md#github-actions-plan).
- **Slices:**
  - **A1 / test-plan T1: minimal PR CI (S). Done in PR #36.** Add `ci.yml` with a `verify` job (`npm ci`, `npm run verify`) and a Chromium `e2e` job
    (`npm ci`, install Chromium, build, `npm run test:e2e -- --project=chromium` with `CI=true`). Upload the Playwright report only on failure.
    Use the pinned SHAs, `contents: read`, `pull_request` (never `pull_request_target`), `persist-credentials: false`, concurrency and
    per-job timeouts from the plan. After the first green run, make `verify` and `e2e` required checks if the GitHub plan allows it.
  - **A2 / test-plan T9: weekly CI and maintenance (S–M).** Once B11 T7–T8 land, add `nightly.yml` for the full `smoke -- --profile nightly`
    run, Firefox/WebKit, scale, and `npm audit --omit=dev --audit-level=high`. Add Dependabot for npm and GitHub Actions if still wanted,
    then document the audit-finding path. Promote Firefox/WebKit to a required PR check only if they become stable and remain useful.
- **Accept — A1:** a real PR has green `verify` and `e2e` checks; one deliberately broken commit fails the intended check; a failed Playwright
  run uploads a synthetic-only HTML report/traces; no artifact contains `data/`; both jobs use Node from `.nvmrc` and need no secrets.
- **Accept — A2:** a manual `workflow_dispatch` run and the first weekly run are green; high-severity production audit findings have an
  actionable path; Dependabot updates are grouped and action references stay pinned to full SHAs.
- **Minutes budget:** every workflow must stay within GitHub's free minutes and never crowd out the Pages deploy on merge. CI runs on PRs only
  (not drafts, not on `push` to `main`), cancels superseded runs and runs `e2e` only after `verify` passes; keep A2 weekly, not daily. Rules and
  `npm run actions:usage`: [GitHub Actions minutes](../../docs/09-github-pages.md#github-actions-minutes).
- **Workflow files:** `.github/workflows/**` was once denied to Copilot by org content policy; since the move to `daz2048/studyfox` it can be
  edited. If an edit is denied again, add the file by hand rather than working around the policy.
- **Never automate:** `export:login`, `export:recon`, `export:run` or `export:media`. They need the user's headed Gizmo session and remain
  manual by design.
- **Open:** whether the private GitHub plan allows required checks, weekly versus daily scheduling, and whether Firefox/WebKit should ever
  block a PR.
- **Hand-off:** A2 can copy the setup steps of [ci.yml](../../.github/workflows/ci.yml); its action SHAs were resolved on 2026-11-30, so
  re-resolve them if A2 is added much later.

## Progress log

- **2026-12-01, A1 (PR #36):** `ci.yml` with `verify` and `e2e` (Chromium and mobile projects against `vite preview`, report on failure only,
  kept 7 days). Required checks are not set yet: decide after the first green runs.
