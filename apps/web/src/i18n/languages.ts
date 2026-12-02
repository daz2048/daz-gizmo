export interface LanguageInfo {
  /** BCP-47 tag, also the folder name under `locales/`. */
  code: string;
  /** The language's own name: what a reader of that language recognises. Never a flag. */
  endonym: string;
  englishName: string;
  /** False until a native speaker has checked the translation; the settings row says so. */
  reviewed: boolean;
}

export const LANGUAGES = [
  { code: 'en', endonym: 'English', englishName: 'English', reviewed: true },
  { code: 'fr', endonym: 'Français', englishName: 'French', reviewed: false },
  { code: 'pl', endonym: 'Polski', englishName: 'Polish', reviewed: false },
  { code: 'es', endonym: 'Español', englishName: 'Spanish', reviewed: false },
  { code: 'de', endonym: 'Deutsch', englishName: 'German', reviewed: false },
  { code: 'uk', endonym: 'Українська', englishName: 'Ukrainian', reviewed: false },
] as const satisfies readonly LanguageInfo[];

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

/** English is the source language, the fallback for any missing text, and the only language a new visitor sees. */
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const isLanguageCode = (value: unknown): value is LanguageCode =>
  LANGUAGES.some((l) => l.code === value);

export const languageInfo = (code: LanguageCode): LanguageInfo =>
  LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];

/** Names the translators and the app use for the `locales/<code>/<namespace>.json` files. */
export const NAMESPACES = [
  'common',
  'about',
  'shell',
  'home',
  'decks',
  'cards',
  'study',
  'settings',
  'importExport',
  'stats',
  'gems',
  'profile',
  'search',
  'publicDecks',
  'comingSoon',
  'history',
  'errors',
  'language',
] as const;

export type Namespace = (typeof NAMESPACES)[number];
