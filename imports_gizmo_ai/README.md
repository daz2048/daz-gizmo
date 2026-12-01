# Gizmo import snapshots

This directory is the durable, reviewable output of the user-run Gizmo rescue. It contains only
deck-owned public content: recursive deck structure, cards, deck materials, and referenced media.
It does not contain browser profiles, cookies, request headers, account data, friends/social data, or
personal study activity.

## Layout

```text
snapshots/<yyyymmdd-hhmmss>/manifest.json
snapshots/<yyyymmdd-hhmmss>/verify-report.json
snapshots/<yyyymmdd-hhmmss>/diff-from-previous.json
objects/<sha256-prefix>/<sha256>.json
media/<sha256>.<ext>
app-bundles/<yyyymmdd-hhmmss>/*.bundle.json
catalog.json
```

Snapshot directories are immutable. The `objects` and `media` stores are append-only and
content-addressed, so unchanged content is shared by later snapshots. Source JSON values are copied
without rewriting titles, card text, rich text, ordering, timestamps, or IDs. Only the enclosing JSON
serialization is normalised.

## Format layers

1. A snapshot manifest is the exact source archive. It points at source JSON objects and records stable
   resource kind/Gizmo ID, parent/root IDs, source endpoint, timestamp, bytes, and SHA-256.
2. `ExportBundle v6` files under `app-bundles` are generated derivatives. They are the only format
   Julia Studyfox imports and can always be rebuilt from the source snapshot.

Notes, lessons, imports, and files that the current app cannot yet study stay in the exact source
archive. A normalisation report lists them as archived-only; they are never silently converted to cards.

## Compare and import a later scrape

```bash
npm run cli -w @julia-studyfox/gizmo-export -- snapshot create --run latest
npm run cli -w @julia-studyfox/gizmo-export -- snapshot diff <previous-id> <current-id>
```

The diff reports added, changed, removed, and unchanged resource IDs. Removal is report-only and never
deletes local cards. The default Julia Studyfox merge imports only genuinely new Gizmo IDs and skips matching
items. Select **Overwrite matching items** only when changed source content should replace local edits.

## Safety

Raw capture data, the browser profile, request/response headers, and downloaded working media remain
under ignored `data/` paths. A snapshot write fails if a deck-owned value was redacted or resembles a
credential, and repository guards validate every manifest and app bundle.
