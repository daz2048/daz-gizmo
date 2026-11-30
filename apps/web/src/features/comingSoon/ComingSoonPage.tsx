import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Studyfox } from '../../components/Studyfox.tsx';
import { buttonClass } from '../../components/Button.tsx';
import { ISSUES_URL, newIssueUrl } from '../../lib/project.ts';
import { BuildDiagnostics } from './BuildDiagnostics.tsx';
import { comingSoonTitle } from './features.ts';

/** The page every unbuilt item leads to. */
export function ComingSoonPage() {
  const { t } = useTranslation('comingSoon');
  const { feature } = useParams();
  const title = comingSoonTitle(feature);
  return (
    <section
      aria-labelledby="coming-soon-heading"
      className="mx-auto flex max-w-xl flex-col items-center gap-4 py-10 text-center"
      data-testid="coming-soon"
    >
      <Studyfox size={140} />
      <p className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold tracking-wide text-violet-800 uppercase dark:bg-violet-500/20 dark:text-violet-200">
        {t('badge')}
      </p>
      <h1 id="coming-soon-heading" className="text-3xl font-bold tracking-tight">
        {t('heading', { title })}
      </h1>
      <p className="text-slate-600 dark:text-slate-300">{t('body')}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <a
          className={buttonClass('primary')}
          href={newIssueUrl(comingSoonTitle(feature, 'en'))}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('suggest')}
        </a>
        <a
          className={buttonClass('secondary')}
          href={ISSUES_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('seeAll')}
        </a>
        <Link className={buttonClass('ghost')} to="/">
          {t('back')}
        </Link>
      </div>
      <BuildDiagnostics />
    </section>
  );
}
