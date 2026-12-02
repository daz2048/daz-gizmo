# ADR 0008 — Optional weather requests

**Status:** accepted, amended 2026-12-01 (on by default) · **Date:** 2026-11-30 · **Amends:** [ADR 0001](0001-browser-only-indexeddb.md) and the "no network requests" rule in [02-architecture.md](../02-architecture.md)

## Context

The Scenery background and the Home weather chip show the weather where you are: rain with a hopping frog when it rains outside, a night sky after
sunset. That needs current weather and a rough location, so for the first time the app talks to the internet. It must stay a private, offline-first app
for anyone who does not turn it on.

## Decision

- **On by default, with a switch to turn it off** (amended 2026-12-01; originally off and opt-in). With no place yet, the first visit asks
  `ipwho.is` once for an approximate place, as the games site does; a failed lookup is not retried until the next visit. "Turn off" stops every
  request; a fixed scene needs no network.
- **Three hosts, nothing else:**
  - `api.open-meteo.com`: current weather (including wind speed, since 2026-12-02), sunrise/sunset and rain chance for rounded coordinates.
  - `geocoding-api.open-meteo.com`: city search for the name you type.
  - `ipwho.is`: a one-time, approximate location from your IP address, on the first visit (or when you choose "Use my approximate location"). It sees
    your IP address; Settings says so. Typing a city replaces it. If the lookup fails the app asks you to type a city; it never guesses one.
- **What leaves the device:** coordinates rounded to two decimals (about 1 km) and the city text you type. Never cards, decks, names or identifiers.
  Requests send no cookies and no referrer (`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`).
- **Where it is kept:** `localStorage` (`julia-studyfox.weather`: place and the last good answer), never IndexedDB or the `ExportBundle`, so a place is
  not written into backups that are committed to git and a restore does not move you. "Forget location" removes it.
- **One module may call the network:** `apps/web/src/features/weather/http.ts`, marked `guard:allow-weather`; the `guard.no-network-src` stage still
  fails on any other `fetch`. The built-output guard lists the three hosts (and the two attribution links) as the only remote hosts.
- **CSP:** production builds add `connect-src 'self'` plus those three hosts (a build-time step in `vite.config.ts`). The development server keeps no
  `connect-src` so Vite's hot reload and the local dev service keep working.
- **Failure is quiet and honest:** an unknown weather code, an invalid, failed or stale (over two hours old) answer shows nothing from the weather; the
  scenery falls back to the scene you picked by hand, and Settings says the weather is unavailable. It never shows another place's weather.
- **Provider:** Open-Meteo, no API key. The free tier is for non-commercial use; one request every 30 minutes while the page is visible is far inside its
  limits. Its data is CC BY 4.0, so Settings links the attribution.

## Consequences

- The sentence "the app makes no network requests" becomes "except for live weather, which you can turn off"; the docs and AGENTS.md say so.
- e2e specs start with live weather off (the harness saves that choice) unless a spec asks for it and answers the three hosts itself.
- e2e specs still fail on any request to another origin; the weather spec answers the three hosts itself with `page.route` and fails on a fourth.
- A future optional provider (B9, BYOK AI) adds its own host to this list and to the CSP, with its own ADR.

## Alternatives considered

- **IP lookup on first load**, as the games site does: sends every visitor's IP to a third party before they chose anything. Rejected at first; adopted
  on 2026-12-01 at the owner's request, so the weather and the Home chip appear without setup (see Amendment).
- **Browser geolocation:** accurate but needs a permission prompt and is a larger privacy ask than a city; can be added later behind the same switch.
- **A key-based weather API:** needs a secret in a static app. Rejected.

## Amendment (2026-12-01): on by default

- `DEFAULT_APPEARANCE.liveWeather` is `true` (appearance version 2). A version 1 appearance saved `liveWeather: false` whether or not it was ever
  chosen, so it is read as "on" unless a place is remembered: turning it off keeps the place, so someone who turned it off stays off. Version 2
  keeps an explicit `false`.
- `WeatherProvider` asks for an approximate place at most once per visit, whether the request is automatic or chosen.
- The Home chip shows the place, temperature and chance of rain this hour, e.g. "Gosport, United Kingdom · 13 °C · Rain this hour: 100%".
- Privacy cost: every first-time visitor's IP address reaches `ipwho.is` before they make a choice. The project accepts that for a single-user app;
  revisit this before inviting other users or building Social (ADR 0010).
