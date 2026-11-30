# 06 — Gizmo export flow

How the cards get out of gizmo.ai and into the app. Code: [tools/gizmo-export](../tools/gizmo-export). Prose:
[docs/05-gizmo-rescue.md](../docs/05-gizmo-rescue.md).

The tool is read-only, single-threaded and throttled; it records what Gizmo's own UI already fetched while **you** open your
decks. It never sees or stores your credentials.

> Status: exercised against the real four-deck rescue. The `gizmo-v1` mapper is driven by the recon
> shapes and covered by synthetic fixtures; `normalize --csv` remains the manual fallback.

## Workflow and artifacts

```mermaid
flowchart TB
  you(["You"])

  subgraph tracks["Alternative tracks (no scraping)"]
    ta["Track A: data-access request to Gizmo<br/>docs/gizmo-data-request.md"]
    tb["Track B: Print to PDF per deck<br/>data/pdf/ then a CSV"]
  end

  login["1. export:login<br/>headed Chromium, you log in by hand"]
  recon["2. export:recon<br/>you browse My Decks and 1-2 decks<br/>endpoint shapes are recorded"]
  cfgset["config set apiHosts / mediaHosts / deckListUrl"]
  extract["3. export:run  (extract)<br/>assisted by default, auto is opt-in<br/>auto: --dry-run, --limit, --resume"]
  media["4. export:media<br/>download referenced images, sha-256 named"]
  snapshot["5. snapshot create<br/>dated exact source objects and diff"]
  normalize["6. export:normalize<br/>raw run or --csv to ExportBundle v4"]
  verify["7. export:verify<br/>schema, integrity, counts, media"]
  catalog["8. catalog build<br/>four lazy, self-contained root bundles"]
  ok{"ok?"}
  commit["9. review and commit<br/>(needs your explicit approval)"]
  app["Import in the app<br/>Public decks or Settings"]
  cleanup["Delete data/.browser-profile/<br/>(live session cookies)"]

  profile[/"data/.browser-profile/"/]
  shapes[/"docs/recon/network-shapes.md<br/>shapes only, leak-scanned"/]
  reconraw[/"data/raw/recon/run/"/]
  config[/"data/.run/config.json"/]
  raw[/"data/raw/run/responses/*.json<br/>manifest.json, checkpoint.json (auto)"/]
  mediaf[/"data/media/sha256.ext + index.json"/]
  bundle[/"imports_gizmo_ai/app-bundles/snapshot/*.json<br/>+ reports"/]
  archive[/"imports_gizmo_ai/snapshots/snapshot/<br/>+ content-addressed objects"/]

  you --> login --> profile
  login --> recon
  recon --> shapes
  recon --> reconraw
  recon --> cfgset --> config
  config --> extract
  profile -. "reused session" .-> extract
  extract --> raw
  raw --> media --> mediaf
  raw --> snapshot --> archive
  raw --> normalize
  mediaf --> normalize
  normalize --> bundle --> verify --> catalog --> ok
  ok -- "yes" --> commit --> app --> cleanup
  ok -- "no" --> extract

  ta -. "independent cross-check" .-> verify
  tb -. "normalize --csv" .-> normalize

  classDef cmd fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef secret fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  classDef safe fill:#dcfce7,stroke:#15803d,color:#14532d
  class login,recon,cfgset,extract,media,normalize,verify cmd
  class profile,reconraw,raw,mediaf,config secret
  class shapes,bundle safe
```

## Request guard and kill switch

`guard.ts` is the single source of truth for what the tool may request. Requests the **tool** makes (navigation, image downloads)
are always strict. Requests the **page** makes are only observed unless you opt into `--strict-guard`.

