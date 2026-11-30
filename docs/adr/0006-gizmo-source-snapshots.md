# ADR 0006 — Gizmo source snapshots and public catalogue bundles

**Status:** accepted · **Date:** 2026-11-30

## Context

Gizmo exposes nested decks plus cards and other material whose exact source shapes cannot all be
represented by the current `ExportBundle v4` contract. At the same time, julia-studyfox needs a strict,
versioned input format and an offline way to offer the four rescued deck trees by default.

Putting arbitrary Gizmo responses into `ExportBundle` would either require a schema migration for
every third-party change or silently normalise source data away. Shipping the scraper archive directly
to the app would also make the app depend on private API fields and transport details.

## Decision

Use two generated layers with one user-facing import format:

1. `imports_gizmo_ai` stores immutable, dated source manifests plus content-addressed JSON objects and
   media. Deck-owned source values stay intact; account, transport, and secret-bearing fields never enter
   the archive.
2. The Gizmo mapper deterministically produces the existing `ExportBundle v4` from a source snapshot.
   The full bundle and per-root catalogue bundles are derived artifacts, not a second scraper format.

Future scrapes diff manifests by stable resource kind and Gizmo ID. A normal app merge remains
idempotent, and the optional overwrite choice is explicit.

The four catalogue bundles are statically generated into lazy Vite chunks with embedded, hash-checked
media. The app performs no runtime Gizmo request and provides no public publishing or marketplace API.

## Consequences

- `ExportBundle v4` and IndexedDB do not require a migration for this feature.
- Unsupported Gizmo material stays available in the source archive and is reported as archived-only;
  it is not silently converted to a card.
- A future snapshot reuses unchanged objects and media rather than duplicating every source item.
- The JavaScript/CSS build baseline changes deliberately because catalogue JSON and media are packaged
  as on-demand chunks. The initial application chunk stays small.
- Adding first-class Notes, lessons, or files to the app remains a separate product/schema decision.
