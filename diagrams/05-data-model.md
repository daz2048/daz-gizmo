# 05 — Data model

IndexedDB tables, the `ExportBundle v4` contract and the card types. Sources: [db/migrations.ts](../apps/web/src/db/migrations.ts),
[db/types.ts](../apps/web/src/db/types.ts) and [packages/core/src/schema](../packages/core/src/schema). Prose version:
[docs/03-data-model.md](../docs/03-data-model.md).

## IndexedDB tables (Dexie, version 2)

Ids are ULIDs for local items; imported items keep a deterministic id derived from the Gizmo id. Timestamps are epoch
milliseconds. References between tables are plain ids (IndexedDB has no foreign keys), enforced by the import and by
`checkBundleIntegrity`.

```mermaid
erDiagram
  folders ||--o{ folders : "parentId"
  folders |o--o{ decks : "folderId"
  decks ||--o{ cards : "deckId"
  cards ||--o| schedule : "cardId"
  cards ||--o{ reviewLogs : "cardId"
  decks ||--o{ reviewLogs : "deckId"
  deletions ||--o{ reviewLogs : "cardId of a deleted card"
  cards }o--o{ media : "media:SHA256 in Markdown, or image_question.mediaId"

  folders {
    string id PK
    string parentId FK "idx"
    string name
    int position
    int createdAt
    int updatedAt
    json origin "optional"
  }
  decks {
    string id PK
    string folderId FK "idx"
    string title
    string description "optional"
    int archivedAt "optional"
    int createdAt
    int updatedAt
    json origin "idx origin.gizmoId"
  }
  cards {
    string id PK
    string deckId FK "idx, [deckId+position]"
    string type "one of 7 card types"
    int position
    json content "typed by type, see below"
    boolean starred "not indexed"
    string contentHash "local only"
    int createdAt
    int updatedAt
    json origin "idx origin.gizmoId"
  }
  schedule {
    string cardId PK
    int due "idx, [state+due]"
    int state "idx, 0 New 1 Learning 2 Review 3 Relearning"
    float stability
    float stabilityFast
    float difficulty
    float scheduledDays
    int learningStep
    int reps
    int lapses
    int lastReview "nullable"
  }
  reviewLogs {
    string id PK
    string cardId FK "idx"
    string deckId FK "idx"
    int rating "1 to 4"
    int state "state before"
    int reviewedAt "idx"
    int due
    float scheduledDays
    float stability
    float difficulty
    string questionKind "flashcard, typing, multiple_choice, true_false, multi_select, order_items, match_pairs"
    boolean correct
    int durationMs
  }
  media {
    string id PK "sha-256 of the bytes"
    string mime
    int size
    blob blob "optional until loaded"
    string sourceUrl "optional"
  }
  deletions {
    string kind PK "deck or card, [kind+id]"
    string id PK "the deleted deck or card id"
    string gizmoId "optional"
    int deletedAt
  }
  settings {
    string key PK
    json value
  }
  importRuns {
    string id PK
    int startedAt "idx"
    int finishedAt
    string source
    string bundleHash
    string mode "merge or replace"
    boolean overwrite
    json counts
  }
```

Notes:

- `starred` is deliberately **not** indexed: booleans are not valid IndexedDB keys, so such an index would stay empty.
- `schedule` is the flat, JSON-friendly FSRS state, one row per card (primary key `cardId`), so the algorithm stays swappable.
- `contentHash` is added on write by `withContentHash` and stripped from backups.
- The `notes` table in the docs is Phase 2/3 and does not exist yet.
- Deleting a deck or card removes it and its `schedule` rows but keeps its `reviewLogs`, and records a `deletions` row
  (`deleteCardsByIds`, `deleteDeck`). Merge imports leave matching items out unless you choose to bring them back.

## What a backup contains

`AppDb.contentTables` is what a backup or bundle carries, plus the study preferences from `settings`: only the three keys the user has
explicitly saved (`study.newPerDay`, `study.questionMode`, `study.desiredRetention`), as an optional `settings.study` section.
Install-local rows (`lastBackupAt`, `persistAskedAt`) and `importRuns` stay on this install. A restore (replace) writes the saved
preferences back; a merge import leaves local ones alone.

```mermaid
flowchart LR
  subgraph all["AppDb.allTables"]
    subgraph content["contentTables"]
      folders["folders"]
      decks["decks"]
      cards["cards"]
      schedule["schedule"]
      logs["reviewLogs"]
      media["media"]
      deletions["deletions"]
    end
    subgraph local["install-local"]
      settings["settings<br/>study prefs · lastBackupAt · persistAskedAt"]
      runs["importRuns<br/>provenance and audit"]
    end
  end

  bundle["ExportBundle v4 JSON<br/>(backup, or Gizmo export)"]
  content -- "buildBackupBundle" --> bundle
  bundle -- "importBundle" --> content
  media -. "bytes only if 'include images'<br/>otherwise metadata only" .-> bundle
  settings -- "saved study prefs only<br/>(settings.study)" --> bundle
  bundle -. "restore (replace) only" .-> settings
  runs -. "never in a backup" .-x bundle

  wipe1["Settings: delete all data<br/>clears allTables"]
  wipe2["Replace import<br/>clears contentTables, keeps media listed in the bundle"]
  wipe1 -.-> all
  wipe2 -.-> content

  classDef keep fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef loc fill:#fef3c7,stroke:#b45309,color:#78350f
  class folders,decks,cards,schedule,logs,media,deletions,bundle keep
  class settings,runs loc
```

