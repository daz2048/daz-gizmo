# AGENTS.md — conventions for AI agents and contributors

## Project

Julia Studyfox: a single-user, browser-only flashcard app (hosted on GitHub Pages, see `docs/09-github-pages.md`) plus a Gizmo rescue tool. The name "Gizmo" always means the third-party product. See `README.md` and `docs/`.

## Stack and commands

- npm workspaces: `apps/*`, `packages/*`, `tools/*`. Node 26 (`.nvmrc`), TypeScript `~6.0` strict, ESM, `.ts` import extensions allowed.
- TypeScript is pinned to 6.0.x because `typescript-eslint` does not support 7 yet (see ADR 0005).
- `npm run verify` runs every stage in [scripts/test/inventory.ts](scripts/test/inventory.ts): format, lint, typecheck, docs links, unit tests,
  contracts (bundle schema, Dexie upgrades), guards (privacy paths, secrets, bundle data, no network, bundle size), build. It must pass before work is
  considered done. `npm run verify -- --list` shows the stages; a failure prints the log tail and rerun commands.
- Before a PR, run `npm run smoke` locally on the final tree. It adds coverage floors, the production-preview browser suite in
  Chromium/mobile/Firefox/WebKit, and the real one-command start check. It is deliberately not scheduled in GitHub Actions, to conserve the
  free tier. `npm run smoke:check` succeeds only while the successful evidence matches the exact worktree.
- While developing use `npm run t` (changed files, about 10 s) or `npm run t -- --area <name>`. Both are PARTIAL: never evidence that work is done.
- Unit tests: Vitest. E2E: Playwright (`apps/web/e2e`); specs tagged `@mobile` run in the Pixel 7 `mobile` project, all others on desktop Chrome. Run the smallest relevant command while developing. Service workers are blocked by default so mocks and the network guard remain hermetic; only the dedicated offline test opts in.
- `./start-gizmo.sh` runs the app and offers the versioned `./bootstrap` check when development tooling is missing or stale; `./bootstrap`
  installs app dependencies and every Playwright browser by default. Both scripts share `scripts/lib/setup.sh`.
- Format with Prettier (`npm run format`); lint with ESLint (`npm run lint`).
- Releases: every PR bumps the root `package.json` version by one minor step and adds a user-facing entry at the top of
  [CHANGELOG.md](CHANGELOG.md) (`## 0.N.0 — Title`, then `_yyyy-mm-dd · PR #n_` and bullets). The app shows it on its Release notes
  page; `releaseNotes.test.tsx` fails when the two disagree.

## Architecture rules

- `packages/core` is framework-free and the single source of truth for schemas. The `ExportBundle` zod schema is the contract between
  the exporter and the app, and is also the app's backup format. Change it only with a version bump and a migration (the `contract.bundle-schema`
  stage fails on a schema change without one).
- The app is browser-only by default. No server of our own; no network calls except the optional future BYOK AI provider, live weather (ADR 0008: three named hosts, on by default with a one-time IP lookup and a switch to turn it off, only `apps/web/src/features/weather/http.ts` may call the network, guarded) and, once built, the opt-in Social feature (ADR 0010, proposed: self-hosted Node/PostgreSQL VM, off by default, only `apps/web/src/features/social/http.ts` may call one configured HTTPS API origin, and no cards leave the device unless published). Two more exceptions: the offline service worker (`apps/web/sw/sw.js`) answers same-origin GETs from its cache and the network (the guard allows only its marked line); and one dev-only exception: under `./start-gizmo.sh` the
  app listens to the local `127.0.0.1` dev service (restart notices, new card files); it is absent from production builds and tests.
- Rich text is Markdown with `==highlight==` spans, `$LaTeX$` and `![](media:<sha256>)` images. Content comes from a third party: always sanitise rendered HTML.
- Appearance: `<html data-theme>` is set by `features/theme` (default light; dark; match my device). Tailwind's `dark:` variant follows that attribute, never `prefers-color-scheme` directly, so do not add a `@media (prefers-color-scheme)` rule.
- Palettes, background and scenery: `features/appearance` sets `<html data-palette>` and `data-background`; a palette is a block in `styles/palettes.css` that re-tints Tailwind's `slate` and `indigo` variables (keep it in step with `appearance/palettes.ts`). `features/scenery` sets `data-scene`, `data-sky-stage`, `data-motion`, `data-paused` and the `--sky-*` variables; nothing else reads the raw settings. Appearance and the weather place are device preferences in `localStorage` (`julia-studyfox.appearance`, `julia-studyfox.weather`), never in IndexedDB or the `ExportBundle`.
- Interface text is translated (English default; fr, pl, es, de, uk): every user-visible string is a typed i18next key in `apps/web/src/i18n/locales/<lang>/<namespace>.json`, never a literal in JSX; see `docs/10-i18n.md`. Use whole sentences with named `{{values}}` and plural keys (`_one`, `_few`, `_many`, `_other`), never `+` concatenation, and format dates and numbers through `lib/format.ts`. Text that must stay English so a wrong language can be undone lives in `i18n/fixedEnglish.ts`. The choice is device-only (`julia-studyfox.language` in `localStorage`, never in Dexie or the bundle); do not add browser-language detection. `contract.i18n` checks every language file against English.
- Anything the UI shows that is not built links to `/coming-soon/<slug>` through `features/comingSoon/features.ts`; do not add dead buttons, and delete the entry when the feature is built.
- Hosting is static (GitHub Pages under `/studyfox/`): use `import.meta.env.BASE_URL` for asset URLs and keep `VITE_BASE` working (`e2e/pages.spec.ts`).
- Names kept on purpose from before the rename, because they are data contracts: the IndexedDB database `daz-gizmo`, the schema ids `daz-gizmo/bundle`, `daz-gizmo/public-deck-catalog` and `daz-gizmo/gizmo-import-snapshot`, the id-hash prefix `daz-gizmo/` in the exporter and the `daz-gizmo.dismissedDataNotices` key. Renaming any of them would orphan existing data or invalidate generated files.
- IndexedDB schema changes need a new Dexie `version(n)` plus a migration test (`contract.dexie-upgrade` checks every version generically; a new table needs a sample row there).

## Privacy and safety

- `data/raw/`, `data/media/`, `data/.browser-profile/` are **never committed** (the browser profile contains live Gizmo session cookies).
- `imports_gizmo_ai/` contains dated deck-owned source snapshots and generated public `ExportBundle`
  catalog files. It must never contain account/profile/social data, request headers, cookies or tokens.
- Never write or print tokens, cookies, auth headers or personal data to files, logs or docs. `tools/gizmo-export/src/redact.ts` is mandatory for anything persisted.
- Never commit or push without explicit user authorisation.

## Scraper guardrails (tools/gizmo-export)

Read-only (GET), single-threaded, jittered throttle, own decks only, stop on 429/403/captcha, never click mutating or AI controls.
Do not invent Gizmo endpoints or field names: discover them via `recon` and keep them in config/fixtures.
Gizmo's terms forbid automated copying; this tool exists only to back up the user's own content and is run at the user's discretion.

## Testing notes

- Tests must not hit the network or launch a real browser, except Playwright e2e against the local app.
- Playwright specs import `test` and `expect` from `apps/web/e2e/support/test.ts`, never from `@playwright/test`: it fails any test that makes a
  non-same-origin request or logs a console error. `E2E_TARGET=preview` runs them against the production build.
- Fixtures contain synthetic data only.
