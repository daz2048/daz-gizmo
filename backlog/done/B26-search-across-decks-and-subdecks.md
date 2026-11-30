# B26 — Search across decks and subdecks

**Status:** Done (PR #29) · **Priority:** P2 · **Size:** L · **Depends on:** none · **Related:** [B08](../to-do/B08-notes.md) (notes would be one more kind
of result), [B23](../to-do/B23-mobile-follow-ups.md) (a Search tab on a phone's bottom bar)

**Delivered:** 2026-11-30, PR #29 (0.29.0). How it works and where it lives: [11-search.md](../../docs/11-search.md).

## Goal

Find any deck, subdeck or card from any page, see where it lives, and search inside one deck and everything beneath it.

## What main had

Global search already existed (PR #21 added the highlighting): one MiniSearch index of decks and cards, a Search page, a Home prompt, a sidebar link and
a filter on a deck's own cards. Run against the real catalogue (168 folders, 435 decks, 2,705 cards) it had these gaps:

- Folders (decks with subdecks) were not indexed, so 100 of the 168 could not be found by name.
- No way to search beneath one deck, and a result did not say where it lives, although many decks are named alike.
- Emoji and accents defeated matching: `wladze` found 12 cards where `władze` found 50.
- A card could outrank the deck of the same name; archived decks were mixed in unmarked; media hashes leaked into titles and matches.
- The index learned about changes only through hooks, which see this tab's writes only.

Speed was never the problem (about 0.2 ms a query), so there is no Dexie or `ExportBundle` change.

## Decisions

1. **The index stays in memory** and is rebuilt from the tables; nothing is stored, so there is no schema change and no migration.
2. **One `places` map** built from the same tree the deck pages show (`buildDeckTree`): each folder and deck has an address, a trail of titles and the
   list of folders above it. Scope, location text and archived marking all read it, so they cannot disagree with the pages.
3. **A folder is a result of its own,** merged with its own cards' deck (a Gizmo deck with subdecks keeps cards of its own), which shares its trail.
   Archived decks are results too, marked, and open the deck page.
4. **Words, not characters:** whitespace, punctuation and emoji split words; other symbols stay (`c++`); Latin letters ignore case and accents
   (`ł`, `ø`, `ß` included); other scripts keep their marks. The index, the query and the highlighter share one tokenizer, so a word is marked exactly
   when it matched.
5. **Decks first, then cards,** each group counted and limited (20 and 50, "Show more"), so a card cannot hide the deck it belongs to.
6. **Fresh in every tab:** hooks drop the index at once for this tab's writes; while a search screen is open a live query reports other tabs' writes,
   and a build waits for that watcher's first reading so a racing write cannot be missed.
7. **Scope lives in the address** (`/search?q=…&in=folder:<id>`), so Back, reload and shared links keep it. A folder page has its own box, which
   shows scoped results in place.
8. **Keys only move focus:** `/` and Ctrl/Cmd+K focus the search box on screen; they never navigate and stay out of the way of typing, dialogs and
   study. The top-bar box is absent on Home, Search and Study.
9. **Media hashes never reach search text** (`plainText` in `packages/core`), so a card with an image no longer matches its own hash.

## Slices (one PR)

S1 engine and S2 results page (together, because the result shape changed for both) · S3 search inside a deck with subdecks, with widening links from
a deck's own filter · S4 top-bar box and keys.

## Tests

- Unit: `search.test.ts` (words, folding, marking, snippets, places, scope, freshness including a write racing a build), `searchPage.test.tsx`,
  `quickSearch.test.tsx`, `deckPages.test.tsx` (folder search, deck filter), `scale.test.ts`; core `content.test.ts` for media hashes.
- e2e `search.spec.ts`: grouped results with their location, emoji and accents, archived decks, scoped folder search with Back and widening, top bar and
  keys, and a card edited in another tab. `mobile.spec.ts` covers `/search` at phone width.
- Measured on the real catalogue: about 60–90 ms to build, about 9 MiB, 0.05–0.2 ms a query ([11-search.md](../../docs/11-search.md)).

## Not in scope (follow-ups)

- A filter on the My decks list (it lists top-level decks only; Search covers the rest for now).
- Searching notes, once [B08](../to-do/B08-notes.md) exists: one more kind of result, steps in [11-search.md](../../docs/11-search.md).
- Filters (archived, card type) and phrase or exclusion syntax; a Search tab on a phone's bottom bar ([B23](../to-do/B23-mobile-follow-ups.md)).
