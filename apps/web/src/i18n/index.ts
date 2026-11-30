import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  NAMESPACES,
  isLanguageCode,
  languageInfo,
  type LanguageCode,
} from './languages.ts';
import { en } from './locales/en/index.ts';

/** One lazy chunk per file, fetched from the app's own origin and only when that language is chosen. */
const loaders = import.meta.glob<Record<string, unknown>>(
  ['./locales/*/*.json', '!./locales/en/*.json'],
  { import: 'default' },
);

const loaded = new Set<LanguageCode>([DEFAULT_LANGUAGE]);

/** Reflects the active language in the page itself: screen readers, hyphenation, the tab title. */
function applyToDocument(code: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = code;
  document.title = i18n.t('common:meta.title');
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute('content', i18n.t('common:meta.description'));
}

void i18n.use(initReactI18next).init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGES.map((l) => l.code),
  ns: [...NAMESPACES],
  defaultNS: 'common',
  resources: { en },
  initAsync: false,
  returnNull: false,
  // React already escapes what it renders.
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

i18n.on('languageChanged', applyToDocument);

/** Downloads a language's text. Rejects if a file cannot be fetched; the caller then stays in the current language. */
export async function loadLanguage(code: LanguageCode): Promise<void> {
  if (loaded.has(code)) return;
  await Promise.all(
    NAMESPACES.map(async (ns) => {
      const load = loaders[`./locales/${code}/${ns}.json`];
      if (load) i18n.addResourceBundle(code, ns, await load(), true, true);
    }),
  );
  loaded.add(code);
}

/** Loads then applies a language. Nothing changes if loading fails. */
export async function applyLanguage(code: LanguageCode): Promise<void> {
  await loadLanguage(code);
  await i18n.changeLanguage(code);
}

export const currentLanguage = (): LanguageCode =>
  isLanguageCode(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;

/** The locale for `Intl` formatting: the active language, never a guess from the browser. */
export const currentLocale = (): string => languageInfo(currentLanguage()).code;

export { i18n };
