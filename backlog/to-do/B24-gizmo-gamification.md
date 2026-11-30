# B24 — Gizmo-style motivation: XP and levels, coins and a shop, solo leagues, monster collection

**Status:** To do (planned, nothing built) · **Priority:** P2 · **Size:** L · **Depends on:** none to start (the streak, review logs and
profile already exist) · **Related:** [B15](../partially-done/B15-themes-and-weather-scenery.md) (scenery could be a shop item),
[B20](../done/B20-choosable-mascots.md) (mascots could be collectables), [B19](B19-coming-soon-triage.md) (Gems and Rewards are "coming soon" today)

**Pick-up contract.** Read [AGENTS.md](../../AGENTS.md). Anything stored goes in Dexie with a new `version(n)` and a migration test; anything in
backups needs an `ExportBundle` bump and a migration. Every label is an i18next key in all six languages. `npm run verify` stays green.
Never commit or push without explicit approval.

## Why

Gizmo keeps students coming back with game rewards, and the user wants the same motivation here. The app already has the raw material:
every review is logged locally (`reviewLogs`), there is a day streak and a best streak, and the Profile page has a Stats tab to show more.

## What Gizmo shows (profile → Stats tab, read-only look, 2026-11-30)

| Gizmo element      | What it shows                                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Level and XP       | "Level 17", "193k XP", a level name ("Legend")                                                                                                             |
| Coins and Shop     | A coin balance next to a Shop link; the top bar shows the same balance                                                                                     |
| League             | "Cloud League" with a countdown ("7 days"): a weekly league                                                                                                |
| Monster collection | Collectables unlocked by streak length: Chick 1, Dolphin 2, Octopus 5, Ninja 10, Wolf 20, Dragon 30, Lampfish 50, Unicorn 75, Monster 100, Wizard 365 days |
| Badges             | Aura, Best streak, Cards (total cards), Crowns                                                                                                             |

Gizmo's leagues rank you against other students. This item stays **solo**: weekly personal tiers
and targets, never other people. Leagues against other people are part of [B25](B25-social.md) (opt-in, needs accounts) and reuse this item's XP.

## Design rules

- **Local and private.** Everything is computed from this browser's data; nothing is sent anywhere. No real money, no purchases.
- **Derived where possible.** XP, level, league result and unlocked monsters are recomputed from `reviewLogs` and the streak history, so
  a restore or a merge import gives the same numbers and nothing can drift. Only spending (coins) needs stored state.
- **Never punishing.** Losing a streak or a league week is shown gently; nothing already earned is taken away.
- **Optional.** A Settings switch hides all of it for anyone who finds it distracting; studying works exactly the same either way.
- **Original artwork.** Gizmo's monsters, names and images are not copied; use our own collectables (the fox family, mascots).

## Slices

1. **XP and levels.** XP per review (more for a correct answer, a bonus for finishing a session and for due cards), levels on a curve with
   level names; shown on Profile → Stats and as a small chip in the top bar. Pure functions over `reviewLogs`, unit-tested.
2. **Collection.** (Already built from this slice: the streak starts at 64 days with a reset in Settings, and the streak dialog shows
   daily gem tiers Flame to Pearl by review count; see [04-study-engine.md](../../docs/04-study-engine.md). The monster collection below is not built.) Collectables unlocked at streak milestones (1, 2, 5, 10, 20, 30, 50, 75, 100, 365 days), based on the best streak so
   they stay unlocked; a "Collection" section on Profile with locked silhouettes and the day count still needed.
3. **Badges.** Best streak, total cards studied, retention, "crowns" for a deck fully studied; derived, shown on Profile.
4. **Solo leagues.** A weekly league (Monday to Sunday, local time): tiers named after weather or animals, promotion by beating your own
   recent weekly XP, a countdown and a week summary. No other players.
5. **Coins and a shop.** Coins earned with XP; the shop sells cosmetic items only (mascot accessories, themes or scenery from B15, a streak
   freeze). Needs a stored balance and inventory: Dexie version plus migration, and an `ExportBundle` bump so backups keep them.
6. **Top bar.** Replace the "Gems" and "Rewards" coming-soon links with the coin balance and level chip; remove their `features.ts` entries.

## Open decisions (recommended default first)

1. XP numbers: 10 per correct answer, 2 per wrong, +20 per finished session; or Gizmo-like larger numbers.
2. Streak freeze in the shop: yes, at most one held at a time; or none.
3. Are coins included in backups (yes, from slice 5) and restored on merge (no, only on restore)?
4. Settings switch default: on; or off until the user turns it on.

## Done when

All slices are built, each with unit tests for the derived numbers and one e2e covering Profile → Stats; `npm run verify` is green.
