# 05 — Rescuing the Gizmo cards

Gizmo has **no data export** other than per-deck _Print → Save as PDF_. You have 2000+ custom cards, so they are rescued three ways,
in this order of priority.

## Who does what

Copilot writes and maintains the tool; **you run it on your PC with your own login** (the tool never sees or stores your credentials).
In parallel you ask Gizmo officially.

## Track A — official request (zero risk, do first)

Send [gizmo-data-request.md](gizmo-data-request.md) via `app.gizmo.ai/settings/contact` asking for a full export of your own content
(decks, cards, images, review history) as a data-access / portability request (UK/EU GDPR Art. 15 / 20). Any answer is a bonus and an
independent cross-check of Track C.

## Track B — manual safety net

Per-deck **Print → Save as PDF** (documented by Gizmo) for your most valuable decks, saved to `data/pdf/` (gitignored). Text can later be turned
into a CSV and loaded with `export:normalize --csv`.

## Track C — Playwright tool (`tools/gizmo-export`)

### Honest risk note

Gizmo's terms prohibit using any "robot, spider or other automatic device … for copying" the Services, while also stating that **you own your
User Content**. The tool exists only to back up _your own_ content, is read-only, single-threaded and throttled, and is run at your discretion.
The worst realistic outcome is account action, which is why Track A runs first/in parallel and why the default mode is **assisted**: it
passively records what Gizmo's own UI already fetched while _you_ open your decks, rather than driving private APIs.

### Workflow

1. **login** — `npm run export:login`: headed Chromium with a persistent profile in `data/.browser-profile/`; you log in by hand (incl. 2FA).
2. **recon** — `npm run export:recon`: you browse _My Decks_ and open one or two decks. The recorder keeps request/response **shapes**
   (method, URL pattern, status, JSON key skeleton) in `docs/recon/network-shapes.md`; redacted bodies go to `data/raw/recon/` (ignored). Output answers:
   which endpoints list decks/cards, how pagination works, how highlights/types/images/folders are represented, and whether review state is returned.
   Confirm the API/media hosts into `data/.run/config.json` (`export config set …`).
3. **extract** — `npm run export:run`: _assisted_ (default) records every allowed JSON response to `data/raw/<run-id>/` while you open each deck
   and scroll until all its cards have loaded, then press Enter. An opt-in _auto_ mode walks deck links one at a time with checkpoint/resume,
   `--dry-run` and `--limit`, recursively following discovered subdecks and their Materials/All cards pages.
4. **media** — `npm run export:media`: downloads referenced images (sha256-named) to `data/media/`.
5. **snapshot** — `snapshot create` writes exact deck-owned source records and a dated manifest under
   `imports_gizmo_ai`, reusing unchanged content-addressed objects. `snapshot diff` reports
   added/changed/removed/unchanged IDs without changing local data.
6. **normalize** — `npm run export:normalize`: raw → `ExportBundle v4` through the recon-driven mapper
   registry. A `simple-csv` mapper (`--csv file`) handles manually rescued data.
7. **verify** — `npm run export:verify`: schema + integrity, per-deck counts vs the counts shown in the UI (`--expected`), `--min-cards 2000`,
   unmapped/missing-media report, optional PDF cross-check for 3–5 decks.
8. **catalog** — `catalog build` splits the verified bundle into four self-contained per-root bundles and
   generates the app’s lazy public-deck loaders.
9. **commit** — archive/source and generated bundle artifacts go into the private repo (needs your explicit
   approval to commit).

### Guardrails (enforced in `guard.ts`, covered by tests)

- **Requests the tool makes itself** (navigation, media downloads): GET/HEAD only, https only, allowlisted hosts only, concurrency 1, jittered 2–4 s delay.
- **Assisted mode and recon only _observe_** by default: the Gizmo app behaves like a normal browser session and the tool just records the JSON it
  fetches (any HTTP method, so reads over POST are captured; request bodies are never read). `--strict-guard` is an opt-in that additionally aborts
  non-GET and off-allowlist XHR/fetch from the page; it can leave the app looking empty or logged out. Each run ends with a summary of non-GET request patterns.
- Stops immediately on 429/403/captcha (kill switch); never clicks edit/delete/share/AI controls; redaction of cookies/tokens/auth before anything is written;
  profile and raw data ignored by git; `--dry-run` where navigation is involved.

### Review history

If recon shows spaced-repetition state is available, it is mapped into `schedule`/`reviewLogs`. If not, cards start as FSRS "new": Gizmo's progress
is lost, the content is not (documented trade-off).

## Acceptance for the rescue

Every deck you own is in the bundle; per-deck counts match the UI; zod-valid; no silently dropped fields; PDF cross-check passes for sampled decks.
After the export is verified and committed, **delete `data/.browser-profile/`** (it holds live session cookies).

The source snapshot is authoritative and may contain deck material the app cannot yet represent. The
normalisation report lists that material as archived-only. The public catalogue presents mapped
cards/media through `ExportBundle`; it never reads the source snapshot at runtime.
