# ADR 0004 — Scraper approach: assisted passive capture

**Status:** accepted · **Date:** 2026-11-29

## Context

Gizmo has no export; its terms forbid automated copying but affirm that users own their content. The app is an Expo/react-native-web SPA, so there are
no stable CSS selectors, and its private API is undocumented.

## Decision

`tools/gizmo-export` runs locally with the **user's own login** (persistent Playwright profile) and by default **passively records the JSON responses the real UI
already fetches** while the user opens their decks ("assisted"). An opt-in "auto" mode walks deck links with strict guardrails. Gizmo-specific knowledge (hosts,
link patterns, field mapping) is discovered by a recon step and kept in config/fixtures, never guessed. In parallel the user files a data-access request.

## Guardrails

GET/HEAD only, https only and a host allowlist for requests the tool makes itself, concurrency 1, jittered 2–4 s delay, kill switch on 429/403/captcha, never click
mutating or AI controls, mandatory redaction before anything is persisted, profile and raw data gitignored. Interactive modes only observe the app's own traffic;
`--strict-guard` is an opt-in that also blocks non-GET page requests (it can break the app, so it is off by default).

## Consequences

- Lowest-risk automation that still gets the data; slower than hammering the API but resumable and lossless (raw responses kept).
- The `gizmo-v1` mapper is a follow-up task that needs real, redacted recon fixtures.
- The user decides whether and when to run it.
