import { Link } from 'react-router-dom';
import { Studyfox } from './components/Studyfox.tsx';
import { comingSoonPath } from './features/comingSoon/features.ts';
import { DeckList } from './features/decks/DeckList.tsx';
import { JumpBackIn } from './features/home/JumpBackIn.tsx';
import { StudyPrompt } from './features/home/StudyPrompt.tsx';
import { StatsPanel, useHomeStats } from './features/stats/StatsPanel.tsx';

export function HomePage() {
  const stats = useHomeStats();
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Home</h1>
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-center gap-4 text-left">
          <Studyfox size={150} />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            What shall we
            <span className="block text-4xl font-extrabold tracking-tight text-slate-800 dark:text-white">
              Study?
            </span>
          </p>
        </div>
        <StudyPrompt />
        <JumpBackIn />
        <section aria-labelledby="challenge-heading" className="mt-10">
          <h2 id="challenge-heading" className="mb-3 font-bold">
            Challenge friends
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Play a deck against a friend. This is on the way.
            </p>
            <Link
              to={comingSoonPath('challenge-friends')}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            >
              Play
            </Link>
          </div>
        </section>
      </div>
      <div className="mt-10">
        <StatsPanel stats={stats} />
        <DeckList retention={stats?.retentionByDeck} />
      </div>
    </>
  );
}
