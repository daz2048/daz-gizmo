# 09 — Publishing on GitHub Pages

Julia Studyfox is a static site (no server), so it can be hosted on GitHub Pages for anyone to use. Each visitor's cards stay in their own browser
(IndexedDB); the host never sees them.

Public address: **https://daz2048.github.io/studyfox/**

## How the build adapts

- `VITE_BASE` sets the address the app is served under. It is `/` by default (local use, `./start-gizmo.sh`, tests) and `/studyfox/` for Pages.
  [vite.config.ts](../apps/web/vite.config.ts) passes it to Vite as `base`; [App.tsx](../apps/web/src/App.tsx) gives the router the same `basename`.
- GitHub Pages answers an unknown address with its 404 page. The build copies `index.html` to `404.html`, so a deep link such as
  `/studyfox/coming-soon/social`, or a reload on any page, loads the app, which then shows the right screen.
- Stored data is per origin (`daz2048.github.io`), not per path: the app on Pages has its own database, separate from the one on `localhost:5173`.
  Move cards between them with Export backup and Restore (Settings).
- [e2e/pages.spec.ts](../apps/web/e2e/pages.spec.ts) builds with `VITE_BASE=/studyfox/`, serves it with Pages' 404 behaviour and checks the
  sub-address, the deep link, a reload and the logo. It runs in `npm run t -- --area pages --e2e` and in the smoke profile.

## Publishing

The repository is public and the built site is published from the root of the `gh-pages` branch. `main` remains the source-code branch; it does not need a
root `index.html`. Vite builds the deployable `index.html`, `404.html`, assets and catalogue into `apps/web/dist`.

Publication includes the generated Public decks catalogue from `main`. This is the chosen publication mode for the existing repository; the catalogue
is part of both the repository and the deployed site.

The current `gh-pages` branch was built for the old `/daz-gizmo/` address, so it must be replaced with a build for `/studyfox/`.
The rename alone does not rebuild the site. Until automatic publishing is activated, pushes to `main` do not update Pages.

### Activate automatic publishing

The ready-to-copy [deploy/pages.yml](deploy/pages.yml) workflow builds and verifies the app, then deploys it on every push to `main`.
It derives `VITE_BASE` from the repository name and also supports a manual run. It is kept outside `.github/workflows/` because the organisation
policy blocks Copilot from writing workflow files. A maintainer needs to:

1. Copy the template to `.github/workflows/pages.yml` on the default branch and review its pinned action versions.
2. In GitHub repository **Settings → Pages**, change **Build and deployment → Source** to **GitHub Actions**.
3. In **Actions → Pages**, run the workflow on `main` (or push a new commit to `main`). Approve the `github-pages` environment if required.
4. Check the deployment succeeds and open the public address and a deep link. Future pushes to `main` then deploy automatically.

Switching the Pages source or merging the template alone does not publish a new build; the workflow must run successfully.

### Publish an update by hand

1. Build and test `main`:

   ```bash
   npm run verify
   VITE_BASE=/studyfox/ npm run build -w @julia-studyfox/web
   ```

2. Replace the contents of the `gh-pages` branch with `apps/web/dist` and push it.
3. Keep Pages configured with **Deploy from a branch**, branch `gh-pages`, folder `/ (root)`.

This branch-based method only applies while Pages uses **Deploy from a branch**. After publication, check the public address and a deep link.

### Moving from the old address

The new path has the same origin, so the existing IndexedDB and localStorage remain available in the same browser profile. The database and backup
identifiers have not changed. Do not clear site data to fix the old page: that can delete your cards. Once the new site is published, open the new
address directly and check your cards; restore a backup if you are using another browser profile or device.

Service-worker and installed-app scopes include the path. An app installed from the old address can still open that old address; install the app
again from `/studyfox/` and use the new shortcut. If removing an old shortcut, avoid any option that clears the site's data.

## Phones: install and offline

- **Install.** [manifest.webmanifest](../apps/web/public/manifest.webmanifest) uses relative `start_url`, `scope` and icon paths, so it is valid
  under `/` and `/studyfox/` alike. On iPhone use Share, then Add to Home Screen; on Android use the browser menu, then Install app. An installed app
  is far less likely to have its data cleared by the phone; installing also asks for persistent storage. Icons in `public/icons/` were rendered
  from [favicon.svg](../apps/web/public/favicon.svg) (the maskable one has extra padding so the fox survives round masks).
- **Offline.** The `offlineWorker` plugin in [vite.config.ts](../apps/web/vite.config.ts) emits `sw.js` from [sw/sw.js](../apps/web/sw/sw.js) with a
  precache list: every emitted file except the lazily loaded public-deck JSON and the legacy KaTeX font formats, plus `public/`. Those catalogue files
  are cached the first time they are opened. The cache name carries a hash of the build, so each deploy installs a new worker.
- **Updates.** A new worker waits; the app shows "A new version is ready" with a Reload button, which asks the worker to take over and reloads.
  Cards are in IndexedDB and are never touched by it.
- **Only production builds register it** (`import.meta.env.PROD`), so `./start-gizmo.sh` and the dev e2e keep seeing fresh code. To remove a bad
  worker, publish a build whose `sw.js` unregisters itself, then revert.
- **Data is per origin**, so a phone starts empty: use Home import, Public decks, or Restore a backup made on the PC. There is no sync.
- [e2e/pages.spec.ts](../apps/web/e2e/pages.spec.ts) proves the worker under the sub-address: after one visit the app opens, reloads and navigates
  with the network off. [e2e/mobile.spec.ts](../apps/web/e2e/mobile.spec.ts) covers the phone layout and the manifest.

## What a public site must not contain

No `data/` content, no personal backups or exports, no `.env`, no browser profile. They are ignored or never committed, and `guard.privacy-paths`,
`guard.secrets` and `guard.no-network-dist` in `npm run verify` check the repository and the build. For a public repository, also keep
`data/bundles` and `data/backups` untracked (they hold your cards and study history). Review `imports_gizmo_ai/` whenever a new public snapshot is added.

The site makes no network request of its own (its service worker only serves same-origin files from the cache): the "Suggest this on GitHub" buttons are ordinary links that open GitHub in a new tab.

## Audit before this was written (2026-11-30)

- All branches and commits pushed before PR #12: no tracked data, no secrets (the secret patterns matched only two synthetic test strings), no large
  binaries except those added by PR #12.
- The author name and the GitHub no-reply address appear in every commit; that is normal for a public repository but worth knowing.
- The exporter and its fixtures are still in the repository. It is a read-only tool for backing up your own cards; Gizmo's terms forbid automated
  copying, so decide whether a public repository should carry it.
