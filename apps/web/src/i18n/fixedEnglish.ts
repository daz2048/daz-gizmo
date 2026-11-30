import type { LanguageInfo } from './languages.ts';

/**
 * Text that stays English in every language, on purpose: it is what lets someone who cannot read the current language
 * find the way back. It is never translated, so it lives here and not in `locales/`.
 */
export const fixedEnglish = {
  menuLabel: 'Language',
  title: 'Language',
  help: 'The app always starts in English. If the language ever gets confusing, use the globe button at the top of any page and choose English, or add ?lang=en to the address.',
  unreviewed: (language: LanguageInfo) =>
    `The ${language.englishName} translation was drafted by AI and has not been checked by a native speaker yet.`,
  loadFailed: (stayingIn: LanguageInfo) =>
    `Could not load that language, so the app stays in ${stayingIn.englishName}.`,
  keep: {
    title: 'Keep this language?',
    body: (seconds: number, previous: LanguageInfo, language: LanguageInfo) =>
      `The app goes back to ${previous.englishName} in ${seconds} ${seconds === 1 ? 'second' : 'seconds'} unless you keep ${language.englishName}.`,
    keep: 'Keep this language',
    revert: (previous: LanguageInfo) => `Go back to ${previous.englishName}`,
  },
};
