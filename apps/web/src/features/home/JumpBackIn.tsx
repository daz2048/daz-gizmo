import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { DeckBadgeIcon } from '../../components/icons.tsx';
import { useTick } from '../../lib/hooks.ts';
import { recentDecks } from './recentDecks.ts';

export function JumpBackIn() {
  const { t } = useTranslation('home');
  const db = useDb();
  const tick = useTick(60_000);
  const recent = useLiveQuery(() => recentDecks(db, Date.now()), [db, tick]);
  if (!recent || recent.length === 0) return null;
  return (
    <section aria-labelledby="jump-heading" className="mt-10">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="jump-heading" className="font-bold">
          {t('jumpBackIn.title')}
        </h2>
        <Link
          to="/decks"
          className="inline-flex items-center text-sm font-medium text-slate-600 hover:underline pointer-coarse:min-h-11 dark:text-slate-300"
        >
          {t('jumpBackIn.viewAll')}
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {recent.map(({ deck, counts }) => (
          <li key={deck.id}>
            <Link
              to={`/study/${deck.id}`}
              aria-label={t('jumpBackIn.resume', { title: deck.title })}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
            >
              <DeckBadgeIcon size={44} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{deck.title}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {t('jumpBackIn.cards', { count: counts.total })}
                  {counts.due > 0 ? ` · ${t('jumpBackIn.due', { count: counts.due })}` : ''}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
