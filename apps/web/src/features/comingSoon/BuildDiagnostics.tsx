import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { formatDate } from '../../lib/format.ts';
import { buildInfo } from '../releases/buildInfo.ts';

/** Shown on the "not ready yet" page so you can tell whether the device runs the code you expect (a stale cached build looks the same). */
export function BuildDiagnostics() {
  const { t } = useTranslation('comingSoon');
  const { pathname } = useLocation();
  const offline = 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null;
  const rows: [string, string][] = [
    [t('diagnostics.version'), buildInfo.version],
    [t('diagnostics.commit'), buildInfo.commit || t('diagnostics.commitUnknown')],
    ...(buildInfo.committedAt
      ? [[t('diagnostics.committed'), formatDate(buildInfo.committedAt)] as [string, string]]
      : []),
    [t('diagnostics.page'), pathname],
    [
      t('diagnostics.mode'),
      import.meta.env.PROD ? t('diagnostics.modeProduction') : t('diagnostics.modeDevelopment'),
    ],
    [
      t('diagnostics.offline'),
      offline ? t('diagnostics.offlineActive') : t('diagnostics.offlineInactive'),
    ],
  ];
  return (
    <section
      aria-labelledby="build-diagnostics-heading"
      data-testid="build-diagnostics"
      className="mt-4 w-full rounded-2xl border border-slate-200 bg-white p-4 text-left text-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 id="build-diagnostics-heading" className="mb-1 font-semibold">
        {t('diagnostics.title')}
      </h2>
      <p className="mb-3 text-slate-600 dark:text-slate-300">{t('diagnostics.hint')}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="font-mono break-all">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
