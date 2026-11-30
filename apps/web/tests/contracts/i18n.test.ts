import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANGUAGES, NAMESPACES, type Namespace } from '../../src/i18n/languages.ts';

/**
 * The translation contract. English is the source; every other language must be a faithful subset of it:
 * no invented keys, the same `{{placeholders}}` and `<0>` tags, every plural form its language needs, and only the tags English uses.
 * A key that is not translated yet must be listed in `src/i18n/untranslated.json` (the list is exact, so it can neither
 * hide a gap nor go stale). Run with UPDATE_UNTRANSLATED=1 to rewrite that file from the current state.
 */
const LOCALES = join(import.meta.dirname, '../../src/i18n/locales');
const UNTRANSLATED_FILE = join(import.meta.dirname, '../../src/i18n/untranslated.json');
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const OTHERS = LANGUAGES.filter((l) => l.code !== 'en');

type Flat = Map<string, string>;

function flatten(value: unknown, prefix = '', out: Flat = new Map()): Flat {
  if (typeof value === 'string') {
    out.set(prefix, value);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    throw new Error(`"${prefix}" must be a string or an object`);
  }
  return out;
}

function load(code: string, ns: Namespace): Flat | undefined {
  const file = join(LOCALES, code, `${ns}.json`);
  return existsSync(file) ? flatten(JSON.parse(readFileSync(file, 'utf8'))) : undefined;
}

const baseOf = (key: string) => key.replace(PLURAL_SUFFIX, '');
const suffixOf = (key: string) => PLURAL_SUFFIX.exec(key)?.[1];

/** English keys grouped by base: a plain key is its own group, `card_one`/`card_other` share `card`. */
function groups(flat: Flat): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const [key, text] of flat) {
    const base = baseOf(key);
    const form = suffixOf(key) ?? '';
    const g = out.get(base) ?? new Map<string, string>();
    g.set(form, text);
    out.set(base, g);
  }
  return out;
}

const placeholders = (text: string) =>
  new Set([...text.matchAll(/\{\{\s*([\w.]+)[^}]*\}\}/g)].map((m) => m[1] as string));
const tags = (text: string) =>
  new Set([...text.matchAll(/<\/?(\d+)>/g)].map((m) => m[1] as string));
const union = (sets: Set<string>[]) => new Set(sets.flatMap((s) => [...s]));
const sorted = (s: Set<string>) => [...s].sort().join(',');

const pluralForms = (code: string) =>
  new Intl.PluralRules(code).resolvedOptions().pluralCategories as string[];

const english = new Map(NAMESPACES.map((ns) => [ns, load('en', ns) ?? new Map<string, string>()]));

type Missing = Record<string, Record<string, string[]>>;

function computeMissing(): Missing {
  const missing: Missing = {};
  for (const lang of OTHERS) {
    for (const ns of NAMESPACES) {
      const have = load(lang.code, ns) ?? new Map<string, string>();
      const haveBases = new Set([...have.keys()].map(baseOf));
      const lacking = [...groups(english.get(ns) as Flat).keys()].filter((b) => !haveBases.has(b));
      if (lacking.length > 0) (missing[lang.code] ??= {})[ns] = lacking.sort();
    }
  }
  return missing;
}

describe('English source', () => {
  it.each(NAMESPACES)('%s has the plural forms English needs', (ns) => {
    for (const [base, forms] of groups(english.get(ns) as Flat)) {
      if (forms.size === 1 && forms.has('')) continue;
      expect([...forms.keys()].sort(), `${ns}:${base}`).toEqual([...pluralForms('en')].sort());
    }
  });
});

describe.each(OTHERS)('$englishName ($code)', ({ code }) => {
  const baseGroups = (ns: Namespace) => groups(english.get(ns) as Flat);

  it.each(NAMESPACES)('%s: only keys that exist in English', (ns) => {
    const have = load(code, ns);
    if (!have) return;
    const known = baseGroups(ns);
    for (const key of have.keys()) {
      expect(known.has(baseOf(key)), `${ns}:${key} is not in English`).toBe(true);
      // A plain English key must stay plain and a plural one must stay plural.
      const forms = known.get(baseOf(key)) as Map<string, string>;
      expect(forms.has('') === (suffixOf(key) === undefined), `${ns}:${key} plural shape`).toBe(
        true,
      );
    }
  });

  it.each(NAMESPACES)('%s: same placeholders and tags, no empty text', (ns) => {
    const have = load(code, ns);
    if (!have) return;
    const known = baseGroups(ns);
    for (const [key, text] of have) {
      const where = `${ns}:${key}`;
      expect(text.trim(), `${where} is empty`).not.toBe('');
      const source = [...(known.get(baseOf(key)) as Map<string, string>).values()];
      const plural = suffixOf(key) !== undefined;
      if (plural) {
        // A "one" form may drop {{count}} ("one card"), so check against everything English uses.
        for (const p of placeholders(text))
          expect(union(source.map(placeholders)).has(p), `${where} {{${p}}}`).toBe(true);
        for (const t of tags(text))
          expect(union(source.map(tags)).has(t), `${where} <${t}>`).toBe(true);
      } else {
        expect(sorted(placeholders(text)), `${where} placeholders`).toBe(
          sorted(placeholders(source[0] as string)),
        );
        expect(sorted(tags(text)), `${where} tags`).toBe(sorted(tags(source[0] as string)));
      }
    }
  });

  it.each(NAMESPACES)('%s: every plural form this language needs', (ns) => {
    const have = load(code, ns);
    if (!have) return;
    const wanted = pluralForms(code).sort();
    for (const [base, forms] of groups(have)) {
      if (forms.size === 1 && forms.has('')) continue;
      expect([...forms.keys()].sort(), `${ns}:${base}`).toEqual(wanted);
    }
  });
});

describe('untranslated list', () => {
  it('is exactly the keys no language file covers yet', () => {
    const missing = computeMissing();
    if (process.env['UPDATE_UNTRANSLATED']) {
      writeFileSync(UNTRANSLATED_FILE, `${JSON.stringify(missing, null, 2)}\n`);
    }
    const declared: unknown = existsSync(UNTRANSLATED_FILE)
      ? JSON.parse(readFileSync(UNTRANSLATED_FILE, 'utf8'))
      : {};
    expect(
      missing,
      'src/i18n/untranslated.json is out of date: run UPDATE_UNTRANSLATED=1 npx vitest run tests/contracts/i18n.test.ts',
    ).toEqual(declared);
  });
});
