# ADR 0010 — Optional Social features on Supabase

**Status:** proposed · **Date:** 2026-11-30 · **Amends:** [ADR 0001](0001-browser-only-indexeddb.md) ("no server, no sharing"), the "no network requests" rule in
[02-architecture.md](../02-architecture.md), the non-goals in [01-product-scope.md](../01-product-scope.md) (friends, leagues, accounts, public deck
sharing, server-side components) and [ADR 0008](0008-optional-weather-requests.md) (its list of remote hosts). Delivery plan: [B25](../../backlog/to-do/B25-social.md).

## Context

The Social, Study groups, Classmates, Challenge a friend and Join game entries on the home screen are "coming soon" placeholders. The product owner
now wants them built for real: friends, an activity feed, leaderboards and weekly leagues, study groups, shared decks, a shareable progress card and
challenges, open to anyone who signs up. That needs accounts and shared state, which the browser-only design ruled out. The app must stay a private,
offline-first flashcard app for everyone who does not turn Social on.

## Decision

- **Static app plus a hosted backend-as-a-service: Supabase.** The site stays on GitHub Pages. Supabase provides Auth, Postgres with Row Level
  Security (RLS), Realtime and Storage. There is no custom server code; authorisation lives in RLS policies and a few `SECURITY DEFINER` functions kept
  in `supabase/migrations/`.
- **Off by default and opt-in.** Nothing is requested until Social is switched on in Settings and the user signs in. The Settings screen lists
  exactly what is sent before anything is. A build without `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` has Social disabled, so local use, tests and
  the current Pages build behave as before.
- **Sign-in:** email magic link (PKCE), plus optional GitHub sign-in. Sign-up uses a captcha and a custom SMTP sender.
- **What leaves the device, only when the user chooses it:** handle, display name, mascot; daily aggregate review counts if "share my progress" is on;
  decks the user publishes; friend, group and challenge actions. **Never:** cards that were not published, schedules, review logs, backups, e-mail
  address (it stays in the auth system, never in a profile row), or anything while Social is off.
- **Where it is kept on the device:** the session lives in `localStorage` (like weather), never in IndexedDB or the `ExportBundle`, so the Dexie schema
  and the bundle contract do not change. A shared deck is imported through the existing preview and `importBundle` path with ids from `importId`.
- **One module may call the network for Social:** `apps/web/src/features/social/http.ts`, marked `guard:allow-social`; `guard.no-network-src` keeps
  failing on any other `fetch`. The built-output guard lists the Supabase host and its `wss://` endpoint, and the production CSP `connect-src` adds them at
  build time (like the weather hosts). The Social code is a lazy chunk, so `@supabase/supabase-js` is not in the main bundle.
- **Only the public anon key ships.** A guard fails the build if a `service_role` key or JWT secret appears anywhere in the repository or output.
- **Third-party content is untrusted.** Handles, names and shared decks are validated with zod on the server and the client, rendered through the same
  sanitiser, and shared decks are text-only and size-capped. Handle search is exact match only (no user enumeration).
- **No chat, direct messages or free-text messaging in v1.** Students, some of them minors, can sign up; this removes the largest moderation and safety
  risk. Reporting and blocking exist from the first friend feature.
- **Stats are not cheat-proof.** The client reports aggregates; a server function validates plausibility and rate-limits them. Leaderboards say so.
- **Compliance before launch.** A minimum age, privacy policy, terms, in-app account deletion and data export, and an EU data region are launch
  requirements (apply the GDPR guidance), not afterthoughts.

## Consequences

- The sentences "no server", "no accounts", "no sharing" and "the app makes no network requests unless live weather is on" become "unless Social (or live
  weather) is on"; the docs and AGENTS.md say so, and B19's "never invent accounts or a server" is lifted for this feature only.
- The project gains an operated service: cost (the free tier pauses idle projects, so a public product needs a paid plan), moderation, abuse handling and a
  Postgres backup/runbook. A single maintainer must be willing to carry this; B25 phase 8 is the gate before open sign-up.
- Cross-device sync of cards stays a non-goal; a Social account is an identity, not a backup. `ExportBundle` backups remain the way to move cards.
- B24's "solo leagues" is superseded by weekly leagues with other people once phase 4 lands; the offline solo version stays as the signed-out fallback.
- e2e specs answer a fake Supabase origin with `page.route` and still fail on any other origin. SQL policies are tested with pgTAP in an optional tier that
  needs Docker and is reported as skipped when not run.

## Alternatives considered

- **Stay browser-only; share decks as files only.** Honest and simple, but cannot deliver friends, leagues, groups or challenges. It is kept as phase 1
  because it needs no backend.
- **Firebase.** Comparable features; Postgres with RLS gives clearer, testable authorisation rules and an exit path (it is plain Postgres).
- **Cloudflare Workers + D1 + Durable Objects.** Cheapest at scale and flexible, but means writing and securing our own API and auth.
- **Peer-to-peer (WebRTC) challenges.** No server for live play, but needs signalling, fails behind many networks and does not give accounts or leagues.
