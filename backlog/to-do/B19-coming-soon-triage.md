# B19 — Turn "coming soon" requests into decisions

**Status:** To do · **Priority:** P3 · **Size:** S · **Depends on:** none · **Related:** [B4](../partially-done/B04-csv-tsv-import-and-export.md), [B13](B13-import-automation.md), [B9](B09-optional-ai-byok.md), [B18](B18-offline-awareness.md)

- **Goal:** the new home screen shows every part of the product it is modelled on, and each part that is not built leads to the "in progress, come
  back later or comment on GitHub issues" page. This item is the routine for what happens to the comments: read the issues, decide, and either build,
  park or say no.
- **Why:** the page is a cheap way to find out what people (and you) actually want before building it. Without a decision step it only collects
  wishes. Several items are outside the product scope on purpose ([01-product-scope.md](../../docs/01-product-scope.md): friends, leagues, XP, public
  decks, accounts and sync), so they need an honest answer, not a perpetual "soon".
- **Where:** [features.ts](../../apps/web/src/features/comingSoon/features.ts) holds every placeholder (one slug and one title each). The "Suggest this
  on GitHub" button opens a new issue titled `Feature request: <title>`, so requests can be grouped by that title.
- **What each placeholder maps to today:**

  | Placeholder (slug)                                                       | Closest backlog item or decision                                                                                                                                   |
  | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `add-material`, `more`                                                   | [B4](../partially-done/B04-csv-tsv-import-and-export.md) (file and text import, `paste` built) and [B9](B09-optional-ai-byok.md) (AI, blocked)                     |
  | `youtube`                                                                | Needs a server or an AI provider; not planned                                                                                                                      |
  | `history`                                                                | Stats already show streak and heatmap; a history list is new                                                                                                       |
  | `notifications`                                                          | [B18](B18-offline-awareness.md) covers connection notices only                                                                                                     |
  | `profile`                                                                | Settings today; a profile needs accounts, which are not planned                                                                                                    |
  | `social`, `study-groups`, `classmates`, `challenge-friends`, `join-game` | [B25](B25-social.md): planned as an opt-in feature on Supabase ([ADR 0010](../../docs/adr/0010-optional-social-supabase.md)); remove each entry as its slice ships |     |
  | `gems`, `streak`                                                         | Not planned (gamification); the real day streak already shows in the top bar                                                                                       |

- **Slices:** (1) a monthly pass over issues titled `Feature request: …`: label them, link duplicates, answer each with build, park or no. (2) When a
  placeholder is built, delete its entry from `features.ts` and link the real route instead; the `shell.spec.ts` list of placeholders shows what is left.
- **Accept:** every open `Feature request` issue has an answer and a label; `features.ts` lists only things that are still unbuilt.
- **Never:** invent accounts, a server or tracking to serve a placeholder; they conflict with the browser-only, private design. The one exception is the
  opt-in Social feature decided in [ADR 0010](../../docs/adr/0010-optional-social-supabase.md) and planned in [B25](B25-social.md).
