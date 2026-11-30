# 02 — Imports

Built from the real `import` / `export … from` statements (static and `import()`), not from the docs. Dashed arrows are
type-only imports or lazy `import()` calls.

## Workspace packages and external libraries

`packages/core` is the only internal dependency, and it depends on nothing but `zod` and `ts-fsrs`, so it can run in the
browser and in Node.

```mermaid
flowchart LR
  subgraph workspaces["npm workspaces"]
    web["apps/web<br/>@julia-studyfox/web"]
    core["packages/core<br/>@julia-studyfox/core"]
    exp["tools/gizmo-export<br/>@julia-studyfox/gizmo-export"]
  end

  web --> core
  exp --> core

  subgraph coredeps["core runtime deps"]
    zod["zod 4"]
    fsrs["ts-fsrs 6"]
  end
  core --> zod
  core --> fsrs

  subgraph webdeps["web runtime deps"]
    react["react 19 + react-dom"]
    router["react-router-dom 7"]
    dexie["dexie 4"]
    dexiehooks["dexie-react-hooks"]
    marked["marked"]
    purify["dompurify"]
    katex["katex"]
    minisearch["minisearch"]
    ulid["ulid"]
  end
  web --> react
  web --> router
  web --> dexie
  web --> dexiehooks
  web --> marked
  web --> purify
  web --> katex
  web --> minisearch
  web --> ulid

  subgraph expdeps["exporter runtime deps"]
    playwright["playwright"]
    commander["commander"]
    node["node:fs · node:path · node:crypto<br/>node:readline · node:url"]
  end
  exp --> playwright
  exp --> commander
  exp --> node

  classDef web fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef exp fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef ext fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
  class web web
  class core lib
  class exp exp
  class zod,fsrs,react,router,dexie,dexiehooks,marked,purify,katex,minisearch,ulid,playwright,commander,node ext
```

`dexie-export-import` is declared in `apps/web/package.json` but is not imported anywhere in the source; backups use the
app's own `ExportBundle` serializer instead.

## `apps/web/src`: folder-level graph

Every feature reads from `db/`, `components/` and `lib/`, so those three edges are drawn once from the group. The edges that
are drawn individually are the **cross-feature** ones, which are the couplings worth knowing about.

```mermaid
flowchart TB
  subgraph entry["entry"]
    main["main.tsx"]
    app["App.tsx"]
    routes["routes.tsx"]
    home["HomePage.tsx"]
  end

  subgraph features["features/"]
    decks["decks"]
    cards["cards"]
    study["study"]
    importExport["importExport"]
    search["search"]
    stats["stats"]
    settings["settings"]
  end

  components["components/<br/>AppShell · DbContext · Markdown · Dialog …"]
  lib["lib/<br/>markdown · binary · fileAccess · time · format · hooks · ids"]

  subgraph db["db/"]
    repos["repositories/*"]
    dexie["dexie.ts"]
    migrations["migrations.ts"]
    persist["persist.ts"]
    types["types.ts"]
  end

  core["@julia-studyfox/core"]

  main --> app --> routes
  app --> dexie
  app --> persist
  entry --> components
  routes --> home
  routes --> decks
  routes --> study
  routes --> search
  routes --> settings
  home --> decks
  home --> stats

  features --> components
  features --> lib
  features --> db

  decks --> cards
  decks --> search
  decks -. "Retention type" .-> stats
  settings --> importExport
  stats --> settings
  study --> settings
  components -- "AppShell shows BackupBanner" --> importExport

  components --> dexie
  components --> lib
  repos --> dexie
  repos --> types
  repos --> lib
  dexie --> migrations
  dexie --> types
  persist --> dexie
  persist --> repos

  features -. "cards, study, search,<br/>settings, importExport" .-> core
  db -. "row types, contentHash" .-> core

  classDef web fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  class main,app,routes,home,decks,cards,study,importExport,search,stats,settings,components,lib,repos,dexie,migrations,persist,types web
  class core lib
```

Things to notice:

- `components/` is not a leaf: `AppShell` reaches up into `features/importExport` for the backup banner.
- `features/settings` owns `studySettings.ts`, which `study` and `stats` import, so Settings is a dependency of both rather than
  a page only.
- `db/` never imports from `features/` or `components/`, and `lib/` never imports from `db/`.

## `packages/core`: module graph

`index.ts` re-exports everything. The only upward edge, `content/face` → `schema/card`, is type-only, so there is no runtime
import cycle between `schema/` and `content/`.

```mermaid
flowchart LR
  index["index.ts<br/>(barrel)"]

  subgraph schema["schema/"]
    common["common.ts<br/>Id · Timestamp · Rich · Origin"]
    card["card.ts"]
    deck["deck.ts<br/>Folder · Deck · Media"]
    schedule["schedule.ts<br/>Schedule · ReviewLog"]
    bundle["bundle.ts<br/>ExportBundle · parseBundle<br/>checkBundleIntegrity"]
  end

  subgraph content["content/"]
    highlight["highlight.ts"]
    media["media.ts"]
    hash["hash.ts"]
    face["face.ts<br/>cardFace · cardHighlights"]
  end

  subgraph questions["questions/"]
    rng["rng.ts"]
    grade["grade.ts"]
    generate["generate.ts<br/>buildQuestion"]
  end

  subgraph scheduler["scheduler/"]
    blanking["blanking.ts"]
    sched["index.ts<br/>createScheduler"]
  end

  fsrs["ts-fsrs"]
  zod["zod"]

  card --> common
  deck --> common
  schedule --> common
  bundle --> card
  bundle --> deck
  bundle --> schedule
  bundle --> common
  bundle --> face
  bundle --> media
  face -. "type" .-> card
  face --> highlight
  face --> media
  rng --> hash
  grade -. "type" .-> schedule
  generate --> face
  generate --> highlight
  generate --> blanking
  generate --> grade
  generate --> rng
  generate -. "types" .-> card
  generate -. "types" .-> schedule
  sched -. "type" .-> schedule
  sched --> fsrs
  schema --> zod

  index --> schema
  index --> content
  index --> questions
  index --> scheduler

  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef ext fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
  class index,common,card,deck,schedule,bundle,highlight,media,hash,face,rng,grade,generate,blanking,sched lib
  class fsrs,zod ext
```

