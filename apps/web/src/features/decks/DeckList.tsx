import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Badge } from '../../components/Field.tsx';
import { swatchFor } from '../../components/SidebarDecks.tsx';
import { useToast } from '../../components/Toast.tsx';
import { countsPerDeck, type DeckCounts } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import type { DeckRow } from '../../db/types.ts';
import { useTick } from '../../lib/hooks.ts';
import type { Retention } from '../stats/stats.ts';
import { DeckActions } from './DeckActions.tsx';
import { DeckFormDialog, FolderFormDialog } from './DeckDialogs.tsx';
import { StudyDeckButton } from './DeckNavigation.tsx';
import {
  buildDeckTree,
  countsUnder,
  nodePath,
  retentionUnder,
  studyPath,
  type TreeNode,
} from './tree.ts';

type Dialogs = { kind: 'deck' } | { kind: 'folder' } | null;

export function DeckList({ retention }: { retention?: Map<string, Retention> }) {
  const { t } = useTranslation('decks');
  const db = useDb();
  const toast = useToast();
  const tick = useTick(60_000);
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [params, setParams] = useSearchParams();

  // The sidebar's Add buttons arrive as /decks?add=deck: open the new-deck dialog once, then tidy the address.
  useEffect(() => {
    if (params.get('add') !== 'deck') return;
    setDialog({ kind: 'deck' });
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('add');
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  const decks = useLiveQuery(() => listDecks(db), [db]);
  const archived = useLiveQuery(() => listDecks(db, { archived: true }), [db]);
  const folders = useLiveQuery(() => listFolders(db), [db]);
  const counts = useLiveQuery(() => countsPerDeck(db, Date.now()), [db, tick]);

  if (!decks || !archived || !folders || !counts) {
    return <p aria-busy="true">{t('list.loading')}</p>;
  }

  const tree = buildDeckTree(folders, decks);

  return (
    <section aria-labelledby="decks-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="decks-heading" className="text-xl font-semibold">
          {t('list.heading')}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => setDialog({ kind: 'deck' })}>
            {t('list.newDeck')}
          </Button>
          <Button onClick={() => setDialog({ kind: 'folder' })}>{t('list.newFolder')}</Button>
        </div>
      </div>

      {decks.length === 0 && folders.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          <p className="mb-2">{t('list.empty.title')}</p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            <Trans
              t={t}
              i18nKey="list.empty.body"
              components={{
                publicDecks: <Link className="underline" to="/public-decks" />,
                settings: <Link className="underline" to="/settings" />,
              }}
            />
          </p>
        </div>
      )}

      {tree.roots.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tree.roots.map((node) => (
            <DeckCard
              key={node.id}
              node={node}
              counts={countsUnder(node, counts)}
              retention={retentionUnder(node, retention)}
            />
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <div className="mt-6">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-indigo-600"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            {t('list.showArchived', { total: archived.length })}
          </label>
          {showArchived && (
            <ul className="mt-2 space-y-2">
              {archived.map((deck) => (
                <ArchivedDeckRow
                  key={deck.id}
                  deck={deck}
                  cardCount={counts.get(deck.id)?.total ?? 0}
                  retention={retention?.get(deck.id)}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {dialog?.kind === 'deck' && (
        <DeckFormDialog
          folders={folders}
          onClose={(created) => {
            setDialog(null);
            if (created) toast(t('list.toast.created', { title: created.title }), 'success');
          }}
        />
      )}
      {dialog?.kind === 'folder' && (
        <FolderFormDialog folders={folders} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}

/**
 * A top-level deck, like the cards on Gizmo's My decks: coloured as in the sidebar, with everything inside it counted in.
 * The whole card opens it; its subdecks are listed there, not here.
 */
function DeckCard({
  node,
  counts,
  retention,
}: {
  node: TreeNode;
  counts: DeckCounts;
  retention: Retention;
}) {
  const { t } = useTranslation('decks');
  return (
    <li
      data-testid="deck-card"
      className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
    >
      <div aria-hidden="true" className={`h-14 shrink-0 ${swatchFor(node.id)}`} />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="font-semibold break-words">
          <Link
            to={nodePath(node)}
            className="inline-flex items-center after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-indigo-500 pointer-coarse:min-h-11"
          >
            {node.title}
          </Link>
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>{t('cardCount', { count: counts.total })}</span>
          {counts.due > 0 && (
            <Badge tone="due" title={t('row.dueTitle')}>
              {t('badge.due', { count: counts.due })}
            </Badge>
          )}
          {counts.unseen > 0 && (
            <Badge tone="new">{t('badge.new', { count: counts.unseen })}</Badge>
          )}
          {retention.rate != null && (
            <span title={t('row.retentionTitle')}>
              {t('row.retention', { percent: Math.round(retention.rate * 100) })}
            </span>
          )}
        </div>
        <div className="relative mt-auto flex justify-end">
          <StudyDeckButton size="sm" to={studyPath(node)} cards={counts.total} title={node.title} />
        </div>
      </div>
    </li>
  );
}

/** An archived deck is out of the tree, so it keeps a row of its own to change, restore or delete it. */
function ArchivedDeckRow({
  deck,
  cardCount,
  retention,
}: {
  deck: DeckRow;
  cardCount: number;
  retention: Retention | undefined;
}) {
  const { t } = useTranslation('decks');
  return (
    <li
      data-testid="deck-row"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="min-w-0 flex-1">
        <Link
          to={`/decks/${deck.id}`}
          className="inline-flex items-center font-medium hover:underline pointer-coarse:min-h-11"
        >
          {deck.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>{t('cardCount', { count: cardCount })}</span>
          {retention?.rate != null && (
            <span title={t('row.retentionTitle')}>
              {t('row.retention', { percent: Math.round(retention.rate * 100) })}
            </span>
          )}
          <Badge>{t('row.archived')}</Badge>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <DeckActions deck={deck} cardCount={cardCount} />
      </div>
    </li>
  );
}
