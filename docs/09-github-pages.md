# 09 — Publishing on GitHub Pages

Julia Studyfox is a static site (no server), so it can be hosted on GitHub Pages for anyone to use. Each visitor's cards stay in their own browser
(IndexedDB); the host never sees them.

Planned address: **https://daz2048.github.io/julia-studyfox/** (not live yet, see [Status](#status-ready-not-yet-published))

## How the build adapts

- `VITE_BASE` sets the address the app is served under. It is `/` by default (local use, `./start-gizmo.sh`, tests) and `/julia-studyfox/` for Pages.
  [vite.config.ts](../apps/web/vite.config.ts) passes it to Vite as `base`; [App.tsx](../apps/web/src/App.tsx) gives the router the same `basename`.
- GitHub Pages answers an unknown address with its 404 page. The build copies `index.html` to `404.html`, so a deep link such as
  `/julia-studyfox/coming-soon/social`, or a reload on any page, loads the app, which then shows the right screen.
- Stored data is per origin (`daz2048.github.io`), not per path: the app on Pages has its own database, separate from the one on `localhost:5173`.
  Move cards between them with Export backup and Restore (Settings).
- [e2e/pages.spec.ts](../apps/web/e2e/pages.spec.ts) builds with `VITE_BASE=/julia-studyfox/`, serves it with Pages' 404 behaviour and checks the
  sub-address, the deep link, a reload and the logo. It runs in `npm run t -- --area pages --e2e` and in the smoke profile.

## Status: ready, not yet published

The build, the 404 fallback and the workflow file are done and tested. Publishing has **not** happened, on purpose, because of one open decision:

- Pull request #12 added `imports_gizmo_ai/` (Gizmo-derived deck snapshots and media, about 34 MB) and the built-in Public decks catalogue to this repository.
  GitHub keeps a read-only `refs/pull/<n>/head` for every pull request, and those refs cannot be deleted by the repository owner. Making **this**
  repository public would therefore expose that content, even after rewriting branch history.
- The built site also contains the generated catalogue chunks, so any Pages site built from `main` serves Gizmo-derived deck content to the public.

Choose one before publishing:

1. **A new, clean public repository** (recommended): create `daz2048/julia-studyfox` from a single squashed commit of `main` **without** `imports_gizmo_ai/`,
   `apps/web/src/features/publicDecks/catalog.generated.ts` and the Public decks page (or with the page showing "coming soon"). This repository stays
   private. The history, PR refs and any personal data never leave it.
2. **Publish with the catalogue**: only if you are sure you may redistribute that Gizmo content. Then the one-time setup below applies to the existing repository.

## One-time setup (repository owner)

1. **Make the repository public** (Settings → General → Danger zone) once the decision above is made and the content of the repository (and of its pull
   request refs) has been checked.
2. **Turn on Pages**: Settings → Pages → Build and deployment → Source: **GitHub Actions** (or run
   `gh api -X POST repos/daz2048/julia-studyfox/pages -f build_type=workflow`).
3. **Add the workflow**: copy [deploy/pages.yml](deploy/pages.yml) to `.github/workflows/pages.yml` and push to `main`. (It is kept here because the
   organisation policy blocks Copilot from writing workflow files.) The first run publishes the site; later pushes to `main` update it.
4. If the repository name is not `julia-studyfox`, set `VITE_BASE` accordingly (the workflow derives it from the repository name) and update `REPO_URL`
   in [project.ts](../apps/web/src/lib/project.ts), which the "in progress" pages link to.

To publish by hand without Actions, build with `VITE_BASE=/julia-studyfox/ npm run build -w @julia-studyfox/web` and publish `apps/web/dist` to a `gh-pages`
branch, then choose that branch as the Pages source.

## What a public site must not contain

No `data/` content, no personal backups or exports, no `.env`, no browser profile. They are ignored or never committed, and `guard.privacy-paths`,
`guard.secrets` and `guard.no-network-dist` in `npm run verify` check the repository and the build. For a public repository, also keep
`data/bundles` and `data/backups` untracked (they hold your cards and study history) and decide about `imports_gizmo_ai/` as above.

The site makes no network request of its own: the "Suggest this on GitHub" buttons are ordinary links that open GitHub in a new tab.

## Audit before this was written (2026-11-30)

- All branches and commits pushed before PR #12: no tracked data, no secrets (the secret patterns matched only two synthetic test strings), no large
  binaries except those added by PR #12.
- The author name and the GitHub no-reply address appear in every commit; that is normal for a public repository but worth knowing.
- The exporter and its fixtures are still in the repository. It is a read-only tool for backing up your own cards; Gizmo's terms forbid automated
  copying, so decide whether a public repository should carry it.
