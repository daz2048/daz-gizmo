import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from './languages.ts';

/** Device-only on purpose: not in the Dexie database and not in an ExportBundle, so a restore never changes the language. */
export const LANGUAGE_KEY = 'julia-studyfox.language';

export function readLanguage(storage: Pick<Storage, 'getItem'> | undefined): LanguageCode {
  try {
    const raw = storage?.getItem(LANGUAGE_KEY);
    return isLanguageCode(raw) ? raw : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function writeLanguage(
  storage: Pick<Storage, 'setItem'> | undefined,
  language: LanguageCode,
): void {
  try {
    storage?.setItem(LANGUAGE_KEY, language);
  } catch {
    // Private browsing can refuse storage; the choice then lasts until the tab closes.
  }
}

/** The `?lang=xx` escape hatch: a supported code in the address, or undefined. */
export function languageFromSearch(search: string): LanguageCode | undefined {
  const value = new URLSearchParams(search).get('lang');
  return isLanguageCode(value) ? value : undefined;
}

/** The same address without `lang`, keeping every other parameter and the hash. */
export function withoutLanguageParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('lang');
  return `${url.pathname}${url.search}${url.hash}`;
}

export const safeStorage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};
