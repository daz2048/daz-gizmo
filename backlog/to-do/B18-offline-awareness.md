# B18 — Offline awareness: connection popups, a pause option, and network-only features degrading cleanly

**Status:** To do (planned, nothing built) · **Priority:** P2 · **Size:** M · **Depends on:** none · **Related:** [B23](B23-mobile-follow-ups.md) (the offline service worker that caches the app shell already shipped there; this item is the indicator and popups on top), [B16](B16-always-on-start-service.md) (the dev service banner is the closest existing pattern), [B9](B09-optional-ai-byok.md) and [B15](../partially-done/B15-themes-and-weather-scenery.md) (the only features that will ever need the internet), [B12](../partially-done/B12-automatic-backups-and-restore-safety.md) (writes to a linked folder)

**Pick-up contract.** Read [AGENTS.md](../../AGENTS.md). No `ExportBundle` change and no Dexie change (the preference lives in `localStorage`, see
O3). `npm run verify` stays green. Never commit or push without explicit approval.

## The question and the answer

> Do we only allow viewing decks and cards offline, or is it safe to allow edits, show a "working offline" message, and sync later?

**Allow everything that is local, and there is nothing to sync.** The app is browser-only: decks, cards, review history and settings live in
IndexedDB on this machine, and the app makes no network calls ([02-architecture.md](../../docs/02-architecture.md), [AGENTS.md](../../AGENTS.md)). Losing
the internet therefore cannot lose, stale or conflict a write. A read-only offline mode would remove capability for no safety gain, and a
"sync needed when you are back" message would be false and would teach you to worry about something that cannot happen. Sync, accounts and
conflict handling are explicitly out of scope ([01-product-scope.md](../../docs/01-product-scope.md)); if that ever changes, this item's rules must be
revisited first (see "If sync ever exists").

What offline **does** change today is small, and the popups should say exactly that and no more:

| Area                                                                         | Online | Offline                                                    |
| ---------------------------------------------------------------------------- | ------ | ---------------------------------------------------------- |
| Browse, search, edit, create, delete decks and cards                         | yes    | yes, unchanged                                             |
| Study and grade (FSRS review written per answer)                             | yes    | yes, unchanged                                             |
| Import a bundle, export a backup, restore, linked folder                     | yes    | yes (local files, no network)                              |
| Dev-service banner (`localhost` SSE, [B16](B16-always-on-start-service.md))  | yes    | yes (same machine)                                         |
| Optional AI, bring your own key ([B9](B09-optional-ai-byok.md))              | yes    | **unavailable**; control disabled with a reason            |
| Weather scenery ([B15](../partially-done/B15-themes-and-weather-scenery.md)) | yes    | **degrades to the neutral scene** (B15 already plans this) |

Today (before B9 and B15) **nothing in the app needs the internet.** The popups are still worth having: you asked for them, they answer "is my
work safe?" at the moment you wonder, and they give B9 and B15 the one shared offline signal they need instead of each inventing its own.

## Goals

1. When the browser reports that the connection is lost, default to a **compact indicator and toast**. With the `ask` policy, show a popup
   instead that explains what still works and lets you choose **Continue offline** or **Pause until I am back online**. With `pause`, show
   the soft pause overlay.
2. When the connection returns, show a **popup** saying you are back online, that your work was saved on this device throughout, and that
   there is nothing to sync.
3. A small, always-visible **status indicator** while offline, so the choice is not forgotten after the popup closes.
4. Network-only features (B9, B15) read one shared `useOnlineStatus()` and degrade with a clear reason.

## Decisions (recommended default first)