```mermaid
flowchart TB
  subgraph own["Requests the tool makes itself: navigation and media downloads"]
    o1["killSwitch.assertOk"]
    o2["throttle.wait<br/>jittered gap, default 2 to 4 s, floor 1 s, concurrency 1"]
    o3["checkRequest (guard.ts)"]
    o3a{"method GET or HEAD?"}
    o3b{"https?"}
    o3c{"host is app.gizmo.ai or on<br/>apiHosts / mediaHosts?"}
    send["send the request<br/>media: no automatic redirects,<br/>each hop re-checked, max 3"]
    refuse["refuse, log the reason"]
    o1 --> o2 --> o3 --> o3a
    o3a -- "no" --> refuse
    o3a -- "yes" --> o3b
    o3b -- "no" --> refuse
    o3b -- "yes" --> o3c
    o3c -- "no" --> refuse
    o3c -- "yes" --> send
  end

  subgraph page["Requests the Gizmo page makes"]
    p1["observeRequests<br/>method, host, URL pattern only<br/>bodies and headers never read"]
    p2{"--strict-guard?"}
    p3["observe only: nothing aborted"]
    p4{"checkRoute"}
    p5["abort non-GET, and xhr / fetch / eventsource<br/>to hosts not on the allowlist"]
    p6["continue"]
    p1 --> p2
    p2 -- "no (default)" --> p3
    p2 -- "yes" --> p4
    p4 -- "violates" --> p5
    p4 -- "ok" --> p6
  end

  subgraph kill["KillSwitch: once tripped, every caller must stop"]
    k1["HTTP 429 rate limited"]
    k2["HTTP 403 forbidden"]
    k3["cf-mitigated: challenge header"]
    k4["captcha text in the title, or in a short page body"]
    trip["trip(reason)<br/>close browser, print reason, exit code 2"]
    k1 --> trip
    k2 --> trip
    k3 --> trip
    k4 --> trip
  end

  send -- "response status and headers" --> kill
  p1 -- "responses from allowlisted hosts" --> kill
  subgraph walker["auto extract mode only"]
    never["never clicks controls matching<br/>delete, edit, share, upgrade, AI, magic, tutor,<br/>import, publish, log out …<br/>(isForbiddenClickTarget)"]
  end

  classDef bad fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class refuse,trip,p5 bad
```

## Assisted capture (default extract mode)

Nothing is clicked for you. The tool listens to the responses the app receives and writes a redacted copy of each JSON
response from the configured API hosts.

```mermaid
sequenceDiagram
  autonumber
  actor U as You
  participant C as extractAssisted
  participant S as openSession
  participant P as Playwright context
  participant G as gizmo.ai
  participant Cap as attachCapture
  participant R as redact.ts
  participant K as KillSwitch
  participant St as RawStore

  C->>St: open(data/raw/run, assisted)
  C->>S: openSession(sink, strictGuard false)
  S->>P: launchContext(persistent profile)
  S->>P: watchForChallenges, attachCapture, observeRequests
  C->>S: goto(deckListUrl or app.gizmo.ai)
  S->>S: checkRequest (https GET, allowlisted)
  S->>G: GET page
  G-->>S: response
  S->>K: checkStatus(status)

  loop you open each deck and scroll until all its cards have loaded
    U->>G: browse in the real browser window
    G-->>P: JSON responses
    P->>Cap: response event
    Cap->>K: checkStatus, checkHeaders
    alt kill switch tripped
      K-->>C: stop, close browser, exit code 2
    else API host, JSON, size within limit
      Cap->>R: redactUrl, urlPattern, redactJson(body)
      R-->>Cap: RawResponse (no tokens, cookies, auth)
      Cap->>St: write responses/NNNNN-pattern.json
    else other host or not JSON
      Cap-->>P: ignored
    end
  end

  U->>C: press Enter (or close the browser)
  C->>S: close
  C->>St: finish: manifest.json
  C-->>U: endpoints recorded, summary of non-GET request patterns
```

## Normalise: raw responses to a validated bundle

`normalizeResponses` is pure (responses in, bundle and report out). A card is never silently dropped: anything a mapper cannot
convert goes into the report's `unmapped` list, and missing images are listed in `missingMedia`.

