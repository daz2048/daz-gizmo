# B11 — Test tiers and full smoke gate

**Status:** Partially done (T2–T4 merged in PR #6; T0 and T5 merged in PR #7; T6 first slice, `first-run` and `import-edge`, in PR #9; second slice, `security`, in PR #10; third slice, `migration`, in PR #11; fourth slice, `study-keyboard`, in PR #15; fifth slice, `search`, in PR #21; the other three T6 specs, T7, T8 and T10 remain) · **Priority:** P1 · **Size:** L · **Depends on:** none · **Related:** [B17](../to-do/B17-github-actions-ci.md), [B10](../to-do/B10-native-windows-support.md), [B12](../to-do/B12-automatic-backups-and-restore-safety.md)

- **Goal:** a quick test loop while developing and a full smoke gate run once before a PR (the `daz-dariamin` `smoke` pattern: named
  stages, profiles and a result marker tied to the exact worktree). GitHub Actions consume the same inventory in
  [B17](../to-do/B17-github-actions-ci.md). Full design, stage inventory and area map: [08-test-plan.md](../../docs/08-test-plan.md). Read it
  before starting; this entry is the pick-up summary.
- **Why:** as of 2026-11-29 there are 299 unit tests, one Chromium e2e on the dev server, no CI, no pre-PR gate, and nothing that automatically
  enforces the AGENTS.md rules (bundle version bump, no network, privacy paths, sanitised content). `npm run verify` is about 25 s, but the web
  unit suite is slow only because `start.test.ts` takes 10 s of its 11 s.
- **Profiles (budgets):** `fast` (`npm run t`, changed files only, 10 s), `area` (30 s), `verify` (about 25 s, unchanged name and meaning,
  run by B17 on every PR), `smoke` (`npm run smoke`, about 3 min: production build in Chromium, Firefox and WebKit, scale, a11y, guards,
  `./start-gizmo.sh`; **only before a PR, on the final tree**), weekly CI (smoke plus `npm audit`).
- **Where:** a Node/TS runner and inventory under `scripts/test/` (the retired `scripts/verify-all.sh`), contract tests in
  [packages/core/tests](../../packages/core/tests) and [apps/web/tests](../../apps/web/tests), the Playwright specs and harness in
  [apps/web/e2e](../../apps/web/e2e) and [playwright.config.ts](../../apps/web/playwright.config.ts). Workflow YAML belongs to B17.
- **Slices (details, exit evidence and order in the plan):**
  - **T0** baseline flake check (S; PR #7, merged, no flake in 10 runs) · **T2** runner, inventory, logs (M; PR #6, merged) · **T3** fast and area loops (M; PR #6, merged) · **T4**
    contracts and guards (M; PR #6, merged) · **T5** browser harness (M; PR #7, merged) · **T6** nine browser specs, one PR each (L; `first-run`, `import-edge`, `security`, `migration`, `study-keyboard` and `search` done, three left: `persistence`, `rescue-to-app`, `a11y`) · **T7** scale and
    Firefox/WebKit (M) · **T8** `smoke`, `smoke:check`, `./smoke` (M) · **T10** optional coverage (S).
  - T1 and T9 are now [B17](../to-do/B17-github-actions-ci.md). Their old IDs remain in the test plan so plans and links stay stable.
- **Accept:** the plan's acceptance checklist; in short, `npm run t` under 10 s, a clean-tree `npm run smoke` passes and `smoke:check` ties it
  to that tree, each new guard is shown to fail once when the rule is broken, and `npm run verify` stays green throughout.
- **Blocked by:** nothing. Workflow files are tracked separately in B17 because they are denied to Copilot by org content policy.
- **Never in any profile or CI:** the live Gizmo steps (`export:login`, `export:recon`, `export:run`, `export:media`).
- **Open:** a11y strictness and whether Firefox/WebKit may ever block a PR. B17 owns required checks and the weekly-versus-daily decision.
- **Hooks for later items:** [B12](../to-do/B12-automatic-backups-and-restore-safety.md) adds backup-folder e2e specs on the T5 harness and relies on the
  `guard.data-valid` stage (T4) for tracked backups; a small guard that keeps the [backlog index](../README.md) in step with the folders can
  join T4.
