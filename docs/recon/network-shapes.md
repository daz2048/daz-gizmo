# Gizmo network shapes

Generated from authenticated, read-only UI observation on 2026-11-30. This document contains types and
keys only. It contains no card text, account data, headers, tokens, or query values.

## Deck list

- Route observed: `proxy.gizmo.ai/data/decks/v1`
- Query keys: `includeChildDecks`, `archived`, `includeStudyPathProgress`, repeated `permissions`,
  `offset`, `limit`
- Top-level response:
  - page: `hasMore:boolean`, `items:array`, `limit:number`, `nextOffset:number|null`,
    `offset:number`
  - item: `archived:boolean`, `deck:object`, `permission:string`,
    `studyPathProgress:number|null`
  - `deck`: `active:boolean`, `cardAttributeCount:number`, `cardCount:number`, `colour:string`,
    `createdAt:string`, `deckId:number`, `descendantCardCount:number|null`, `name:string`,
    owner metadata, `ownerId:number`, `sourceDeckId:number|null`

Owner and permission fields are not included in the public source snapshot.

## Deck detail

- UI route: `app.gizmo.ai/decks/:id/materials`
- JSON shape:
  - `active:boolean`, `archived`/active state, `deck_id:number`, `name:string`,
    `description:string|null`, `colour:string`, `created_on:string`, `last_added_to:string`,
    `public:boolean`, `verified:boolean`
  - `parent_deck_id:number|null`, `parent_deck_id_path:number[]`, `parent_deck_path:string[]`
  - `direct_num_cards:number`, `total_num_cards:number`, `next_offset:number|null`
  - `child_decks:object[]`; every child repeats the same deck-detail shape and is the recursive
    traversal source
  - metadata arrays: `tags:string[]`, `tag_models:object[]`

## Direct cards

- UI route: `app.gizmo.ai/decks/:id/all-cards`
- Page response:
  - `deck_id:number`, `offset:number`, `max_num:number`, `total_cards:number`,
    `cards:object[]`
  - transport/status: `status:number`, `success:boolean`, `task_status:null`
- Card:
  - identity/state: `card_id:number`, `deck_id:number`, `archived:boolean`, `starred:boolean`,
    `created_on:string`, `updated_at:string`
  - source: `card_source:string`, `classifier_statement:string`, `statement:string`
  - media: `image_url:string|null`, `image_urls:array`
  - `question_source:object|null`
- `question_source.question`:
  - `question_format:string`
  - `answer_options:string|array|null`
  - `prompt:{front:string,back:string}`
  - `segments:{<segment-id>:{source:string,state:string,type:string,updated_at:string,value:string}[]}`
  - `segment_coordinates:object|null`
- Current observed cards use `question_format = CLOZE`. Correct segments are linked from `prompt`
  using `[text](#segment-id)` and become highlighted rich text in the app.

## Deck-owned materials

- Route observed: `proxy.gizmo.ai/data/decks/v1/:id/notes?offset&limit`
- Cached material query is keyed by deck. Exact material JSON is archived by the source-snapshot
  layer even when julia-studyfox has no native table for that material yet.
- The authenticated UI also offers imports, lessons, and files. They are captured only when returned
  by an allowlisted deck/material endpoint and are never confused with account/social/profile data.

## Pagination and hierarchy

- Direct cards use the existing `offset`/`total_cards` page count; do not use a parent deck's
  `all-cards` page as proof that all descendants were captured.
- Every node with `child_decks` must be visited. `total_num_cards` equals direct cards plus its
  immediate children’s totals.
- A parent’s aggregate count is not evidence that its descendants were reached.

## Media

- Observed host: `assets.gizmo-apis.com`
- URL pattern is host/path only for docs; signed query values are never recorded here.
- Media is downloaded sequentially with the existing allowlist and stored by SHA-256.
