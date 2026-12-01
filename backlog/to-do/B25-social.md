# B25 — Social: friends, feed, leagues, groups, shared decks and challenges (Supabase)

**Status:** To do (planned, phase 0 docs written, nothing built) · **Priority:** P3 · **Size:** L (epic) · **Depends on:** [ADR 0010](../../docs/adr/0010-optional-social-supabase.md) accepted · **Related:** [B24](../partially-done/B24-gizmo-gamification.md) (XP feeds the league points; supersedes its solo leagues once phase 4 lands), [B19](B19-coming-soon-triage.md) (placeholders removed as each part ships), [B18](B18-offline-awareness.md) (online signal), [B12](../partially-done/B12-automatic-backups-and-restore-safety.md) (backups stay the way to move cards)

**Pick-up contract.** Read [AGENTS.md](../../AGENTS.md) and [ADR 0010](../../docs/adr/0010-optional-social-supabase.md). Social is opt-in: the app must behave
exactly as before when it is off or when the Supabase variables are missing. Nothing but the public anon key ships. Every label is an i18next key in all six
languages. `npm run verify` stays green. Never commit or push without explicit approval.

## Why

The home screen shows Social, Study groups, Classmates, Challenge a friend and Join game as "coming soon". The owner wants them real, open to anyone who
signs up, on Supabase, with magic-link sign-in (plus optional GitHub) and everything opt-in.

## Design rules

- **Opt-in and lazy.** Nothing is requested until Social is on and the user is signed in. `features/social/` is a lazy chunk; only
  `features/social/http.ts` (marked `guard:allow-social`) touches the network. Production CSP and the built-output guard list the Supabase hosts.
- **Local data stays local.** Cards, schedules and review logs never leave the device. Shared: handle, display name, mascot, opted-in daily aggregates,
  explicitly published decks, and social actions. No Dexie or `ExportBundle` change is planned; the session lives in `localStorage`.
- **Authorisation is RLS.** Deny by default on every table; `SECURITY DEFINER` functions for stats submission, league rollover and joins. Handle
  search is exact match only. E-mail stays in `auth.users`.
- **Untrusted content.** Names and decks are validated (zod) on both sides, sanitised on render, decks text-only and size-capped (2 MB).
- **No chat or DMs in v1.** Block, mute and report ship with the first friend feature.
- **Stats are not cheat-proof;** the server checks plausibility and rate limits, and the UI says so.
- **Anon key only.** A guard fails on any `service_role` key or JWT secret in the repository or build output.

## Data model (`supabase/migrations/`)

`profiles` (handle, display name, mascot, `discoverable` default false, `age_confirmed_at`) · `friendships` (requester, addressee, status) ·
`daily_stats` (user, day, reviews, correct, points) · `activity_events` · `league_seasons`, `league_members` · `groups`, `group_members` ·
`shared_decks` (owner, title, storage path, content hash, version, audience, status) · `reports` · `challenges`, `challenge_players`,
`challenge_answers`. Weekly rollover with `pg_cron`. Account deletion cascades.

## Slices (each shippable behind the flag)

0. **Decision and foundation.** ADR 0010 and the doc amendments (done). Then: `supabase/` directory (config, empty migration, seed), the feature flag,
   `guard:allow-social`, the `no-service-role` guard, the dist host allowlist and CSP, a unit test for each.
1. **Backend-free sharing.** Progress/streak card as a PNG (canvas, Web Share API or download); "Share deck as file" and import a friend's file through
   the existing ImportFlow. Needs no account.
2. **Accounts and profile.** Settings → Social opt-in screen; magic link (PKCE; redirects under `/daz-gizmo/`, `localhost` and the 404 fallback) and
   GitHub; handle, name, mascot; age and terms confirmation; sign out; in-app delete account and export my data; captcha and custom SMTP.
3. **Friends.** Exact-handle or friend-code search; request, accept, decline, block, mute, report. The friends chip replaces `classmates`.
4. **Stats, feed, leaderboard and leagues.** Opt-in daily aggregates from `reviewLogs`; friends leaderboard; activity feed (streak milestones, shared
   decks); weekly cohort leagues (points are reviews until B24 XP exists).
5. **Shared decks.** Publish to link, friends or a group; view, import, update notice, report, unpublish; server-side validation. A public gallery only
   after report and removal tooling exists.
6. **Study groups.** Create and join by invite code, roles, group leaderboard, group decks.
7. **Challenges.** Async first (same seeded questions through the existing question builder, compare scores), then a live game over Realtime broadcast
   for friends and groups.
8. **Hardening and launch gate.** Rate limits, report review workflow, privacy policy and terms pages, EU region, cost plan (free tier pauses when idle),
   Postgres backup and runbook, doc sync. Open sign-up waits for this slice.

## Parked: blocked on four items

Work stopped at phase 0 (docs only) until each of these has an owner and an answer:

