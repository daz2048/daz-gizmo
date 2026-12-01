# Built-in mascots

Every image here is offered as a home-page mascot in Settings → Appearance. The app finds them at build time, so adding one needs no
code change:

1. Add the file: `svg`, `png` (APNG too), `webp`, `gif`, `jpg` or `jpeg`, at most 1 MB, transparent background. The file name without
   its extension becomes the id (`owl.svg` → `builtin:owl`), so do not rename a file once it has shipped.
2. Add its entry to [mascots.json](mascots.json): `name`, `animated`, `category`, `credit` and `licence`, plus `"wide": true` for a 3:2
   scene (it is then drawn 1.5× as wide as it is tall). Only original art or art whose licence allows it here; never copy another
   product's characters.
3. Pick the `category` that sets its section in the picker:
   - `busy-day`: acts out a whole day on a long loop (reading, flashcards, tea, sport, friends, bedtime).
   - `everyday`: a short idle loop or a still picture. This is the default when `category` is missing.
   - `seasonal`: tied to a holiday.
4. SVGs must not contain scripts or external references, and should stop animating under `prefers-reduced-motion` (see `blob.svg`).
   They are always shown through `<img>`, never inlined, so files may reuse class names (`studyfox-day.svg` and `penguin-day.svg` do).
5. Optionally, sell it for gems: add a `mascot('<file name without extension>', price)` entry to `COSMETICS` in
   [cosmetics.ts](../apps/web/src/features/gems/cosmetics.ts). Never lock one that already shipped free without the one-time grant there.
   Today's prices are 400 for extra everyday looks, 600 for seasonal ones and 800 for busy-day routines.

A unit test (`apps/web/tests/mascots.test.tsx`) fails if a file is missing its entry, is not the format its name says, is too big, or is
marked `wide` without being a wide picture.

The default is **Studyfox's day** (`studyfox-day.svg`, `DEFAULT_MASCOT_ID` in
[builtin.ts](../apps/web/src/features/mascots/builtin.ts)). **Studyfox classic** (`builtin:studyfox`), the default before 0.35.0, is
drawn in code (`apps/web/src/components/Studyfox.tsx`) and is not in this folder; it is also shown if an image fails to load.

Some of the art here was generated with AI assistance. Some of these files carry an embedded C2PA provenance manifest
(`<c2pa:manifest>`). Keep it, and do not edit those files by hand: any change invalidates the signature.

## Mascot generation prompt

See [the example prompt](../docs/mascot-generation-prompt.md) for requesting an original animated mascot from an external AI.
