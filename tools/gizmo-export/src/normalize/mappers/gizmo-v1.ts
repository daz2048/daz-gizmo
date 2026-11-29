import type { GizmoMapper } from './types.ts';

/**
 * STUB: the real Gizmo mapper. `detect()` returns false, so `normalize` never selects it yet.
 *
 * Implement this AFTER recon, not before. The real payload is unknown until the user has run
 * `export:recon`, which writes redacted shapes to `docs/recon/network-shapes.md`. Work from
 * those shapes and from small redacted fixtures added to `tools/gizmo-export/fixtures/`
 * (synthetic data only), test-first:
 *
 *  1. `detect(responses)`: recognise the deck-list and deck-cards endpoint patterns observed
 *     in recon (`response.pattern` / `response.method`) and return true when the run has them.
 *  2. `map(responses, ctx)`: build folders/decks/cards with `buildFolder`/`buildDeck`/
 *     `buildCard` from `./build.ts` (deterministic ids + `origin` come for free), converting
 *     Gizmo's rich text to `Rich` Markdown (`==highlight==`, `$latex$`, images as plain URLs:
 *     the pipeline rewrites them to `media:<sha256>` using the media index).
 *  3. Map Gizmo card types onto the 7 core types. Anything that cannot be mapped goes to
 *     `unmapped` (with `endpoint`, `path`, `reason`, `shapeOf(item)`); when text is recoverable
 *     also emit a `qaDraft` card so nothing is silently lost.
 *  4. Merge responses for the same deck across pagination pages (see the pagination hints in
 *     recon) and order cards by Gizmo's own order into `position`.
 *  5. Flip `detect` to the real check and add the mapper tests.
 */
export const gizmoV1Mapper: GizmoMapper = {
  name: 'gizmo-v1',

  detect: () => false,

  map() {
    throw new Error(
      'gizmo-v1 mapper is not implemented yet. Run recon first, then implement it from docs/recon/network-shapes.md.',
    );
  },
};