| #   | Decision                                                | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | Edits while offline                                     | **Allowed, no limited mode.** Safe because every write is local. The popup says "Everything you change is saved on this device. Nothing needs syncing."                                                                                                                                                                                                                                                                                                                                                                                                                              |
| O2  | What "Pause" means                                      | **Accepted:** a soft pause is a full-screen overlay "Paused: waiting for your connection" that blocks interaction so you do not keep working by accident, with **Continue offline anyway** always reachable (never a trap, no data held hostage). It resumes by itself, with the restored popup, when the connection returns. No writes are queued, because none are deferred.                                                                                                                                                                                                       |
| O3  | Where the remembered choice lives                       | `localStorage` key `julia-studyfox.offlinePolicy` = `continue` (default), `ask` or `pause`; same pattern as `daz-gizmo.dismissedDataNotices` in [ServiceBanner.tsx](../../apps/web/src/features/service/ServiceBanner.tsx). It is a per-device behaviour, so it stays out of the `settings` table and out of backups. A checkbox "Remember my choice" in the popup and a select in Settings.                                                                                                                                                                                         |
| O4  | How we detect "offline"                                 | **`navigator.onLine` plus the `online` / `offline` window events, nothing more.** No probe request to any third party: [AGENTS.md](../../AGENTS.md) forbids network calls and the CSP backs it. Caveat to document: `onLine === true` only means "a network interface is up" (it can be true on Wi-Fi with no internet), so the popup wording is "your browser reports no connection", never "the internet is down".                                                                                                                                                                 |
| O5  | Flapping connections                                    | Debounce: show the offline popup only after the state has been offline for **3 s**, and the restored popup only after **2 s** of stable online. A blip shorter than that shows nothing. Never show a restored popup without a preceding offline popup or indicator.                                                                                                                                                                                                                                                                                                                  |
| O6  | Do we show it when no network feature is in use?        | **Accepted:** default `continue` mode shows only the indicator and a toast, no lost-connection modal. Choose `ask` in Settings to get the modal again. Choosing `pause` never occurs automatically on a reload unless the user remembered it.                                                                                                                                                                                                                                                                                                                                        |
| O7  | Service worker / installable PWA for true offline start | **Accepted:** not in this item. The app runs from a local server, so an internet outage never blocks loading it. A service worker would only help when that local server is stopped, and the only place it could run (a production build on `vite preview`, port 4173) is a **different origin with an empty IndexedDB**, the exact failure that `strictPort` exists to prevent ([02-architecture.md](../../docs/02-architecture.md)). It would also fight Vite's dev HMR. Revisit only if the app is ever served from a fixed origin (then it is a separate item with its own ADR). |
| O8  | Detecting "dev server stopped"                          | Out of scope here; [B16](B16-always-on-start-service.md) already shows its banner for that. Keep the two signals separate: _internet offline_ (this item) versus _the local app server went away_ (B16).                                                                                                                                                                                                                                                                                                                                                                             |

## Design

- **Signal.** `apps/web/src/features/offline/useOnlineStatus.ts`: a hook over `useSyncExternalStore` (`online`/`offline` events,
  `navigator.onLine` snapshot) plus the debounce from O5. Exposes `{ online, since }` and a small context so B9/B15 consume one source.
- **Orchestration.** `OfflineGate` mounted once in [AppShell.tsx](../../apps/web/src/components/AppShell.tsx), next to `ServiceBanner` and
  `BackupBanner`. A tiny state machine: `online → offlineAsk → (continuing | paused) → restoredNotice → online`, with the policy from O3
  short-circuiting `offlineAsk`.
- **Popups.** Reuse [Dialog.tsx](../../apps/web/src/components/Dialog.tsx) (labelled, focus-trapped, returns focus). Offline: title "Connection lost",
  body from the table above, buttons **Continue offline** (primary, `data-autofocus`) and **Pause until I am back online**, plus the
  Remember checkbox. Escape means Continue offline (the safe, non-blocking choice). Restored: "You are back online", one **OK** button.
- **Pause overlay.** `role="alertdialog"`, `aria-modal`, blocks the page; its only controls are **Continue offline anyway** and (restored
  automatically) nothing else. Do not stop the study timer silently: if a study session is open, the overlay must not discard the current
  answer; pausing only covers the UI, so a graded answer is already written.