## `tools/gizmo-export`: commands and shared infrastructure

`cli.ts` loads each command with a lazy `import()`, so `--help` and unrelated commands never pull in Playwright.
`guard.ts` and `redact.ts` are the safety hubs: almost everything that touches the network or the disk goes through one of them.

```mermaid
flowchart TB
  cli["cli.ts<br/>commander"]

  subgraph commands["commands/"]
    login["login"]
    recon["recon"]
    cmdconfig["config"]
    assisted["extractAssisted"]
    auto["extractAuto"]
    mediacmd["media"]
    normcmd["normalize"]
    verifycmd["verify"]
    session["session<br/>openSession"]
    shared["shared"]
  end

  subgraph infra["shared infrastructure"]
    browser["browser.ts<br/>Playwright context"]
    capture["capture.ts<br/>RawStore"]
    guard["guard.ts<br/>checkRequest · Throttle · KillSwitch"]
    redact["redact.ts<br/>redactJson · urlPattern"]
    cfg["config.ts"]
    paths["paths.ts"]
    errors["errors.ts"]
    debug["debug.ts"]
    help["help.ts"]
  end

  cli -. "lazy import()" .-> login
  cli -. "lazy import()" .-> recon
  cli -. "lazy import()" .-> cmdconfig
  cli -. "lazy import()" .-> assisted
  cli -. "lazy import()" .-> auto
  cli -. "lazy import()" .-> mediacmd
  cli -. "lazy import()" .-> normcmd
  cli -. "lazy import()" .-> verifycmd
  cli --> cfg
  cli --> debug
  cli --> guard
  cli --> help
  cli --> paths
  cli --> redact
  cli --> shared

  recon --> session
  assisted --> session
  auto --> session
  auto --> assisted
  login --> browser
  mediacmd --> browser
  mediacmd --> guard
  verifycmd --> normcmd
  session --> browser
  session --> guard
  session --> redact
  browser --> capture
  browser --> guard
  browser --> redact
  capture --> redact
  guard --> cfg
  guard --> errors
  cfg -. "type" .-> paths
  paths --> errors
  debug --> redact

  classDef exp fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef hub fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class cli,login,recon,cmdconfig,assisted,auto,mediacmd,normcmd,verifycmd,session,shared,browser,capture,cfg,paths,errors,debug,help exp
  class guard,redact hub
```

## `tools/gizmo-export`: normalise, media and verify internals

`normalize/pipeline.ts` is the only place that turns captured responses into an `ExportBundle`. The exporter uses
`@julia-studyfox/core` here (pipeline, `bundleStats`, `mediaRewrite`, the mappers) and in `verify/`.

```mermaid
flowchart LR
  normcmd["commands/normalize"]
  mediacmd["commands/media"]
  verifycmd["commands/verify"]

  subgraph normalize["normalize/"]
    raw["raw.ts<br/>loadRawRun · csvAsResponses"]
    csv["csv.ts"]
    pipeline["pipeline.ts<br/>normalizeResponses"]
    rewrite["mediaRewrite.ts"]
    stats["bundleStats.ts"]
    ids["ids.ts"]
    subgraph mappers["mappers/"]
      mindex["index.ts<br/>MAPPERS registry"]
      gizmov1["gizmo-v1.ts<br/>(recursive recon-driven mapper)"]
      simplecsv["simple-csv.ts"]
      build["build.ts"]
      mtypes["types.ts"]
    end
  end

  subgraph mediamod["media/"]
    collect["collect.ts"]
    download["download.ts"]
  end

  verifymod["verify/verify.ts"]
  guard["guard.ts"]
  redact["redact.ts"]
  core["@julia-studyfox/core"]

  normcmd --> raw
  normcmd --> csv
  normcmd --> pipeline
  normcmd --> download
  mediacmd --> raw
  mediacmd --> collect
  mediacmd --> download
  verifycmd --> verifymod

  raw --> simplecsv
  pipeline --> mindex
  pipeline --> rewrite
  pipeline --> stats
  pipeline --> collect
  pipeline -. "types" .-> download
  mindex --> gizmov1
  mindex --> simplecsv
  mindex -. "type" .-> mtypes
  mtypes -. "type" .-> download
  simplecsv --> build
  build --> ids
  rewrite --> collect
  collect --> guard
  collect --> redact
  download --> guard
  download --> redact
  download --> collect
  verifymod --> stats
  verifymod -. "type" .-> pipeline

  pipeline --> core
  rewrite --> core
  stats --> core
  verifymod --> core
  mappers --> core

  classDef exp fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef hub fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class normcmd,mediacmd,verifycmd,raw,csv,pipeline,rewrite,stats,ids,mindex,gizmov1,simplecsv,build,mtypes,collect,download,verifymod exp
  class core lib
  class guard,redact hub
```
