# ADR 0009 — Anki packages: fflate and sql.js

**Status:** accepted · **Date:** 2026-11-30 · **Related:** [B04](../../backlog/partially-done/B04-csv-tsv-import-and-export.md), [B14](../../backlog/partially-done/B14-anki-package-apkg.md), [ADR 0001](0001-browser-only-indexeddb.md)

## Context

An Anki `.apkg` is a zip holding a SQLite database (`collection.anki2`), a `media` JSON map and numbered media files. Reading one (import) and
writing one (export for Anki) needs a zip library and a SQLite engine in the browser. Neither exists in the platform, and the app has no server.

## Decision

Add two runtime dependencies to `apps/web`, both loaded on demand so the main bundle does not grow:

| Package  | Version | Licence | Why                                                                                                   | Cost                                                                          |
| -------- | ------- | ------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `fflate` | 0.8.x   | MIT     | Zip read and write, no dependencies, tree-shakable, synchronous API (works in tests without a worker) | about 8 KB gzipped for the functions used                                     |
| `sql.js` | 1.17.x  | MIT     | SQLite compiled to WebAssembly: opens Anki's database and builds one for export                       | about 62 KB of JS and 0.65 MB of `.wasm`, fetched only when a package is used |

- **Lazy loading.** Both are imported only from `ApkgImportDialog` and the export action, through dynamic `import()`. `guard.bundle-size` measures the
  entry chunks, which stay put. The `.wasm` is a hashed build asset served from the app's own origin (`?url` import); `sql.js` loads it through its own
  `locateFile`, so `src/` still has no `fetch` (`guard.no-network-src`).
- **No new network access.** Nothing is requested from another origin. The existing CSP has no `script-src`, so WebAssembly needs no new directive; a future
  `script-src` must allow `'wasm-unsafe-eval'`.
- **Untrusted input.** A package comes from someone else. The reader refuses more than 1 GB unpacked or 200,000 entries (checked from the zip's declared
  sizes before anything is inflated), reads only the entries it needs, never writes to a file system, and only runs `SELECT`s on the database.
  Field HTML is converted to Markdown by a tokenizer that never emits HTML, and rendering still sanitises it.
- **Legacy format only.** Reading and writing target the legacy package (`collection.anki2` or `.anki21`, schema 11). The modern `.anki21b` (zstd plus
  protobuf) would need two more libraries; the dialog tells the user to tick "Support older Anki versions" in Anki instead.

## Alternatives considered

- **Parse SQLite by hand.** About 200 lines for tables without overflow pages, but it breaks on large notes and interior pages; a reader that is wrong on
  real collections is worse than a 0.65 MB lazy asset. Also cannot write.
- **`JSZip` instead of `fflate`.** Larger, asynchronous only.
- **Anki text export only (B04).** Stays available and needs neither library, but carries no images and no deck tree.

## Consequences

- Two new entries in `package-lock.json` and one more asset in `dist/assets`.
- The unit tests load `sql.js` with `wasmBinary` read from `node_modules`, so they need no browser or network.
- Real-Anki acceptance (the exported file opens in a current Anki, an Anki export imports here) is a manual check recorded in B14.
