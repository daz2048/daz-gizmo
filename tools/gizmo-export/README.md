# @julia-studyfox/gizmo-export

Backs up **your own** flashcards from gizmo.ai into an `ExportBundle v4` JSON (`@julia-studyfox/core`), because Gizmo
has no data export. You run it yourself, logged in as yourself; the tool never sees your password.

> **Terms-of-service caveat.** Gizmo's terms forbid "robot, spider or other automatic device" copying of the
> service, while also saying you own your User Content. This tool is a personal backup of your own content,
> run at your own discretion and risk. It is deliberately conservative (the requests it makes itself are
> read-only, one request stream, throttled; it stops at the first sign of rate limiting) but that does not make
> it permitted. The safest route is
> still the official request in `docs/gizmo-data-request.md`; send it first and treat this tool as the fallback.

## Prerequisites

```bash
./bootstrap                      # once, at the repo root: Node, npm install and Playwright Chromium
```

`./bootstrap` installs npm dependencies plus Chromium, Firefox and WebKit; the tool launches a visible (headed) Chromium.

All commands run from the repo root. Each has a root alias; extra flags go after `--`:

| Step | Command                                                         |
| ---- | --------------------------------------------------------------- |
| 1    | `npm run export:login`                                          |
| 2    | `npm run export:recon`                                          |
| 3    | `npm run cli -w @julia-studyfox/gizmo-export -- config set ...` |
| 4    | `npm run export:run` (extract)                                  |
| 5    | `npm run export:media`                                          |
| 6    | `... snapshot create --run latest`                              |
| 7    | `npm run export:normalize`                                      |
| 8    | `npm run export:verify -- --bundle latest --min-cards 2000`     |
| 9    | `... catalog build --snapshot <run> --root <id> ...`            |
| 10   | review, then commit after explicit approval                     |

`-h` on any command shows a compact help page, `-h --full` the full guide. `-debug` writes timings, paths and a
log tail to stderr (never card text or secrets).

## Workflow

1. **login**: a headed browser opens on `https://app.gizmo.ai`. Log in yourself (including 2FA), then press
   Enter in the terminal (or close the browser). Nothing is recorded and nothing is blocked here; it is plain
   browsing so Google/2FA logins work. The session lives in `data/.browser-profile/` (a secret; gitignored).
2. **recon**: run `npm run export:recon`, open **My Decks**, open one or two decks and scroll their cards, press
   Enter. The app runs like a normal browser session (nothing is blocked). With no API host known this is a
   discovery pass: it only lists the hosts the page called with XHR/fetch (no bodies), so you can see your decks
   load while it listens. Pick the host(s) that serve your deck/card JSON and re-run with `--api-host <host>`
   (repeatable). It then writes:
   - redacted full bodies to `data/raw/recon/<run-id>/` (gitignored), and
   - a **shapes-only** summary to `docs/recon/network-shapes.md` (tracked): key names and type names, ids
     replaced by `:id`, no values. It refuses to write the file if its leak scan finds a uuid/email/token.
     It also prints pagination hints (`cursor`/`next`/`page`/`limit`...), deck-like and card-like arrays and image
     URL fields, and lists the non-GET requests the app made (method + URL pattern only). Review
     `git diff docs/recon` before committing.
3. **config**: persist what recon found (stored in `data/.run/config.json`, gitignored):

   ```bash
   npm run cli -w @julia-studyfox/gizmo-export -- config set apiHosts api.example.com        # required
   npm run cli -w @julia-studyfox/gizmo-export -- config set mediaHosts cdn.example.com      # image host(s)
   npm run cli -w @julia-studyfox/gizmo-export -- config show
   # auto mode only:
   npm run cli -w @julia-studyfox/gizmo-export -- config set deckListUrl https://app.gizmo.ai/<your My Decks page>
   npm run cli -w @julia-studyfox/gizmo-export -- config set deckLinkPattern '<regex matching deck links>'
   npm run cli -w @julia-studyfox/gizmo-export -- config set deckMaterialsPath materials
   npm run cli -w @julia-studyfox/gizmo-export -- config set deckCardsPath all-cards
   npm run cli -w @julia-studyfox/gizmo-export -- config set materialLinkPattern '<regex for lessons/imports/files>'
   ```

   If the API is same-origin, use `app.gizmo.ai` as the API host. Hosts are never guessed by the tool.

