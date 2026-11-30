# 09 — Publishing on GitHub Pages

Julia Studyfox is a static site (no server), so it can be hosted on GitHub Pages for anyone to use. Each visitor's cards stay in their own browser
(IndexedDB); the host never sees them.

Live address: **https://daz2048.github.io/julia-studyfox/**

## How the build adapts

- `VITE_BASE` sets the address the app is served under. It is `/` by default (local use, `./start`, tests) and `/julia-studyfox/` for Pages.
  [vite.config.ts](../apps/web/vite.config.ts) passes it to Vite as `base`; [App.tsx](../apps/web/src/App.tsx) gives the router the same `basename`.
- GitHub Pages answers an unknown address with its 404 page. The build copies `index.html` to `404.html`, so a deep link such as
  `/julia-studyfox/coming-soon/social`, or a reload on any page, loads the app, which then shows the right screen.
- Stored data is per origin (`daz2048.github.io`), not per path: the app on Pages has its own database, separate from the one on `localhost:5173`.
  Move cards between them with Export backup and Restore (Settings).
- [e2e/pages.spec.ts](../apps/web/e2e/pages.spec.ts) builds with `VITE_BASE=/julia-studyfox/`, serves it with Pages' 404 behaviour and checks the
  sub-address, the deep link, a reload and the logo. It runs in `npm run t -- --area pages --e2e` and in the smoke profile.

## One-time setup (repository owner)

1. **Make the repository public** (Settings → General → Danger zone), after checking that history holds nothing private. The audit that was run before
   this repository was published is in the [progress log](#progress-log).
2. **Turn on Pages**: Settings → Pages → Build and deployment → Source: **GitHub Actions** (or run
   `gh api -X POST repos/daz2048/julia-studyfox/pages -f build_type=workflow`).
3. **Add the workflow**: copy [deploy/pages.yml](deploy/pages.yml) to `.github/workflows/pages.yml` and push to `main`. (It is kept here because the
   organisation policy blocks Copilot from writing workflow files.) The first run publishes the site; later pushes to `main` update it.

To publish by hand without Actions, build with `VITE_BASE=/julia-studyfox/ npm run build -w @julia-studyfox/web` and publish `apps/web/dist` to a `gh-pages`
branch, then choose that branch as the Pages source.

## What is, and is not, published

Only the built app is published: no `data/`, no Gizmo exports, no `imports_gizmo_ai/`. Those folders are ignored or never committed; the
`guard.privacy-paths`, `guard.secrets` and `guard.no-network-dist` stages in `npm run verify` check the repository and the build.

The site makes no network request of its own: the "Suggest this on GitHub" buttons are ordinary links that open GitHub in a new tab.

## Progress log

### 2026-11-30: published with the Studyfox look

- The repository was renamed to `julia-studyfox`, audited and made public; Pages was enabled with the **GitHub Actions** source. See the pull request
  that added this page for the audit details (secret scan of all pushed history, review of tracked fixtures, and confirmation that no Gizmo-owned
  content is in pushed history).
