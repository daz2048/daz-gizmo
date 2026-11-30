# AGENTS.md — conventions for AI agents and contributors

## Project

Private, single-user, browser-only flashcard app + Gizmo rescue tool. See `README.md` and `docs/`.

## Stack and commands

- npm workspaces: `apps/*`, `packages/*`, `tools/*`. Node 26 (`.nvmrc`), TypeScript `~6.0` strict, ESM, `.ts` import extensions allowed.
- TypeScript is pinned to 6.0.x because `typescript-eslint` does not support 7 yet (see ADR 0005).
- `npm run verify` runs every stage in [scripts/test/inventory.ts](scripts/test/inventory.ts): format, lint, typecheck, docs links, unit tests,
  contracts (bundle schema, Dexie upgrades), guards (privacy paths, secrets, bundle data, no network, bundle size), build. It must pass before work is
  considered done. `npm run verify -- --list` shows the stages; a failure prints the log tail and rerun commands.
- While developing use `npm run t` (changed files, about 10 s) or `npm run t -- --area <name>`. Both are PARTIAL: never evidence that work is done.
- Unit tests: Vitest. E2E: Playwright (`apps/web/e2e`). Run the smallest relevant command while developing.
- `./start-gizmo.sh` runs the app and offers the versioned `./bootstrap` check when development tooling is missing or stale; `./bootstrap`
  installs app dependencies and every Playwright browser by default. Both scripts share `scripts/lib/setup.sh`.
- Format with Prettier (`npm run format`); lint with ESLint (`npm run lint`).

## Architecture rules

- `packages/core` is framework-free and the single source of truth for schemas. The `ExportBundle` zod schema is the contract between
  the exporter and the app, and is also the app's backup format. Change it only with a version bump and a migration (the `contract.bundle-schema`
  stage fails on a schema change without one).
- The app is browser-only. No server, no network calls except the optional future BYOK AI provider. One dev-only exception: under `./start-gizmo.sh` the
  app listens to the local `127.0.0.1` dev service (restart notices, new card files); it is absent from production builds and tests.
- Rich text is Markdown with `==highlight==` spans, `$LaTeX$` and `![](media:<sha256>)` images. Content comes from a third party: always sanitise rendered HTML.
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
