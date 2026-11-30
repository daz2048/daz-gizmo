# 01 — Architecture overview

Companion to [docs/02-architecture.md](../docs/02-architecture.md).

## System context

Everything runs on your machine. The only network traffic is the exporter talking to gizmo.ai (as you, in a visible
browser) and, in future, an optional bring-your-own-key AI provider.

```mermaid
flowchart LR
  you(["You"])

  subgraph gizmo["gizmo.ai (third party)"]
    gui["Gizmo web app"]
    api["JSON API + image hosts"]
  end

  subgraph tool["tools/gizmo-export (Node + Playwright, run locally)"]
    cli["CLI<br/>login · recon · extract · media<br/>normalize · verify"]
  end

  subgraph files["data/ on disk"]
    raw["raw/ · media/ · .browser-profile/<br/>(gitignored)"]
    bundles["bundles/*.json<br/>ExportBundle v4, source=gizmo"]
    backups["backups/*.json<br/>ExportBundle v4, source=app-backup"]
  end

  subgraph browser["Browser (Chromium, localhost:5173)"]
    app["apps/web<br/>React 19 + Vite"]
    core["packages/core<br/>schemas · content · questions · FSRS"]
    idb[("IndexedDB<br/>Dexie 'daz-gizmo'")]
  end

  you -- "logs in, opens decks" --> gui
  gui <--> api
  cli -. "observes JSON responses" .-> api
  cli -- "writes" --> raw
  cli -- "normalize" --> bundles
  you -- "Import bundle (file picker)" --> app
  bundles --> app
  raw -- "images via Load media folder" --> app
  app --> core
  app <--> idb
  app -- "Export backup<br/>(File System Access or download)" --> backups
  backups -- "Restore" --> app
  cli --> core

  classDef web fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef exp fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef secret fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class app,idb web
  class core lib
  class cli exp
  class raw secret
```

The `ExportBundle v4` JSON is the single contract: the exporter writes it, the app imports it, and the app's own backup is
the same shape, so import and restore share one code path (see [03-app-flows.md](03-app-flows.md)).

## Runtime layers inside the app

Dependencies only point downwards. `packages/core` has no framework or browser dependency.

```mermaid
flowchart TB
  main["main.tsx<br/>createRoot + StrictMode"]
  app["App.tsx<br/>DbProvider · ToastProvider · BrowserRouter"]
  routes["routes.tsx<br/>AppShell + pages"]

  subgraph features["features/"]
    direction LR
    decks["decks"]
    cards["cards"]
    study["study"]
    importExport["importExport"]
    search["search"]
    stats["stats"]
    settings["settings"]
  end

  subgraph shared["shared UI + helpers"]
    direction LR
    components["components/<br/>Button · Dialog · Field · Markdown · Toast"]
    lib["lib/<br/>markdown · binary · fileAccess · time · hooks"]
  end

  subgraph persistence["db/"]
    direction LR
    repos["repositories/<br/>folders · decks · cards · schedule<br/>media · settings · counts · importRuns"]
    dexie["dexie.ts · migrations.ts · persist.ts"]
  end

  core["packages/core<br/>(pure TypeScript)"]
  idb[("IndexedDB")]

  main --> app --> routes --> features
  features --> components
  features --> lib
  features --> repos
  components --> lib
  repos --> dexie --> idb
  repos --> lib
  features -. "types, parsing,<br/>question engine, FSRS" .-> core
  repos -. "types" .-> core

  classDef web fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef lib fill:#dcfce7,stroke:#15803d,color:#14532d
  class main,app,routes,decks,cards,study,importExport,search,stats,settings,components,lib,repos,dexie web
  class core lib
```

## What is in git and what never is

`data/bundles/` and `data/backups/` are text-only and tracked. Anything that can hold session cookies, raw third-party
payloads or binary images stays out of git (see [data/README.md](../data/README.md) and `.gitignore`).

```mermaid
flowchart LR
  subgraph tracked["Tracked in the private repo (text only)"]
    src["apps/ · packages/ · tools/ · docs/ · diagrams/"]
    bundles["data/bundles/<br/>gizmo-export-date.json + .report.json"]
    backups["data/backups/<br/>julia-studyfox-backup-stamp.json"]
    shapes["docs/recon/network-shapes.md<br/>(shapes only, no content or tokens)"]
  end

  subgraph ignored["Never committed"]
    profile[".browser-profile/<br/>live session cookies — delete after export"]
    raw["raw/ + raw/recon/<br/>captured third-party responses"]
    media["media/SHA256.ext + index.json<br/>include in your machine backup"]
    pdf["pdf/<br/>optional Print → PDF copies"]
    run[".run/config.json<br/>hosts found by recon"]
  end

  redact["redact.ts<br/>mandatory before anything is persisted"]
  raw --- redact
  shapes --- redact

  classDef ok fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef bad fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class src,bundles,backups,shapes ok
  class profile,raw,media,pdf,run bad
```
