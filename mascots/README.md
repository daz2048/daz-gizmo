# Built-in mascots

Every image here is offered as a home-page mascot in Settings → Appearance. The app finds them at build time, so adding one needs no
code change:

1. Add the file: `svg`, `png` (APNG too), `webp`, `gif`, `jpg` or `jpeg`, at most 1 MB, square-ish, transparent background. The file
   name without its extension becomes the id (`owl.svg` → `builtin:owl`), so do not rename a file once it has shipped.
2. Add its entry to [mascots.json](mascots.json): `name`, `animated`, `credit` and `licence`. Only original art or art whose licence
   allows it here; never copy another product's characters.
3. SVGs must not contain scripts or external references, and should stop animating under `prefers-reduced-motion` (see `blob.svg`).
4. Optionally, sell it for gems: add a `mascot('<file name without extension>', price)` entry to `COSMETICS` in
   [cosmetics.ts](../apps/web/src/features/gems/cosmetics.ts). Never lock one that already shipped free without the one-time grant there.

A unit test (`apps/web/tests/mascots.test.tsx`) fails if a file is missing its entry, is not the format its name says, or is too big.
Studyfox, the default, is drawn in code (`apps/web/src/components/Studyfox.tsx`) and is not in this folder.

## Mascot generation prompt

See [the example prompt](../docs/mascot-generation-prompt.md) for requesting an original animated mascot from an external AI.
