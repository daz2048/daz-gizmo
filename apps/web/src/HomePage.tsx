import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { comingSoonPath } from './features/comingSoon/features.ts';
import { DeckList } from './features/decks/DeckList.tsx';
import { JumpBackIn } from './features/home/JumpBackIn.tsx';
import { StudyPrompt } from './features/home/StudyPrompt.tsx';
import { Mascot } from './features/mascots/Mascot.tsx';
import { NameGreeting } from './features/profile/NameGreeting.tsx';
import { WeatherChip } from './features/weather/WeatherChip.tsx';
import { VersionLink } from './features/releases/ReleaseNotesPage.tsx';
import { StatsPanel, useHomeStats } from './features/stats/StatsPanel.tsx';

export function HomePage() {
  const { t } = useTranslation('home');
  const stats = useHomeStats();
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <WeatherChip />
      </div>
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-center gap-4 text-left">
          <Mascot size={150} />
          <p className="min-w-0 text-sm font-semibold break-words text-slate-600 dark:text-slate-300">
            <NameGreeting />
            <Trans
              t={t}
              i18nKey="hero"
              components={{
                accent: (
                  <span className="block text-4xl font-extrabold tracking-tight text-slate-800 dark:text-white" />
                ),
              }}
            />
          </p>
        </div>
        <StudyPrompt />
        <JumpBackIn />
        <section aria-labelledby="challenge-heading" className="mt-10">
          <h2 id="challenge-heading" className="mb-3 font-bold">
            {t('challenge.title')}
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('challenge.body')}</p>
            <Link
              to={comingSoonPath('challenge-friends')}
              className="rounded-full border border-slate-300 px-4 py-2 pointer-coarse:py-3 text-sm font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            >
              {t('challenge.play')}
            </Link>
          </div>
        </section>
      </div>
      <div className="mt-10">
        <StatsPanel stats={stats} />
        <DeckList retention={stats?.retentionByDeck} />
      </div>
      <footer className="mt-10 border-t border-slate-200 pt-4 text-center dark:border-slate-800">
        <VersionLink />
      </footer>
    </>
  );
}