4. **extract** (`npm run export:run`):
   - `--mode assisted` (default, needs no selectors): you open each of your decks and scroll until all its cards
     have loaded while the tool **only observes** and records every JSON response from the API hosts (whatever
     the HTTP method) to
     `data/raw/<run-id>/responses/<seq>-<slug>.json` (+ `manifest.json`), with a live counter. Enter to finish.
   - `--mode auto` (opt-in): opens the deck list, collects links matching `deckLinkPattern`, visits **one deck at
     a time** with a 2-4 s jittered pause, recursively queues newly discovered subdecks, visits the
     configured Materials and All cards pages, and scrolls until nothing new loads (bounded by
     `--max-scrolls`).
     `--dry-run` lists what would be visited, `--limit N` caps it, `--resume <run-id>` continues from
     `checkpoint.json`. It never clicks anything. `--include-public` only adds links matching an optional
     `publicDeckLinkPattern` and otherwise changes nothing. Its scroll detection is best effort: if a deck
     hits the scroll limit, finish it in assisted mode.
5. **media** (`npm run export:media`): finds image URLs in the raw responses (image extensions or a configured
   `mediaHosts` host), downloads them sequentially with your session and the same throttle, and stores
   `data/media/<sha256>.<ext>` + `data/media/index.json` (URL without signature params -> sha256). Existing files
   are skipped, so re-running is safe. `--dry-run` lists what would be fetched. Hosts that are not allowlisted
   are reported but never contacted.
6. **snapshot**:
   `npm run cli -w @julia-studyfox/gizmo-export -- snapshot create --run latest` writes a dated manifest
   plus deduplicated, content-addressed JSON in `imports_gizmo_ai`. Compare two snapshots with
   `snapshot diff <previous> <current>`. Source material the app does not model is retained here.
7. **normalize** (`npm run export:normalize`): raw run (`--run <id|latest>`) -> validated bundle through the
   mapper registry. Writes `data/bundles/gizmo-export-<yyyymmdd>.json` and `.report.json` (counts per deck,
   type histogram, unmapped items, missing media). Ids are derived from the Gizmo ids, so reruns are idempotent;
   image URLs become `media:<sha256>`. Manual fallback for data rescued some other way (PDF, copy/paste):

   ```bash
   npm run export:normalize -- --csv rescued.csv [--deck-column deck]
   ```

   The CSV needs a header row with `front` (or `question`), `back` (or `answer`) and an optional deck column;
   quotes, embedded newlines, BOM and `;`/tab delimiters are handled. Rows without a deck go into a deck named
   after the file. Every row becomes a `qa` card.

8. **verify**: `npm run export:verify -- --bundle latest --min-cards 2000 --expected counts.json` where
   `counts.json` is `{ "Deck title": 42 }` copied from the Gizmo UI. Runs `parseBundle` +
   `checkBundleIntegrity`, prints per-deck counts, the card-type histogram, media coverage and the unmapped
   count, and exits 1 on errors or any mismatch (`--strict` also fails on warnings).
9. **catalog**:
   `npm run cli -w @julia-studyfox/gizmo-export -- catalog build --snapshot <run> --root <id> ...`
   splits the full bundle into self-contained per-root bundles under `imports_gizmo_ai/app-bundles`
   and regenerates the app's lazy Public decks loader.
10. **review** the archive and generated bundles (`data/raw`, `data/media`, `data/.browser-profile` and
    `data/.run` remain gitignored). Cross-check sampled cards against Gizmo's own Print-to-PDF.

## Guardrails (enforced in `src/guard.ts` and covered by tests)

- **Assisted mode only observes.** `recon`, `extract --mode assisted` and the page requests made during
  `extract --mode auto` never abort anything: the app is a normal browser session and loads exactly as it
  would for you. The tool listens passively, records JSON responses from your API hosts whatever the HTTP method
  (a read over POST/GraphQL/tRPC is captured and its method is kept), and never reads or logs request bodies or
  headers. At the end of each run it prints the **non-GET requests the app made** (method + URL pattern only)
  so you can see whether it used POST for reads or for writes. Any write seen there is the app's own behaviour,
  not this tool's; the tool never sends a request on the app's behalf.
- **`--strict-guard` (opt-in, `recon` and `extract`; default off).** Restores blocking: every non-GET page
  request and every XHR/fetch to a host other than `app.gizmo.ai` and your configured api/media hosts is aborted
  (static/CDN assets still load; service workers are blocked so they cannot bypass it), and the aborted requests
  are listed at the end. The app may well render empty or log you out under it, particularly if it reads data
  over POST or refreshes its session token with a POST. Use it only if you want that guarantee.
