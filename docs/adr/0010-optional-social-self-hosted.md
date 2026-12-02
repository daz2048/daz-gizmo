# ADR 0010 — Optional Social on a self-hosted VM

**Status:** proposed · **Date:** 2026-12-02 · **Amends:** [ADR 0001](0001-browser-only-indexeddb.md)
("no server, no sharing"), [01-product-scope.md](../01-product-scope.md) and
[02-architecture.md](../02-architecture.md).

## Context

The home screen reserves Social, Study groups, Classmates, Challenge a friend and Join game. Friends,
groups, shared decks and leaderboards need verified identities and private, authoritative shared state.
GitHub Pages cannot provide that as a static site:

- GitHub OAuth's authorization-code exchange requires a client secret and does not support browser CORS
  preflight.
- A public Git repository is not a private database. It has no row-level access control, and history
  retains deleted content.
- A GitHub username typed into a Pages app is not proof that the user controls it.

The original proposal used Supabase. The new constraint is a free self-hosted Oracle VM with Ubuntu on
ARM, 4 vCPUs and 2 GB RAM. It can run a small API and PostgreSQL, but it is a single point of failure and
must remain a capacity-limited pilot without a paid service or custom reliability layer.

## Decision

- **The web app remains a static, local-first GitHub Pages site.** The new opt-in Social feature calls a
  separate self-hosted API.
- **Git owns source, contracts, migrations and deployment definitions; PostgreSQL owns runtime social
  records.** No user records or database backups are committed to Git.
- **Run one small TypeScript Node service, PostgreSQL and Caddy on the VM, managed by systemd.** Avoid
  Redis, Kubernetes, queues, containers and horizontally scaled WebSockets until the VM proves insufficient.
- **GitHub OAuth supplies identity.** The API keeps the client secret, exchanges the OAuth code and
  immediately uses the GitHub user response. It does not request repository scopes and does not retain the
  GitHub access token.
- **Use opaque server sessions in HttpOnly, Secure cookies.** The Pages application and `api` endpoint
  must be same-site subdomains behind a custom HTTPS domain. A raw VM IP and cross-site `SameSite=None`
  cookie fallback are not launch targets.
- **Social is opt-in and lazy.** With no `VITE_SOCIAL_API_URL`, the existing app behaves exactly as
  before. Only `apps/web/src/features/social/http.ts` may call the API, and the production CSP and network
  guards list only that configured origin plus the existing weather hosts.
- **Local content stays local by default.** Cards, card IDs, schedules, review logs, gem ledger, backups
  and app settings are never sent. A user may publish an explicit content-only deck snapshot and may submit
  explicitly selected daily aggregates.
- **The shared wire contract belongs in `packages/core`.** Client and API use the same framework-free zod
  schemas. A published deck is a separate, versioned, text-only envelope; `ExportBundle` remains the backup
  contract and is not repurposed for sharing.
- **No chat or direct messages.** Profile fields, published content, invites and result comments are the
  complete initial text surface. Blocking, muting and reporting ship before friend search or public decks.
- **Stats are self-reported.** The API checks shape, plausibility and rate limits. Leaderboards say they
  are not cheat-proof.
- **Launch is an invite-only pilot.** Public signup waits for a named moderation owner, legal/privacy
  review, tested account export/deletion and an off-VM encrypted backup with a restore drill.

## Initial data model

- `users`, `user_sessions`, `profiles`
- `friendships`, `blocks`, `reports`
- `daily_stats`, `activity_events`
- `league_seasons`, `league_cohorts`, `league_members`
- `groups`, `group_members`, `group_invites`
- `published_decks`, `published_deck_versions`
- `challenges`, `challenge_players`, `challenge_results`
- `moderation_actions`, `audit_log`

Public records are derived from these private server records; no client writes directly to the database.
Daily stats and challenge results use idempotent unique keys. Account deletion revokes sessions and deletes
or anonymises owned social records according to the retention policy.

## Delivery order

1. Architecture, threat model and VM/domain/backup prerequisites.
2. Local progress-card and deck-file sharing with no account.
3. API, GitHub OAuth, sessions, profiles and account export/delete.
4. Friends, block/mute/report and owner moderation.
5. Aggregate stats, activity feed and weekly leagues.
6. Published decks with import preview, visibility, update and report.
7. Public/invite-only study groups.
8. Asynchronous seeded challenges.
9. Capped live WebSocket games with polling fallback.
10. Security review, ARM-VM load test, backup restore, legal/privacy review and invite-only launch gate.

## VM constraints

- One Node process and one PostgreSQL instance are intentional. WebSocket room state cannot be moved
  between processes yet.
- Text-only published decks start at 2 MB. Media, chat and uploads are outside the initial limits.
- Add hard caps for accounts, group members, room participants, concurrent rooms and request rates.
- A 2 GB VM is a small-pilot budget, not a high-availability guarantee. Database disk, Node/PostgreSQL
  RSS, slow queries and failed backups must be monitored.
- A same-VM backup is not disaster recovery. The selected encrypted off-VM destination and restore steps
  are launch prerequisites.
- The VM can be free today, but its availability, reclamation rules and region capacity must be checked
  before promising a zero-cost service.

## Alternatives considered

- **Supabase.** Less operations work, but adds a hosted BaaS with its own service, data-region and free-tier
  persistence constraints. It is no longer the selected path while the VM is available.
- **GitHub Issues/PRs as a database.** No custom runtime, but all data is public and there is no normal
  in-app authenticated session, private friend state or realtime.
- **Cloudflare/D1/Workers.** Lower VM operations, but introduces another platform, binding and quota model.
- **File-only sharing.** Kept as the first delivery slice, but does not provide friends, leagues or groups.
- **A token in browser localStorage with direct GitHub API access.** Rejected: it creates an XSS-sensitive
  token and GitHub OAuth's token exchange remains unsuitable for Pages.

## Consequences

- The project gains an operated API and PostgreSQL database. A maintainer must own deployment, security
  patches, abuse reports, privacy requests, backups and incident response.
- The existing app gains one explicit, opt-in network exception. Its offline/local behaviour remains
  unchanged when Social is off or the API is unavailable.
- Runtime data is not "all in Git". Source and reproducible configuration are in Git; user records and
  encrypted backups are deliberately not.
- Cross-device card sync is still not a Social feature. The account is an identity/social layer, and
  `ExportBundle` remains the backup and migration format.
- Public decks and live games are separate feature gates and can be withheld if their moderation or VM
  capacity gates fail.

Delivery plan: [B25](../../backlog/social/B25-social.md).
