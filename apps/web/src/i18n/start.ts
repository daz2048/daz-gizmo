import { applyLanguage } from './index.ts';
import {
  languageFromSearch,
  readLanguage,
  safeStorage,
  withoutLanguageParam,
  writeLanguage,
} from './language.ts';
import { DEFAULT_LANGUAGE, type LanguageCode } from './languages.ts';

/**
 * Runs once before the first render, so the page never flashes English first. A `?lang=xx` address is the escape hatch
 * from a wrong language: it wins over the saved choice, is saved at once with no countdown, and is then removed from the
 * address. If the language cannot be loaded the app stays in English and nothing is saved.
 */
export async function startI18n(): Promise<LanguageCode> {
  const storage = safeStorage();
  const override = languageFromSearch(window.location.search);
  if (override) {
    writeLanguage(storage, override);
    window.history.replaceState(
      window.history.state,
      '',
      withoutLanguageParam(window.location.href),
    );
  }
  const wanted = override ?? readLanguage(storage);
  try {
    await applyLanguage(wanted);
    return wanted;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
