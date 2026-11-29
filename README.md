# daz-gizmo

A **private, single-user, PC-web-only** flashcard app that reproduces the useful core of
[gizmo.ai](https://gizmo.ai) (highlight-driven quizzing + spaced repetition), plus a tool to **rescue the
2000+ custom cards** currently locked inside Gizmo, which has no data export.

- Browser-only: React + IndexedDB, **no server, no accounts, no sync, no friends**.
- Your cards live in your browser profile, so **backups are a first-class feature** (see [Backups](#backups)).
- Everything is plain TypeScript in an npm-workspaces monorepo.

## Repo layout

```
apps/web/              the app (Vite + React + Dexie)
packages/core/         framework-free domain logic shared by app and tools (schemas, content, questions, FSRS)
tools/gizmo-export/    Node + Playwright CLI that backs up YOUR cards from gizmo.ai into an ExportBundle JSON
docs/                  plan, architecture, data model, ADRs, recon notes
data/                  your private content (bundles + backups tracked as text; raw/media/profile ignored)
scripts/               verify-all.sh
```

Start with [docs/README.md](docs/README.md).

## Quick start

```bash
nvm use            # Node 26 (.nvmrc)
npm install
npm run dev        # http://localhost:5173  (fixed port on purpose: a different origin = a different, empty database)
npm run verify     # format:check, lint, typecheck, test, build
npm run test:e2e   # Playwright (run `npx playwright install chromium` once)
```

## Rescuing your Gizmo cards

Read [docs/05-gizmo-rescue.md](docs/05-gizmo-rescue.md) first. In short:

```bash
npm run export:login      # log in to Gizmo yourself in the opened browser
npm run export:recon      # browse My Decks; records response SHAPES (no content) to learn the API
npm run export:run        # capture raw responses (assisted: you open each deck)
npm run export:media      # download images
npm run export:normalize  # raw -> data/bundles/gizmo-export-<date>.json
npm run export:verify     # counts, schema, integrity
```

Also send Gizmo the data-access request in [docs/gizmo-data-request.md](docs/gizmo-data-request.md).

## Backups

IndexedDB can be wiped by "clear site data", a profile reset or a different origin. The app therefore has
**Settings → Export backup / Restore** (schema-versioned JSON, same format as the Gizmo bundle) and warns when
the last backup is older than 7 days. Keep backups in `data/backups/` (committed to this private repo, text only).
Images are not in git: they live in IndexedDB and in `data/media/` (gitignored), so include that folder in your
normal machine backup.

## Status

See [docs/06-roadmap.md](docs/06-roadmap.md).
