import { useTranslation } from 'react-i18next';
import { fixedEnglish } from '../../i18n/fixedEnglish.ts';
import { LANGUAGES, languageInfo } from '../../i18n/languages.ts';
import { useLanguage } from './LanguageContext.tsx';

/**
 * Settings control for the interface language. The heading and the recovery help are always English too, so the row stays
 * findable and understandable after switching to a language you cannot read.
 */
export function LanguagePicker() {
  const { language, trial, choose } = useLanguage();
  const { t } = useTranslation('language');
  const info = languageInfo(language);
  return (
    <fieldset className="space-y-2" data-testid="language-picker">
      <legend className="mb-1 text-sm font-medium">
        <span lang="en">{fixedEnglish.title}</span>
        {language !== 'en' && <span lang={language}> · {t('title')}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {LANGUAGES.map((l) => {
          const selected = l.code === language;
          return (
            <label
              key={l.code}
              lang={l.code}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-500 ${
                selected
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                  : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'
              }`}
            >
              <input
                type="radio"
                name="language"
                className="sr-only"
                value={l.code}
                checked={selected}
                disabled={trial}
                onChange={() => void choose(l.code)}
              />
              {l.endonym}
            </label>
          );
        })}
      </div>
      <p lang="en" className="text-sm text-slate-600 dark:text-slate-400">
        {fixedEnglish.help}
      </p>
      {language !== 'en' && <p className="text-sm">{t('scope')}</p>}
      {!info.reviewed && (
        <p lang="en" className="text-sm text-amber-800 dark:text-amber-300">
          {fixedEnglish.unreviewed(info)}
        </p>
      )}
    </fieldset>
  );
}