- **Indicator.** A compact pill in the header ("Offline") with `role="status"`; Settings gets a "Connection" section with the policy select and
  the plain-language explanation of what works offline.
- **Consumers.** `useOnlineStatus()` is the one API for B9 (disable AI actions: "Needs the internet") and B15 (fall back to the neutral
  scene). Neither duplicates detection.
- **Accessibility.** Announce via `role="status"` / `alertdialog`; do not rely on colour; respect `prefers-reduced-motion` (no animation needed).
- **Privacy.** No requests, no logging of anything but the state change.

## Slices

| Slice | What                                                                                                                                                              | Size | Done when                                                                                                                                                                            |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O-1   | `useOnlineStatus` hook with debounce and context, unit-tested                                                                                                     | S    | Fake `navigator.onLine` and events; blips under the debounce emit nothing; initial offline load is detected                                                                          |
| O-2   | `OfflineGate`: offline popup (Continue / Pause / Remember), pause overlay with the always-available escape, restored popup, header indicator, mount in `AppShell` | M    | Component tests cover each path including Escape, focus return and the policy short-circuit; no popup for a sub-debounce blip                                                        |
| O-3   | Settings "Connection" section (policy select, explanation) and the localStorage policy; B9/B15 hooks documented for later use                                     | S    | Choice survives reload; `continue` shows indicator plus toast only; wording never claims "internet is down" or "sync needed"                                                         |
| O-4   | Playwright e2e and docs                                                                                                                                           | S    | See Tests; [02-architecture.md](../../docs/02-architecture.md) gains a short "Offline" section; [04-study-engine.md](../../docs/04-study-engine.md) notes reviews persist per answer |

Ship O-1 to O-3 as one PR; O-4 can ride with it.

## Tests

- **Unit/component (Vitest, jsdom):** dispatch `offline`/`online` on `window` and stub `navigator.onLine`; use fake timers for the 3 s and 2 s
  debounces. Cases: default `continue` shows indicator/toast only; `ask` shows popup after debounce only; Continue; Pause then auto-resume then
  restored popup; Escape; Remember = `continue` suppresses the modal; flapping emits one popup; focus returns to the prior element.
- **E2E (Playwright, Chromium):** `context.setOffline(true)` fires the real events. With a synthetic deck: first assert the default `continue`
  policy shows the indicator and no lost-connection modal, edit a card and answer a study question offline, then go online and assert the
  restored popup and persisted writes. Then set the policy to `ask`, go offline again, assert popup, choose
  Continue, **edit a card and answer a study question while offline**, go online, assert the restored popup, reload and assert the edit and
  the review are still there. A second spec chooses Pause and checks the overlay blocks clicks and **Continue offline anyway** releases it.
  Per the e2e notes in this repo, wait for a visible result (toast or row count) after a click that writes IndexedDB before reloading.
- No network, no real third-party probe in any test ([AGENTS.md](../../AGENTS.md)).

## Risks

- **False reassurance or false alarm** from `navigator.onLine`: mitigated by neutral wording (O4) and the quiet `continue` policy (O6).
- **Pause overlay as a trap:** mitigated by the always-visible escape and by no deferred writes.
- **Popup fatigue:** debounce plus Remember my choice.
- **Duplicating B16's banner pattern:** keep `OfflineGate` separate (different signal and lifecycle) but share the `Notice` styling later if it
  is worth extracting.

## If sync ever exists

Revisit before building anything: offline edits would then need a durable outbox, conflict rules, a visible "N changes waiting" state and
migration of this item's wording. None of that is needed, or should be built speculatively, for a single-device app.

## Decided

1. **Soft pause and no service worker:** accepted. The pause has a visible Continue-offline escape, and this item adds no service worker or installable-PWA behaviour.
2. **Default offline policy:** `continue`. A lost connection shows a compact offline indicator and toast; it does not interrupt work with a modal. The Settings policy can be changed to `ask` for the modal choice or `pause` for the soft-pause overlay. An internet-restored event still shows the restored popup once, even in `continue` mode, with no sync action.