```mermaid
flowchart TB
  subgraph sources["input"]
    rawrun["data/raw/run/responses/*.json<br/>loadRawRun"]
    csvfile["CSV file<br/>readCsvCards, csvAsResponses"]
    mediaidx["data/media/index.json<br/>loadMediaIndex"]
  end

  select{"selectMapper<br/>--mapper name, or first detect() that matches"}
  nomapper["NoMapperError<br/>lists observed endpoint patterns and the CSV fallback"]

  subgraph registry["MAPPERS registry"]
    gizmov1["gizmo-v1<br/>STUB: detect() is false until recon<br/>real mapper comes from redacted fixtures"]
    simplecsv["simple-csv<br/>rows to qa cards with deterministic ids"]
  end

  map["mapper.map(responses, ctx)<br/>folders, decks, cards, schedule, reviewLogs, unmapped"]
  rewrite["rewriteCardMedia<br/>image URLs to media:SHA256 using the media index<br/>unresolved URLs go to missingMedia"]
  merge["mergeById for every collection<br/>(pagination pages, repeats)"]
  parse["parseBundle (zod)"]
  invalid["BundleValidationError"]
  integrity["checkBundleIntegrity"]
  report["NormalizeReport<br/>counts, perDeck, typeHistogram,<br/>unmapped, missingMedia, integrity"]
  errs{"integrity errors?"}
  refuse["bundle not written<br/>report still written"]
  write["write gizmo-export-date.json<br/>and .report.json"]

  rawrun --> select
  csvfile --> select
  select -- "none found" --> nomapper
  select --> registry
  gizmov1 --> map
  simplecsv --> map
  mediaidx --> rewrite
  map --> rewrite --> merge --> parse
  parse -- "fails" --> invalid
  parse -- "ok" --> integrity --> report --> errs
  errs -- "yes" --> refuse
  errs -- "no" --> write

  classDef bad fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class nomapper,invalid,refuse bad
```

### Media download

```mermaid
flowchart LR
  collect["collectMediaUrls<br/>image URLs found in the raw bodies"]
  filter["checkRequest on each URL<br/>refused hosts are reported, never fetched"]
  known{"already in index<br/>and file on disk?"}
  skip["skip"]
  wait["throttle.wait"]
  get["GET without auto redirects<br/>re-check every hop, max 3"]
  status["killSwitch.checkStatus<br/>429 or 403 stops the run"]
  validate["HTTP 200, not empty, at most 30 MB,<br/>content type or extension is an image"]
  store["sha-256 of the bytes<br/>write sha256.ext, update index.json<br/>after every image"]
  fail["record a per-URL failure<br/>retry by re-running media"]

  collect --> filter --> known
  known -- "yes" --> skip
  known -- "no" --> wait --> get --> status --> validate
  validate -- "ok" --> store
  validate -- "no" --> fail
```

## Verify

`export:verify` re-checks a bundle on its own, so it can also be used on files the exporter did not produce.

```mermaid
flowchart LR
  bundle["bundle JSON<br/>--bundle latest or a path<br/>(+ its .report.json if present)"]
  schema{"parseBundle ok?"}
  failschema["failed: schema errors"]

  subgraph checks["all checks run; errors and warnings are collected"]
    c1["checkBundleIntegrity"]
    c2["at least one card, and at least --min-cards"]
    c3["--expected counts.json: per-deck title and count"]
    c4["media referenced vs listed vs files in data/media"]
    c5["report: unmapped items and undownloaded image URLs (warnings)"]
  end

  result{"any errors,<br/>or warnings with --strict?"}
  pass["ok"]
  fail["failed, exit code 1"]

  bundle --> schema
  schema -- "no" --> failschema
  schema -- "yes" --> checks
  checks --> result
  result -- "no" --> pass
  result -- "yes" --> fail

  classDef bad fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  classDef good fill:#dcfce7,stroke:#15803d,color:#14532d
  class failschema,fail bad
  class pass good
```