- **Requests this tool makes itself are always strict.** Opening pages (`session.goto`, auto-mode navigation)
  and downloading images are `GET`/`HEAD`-only, `https`-only and limited to `app.gizmo.ai` plus your configured
  api/media hosts, with every redirect hop re-checked. This holds with or without `--strict-guard`.
- **Single stream, throttled.** One deck/download at a time, 2-4 s jitter (`--min-delay`, `--max-delay`; the
  tool refuses anything under 1000 ms).
- **Kill switch (always on).** HTTP 429/403 from an allowed host (any method), a Cloudflare challenge header, or
  captcha/challenge page text stops everything immediately (exit code 2). Wait, solve it by hand in a normal
  browser, and think about whether to continue.
- **Own decks only.** Auto mode starts from your My Decks page; public decks need explicit opt-in.
- **No secrets on disk or in logs.** Auth/cookie/token headers, sensitive URL params and secret-looking JSON
  keys are blanked before anything is written or printed; error text is scrubbed of URL query secrets.
  Note that raw captures still contain your card text, and image URLs inside response bodies keep their
  signed query string (needed by `media`), so keep `data/raw` private and short-lived.
- **No guessing.** No endpoint, field name or selector is hard-coded; everything Gizmo-specific comes from
  recon and `data/.run/config.json`.

`DAZ_GIZMO_DATA=<dir>` relocates the whole data directory (used for offline smoke tests). `DAZ_GIZMO_BROWSER_CHANNEL=chrome`
launches an installed Chrome instead of Playwright's Chromium (useful if Google login rejects it); keep it the same for
every command because browser profiles are not portable.

## The `gizmo-v1` mapper

`src/normalize/mappers/gizmo-v1.ts` recognises the shapes documented in
`docs/recon/network-shapes.md`. It reconstructs the hierarchy as folders/decks, maps observed card
prompts and segments to `Rich` Markdown, and reports unmappable items. The interface is:

```ts
interface GizmoMapper {
  name: string;
  detect(responses: RawResponse[]): boolean;
  map(
    responses: RawResponse[],
    ctx: MapContext,
  ): { bundle: Partial<ExportBundle>; unmapped: UnmappedItem[] };
}
```

The pipeline handles merging, media rewriting, validation and the report. Unsupported non-card
material stays in the exact snapshot instead of being forced into a misleading card type.

## Troubleshooting

| Symptom                                      | Fix                                                                                                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Chromium is not installed`                  | `./bootstrap`                                                                                                                                                                                                   |
| Session expired / login page appears         | `npm run export:login` again                                                                                                                                                                                    |
| Nothing recorded                             | `config show`; `apiHosts` must be the hosts recon found (maybe `app.gizmo.ai`)                                                                                                                                  |
| App renders empty or logs you out            | You probably used `--strict-guard`; re-run without it (the default only observes)                                                                                                                               |
| POST requests listed at the end              | Normal for SPAs; a POST may be a read (GraphQL/tRPC). All JSON responses from api hosts are recorded regardless of method; request bodies are never captured, so all operations on one POST URL share one shape |
| `STOPPED: HTTP 429/403` or challenge         | Do not retry immediately; solve the challenge manually, wait, then resume                                                                                                                                       |
| A deck hit the scroll limit                  | Finish that deck in assisted mode                                                                                                                                                                               |
| `media` stops with 403                       | Downloads use plain HTTP with your session cookies; a bot-protected image host stops the run (kill switch). Report it; a page-based download is a possible follow-up                                            |
| `normalize`: "No mapper recognised this run" | Re-run recon and compare `docs/recon/network-shapes.md`; use `--csv` only as the manual fallback                                                                                                                |

## Development

```bash
npx tsc --noEmit -p tools/gizmo-export/tsconfig.json
npm run test -w @julia-studyfox/gizmo-export        # offline: no browser, no network, synthetic fixtures only
npx eslint tools/gizmo-export && npx prettier --check tools/gizmo-export
```

Layout: `src/paths.ts` (data dirs, run ids), `redact.ts`, `guard.ts`, `config.ts`, `browser.ts` (thin Playwright
wrappers), `capture.ts` (raw store), `recon/`, `extract/`, `media/`, `normalize/` (+ `mappers/`), `verify/`,
`commands/` (orchestration), `cli.ts` + `help.ts`.