## `ExportBundle v4`

The single contract between the exporter and the app, and also the app's backup format. It is a zod schema in
`packages/core`, so both sides validate with the same code (`parseBundle`, then `checkBundleIntegrity`). Changing it needs a
version bump and a migration. v2 widened `ReviewLog.questionKind`, v3 added the optional `settings` section and v4 added
`deletions`; `parseBundle` upgrades a v1, v2 or v3 bundle by changing only its version.

```mermaid
classDiagram
  class ExportBundle {
    schema : daz-gizmo/bundle
    version : 4
    exportedAt : Timestamp
    source : gizmo or app-backup
  }
  class Deletion {
    kind : deck or card
    id
    gizmoId?
    deletedAt
  }
  class BundleSettings {
    study.newPerDay?
    study.questionMode?
    study.desiredRetention?
  }
  class Folder {
    id
    parentId?
    name
    position
  }
  class Deck {
    id
    folderId?
    title
    description?
    archivedAt?
  }
  class Card {
    id
    deckId
    type
    content
    position
    starred
  }
  class Media {
    id : sha-256
    mime
    size
    sourceUrl?
    dataBase64?
  }
  class Schedule {
    cardId
    due
    state
    stability
    difficulty
    lastReview
  }
  class ReviewLog {
    id
    cardId
    deckId
    rating
    questionKind
    correct
  }
  class Origin {
    source : gizmo
    gizmoId
    scrapedAt?
  }
  class IntegrityReport {
    errors
    warnings
  }

  ExportBundle *-- Folder : folders
  ExportBundle *-- Deck : decks
  ExportBundle *-- Card : cards
  ExportBundle *-- Media : media
  ExportBundle *-- Schedule : schedule
  ExportBundle *-- ReviewLog : reviewLogs
  ExportBundle *-- Deletion : deletions
  ReviewLog ..> Deletion : cardId may name a deleted card
  ExportBundle o-- BundleSettings : settings (optional)
  Folder o-- Origin
  Deck o-- Origin
  Card o-- Origin
  ExportBundle ..> IntegrityReport : checkBundleIntegrity
```

`checkBundleIntegrity` reports **errors** for duplicate ids, a missing parent folder, deck or card, and schedules or review logs
that point at an unknown card. It reports **warnings** for media referenced by a card but not listed, and for decks with no cards.

## Card types

`Card` is a zod discriminated union on `type`. Every text field is `Rich = { md: string }`: Markdown with `==highlight==` spans
(the quizzable words), `$…$` / `$$…$$` LaTeX, and images as `![alt](media:<sha256>)`.

```mermaid
classDiagram
  class Rich {
    md : Markdown string
  }
  class Card {
    type : discriminator
    content
  }

  class Qa {
    type : qa
    question : Rich
    answer? : Rich
  }
  class MultiSelect {
    type : multi_select
    question : Rich
    options : text Rich, correct boolean
  }
  class FillBlanks {
    type : fill_blanks
    text : Rich
  }
  class OrderItems {
    type : order_items
    prompt : Rich
    items : Rich list, stored in correct order
  }
  class MatchPairs {
    type : match_pairs
    prompt? : Rich
    pairs : left Rich, right Rich
  }
  class TrueFalse {
    type : true_false
    statement : Rich
    answer : boolean
  }
  class ImageQuestion {
    type : image_question
    mediaId : sha-256
    caption? : Rich
    labels : id, x, y, w, h, text (0 to 1)
  }

  Card <|-- Qa
  Card <|-- MultiSelect
  Card <|-- FillBlanks
  Card <|-- OrderItems
  Card <|-- MatchPairs
  Card <|-- TrueFalse
  Card <|-- ImageQuestion
  Qa ..> Rich
  FillBlanks ..> Rich
```

Which types can be asked how today:

| Type                                                       | Editor       | Studied as                                                 |
| ---------------------------------------------------------- | ------------ | ---------------------------------------------------------- |
| `qa`, `fill_blanks`                                        | yes          | typing, multiple choice or flashcard (highlights)          |
| `true_false`, `multi_select`, `order_items`, `match_pairs` | yes          | their own question kind; flashcard in flashcards-only mode |
| `image_question`                                           | no (Phase 2) | flashcard only, through `cardFace`                         |

## Changing the IndexedDB schema

`DB_VERSIONS` is append-only: never edit an entry once data has shipped. Every change needs a migration test.

```mermaid
flowchart LR
  edit["Add a new entry to DB_VERSIONS<br/>version n+1, only the changed stores,<br/>optional upgrade(tx)"]
  apply["applyVersions(db, versions)<br/>sorts by version, calls db.version(n).stores(...)<br/>and .upgrade(...) when present"]
  open["Dexie opens the database<br/>and runs upgrades from the stored version"]
  test["migration test (tests/db.test.ts)<br/>write a fixture with a frozen copy of the old schema,<br/>open it with the current code, check data, verno<br/>and that upgrade() ran"]
  edit --> apply --> open
  edit --> test
```