1. **Supabase project and keys:** a project in an EU region, its URL and the public anon key (no service-role key ever enters the repo).
2. **SMTP and captcha accounts:** custom SMTP for magic links and a captcha provider (for sign-in and sign-up).
3. **Legal decision on minors and GDPR:** minimum age, parental-consent route, lawful basis, and the privacy policy and terms wording.
4. **Moderation owner:** who reviews reports, and the response time. Needed before shared decks, groups or friend search go live.

## Architecture: chosen flow

Chosen in [ADR 0010](../../docs/adr/0010-optional-social-supabase.md). Local data never leaves the device; only the published items below do.

```mermaid
flowchart LR
  subgraph Device["Browser (apps/web, lazy features/social chunk)"]
    Cards["Cards, schedules, review logs (Dexie / IndexedDB)"]
    Share["Progress card PNG and deck file (slice 1, no account)"]
    Session["Session in localStorage (anon key only)"]
    Http["features/social/http.ts (guard:allow-social)"]
  end
  subgraph Supa["Supabase (EU region)"]
    Auth["Auth: magic link (PKCE), GitHub, captcha, custom SMTP"]
    DB[("Postgres + RLS: profiles, friendships, daily_stats, leagues, groups, shared_decks, reports")]
    Fn["SECURITY DEFINER functions and pg_cron rollover"]
    RT["Realtime broadcast (slice 7 live game only)"]
  end
  Cards -. "never sent" .-> Http
  Share -->|"file or PNG, user action"| Friend["Friend, via file or link"]
  Http -->|"opted-in daily aggregates, published decks, social actions"| Fn
  Http --> Auth
  Session --> Http
  Fn --> DB
  RT -.-> Http
  Auth -->|"magic link"| Mail["Inbox"]
```

Sign-in and opt-in:

```mermaid
sequenceDiagram
  actor U as User
  participant App as apps/web (Settings → Social)
  participant Auth as Supabase Auth
  U->>App: Turn Social on
  App->>U: Age and terms confirmation, explains what is shared
  U->>App: Enter e-mail (captcha solved)
  App->>Auth: signInWithOtp (PKCE)
  Auth-->>U: Magic link e-mail
  U->>Auth: Open link (redirect under /daz-gizmo/)
  Auth-->>App: Session in localStorage
  App->>Auth: Create profile (handle, mascot, discoverable = false)
  Note over App,Auth: Sharing stays off until the user turns on each item
```

## Dismissed options

Kept on record so they can be revisited. None is rejected for good; each lost to the chosen flow for now.

```mermaid
flowchart TB
  Goal["Social features for a browser-only app"]
  Goal --> A["Chosen: Supabase (Postgres, RLS, Auth, Realtime)"]
  Goal --> B["Dismissed: Firebase (Auth, Firestore)"]
  Goal --> C["Dismissed: Cloudflare Workers + D1"]
  Goal --> D["Dismissed: WebRTC peer-to-peer"]
  Goal --> E["Dismissed: file-only sharing, no accounts"]
  Goal --> F["Dismissed: keep Social as coming soon"]
```

| Option                         | Why it was dismissed for now                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firebase (Auth, Firestore)     | Document model makes leagues, joins and RLS-style checks awkward. Vendor lock-in. Chosen option is Postgres with SQL and pg_cron.                                                     |
| Cloudflare Workers + D1        | Needs a custom auth and realtime layer, and more own code for the same features. Smaller ecosystem for auth and email.                                                                |
| WebRTC peer-to-peer            | Both users must be online together. No discovery, no leagues, no reliable moderation point. Fine for a later live game only.                                                          |
| File-only sharing, no accounts | Still shipped as slice 1 (progress card and deck file). Does not give friends, leagues or groups, so it cannot be the whole feature.                                                  |
| Keep Social as coming soon     | The owner wants the features real. Kept as the fallback if the four blockers stay open; the placeholders in [features.ts](../../apps/web/src/features/comingSoon/features.ts) remain. |

Full reasoning and alternatives: [ADR 0010](../../docs/adr/0010-optional-social-supabase.md).

## Tests

Vitest for pure logic with supabase-js mocked (no network); Playwright answers a fake Supabase origin via `page.route` and fails on any other host;
pgTAP RLS tests in an optional Docker tier outside the default `verify` (report it as skipped honestly). Update `comingSoon.test.tsx`, `shell.spec.ts`
and `pages.spec.ts` as placeholders are removed.

## Open decisions (recommended default first)

1. Minimum age: 16; or 13 with parental consent (needs legal review).
2. Public deck gallery in v1: no; or yes after reporting tools.
3. League cohort size: 30; or friends-only leagues.
4. Live game in v1: after async challenges; or not at all.
5. Who moderates reports, and how fast (single maintainer today).

## Done when

All slices are built, RLS tests pass, the launch gate in slice 8 is signed off, and `npm run verify` is green.
