import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Markdown } from '../../components/Markdown.tsx';
import { formatDate } from '../../lib/format.ts';
import { buildInfo } from './buildInfo.ts';
import { releases } from './releaseNotes.ts';

/** The app version and what changed in each release (from CHANGELOG.md). */
export function ReleaseNotesPage() {
  const { t, i18n } = useTranslation('home');
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-2 text-sm">
        <Link to="/" className="underline">
          {t('releases.back')}
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">{t('releases.title')}</h1>
      <p className="mb-1 text-slate-700 dark:text-slate-200">
        {t('releases.current', { version: buildInfo.version })} <VersionDetails />
      </p>
      {i18n.resolvedLanguage !== 'en' ? (
        <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">
          {t('releases.englishOnly')}
        </p>
      ) : null}
      <ol className="mt-6 space-y-6">
        {releases.map((r) => (
          <li
            key={r.version}
            id={`v${r.version}`}
            data-testid="release"
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
              <span>{r.version}</span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">{r.title}</span>
              {r.version === buildInfo.version ? (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">
                  {t('releases.thisVersion')}
                </span>
              ) : null}
            </h2>
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
              {[
                r.date ? t('releases.released', { date: formatDate(Date.parse(r.date)) }) : null,
                r.pr ? t('releases.pr', { number: r.pr }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Markdown md={r.notes} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** "(build abc1234, 30 Nov 2026)", or nothing when the build has no git details. */
export function VersionDetails() {
  const { t } = useTranslation('home');
  if (!buildInfo.commit) return null;
  return (
    <span className="text-slate-500 dark:text-slate-400">
      {buildInfo.committedAt
        ? t('version.build', {
            commit: buildInfo.commit,
            date: formatDate(buildInfo.committedAt),
          })
        : t('version.commitOnly', { commit: buildInfo.commit })}
    </span>
  );
}

/** Small "Version 0.20.0 (build …)" link to the release notes, for Home and Settings. */
export function VersionLink() {
  const { t } = useTranslation('home');
  return (
    <Link
      to="/releases"
      data-testid="version-link"
      className="inline-flex items-center text-sm text-slate-500 underline-offset-2 hover:underline pointer-coarse:min-h-11 dark:text-slate-400"
    >
      {t('version.label', { version: buildInfo.version })} <VersionDetails />
    </Link>
  );
}
