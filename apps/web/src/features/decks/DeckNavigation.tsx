import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/Field.tsx';
import { buttonClass } from '../../components/Button.tsx';
import type { DeckCounts } from '../../db/repositories/counts.ts';
import type { FolderRow } from '../../db/types.ts';
import { countsUnder, nodePath, type TreeNode } from './tree.ts';

/**
 * Present at every level, like Gizmo's: it studies the deck and everything inside it, and is disabled
 * while there is nothing to study.
 */
export function StudyDeckButton({
  to,
  cards,
  title,
  size,
}: {
  to: string;
  cards: number;
  title?: string;
  size?: 'sm' | 'md';
}) {
  const { t } = useTranslation('decks');
  const label = title ? (
    <Trans
      t={t}
      i18nKey="nav.studyDeckNamed"
      values={{ title }}
      components={{ hidden: <span className="sr-only" /> }}
    />
  ) : (
    t('nav.studyDeck')
  );
  if (cards === 0) {
    return (
      <button
        type="button"
        disabled
        title={t('nav.nothingToStudy')}
        className={buttonClass('primary', size)}
      >
        {label}
      </button>
    );
  }
  return (
    <Link to={to} className={buttonClass('primary', size)}>
      {label}
    </Link>
  );
}

/** The decks above this one, top level first. */
export function DeckTrail({ trail }: { trail: readonly FolderRow[] }) {
  const { t } = useTranslation('decks');
  return (
    <nav aria-label={t('nav.breadcrumb')} className="mb-2 text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-slate-600 dark:text-slate-400">
        <li>
          <Link className="inline-flex items-center underline pointer-coarse:min-h-11" to="/decks">
            {t('nav.myDecks')}
          </Link>
        </li>
        {trail.map((folder) => (
          <li key={folder.id} className="flex items-center gap-1">
            <span aria-hidden="true">›</span>
            <Link
              className="inline-flex items-center underline pointer-coarse:min-h-11"
              to={`/folders/${folder.id}`}
            >
              {folder.name}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** One subdeck: its name and, like Gizmo, its card count (including its own subdecks) when it has any. */
export function SubdeckRow({
  node,
  counts,
}: {
  node: TreeNode;
  counts: ReadonlyMap<string, DeckCounts> | undefined;
}) {
  const { t } = useTranslation('decks');
  const c = countsUnder(node, counts);
  return (
    <li data-testid="subdeck-row">
      <Link
        to={nodePath(node)}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800"
      >
        <span className="min-w-0 flex-1 font-medium">{node.title}</span>
        <span className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          {c.total > 0 && <span>{t('cardCount', { count: c.total })}</span>}
          {c.due > 0 && <Badge tone="due">{t('badge.due', { count: c.due })}</Badge>}
        </span>
      </Link>
    </li>
  );
}
