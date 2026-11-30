# B22 — Translation review and completion (hand-off to another AI or a native speaker)

**Status:** To do · **Priority:** P2 · **Size:** M · **Depends on:** [B21](../done/B21-interface-languages.md) · **Related:** [docs/10-i18n.md](../../docs/10-i18n.md), [ADR 0007](../../docs/adr/0007-i18next.md)

- **Goal:** every interface string exists in French, Polish, Spanish, German and Ukrainian, and a native speaker has checked each language, so the
  "unreviewed AI draft" notice can be switched off per language.
- **Why:** B21 shipped the machinery and a first draft of all five languages. A draft is good enough to try, not to trust: word choice, tone
  and grammar (Polish and Ukrainian cases, German capitalisation, French spacing before `?` `!` `:`) need a human eye. Anything that could not be
  translated safely is listed in [untranslated.json](../../apps/web/src/i18n/untranslated.json) and falls back to English until done.
- **Slices:**
  - **Appearance follow-up ([B15](../partially-done/B15-themes-and-weather-scenery.md)):** translate the English-only palette, background, scenery and live-weather
    settings plus the Home weather chip into French, Polish, Spanish, German and Ukrainian. These keys currently fall back to English and are listed in
    `untranslated.json`; include their controls and weather messages in the layout pass.
  1. **Complete the gaps.** Read `apps/web/src/i18n/untranslated.json` (`{ "<lang>": { "<namespace>": ["<key>", …] } }`). For each key, add the translation to
     `apps/web/src/i18n/locales/<lang>/<namespace>.json` (copy the English key path and plural forms), then run
     `UPDATE_UNTRANSLATED=1 npx vitest run tests/contracts/i18n.test.ts` in `apps/web` to refresh the list.
  2. **Review per language** against [glossary.md](../../apps/web/src/i18n/glossary.md): terms, voice (fr "vous", pl "ty", es "tú", de "du", uk "ви"), plural forms, length in
     buttons. When a native speaker has signed off, set `reviewed: true` for that language in `languages.ts` (this removes the notice in Settings).
  3. **Layout pass.** Switch to each language and walk Home, Decks, a deck, the card editor, a study session, Search, Settings and the import dialog. German and Ukrainian
     run long: look for clipped buttons or wrapped navigation, and shorten the text rather than the layout where possible.
  4. **No hard-coded strings.** Add a lint rule (for example `react/jsx-no-literals` with an allow-list, or a small custom guard in `scripts/test/guards/`) so a new English
     string in JSX fails `verify`.
  5. **Optional:** sort decks, folders and cards with the interface language's collation (today `localeCompare` uses the browser's locale).
- **Accept:** `untranslated.json` is `{}`; `contract.i18n` is green; each language has `reviewed: true` or a recorded reason it does not; no hard-coded JSX text remains.
- **Never:** translate product names (Julia Studyfox, Gizmo, Anki), user data or card content; add a language-detection step (English is the default on purpose); remove the English
  globe button or the `?lang=en` address.

## Prompt to give another AI (copy everything in the box)

```text
You are a professional localisation specialist and native speaker of <LANGUAGE>. You are completing the <LANGUAGE> interface
translation of "Julia Studyfox", a private flashcard app that runs in the browser.

Files (in apps/web/src/i18n/):
- locales/en/<namespace>.json   the English source of truth
- locales/<code>/<namespace>.json   the <LANGUAGE> file to complete (create it if missing)
- untranslated.json   lists the missing keys for <code> as { "<namespace>": ["key.path", ...] }
- glossary.md   REQUIRED terminology, voice (how to address the reader) and plural rules

Rules:
1. Translate every missing key. Copy the exact key path and nesting from the English file.
2. Keep every {{placeholder}} exactly as written (same name, same count). Keep <0>...</0> style tags and their numbers.
3. Plural keys end in _one, _few, _many, _other (and _zero/_two where the language needs them). Provide every form this language
   uses (Intl.PluralRules): en/de one+other; fr/es one+many+other (many = "1 million de ..." form); pl/uk one+few+many+other.
4. Never translate: Julia Studyfox, Studyfox, Gizmo, Anki, file extensions, Markdown or LaTeX syntax, key names such as Enter or Esc.
5. Use the glossary terms and the voice for this language. Avoid gendered forms when addressing the reader.
6. Never inflect a placeholder that holds a name: write sentences so a deck title or language name can stay unchanged.
7. Keep UI text short: buttons and labels should not be longer than the English by more than about 40 %.
8. Do not add, remove or rename keys. Output valid JSON, UTF-8, two-space indentation, no comments, no trailing commas.
9. If a string is ambiguous without context, choose the most common UI meaning and list it under "Questions" at the end.

Return: (a) the full updated locales/<code>/<namespace>.json for each namespace you changed, then (b) a short "Questions" list.
Afterwards run, from apps/web: UPDATE_UNTRANSLATED=1 npx vitest run tests/contracts/i18n.test.ts
```

## Current gaps

The authoritative list is [untranslated.json](../../apps/web/src/i18n/untranslated.json) (generated; do not edit by hand). This item is done when it is `{}`.
