# 09 — Publishing on GitHub Pages

Julia Studyfox is a static site (no server), so it can be hosted on GitHub Pages for anyone to use. Each visitor's cards stay in their own browser
(IndexedDB); the host never sees them.

Public address: **https://daz2048.github.io/daz-gizmo/**

## How the build adapts

- `VITE_BASE` sets the address the app is served under. It is `/` by default (local use, `./start-gizmo.sh`, tests) and `/daz-gizmo/` for Pages.
  [vite.config.ts](../apps/web/vite.config.ts) passes it to Vite as `base`; [App.tsx](../apps/web/src/App.tsx) gives the router the same `basename`.
- GitHub Pages answers an unknown address with its 404 page. The build copies `index.html` to `404.html`, so a deep link such as
  `/daz-gizmo/coming-soon/social`, or a reload on any page, loads the app, which then shows the right screen.
- Stored data is per origin (`daz2048.github.io`), not per path: the app on Pages has its own database, separate from the one on `localhost:5173`.
  Move cards between them with Export backup and Restore (Settings).
- [e2e/pages.spec.ts](../apps/web/e2e/pages.spec.ts) builds with `VITE_BASE=/daz-gizmo/`, serves it with Pages' 404 behaviour and checks the
  sub-address, the deep link, a reload and the logo. It runs in `npm run t -- --area pages --e2e` and in the smoke profile.

## Status: published from `gh-pages`

The repository is public and the built site is published from the root of the `gh-pages` branch. `main` remains the source-code branch; it does not need a
root `index.html`. Vite builds the deployable `index.html`, `404.html`, assets and catalogue into `apps/web/dist`.

Publication includes the generated Public decks catalogue from `main`. This is the chosen publication mode for the existing repository; the catalogue
is part of both the repository and the deployed site.

## Publishing an update by hand

1. Build and test `main`:

   ```bash
   npm run verify
   VITE_BASE=/daz-gizmo/ npm run build -w @julia-studyfox/web
   ```

2. Replace the contents of the `gh-pages` branch with `apps/web/dist` and push it.
3. Keep Pages configured with **Deploy from a branch**, branch `gh-pages`, folder `/ (root)`.

As an alternative, [deploy/pages.yml](deploy/pages.yml) is a ready-to-copy Actions workflow. It is kept outside `.github/workflows/` because the organisation
policy blocks Copilot from writing workflow files. Once a maintainer adds it there and switches Pages to **GitHub Actions**, pushes to `main` will publish
automatically.

## What a public site must not contain

No `data/` content, no personal backups or exports, no `.env`, no browser profile. They are ignored or never committed, and `guard.privacy-paths`,
`guard.secrets` and `guard.no-network-dist` in `npm run verify` check the repository and the build. For a public repository, also keep
`data/bundles` and `data/backups` untracked (they hold your cards and study history). Review `imports_gizmo_ai/` whenever a new public snapshot is added.

The site makes no network request of its own: the "Suggest this on GitHub" buttons are ordinary links that open GitHub in a new tab.

## Audit before this was written (2026-11-30)

- All branches and commits pushed before PR #12: no tracked data, no secrets (the secret patterns matched only two synthetic test strings), no large
  binaries except those added by PR #12.
- The author name and the GitHub no-reply address appear in every commit; that is normal for a public repository but worth knowing.
- The exporter and its fixtures are still in the repository. It is a read-only tool for backing up your own cards; Gizmo's terms forbid automated
  copying, so decide whether a public repository should carry it.
