import { useLiveQuery } from 'dexie-react-hooks';
import { Link, NavLink, useParams } from 'react-router-dom';
import { buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { countsPerDeck } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import { useTick } from '../../lib/hooks.ts';
import { pluralise } from '../../lib/format.ts';
import { Mascot } from '../mascots/Mascot.tsx';
import { StatsPanel, useHomeStats } from '../stats/StatsPanel.tsx';
import { loadProfileStats } from '../stats/stats.ts';
import { StudyDeckButton } from '../decks/DeckNavigation.tsx';
import { buildDeckTree, countsUnder, nodePath, studyPath } from '../decks/tree.ts';

const TABS = [
  { slug: 'stats', label: 'Stats', to: '/profile' },
  { slug: 'decks', label: 'Decks', to: '/profile/decks' },
] as const;

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-1.5 text-sm font-semibold ${
    isActive
      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  }`;

/** Your own numbers and decks; there are no accounts, so this is about this browser's data only. */
export function ProfilePage() {
  const { tab } = useParams();
  const active = tab === 'decks' ? 'decks' : 'stats';
  return (
    <div>
      <header className="mb-4 flex items-center gap-4">
        <Mascot size={72} />
        <div>
          <h1 className="text-2xl font-semibold">Profile</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your progress in this browser. Nothing here leaves your device.
          </p>
        </div>
      </header>
      <nav aria-label="Profile" className="mb-6 flex gap-2">
        {TABS.map((t) => (
          <NavLink key={t.slug} to={t.to} end className={tabClass}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      {active === 'stats' ? <ProfileStatsTab /> : <ProfileDecksTab />}
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-2xl font-semibold" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

function ProfileStatsTab() {
  const db = useDb();
  const tick = useTick(60_000);
  const stats = useLiveQuery(() => loadProfileStats(db, Date.now()), [db, tick]);
  const home = useHomeStats();
  if (!stats) return <p aria-busy="true">Loading stats…</p>;
  return (
    <section aria-labelledby="profile-stats-heading">
      <h2 id="profile-stats-heading" className="sr-only">
        Stats
      </h2>
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Day streak" value={String(stats.streak)} testId="profile-streak" />
        <Stat
          label="Best streak"
          value={pluralise(stats.bestStreak, 'day')}
          testId="profile-best-streak"
        />
        <Stat label="Cards" value={String(stats.cards)} testId="profile-cards" />
        <Stat label="Cards studied" value={String(stats.studied)} testId="profile-studied" />
        <Stat label="Reviews" value={String(stats.reviews)} testId="profile-reviews" />
        <Stat
          label="Retention (90 days)"
          value={stats.retention === null ? '–' : `${Math.round(stats.retention * 100)}%`}
          testId="profile-retention"
        />
      </dl>
      <StatsPanel stats={home} />
    </section>
  );
}

function ProfileDecksTab() {
  const db = useDb();
  const tick = useTick(60_000);
  const tree = useLiveQuery(
    async () => buildDeckTree(await listFolders(db), await listDecks(db)),
    [db],
  );
  const counts = useLiveQuery(() => countsPerDeck(db, Date.now()), [db, tick]);
  if (!tree) return <p aria-busy="true">Loading decks…</p>;
  if (tree.roots.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
        No decks yet. Browse the{' '}
        <Link className="underline" to="/public-decks">
          Public decks
        </Link>{' '}
        or create one in{' '}
        <Link className="underline" to="/decks">
          My decks
        </Link>
        .
      </p>
    );
  }
  return (
    <section aria-labelledby="profile-decks-heading">
      <h2 id="profile-decks-heading" className="sr-only">
        Decks
      </h2>
      <ul className="space-y-2">
        {tree.roots.map((node) => {
          const c = countsUnder(node, counts);
          const studied = c.total - c.unseen;
          return (
            <li
              key={node.id}
              data-testid="profile-deck"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                <Link to={nodePath(node)} className="font-medium hover:underline">
                  {node.title}
                </Link>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {pluralise(c.total, 'card')}
                  {c.total > 0 ? ` · ${Math.round((studied / c.total) * 100)}% studied` : ''}
                </p>
              </div>
              <StudyDeckButton size="sm" to={studyPath(node)} cards={c.total} title={node.title} />
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-sm">
        <Link className={buttonClass('ghost', 'sm')} to="/decks">
          Manage decks
        </Link>
      </p>
    </section>
  );
}
