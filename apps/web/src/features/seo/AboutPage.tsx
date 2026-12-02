import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PUBLIC_REPOSITORY_URL } from './site.ts';

export function AboutPage() {
  const { t } = useTranslation('about');

  return (
    <article className="mx-auto max-w-3xl">
      <header className="mb-10 border-b border-slate-200 pb-8 dark:border-slate-800">
        <p className="mb-2 text-sm font-bold tracking-wide text-indigo-600 uppercase dark:text-indigo-300">
          {t('eyebrow')}
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
          {t('title')}
        </h1>
        <p className="mt-4 text-lg leading-8 text-slate-600 dark:text-slate-300">{t('intro')}</p>
      </header>

      <div className="grid gap-5 sm:grid-cols-2">
        {(['privacy', 'study', 'portable', 'ai'] as const).map((section) => (
          <section
            key={section}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-lg font-bold">{t(`${section}.title`)}</h2>
            <p className="mt-2 leading-7 text-slate-600 dark:text-slate-300">
              {t(`${section}.body`)}
            </p>
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/"
          className="rounded-full bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          {t('openApp')}
        </Link>
        <a
          href={PUBLIC_REPOSITORY_URL}
          className="rounded-full border border-slate-300 px-5 py-3 text-sm font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {t('viewSource')}
        </a>
      </div>
    </article>
  );
}
