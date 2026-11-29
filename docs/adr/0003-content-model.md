# ADR 0003 — Content model: Markdown with highlights

**Status:** accepted for the app; **mapping from Gizmo's real payload pending recon** · **Date:** 2026-11-29

## Context

Gizmo quizzes on highlighted words and supports 7 card types, LaTeX, images and lists. Its stored representation is unknown until recon.

## Decision

`Rich = { md: string }`: Markdown with `==highlight==` spans, `$LaTeX$` and `![](media:<sha256>)`. A discriminated union on `type` covers the 7 card types.
Highlight markers follow Markdown flanking rules (no whitespace just inside) so stray `==` in text is not a highlight. Highlights map 1-to-1 to Anki cloze.

## Consequences

- One simple, portable, diff-able text format that is easy to edit, search and export.
- The normaliser must map Gizmo's payload (likely a rich-text JSON) into `Rich`. Anything unmappable is reported and kept in `data/raw/`; it is never silently dropped.
- Revisit this ADR after recon if Gizmo features (e.g. nested formatting) cannot be represented.
