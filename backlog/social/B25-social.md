# B25 — Social: friends, feed, leagues, groups, shared decks and challenges

**Status:** To do (phase 0 decision drafted; local sharing slice implemented in the current worktree) ·
**Priority:** P3 · **Size:** L (epic) · **Depends on:** [ADR 0010](../../docs/adr/0010-optional-social-self-hosted.md)
accepted plus a domain, backup destination, moderation owner and legal decision · **Related:**
[B24](../partially-done/B24-gizmo-gamification.md), [B19](../to-do/B19-coming-soon-triage.md),
[B18](../to-do/B18-offline-awareness.md)

## Why

The home screen has Social, Study groups, Classmates, Challenge a friend and Join game placeholders. The
feature should reproduce a useful subset of Gizmo's motivation and collaboration without turning the
private flashcard app into a server-dependent product.

The original Supabase proposal was replaced by a self-hosted Node/PostgreSQL service on the user's
Oracle ARM VM. Git holds code, contracts, SQL migrations and deployment definitions. Runtime user records
and database backups do not belong in Git.

## Architecture rules

- The local app and public-deck catalogue behave exactly as before while Social is disabled.
- `features/social/` is lazy, opt-in and the only web source that calls the API through
  `features/social/http.ts`.
- No Dexie or `ExportBundle` change is planned. Sessions are server-side; the browser gets an opaque
  HttpOnly, Secure cookie.
- GitHub OAuth is exchanged only on the VM. The API requests no repository scope and does not persist the
  GitHub access token.
- Cards, card IDs, schedule, review logs, gem ledger, backups and settings never leave the device by
  default. Published decks and daily aggregates are explicit, separate actions.
- Shared DTOs and the text-only published-deck contract live in `packages/core`.
- No chat/DMs. Block, mute and report exist before friend discovery or public content.
- The service is one Node process, one PostgreSQL instance and Caddy under systemd. No Redis, queue or
  horizontally shared WebSocket state in v1.
- The Pages app and API use custom same-site HTTPS subdomains. A raw IP or cross-site cookie fallback is
  not a launch path.

## Slices

0. **Decision and foundation.** Accepted ADR 0010; threat/data-flow model; domain/OAuth registration;
   network guard; social origin build config; API workspace; SQL migration scaffold; VM deployment and
   monitoring design.
1. **Backend-free sharing.** Progress/streak PNG through Web Share/download; content-only deck file for
   another user to preview/import. This slice is implemented locally in the current worktree.
2. **Accounts and profile.** GitHub OAuth, server sessions, CORS/CSRF, profile/visibility, sign out,
   account export/delete, age/terms screen and unavailable/retry state.
3. **Friends and safety.** Exact-handle/invite requests; accept/decline; block, mute and report; owner-only
   moderation queue and audit log.
4. **Stats, feed and leagues.** Explicit daily aggregates, friends/activity visibility, weekly XP cohorts,
   friends leaderboard and clear "self-reported" labelling.
5. **Shared decks.** Publish a selected deck/folder, 2 MB text-only snapshot, unlisted/public/friends/group
   visibility, preview/import, version notices, unpublish and report.
6. **Study groups.** Public/invite groups, roles, approval, member removal, group decks and group
   leaderboard. No chat.
7. **Async challenges.** Versioned deck, deterministic seed, accept/decline, expiry and one idempotent
   result per player.
8. **Live games.** Capped WebSocket rooms, ready state, timers, reconnect and polling fallback. It remains
   an invite-only feature flag until load tests pass on the actual ARM VM.
9. **Hardening and launch.** Security and capacity review, real-OAuth staging smoke, restore/rollback drill,
   privacy/terms, report process, disk/RSS/backup alerts and explicit pilot limits.

## Tests

- Pure shared-contract and client tests have no network.
- API tests cover OAuth state, cookie/CSRF, authorization, limits, idempotent writes and deletion.
- PostgreSQL integration tests run against an ephemeral local database; every migration is reversible or
  has a forward-recovery test.
- Playwright routes a fake Social origin and fails on every unexpected host. Signed-out and API-down
  behaviour remains functional/offline.
- A real staging smoke exercises OAuth, TLS, Caddy, cookies, WebSocket reconnect, migration, rollback and
  backup restore on the VM.
- Add focused `social` test-area and API stages to the repository test inventory.

## Done when

The selected feature gates are shipped, the VM restore/rollback and security checks pass, a moderation and
legal owner have signed off, public registration remains capped by the pilot plan, and `npm run verify`
plus the real staging smoke pass.

See [capabilities and prerequisites](capabilities-and-prerequisites.md) for the exact target list and
launch gates.
