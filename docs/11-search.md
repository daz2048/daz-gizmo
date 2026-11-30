# Search

One search finds decks, subdecks and cards. It runs in this browser over what the deck pages show (MiniSearch): no server, no network, and nothing
about a search is stored or sent anywhere. Backlog item: [B26](../backlog/done/B26-search-across-decks-and-subdecks.md).

## How it behaves

- **Where to search**
  - **Search page** (`/search`: sidebar → Search, or the search box on Home): every deck and card. The words are kept in the address (`?q=`), so a
    reload, Back or a shared link shows the same results.
  - **Top bar:** a box on every page except Home, Search and Study. Enter opens the Search page with your words. On a phone it is a magnifier
    button that opens the Search page.
  - **Keys:** `/` or Ctrl/Cmd+K focuses the search box on screen and selects its text. They only move focus, never the page, and do nothing while
    you type in a field, while a dialog is open, while composing text, or during a study session (which uses keys for answers).
  - **A deck with subdecks:** its page has "Search in this deck and its subdecks". Results come from that deck and everything beneath it; Back from
    a result returns to the same results.
  - **A deck's cards:** the box on a deck page still filters that deck's own cards. Once you type, "Search all of “…”" (the deck it sits in) and
    "Search all decks" carry the same words to a wider search.
- **What is found:** decks and subdecks by title and description; cards by every face and option (front, back, choices, pairs, highlights); archived
  decks, marked **Archived**. A deck with subdecks is one result, found by its own name and by its cards' deck name and description. Notes do not exist
  yet, and settings and review history are never searched. An image counts only through its alt text: the hash in `![](media:<sha256>)` is never
  matched or shown.
- **Matching** ([searchText.ts](../apps/web/src/features/search/searchText.ts)):
  - Case and accents are ignored for Latin letters: `wladze` finds `władze`, `strasse` finds `Straße`. Other scripts keep their marks (Ukrainian
    `й` and `ї` are letters of their own).
  - Whitespace, punctuation and emoji split words, so an emoji in a deck name never hides it. Other symbols stay inside a word (`c++`, `x+y`); a lone
    `+` or `=` is not a word.
  - Every word must match. The word being typed may be unfinished, and so may earlier words of three or more letters. A word of 5–7 letters
    tolerates one typo, 8 or more two. A match in a title counts double.
- **Results:** decks first, then cards. Each shows its kind, where it lives (`in A › B › C`: the nearest three levels, the whole path in the
  tooltip) and the matched words marked with `<mark>` (React text, never injected HTML). A snippet is the first 140 characters, cut around the first
  match when that lies further in. The first 20 decks and 50 cards show; "Show more" adds more.
- **Scope:** `/search?q=…&in=folder:<id>` (or `deck:<id>`) searches only that place and what lies beneath it, with a "Searching in …" line and a
  "Search everywhere" link. The place itself is not a result of searching inside it. A place that no longer exists is ignored.

## Where things are

| What                                        | Where                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Words, folding, marking, snippets           | `apps/web/src/features/search/searchText.ts` (the index, the query and the highlighter all use `tokenize`/`termOf`) |
| Index, places and scope, grouped search     | `features/search/searchIndex.ts`                                                                                    |
| The index for a screen, kept fresh          | `features/search/useSearchIndex.ts`                                                                                 |
| `?q=` box state, `searchPath()`             | `features/search/searchQuery.ts`                                                                                    |
| Results list, marked text                   | `features/search/SearchResults.tsx`, `Highlighted.tsx`                                                              |
| Search page                                 | `features/search/SearchPage.tsx`                                                                                    |
| Top-bar box and keys                        | `features/search/QuickSearch.tsx`, `useSearchShortcut.ts`; mounted in `components/AppShell.tsx`                     |
| Search in a deck with subdecks, deck filter | `features/decks/FolderPage.tsx`, `DeckPage.tsx`                                                                     |
| What text a card gives to search            | `packages/core/src/content/face.ts` (`cardSearchText`, `plainText`)                                                 |
| Interface text                              | `apps/web/src/i18n/locales/<lang>/search.json`; `decks.json` for `deck.search*` and `folder.search*`                |

## How the index works

- **Places.** The index is built from the same tree the deck pages show. Every folder and deck gets a place: its address, its trail of titles from the
  top level, and the list of folders above it. A scope is a test against that list. A folder's own cards (a Gizmo deck with subdecks keeps cards of
  its own) share the folder's trail. A card whose deck is gone is skipped, and archived decks keep their folder's trail but are marked archived.
- **Freshness.** The index is built on first use and dropped when a folder, deck or card changes. Dexie hooks drop it at once for this tab's writes,
  so a search right after an edit never sees old data. Hooks cannot see other tabs, so while a search screen is open a Dexie `liveQuery` on the three
  tables reports their writes too; screens then rebuild and keep showing the previous results meanwhile. A build waits for that watcher's first
  reading, so a write that races it cannot be missed. When the last search screen closes, or the database does, the watcher stops and the index is
  dropped, because changes are no longer being watched. An index is never kept when it was read inside a write transaction (it could roll back).
- **No stored data.** The index lives in memory and is rebuilt from the tables. There is no Dexie or `ExportBundle` change.
- **Size.** Measured on the real Gizmo catalogue (168 folders, 435 decks, 2,705 cards; Node with `fake-indexeddb`, so a browser's IndexedDB reads
  will differ): 3,240 documents and 6,992 terms; about 60–90 ms to read and index everything, about 9 MiB of heap, and 0.05–0.2 ms per query.
  [scale.test.ts](../apps/web/tests/scale.test.ts) keeps 2,200 cards within budget.

## Adding something to search (for example notes, B08)

1. Add the kind to `SearchDoc['kind']` and push its documents in `indexRows`, with a `place` key that exists in `places`, so a result shows where it
   lives and a scope covers it.
2. Add its table to the `buildSearchIndex` transaction, the three hook loops in `storeFor` and the `liveQuery` in `watch`, so edits refresh results.
3. Show it: `SearchHit['kind']`, `ResultItem` and a new `Section` in `SearchResults.tsx`, with a heading in all six `search.json` files.
4. Extend `search.test.ts`, `searchPage.test.tsx` and `e2e/search.spec.ts`. `contract.i18n` fails until every language has the new keys.

## Checks

- Unit: `search.test.ts` (words, folding, marking, snippets, places, scope, freshness including a write racing a build), `searchPage.test.tsx` (page,
  scope line, show more, `?q=`), `quickSearch.test.tsx` (top bar and keys), `deckPages.test.tsx` (folder search, deck filter and its links),
  `scale.test.ts`, and `packages/core/tests/content.test.ts` (media hashes stay out of search text). The `search` area in `scripts/test/inventory.ts`
  runs them; `shell` and `cards` reach it through `alsoRun`.
- e2e `search.spec.ts`: results grouped with where they live, emoji and accents, archived decks, a folder's scoped search with Back and the widening
  links, the top-bar box and keys, and results that refresh when another tab edits a card. `mobile.spec.ts` covers `/search` at phone width.

## Known limits

- **Words, not phrases.** `quadratic equation` finds cards holding both words anywhere. There is no quoted-phrase or exclusion syntax, and no
  filters by archived state, card type or deck.
- **Text without spaces** (Chinese, Japanese, Thai) is not split into words: a run of it is one word, so only its start matches.
- **Notes** (a deck's Materials tab) do not exist in the app yet, so there is nothing to search; see the steps above.
- **My decks** lists top-level decks only and has no filter of its own; use Search from there.
- Ranking is MiniSearch's with a double weight on titles. Nothing learns from what you open.
